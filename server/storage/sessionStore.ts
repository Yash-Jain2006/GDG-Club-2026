import session from 'express-session';
import type { Db } from './db.js';

export class SqliteSessionStore extends session.Store {
  constructor(
    private readonly db: Db,
    private readonly ttlMs: number,
  ) {
    super();
  }

  private expiresAt(sess: session.SessionData): number {
    const expires = sess.cookie?.expires;
    return expires ? new Date(expires).getTime() : Date.now() + this.ttlMs;
  }

  get(sid: string, callback: (err: unknown, session?: session.SessionData | null) => void): void {
    try {
      const row = this.db.prepare('SELECT data, expires_at FROM sessions WHERE sid = ?').get(sid) as
        | { data: string; expires_at: number }
        | undefined;
      if (!row) {
        callback(null, null);
        return;
      }
      if (row.expires_at <= Date.now()) {
        this.db.prepare('DELETE FROM sessions WHERE sid = ?').run(sid);
        callback(null, null);
        return;
      }
      callback(null, JSON.parse(row.data) as session.SessionData);
    } catch (err) {
      callback(err);
    }
  }

  set(sid: string, sess: session.SessionData, callback?: (err?: unknown) => void): void {
    try {
      this.db
        .prepare(
          `INSERT INTO sessions (sid, data, expires_at, created_at) VALUES (?, ?, ?, ?)
           ON CONFLICT(sid) DO UPDATE SET data = excluded.data, expires_at = excluded.expires_at`,
        )
        .run(sid, JSON.stringify(sess), this.expiresAt(sess), Date.now());
      callback?.(null);
    } catch (err) {
      callback?.(err);
    }
  }

  destroy(sid: string, callback?: (err?: unknown) => void): void {
    try {
      this.db.prepare('DELETE FROM sessions WHERE sid = ?').run(sid);
      callback?.(null);
    } catch (err) {
      callback?.(err);
    }
  }

  touch(sid: string, sess: session.SessionData, callback?: (err?: unknown) => void): void {
    try {
      this.db.prepare('UPDATE sessions SET expires_at = ? WHERE sid = ?').run(this.expiresAt(sess), sid);
      callback?.(null);
    } catch (err) {
      callback?.(err);
    }
  }

  annotate(sid: string, fields: { adminId: number; ip: string; userAgent: string }): void {
    this.db.prepare('UPDATE sessions SET admin_id = ?, ip = ?, user_agent = ? WHERE sid = ?').run(fields.adminId, fields.ip, fields.userAgent.slice(0, 300), sid);
  }

  destroyForAdmin(adminId: number, exceptSid?: string): number {
    if (exceptSid) {
      return this.db.prepare('DELETE FROM sessions WHERE admin_id = ? AND sid != ?').run(adminId, exceptSid).changes;
    }
    return this.db.prepare('DELETE FROM sessions WHERE admin_id = ?').run(adminId).changes;
  }

  prune(): number {
    return this.db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now()).changes;
  }
}
