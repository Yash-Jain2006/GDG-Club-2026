import { createHash, randomBytes } from 'node:crypto';
import type { RegistrationFields, RegistrationInput, RegistrationStatus } from '../../shared/schemas.js';
import { AppError } from '../errors.js';
import { logger } from '../logger.js';
import type { Db } from '../storage/db.js';
import type { RegistrationMailJob } from './mailer.js';
import { parseTicketPayload, randomCode } from './tickets.js';

export interface RegistrationRow {
  id: number;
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
  verify_token_hash: string | null;
  verify_expires_at: number | null;
  manage_token_hash: string | null;
  created_at: number;
  updated_at: number;
  verified_at: number | null;
  cancelled_at: number | null;
}

export interface TicketRow {
  id: number;
  registration_id: number;
  ticket_code: string;
  issued_at: number;
  revoked_at: number | null;
}

export interface AttendanceRow {
  id: number;
  registration_id: number;
  event_id: string;
  checked_in_by: number;
  checked_in_at: number;
  note: string;
}

export interface AdminRegistrationRow extends RegistrationRow {
  ticket_code: string | null;
  checked_in_at: number | null;
}

export interface EventGate {
  open: boolean;
  requiredFields: (keyof RegistrationFields)[];
}

export interface CheckInResult {
  publicId: string;
  fullName: string;
  email: string;
  eventId: string;
  checkedInAt: string;
}

export interface ManageView {
  row: RegistrationRow;
  ticket: TicketRow | null;
  attendance: AttendanceRow | null;
  waitlistPosition: number | null;
}

export interface EventCounts {
  confirmed: number;
  waitlisted: number;
  checkedIn: number;
}

export interface RegistrationDeps {
  db: Db;
  verifyHoldMs: number;
  ticketSecret: string;
  notify: (job: RegistrationMailJob) => Promise<void>;
  now?: () => number;
}

const FIELD_LABELS: Record<keyof RegistrationFields, string> = {
  rollNumber: 'Roll number',
  phone: 'Phone number',
  department: 'Department',
  year: 'Year',
  teamName: 'Team name',
};

