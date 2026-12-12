import type { PassView } from '../../shared/schemas.js';
import type { Cms } from './cms.js';
import { toPublicEvent } from './events.js';
import type { ManageView, RegistrationService } from './registration.js';
import { qrDataUrl, ticketPayload } from './tickets.js';

function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  const head = local.slice(0, Math.min(2, local.length));
  return `${head}${'*'.repeat(Math.max(3, local.length - head.length))}@${domain}`;
}

export async function buildPassView(
  cms: Cms,
  registrations: RegistrationService,
  ticketSecret: string,
  view: ManageView,
  now: number,
): Promise<PassView> {
  const events = await cms.events.read();
  const event = events.find((item) => item.id === view.row.event_id) ?? null;
  const confirmed = registrations.eventCounts().get(view.row.event_id)?.confirmed ?? 0;
  const { row } = view;

  return {
    registration: {
      publicId: row.public_id,
      fullName: row.full_name,
      email: maskEmail(row.email),
      status: row.status,
      emailVerified: Boolean(row.email_verified),
      createdAt: new Date(row.created_at).toISOString(),
      waitlistPosition: view.waitlistPosition,
    },
    event: event ? toPublicEvent(event, now, confirmed) : null,
    ticket: view.ticket
      ? {
          code: view.ticket.ticket_code,
          qrDataUrl: await qrDataUrl(ticketPayload(ticketSecret, view.ticket.ticket_code)),
          issuedAt: new Date(view.ticket.issued_at).toISOString(),
        }
      : null,
    attendance: view.attendance ? { checkedInAt: new Date(view.attendance.checked_in_at).toISOString() } : null,
  };
}
