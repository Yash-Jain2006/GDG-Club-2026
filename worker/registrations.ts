import type { PassView, RegistrationFields, RegistrationInput, RegistrationStatus } from '../shared/schemas.js';
import { AppError } from '../server/errors.js';
import { toPublicEvent } from '../server/services/events.js';
import { parseTicketPayload, qrDataUrl, randomCode, randomHex, sha256Hex, ticketPayload } from './crypto.js';
import type { D1Cms } from './cms.js';

export interface RegRow {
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

export class D1Registrations {
  constructor(
    private readonly db: D1Database,
    private readonly cms: D1Cms,
    private readonly publicUrl: string,
    private readonly ticketSecret: string,
    private readonly verifyHoldMs = 24 * 3_600_000,
  ) {}

  private async enqueueMail(toEmail: string, subject: string, textBody: string, htmlBody: string): Promise<void> {
    await this.db
      .prepare('INSERT INTO outbox (id, to_email, subject, text_body, html_body, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(randomHex(12), toEmail, subject, textBody, htmlBody, Date.now())
      .run();
  }

  private async eventName(eventId: string): Promise<string> {
    const events = await this.cms.events.read();
    return events.find((e) => e.id === eventId)?.name ?? 'your event';
  }

  async eventCounts(): Promise<Map<string, { confirmed: number; waitlisted: number; checkedIn: number }>> {
    const { results } = await this.db
      .prepare(
        `SELECT r.event_id,
          SUM(CASE WHEN r.status = 'confirmed' THEN 1 ELSE 0 END) AS confirmed,
          SUM(CASE WHEN r.status = 'waitlisted' THEN 1 ELSE 0 END) AS waitlisted,
          COUNT(a.id) AS checked_in
        FROM registrations r
        LEFT JOIN attendance a ON a.registration_id = r.id
        GROUP BY r.event_id`,
      )
      .all<{ event_id: string; confirmed: number; waitlisted: number; checked_in: number }>();

    const map = new Map<string, { confirmed: number; waitlisted: number; checkedIn: number }>();
    for (const row of results) {
      map.set(row.event_id, {
        confirmed: Number(row.confirmed ?? 0),
        waitlisted: Number(row.waitlisted ?? 0),
        checkedIn: Number(row.checked_in ?? 0),
      });
    }
    return map;
  }

  async expireStale(now = Date.now()): Promise<void> {
    const { results } = await this.db
      .prepare("SELECT id, event_id FROM registrations WHERE email_verified = 0 AND status = 'confirmed' AND verify_expires_at IS NOT NULL AND verify_expires_at < ?")
      .bind(now)
      .all<{ id: number; event_id: string }>();

    for (const row of results) {
      await this.db
        .prepare("UPDATE registrations SET status = 'expired', updated_at = ? WHERE id = ?")
        .bind(now, row.id)
        .run();
      await this.promoteWaitlist(row.event_id, now);
    }
  }

  private async promoteWaitlist(eventId: string, now: number): Promise<void> {
    const limit = await this.db.prepare('SELECT capacity FROM event_limits WHERE event_id = ?').bind(eventId).first<{ capacity: number }>();
    const cap = limit?.capacity ?? 0;
    if (cap > 0) {
      const cnt = await this.db
        .prepare("SELECT COUNT(*) AS n FROM registrations WHERE event_id = ? AND status = 'confirmed'")
        .bind(eventId)
        .first<{ n: number }>();
      if ((cnt?.n ?? 0) >= cap) return;
    }

    const next = await this.db
      .prepare("SELECT * FROM registrations WHERE event_id = ? AND status = 'waitlisted' AND email_verified = 1 ORDER BY created_at, id LIMIT 1")
      .bind(eventId)
      .first<RegRow>();
    if (!next) return;

    const manageToken = randomHex(24);
    const manageHash = await sha256Hex(manageToken);
    await this.db
      .prepare("UPDATE registrations SET status = 'confirmed', manage_token_hash = ?, updated_at = ? WHERE id = ?")
      .bind(manageHash, now, next.id)
      .run();

    const existingTicket = await this.db.prepare('SELECT id FROM tickets WHERE registration_id = ?').bind(next.id).first();
    if (!existingTicket) {
      await this.db
        .prepare('INSERT INTO tickets (registration_id, ticket_code, issued_at) VALUES (?, ?, ?)')
        .bind(next.id, randomCode(14), now)
        .run();
    }

    const name = await this.eventName(eventId);
    const passUrl = `${this.publicUrl}/pass?token=${encodeURIComponent(manageToken)}`;
    await this.enqueueMail(
      next.email,
      `Seat confirmed: ${name}`,
      `Hi ${next.full_name},\n\nA spot opened up for ${name} and your seat is now confirmed!\nOpen your pass: ${passUrl}`,
      `<p>Hi ${next.full_name},</p><p>A spot opened up for <strong>${name}</strong> and your seat is now confirmed.</p><p><a href="${passUrl}">Open your pass</a></p>`,
    );
  }

  async register(input: RegistrationInput, gate: { open: boolean; requiredFields: (keyof RegistrationFields)[] }): Promise<void> {
    if (!gate.open) throw new AppError(409, 'REGISTRATION_CLOSED', 'Registration is closed for this event.');
    for (const field of gate.requiredFields) {
      if (!input[field].trim()) throw new AppError(400, 'MISSING_FIELD', `${field} is required for this event.`);
    }

    const now = Date.now();
    await this.expireStale(now);

    const existing = await this.db
      .prepare("SELECT * FROM registrations WHERE event_id = ? AND email = ? AND status IN ('confirmed', 'waitlisted')")
      .bind(input.eventId, input.email)
      .first<RegRow>();

    if (existing) {
      if (existing.email_verified) {
        const manageToken = randomHex(24);
        await this.db.prepare('UPDATE registrations SET manage_token_hash = ?, updated_at = ? WHERE id = ?').bind(await sha256Hex(manageToken), now, existing.id).run();
        const name = await this.eventName(existing.event_id);
        const passUrl = `${this.publicUrl}/pass?token=${encodeURIComponent(manageToken)}`;
        await this.enqueueMail(
          existing.email,
          `Your pass for ${name}`,
          `Hi ${existing.full_name},\n\nOpen your pass for ${name}: ${passUrl}`,
          `<p>Hi ${existing.full_name},</p><p><a href="${passUrl}">Open your pass for ${name}</a></p>`,
        );
      } else {
        const verifyToken = randomHex(24);
        await this.db
          .prepare('UPDATE registrations SET verify_token_hash = ?, verify_expires_at = ?, updated_at = ? WHERE id = ?')
          .bind(await sha256Hex(verifyToken), now + this.verifyHoldMs, now, existing.id)
          .run();
        const name = await this.eventName(existing.event_id);
        const verifyUrl = `${this.publicUrl}/verify?token=${encodeURIComponent(verifyToken)}`;
        await this.enqueueMail(
          existing.email,
          `Confirm your registration: ${name}`,
          `Hi ${existing.full_name},\n\nConfirm your seat for ${name}: ${verifyUrl}`,
          `<p>Hi ${existing.full_name},</p><p><a href="${verifyUrl}">Confirm your seat for ${name}</a></p>`,
        );
      }
      return;
    }

    const limit = await this.db.prepare('SELECT capacity, waitlist FROM event_limits WHERE event_id = ?').bind(input.eventId).first<{ capacity: number; waitlist: number }>();
    const cap = limit?.capacity ?? 0;
    const allowWaitlist = Boolean(limit?.waitlist);
    const cnt = await this.db
      .prepare("SELECT COUNT(*) AS n FROM registrations WHERE event_id = ? AND status = 'confirmed'")
      .bind(input.eventId)
      .first<{ n: number }>();
    const confirmedCount = cnt?.n ?? 0;

    let status: RegistrationStatus = 'confirmed';
    if (cap > 0 && confirmedCount >= cap) {
      if (!allowWaitlist) throw new AppError(409, 'EVENT_FULL', 'All seats for this event are taken.');
      status = 'waitlisted';
    }

    const publicId = `REG-${randomCode(8)}`;
    const verifyToken = randomHex(24);
    await this.db
      .prepare(
        `INSERT INTO registrations (public_id, event_id, full_name, email, roll_number, phone, department, year, team_name, status, email_verified, verify_token_hash, verify_expires_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`,
      )
      .bind(
        publicId,
        input.eventId,
        input.fullName,
        input.email,
        input.rollNumber,
        input.phone,
        input.department,
        input.year,
        input.teamName,
        status,
        await sha256Hex(verifyToken),
        now + this.verifyHoldMs,
        now,
        now,
      )
      .run();

    const name = await this.eventName(input.eventId);
    const verifyUrl = `${this.publicUrl}/verify?token=${encodeURIComponent(verifyToken)}`;
    await this.enqueueMail(
      input.email,
      `Confirm your registration: ${name}`,
      `Hi ${input.fullName},\n\nConfirm your registration for ${name}: ${verifyUrl}`,
      `<p>Hi ${input.fullName},</p><p><a href="${verifyUrl}">Confirm your registration for ${name}</a></p>`,
    );
  }

  async verify(token: string): Promise<{ status: RegistrationStatus; manageToken: string }> {
    const now = Date.now();
    await this.expireStale(now);
    const hash = await sha256Hex(token);
    const row = await this.db.prepare('SELECT * FROM registrations WHERE verify_token_hash = ?').bind(hash).first<RegRow>();
    if (!row) throw new AppError(404, 'INVALID_TOKEN', 'That verification link is invalid or has already been used.');
    if (row.status === 'cancelled' || row.status === 'expired') {
      throw new AppError(410, 'TOKEN_EXPIRED', 'That verification link has expired.');
    }

    const manageToken = randomHex(24);
    await this.db
      .prepare('UPDATE registrations SET email_verified = 1, verify_token_hash = NULL, verify_expires_at = NULL, manage_token_hash = ?, verified_at = ?, updated_at = ? WHERE id = ?')
      .bind(await sha256Hex(manageToken), now, now, row.id)
      .run();

    if (row.status === 'confirmed') {
      const existingTicket = await this.db.prepare('SELECT id FROM tickets WHERE registration_id = ?').bind(row.id).first();
      if (!existingTicket) {
        await this.db
          .prepare('INSERT INTO tickets (registration_id, ticket_code, issued_at) VALUES (?, ?, ?)')
          .bind(row.id, randomCode(14), now)
          .run();
      }
    }

    return { status: row.status, manageToken };
  }

  async managePass(token: string): Promise<PassView> {
    const now = Date.now();
    await this.expireStale(now);
    const row = await this.db.prepare('SELECT * FROM registrations WHERE manage_token_hash = ?').bind(await sha256Hex(token)).first<RegRow>();
    if (!row) throw new AppError(404, 'INVALID_TOKEN', 'That pass link is invalid.');

    const events = await this.cms.events.read();
    const event = events.find((e) => e.id === row.event_id);
    if (!event) throw new AppError(404, 'EVENT_NOT_FOUND', 'That event no longer exists.');

    const ticket = await this.db.prepare('SELECT ticket_code, issued_at, revoked_at FROM tickets WHERE registration_id = ?').bind(row.id).first<{ ticket_code: string; issued_at: number; revoked_at: number | null }>();
    const att = await this.db.prepare('SELECT checked_in_at FROM attendance WHERE registration_id = ?').bind(row.id).first<{ checked_in_at: number }>();

    const [local, domain] = row.email.split('@');
    const maskedEmail = domain ? `${local.slice(0, 2)}***@${domain}` : '***';

    let waitlistPosition: number | null = null;
    if (row.status === 'waitlisted') {
      const ahead = await this.db
        .prepare("SELECT COUNT(*) AS n FROM registrations WHERE event_id = ? AND status = 'waitlisted' AND created_at <= ?")
        .bind(row.event_id, row.created_at)
        .first<{ n: number }>();
      waitlistPosition = Number(ahead?.n ?? 1);
    }

    let ticketView: PassView['ticket'] = null;
    if (ticket && !ticket.revoked_at && row.status === 'confirmed' && row.email_verified) {
      ticketView = {
        code: ticket.ticket_code,
        qrDataUrl: await qrDataUrl(await ticketPayload(this.ticketSecret, ticket.ticket_code)),
        issuedAt: new Date(ticket.issued_at).toISOString(),
      };
    }

    const counts = await this.eventCounts();
    const confirmedCount = counts.get(event.id)?.confirmed ?? 0;

    return {
      registration: {
        publicId: row.public_id,
        fullName: row.full_name,
        email: maskedEmail,
        status: row.status,
        emailVerified: Boolean(row.email_verified),
        createdAt: new Date(row.created_at).toISOString(),
        waitlistPosition,
      },
      event: event.status === 'published' ? toPublicEvent(event, now, confirmedCount) : null,
      ticket: ticketView,
      attendance: att ? { checkedInAt: new Date(att.checked_in_at).toISOString() } : null,
    };
  }

  async cancelByToken(token: string): Promise<{ ok: true; status: RegistrationStatus }> {
    const now = Date.now();
    const row = await this.db.prepare('SELECT * FROM registrations WHERE manage_token_hash = ?').bind(await sha256Hex(token)).first<RegRow>();
    if (!row) throw new AppError(404, 'INVALID_TOKEN', 'That pass link is invalid.');
    if (row.status === 'cancelled') return { ok: true, status: 'cancelled' };

    const wasConfirmed = row.status === 'confirmed';
    await this.db
      .prepare("UPDATE registrations SET status = 'cancelled', cancelled_at = ?, updated_at = ? WHERE id = ?")
      .bind(now, now, row.id)
      .run();
    await this.db.prepare('UPDATE tickets SET revoked_at = ? WHERE registration_id = ?').bind(now, row.id).run();
    if (wasConfirmed) await this.promoteWaitlist(row.event_id, now);
    return { ok: true, status: 'cancelled' };
  }

  async cancelByPublicId(publicId: string): Promise<{ ok: true }> {
    const now = Date.now();
    const row = await this.db.prepare('SELECT * FROM registrations WHERE public_id = ?').bind(publicId).first<RegRow>();
    if (!row) throw new AppError(404, 'NOT_FOUND', 'Registration not found.');
    const wasConfirmed = row.status === 'confirmed';
    await this.db
      .prepare("UPDATE registrations SET status = 'cancelled', cancelled_at = ?, updated_at = ? WHERE id = ?")
      .bind(now, now, row.id)
      .run();
    await this.db.prepare('UPDATE tickets SET revoked_at = ? WHERE registration_id = ?').bind(now, row.id).run();
    if (wasConfirmed) await this.promoteWaitlist(row.event_id, now);
    return { ok: true };
  }

  async lookup(email: string): Promise<void> {
    const now = Date.now();
    await this.expireStale(now);
    const { results } = await this.db
      .prepare("SELECT * FROM registrations WHERE email = ? AND status IN ('confirmed', 'waitlisted') ORDER BY created_at DESC")
      .bind(email)
      .all<RegRow>();
    if (results.length === 0) return;

    const links: string[] = [];
    for (const row of results) {
      const manageToken = randomHex(24);
      await this.db.prepare('UPDATE registrations SET manage_token_hash = ?, updated_at = ? WHERE id = ?').bind(await sha256Hex(manageToken), now, row.id).run();
      const name = await this.eventName(row.event_id);
      links.push(`${name}: ${this.publicUrl}/pass?token=${encodeURIComponent(manageToken)}`);
    }
    await this.enqueueMail(
      email,
      'Your GDG on Campus passes',
      `Here are your active passes:\n\n${links.join('\n')}`,
      `<p>Here are your active passes:</p><ul>${links.map((l) => `<li>${l}</li>`).join('')}</ul>`,
    );
  }

  async checkIn(codeInput: string, adminId: number, eventId?: string, note = '') {
    const now = Date.now();
    const ticketCode = await parseTicketPayload(this.ticketSecret, codeInput);
    let reg: RegRow | null = null;

    if (ticketCode) {
      const row = await this.db
        .prepare('SELECT r.* FROM tickets t JOIN registrations r ON r.id = t.registration_id WHERE t.ticket_code = ? AND t.revoked_at IS NULL')
        .bind(ticketCode)
        .first<RegRow>();
      reg = row ?? null;
    }
    if (!reg) {
      reg = (await this.db.prepare('SELECT * FROM registrations WHERE public_id = ?').bind(codeInput.trim().toUpperCase()).first<RegRow>()) ?? null;
    }
    if (!reg) throw new AppError(404, 'TICKET_NOT_FOUND', 'No matching ticket or registration ID found.');
    if (eventId && reg.event_id !== eventId) throw new AppError(409, 'WRONG_EVENT', 'This pass belongs to a different event.');
    if (reg.status !== 'confirmed' || !reg.email_verified) {
      throw new AppError(409, 'NOT_CONFIRMED', 'This registration is not confirmed.');
    }

    const existing = await this.db.prepare('SELECT checked_in_at FROM attendance WHERE registration_id = ?').bind(reg.id).first<{ checked_in_at: number }>();
    const already = Boolean(existing);
    const checkedInAt = existing?.checked_in_at ?? now;
    if (!existing) {
      await this.db
        .prepare('INSERT INTO attendance (registration_id, event_id, checked_in_by, checked_in_at, note) VALUES (?, ?, ?, ?, ?)')
        .bind(reg.id, reg.event_id, adminId, now, note)
        .run();
    }

    return {
      already,
      attendance: {
        publicId: reg.public_id,
        eventId: reg.event_id,
        fullName: reg.full_name,
        email: reg.email,
        checkedInAt: new Date(checkedInAt).toISOString(),
        note,
      },
    };
  }
}
