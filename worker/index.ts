import { Hono, type Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { z } from 'zod';
import {
  adminCreateSchema,
  adminIdSchema,
  adminUpdateSchema,
  announcementInputSchema,
  checkInSchema,
  eventInputSchema,
  galleryItemInputSchema,
  idParamSchema,
  loginSchema,
  lookupSchema,
  planetInputSchema,
  registrationInputSchema,
  settingsSchema,
  slugParamSchema,
  teamMemberInputSchema,
  tokenBodySchema,
  tokenSchema,
  type AdminAccount,
  type OverviewData,
  type AdminRegistration,
  type AdminUser,
  type BootstrapData,
  type EventItem,
  type RegistrationStatus,
} from '../shared/schemas.js';
import { AppError } from '../server/errors.js';
import { toCsv } from '../server/services/csv.js';
import { phaseOf, registrationGate, sortPublicEvents, toPublicEvent } from '../server/services/events.js';
import { D1Cms, slugify, uniqueId } from './cms.js';
import { hashPassword, randomHex, timingSafeEqualBytes, verifyPassword } from './crypto.js';
import { D1Registrations } from './registrations.js';

export interface WorkerEnv {
  DB: D1Database;
  ASSETS: Fetcher;
  PUBLIC_URL?: string;
  ALLOWED_ORIGINS?: string;
  SESSION_SECRET?: string;
  TICKET_SECRET?: string;
  BOOTSTRAP_ADMIN_EMAIL?: string;
  BOOTSTRAP_ADMIN_PASSWORD?: string;
  BOOTSTRAP_ADMIN_NAME?: string;
}

interface SessionData {
  csrfToken?: string;
  adminId?: number;
}

interface AdminRow {
  id: number;
  email: string;
  name: string;
  role: 'admin' | 'organizer';
  active: number;
  password_hash: string;
  created_at: number;
  last_login_at: number | null;
}

const COOKIE_NAME = 'tv.sid';
const ADMIN_SESSION_MS = 12 * 3_600_000;
const ANON_SESSION_MS = 2 * 3_600_000;
const encoder = new TextEncoder();

type AppEnv = { Bindings: WorkerEnv; Variables: { admin?: AdminUser; sessionId?: string; sessionData?: SessionData } };
const app = new Hono<AppEnv>();

function toAccount(row: AdminRow): AdminAccount {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
    active: Boolean(row.active),
    createdAt: new Date(row.created_at).toISOString(),
    lastLoginAt: row.last_login_at ? new Date(row.last_login_at).toISOString() : null,
  };
}

function allowedOriginsOf(env: WorkerEnv, requestUrl: string): Set<string> {
  const origins = new Set<string>([new URL(requestUrl).origin]);
  if (env.PUBLIC_URL) {
    try {
      origins.add(new URL(env.PUBLIC_URL).origin);
    } catch {
      // ignore invalid PUBLIC_URL
    }
  }
  if (env.ALLOWED_ORIGINS) {
    for (const part of env.ALLOWED_ORIGINS.split(',')) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      try {
        origins.add(new URL(trimmed).origin);
      } catch {
        // ignore
      }
    }
  }
  return origins;
}

async function ensureBootstrapAdmin(env: WorkerEnv): Promise<void> {
  const email = env.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase();
  const password = env.BOOTSTRAP_ADMIN_PASSWORD;
  if (!email || !password) return;
  const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM admins').first<{ n: number }>();
  if ((count?.n ?? 0) > 0) return;
  const hash = await hashPassword(password);
  await env.DB
    .prepare('INSERT INTO admins (email, name, password_hash, role, active, created_at) VALUES (?, ?, ?, ?, 1, ?)')
    .bind(email, env.BOOTSTRAP_ADMIN_NAME?.trim() || 'Club Admin', hash, 'admin', Date.now())
    .run();
}

async function loadSession(c: Context<{ Bindings: WorkerEnv; Variables: { admin?: AdminUser; sessionId?: string; sessionData?: SessionData } }>) {
  const sid = getCookie(c, COOKIE_NAME);
  if (!sid || !/^[a-f0-9]{32,64}$/.test(sid)) return { sid: null, data: {} as SessionData };
  const row = await c.env.DB.prepare('SELECT data, expires_at FROM sessions WHERE sid = ?').bind(sid).first<{ data: string; expires_at: number }>();
  if (!row || row.expires_at <= Date.now()) {
    if (row) await c.env.DB.prepare('DELETE FROM sessions WHERE sid = ?').bind(sid).run();
    return { sid: null, data: {} as SessionData };
  }
  try {
    return { sid, data: JSON.parse(row.data) as SessionData };
  } catch {
    return { sid: null, data: {} as SessionData };
  }
}