export function createRegistrationService(deps: RegistrationDeps) {
  const { db, verifyHoldMs, ticketSecret } = deps;
  const clock = deps.now ?? Date.now;
  const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
  const newToken = () => randomBytes(32).toString('hex');
  const newPublicId = (now: number) => `TV-${new Date(now + 330 * 60_000).getUTCFullYear()}-${randomCode(6)}`;

  const s = {
    findActive: db.prepare("SELECT * FROM registrations WHERE event_id = ? AND email = ? AND status IN ('confirmed', 'waitlisted')"),
    countConfirmed: db.prepare("SELECT COUNT(*) AS n FROM registrations WHERE event_id = ? AND status = 'confirmed'"),
    countForEvent: db.prepare('SELECT COUNT(*) AS n FROM registrations WHERE event_id = ?'),
    limit: db.prepare('SELECT capacity, waitlist FROM event_limits WHERE event_id = ?'),
    nextWaitlisted: db.prepare("SELECT * FROM registrations WHERE event_id = ? AND status = 'waitlisted' ORDER BY created_at, id LIMIT 1"),
    staleHolds: db.prepare("SELECT id, event_id FROM registrations WHERE status = 'confirmed' AND email_verified = 0 AND verify_expires_at < ?"),
    insert: db.prepare(
      `INSERT INTO registrations (public_id, event_id, full_name, email, roll_number, phone, department, year, team_name,
        status, email_verified, verify_token_hash, verify_expires_at, manage_token_hash, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)`,
    ),
    setManageToken: db.prepare('UPDATE registrations SET manage_token_hash = ?, updated_at = ? WHERE id = ?'),
    setVerifyToken: db.prepare('UPDATE registrations SET verify_token_hash = ?, verify_expires_at = ?, updated_at = ? WHERE id = ?'),
    promoteVerified: db.prepare("UPDATE registrations SET status = 'confirmed', updated_at = ? WHERE id = ?"),
    promoteUnverified: db.prepare(
      "UPDATE registrations SET status = 'confirmed', verify_token_hash = ?, verify_expires_at = ?, updated_at = ? WHERE id = ?",
    ),
    markVerified: db.prepare(
      'UPDATE registrations SET email_verified = 1, verify_token_hash = NULL, verify_expires_at = NULL, verified_at = ?, updated_at = ? WHERE id = ?',
    ),
    markCancelled: db.prepare("UPDATE registrations SET status = 'cancelled', cancelled_at = ?, updated_at = ? WHERE id = ?"),
    markExpired: db.prepare("UPDATE registrations SET status = 'expired', updated_at = ? WHERE id = ?"),
    findByVerify: db.prepare('SELECT * FROM registrations WHERE verify_token_hash = ?'),
    findByManage: db.prepare('SELECT * FROM registrations WHERE manage_token_hash = ?'),
    findByPublicId: db.prepare('SELECT * FROM registrations WHERE public_id = ?'),
    findByEmail: db.prepare("SELECT * FROM registrations WHERE email = ? AND status IN ('confirmed', 'waitlisted') ORDER BY created_at, id"),
    byId: db.prepare('SELECT * FROM registrations WHERE id = ?'),
    issueTicket: db.prepare(
      `INSERT INTO tickets (registration_id, ticket_code, issued_at) VALUES (?, ?, ?)
       ON CONFLICT(registration_id) DO UPDATE SET ticket_code = excluded.ticket_code, issued_at = excluded.issued_at, revoked_at = NULL`,
    ),
    ticketByRegistration: db.prepare('SELECT * FROM tickets WHERE registration_id = ?'),
    ticketByCode: db.prepare('SELECT * FROM tickets WHERE ticket_code = ?'),
    revokeTicket: db.prepare('UPDATE tickets SET revoked_at = ? WHERE registration_id = ? AND revoked_at IS NULL'),
    attendanceByRegistration: db.prepare('SELECT * FROM attendance WHERE registration_id = ?'),
    insertAttendance: db.prepare(
      'INSERT INTO attendance (registration_id, event_id, checked_in_by, checked_in_at, note) VALUES (?, ?, ?, ?, ?)',
    ),
    waitlistPosition: db.prepare(
      "SELECT COUNT(*) AS n FROM registrations WHERE event_id = ? AND status = 'waitlisted' AND (created_at < ? OR (created_at = ? AND id < ?))",
    ),
    eventCounts: db.prepare(
      `SELECT r.event_id AS event_id,
              SUM(r.status = 'confirmed') AS confirmed,
              SUM(r.status = 'waitlisted') AS waitlisted,
              (SELECT COUNT(*) FROM attendance a WHERE a.event_id = r.event_id) AS checked_in
       FROM registrations r GROUP BY r.event_id`,
    ),
    recent: db.prepare('SELECT * FROM registrations ORDER BY created_at DESC, id DESC LIMIT ?'),
  };

  const count = (row: { n: number }) => row.n;

  function issueTicket(registrationId: number, now: number): string {
    const code = randomCode(16);
    s.issueTicket.run(registrationId, code, now);
    return code;
  }

  function promoteWaitlist(eventId: string, now: number, jobs: RegistrationMailJob[]): void {
    const limit = s.limit.get(eventId) as { capacity: number; waitlist: number } | undefined;
    if (!limit || limit.capacity === 0) return;
    let confirmed = count(s.countConfirmed.get(eventId) as { n: number });
    while (confirmed < limit.capacity) {
      const next = s.nextWaitlisted.get(eventId) as RegistrationRow | undefined;
      if (!next) break;
      const manageToken = newToken();
      s.setManageToken.run(hashToken(manageToken), now, next.id);
      if (next.email_verified) {
        s.promoteVerified.run(now, next.id);
        issueTicket(next.id, now);
        jobs.push({ kind: 'promoted', to: next.email, eventId, manageToken });
      } else {
        const verifyToken = newToken();
        s.promoteUnverified.run(hashToken(verifyToken), now + verifyHoldMs, now, next.id);
        jobs.push({ kind: 'promoted', to: next.email, eventId, manageToken, verifyToken });
      }
      confirmed += 1;
    }
  }

  function expireHolds(now: number, jobs: RegistrationMailJob[]): void {
    const stale = s.staleHolds.all(now) as { id: number; event_id: string }[];
    for (const row of stale) s.markExpired.run(now, row.id);
    for (const eventId of new Set(stale.map((row) => row.event_id))) promoteWaitlist(eventId, now, jobs);
  }

  async function flush(jobs: RegistrationMailJob[]): Promise<void> {
    for (const job of jobs) await deps.notify(job);
  }

  async function flushQuiet(jobs: RegistrationMailJob[]): Promise<void> {
    for (const job of jobs) {
      try {
        await deps.notify(job);
      } catch (err) {
        logger.error('could not send a notification', { kind: job.kind, error: err instanceof Error ? err.message : String(err) });
      }
    }
  }

  async function flushRequired(jobs: RegistrationMailJob[]): Promise<void> {
    try {
      await flush(jobs);
    } catch (err) {
      logger.error('could not send the confirmation email', { error: err instanceof Error ? err.message : String(err) });
      throw new AppError(502, 'EMAIL_FAILED', 'Your request was saved but the email could not be sent. Please try again in a moment.');
    }
  }

  function cancelRow(row: RegistrationRow, now: number, jobs: RegistrationMailJob[]): RegistrationStatus {
    if (row.status === 'cancelled' || row.status === 'expired') return row.status;
    const wasConfirmed = row.status === 'confirmed';
    s.markCancelled.run(now, now, row.id);
    s.revokeTicket.run(now, row.id);
    if (wasConfirmed) promoteWaitlist(row.event_id, now, jobs);
    return 'cancelled';
  }

  async function register(input: RegistrationInput, gate: EventGate): Promise<{ status: RegistrationStatus; created: boolean }> {
    if (!gate.open) throw new AppError(409, 'REGISTRATION_CLOSED', 'Registration for this event is closed.');
    for (const field of gate.requiredFields) {
      if (!input[field].trim()) throw new AppError(400, 'MISSING_FIELD', `${FIELD_LABELS[field]} is required for this event.`);
    }
    const now = clock();
    const verifyToken = newToken();
    const manageToken = newToken();
    const jobs: RegistrationMailJob[] = [];

    const attempt = () =>
      db
        .transaction(() => {
          expireHolds(now, jobs);
          const existing = s.findActive.get(input.eventId, input.email) as RegistrationRow | undefined;
          if (existing) {
            s.setManageToken.run(hashToken(manageToken), now, existing.id);
            let needsVerify = false;
            if (!existing.email_verified) {
              s.setVerifyToken.run(hashToken(verifyToken), now + verifyHoldMs, now, existing.id);
              needsVerify = true;
            }
            return { status: existing.status, created: false, needsVerify };
          }
          const limit = s.limit.get(input.eventId) as { capacity: number; waitlist: number } | undefined;
          const capacity = limit?.capacity ?? 0;
          const confirmed = count(s.countConfirmed.get(input.eventId) as { n: number });
          let status: RegistrationStatus;
          if (capacity === 0 || confirmed < capacity) status = 'confirmed';
          else if (limit?.waitlist) status = 'waitlisted';
          else throw new AppError(409, 'EVENT_FULL', 'This event is full.');
          s.insert.run(
            newPublicId(now),
            input.eventId,
            input.fullName,
            input.email,
            input.rollNumber,
            input.phone,
            input.department,
            input.year,
            input.teamName,
            status,
            hashToken(verifyToken),
            now + verifyHoldMs,
            hashToken(manageToken),
            now,
            now,
          );
          return { status, created: true, needsVerify: true };
        })
        .immediate();

    let outcome: ReturnType<typeof attempt> | undefined;
    for (let retry = 0; retry < 4; retry += 1) {
      try {
        outcome = attempt();
        break;
      } catch (err) {
        const message = err instanceof Error ? err.message : '';
        if (retry < 3 && message.includes('registrations.public_id')) continue;
        throw err;
      }
    }
    if (!outcome) throw new AppError(500, 'REGISTRATION_FAILED', 'Could not create the registration.');

    if (outcome.created) jobs.push({ kind: 'verify', to: input.email, eventId: input.eventId, manageToken, verifyToken });
    else jobs.push({ kind: 'already', to: input.email, eventId: input.eventId, manageToken, verifyToken: outcome.needsVerify ? verifyToken : undefined });
    await flushRequired(jobs);
    return { status: outcome.status, created: outcome.created };
  }

  async function verify(token: string): Promise<{ publicId: string; status: RegistrationStatus; ticketCode: string | null; manageToken: string }> {
    const now = clock();
    const jobs: RegistrationMailJob[] = [];
    const manageToken = newToken();
    const outcome = db
      .transaction(() => {
        const row = s.findByVerify.get(hashToken(token)) as RegistrationRow | undefined;
        if (!row) throw new AppError(400, 'INVALID_TOKEN', 'This verification link is not valid or has already been used.');
        if (row.status === 'cancelled' || row.status === 'expired') {
          return { error: new AppError(409, 'REGISTRATION_INACTIVE', 'This registration is no longer active.') };
        }
        if (row.verify_expires_at !== null && row.verify_expires_at < now) {
          if (row.status === 'confirmed' && !row.email_verified) {
            s.markExpired.run(now, row.id);
            promoteWaitlist(row.event_id, now, jobs);
          }
          return { error: new AppError(410, 'TOKEN_EXPIRED', 'This verification link has expired. Request a new one from the pass lookup page.') };
        }
        s.markVerified.run(now, now, row.id);
        s.setManageToken.run(hashToken(manageToken), now, row.id);
        const ticketCode = row.status === 'confirmed' ? issueTicket(row.id, now) : null;
        return { publicId: row.public_id, status: row.status, ticketCode };
      })
      .immediate();

    await flushQuiet(jobs);
    if ('error' in outcome) throw outcome.error;
    return { ...outcome, manageToken };
  }

  function manage(token: string): ManageView {
    const row = s.findByManage.get(hashToken(token)) as RegistrationRow | undefined;
    if (!row) throw new AppError(404, 'INVALID_TOKEN', 'This link is not valid.');
    const ticket = s.ticketByRegistration.get(row.id) as TicketRow | undefined;
    const attendance = s.attendanceByRegistration.get(row.id) as AttendanceRow | undefined;
    const waitlistPosition =
      row.status === 'waitlisted'
        ? count(s.waitlistPosition.get(row.event_id, row.created_at, row.created_at, row.id) as { n: number }) + 1
        : null;
    return { row, ticket: ticket && ticket.revoked_at === null ? ticket : null, attendance: attendance ?? null, waitlistPosition };
  }

  async function cancelByToken(token: string): Promise<{ publicId: string; status: RegistrationStatus }> {
    const now = clock();
    const jobs: RegistrationMailJob[] = [];
    const outcome = db
      .transaction(() => {
        const row = s.findByManage.get(hashToken(token)) as RegistrationRow | undefined;
        if (!row) throw new AppError(404, 'INVALID_TOKEN', 'This link is not valid.');
        return { publicId: row.public_id, status: cancelRow(row, now, jobs) };
      })
      .immediate();
    await flushQuiet(jobs);
    return outcome;
  }

  async function cancelByPublicId(publicId: string): Promise<{ publicId: string; status: RegistrationStatus }> {
    const now = clock();
    const jobs: RegistrationMailJob[] = [];
    const outcome = db
      .transaction(() => {
        const row = s.findByPublicId.get(publicId) as RegistrationRow | undefined;
        if (!row) throw new AppError(404, 'NOT_FOUND', 'Registration not found.');
        return { publicId: row.public_id, status: cancelRow(row, now, jobs) };
      })
      .immediate();
    await flushQuiet(jobs);
    return outcome;
  }

  async function lookup(email: string): Promise<void> {
    const now = clock();
    const jobs: RegistrationMailJob[] = [];
    db.transaction(() => {
      const rows = s.findByEmail.all(email) as RegistrationRow[];
      if (rows.length === 0) return;
      const entries = rows.map((row) => {
        const manageToken = newToken();
        s.setManageToken.run(hashToken(manageToken), now, row.id);
        if (row.email_verified) return { eventId: row.event_id, manageToken };
        const verifyToken = newToken();
        s.setVerifyToken.run(hashToken(verifyToken), now + verifyHoldMs, now, row.id);
        return { eventId: row.event_id, manageToken, verifyToken };
      });
      jobs.push({ kind: 'lookup', to: email, entries });
    }).immediate();
    await flushRequired(jobs);
  }

  function checkIn(adminId: number, input: string, eventId: string, note: string): CheckInResult {
    const ticketCode = parseTicketPayload(ticketSecret, input);
    if (!ticketCode) throw new AppError(400, 'INVALID_TICKET', 'That code is not a valid ticket.');
    const now = clock();
    return db
      .transaction(() => {
        const ticket = s.ticketByCode.get(ticketCode) as TicketRow | undefined;
        if (!ticket) throw new AppError(404, 'TICKET_NOT_FOUND', 'No ticket matches that code.');
        const row = s.byId.get(ticket.registration_id) as RegistrationRow;
        if (eventId && row.event_id !== eventId) throw new AppError(409, 'WRONG_EVENT', 'This ticket belongs to a different event.');
        if (ticket.revoked_at !== null || row.status !== 'confirmed' || !row.email_verified) {
          throw new AppError(409, 'TICKET_INACTIVE', 'This ticket is no longer active.');
        }
        const existing = s.attendanceByRegistration.get(row.id) as AttendanceRow | undefined;
        if (existing) {
          throw new AppError(409, 'ALREADY_CHECKED_IN', `${row.full_name} was already checked in at ${new Date(existing.checked_in_at).toISOString()}.`);
        }
        s.insertAttendance.run(row.id, row.event_id, adminId, now, note);
        return {
          publicId: row.public_id,
          fullName: row.full_name,
          email: row.email,
          eventId: row.event_id,
          checkedInAt: new Date(now).toISOString(),
        };
      })
      .immediate();
  }

  function list(eventId: string, query: { status: string; q: string; limit: number; offset: number }) {
    const filters = ['r.event_id = ?'];
    const params: unknown[] = [eventId];
    if (query.status !== 'all') {
      filters.push('r.status = ?');
      params.push(query.status);
    }
    if (query.q) {
      const like = `%${query.q.replace(/[%_\\]/g, '\\$&')}%`;
      filters.push("(r.full_name LIKE ? ESCAPE '\\' OR r.email LIKE ? ESCAPE '\\' OR r.public_id LIKE ? ESCAPE '\\' OR r.roll_number LIKE ? ESCAPE '\\')");
      params.push(like, like, like, like);
    }
    const where = filters.join(' AND ');
    const total = count(db.prepare(`SELECT COUNT(*) AS n FROM registrations r WHERE ${where}`).get(...params) as { n: number });
    const items = db
      .prepare(
        `SELECT r.*, t.ticket_code, a.checked_in_at
         FROM registrations r
         LEFT JOIN tickets t ON t.registration_id = r.id AND t.revoked_at IS NULL
         LEFT JOIN attendance a ON a.registration_id = r.id
         WHERE ${where} ORDER BY r.created_at DESC, r.id DESC LIMIT ? OFFSET ?`,
      )
      .all(...params, query.limit, query.offset) as AdminRegistrationRow[];
    const counts = Object.fromEntries(
      (db.prepare('SELECT status, COUNT(*) AS n FROM registrations WHERE event_id = ? GROUP BY status').all(eventId) as { status: string; n: number }[]).map(
        (row) => [row.status, row.n],
      ),
    );
    return { items, total, counts };
  }

  function exportRows(eventId: string) {
    return db
      .prepare(
        `SELECT r.*, t.ticket_code, a.checked_in_at, a.note AS checkin_note, adm.name AS checked_in_by
         FROM registrations r
         LEFT JOIN tickets t ON t.registration_id = r.id AND t.revoked_at IS NULL
         LEFT JOIN attendance a ON a.registration_id = r.id
         LEFT JOIN admins adm ON adm.id = a.checked_in_by
         WHERE r.event_id = ? ORDER BY r.created_at, r.id`,
      )
      .all(eventId) as (AdminRegistrationRow & { checkin_note: string | null; checked_in_by: string | null })[];
  }

  function eventCounts(): Map<string, EventCounts> {
    const rows = s.eventCounts.all() as { event_id: string; confirmed: number; waitlisted: number; checked_in: number }[];
    return new Map(rows.map((row) => [row.event_id, { confirmed: row.confirmed, waitlisted: row.waitlisted, checkedIn: row.checked_in }]));
  }

  async function sweep(): Promise<void> {
    const jobs: RegistrationMailJob[] = [];
    db.transaction(() => expireHolds(clock(), jobs)).immediate();
    await flushQuiet(jobs);
  }

  return {
    register,
    verify,
    manage,
    cancelByToken,
    cancelByPublicId,
    lookup,
    checkIn,
    list,
    exportRows,
    eventCounts,
    countForEvent: (eventId: string) => count(s.countForEvent.get(eventId) as { n: number }),
    recent: (limit: number) => s.recent.all(limit) as RegistrationRow[],
    sweep,
  };
}

export type RegistrationService = ReturnType<typeof createRegistrationService>;
