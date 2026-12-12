import { Router } from 'express';
import multer from 'multer';
import type { z } from 'zod';
import {
  adminCreateSchema,
  adminIdSchema,
  adminUpdateSchema,
  announcementInputSchema,
  checkInSchema,
  eventInputSchema,
  eventRegistrationsQuerySchema,
  galleryItemInputSchema,
  idParamSchema,
  planetInputSchema,
  publicIdSchema,
  resourceParamSchema,
  settingsInputSchema,
  teamMemberInputSchema,
  uploadKind,
  type AdminAccount,
  type AdminEvent,
  type AdminRegistration,
  type EventInput,
  type EventItem,
  type OverviewData,
} from '../../shared/schemas.js';
import type { AppConfig } from '../config.js';
import { AppError } from '../errors.js';
import { currentAdmin, requireAuth, requireRole } from '../middleware/auth.js';
import { uniqueId, slugify, type Cms } from '../services/cms.js';
import { toCsv } from '../services/csv.js';
import { effectiveReveal, phaseOf } from '../services/events.js';
import { listOutbox } from '../services/mailer.js';
import { hashPassword } from '../services/password.js';
import type { AdminRegistrationRow, RegistrationService } from '../services/registration.js';
import type { Db } from '../storage/db.js';
import type { JsonStore } from '../storage/jsonStore.js';
import type { DataPaths } from '../storage/paths.js';
import type { SqliteSessionStore } from '../storage/sessionStore.js';
import { saveUpload } from '../storage/uploads.js';

export interface AdminDeps {
  db: Db;
  cms: Cms;
  registrations: RegistrationService;
  sessionStore: SqliteSessionStore;
  paths: DataPaths;
  config: AppConfig;
  now?: () => number;
}

interface AdminRow {
  id: number;
  email: string;
  name: string;
  role: 'admin' | 'organizer';
  active: number;
  created_at: number;
  last_login_at: number | null;
}

type ResourceName = 'team' | 'announcements' | 'gallery' | 'planets';

interface ResourceDef {
  store: JsonStore<{ id: string }>;
  schema: z.ZodType<Record<string, unknown>>;
}

const NO_COUNTS = { confirmed: 0, waitlisted: 0, checkedIn: 0 };
const iso = (value: number | null): string | null => (value === null ? null : new Date(value).toISOString());

const toAccount = (row: AdminRow): AdminAccount => ({
  id: row.id,
  email: row.email,
  name: row.name,
  role: row.role,
  active: Boolean(row.active),
  createdAt: new Date(row.created_at).toISOString(),
  lastLoginAt: iso(row.last_login_at),
});

const toRegistration = (row: AdminRegistrationRow): AdminRegistration => ({
  publicId: row.public_id,
  eventId: row.event_id,
  fullName: row.full_name,
  email: row.email,
  rollNumber: row.roll_number,
  phone: row.phone,
  department: row.department,
  year: row.year,
  teamName: row.team_name,
  status: row.status,
  emailVerified: Boolean(row.email_verified),
  createdAt: new Date(row.created_at).toISOString(),
  updatedAt: new Date(row.updated_at).toISOString(),
  verifiedAt: iso(row.verified_at),
  cancelledAt: iso(row.cancelled_at),
  ticketCode: row.ticket_code,
  checkedInAt: iso(row.checked_in_at),
});

const REGISTRATION_COLUMNS = [
  { key: 'publicId', header: 'Registration ID' },
  { key: 'fullName', header: 'Name' },
  { key: 'email', header: 'Email' },
  { key: 'rollNumber', header: 'Roll number' },
  { key: 'phone', header: 'Phone' },
  { key: 'department', header: 'Department' },
  { key: 'year', header: 'Year' },
  { key: 'teamName', header: 'Team' },
  { key: 'status', header: 'Status' },
  { key: 'emailVerified', header: 'Email verified' },
  { key: 'createdAt', header: 'Registered at' },
  { key: 'ticketCode', header: 'Ticket code' },
  { key: 'checkedInAt', header: 'Checked in at' },
  { key: 'checkedInBy', header: 'Checked in by' },
  { key: 'note', header: 'Check-in note' },
];

