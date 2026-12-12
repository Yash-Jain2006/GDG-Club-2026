import { promises as fs } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { loadConfig } from '../config.js';
import { createBackup } from '../storage/backup.js';
import { openDatabase } from '../storage/db.js';
import { ensureDataDirs, resolvePaths } from '../storage/paths.js';

const { values } = parseArgs({ options: { keep: { type: 'string', default: '14' } } });
const keep = Number(values.keep);
if (!Number.isInteger(keep) || keep < 1) throw new Error('--keep must be a positive whole number');

const config = loadConfig();
const paths = resolvePaths(config.dataDir);
await ensureDataDirs(paths);

const db = openDatabase(paths.db);
const { archive, manifest } = await createBackup(db, paths);
db.close();

const archives = (await fs.readdir(paths.backups)).filter((name) => /^techverse-.*\.tar\.gz$/.test(name)).sort();
for (const name of archives.slice(0, Math.max(0, archives.length - keep))) {
  await fs.unlink(path.join(paths.backups, name));
}

const { size } = await fs.stat(archive);
console.log(`Backup written: ${archive}`);
console.log(`Files: ${manifest.files.length}, size: ${(size / 1024).toFixed(1)} KiB, keeping the newest ${keep} backups.`);