async function saveSession(
  c: Context<AppEnv>,
  sid: string,
  data: SessionData,
  ttlMs: number,
  adminId?: number,
): Promise<void> {
  const now = Date.now();
  await c.env.DB
    .prepare(
      'INSERT INTO sessions (sid, data, expires_at, admin_id, ip, user_agent, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(sid) DO UPDATE SET data = excluded.data, expires_at = excluded.expires_at, admin_id = excluded.admin_id',
    )
    .bind(sid, JSON.stringify(data), now + ttlMs, adminId ?? null, c.req.header('cf-connecting-ip') ?? '', c.req.header('user-agent') ?? '', now)
    .run();

  const isHttps = new URL(c.req.url).protocol === 'https:';
  setCookie(c, COOKIE_NAME, sid, {
    path: '/',
    httpOnly: true,
    sameSite: 'Lax',
    secure: isHttps,
    maxAge: Math.floor(ttlMs / 1000),
  });
}

// Security headers & structured logging
app.use('*', async (c, next) => {
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Frame-Options', 'SAMEORIGIN');
  c.header('Referrer-Policy', 'no-referrer');
  c.header(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'; worker-src 'self' blob:",
  );
  if (c.req.path.startsWith('/api/')) {
    c.header('Cache-Control', 'no-store');
  }
});

