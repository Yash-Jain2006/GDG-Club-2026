import { promises as fs } from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import type { Db } from '../storage/db.js';
import type { DataPaths } from '../storage/paths.js';

export function createHealthRouter(deps: { db: Db; paths: DataPaths }): Router {
  const router = Router();

  router.get('/', async (_req, res) => {
    const checks: Record<string, string> = {};
    try {
      deps.db.prepare('SELECT 1 AS ok').get();
      checks.database = 'ok';
    } catch {
      checks.database = 'failed';
    }
    try {
      const probe = path.join(deps.paths.root, `.health-${process.pid}`);
      await fs.writeFile(probe, '');
      await fs.unlink(probe);
      checks.storage = 'ok';
    } catch {
      checks.storage = 'failed';
    }

    let version = 'unknown';
    try {
      version = (JSON.parse(await fs.readFile(path.join(process.cwd(), 'package.json'), 'utf8')) as { version: string }).version;
    } catch {
      version = 'unknown';
    }

    const ok = Object.values(checks).every((value) => value === 'ok');
    res.status(ok ? 200 : 503).json({
      status: ok ? 'ok' : 'degraded',
      version,
      uptimeSeconds: Math.round(process.uptime()),
      checks,
      time: new Date().toISOString(),
    });
  });

  return router;
}
