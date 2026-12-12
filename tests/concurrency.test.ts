import { execFile } from 'node:child_process';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { promisify } from 'node:util';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { ADMIN, createEvent, csrf, eventInput, login, register, startTestApp, stopTestApp, student, type TestApp } from './helpers/app.js';

const run = promisify(execFile);
const tsx = path.join(process.cwd(), 'node_modules', '.bin', 'tsx');
const worker = path.join(process.cwd(), 'tests', 'helpers', 'register-worker.ts');

let ctx: TestApp | undefined;

afterEach(async () => {
  await stopTestApp(ctx);
  ctx = undefined;
});

describe('simultaneous registrations', () => {
  it('never exceeds capacity when many requests arrive at once', async () => {
    ctx = await startTestApp();
    const admin = await login(ctx.agent, ADMIN);
    const event = await createEvent(ctx, admin, {
      slug: 'stampede',
      registration: { ...eventInput().registration, capacity: 5, waitlist: true },
    });

    const agents = Array.from({ length: 60 }, () => request.agent(ctx!.app));
    const tokens = await Promise.all(agents.map((agent) => csrf(agent)));
    const responses = await Promise.all(
      agents.map((agent, index) => register(agent, tokens[index], student(event.id, `rush${index}@student.test`, { fullName: `Rush ${index}` }))),
    );
    expect(responses.every((response) => response.status === 202)).toBe(true);

    const list = await ctx.agent.get(`/api/admin/events/${event.id}/registrations?limit=500`).expect(200);
    expect(list.body.total).toBe(60);
    expect(list.body.counts).toEqual({ confirmed: 5, waitlisted: 55, cancelled: 0, expired: 0 });
    expect(new Set(list.body.items.map((item: { publicId: string }) => item.publicId)).size).toBe(60);

    const publicView = await request(ctx.app).get(`/api/events/${event.slug}`).expect(200);
    expect(publicView.body.event.registration).toMatchObject({ state: 'open', spotsLeft: 0, waitlist: true });
  });

  it('never exceeds capacity across separate server processes', async () => {
    ctx = await startTestApp();
    const admin = await login(ctx.agent, ADMIN);
    const event = await createEvent(ctx, admin, {
      slug: 'multi-process',
      registration: { ...eventInput().registration, capacity: 20, waitlist: true },
    });

    const server = ctx.app.listen(0);
    const { port } = server.address() as AddressInfo;
    const base = `http://127.0.0.1:${port}`;
    try {
      const runs = await Promise.all(
        ['alpha', 'bravo', 'charlie', 'delta'].map((prefix) => run(tsx, [worker, base, event.id, prefix, '15'], { maxBuffer: 1 << 20 })),
      );
      const statuses = runs.flatMap((result) => JSON.parse(result.stdout) as { email: string; status: number }[]);
      expect(statuses).toHaveLength(60);
      expect(statuses.every((entry) => entry.status === 202)).toBe(true);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }

    const list = await ctx.agent.get(`/api/admin/events/${event.id}/registrations?limit=500`).expect(200);
    expect(list.body.total).toBe(60);
    expect(list.body.counts).toEqual({ confirmed: 20, waitlisted: 40, cancelled: 0, expired: 0 });
    expect(new Set(list.body.items.map((item: { publicId: string }) => item.publicId)).size).toBe(60);
  });

  it('gives one seat to one email even when the same form is submitted repeatedly at once', async () => {
    ctx = await startTestApp();
    const admin = await login(ctx.agent, ADMIN);
    const event = await createEvent(ctx, admin, { slug: 'double-click' });

    const agents = Array.from({ length: 12 }, () => request.agent(ctx!.app));
    const tokens = await Promise.all(agents.map((agent) => csrf(agent)));
    const responses = await Promise.all(agents.map((agent, index) => register(agent, tokens[index], student(event.id, 'same@student.test', { fullName: `Copy ${index}` }))));
    expect(responses.every((response) => response.status === 202)).toBe(true);

    const list = await ctx.agent.get(`/api/admin/events/${event.id}/registrations`).expect(200);
    expect(list.body.total).toBe(1);
  });
});