// Error handler
app.onError((err, c) => {
  if (err instanceof AppError) {
    return c.json({ error: { code: err.code, message: err.message, issues: err.issues } }, err.status as 400);
  }
  if (err instanceof z.ZodError) {
    return c.json(
      {
        error: {
          code: 'VALIDATION_ERROR',
          message: err.issues[0]?.message ?? 'Invalid request',
          issues: err.issues.map((i) => ({ path: i.path.filter((p): p is string | number => typeof p === 'string' || typeof p === 'number'), message: i.message })),
        },
      },
      400,
    );
  }
  console.log(JSON.stringify({ level: 'error', path: c.req.path, message: err instanceof Error ? err.message : String(err) }));
  return c.json({ error: { code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.' } }, 500);
});

// CSRF guard for mutating /api/* requests
app.use('/api/*', async (c, next) => {
  const { sid, data } = await loadSession(c);
  if (sid) {
    c.set('sessionId', sid);
    c.set('sessionData', data);
  }
  if (c.req.method === 'GET' || c.req.method === 'HEAD' || c.req.method === 'OPTIONS') {
    await next();
    return;
  }
  const origin = c.req.header('origin');
  if (origin && !allowedOriginsOf(c.env, c.req.url).has(origin)) {
    throw new AppError(403, 'BAD_ORIGIN', 'This request came from an unexpected origin.');
  }
  const expected = data.csrfToken;
  const provided = c.req.header('x-csrf-token');
  if (!expected || !provided || !timingSafeEqualBytes(encoder.encode(expected), encoder.encode(provided))) {
    throw new AppError(403, 'CSRF_INVALID', 'Your session expired. Refresh the page and try again.');
  }
  await next();
});

// Health
app.get('/api/health', async (c) => {
  await c.env.DB.prepare('SELECT 1').first();
  return c.json({ status: 'ok', version: '1.0.0', checks: { database: 'ok', storage: 'd1' }, time: new Date().toISOString() });
});

// Auth routes
app.get('/api/auth/csrf', async (c) => {
  let sid = c.get('sessionId');
  const data = c.get('sessionData') ?? {};
  if (!sid || !data.csrfToken) {
    sid = sid ?? randomHex(24);
    data.csrfToken = data.csrfToken ?? randomHex(32);
    await saveSession(c, sid, data, data.adminId ? ADMIN_SESSION_MS : ANON_SESSION_MS, data.adminId);
  }
  return c.json({ token: data.csrfToken });
});

app.post('/api/auth/login', async (c) => {
  await ensureBootstrapAdmin(c.env);
  const input = loginSchema.parse(await c.req.json());
  const row = await c.env.DB.prepare('SELECT * FROM admins WHERE email = ?').bind(input.email).first<AdminRow>();
  const ok = row ? await verifyPassword(row.password_hash, input.password) : false;
  if (!row || !row.active || !ok) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Email or password is wrong.');
  }
  const oldSid = c.get('sessionId');
  if (oldSid) await c.env.DB.prepare('DELETE FROM sessions WHERE sid = ?').bind(oldSid).run();

  const newSid = randomHex(24);
  const csrfToken = randomHex(32);
  await saveSession(c, newSid, { adminId: row.id, csrfToken }, ADMIN_SESSION_MS, row.id);
  await c.env.DB.prepare('UPDATE admins SET last_login_at = ? WHERE id = ?').bind(Date.now(), row.id).run();
  return c.json({ admin: { id: row.id, email: row.email, name: row.name, role: row.role }, csrfToken });
});

app.post('/api/auth/logout', async (c) => {
  const sid = c.get('sessionId');
  if (sid) await c.env.DB.prepare('DELETE FROM sessions WHERE sid = ?').bind(sid).run();
  deleteCookie(c, COOKIE_NAME, { path: '/' });
  return c.json({ ok: true });
});

app.get('/api/auth/session', async (c) => {
  const data = c.get('sessionData');
  if (!data?.adminId) return c.json({ admin: null });
  const row = await c.env.DB.prepare('SELECT id, email, name, role, active FROM admins WHERE id = ?').bind(data.adminId).first<AdminRow>();
  if (!row || !row.active) return c.json({ admin: null });
  return c.json({ admin: { id: row.id, email: row.email, name: row.name, role: row.role } });
});

const requireAdminAuth = async (c: Context<{ Bindings: WorkerEnv; Variables: { admin?: AdminUser; sessionData?: SessionData } }>) => {
  const data = c.get('sessionData');
  if (!data?.adminId) throw new AppError(401, 'UNAUTHORIZED', 'Sign in to continue.');
  const row = await c.env.DB.prepare('SELECT id, email, name, role, active FROM admins WHERE id = ?').bind(data.adminId).first<AdminRow>();
  if (!row || !row.active) throw new AppError(401, 'UNAUTHORIZED', 'Sign in to continue.');
  const admin: AdminUser = { id: row.id, email: row.email, name: row.name, role: row.role };
  c.set('admin', admin);
  return admin;
};

const requireAdminRole = async (c: Context<{ Bindings: WorkerEnv; Variables: { admin?: AdminUser; sessionData?: SessionData } }>) => {
  const admin = await requireAdminAuth(c);
  if (admin.role !== 'admin') throw new AppError(403, 'FORBIDDEN', 'Only admins can do that.');
  return admin;
};

// Public CMS + Events
function helpers(c: Context<AppEnv>) {
  const cms = new D1Cms(c.env.DB);
  const publicUrl = c.env.PUBLIC_URL || new URL(c.req.url).origin;
  const ticketSecret = c.env.TICKET_SECRET || c.env.SESSION_SECRET || 'gdg-default-ticket-secret';
  const registrations = new D1Registrations(c.env.DB, cms, publicUrl, ticketSecret);
  return { cms, registrations };
}

async function publicEventsList(cms: D1Cms, registrations: D1Registrations) {
  const now = Date.now();
  const counts = await registrations.eventCounts();
  const events = (await cms.events.read()).filter((e) => e.status === 'published');
  return sortPublicEvents(events.map((e) => toPublicEvent(e, now, counts.get(e.id)?.confirmed ?? 0)));
}

app.get('/api/bootstrap', async (c) => {
  const { cms, registrations } = helpers(c);
  const now = Date.now();
  const [settings, planetsRaw, events, teamRaw, galleryRaw, annRaw] = await Promise.all([
    cms.getSettings(),
    cms.planets.read(),
    publicEventsList(cms, registrations),
    cms.team.read(),
    cms.gallery.read(),
    cms.announcements.read(),
  ]);
  const payload: BootstrapData = {
    serverTime: new Date(now).toISOString(),
    settings,
    planets: planetsRaw.filter((p) => p.visible).sort((a, b) => a.orbit - b.orbit),
    events,
    team: teamRaw.filter((m) => m.visible).sort((a, b) => a.order - b.order),
    gallery: galleryRaw.filter((g) => g.visible).sort((a, b) => a.order - b.order || (a.takenAt < b.takenAt ? 1 : -1)),
    announcements: annRaw
      .filter((a) => a.visible && (a.expiresAt === '' || Date.parse(a.expiresAt) > now))
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || (Date.parse(b.publishedAt) || 0) - (Date.parse(a.publishedAt) || 0)),
  };
  return c.json(payload);
});

app.get('/api/events', async (c) => {
  const { cms, registrations } = helpers(c);
  return c.json({ events: await publicEventsList(cms, registrations) });
});

app.get('/api/events/:slug', async (c) => {
  const { slug } = slugParamSchema.parse({ slug: c.req.param('slug') });
  const { cms, registrations } = helpers(c);
  const event = (await publicEventsList(cms, registrations)).find((e) => e.slug === slug);
  if (!event) throw new AppError(404, 'EVENT_NOT_FOUND', 'That event does not exist.');
  return c.json({ event });
});

app.get('/api/team', async (c) => {
  const { cms } = helpers(c);
  const team = (await cms.team.read()).filter((m) => m.visible).sort((a, b) => a.order - b.order);
  return c.json({ team });
});

app.get('/api/gallery', async (c) => {
  const { cms } = helpers(c);
  const gallery = (await cms.gallery.read()).filter((g) => g.visible).sort((a, b) => a.order - b.order || (a.takenAt < b.takenAt ? 1 : -1));
  return c.json({ gallery });
});

app.get('/api/announcements', async (c) => {
  const { cms } = helpers(c);
  const now = Date.now();
  const announcements = (await cms.announcements.read())
    .filter((a) => a.visible && (a.expiresAt === '' || Date.parse(a.expiresAt) > now))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || (Date.parse(b.publishedAt) || 0) - (Date.parse(a.publishedAt) || 0));
  return c.json({ announcements });
});