const ATTENDANCE_COLUMNS = [
  { key: 'publicId', header: 'Registration ID' },
  { key: 'fullName', header: 'Name' },
  { key: 'email', header: 'Email' },
  { key: 'checkedInAt', header: 'Checked in at' },
  { key: 'checkedInBy', header: 'Checked in by' },
  { key: 'note', header: 'Note' },
];

export function createAdminRouter(deps: AdminDeps): Router {
  const router = Router();
  const clock = deps.now ?? Date.now;
  const adminOnly = requireRole('admin');

  const resources: Record<ResourceName, ResourceDef> = {
    team: { store: deps.cms.team, schema: teamMemberInputSchema },
    announcements: { store: deps.cms.announcements, schema: announcementInputSchema },
    gallery: { store: deps.cms.gallery, schema: galleryItemInputSchema },
    planets: { store: deps.cms.planets, schema: planetInputSchema },
  };

  const resourceOf = (value: string): { name: ResourceName; def: ResourceDef } => {
    const parsed = resourceParamSchema.safeParse({ resource: value });
    if (!parsed.success) throw new AppError(404, 'NOT_FOUND', 'No such collection.');
    const name = parsed.data.resource;
    return { name, def: resources[name] };
  };

  const labelOf = (input: Record<string, unknown>): string => String(input.name ?? input.title ?? '');

  const checkReferences = async (name: ResourceName, input: Record<string, unknown>): Promise<void> => {
    if (name === 'gallery' && typeof input.eventId === 'string' && input.eventId !== '') {
      const events = await deps.cms.events.read();
      if (!events.some((event) => event.id === input.eventId)) {
        throw new AppError(400, 'UNKNOWN_EVENT', 'Choose an existing event for this photo.');
      }
    }
  };

  const checkEvent = async (input: EventInput): Promise<void> => {
    const planets = await deps.cms.planets.read();
    if (!planets.some((planet) => planet.id === input.planetId)) throw new AppError(400, 'UNKNOWN_PLANET', 'Choose an existing planet.');
    const { opensAt, closesAt } = input.registration;
    if (opensAt && closesAt && Date.parse(opensAt) > Date.parse(closesAt)) {
      throw new AppError(400, 'INVALID_WINDOW', 'Registration cannot close before it opens.');
    }
  };

  const sendCsv = (res: import('express').Response, filename: string, columns: { key: string; header: string }[], rows: Record<string, unknown>[]) => {
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(toCsv(columns, rows));
  };

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: deps.config.uploadMaxBytes, files: 1, fields: 0, fieldNameSize: 50 },
  });

  router.use(requireAuth(deps.db));
  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  router.get('/overview', async (_req, res) => {
    const now = clock();
    const [events, team, gallery, announcements] = await Promise.all([
      deps.cms.events.read(),
      deps.cms.team.read(),
      deps.cms.gallery.read(),
      deps.cms.announcements.read(),
    ]);
    const counts = deps.registrations.eventCounts();
    const totals = { confirmed: 0, waitlisted: 0, checkedIn: 0 };
    for (const value of counts.values()) {
      totals.confirmed += value.confirmed;
      totals.waitlisted += value.waitlisted;
      totals.checkedIn += value.checkedIn;
    }
    const overview: OverviewData = {
      counts: {
        events: events.length,
        published: events.filter((event) => event.status === 'published').length,
        classified: events.filter(
          (event) => event.status === 'published' && !Object.values(effectiveReveal(event, now)).every(Boolean),
        ).length,
        team: team.length,
        gallery: gallery.length,
        announcements: announcements.length,
        ...totals,
      },
      events: events.map((event) => ({
        id: event.id,
        name: event.name,
        slug: event.slug,
        status: event.status,
        phase: phaseOf(event, now),
        registrationEnabled: event.registration.enabled,
        capacity: event.registration.capacity,
        waitlist: event.registration.waitlist,
        classified: !Object.values(effectiveReveal(event, now)).every(Boolean),
        counts: counts.get(event.id) ?? NO_COUNTS,
      })),
      recent: deps.registrations.recent(8).map((row) => ({
        publicId: row.public_id,
        fullName: row.full_name,
        eventId: row.event_id,
        status: row.status,
        createdAt: new Date(row.created_at).toISOString(),
      })),
    };
    res.json(overview);
  });

  router.get('/events', async (_req, res) => {
    const events = await deps.cms.events.read();
    const counts = deps.registrations.eventCounts();
    const items: AdminEvent[] = events.map((event) => ({ ...event, counts: counts.get(event.id) ?? NO_COUNTS }));
    res.json({ events: items });
  });

  router.get('/events/:id', async (req, res) => {
    const { id } = idParamSchema.parse(req.params);
    const event = (await deps.cms.events.read()).find((item) => item.id === id);
    if (!event) throw new AppError(404, 'NOT_FOUND', 'That event does not exist.');
    res.json({ event: { ...event, counts: deps.registrations.eventCounts().get(id) ?? NO_COUNTS } });
  });

  router.post('/events', adminOnly, async (req, res) => {
    const input = eventInputSchema.parse(req.body);
    await checkEvent(input);
    const events = await deps.cms.events.read();
    if (events.some((event) => event.slug === input.slug)) throw new AppError(409, 'SLUG_TAKEN', 'Another event already uses that URL.');
    const now = new Date(clock()).toISOString();
    const event: EventItem = { ...input, id: uniqueId(input.slug, events.map((item) => item.id)), createdAt: now, updatedAt: now };
    const next = await deps.cms.events.write((items) => [...items, event]);
    deps.cms.syncEventLimits(next);
    res.status(201).json({ event: { ...event, counts: NO_COUNTS } });
  });

  router.put('/events/:id', adminOnly, async (req, res) => {
    const { id } = idParamSchema.parse(req.params);
    const input = eventInputSchema.parse(req.body);
    await checkEvent(input);
    const events = await deps.cms.events.read();
    const existing = events.find((event) => event.id === id);
    if (!existing) throw new AppError(404, 'NOT_FOUND', 'That event does not exist.');
    if (events.some((event) => event.id !== id && event.slug === input.slug)) {
      throw new AppError(409, 'SLUG_TAKEN', 'Another event already uses that URL.');
    }
    const event: EventItem = { ...input, id, createdAt: existing.createdAt, updatedAt: new Date(clock()).toISOString() };
    const next = await deps.cms.events.write((items) => items.map((item) => (item.id === id ? event : item)));
    deps.cms.syncEventLimits(next);
    res.json({ event: { ...event, counts: deps.registrations.eventCounts().get(id) ?? NO_COUNTS } });
  });

  router.delete('/events/:id', adminOnly, async (req, res) => {
    const { id } = idParamSchema.parse(req.params);
    if (deps.registrations.countForEvent(id) > 0) {
      throw new AppError(409, 'HAS_REGISTRATIONS', 'This event has registrations. Archive it instead of deleting it.');
    }
    if (!(await deps.cms.events.remove(id))) throw new AppError(404, 'NOT_FOUND', 'That event does not exist.');
    deps.cms.syncEventLimits(await deps.cms.events.read());
    res.json({ ok: true });
  });

  router.get('/events/:id/registrations', async (req, res) => {
    const { id } = idParamSchema.parse(req.params);
    const query = eventRegistrationsQuerySchema.parse(req.query);
    const { items, total, counts } = deps.registrations.list(id, query);
    res.json({
      items: items.map(toRegistration),
      total,
      counts: { confirmed: counts.confirmed ?? 0, waitlisted: counts.waitlisted ?? 0, cancelled: counts.cancelled ?? 0, expired: counts.expired ?? 0 },
    });
  });

  router.get('/events/:id/registrations.csv', async (req, res) => {
    const { id } = idParamSchema.parse(req.params);
    const rows = deps.registrations.exportRows(id).map((row) => ({
      ...toRegistration(row),
      emailVerified: row.email_verified ? 'yes' : 'no',
      checkedInBy: row.checked_in_by ?? '',
      note: row.checkin_note ?? '',
    }));
    sendCsv(res, `${id}-registrations.csv`, REGISTRATION_COLUMNS, rows);
  });

  router.get('/events/:id/attendance.csv', async (req, res) => {
    const { id } = idParamSchema.parse(req.params);
    const rows = deps.registrations
      .exportRows(id)
      .filter((row) => row.checked_in_at !== null)
      .map((row) => ({
        ...toRegistration(row),
        checkedInBy: row.checked_in_by ?? '',
        note: row.checkin_note ?? '',
      }));
    sendCsv(res, `${id}-attendance.csv`, ATTENDANCE_COLUMNS, rows);
  });

  router.post('/registrations/:publicId/cancel', async (req, res) => {
    const publicId = publicIdSchema.parse(req.params.publicId);
    res.json(await deps.registrations.cancelByPublicId(publicId));
  });

  router.post('/checkin', async (req, res) => {
    const input = checkInSchema.parse(req.body);
    const admin = currentAdmin(req);
    res.json({ attendance: deps.registrations.checkIn(admin.id, input.code, input.eventId, input.note) });
  });

  router.get('/settings', async (_req, res) => {
    res.json({ settings: await deps.cms.getSettings() });
  });

  router.put('/settings', adminOnly, async (req, res) => {
    const input = settingsInputSchema.parse(req.body);
    res.json({ settings: await deps.cms.saveSettings({ ...input, id: 'settings' }) });
  });

  router.post('/uploads/:kind', adminOnly, upload.single('file'), async (req, res) => {
    const kind = uploadKind.parse(req.params.kind);
    if (!req.file) throw new AppError(400, 'FILE_REQUIRED', 'Choose an image to upload.');
    res.status(201).json(await saveUpload(deps.paths, kind, req.file.buffer));
  });

  router.get('/admins', adminOnly, (_req, res) => {
    const rows = deps.db.prepare('SELECT id, email, name, role, active, created_at, last_login_at FROM admins ORDER BY id').all() as AdminRow[];
    res.json({ admins: rows.map(toAccount) });
  });

  router.post('/admins', adminOnly, async (req, res) => {
    const input = adminCreateSchema.parse(req.body);
    if (deps.db.prepare('SELECT 1 FROM admins WHERE email = ?').get(input.email)) {
      throw new AppError(409, 'EMAIL_TAKEN', 'An account with that email already exists.');
    }
    const passwordHash = await hashPassword(input.password);
    const info = deps.db
      .prepare('INSERT INTO admins (email, name, password_hash, role, active, created_at) VALUES (?, ?, ?, ?, 1, ?)')
      .run(input.email, input.name, passwordHash, input.role, Date.now());
    const row = deps.db.prepare('SELECT * FROM admins WHERE id = ?').get(Number(info.lastInsertRowid)) as AdminRow;
    res.status(201).json({ admin: toAccount(row) });
  });

  router.patch('/admins/:id', adminOnly, async (req, res) => {
    const id = adminIdSchema.parse(req.params.id);
    const input = adminUpdateSchema.parse(req.body);
    const target = deps.db.prepare('SELECT * FROM admins WHERE id = ?').get(id) as AdminRow | undefined;
    if (!target) throw new AppError(404, 'NOT_FOUND', 'That account does not exist.');

    const isSelf = id === currentAdmin(req).id;
    if (isSelf && (input.role === 'organizer' || input.active === false)) {
      throw new AppError(400, 'SELF_LOCKOUT', 'You cannot remove your own admin access.');
    }
    const nextRole = input.role ?? target.role;
    const nextActive = input.active ?? Boolean(target.active);
    if (nextRole !== 'admin' || !nextActive) {
      const others = deps.db.prepare("SELECT COUNT(*) AS n FROM admins WHERE role = 'admin' AND active = 1 AND id != ?").get(id) as { n: number };
      if (others.n === 0) throw new AppError(409, 'LAST_ADMIN', 'At least one active admin account must remain.');
    }

    const passwordHash = input.password ? await hashPassword(input.password) : null;
    deps.db
      .prepare(
        'UPDATE admins SET name = COALESCE(?, name), role = COALESCE(?, role), active = COALESCE(?, active), password_hash = COALESCE(?, password_hash) WHERE id = ?',
      )
      .run(input.name ?? null, input.role ?? null, input.active === undefined ? null : input.active ? 1 : 0, passwordHash, id);
    deps.sessionStore.destroyForAdmin(id, isSelf ? req.sessionID : undefined);

    const row = deps.db.prepare('SELECT * FROM admins WHERE id = ?').get(id) as AdminRow;
    res.json({ admin: toAccount(row) });
  });

  router.delete('/admins/:id', adminOnly, (req, res) => {
    const id = adminIdSchema.parse(req.params.id);
    if (id === currentAdmin(req).id) throw new AppError(400, 'SELF_LOCKOUT', 'You cannot delete your own account.');
    const target = deps.db.prepare('SELECT * FROM admins WHERE id = ?').get(id) as AdminRow | undefined;
    if (!target) throw new AppError(404, 'NOT_FOUND', 'That account does not exist.');
    if (target.role === 'admin' && target.active) {
      const others = deps.db.prepare("SELECT COUNT(*) AS n FROM admins WHERE role = 'admin' AND active = 1 AND id != ?").get(id) as { n: number };
      if (others.n === 0) throw new AppError(409, 'LAST_ADMIN', 'At least one active admin account must remain.');
    }
    deps.sessionStore.destroyForAdmin(id);
    deps.db.prepare('DELETE FROM admins WHERE id = ?').run(id);
    res.json({ ok: true });
  });

  router.get('/outbox', adminOnly, async (_req, res) => {
    res.json({ messages: await listOutbox(deps.paths, 40) });
  });

  router.get('/:resource', async (req, res) => {
    const { def } = resourceOf(req.params.resource);
    res.json({ items: await def.store.read() });
  });

  router.post('/:resource', adminOnly, async (req, res) => {
    const { name, def } = resourceOf(req.params.resource);
    const input = def.schema.parse(req.body);
    await checkReferences(name, input);
    const items = await def.store.read();
    const item = { ...input, id: uniqueId(slugify(labelOf(input)), items.map((entry) => entry.id)) };
    await def.store.write((current) => [...current, item]);
    res.status(201).json({ item });
  });

  router.put('/:resource/:id', adminOnly, async (req, res) => {
    const { name, def } = resourceOf(req.params.resource);
    const { id } = idParamSchema.parse(req.params);
    const input = def.schema.parse(req.body);
    await checkReferences(name, input);
    const item = await def.store.update(id, () => ({ ...input, id }));
    if (!item) throw new AppError(404, 'NOT_FOUND', 'That item does not exist.');
    res.json({ item });
  });

  router.delete('/:resource/:id', adminOnly, async (req, res) => {
    const { name, def } = resourceOf(req.params.resource);
    const { id } = idParamSchema.parse(req.params);
    if (name === 'planets' && (await deps.cms.events.read()).some((event) => event.planetId === id)) {
      throw new AppError(409, 'IN_USE', 'Events are assigned to this planet. Reassign them first.');
    }
    if (!(await def.store.remove(id))) throw new AppError(404, 'NOT_FOUND', 'That item does not exist.');
    res.json({ ok: true });
  });

  return router;
}
