import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { logger } from './logger.js';
import { pruneUploads } from './services/uploadsGc.js';

const config = loadConfig();
const context = await createApp(config);

const server = context.app.listen(config.port, config.host, () => {
  logger.info('server listening', {
    host: config.host,
    port: config.port,
    env: config.env,
    dataDir: config.dataDir,
    mail: config.mail.mode,
  });
});
server.keepAliveTimeout = 30_000;
server.headersTimeout = 35_000;
server.requestTimeout = 60_000;

server.on('error', (err) => {
  logger.error('server error', { error: err.message });
  process.exit(1);
});

let ticks = 0;
const runMaintenance = async (): Promise<void> => {
  try {
    await context.registrations.sweep();
    context.sessionStore.prune();
    ticks += 1;
    if (ticks % 12 === 0) {
      const removed = await pruneUploads(context.cms, context.paths);
      if (removed > 0) logger.info('removed unused uploads', { removed });
    }
  } catch (err) {
    logger.error('maintenance failed', { error: err instanceof Error ? err.message : String(err) });
  }
};
const maintenance = setInterval(() => {
  void runMaintenance();
}, 5 * 60_000);
maintenance.unref();

let closing = false;
const shutdown = (signal: string): void => {
  if (closing) return;
  closing = true;
  logger.info('shutting down', { signal });
  clearInterval(maintenance);
  const deadline = setTimeout(() => {
    logger.error('shutdown timed out');
    process.exit(1);
  }, 20_000);
  deadline.unref();

  server.close((err) => {
    void (async () => {
      if (err) logger.error('error while closing the server', { error: err.message });
      await context.close();
      logger.info('shutdown complete');
      process.exit(err ? 1 : 0);
    })();
  });
  server.closeIdleConnections();
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (reason) => {
  logger.error('unhandled rejection', { error: reason instanceof Error ? reason.message : String(reason) });
});
process.on('uncaughtException', (err) => {
  logger.error('uncaught exception', { error: err.message, stack: err.stack });
  shutdown('uncaughtException');
});
