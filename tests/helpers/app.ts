import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import type { AdminEvent, AdminUser, EventInput, RegistrationInput } from '../../shared/schemas.js';
import { createApp, type AppContext } from '../../server/app.js';
import { loadConfig } from '../../server/config.js';
import { listOutbox, type OutboxEntry } from '../../server/services/mailer.js';

export const ADMIN = { email: 'admin@club.test', password: 'correct horse battery staple' };
export const ORGANIZER = { email: 'organizer@club.test', password: 'another long enough password' };
export const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

export type Agent = ReturnType<typeof request.agent>;

export interface Session {
  csrf: string;
  admin: AdminUser;
}

export interface TestApp extends AppContext {
  root: string;
  agent: Agent;
}

export interface StartOptions {
  now?: () => number;
  root?: string;
}

export async function startTestApp(overrides: Record<string, string> = {}, options: StartOptions = {}): Promise<TestApp> {
  const root = options.root ?? (await fs.mkdtemp(path.join(os.tmpdir(), 'tv-api-')));
  const config = loadConfig({
    NODE_ENV: 'test',
    DATA_DIR: root,
    PUBLIC_URL: 'http://localhost:4000',
    SESSION_SECRET: 'session-secret-for-tests-0123456789abcdef',
    TICKET_SECRET: 'ticket-secret-for-tests-0123456789abcdef',
    MAIL_MODE: 'outbox',
    RATE_LIMIT_API_MAX: '100000',
    RATE_LIMIT_LOGIN_MAX: '1000',
    RATE_LIMIT_REGISTER_MAX: '100000',
    RATE_LIMIT_LOOKUP_MAX: '1000',
    BOOTSTRAP_ADMIN_EMAIL: ADMIN.email,
    BOOTSTRAP_ADMIN_PASSWORD: ADMIN.password,
    BOOTSTRAP_ADMIN_NAME: 'Club Admin',
    ...overrides,
  });
  const context = await createApp(config, { now: options.now });
  return { ...context, root, agent: request.agent(context.app) };
}

export async function stopTestApp(ctx: TestApp | undefined): Promise<void> {
  if (!ctx) return;
  await ctx.close();
  await fs.rm(ctx.root, { recursive: true, force: true });
}

export async function csrf(agent: Agent): Promise<string> {
  const res = await agent.get('/api/auth/csrf').expect(200);
  return res.body.token as string;
}

export async function login(agent: Agent, credentials: { email: string; password: string }): Promise<Session> {
  const token = await csrf(agent);
  const res = await agent.post('/api/auth/login').set('X-CSRF-Token', token).send(credentials).expect(200);
  return { csrf: res.body.csrfToken as string, admin: res.body.admin as AdminUser };
}

export async function createOrganizer(ctx: TestApp, session: Session): Promise<Session> {
  await ctx.agent
    .post('/api/admin/admins')
    .set('X-CSRF-Token', session.csrf)
    .send({ email: ORGANIZER.email, name: 'Organizer', password: ORGANIZER.password, role: 'organizer' })
    .expect(201);
  return login(request.agent(ctx.app), ORGANIZER);
}

export const eventInput = (overrides: Partial<EventInput> = {}): EventInput => ({
  slug: 'test-event',
  name: 'Test Event',
  tagline: 'A short tagline',
  description: 'A longer description of the event.',
  category: 'Workshop',
  date: '2027-03-01',
  startTime: '10:00',
  endTime: '12:00',
  venue: 'Room 1, Medicaps University',
  planetId: 'venus',
  poster: '',
  link: '',
  linkLabel: '',
  reveal: { tagline: true, date: true, time: true, venue: true, description: true, poster: true },
  revealAt: '',
  registration: {
    enabled: true,
    capacity: 0,
    waitlist: false,
    opensAt: '',
    closesAt: '',
    fields: { rollNumber: false, phone: false, department: false, year: false, teamName: false },
    instructions: '',
  },
  status: 'published',
  featured: false,
  ...overrides,
});

export async function createEvent(ctx: TestApp, session: Session, overrides: Partial<EventInput> = {}): Promise<AdminEvent> {
  const res = await ctx.agent.post('/api/admin/events').set('X-CSRF-Token', session.csrf).send(eventInput(overrides)).expect(201);
  return res.body.event as AdminEvent;
}

export async function updateEvent(ctx: TestApp, session: Session, id: string, input: EventInput): Promise<AdminEvent> {
  const res = await ctx.agent.put(`/api/admin/events/${id}`).set('X-CSRF-Token', session.csrf).send(input).expect(200);
  return res.body.event as AdminEvent;
}

export const student = (eventId: string, email: string, overrides: Partial<RegistrationInput> = {}): RegistrationInput => ({
  eventId,
  fullName: 'Asha Rao',
  email,
  rollNumber: '',
  phone: '',
  department: '',
  year: '',
  teamName: '',
  ...overrides,
});

export function register(agent: Agent, token: string, body: RegistrationInput) {
  return agent.post('/api/registrations').set('X-CSRF-Token', token).send(body);
}

export async function mail(ctx: TestApp): Promise<OutboxEntry[]> {
  return listOutbox(ctx.paths, 1000);
}

export function verifyTokenOf(message: OutboxEntry): string {
  const match = /\/verify\?token=([a-f0-9]{64})/.exec(message.text);
  if (!match) throw new Error(`No verification link in "${message.subject}"`);
  return match[1];
}

export function passTokenOf(message: OutboxEntry): string {
  const match = /\/pass\/([a-f0-9]{64})/.exec(message.text);
  if (!match) throw new Error(`No pass link in "${message.subject}"`);
  return match[1];
}
