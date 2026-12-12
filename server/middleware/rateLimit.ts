import { rateLimit } from 'express-rate-limit';
import type { AppConfig } from '../config.js';

export type Limiters = ReturnType<typeof createLimiters>;

const message = { error: { code: 'RATE_LIMITED', message: 'Too many requests. Please wait and try again.' } };

export function createLimiters(config: AppConfig) {
  const make = (limit: number, windowMs: number) =>
    rateLimit({ windowMs, limit, standardHeaders: 'draft-8', legacyHeaders: false, message });
  return {
    api: make(config.rateLimit.api, 15 * 60_000),
    login: make(config.rateLimit.login, 15 * 60_000),
    register: make(config.rateLimit.register, 60 * 60_000),
    lookup: make(config.rateLimit.lookup, 15 * 60_000),
  };
}
