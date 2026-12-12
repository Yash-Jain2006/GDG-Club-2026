import { spawn, execFile, type ChildProcess } from 'node:child_process';
import { existsSync, promises as fs } from 'node:fs';
import http from 'node:http';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { PNG } from './helpers/app.js';

const run = promisify(execFile);
const root = process.cwd();
const entry = path.join(root, 'dist', 'server', 'server', 'index.js');
const cli = (name: string) => path.join(root, 'dist', 'server', 'server', 'cli', `${name}.js`);

interface Exit {
  code: number | null;
  signal: NodeJS.Signals | null;
}

interface Server {
  child: ChildProcess;
  output: () => string;
  waitForExit: (timeoutMs?: number) => Promise<Exit>;
  stop: (signal?: NodeJS.Signals) => Promise<number | null>;
}

function startNode(args: string[], env: Record<string, string>): Server {
  const child = spawn(process.execPath, args, { cwd: root, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout.on('data', (chunk: Buffer) => {
    output += chunk.toString();
  });
  child.stderr.on('data', (chunk: Buffer) => {
    output += chunk.toString();
  });
  const exited = new Promise<Exit>((resolve) => child.on('exit', (code, signal) => resolve({ code, signal })));
  return {
    child,
    output: () => output,
    waitForExit: (timeoutMs = 20_000) =>
      new Promise<Exit>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`the process was still running after ${timeoutMs}ms:\n${output}`)), timeoutMs);
        exited.then((result) => {
          clearTimeout(timer);
          resolve(result);
        });
      }),
    stop: async (signal: NodeJS.Signals = 'SIGTERM') => {
      child.kill(signal);
      return (await exited).code;
    },
  };
}

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.on('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      if (address === null || typeof address === 'string') {
        reject(new Error('no port'));
        return;
      }
      probe.close(() => resolve(address.port));
    });
  });
}

