import { promises as fs } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { loadConfig } from '../config.js';
import { restoreBackup, verifyBackup } from '../storage/backup.js';
import { acquireInstanceLock } from '../storage/instanceLock.js';
import { ensureDataDirs, resolvePaths } from '../storage/paths.js';
import { ask } from './prompt.js';

const { values } = parseArgs({
  options: { file: { type: 'string' }, yes: { type: 'boolean', default: false }, verify: { type: 'boolean', default: false } },
});

const config = loadConfig();
const paths = resolvePaths(config.dataDir);
await ensureDataDirs(paths);

let archive = values.file ? path.resolve(values.file) : '';
if (!archive) {
  const archives = (await fs.readdir(paths.backups)).filter((name) => /^techverse-.*\.tar\.gz$/.test(name)).sort();
  if (archives.length === 0) throw new Error(`No backups found in ${paths.backups}`);
  archive = path.join(paths.backups, archives[archives.length - 1]);
}
await fs.access(archive);

if (values.verify) {
  const manifest = await verifyBackup(archive, paths);
  console.log(`Backup is intact: ${archive} (${manifest.files.length} files, created ${manifest.createdAt})`);
  process.exit(0);
}

const release = await acquireInstanceLock(paths);
try {
  if (!values.yes) {
    const answer = await ask(`This replaces the database, CMS content and uploads in ${paths.root} with ${path.basename(archive)}. Type RESTORE to continue: `);
    if (answer !== 'RESTORE') {
      console.log('Nothing was changed.');
      process.exit(0);
    }
  }
  const manifest = await restoreBackup(archive, paths);
  console.log(`Restored ${manifest.files.length} files from ${archive} (created ${manifest.createdAt}).`);
} finally {
  await release();
}
