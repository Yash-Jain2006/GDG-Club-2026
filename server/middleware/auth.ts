import type { NextFunction, Request, Response } from 'express';
import type { AdminRole, AdminUser } from '../../shared/schemas.js';
import { AppError } from '../errors.js';
import type { Db } from '../storage/db.js';

export function requireAuth(db: Db) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const adminId = req.session.adminId;
    if (!adminId) {
      next(new AppError(401, 'UNAUTHENTICATED', 'Sign in to continue.'));
      return;
    }
    const row = db.prepare('SELECT id, email, name, role, active FROM admins WHERE id = ?').get(adminId) as
      | (AdminUser & { active: number })
      | undefined;
    if (!row || !row.active) {
      req.session.destroy(() => undefined);
      next(new AppError(401, 'UNAUTHENTICATED', 'Your account is no longer active.'));
      return;
    }
    req.admin = { id: row.id, email: row.email, name: row.name, role: row.role };
    next();
  };
}

export function requireRole(role: AdminRole) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (req.admin?.role !== role) {
      next(new AppError(403, 'FORBIDDEN', 'This action needs the admin role.'));
      return;
    }
    next();
  };
}

export function currentAdmin(req: Request): AdminUser {
  if (!req.admin) throw new AppError(401, 'UNAUTHENTICATED', 'Sign in to continue.');
  return req.admin;
}
