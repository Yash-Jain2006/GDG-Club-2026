import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { ADMIN, ORGANIZER, PNG, createEvent, createOrganizer, csrf, eventInput, login, register, startTestApp, stopTestApp, student, type TestApp } from './helpers/app.js';

let ctx: TestApp | undefined;

afterEach(async () => {
  await stopTestApp(ctx);
  ctx = undefined;
});

const cookieOf = (res: request.Response): string => (res.headers['set-cookie'] as unknown as string[])[0];

describe('sessions', () => {
  it('marks the session cookie HttpOnly, SameSite and Secure behind a proxy', async () => {
    ctx = await startTestApp();
    const dev = cookieOf(await ctx.agent.get('/api/auth/csrf').expect(200));
    expect(dev).toMatch(/^tv\.sid=/);
    expect(dev).toContain('HttpOnly');
    expect(dev).toContain('SameSite=Lax');
    expect(dev).toContain('Path=/');
    expect(dev).not.toContain('Secure');
    await stopTestApp(ctx);

    ctx = await startTestApp({ NODE_ENV: 'production', PUBLIC_URL: 'https://club.example' });
    const res = await ctx.agent.get('/api/auth/csrf').set('X-Forwarded-Proto', 'https').expect(200);
    expect(cookieOf(res)).toContain('Secure');
    expect(res.headers['strict-transport-security']).toContain('max-age=15552000');
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['referrer-policy']).toBe('no-referrer');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');

    const insecure = await request(ctx.app).get('/api/auth/csrf').expect(200);
    expect(insecure.headers['set-cookie']).toBeUndefined();
  });

  it('issues a new session and CSRF token at login', async () => {
    ctx = await startTestApp();
    const planted = await ctx.agent.get('/api/auth/csrf').expect(200);
    const oldCookie = cookieOf(planted).split(';')[0];
    const oldToken = planted.body.token as string;

    const res = await ctx.agent.post('/api/auth/login').set('X-CSRF-Token', oldToken).send(ADMIN).expect(200);
    expect(cookieOf(res).split(';')[0]).not.toBe(oldCookie);
    expect(res.body.csrfToken).not.toBe(oldToken);

    await request(ctx.app).get('/api/auth/me').set('Cookie', oldCookie).expect(401);
    await ctx.agent.post('/api/admin/events').set('X-CSRF-Token', oldToken).send(eventInput()).expect(403);
    await ctx.agent.get('/api/auth/me').expect(200);
  });

  it('destroys the session on logout', async () => {
    ctx = await startTestApp();
    expect((await ctx.agent.get('/api/auth/session').expect(200)).body).toEqual({ admin: null });
    await login(ctx.agent, ADMIN);
    expect((await ctx.agent.get('/api/auth/session').expect(200)).body.admin.email).toBe(ADMIN.email);
    const res = await ctx.agent.post('/api/auth/logout').set('X-CSRF-Token', (await csrf(ctx.agent))).expect(200);
    expect(cookieOf(res)).toMatch(/^tv\.sid=;/);
    await ctx.agent.get('/api/auth/me').expect(401);
    expect((await ctx.agent.get('/api/auth/session').expect(200)).body).toEqual({ admin: null });
  });

  it('rejects writes without a session-bound CSRF token or from another origin', async () => {
    ctx = await startTestApp();
    const admin = await login(ctx.agent, ADMIN);
    const event = await createEvent(ctx, admin, { slug: 'csrf' });
    const body = student(event.id, 'csrf@student.test');

    await request(ctx.app).post('/api/registrations').send(body).expect(403);
    const visitor = request.agent(ctx.app);
    const token = await csrf(visitor);
    const other = request.agent(ctx.app);
    await other.get('/api/auth/csrf').expect(200);

    const wrong = await register(visitor, 'not-the-token', body);
    expect(wrong.status).toBe(403);
    expect(wrong.body.error.code).toBe('CSRF_INVALID');
    await register(other, token, body).expect(403);
    await visitor.post('/api/registrations').set('X-CSRF-Token', token).set('Origin', 'https://evil.example').send(body).expect(403);
    await visitor.post('/api/registrations').set('X-CSRF-Token', token).set('Origin', 'http://localhost:4000').send(body).expect(202);
  });

  it('limits login attempts per IP', async () => {
    ctx = await startTestApp({ RATE_LIMIT_LOGIN_MAX: '3' });
    const token = await csrf(ctx.agent);
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await ctx.agent.post('/api/auth/login').set('X-CSRF-Token', token).send({ email: ADMIN.email, password: 'wrong password' }).expect(401);
    }
    const blocked = await ctx.agent.post('/api/auth/login').set('X-CSRF-Token', token).send(ADMIN);
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
  });
});

