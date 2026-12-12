import { promises as fs } from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createBackup, restoreBackup } from '../server/storage/backup.js';
import { ticketPayload } from '../server/services/tickets.js';
import {
  ADMIN,
  PNG,
  createEvent,
  eventInput,
  login,
  mail,
  passTokenOf,
  register,
  startTestApp,
  stopTestApp,
  student,
  updateEvent,
  verifyTokenOf,
  csrf,
  type TestApp,
} from './helpers/app.js';

let ctx: TestApp | undefined;

afterEach(async () => {
  await stopTestApp(ctx);
  ctx = undefined;
});

describe('event reveals', () => {
  it('shows only the name of a classified event', async () => {
    ctx = await startTestApp({}, { now: () => Date.parse('2026-12-12T00:00:00Z') });
    const { body } = await request(ctx.app).get('/api/events').expect(200);
    const mentor = body.events.find((event: { slug: string }) => event.slug === 'mentor-session');

    expect(mentor.name).toBe('Mentor Session');
    expect(mentor.phase).toBe('upcoming');
    expect(mentor.reveal).toEqual({ tagline: false, date: false, time: false, venue: false, description: false, poster: false });
    for (const key of ['tagline', 'date', 'startTime', 'endTime', 'venue', 'description', 'poster', 'startIso', 'endIso']) {
      expect(mentor).not.toHaveProperty(key);
    }
    expect(mentor.registration).toMatchObject({ state: 'upcoming', spotsLeft: null, instructions: '' });
    expect(mentor.revealAt).toBe('2027-01-20T18:00:00+05:30');

    const raw = JSON.stringify(body);
    expect(raw).not.toContain('Seminar Hall');
    expect(raw).not.toContain('Bring your questions');
    expect(raw).not.toContain('Small-group mentoring');

    const detail = await request(ctx.app).get('/api/events/mentor-session').expect(200);
    expect(JSON.stringify(detail.body)).not.toContain('Seminar Hall');

    const llm = body.events.find((event: { slug: string }) => event.slug === 'llm');
    expect(llm).toMatchObject({ date: '2026-12-06', venue: 'Auditorium, Medicaps University', phase: 'past' });
  });

  it('reveals on the scheduled date without anyone touching the site', async () => {
    let now = Date.parse('2027-01-20T17:59:00+05:30');
    ctx = await startTestApp({}, { now: () => now });
    const before = await request(ctx.app).get('/api/events/mentor-session').expect(200);
    expect(before.body.event).not.toHaveProperty('venue');

    now = Date.parse('2027-01-20T18:00:01+05:30');
    const after = await request(ctx.app).get('/api/events/mentor-session').expect(200);
    expect(after.body.event).toMatchObject({
      date: '2027-01-30',
      startTime: '11:00',
      endTime: '13:00',
      venue: 'Seminar Hall, Medicaps University',
      tagline: 'Bring your questions.',
    });
    expect(after.body.event).not.toHaveProperty('revealAt');
  });

  it('applies admin reveal switches immediately', async () => {
    ctx = await startTestApp();
    const admin = await login(ctx.agent, ADMIN);
    const current = (await ctx.agent.get('/api/admin/events/mentor-session').expect(200)).body.event;
    await updateEvent(ctx, admin, 'mentor-session', { ...current, reveal: { ...current.reveal, date: true } });

    const { body } = await request(ctx.app).get('/api/events/mentor-session').expect(200);
    expect(body.event.date).toBe('2027-01-30');
    expect(body.event).not.toHaveProperty('venue');
    expect(body.event).not.toHaveProperty('startTime');
    expect(body.event).not.toHaveProperty('description');
  });

  it('keeps drafts and archived events off the public site', async () => {
    ctx = await startTestApp();
    const admin = await login(ctx.agent, ADMIN);
    await createEvent(ctx, admin, { slug: 'secret-plan', status: 'draft' });
    const { body } = await request(ctx.app).get('/api/bootstrap').expect(200);
    expect(body.events.map((event: { slug: string }) => event.slug)).not.toContain('secret-plan');
    await request(ctx.app).get('/api/events/secret-plan').expect(404);
  });
});

