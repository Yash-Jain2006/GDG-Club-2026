import { randomBytes } from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';
import { logger } from './logger.js';

dotenv.config({ quiet: true });

const optionalNumber = <T extends z.ZodType<number>>(schema: T) =>
  z.preprocess((value) => (value === '' || value === undefined ? undefined : value), schema);

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: optionalNumber(z.coerce.number().int().min(1).max(65535)).default(4000),
  PUBLIC_URL: z.string().optional(),
  DATA_DIR: z.string().default('data'),
  TRUST_PROXY: optionalNumber(z.coerce.number().int().min(0).max(10)).default(1),
  ALLOW_EMBED: z.enum(['true', 'false']).default('false'),
  ALLOWED_ORIGINS: z.string().default(''),
  COOKIE_SECURE: z.enum(['auto', 'true', 'false']).default('auto'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  SESSION_SECRET: z.string().optional(),
  TICKET_SECRET: z.string().optional(),
  ADMIN_SESSION_HOURS: optionalNumber(z.coerce.number().min(0.5).max(168)).default(12),
  ANONYMOUS_SESSION_HOURS: optionalNumber(z.coerce.number().min(0.25).max(168)).default(2),
  VERIFY_HOLD_HOURS: optionalNumber(z.coerce.number().min(0.01).max(168)).default(24),
  RATE_LIMIT_API_MAX: optionalNumber(z.coerce.number().int().min(1)).default(1200),
  RATE_LIMIT_LOGIN_MAX: optionalNumber(z.coerce.number().int().min(1)).default(8),
  RATE_LIMIT_REGISTER_MAX: optionalNumber(z.coerce.number().int().min(1)).default(30),
  RATE_LIMIT_LOOKUP_MAX: optionalNumber(z.coerce.number().int().min(1)).default(10),
  UPLOAD_MAX_MB: optionalNumber(z.coerce.number().min(0.1).max(25)).default(5),
  MAIL_MODE: z.enum(['smtp', 'outbox']).optional(),
  SMTP_HOST: z.string().default(''),
  SMTP_PORT: optionalNumber(z.coerce.number().int().min(1).max(65535)).default(587),
  SMTP_SECURE: z.enum(['true', 'false']).default('false'),
  SMTP_USER: z.string().default(''),
  SMTP_PASS: z.string().default(''),
  SMTP_FROM: z.string().default('GDG on Campus <no-reply@localhost>'),
  BOOTSTRAP_ADMIN_EMAIL: z.string().default(''),
  BOOTSTRAP_ADMIN_PASSWORD: z.string().default(''),
  BOOTSTRAP_ADMIN_NAME: z.string().default('Club Admin'),
});

export interface AppConfig {
  env: 'development' | 'test' | 'production';
  isProduction: boolean;
  host: string;
  port: number;
  publicUrl: string;
  dataDir: string;
  trustProxy: number;
  allowEmbed: boolean;
  cookieSecure: boolean;
  logLevel: string;
  sessionSecret: string;
  ticketSecret: string;
  adminSessionMs: number;
  anonymousSessionMs: number;
  verifyHoldMs: number;
  rateLimit: { api: number; login: number; register: number; lookup: number };
  uploadMaxBytes: number;
  mail: {
    mode: 'smtp' | 'outbox';
    host: string;
    port: number;
    secure: boolean;
    user: string;
    pass: string;
    from: string;
  };
  bootstrapAdmin: { email: string; password: string; name: string } | null;
  allowedOrigins: Set<string>;
  clientDist: string;
}