describe('admin permissions', () => {
  it('refuses every admin route without a session', async () => {
    ctx = await startTestApp();
    const visitor = request.agent(ctx.app);
    const token = await csrf(visitor);
    const calls = [
      visitor.get('/api/admin/overview'),
      visitor.get('/api/admin/events'),
      visitor.post('/api/admin/events').send(eventInput()),
      visitor.put('/api/admin/events/llm').send(eventInput()),
      visitor.delete('/api/admin/events/llm'),
      visitor.get('/api/admin/events/llm/registrations'),
      visitor.get('/api/admin/events/llm/registrations.csv'),
      visitor.get('/api/admin/events/llm/attendance.csv'),
      visitor.post('/api/admin/checkin').send({ code: 'ABCDEFGHJKLMNPQR' }),
      visitor.get('/api/admin/settings'),
      visitor.put('/api/admin/settings').send({}),
      visitor.get('/api/admin/admins'),
      visitor.post('/api/admin/admins').send({ email: 'x@y.test', name: 'X', password: 'long enough password', role: 'admin' }),
      visitor.get('/api/admin/team'),
      visitor.post('/api/admin/team').send({}),
      visitor.get('/api/admin/outbox'),
      visitor.post('/api/admin/uploads/poster'),
    ];
    for (const call of calls) {
      const res = await call.set('X-CSRF-Token', token);
      expect(res.status, `${res.request.method} ${res.request.url}`).toBe(401);
    }
  });

  it('lets organizers check people in and export, but not change content or accounts', async () => {
    ctx = await startTestApp();
    const admin = await login(ctx.agent, ADMIN);
    await createOrganizer(ctx, admin);
    const organizerAgent = request.agent(ctx.app);
    const organizer = await login(organizerAgent, ORGANIZER);

    await organizerAgent.get('/api/admin/overview').expect(200);
    await organizerAgent.get('/api/admin/events').expect(200);
    await organizerAgent.get('/api/admin/events/llm/registrations').expect(200);
    await organizerAgent.get('/api/admin/events/llm/registrations.csv').expect(200);
    await organizerAgent.post('/api/admin/checkin').set('X-CSRF-Token', organizer.csrf).send({ code: 'ABCDEFGHJKLMNPQR' }).expect(404);

    const forbidden = [
      organizerAgent.post('/api/admin/events').send(eventInput({ slug: 'organizer-made' })),
      organizerAgent.put('/api/admin/events/llm').send(eventInput()),
      organizerAgent.delete('/api/admin/events/llm'),
      organizerAgent.put('/api/admin/settings').send({}),
      organizerAgent.get('/api/admin/admins'),
      organizerAgent.post('/api/admin/admins').send({ email: 'new@club.test', name: 'New', password: 'long enough password', role: 'admin' }),
      organizerAgent.post('/api/admin/announcements').send({ title: 'Hi' }),
      organizerAgent.post('/api/admin/uploads/poster').attach('file', PNG, 'poster.png'),
      organizerAgent.get('/api/admin/outbox'),
    ];
    for (const call of forbidden) {
      const res = await call.set('X-CSRF-Token', organizer.csrf);
      expect(res.status, `${res.request.method} ${res.request.url}`).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    }
    expect((await request(ctx.app).get('/api/events').expect(200)).body.events.map((event: { slug: string }) => event.slug)).not.toContain('organizer-made');
  });

  it('cuts off a deactivated account on its next request', async () => {
    ctx = await startTestApp();
    const admin = await login(ctx.agent, ADMIN);
    const created = await ctx.agent
      .post('/api/admin/admins')
      .set('X-CSRF-Token', admin.csrf)
      .send({ email: 'second@club.test', name: 'Second', password: 'second long password', role: 'admin' })
      .expect(201);
    const second = request.agent(ctx.app);
    await login(second, { email: 'second@club.test', password: 'second long password' });
    await second.get('/api/admin/overview').expect(200);

    await ctx.agent.patch(`/api/admin/admins/${created.body.admin.id}`).set('X-CSRF-Token', admin.csrf).send({ active: false }).expect(200);
    await second.get('/api/admin/overview').expect(401);
    const stranger = request.agent(ctx.app);
    const strangerToken = await csrf(stranger);
    const relogin = await stranger
      .post('/api/auth/login')
      .set('X-CSRF-Token', strangerToken)
      .send({ email: 'second@club.test', password: 'second long password' });
    expect(relogin.body).toEqual({ error: { code: 'INVALID_CREDENTIALS', message: 'Email or password is wrong.' } });
    expect(relogin.status).toBe(401);

    await ctx.agent.delete(`/api/admin/admins/${created.body.admin.id}`).set('X-CSRF-Token', admin.csrf).expect(200);
    expect((await ctx.agent.get('/api/admin/admins').expect(200)).body.admins).toHaveLength(1);
  });

  it('stops an admin from locking themselves out', async () => {
    ctx = await startTestApp();
    const admin = await login(ctx.agent, ADMIN);
    const me = await ctx.agent.get('/api/auth/me').expect(200);

    const demote = await ctx.agent.patch(`/api/admin/admins/${me.body.admin.id}`).set('X-CSRF-Token', admin.csrf).send({ role: 'organizer' });
    expect(demote.status).toBe(400);
    expect(demote.body.error.code).toBe('SELF_LOCKOUT');
    const remove = await ctx.agent.delete(`/api/admin/admins/${me.body.admin.id}`).set('X-CSRF-Token', admin.csrf);
    expect(remove.status).toBe(400);
    await ctx.agent.get('/api/admin/overview').expect(200);
  });

  it('stores passwords as Argon2id hashes', async () => {
    ctx = await startTestApp();
    const row = ctx.db.prepare('SELECT password_hash FROM admins WHERE email = ?').get(ADMIN.email) as { password_hash: string };
    expect(row.password_hash.startsWith('$argon2id$')).toBe(true);
    expect(row.password_hash).not.toContain(ADMIN.password);
  });
});