app.get('/api/planets', async (c) => {
  const { cms } = helpers(c);
  const planets = (await cms.planets.read()).filter((p) => p.visible).sort((a, b) => a.orbit - b.orbit);
  return c.json({ planets });
});

app.get('/api/settings', async (c) => {
  const { cms } = helpers(c);
  return c.json({ settings: await cms.getSettings() });
});

// Registrations
const SENT = 'If that works, an email is on its way. Open it to confirm your seat or open your pass.';
const LOOKUP_SENT = 'If there are registrations for that email, a link to each pass is on its way.';

app.post('/api/registrations', async (c) => {
  const input = registrationInputSchema.parse(await c.req.json());
  if (input.website) return c.json({ ok: true, message: SENT }, 202);
  const { cms, registrations } = helpers(c);
  const event = (await cms.events.read()).find((e) => e.id === input.eventId);
  if (!event || event.status !== 'published') throw new AppError(404, 'EVENT_NOT_FOUND', 'That event does not exist.');
  await registrations.register(input, registrationGate(event, Date.now()));
  return c.json({ ok: true, message: SENT }, 202);
});

app.post('/api/registrations/verify', async (c) => {
  const { token } = tokenBodySchema.parse(await c.req.json());
  const { registrations } = helpers(c);
  return c.json(await registrations.verify(token));
});

app.get('/api/registrations/manage', async (c) => {
  const token = tokenSchema.parse(c.req.query('token'));
  const { registrations } = helpers(c);
  return c.json(await registrations.managePass(token));
});

app.post('/api/registrations/cancel', async (c) => {
  const { token } = tokenBodySchema.parse(await c.req.json());
  const { registrations } = helpers(c);
  return c.json(await registrations.cancelByToken(token));
});

app.post('/api/registrations/lookup', async (c) => {
  const { email } = lookupSchema.parse(await c.req.json());
  const { registrations } = helpers(c);
  await registrations.lookup(email);
  return c.json({ ok: true, message: LOOKUP_SENT });
});

// Admin API
app.use('/api/admin/*', async (c, next) => {
  await requireAdminAuth(c);
  await next();
});

