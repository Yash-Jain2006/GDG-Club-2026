import type { AdminUser } from '../shared/schemas.js';

declare global {
  namespace Express {
    interface Request {
      admin?: AdminUser;
    }
  }
}

declare module 'express-session' {
  interface SessionData {
    adminId?: number;
    csrfToken?: string;
  }
}

export {};