describe('uploads and request validation', () => {
  it('accepts real images and rejects scripts, wrong types and oversized files', async () => {
    ctx = await startTestApp({ UPLOAD_MAX_MB: '0.1' });
    const admin = await login(ctx.agent, ADMIN);
    const upload = (buffer: Buffer, filename: string, type: string) =>
      ctx!.agent.post('/api/admin/uploads/poster').set('X-CSRF-Token', admin.csrf).attach('file', buffer, { filename, contentType: type });

    const saved = await upload(PNG, '../../evil.png', 'image/png').expect(201);
    expect(saved.body.path).toMatch(/^\/uploads\/poster\/[0-9a-f-]{36}\.png$/);
    expect(saved.body.mime).toBe('image/png');

    const svg = await upload(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>'), 'poster.png', 'image/png');
    expect(svg.status).toBe(415);
    expect(svg.body.error.code).toBe('UNSUPPORTED_FILE');
    await upload(Buffer.from('<html><script>alert(1)</script></html>'), 'poster.png', 'image/png').expect(415);
    await upload(Buffer.from('GIF89a' + 'x'.repeat(64)), 'poster.gif', 'image/gif').expect(415);

    const big = await upload(Buffer.concat([PNG, Buffer.alloc(200 * 1024, 1)]), 'big.png', 'image/png');
    expect(big.status).toBe(413);
    expect(big.body.error.code).toBe('LIMIT_FILE_SIZE');

    await ctx.agent.post('/api/admin/uploads/poster').set('X-CSRF-Token', admin.csrf).expect(400);
    await ctx.agent.post('/api/admin/uploads/%2e%2e%2f%2e%2e%2fetc').set('X-CSRF-Token', admin.csrf).attach('file', PNG, 'poster.png').expect(400);
  });

  it('never serves files from outside the uploads folder', async () => {
    ctx = await startTestApp();
    const admin = await login(ctx.agent, ADMIN);
    const saved = await ctx.agent.post('/api/admin/uploads/gallery').set('X-CSRF-Token', admin.csrf).attach('file', PNG, 'photo.png').expect(201);

    await request(ctx.app).get(saved.body.path).expect(200);
    for (const attempt of [
      '/uploads/gallery/%2e%2e/%2e%2e/app.db',
      '/uploads/gallery/..%2f..%2fapp.db',
      '/uploads/%2e%2e%2f%2e%2e%2fcms%2fevents.json',
      '/uploads/gallery/%2e%2e%2f%2e%2e%2fapp.db',
      '/uploads/.server.lock',
      '/uploads/gallery/missing.png',
      '/api/../cms/events.json',
    ]) {
      const res = await request(ctx.app).get(attempt);
      expect(res.status, attempt).not.toBe(200);
      expect(res.text).not.toContain('SQLite format 3');
      expect(res.text).not.toContain('Mentor Session');
    }
  });

  it('validates bodies, params and query strings', async () => {
    ctx = await startTestApp();
    const admin = await login(ctx.agent, ADMIN);

    const badEvent = await ctx.agent.post('/api/admin/events').set('X-CSRF-Token', admin.csrf).send(
      eventInput({ slug: 'Bad Slug', name: '', date: '2027-02-30', startTime: '25:00', registration: { ...eventInput().registration, capacity: -1 } }),
    );
    expect(badEvent.status).toBe(400);
    expect(badEvent.body.error.code).toBe('VALIDATION_ERROR');
    expect(badEvent.body.error.issues.map((issue: { path: string[] }) => issue.path.join('.')).sort()).toEqual(
      ['date', 'name', 'registration.capacity', 'slug', 'startTime'].sort(),
    );

    const unknownPlanet = await ctx.agent.post('/api/admin/events').set('X-CSRF-Token', admin.csrf).send(eventInput({ slug: 'ok', planetId: 'nowhere' }));
    expect(unknownPlanet.body.error.code).toBe('UNKNOWN_PLANET');

    await ctx.agent.get('/api/admin/events/llm/registrations?limit=abc').expect(400);
    await ctx.agent.get('/api/admin/events/Not%20An%20Id').expect(400);
    await ctx.agent.get('/api/admin/nonsense').expect(404);
    await ctx.agent.get('/api/nonsense').expect(404);
    await request(ctx.app).get('/api/events/Not_A_Slug').expect(400);
    const visitor = request.agent(ctx.app);
    const token = await csrf(visitor);
    await visitor.post('/api/auth/login').set('X-CSRF-Token', token).send({}).expect(400);
    await visitor.post('/api/registrations/lookup').set('X-CSRF-Token', token).send({ email: 'nope' }).expect(400);

    const broken = await ctx.agent.post('/api/admin/events').set('X-CSRF-Token', admin.csrf).set('Content-Type', 'application/json').send('{"slug":');
    expect(broken.status).toBe(400);
    expect(broken.body.error.code).toBe('INVALID_JSON');

    const huge = await ctx.agent.post('/api/admin/events').set('X-CSRF-Token', admin.csrf).send(eventInput({ description: 'x'.repeat(300_000) }));
    expect(huge.status).toBe(413);
    expect(huge.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });
});