app.get('/api/admin/overview', async (c) => {
  const { cms, registrations } = helpers(c);
  const now = Date.now();
  const [events, team, gallery, announcements, counts, regStats, recentRows] = await Promise.all([
    cms.events.read(),
    cms.team.read(),
    cms.gallery.read(),
    cms.announcements.read(),
    registrations.eventCounts(),
    c.env.DB.prepare("SELECT SUM(CASE WHEN status = 'confirmed' THEN 1 ELSE 0 END) AS confirmed, SUM(CASE WHEN status = 'waitlisted' THEN 1 ELSE 0 END) AS waitlisted FROM registrations").first<{ confirmed: number; waitlisted: number }>(),
    c.env.DB.prepare(
      `SELECT r.*, t.ticket_code, a.checked_in_at FROM registrations r
       LEFT JOIN tickets t ON t.registration_id = r.id
       LEFT JOIN attendance a ON a.registration_id = r.id
       ORDER BY r.created_at DESC LIMIT 8`,
    ).all<{
      public_id: string;
      event_id: string;
      full_name: string;
      email: string;
      roll_number: string;
      phone: string;
      department: string;
      year: string;
      team_name: string;
      status: RegistrationStatus;
      email_verified: number;
      created_at: number;
      verified_at: number | null;
      ticket_code: string | null;
      checked_in_at: number | null;
    }>(),
  ]);

  const adminEvents = events.map((event) => {
    const cRow = counts.get(event.id) ?? { confirmed: 0, waitlisted: 0, checkedIn: 0 };
    return {
      id: event.id,
      name: event.name,
      slug: event.slug,
      status: event.status,
      phase: phaseOf(event, now),
      registrationEnabled: event.registration.enabled,
      capacity: event.registration.capacity,
      waitlist: event.registration.waitlist,
      classified: Object.values(event.reveal).some((v) => !v),
      counts: cRow,
    };
  });

  const payload: OverviewData = {
    counts: {
      events: events.length,
      published: events.filter((e) => e.status === 'published').length,
      classified: adminEvents.filter((e) => e.classified).length,
      confirmed: Number(regStats?.confirmed ?? 0),
      waitlisted: Number(regStats?.waitlisted ?? 0),
      checkedIn: adminEvents.reduce((acc, e) => acc + e.counts.checkedIn, 0),
      team: team.length,
      gallery: gallery.length,
      announcements: announcements.length,
    },
    events: adminEvents,
    recent: recentRows.results.map((r) => ({
      publicId: r.public_id,
      fullName: r.full_name,
      eventId: r.event_id,
      status: r.status,
      createdAt: new Date(r.created_at).toISOString(),
    })),
  };
  return c.json(payload);
});

app.get('/api/admin/events', async (c) => {
  const { cms, registrations } = helpers(c);
  const now = Date.now();
  const [events, counts] = await Promise.all([cms.events.read(), registrations.eventCounts()]);
  return c.json({
    events: events.map((event) => ({
      ...event,
      phase: phaseOf(event, now),
      classified: Object.values(event.reveal).some((v) => !v),
      counts: counts.get(event.id) ?? { confirmed: 0, waitlisted: 0, checkedIn: 0 },
    })),
  });
});

app.get('/api/admin/events/:id', async (c) => {
  const { id } = idParamSchema.parse({ id: c.req.param('id') });
  const { cms, registrations } = helpers(c);
  const events = await cms.events.read();
  const event = events.find((e) => e.id === id);
  if (!event) throw new AppError(404, 'EVENT_NOT_FOUND', 'That event does not exist.');
  const counts = await registrations.eventCounts();
  return c.json({
    event: {
      ...event,
      phase: phaseOf(event, Date.now()),
      classified: Object.values(event.reveal).some((v) => !v),
      counts: counts.get(event.id) ?? { confirmed: 0, waitlisted: 0, checkedIn: 0 },
    },
  });
});

app.post('/api/admin/events', async (c) => {
  await requireAdminRole(c);
  const input = eventInputSchema.parse(await c.req.json());
  const { cms } = helpers(c);
  const events = await cms.events.read();
  const id = uniqueId('event', input.slug || input.name, new Set(events.map((e) => e.id)));
  const slug = uniqueId('event', input.slug || input.name, new Set(events.map((e) => e.slug)));
  const nowIso = new Date().toISOString();
  const created: EventItem = { ...input, id, slug, createdAt: nowIso, updatedAt: nowIso };
  await cms.events.write([...events, created]);
  return c.json({ event: created }, 201);
});