function originOf(value: string, label: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${label} is not a valid URL: ${value}`);
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error(`${label} must be an http(s) URL: ${value}`);
  return url.origin;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = envSchema.safeParse(env);
  if (!parsed.success) {
    const details = parsed.error.issues.map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`);
    throw new Error(`Invalid environment configuration:\n${details.join('\n')}`);
  }
  const value = parsed.data;
  const isProduction = value.NODE_ENV === 'production';

  if (!value.PUBLIC_URL && isProduction) throw new Error('PUBLIC_URL is required in production');
  const publicUrl = (value.PUBLIC_URL ?? 'http://localhost:5173').replace(/\/$/, '');
  if (isProduction && !publicUrl.startsWith('https://')) throw new Error('PUBLIC_URL must use https in production');

  const secret = (name: 'SESSION_SECRET' | 'TICKET_SECRET', provided?: string) => {
    if (provided && provided.length >= 32) return provided;
    if (isProduction) throw new Error(`${name} must be set to at least 32 characters in production`);
    if (provided) throw new Error(`${name} must be at least 32 characters`);
    logger.warn(`${name} is not set; using a random value for this run`);
    return randomBytes(32).toString('hex');
  };

  const mailMode = value.MAIL_MODE ?? (isProduction ? 'smtp' : 'outbox');
  if (mailMode === 'smtp' && !value.SMTP_HOST) {
    throw new Error('MAIL_MODE=smtp needs SMTP_HOST. Set MAIL_MODE=outbox only for local testing.');
  }
  if (isProduction && mailMode === 'outbox') {
    logger.warn('MAIL_MODE=outbox in production: verification emails are written to disk, not delivered');
  }

  const allowedOrigins = new Set([originOf(publicUrl, 'PUBLIC_URL')]);
  for (const entry of value.ALLOWED_ORIGINS.split(',').map((item) => item.trim()).filter(Boolean)) {
    allowedOrigins.add(originOf(entry, 'ALLOWED_ORIGINS'));
  }
  if (!isProduction) {
    for (const origin of ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:4000', 'http://127.0.0.1:4000']) {
      allowedOrigins.add(origin);
    }
  }

  const hasBootstrap = Boolean(value.BOOTSTRAP_ADMIN_EMAIL && value.BOOTSTRAP_ADMIN_PASSWORD);
  if (hasBootstrap && value.BOOTSTRAP_ADMIN_PASSWORD.length < 12) {
    throw new Error('BOOTSTRAP_ADMIN_PASSWORD must be at least 12 characters');
  }

  return {
    env: value.NODE_ENV,
    isProduction,
    host: value.HOST,
    port: value.PORT,
    publicUrl,
    dataDir: path.resolve(value.DATA_DIR),
    trustProxy: value.TRUST_PROXY,
    allowEmbed: value.ALLOW_EMBED === 'true',
    cookieSecure: value.COOKIE_SECURE === 'true' || (value.COOKIE_SECURE === 'auto' && isProduction),
    logLevel: value.LOG_LEVEL,
    sessionSecret: secret('SESSION_SECRET', value.SESSION_SECRET),
    ticketSecret: secret('TICKET_SECRET', value.TICKET_SECRET),
    adminSessionMs: value.ADMIN_SESSION_HOURS * 3_600_000,
    anonymousSessionMs: value.ANONYMOUS_SESSION_HOURS * 3_600_000,
    verifyHoldMs: value.VERIFY_HOLD_HOURS * 3_600_000,
    rateLimit: {
      api: value.RATE_LIMIT_API_MAX,
      login: value.RATE_LIMIT_LOGIN_MAX,
      register: value.RATE_LIMIT_REGISTER_MAX,
      lookup: value.RATE_LIMIT_LOOKUP_MAX,
    },
    uploadMaxBytes: Math.round(value.UPLOAD_MAX_MB * 1024 * 1024),
    mail: {
      mode: mailMode,
      host: value.SMTP_HOST,
      port: value.SMTP_PORT,
      secure: value.SMTP_SECURE === 'true',
      user: value.SMTP_USER,
      pass: value.SMTP_PASS,
      from: value.SMTP_FROM,
    },
    bootstrapAdmin: hasBootstrap
      ? { email: value.BOOTSTRAP_ADMIN_EMAIL.toLowerCase(), password: value.BOOTSTRAP_ADMIN_PASSWORD, name: value.BOOTSTRAP_ADMIN_NAME }
      : null,
    allowedOrigins,
    clientDist: path.join(process.cwd(), 'dist', 'client'),
  };
}