describe('registration', () => {
  it('runs the whole flow: hold, verify, pass, check-in, cancel, waitlist promotion', async () => {
    ctx = await startTestApp();
    const admin = await login(ctx.agent, ADMIN);
    const event = await createEvent(ctx, admin, {
      slug: 'flow',
      registration: { ...eventInput().registration, capacity: 1, waitlist: true },
    });

    const asha = request.agent(ctx.app);
    const ashaToken = await csrf(asha);
    const sent = await register(asha, ashaToken, student(event.id, 'asha@student.test'));
    expect(sent.status).toBe(202);
    expect(sent.body).toEqual({ ok: true, message: expect.stringContaining('email') });

    const verifyMail = (await mail(ctx)).find((message) => message.subject.startsWith('Confirm your registration'));
    expect(verifyMail?.to).toBe('asha@student.test');
    const verified = await asha.post('/api/registrations/verify').set('X-CSRF-Token', ashaToken).send({ token: verifyTokenOf(verifyMail!) }).expect(200);
    expect(verified.body).toMatchObject({ status: 'confirmed' });
    expect(verified.body.ticketCode).toMatch(/^[A-Z0-9]{16}$/);

    const pass = await asha.get(`/api/registrations/manage?token=${verified.body.manageToken}`).expect(200);
    expect(pass.body.registration).toMatchObject({ fullName: 'Asha Rao', email: 'as***@student.test', status: 'confirmed', emailVerified: true });
    expect(pass.body.event.name).toBe('Test Event');
    expect(pass.body.ticket.code).toBe(verified.body.ticketCode);
    expect(pass.body.ticket.qrDataUrl).toMatch(/^data:image\/png;base64,/);
    expect(pass.body.attendance).toBeNull();
    expect(pass.headers['cache-control']).toBe('no-store');

    const bharat = request.agent(ctx.app);
    const bharatToken = await csrf(bharat);
    await register(bharat, bharatToken, student(event.id, 'bharat@student.test', { fullName: 'Bharat Jain' })).expect(202);

    const list = await ctx.agent.get(`/api/admin/events/${event.id}/registrations`).expect(200);
    expect(list.body.total).toBe(2);
    expect(list.body.counts).toEqual({ confirmed: 1, waitlisted: 1, cancelled: 0, expired: 0 });

    const signed = ticketPayload(ctx.config.ticketSecret, verified.body.ticketCode);
    await ctx.agent.post('/api/admin/checkin').set('X-CSRF-Token', admin.csrf).send({ code: signed, eventId: event.id }).expect(200);
    await ctx.agent.post('/api/admin/checkin').set('X-CSRF-Token', admin.csrf).send({ code: signed, eventId: event.id }).expect(409);
    await ctx.agent.post('/api/admin/checkin').set('X-CSRF-Token', admin.csrf).send({ code: `${verified.body.ticketCode}.forged` }).expect(400);
    await ctx.agent.post('/api/admin/checkin').set('X-CSRF-Token', admin.csrf).send({ code: signed, eventId: 'hackathon' }).expect(409);

    const afterCheckIn = await asha.get(`/api/registrations/manage?token=${verified.body.manageToken}`).expect(200);
    expect(afterCheckIn.body.attendance.checkedInAt).toBeTruthy();

    const cancelled = await asha.post('/api/registrations/cancel').set('X-CSRF-Token', ashaToken).send({ token: verified.body.manageToken }).expect(200);
    expect(cancelled.body.status).toBe('cancelled');
    await asha.get(`/api/registrations/manage?token=${verified.body.manageToken}`).expect(200);

    const promoted = (await mail(ctx)).find((message) => message.subject.startsWith('A spot opened up'));
    expect(promoted?.to).toBe('bharat@student.test');
    const bharatVerified = await bharat
      .post('/api/registrations/verify')
      .set('X-CSRF-Token', bharatToken)
      .send({ token: verifyTokenOf(promoted!) })
      .expect(200);
    expect(bharatVerified.body.status).toBe('confirmed');
    const bharatPass = await bharat.get(`/api/registrations/manage?token=${bharatVerified.body.manageToken}`).expect(200);
    expect(bharatPass.body.ticket.code).toMatch(/^[A-Z0-9]{16}$/);

    const counts = await ctx.agent.get(`/api/admin/events/${event.id}/registrations`).expect(200);
    expect(counts.body.counts).toEqual({ confirmed: 1, waitlisted: 0, cancelled: 1, expired: 0 });
  });

  it('keeps one seat per email and never says that the address was already used', async () => {
    ctx = await startTestApp();
    const admin = await login(ctx.agent, ADMIN);
    const event = await createEvent(ctx, admin, { slug: 'duplicates' });

    const first = request.agent(ctx.app);
    const second = request.agent(ctx.app);
    const [a, b] = await Promise.all([
      register(first, await csrf(first), student(event.id, 'dup@student.test')),
      register(second, await csrf(second), student(event.id, 'DUP@student.test', { fullName: 'Someone Else' })),
    ]);
    expect(a.status).toBe(202);
    expect(b.status).toBe(202);
    expect(a.body).toEqual(b.body);

    const list = await ctx.agent.get(`/api/admin/events/${event.id}/registrations`).expect(200);
    expect(list.body.total).toBe(1);
    expect(list.body.items[0].fullName).toBe('Asha Rao');
    expect((await mail(ctx)).filter((message) => message.subject.startsWith('You are already registered'))).toHaveLength(1);
  });

  it('enforces required fields, capacity, the reveal gate and the honeypot', async () => {
    ctx = await startTestApp();
    const admin = await login(ctx.agent, ADMIN);
    const strict = await createEvent(ctx, admin, {
      slug: 'strict',
      registration: {
        ...eventInput().registration,
        capacity: 1,
        fields: { rollNumber: true, phone: false, department: true, year: false, teamName: false },
      },
    });
    const closed = await createEvent(ctx, admin, { slug: 'closed', registration: { ...eventInput().registration, enabled: false } });
    const hidden = await createEvent(ctx, admin, {
      slug: 'hidden',
      reveal: { tagline: false, date: false, time: false, venue: false, description: false, poster: false },
    });
    const visitor = request.agent(ctx.app);
    const token = await csrf(visitor);

    expect((await register(visitor, token, student(strict.id, 'one@student.test'))).body.error.code).toBe('MISSING_FIELD');
    expect((await register(visitor, token, student(closed.id, 'one@student.test'))).body.error.code).toBe('REGISTRATION_CLOSED');
    expect((await register(visitor, token, student(hidden.id, 'one@student.test'))).body.error.code).toBe('REGISTRATION_CLOSED');
    expect((await register(visitor, token, student('no-such-event', 'one@student.test'))).body.error.code).toBe('EVENT_NOT_FOUND');
    expect((await register(visitor, token, { eventId: strict.id, fullName: 'x', email: 'not-an-email' })).body.error.code).toBe('VALIDATION_ERROR');

    await register(
      visitor,
      token,
      student(strict.id, 'one@student.test', { rollNumber: 'EN23CS001', department: 'CSE' }),
    ).expect(202);
    const full = await register(visitor, token, student(strict.id, 'two@student.test', { rollNumber: 'EN23CS002', department: 'CSE' }));
    expect(full.status).toBe(409);
    expect(full.body.error.code).toBe('EVENT_FULL');

    const bot = await register(visitor, token, { ...student(strict.id, 'bot@student.test', { rollNumber: '1', department: 'x' }), website: 'https://spam.example' });
    expect(bot.status).toBe(202);
    const list = await ctx.agent.get(`/api/admin/events/${strict.id}/registrations`).expect(200);
    expect(list.body.total).toBe(1);
  });

  it('gives an expired, unconfirmed hold to the next person on the waitlist', async () => {
    let now = Date.parse('2027-01-01T00:00:00Z');
    ctx = await startTestApp({}, { now: () => now });
    const admin = await login(ctx.agent, ADMIN);
    const event = await createEvent(ctx, admin, {
      slug: 'holds',
      registration: { ...eventInput().registration, capacity: 1, waitlist: true },
    });
    const visitor = request.agent(ctx.app);
    const token = await csrf(visitor);
    await register(visitor, token, student(event.id, 'slow@student.test')).expect(202);
    await register(visitor, token, student(event.id, 'next@student.test')).expect(202);

    await ctx.registrations.sweep();
    expect((await ctx.agent.get(`/api/admin/events/${event.id}/registrations`).expect(200)).body.counts).toMatchObject({ confirmed: 1, waitlisted: 1 });

    now += 25 * 3_600_000;
    await ctx.registrations.sweep();
    const list = await ctx.agent.get(`/api/admin/events/${event.id}/registrations`).expect(200);
    expect(list.body.counts).toMatchObject({ confirmed: 1, waitlisted: 0, expired: 1 });
    expect(list.body.items.find((item: { email: string }) => item.email === 'next@student.test').status).toBe('confirmed');
    expect((await mail(ctx)).some((message) => message.to === 'next@student.test' && message.subject.startsWith('A spot opened up'))).toBe(true);

    const staleMail = (await mail(ctx)).find((message) => message.to === 'slow@student.test' && message.subject.startsWith('Confirm your registration'));
    const late = await visitor.post('/api/registrations/verify').set('X-CSRF-Token', token).send({ token: verifyTokenOf(staleMail!) });
    expect(late.status).toBe(409);
    expect(late.body.error.code).toBe('REGISTRATION_INACTIVE');
  });

  it('emails every active pass on lookup without revealing whether an address exists', async () => {
    ctx = await startTestApp();
    const admin = await login(ctx.agent, ADMIN);
    const event = await createEvent(ctx, admin, { slug: 'lookup' });
    const visitor = request.agent(ctx.app);
    const token = await csrf(visitor);
    await register(visitor, token, student(event.id, 'lost@student.test')).expect(202);

    const found = await visitor.post('/api/registrations/lookup').set('X-CSRF-Token', token).send({ email: 'lost@student.test' }).expect(200);
    const missing = await visitor.post('/api/registrations/lookup').set('X-CSRF-Token', token).send({ email: 'nobody@student.test' }).expect(200);
    expect(found.body).toEqual(missing.body);

    const lookupMail = (await mail(ctx)).find((message) => message.subject === 'Your GDG on Campus passes');
    expect(lookupMail?.to).toBe('lost@student.test');
    const view = await visitor.get(`/api/registrations/manage?token=${passTokenOf(lookupMail!)}`).expect(200);
    expect(view.body.registration.email).toBe('lo***@student.test');
  });

  it('never exposes registration data on public routes', async () => {
    ctx = await startTestApp();
    const admin = await login(ctx.agent, ADMIN);
    const event = await createEvent(ctx, admin, { slug: 'private' });
    const visitor = request.agent(ctx.app);
    await register(visitor, await csrf(visitor), student(event.id, 'private@student.test', { phone: '9876543210' })).expect(202);

    for (const route of ['/api/bootstrap', '/api/events', `/api/events/${event.slug}`, '/api/settings', '/api/team', '/api/gallery', '/api/announcements', '/api/planets']) {
      const res = await request(ctx.app).get(route).expect(200);
      const raw = JSON.stringify(res.body);
      expect(raw).not.toContain('private@student.test');
      expect(raw).not.toContain('9876543210');
      expect(raw).not.toContain('verify_token');
      expect(raw).not.toContain('manage_token');
    }
    await request(ctx.app).get('/api/registrations/manage').expect(400);
    await request(ctx.app).get('/api/registrations/manage?token=0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef').expect(404);
    await request(ctx.app).get('/api/admin/events').expect(401);
  });

  it('rolls the whole transaction back when a step inside it fails', async () => {
    ctx = await startTestApp();
    const admin = await login(ctx.agent, ADMIN);
    const event = await createEvent(ctx, admin, {
      slug: 'rollback',
      registration: { ...eventInput().registration, capacity: 1, waitlist: true },
    });
    const visitor = request.agent(ctx.app);
    const token = await csrf(visitor);
    await register(visitor, token, student(event.id, 'first@student.test')).expect(202);
    await register(visitor, token, student(event.id, 'second@student.test')).expect(202);

    ctx.db.exec(`
      CREATE TRIGGER break_promotion BEFORE UPDATE ON registrations
      WHEN NEW.email = 'second@student.test'
      BEGIN SELECT RAISE(ABORT, 'simulated failure'); END;
    `);
    await expect(ctx.registrations.cancelByPublicId((await ctx.agent.get(`/api/admin/events/${event.id}/registrations`).expect(200)).body.items.find((item: { email: string }) => item.email === 'first@student.test').publicId)).rejects.toThrow();

    const afterFailure = await ctx.agent.get(`/api/admin/events/${event.id}/registrations`).expect(200);
    expect(afterFailure.body.counts).toEqual({ confirmed: 1, waitlisted: 1, cancelled: 0, expired: 0 });

    ctx.db.exec('DROP TRIGGER break_promotion');
    await ctx.agent
      .post(`/api/admin/registrations/${afterFailure.body.items.find((item: { email: string }) => item.email === 'first@student.test').publicId}/cancel`)
      .set('X-CSRF-Token', admin.csrf)
      .expect(200);
    const afterSuccess = await ctx.agent.get(`/api/admin/events/${event.id}/registrations`).expect(200);
    expect(afterSuccess.body.counts).toEqual({ confirmed: 1, waitlisted: 0, cancelled: 1, expired: 0 });
  });
});

