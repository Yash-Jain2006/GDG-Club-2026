import type {
  EventItem,
  EventPhase,
  PublicEvent,
  RegistrationFields,
  RegistrationState,
  RevealFlags,
} from '../../shared/schemas.js';

export function eventWindow(event: Pick<EventItem, 'date' | 'startTime' | 'endTime'>): { start: Date; end: Date } {
  const start = new Date(`${event.date}T${event.startTime}:00+05:30`);
  let end = new Date(`${event.date}T${event.endTime}:00+05:30`);
  if (end.getTime() <= start.getTime()) end = new Date(end.getTime() + 86_400_000);
  return { start, end };
}

export function phaseOf(event: EventItem, now: number): EventPhase {
  const { start, end } = eventWindow(event);
  if (now < start.getTime()) return 'upcoming';
  return now < end.getTime() ? 'live' : 'past';
}

export function effectiveReveal(event: EventItem, now: number): RevealFlags {
  const scheduled = event.revealAt !== '' && Date.parse(event.revealAt) <= now;
  return {
    tagline: event.reveal.tagline || scheduled,
    date: event.reveal.date || scheduled,
    time: event.reveal.time || scheduled,
    venue: event.reveal.venue || scheduled,
    description: event.reveal.description || scheduled,
    poster: event.reveal.poster || scheduled,
  };
}

export function registrationGate(
  event: EventItem,
  now: number,
): { open: boolean; requiredFields: (keyof RegistrationFields)[] } {
  const registration = event.registration;
  const reveal = effectiveReveal(event, now);
  const opensAt = registration.opensAt ? Date.parse(registration.opensAt) : null;
  const closesAt = registration.closesAt ? Date.parse(registration.closesAt) : null;
  const open =
    registration.enabled &&
    event.status === 'published' &&
    reveal.date &&
    phaseOf(event, now) !== 'past' &&
    (opensAt === null || now >= opensAt) &&
    (closesAt === null || now <= closesAt);
  const requiredFields = (Object.keys(registration.fields) as (keyof RegistrationFields)[]).filter(
    (field) => registration.fields[field],
  );
  return { open, requiredFields };
}

export function toPublicEvent(event: EventItem, now: number, confirmed: number): PublicEvent {
  const reveal = effectiveReveal(event, now);
  const { start, end } = eventWindow(event);
  const phase = phaseOf(event, now);
  const registration = event.registration;

  let state: RegistrationState;
  if (!registration.enabled) state = 'disabled';
  else if (phase === 'past' || (registration.closesAt && now > Date.parse(registration.closesAt))) state = 'closed';
  else if (!reveal.date || (registration.opensAt && now < Date.parse(registration.opensAt))) state = 'upcoming';
  else if (registration.capacity > 0 && confirmed >= registration.capacity && !registration.waitlist) state = 'full';
  else state = 'open';

  const accepting = state === 'open' || state === 'full';
  const pub: PublicEvent = {
    id: event.id,
    slug: event.slug,
    name: event.name,
    category: event.category,
    featured: event.featured,
    planetId: event.planetId,
    reveal,
    phase,
    registration: {
      enabled: registration.enabled,
      state,
      spotsLeft: accepting && registration.capacity > 0 ? Math.max(0, registration.capacity - confirmed) : null,
      waitlist: accepting && registration.waitlist,
      fields: registration.fields,
      instructions: accepting ? registration.instructions : '',
      opensAt: accepting ? registration.opensAt : '',
      closesAt: accepting ? registration.closesAt : '',
    },
  };

  if (reveal.tagline && event.tagline) pub.tagline = event.tagline;
  if (reveal.date) {
    pub.date = event.date;
    pub.startIso = start.toISOString();
  }
  if (reveal.time) {
    pub.startTime = event.startTime;
    pub.endTime = event.endTime;
    if (reveal.date) pub.endIso = end.toISOString();
  }
  if (reveal.venue && event.venue) pub.venue = event.venue;
  if (reveal.description && event.description) pub.description = event.description;
  if (reveal.poster && event.poster) pub.poster = event.poster;
  if (reveal.description && event.link) {
    pub.link = event.link;
    if (event.linkLabel) pub.linkLabel = event.linkLabel;
  }
  if (event.revealAt && Object.values(reveal).some((shown) => !shown) && Date.parse(event.revealAt) > now) {
    pub.revealAt = event.revealAt;
  }
  return pub;
}

export function sortPublicEvents(events: PublicEvent[]): PublicEvent[] {
  const startOf = (event: PublicEvent) => (event.startIso ? Date.parse(event.startIso) : Number.POSITIVE_INFINITY);
  const upcoming = events.filter((event) => event.phase !== 'past').sort((a, b) => startOf(a) - startOf(b));
  const past = events.filter((event) => event.phase === 'past').sort((a, b) => startOf(b) - startOf(a));
  return [...upcoming, ...past];
}
