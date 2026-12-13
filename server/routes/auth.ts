import { randomBytes } from 'node:crypto';
import { Router, type Request } from 'express';
import { loginSchema } from '../../shared/schemas.js';
import type { AppConfig } from '../config.js';
import { AppError } from '../errors.js';
import { requireAuth } from '../middleware/auth.js';
import type { Limiters } from '../middleware/rateLimit.js';
import { hashPassword, verifyPassword } from '../services/password.js';
import type { Db } from '../storage/db.js';
import type { SqliteSessionStore } from '../storage/sessionStore.js';

export interface AuthDeps {
  db: Db;
  sessionStore: SqliteSessionStore;
  limiters: Limiters;
  config: AppConfig;
}

interface AdminRow {
  id: number;
  email: string;
  name: string;
  role: 'admin' | 'organizer';
  active: number;
  password_hash: string;
}

const COOKIE_NAME = 'tv.sid';

const regenerate = (req: Request) =>
  new Promise<void>((resolve, reject) => {
    req.session.regenerate((err) => (err ? reject(err) : resolve()));
  });

const destroy = (req: Request) =>
  new Promise<void>((resolve, reject) => {
    req.session.destroy((err) => (err ? reject(err) : resolve()));
  });

let decoyHash: Promise<string> | undefined;
const decoy = () => (decoyHash ??= hashPassword(randomBytes(32).toString('hex')));

export function createAuthRouter(deps: AuthDeps): Router {
  const router = Router();

  router.get('/csrf', (req, res) => {
    if (!req.session.csrfToken) {
      req.session.csrfToken = randomBytes(32).toString('hex');
      if (!req.session.adminId) req.session.cookie.maxAge = deps.config.anonymousSessionMs;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ token: req.session.csrfToken });
  });

  router.post('/login', deps.limiters.login, async (req, res) => {
    const input = loginSchema.parse(req.body);
    const row = deps.db.prepare('SELECT id, email, name, role, active, password_hash FROM admins WHERE email = ?').get(input.email) as
      | AdminRow
      | undefined;
    const passwordOk = await verifyPassword(row?.password_hash ?? (await decoy()), input.password);
    if (!row || !row.active || !passwordOk) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'Email or password is wrong.');
    }

    await regenerate(req);
    req.session.adminId = row.id;
    req.session.csrfToken = randomBytes(32).toString('hex');
    req.session.cookie.maxAge = deps.config.adminSessionMs;
    deps.sessionStore.annotate(req.sessionID, {
      adminId: row.id,
      ip: req.ip ?? '',
      userAgent: req.header('user-agent') ?? '',
    });
    deps.db.prepare('UPDATE admins SET last_login_at = ? WHERE id = ?').run(Date.now(), row.id);

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      admin: { id: row.id, email: row.email, name: row.name, role: row.role },
      csrfToken: req.session.csrfToken,
    });
  });

  router.post('/logout', async (req, res) => {
    if (req.session.adminId) {
      await destroy(req);
      res.clearCookie(COOKIE_NAME, { path: '/', httpOnly: true, sameSite: 'lax', secure: deps.config.cookieSecure });
    }
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true });
  });

  router.get('/session', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const row = req.session.adminId
      ? (deps.db.prepare('SELECT id, email, name, role, active FROM admins WHERE id = ?').get(req.session.adminId) as AdminRow | undefined)
      : undefined;
    if (!row || !row.active) {
      res.json({ admin: null });
      return;
    }
    res.json({ admin: { id: row.id, email: row.email, name: row.name, role: row.role } });
  });

  router.get('/me', requireAuth(deps.db), (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ admin: req.admin });
  });

  return router;
}