describe('admin content and exports', () => {
  it('publishes CMS changes without a rebuild and keeps events with registrations', async () => {
    ctx = await startTestApp();
    const admin = await login(ctx.agent, ADMIN);
    const event = await createEvent(ctx, admin, { slug: 'live-edit', name: 'Before' });
    expect((await request(ctx.app).get('/api/events/live-edit').expect(200)).body.event.name).toBe('Before');

    await updateEvent(ctx, admin, event.id, eventInput({ slug: 'live-edit', name: 'After' }));
    expect((await request(ctx.app).get('/api/events/live-edit').expect(200)).body.event.name).toBe('After');

    await ctx.agent
      .post('/api/admin/announcements')
      .set('X-CSRF-Token', admin.csrf)
      .send({ title: 'Registrations open', body: 'Go go go', link: '', linkLabel: '', pinned: true, publishedAt: new Date().toISOString(), expiresAt: '', visible: true })
      .expect(201);
    await ctx.agent
      .post('/api/admin/team')
      .set('X-CSRF-Token', admin.csrf)
      .send({ name: 'Real Person', role: 'Lead', department: 'CSE', year: '3', bio: '', photo: '', linkedin: '', github: '', instagram: '', email: '', order: 1, visible: true })
      .expect(201);
    await ctx.agent
      .put('/api/admin/settings')
      .set('X-CSRF-Token', admin.csrf)
      .send({ ...(await ctx.agent.get('/api/admin/settings').expect(200)).body.settings, heroTitle: 'Changed hero' })
      .expect(200);

    const bootstrap = await request(ctx.app).get('/api/bootstrap').expect(200);
    expect(bootstrap.body.announcements[0].title).toBe('Registrations open');
    expect(bootstrap.body.team.map((member: { name: string }) => member.name)).toContain('Real Person');
    expect(bootstrap.body.settings.heroTitle).toBe('Changed hero');

    const visitor = request.agent(ctx.app);
    await register(visitor, await csrf(visitor), student(event.id, 'keeper@student.test')).expect(202);
    const blocked = await ctx.agent.delete(`/api/admin/events/${event.id}`).set('X-CSRF-Token', admin.csrf);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('HAS_REGISTRATIONS');

    await ctx.agent.delete('/api/admin/planets/venus').set('X-CSRF-Token', admin.csrf).expect(409);
    await ctx.agent.delete('/api/admin/team/club-lead').set('X-CSRF-Token', admin.csrf).expect(200);
    expect((await request(ctx.app).get('/api/team').expect(200)).body.team.map((member: { id: string }) => member.id)).not.toContain('club-lead');
  });

  it('exports registrations as CSV and neutralises spreadsheet formulas', async () => {
    ctx = await startTestApp();
    const admin = await login(ctx.agent, ADMIN);
    const event = await createEvent(ctx, admin, { slug: 'export' });
    const visitor = request.agent(ctx.app);
    await register(visitor, await csrf(visitor), student(event.id, 'csv@student.test', { fullName: '=HYPERLINK("http://evil","click")', rollNumber: '+91' })).expect(202);

    const csv = await ctx.agent.get(`/api/admin/events/${event.id}/registrations.csv`).expect(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.headers['content-disposition']).toBe(`attachment; filename="${event.id}-registrations.csv"`);
    expect(csv.text).toContain('Registration ID,Name,Email,Roll number');
    expect(csv.text).toContain(`'=HYPERLINK(""http://evil"",""click"")`);
    expect(csv.text).toContain("'+91");
    expect(csv.text).toContain('csv@student.test');
    expect(csv.text).not.toContain('verify_token');

    const attendance = await ctx.agent.get(`/api/admin/events/${event.id}/attendance.csv`).expect(200);
    expect(attendance.text.split('\r\n').filter(Boolean)).toHaveLength(1);
  });

  it('restores a backup into a fresh server', async () => {
    ctx = await startTestApp();
    const root = ctx.root;
    const admin = await login(ctx.agent, ADMIN);
    const event = await createEvent(ctx, admin, { slug: 'backed-up', name: 'Backed Up' });
    const visitor = request.agent(ctx.app);
    await register(visitor, await csrf(visitor), student(event.id, 'restore@student.test')).expect(202);
    const upload = await ctx.agent
      .post('/api/admin/uploads/poster')
      .set('X-CSRF-Token', admin.csrf)
      .attach('file', PNG, { filename: 'poster.png', contentType: 'image/png' })
      .expect(201);
    await updateEvent(ctx, admin, event.id, eventInput({ slug: 'backed-up', name: 'Backed Up', poster: upload.body.path }));

    const { archive } = await createBackup(ctx.db, ctx.paths);
    await updateEvent(ctx, admin, event.id, eventInput({ slug: 'backed-up', name: 'Changed Later' }));
    await ctx.agent.post(`/api/admin/registrations/${(await ctx.agent.get(`/api/admin/events/${event.id}/registrations`).expect(200)).body.items[0].publicId}/cancel`).set('X-CSRF-Token', admin.csrf).expect(200);
    await fs.rm(path.join(ctx.paths.uploads, 'poster'), { recursive: true, force: true });
    await ctx.close();

    await restoreBackup(archive, ctx.paths);
    ctx = await startTestApp({}, { root });

    const restored = await request(ctx.app).get('/api/events/backed-up').expect(200);
    expect(restored.body.event.name).toBe('Backed Up');
    expect(restored.body.event.poster).toBe(upload.body.path);
    const image = await request(ctx.app).get(upload.body.path).expect(200);
    expect(image.headers['content-type']).toBe('image/png');
    expect(image.headers['cache-control']).toContain('immutable');
    const restoredAdmin = await login(ctx.agent, ADMIN);
    const list = await ctx.agent.get(`/api/admin/events/${event.id}/registrations`).expect(200);
    expect(list.body.items[0].status).toBe('confirmed');
    expect(restoredAdmin.admin.email).toBe(ADMIN.email);
  });
});