app.put('/api/admin/events/:id', async (c) => {
  await requireAdminRole(c);
  const { id } = idParamSchema.parse({ id: c.req.param('id') });
  const input = eventInputSchema.parse(await c.req.json());
  const { cms } = helpers(c);
  const events = await cms.events.read();
  const idx = events.findIndex((e) => e.id === id);
  if (idx === -1) throw new AppError(404, 'EVENT_NOT_FOUND', 'That event does not exist.');
  const updated: EventItem = { ...events[idx], ...input, id, updatedAt: new Date().toISOString() };
  events[idx] = updated;
  await cms.events.write(events);
  return c.json({ event: updated });
});

app.delete('/api/admin/events/:id', async (c) => {
  await requireAdminRole(c);
  const { id } = idParamSchema.parse({ id: c.req.param('id') });
  const { cms } = helpers(c);
  const events = await cms.events.read();
  await cms.events.write(events.filter((e) => e.id !== id));
  return c.json({ ok: true });
});

app.get('/api/admin/events/:id/registrations', async (c) => {
  const { id } = idParamSchema.parse({ id: c.req.param('id') });
  const limit = Math.min(500, Math.max(1, Number(c.req.query('limit') ?? 100)));
  const offset = Math.max(0, Number(c.req.query('offset') ?? 0));
  const { results } = await c.env.DB.prepare(
    `SELECT r.*, t.ticket_code, a.checked_in_at FROM registrations r
     LEFT JOIN tickets t ON t.registration_id = r.id
     LEFT JOIN attendance a ON a.registration_id = r.id
     WHERE r.event_id = ? ORDER BY r.created_at DESC LIMIT ? OFFSET ?`,
  )
    .bind(id, limit, offset)
    .all<{
      public_id: string;
      event_id: string;
      full_name: string;
      email: string;
      roll_number: string;
      phone: string;
      department: string;
      year: string;
      team_name: string;
      status: RegistrationStatus;
      email_verified: number;
      created_at: number;
      updated_at: number;
      verified_at: number | null;
      cancelled_at: number | null;
      ticket_code: string | null;
      checked_in_at: number | null;
    }>();

  const items: AdminRegistration[] = results.map((r) => ({
    publicId: r.public_id,
    eventId: r.event_id,
    fullName: r.full_name,
    email: r.email,
    rollNumber: r.roll_number,
    phone: r.phone,
    department: r.department,
    year: r.year,
    teamName: r.team_name,
    status: r.status,
    emailVerified: Boolean(r.email_verified),
    createdAt: new Date(r.created_at).toISOString(),
    updatedAt: new Date(r.updated_at).toISOString(),
    verifiedAt: r.verified_at ? new Date(r.verified_at).toISOString() : null,
    cancelledAt: r.cancelled_at ? new Date(r.cancelled_at).toISOString() : null,
    checkedInAt: r.checked_in_at ? new Date(r.checked_in_at).toISOString() : null,
    ticketCode: r.ticket_code ?? null,
  }));

  return c.json({
    total: items.length,
    counts: {
      confirmed: items.filter((i) => i.status === 'confirmed').length,
      waitlisted: items.filter((i) => i.status === 'waitlisted').length,
      cancelled: items.filter((i) => i.status === 'cancelled').length,
      expired: items.filter((i) => i.status === 'expired').length,
    },
    items,
  });
});

app.get('/api/admin/events/:id/registrations.csv', async (c) => {
  const { id } = idParamSchema.parse({ id: c.req.param('id') });
  const { results } = await c.env.DB.prepare('SELECT * FROM registrations WHERE event_id = ? ORDER BY created_at').bind(id).all<Record<string, unknown>>();
  const csv = toCsv(
    [
      { key: 'public_id', header: 'Registration ID' },
      { key: 'full_name', header: 'Name' },
      { key: 'email', header: 'Email' },
      { key: 'roll_number', header: 'Roll number' },
      { key: 'status', header: 'Status' },
    ],
    results,
  );
  return new Response(csv, {
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${id}-registrations.csv"`, 'Cache-Control': 'no-store' },
  });
});

