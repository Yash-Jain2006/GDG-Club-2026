import { promises as fs } from 'node:fs';
import path from 'node:path';

export interface DataPaths {
  root: string;
  db: string;
  cms: string;
  uploads: string;
  backups: string;
  outbox: string;
}

export function resolvePaths(dataDir: string): DataPaths {
  const root = path.resolve(dataDir);
  return {
    root,
    db: path.join(root, 'app.db'),
    cms: path.join(root, 'cms'),
    uploads: path.join(root, 'uploads'),
    backups: path.join(root, 'backups'),
    outbox: path.join(root, 'outbox'),
  };
}

export async function ensureDataDirs(paths: DataPaths): Promise<void> {
  for (const dir of [paths.root, paths.cms, paths.uploads, paths.backups, paths.outbox]) {
    await fs.mkdir(dir, { recursive: true, mode: 0o750 });
  }
}
