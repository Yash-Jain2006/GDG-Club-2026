import path from 'node:path';
import lockfile from 'proper-lockfile';
import { AppError } from '../errors.js';
import type { DataPaths } from './paths.js';

const LOCK_FILE = '.server';
const LOCK_OPTIONS = { realpath: false, stale: 30_000, update: 5_000 };

export async function acquireInstanceLock(paths: DataPaths, waitMs = 0): Promise<() => Promise<void>> {
  const retries = waitMs > 0 ? { retries: Math.ceil(waitMs / 500), minTimeout: 500, maxTimeout: 500, factor: 1 } : { retries: 0 };
  try {
    return await lockfile.lock(path.join(paths.root, LOCK_FILE), { ...LOCK_OPTIONS, retries });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ELOCKED') {
      throw new AppError(
        409,
        'DATA_DIR_BUSY',
        'Another process is using this data directory. Stop the running server before starting another one or restoring a backup.',
      );
    }
    throw err;
  }
}