async function waitForHealth(port: number, timeoutMs = 20_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/health`);
      if (res.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error('the server never became healthy');
}

function rawGet(port: number, rawPath: string): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: rawPath, method: 'GET' }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk: string) => {
        body += chunk;
      });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body }));
    });
    req.on('error', reject);
    req.end();
  });
}

interface AdminSession {
  cookie: string;
  csrf: string;
  admin: { email: string; role: string };
}

async function login(port: number, email: string, password: string): Promise<Response> {
  const session = await fetch(`http://127.0.0.1:${port}/api/auth/csrf`, { headers: { 'x-forwarded-proto': 'https' } });
  const cookie = session.headers.getSetCookie()[0].split(';')[0];
  const { token } = (await session.json()) as { token: string };
  return fetch(`http://127.0.0.1:${port}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie, 'x-csrf-token': token, origin: 'https://club.example', 'x-forwarded-proto': 'https' },
    body: JSON.stringify({ email, password }),
  });
}

async function adminSession(port: number, email: string, password: string): Promise<AdminSession> {
  const session = await fetch(`http://127.0.0.1:${port}/api/auth/csrf`, { headers: { 'x-forwarded-proto': 'https' } });
  const cookie = session.headers.getSetCookie()[0].split(';')[0];
  const { token } = (await session.json()) as { token: string };
  const response = await fetch(`http://127.0.0.1:${port}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie, 'x-csrf-token': token, origin: 'https://club.example', 'x-forwarded-proto': 'https' },
    body: JSON.stringify({ email, password }),
  });
  expect(response.status).toBe(200);
  const body = (await response.json()) as { admin: { email: string; role: string }; csrfToken: string };
  return { cookie, csrf: body.csrfToken, admin: body.admin };
}

const productionEnv = (dataDir: string, port: number): Record<string, string> => ({
  NODE_ENV: 'production',
  HOST: '127.0.0.1',
  PORT: String(port),
  DATA_DIR: dataDir,
  PUBLIC_URL: 'https://club.example',
  MAIL_MODE: 'outbox',
  LOG_LEVEL: 'info',
  SESSION_SECRET: 'production-session-secret-0123456789abcdefghijklmnop',
  TICKET_SECRET: 'production-ticket-secret-0123456789abcdefghijklmnop',
  BOOTSTRAP_ADMIN_EMAIL: 'lead@club.example',
  BOOTSTRAP_ADMIN_PASSWORD: 'a very long bootstrap password',
});

let dataDir: string;
let port: number;
let server: Server | undefined;

beforeAll(async () => {
  if (!existsSync(entry)) await run('npm', ['run', 'build'], { cwd: root, timeout: 600_000 });
  dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'tv-prod-'));
  port = await freePort();
});

afterEach(async () => {
  if (server && server.child.exitCode === null && server.child.signalCode === null) await server.stop('SIGKILL');
  server = undefined;
});

afterAll(async () => {
  await fs.rm(dataDir, { recursive: true, force: true });
});

describe('production build', () => {
  it('refuses to start without production secrets or an https PUBLIC_URL', async () => {
    const missingSecret = startNode([entry], { NODE_ENV: 'production', DATA_DIR: dataDir, PUBLIC_URL: 'https://club.example', MAIL_MODE: 'outbox', PORT: String(await freePort()) });
    expect((await missingSecret.waitForExit()).code).toBe(1);
    expect(missingSecret.output()).toContain('SESSION_SECRET');

    const insecure = startNode([entry], { ...productionEnv(dataDir, await freePort()), PUBLIC_URL: 'http://club.example' });
    expect((await insecure.waitForExit()).code).toBe(1);
    expect(insecure.output()).toContain('PUBLIC_URL must use https');
  });

  it('serves the built site with security headers and secure cookies, then shuts down gracefully', async () => {
    server = startNode([entry], productionEnv(dataDir, port));
    await waitForHealth(port);
    const base = `http://127.0.0.1:${port}`;

    const health = await fetch(`${base}/api/health`);
    expect(health.status).toBe(200);
    expect(await health.json()).toMatchObject({ status: 'ok', checks: { database: 'ok', storage: 'ok' } });

    const home = await fetch(`${base}/`);
    const html = await home.text();
    expect(home.status).toBe(200);
    expect(html).toContain('<div id="root">');
    expect(home.headers.get('content-security-policy')).toContain("default-src 'self'");
    expect(home.headers.get('x-frame-options')).toBe('SAMEORIGIN');
    expect(home.headers.get('cache-control')).toBe('no-cache');

    const asset = /\/assets\/[^"']+\.js/.exec(html)?.[0];
    expect(asset).toBeTruthy();
    const script = await fetch(`${base}${asset}`);
    expect(script.status).toBe(200);
    expect(script.headers.get('cache-control')).toContain('immutable');

    const deepLink = await fetch(`${base}/events/mentor-session`);
    expect(deepLink.status).toBe(200);
    expect(await deepLink.text()).toContain('<div id="root">');

    const bootstrap = (await (await fetch(`${base}/api/bootstrap`)).json()) as { events: { slug: string }[] };
    expect(bootstrap.events.map((event: { slug: string }) => event.slug)).toContain('hackathon');
    expect(JSON.stringify(bootstrap)).not.toContain('Main Block');

    const session = await fetch(`${base}/api/auth/csrf`, { headers: { 'X-Forwarded-Proto': 'https' } });
    const cookie = session.headers.getSetCookie()[0].split(';')[0];
    const { token } = (await session.json()) as { token: string };
    const login = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie,
        'x-csrf-token': token,
        origin: 'https://club.example',
        'x-forwarded-proto': 'https',
      },
      body: JSON.stringify({ email: 'lead@club.example', password: 'a very long bootstrap password' }),
    });
    expect(login.status).toBe(200);
    const setCookie = login.headers.getSetCookie()[0];
    expect(setCookie).toContain('Secure');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Lax');

    const blocked = await fetch(`${base}/api/admin/overview`, { headers: { cookie } });
    expect(blocked.status).toBe(401);

    for (const attack of [
      '/uploads/poster/%2e%2e/%2e%2e/app.db',
      '/uploads/poster/..%2f..%2fapp.db',
      '/uploads/%2e%2e%2fapp.db',
      '/uploads/poster/....//app.db',
      '/uploads/.server.lock',
    ]) {
      const response = await rawGet(port, attack);
      expect(response.status, attack).toBe(404);
      expect(response.body, attack).not.toContain('SQLite format 3');
    }
    const database = await rawGet(port, '/app.db');
    expect(database.body).not.toContain('SQLite format 3');
    expect(database.body).toContain('<div id="root">');

    const second = startNode([entry], { ...productionEnv(dataDir, await freePort()) });
    expect((await second.waitForExit()).code).toBe(1);
    expect(second.output()).toContain('DATA_DIR_BUSY');

    expect(await server.stop('SIGTERM')).toBe(0);
    expect(server.output()).toContain('shutdown complete');
    server = undefined;
  });

  it('creates admins, writes and prunes backups, and restores the database and uploads from the command line', async () => {
    const env = productionEnv(dataDir, port);

    server = startNode([entry], env);
    await waitForHealth(port);
    const lead = await adminSession(port, 'lead@club.example', 'a very long bootstrap password');
    const form = new FormData();
    form.append('file', new Blob([PNG], { type: 'image/png' }), 'poster.png');
    const upload = await fetch(`http://127.0.0.1:${port}/api/admin/uploads/poster`, {
      method: 'POST',
      headers: { cookie: lead.cookie, 'x-csrf-token': lead.csrf, origin: 'https://club.example', 'x-forwarded-proto': 'https' },
      body: form,
    });
    expect(upload.status).toBe(201);
    const poster = (await upload.json()) as { path: string };
    expect(poster.path).toMatch(/^\/uploads\/poster\/[0-9a-f-]+\.png$/);
    expect(await server.stop('SIGTERM')).toBe(0);
    server = undefined;

    const createAdmin = (email: string) =>
      run(process.execPath, [cli('create-admin'), '--email', email, '--name', 'Organizer', '--password', 'another long password', '--role', 'organizer'], {
        cwd: root,
        env,
      });
    expect((await createAdmin('organizer@club.example')).stdout).toContain('Created organizer@club.example');

    const backup = async () => {
      const result = await run(process.execPath, [cli('backup'), '--keep', '2'], { cwd: root, env });
      return /Backup written: (.+)/.exec(result.stdout)?.[1] ?? '';
    };
    const first = await backup();
    expect((await createAdmin('temporary@club.example')).stdout).toContain('Created temporary@club.example');
    const second = await backup();
    await backup();
    const archives = (await fs.readdir(path.join(dataDir, 'backups'))).filter((name) => name.endsWith('.tar.gz'));
    expect(archives).toHaveLength(2);
    expect(archives).not.toContain(path.basename(first));

    const verified = await run(process.execPath, [cli('restore'), '--verify'], { cwd: root, env });
    expect(verified.stdout).toContain('Backup is intact');

    const posterFile = path.join(dataDir, poster.path.slice('/uploads/'.length));
    await fs.rm(posterFile);

    server = startNode([entry], env);
    await waitForHealth(port);
    expect((await fetch(`http://127.0.0.1:${port}${poster.path}`)).status).toBe(404);
    const busy = await run(process.execPath, [cli('restore'), '--yes'], { cwd: root, env }).catch((err: { stderr: string }) => err);
    expect((busy as { stderr: string }).stderr).toContain('DATA_DIR_BUSY');
    expect(await server.stop('SIGTERM')).toBe(0);
    server = undefined;

    const restored = await run(process.execPath, [cli('restore'), '--file', second, '--yes'], { cwd: root, env });
    expect(restored.stdout).toContain('Restored');
    expect(existsSync(posterFile)).toBe(true);

    server = startNode([entry], env);
    await waitForHealth(port);
    const served = await fetch(`http://127.0.0.1:${port}${poster.path}`);
    expect(served.status).toBe(200);
    expect(served.headers.get('content-type')).toBe('image/png');
    const organizer = await adminSession(port, 'organizer@club.example', 'another long password');
    expect(organizer.admin).toMatchObject({ email: 'organizer@club.example', role: 'organizer' });
    expect((await login(port, 'temporary@club.example', 'another long password')).status).toBe(401);
    expect(await server.stop('SIGTERM')).toBe(0);
    server = undefined;
  });
});