app.post('/api/admin/registrations/:publicId/cancel', async (c) => {
  const { registrations } = helpers(c);
  return c.json(await registrations.cancelByPublicId(c.req.param('publicId')));
});

app.post('/api/admin/checkin', async (c) => {
  const admin = c.get('admin')!;
  const input = checkInSchema.parse(await c.req.json());
  const { registrations } = helpers(c);
  return c.json(await registrations.checkIn(input.code, admin.id, input.eventId, input.note));
});

app.get('/api/admin/settings', async (c) => {
  const { cms } = helpers(c);
  return c.json({ settings: await cms.getSettings() });
});

app.put('/api/admin/settings', async (c) => {
  await requireAdminRole(c);
  const input = settingsSchema.parse(await c.req.json());
  const { cms } = helpers(c);
  return c.json({ settings: await cms.saveSettings(input) });
});

app.post('/api/admin/uploads/:kind', async (c) => {
  await requireAdminRole(c);
  const kind = c.req.param('kind');
  const form = await c.req.formData();
  const file = form.get('file');
  if (!(file instanceof File)) throw new AppError(400, 'NO_FILE', 'Upload an image file.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.byteLength > 2 * 1024 * 1024) throw new AppError(413, 'FILE_TOO_LARGE', 'Image must be under 2 MB.');
  const id = `${randomHex(12)}.bin`;
  await c.env.DB.prepare('INSERT INTO uploads (id, kind, content_type, data, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(id, kind, file.type || 'image/png', bytes, Date.now())
    .run();
  return c.json({ url: `/uploads/${id}` }, 201);
});

app.get('/uploads/:id', async (c) => {
  const row = await c.env.DB.prepare('SELECT content_type, data FROM uploads WHERE id = ?').bind(c.req.param('id')).first<{ content_type: string; data: ArrayBuffer }>();
  if (!row) return c.notFound();
  return new Response(row.data, { headers: { 'Content-Type': row.content_type, 'Cache-Control': 'public, max-age=2592000, immutable' } });
});

app.get('/api/admin/admins', async (c) => {
  await requireAdminRole(c);
  const { results } = await c.env.DB.prepare('SELECT id, email, name, role, active, created_at, last_login_at FROM admins ORDER BY id').all<AdminRow>();
  return c.json({ admins: results.map(toAccount) });
});

app.post('/api/admin/admins', async (c) => {
  await requireAdminRole(c);
  const input = adminCreateSchema.parse(await c.req.json());
  const exists = await c.env.DB.prepare('SELECT 1 FROM admins WHERE email = ?').bind(input.email).first();
  if (exists) throw new AppError(409, 'EMAIL_TAKEN', 'An account with that email already exists.');
  const hash = await hashPassword(input.password);
  const info = await c.env.DB
    .prepare('INSERT INTO admins (email, name, password_hash, role, active, created_at) VALUES (?, ?, ?, ?, 1, ?)')
    .bind(input.email, input.name, hash, input.role, Date.now())
    .run();
  const row = await c.env.DB.prepare('SELECT * FROM admins WHERE id = ?').bind(info.meta.last_row_id).first<AdminRow>();
  return c.json({ admin: toAccount(row!) }, 201);
});

app.patch('/api/admin/admins/:id', async (c) => {
  const current = await requireAdminRole(c);
  const id = adminIdSchema.parse(c.req.param('id'));
  const input = adminUpdateSchema.parse(await c.req.json());
  const target = await c.env.DB.prepare('SELECT * FROM admins WHERE id = ?').bind(id).first<AdminRow>();
  if (!target) throw new AppError(404, 'NOT_FOUND', 'That account does not exist.');
  if (id === current.id && (input.role === 'organizer' || input.active === false)) {
    throw new AppError(400, 'SELF_LOCKOUT', 'You cannot remove your own admin access.');
  }
  const hash = input.password ? await hashPassword(input.password) : null;
  await c.env.DB
    .prepare('UPDATE admins SET name = COALESCE(?, name), role = COALESCE(?, role), active = COALESCE(?, active), password_hash = COALESCE(?, password_hash) WHERE id = ?')
    .bind(input.name ?? null, input.role ?? null, input.active === undefined ? null : input.active ? 1 : 0, hash, id)
    .run();
  await c.env.DB.prepare('DELETE FROM sessions WHERE admin_id = ?').bind(id).run();
  const updated = await c.env.DB.prepare('SELECT * FROM admins WHERE id = ?').bind(id).first<AdminRow>();
  return c.json({ admin: toAccount(updated!) });
});

app.delete('/api/admin/admins/:id', async (c) => {
  const current = await requireAdminRole(c);
  const id = adminIdSchema.parse(c.req.param('id'));
  if (id === current.id) throw new AppError(400, 'SELF_LOCKOUT', 'You cannot delete your own account.');
  await c.env.DB.prepare('DELETE FROM sessions WHERE admin_id = ?').bind(id).run();
  await c.env.DB.prepare('DELETE FROM admins WHERE id = ?').bind(id).run();
  return c.json({ ok: true });
});

app.get('/api/admin/outbox', async (c) => {
  await requireAdminRole(c);
  const { results } = await c.env.DB.prepare('SELECT id, to_email, subject, text_body, html_body, created_at FROM outbox ORDER BY created_at DESC LIMIT 100').all<{
    id: string;
    to_email: string;
    subject: string;
    text_body: string;
    html_body: string;
    created_at: number;
  }>();
  return c.json({
    messages: results.map((m) => ({
      id: m.id,
      to: m.to_email,
      subject: m.subject,
      text: m.text_body,
      html: m.html_body,
      createdAt: new Date(m.created_at).toISOString(),
    })),
  });
});

// Generic CMS resource CRUD (team, announcements, gallery, planets)
const RESOURCE_SCHEMAS = {
  team: teamMemberInputSchema,
  announcements: announcementInputSchema,
  gallery: galleryItemInputSchema,
  planets: planetInputSchema,
} as const;
type ResourceKind = keyof typeof RESOURCE_SCHEMAS;

app.get('/api/admin/:resource', async (c) => {
  const kind = c.req.param('resource') as ResourceKind;
  if (!(kind in RESOURCE_SCHEMAS)) throw new AppError(404, 'NOT_FOUND', 'Unknown resource.');
  const { cms } = helpers(c);
  return c.json({ items: await cms[kind].read() });
});

app.post('/api/admin/:resource', async (c) => {
  await requireAdminRole(c);
  const kind = c.req.param('resource') as ResourceKind;
  if (!(kind in RESOURCE_SCHEMAS)) throw new AppError(404, 'NOT_FOUND', 'Unknown resource.');
  const input = RESOURCE_SCHEMAS[kind].parse(await c.req.json());
  const { cms } = helpers(c);
  const items = (await cms[kind].read()) as { id: string }[];
  const base = 'name' in input ? input.name : input.title;
  const id = uniqueId(kind, base, new Set(items.map((i) => i.id)));
  const created = { ...input, id };
  await cms[kind].write([...items, created] as never);
  return c.json({ item: created }, 201);
});

app.put('/api/admin/:resource/:id', async (c) => {
  await requireAdminRole(c);
  const kind = c.req.param('resource') as ResourceKind;
  if (!(kind in RESOURCE_SCHEMAS)) throw new AppError(404, 'NOT_FOUND', 'Unknown resource.');
  const id = c.req.param('id');
  const input = RESOURCE_SCHEMAS[kind].parse(await c.req.json());
  const { cms } = helpers(c);
  const items = (await cms[kind].read()) as { id: string }[];
  const idx = items.findIndex((i) => i.id === id);
  if (idx === -1) throw new AppError(404, 'NOT_FOUND', 'Item not found.');
  const updated = { ...items[idx], ...input, id };
  items[idx] = updated;
  await cms[kind].write(items as never);
  return c.json({ item: updated });
});

app.delete('/api/admin/:resource/:id', async (c) => {
  await requireAdminRole(c);
  const kind = c.req.param('resource') as ResourceKind;
  if (!(kind in RESOURCE_SCHEMAS)) throw new AppError(404, 'NOT_FOUND', 'Unknown resource.');
  const id = c.req.param('id');
  const { cms } = helpers(c);
  const items = (await cms[kind].read()) as { id: string }[];
  await cms[kind].write(items.filter((i) => i.id !== id) as never);
  return c.json({ ok: true });
});

// Fallback to Cloudflare Workers Static Assets (SPA)
app.all('*', async (c) => c.env.ASSETS.fetch(c.req.raw));

export default app;
