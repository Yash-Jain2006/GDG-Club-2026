import { existsSync } from 'node:fs';
import path from 'node:path';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import session from 'express-session';
import helmet from 'helmet';
import type { AppConfig } from './config.js';
import { logger } from './logger.js';
import { csrfGuard } from './middleware/csrf.js';
import { apiNotFound, errorHandler } from './middleware/error.js';
import { createLimiters } from './middleware/rateLimit.js';
import { requestId } from './middleware/requestId.js';
import { createAdminRouter } from './routes/admin.js';
import { createAuthRouter } from './routes/auth.js';
import { createHealthRouter } from './routes/health.js';
import { createPublicRouter } from './routes/public.js';
import { createRegistrationRouter } from './routes/registrations.js';
import { Cms } from './services/cms.js';
import { createMailer, renderMail, resolveMailJob, type Mailer, type RegistrationMailJob } from './services/mailer.js';
import { hashPassword } from './services/password.js';
import { createRegistrationService, type RegistrationService } from './services/registration.js';
import { openDatabase, type Db } from './storage/db.js';
import { acquireInstanceLock } from './storage/instanceLock.js';
import { ensureDataDirs, resolvePaths, type DataPaths } from './storage/paths.js';
import { SqliteSessionStore } from './storage/sessionStore.js';

export interface AppOptions {
  now?: () => number;
}

export interface AppContext {
  config: AppConfig;
  paths: DataPaths;
  db: Db;
  cms: Cms;
  mailer: Mailer;
  registrations: RegistrationService;
  sessionStore: SqliteSessionStore;
  app: Express;
  close: () => Promise<void>;
}

async function ensureBootstrapAdmin(db: Db, config: AppConfig): Promise<void> {
  const bootstrap = config.bootstrapAdmin;
  if (!bootstrap) return;
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM admins').get() as { n: number };
  if (n > 0) return;
  const passwordHash = await hashPassword(bootstrap.password);
  db.prepare('INSERT INTO admins (email, name, password_hash, role, active, created_at) VALUES (?, ?, ?, ?, 1, ?)').run(
    bootstrap.email,
    bootstrap.name,
    passwordHash,
    'admin',
    Date.now(),
  );
  logger.info('created the bootstrap admin account', { email: bootstrap.email });
}

function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const started = process.hrtime.bigint();
  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - started) / 1e6;
    const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
    logger[level]('request', {
      requestId: res.locals.requestId,
      method: req.method,
      path: req.path,
      status: res.statusCode,
      durationMs: Math.round(durationMs * 10) / 10,
    });
  });
  next();
}

export async function createApp(config: AppConfig, options: AppOptions = {}): Promise<AppContext> {
  const paths = resolvePaths(config.dataDir);
  await ensureDataDirs(paths);
  const releaseLock = await acquireInstanceLock(paths, 15_000);

  let db: Db | undefined;
  try {
    db = openDatabase(paths.db);
    const database = db;
    const cms = new Cms(database, paths);
    await cms.bootstrap();
    await ensureBootstrapAdmin(database, config);

    const mailer = createMailer(config, paths);
    const notify = async (job: RegistrationMailJob): Promise<void> => {
      const events = await cms.events.read();
      const nameOf = (eventId: string) => events.find((event) => event.id === eventId)?.name ?? 'your event';
      await mailer.send(renderMail(resolveMailJob(job, nameOf), config.publicUrl, config.verifyHoldMs / 3_600_000));
    };
    const registrations = createRegistrationService({
      db: database,
      verifyHoldMs: config.verifyHoldMs,
      ticketSecret: config.ticketSecret,
      notify,
      now: options.now,
    });
    const sessionStore = new SqliteSessionStore(database, config.adminSessionMs);
    const limiters = createLimiters(config);

    const app = express();
    app.disable('x-powered-by');
    app.set('trust proxy', config.trustProxy);
    app.use(requestId);
    app.use(
      helmet({
        contentSecurityPolicy: {
          useDefaults: false,
          directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'"],
            styleSrc: ["'self'", "'unsafe-inline'"],
            imgSrc: ["'self'", 'data:', 'blob:'],
            fontSrc: ["'self'"],
            connectSrc: ["'self'"],
            objectSrc: ["'none'"],
            baseUri: ["'self'"],
            formAction: ["'self'"],
            frameSrc: ["'self'"],
            workerSrc: ["'self'", 'blob:'],
            frameAncestors: config.allowEmbed ? ['*'] : ["'self'"],
            upgradeInsecureRequests: config.isProduction ? [] : null,
          },
        },
        crossOriginEmbedderPolicy: false,
        frameguard: config.allowEmbed ? false : { action: 'sameorigin' },
        crossOriginResourcePolicy: { policy: config.allowEmbed ? 'cross-origin' : 'same-origin' },
        referrerPolicy: { policy: 'no-referrer' },
        strictTransportSecurity: config.isProduction ? { maxAge: 15_552_000, includeSubDomains: true } : false,
      }),
    );
    app.use(requestLogger);

    app.use('/api/health', createHealthRouter({ db: database, paths }));

    app.use('/api', limiters.api);
    app.use('/api', express.json({ limit: '256kb' }));
    app.use(
      session({
        name: 'tv.sid',
        secret: config.sessionSecret,
        store: sessionStore,
        resave: false,
        saveUninitialized: false,
        rolling: false,
        cookie: {
          path: '/',
          httpOnly: true,
          sameSite: 'lax',
          secure: config.cookieSecure,
          maxAge: config.adminSessionMs,
        },
      }),
    );
    app.use('/api', csrfGuard(config.allowedOrigins));

    app.use('/api/auth', createAuthRouter({ db: database, sessionStore, limiters, config }));
    app.use(
      '/api/registrations',
      createRegistrationRouter({ cms, registrations, limiters, ticketSecret: config.ticketSecret, now: options.now }),
    );
    app.use('/api/admin', createAdminRouter({ db: database, cms, registrations, sessionStore, paths, config, now: options.now }));
    app.use('/api', createPublicRouter({ cms, registrations, now: options.now }));
    app.use('/api', apiNotFound);

    app.use(
      '/uploads',
      express.static(paths.uploads, {
        index: false,
        dotfiles: 'deny',
        immutable: true,
        maxAge: '30d',
        setHeaders: (res) => {
          res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
          res.setHeader('X-Robots-Tag', 'noindex');
        },
      }),
    );
    app.use('/uploads', (_req, res) => {
      res.status(404).end();
    });

    const indexFile = path.join(config.clientDist, 'index.html');
    if (existsSync(indexFile)) {
      app.use(
        express.static(config.clientDist, {
          index: false,
          maxAge: '1h',
          setHeaders: (res, filePath) => {
            if (filePath.includes(`${path.sep}assets${path.sep}`)) {
              res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            } else {
              res.setHeader('Cache-Control', 'no-cache');
            }
          },
        }),
      );
      app.get('/{*splat}', (_req, res) => {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(indexFile);
      });
    } else {
      app.use((_req, res) => {
        res.status(404).type('text/plain').send('The frontend has not been built yet. Run "npm run build".');
      });
    }

    app.use(errorHandler);

    let closed = false;
    const close = async (): Promise<void> => {
      if (closed) return;
      closed = true;
      database.close();
      await releaseLock();
    };

    return { config, paths, db: database, cms, mailer, registrations, sessionStore, app, close };
  } catch (err) {
    db?.close();
    await releaseLock().catch(() => undefined);
    throw err;
  }
}
