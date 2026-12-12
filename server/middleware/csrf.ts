import { timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../errors.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function csrfGuard(allowedOrigins: Set<string>) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (SAFE_METHODS.has(req.method)) {
      next();
      return;
    }
    const origin = req.header('origin');
    if (origin && !allowedOrigins.has(origin)) {
      next(new AppError(403, 'BAD_ORIGIN', 'This request came from an unexpected origin.'));
      return;
    }
    const expected = req.session.csrfToken;
    const provided = req.header('x-csrf-token');
    if (!expected || !provided || !safeEqual(expected, provided)) {
      next(new AppError(403, 'CSRF_INVALID', 'Your session expired. Refresh the page and try again.'));
      return;
    }
    next();
  };
}
