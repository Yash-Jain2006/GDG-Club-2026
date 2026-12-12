import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import * as tar from 'tar';
import type { Db } from './db.js';
import type { DataPaths } from './paths.js';

export interface BackupManifest {
  format: 1;
  createdAt: string;
  files: { path: string; bytes: number; sha256: string }[];
}

async function sha256(file: string): Promise<string> {
  return createHash('sha256').update(await fs.readFile(file)).digest('hex');
}

async function listFiles(dir: string, base = dir): Promise<string[]> {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw err;
  }
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await listFiles(full, base)));
    else if (entry.isFile()) files.push(path.relative(base, full));
  }
  return files.sort();
}

async function moveIfPresent(from: string, to: string): Promise<void> {
  try {
    await fs.rename(from, to);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
  }
}

export async function createBackup(db: Db, paths: DataPaths): Promise<{ archive: string; manifest: BackupManifest }> {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const staging = path.join(paths.backups, `.staging-${stamp}`);
  await fs.mkdir(path.join(staging, 'db'), { recursive: true });
  await fs.mkdir(path.join(staging, 'cms'), { recursive: true });

  const snapshot = path.join(staging, 'db', 'app.db');
  db.prepare('VACUUM INTO ?').run(snapshot);

  for (const name of (await fs.readdir(paths.cms)).filter((entry) => entry.endsWith('.json'))) {
    await fs.copyFile(path.join(paths.cms, name), path.join(staging, 'cms', name));
  }
  for (const relative of await listFiles(paths.uploads)) {
    const target = path.join(staging, 'uploads', relative);
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.copyFile(path.join(paths.uploads, relative), target);
  }

  const manifest: BackupManifest = { format: 1, createdAt: new Date().toISOString(), files: [] };
  for (const relative of await listFiles(staging)) {
    const full = path.join(staging, relative);
    const stat = await fs.stat(full);
    manifest.files.push({ path: relative, bytes: stat.size, sha256: await sha256(full) });
  }
  await fs.writeFile(path.join(staging, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);

  const archive = path.join(paths.backups, `techverse-${stamp}.tar.gz`);
  await tar.create({ gzip: true, cwd: staging, file: archive, portable: true }, ['.']);
  await fs.rm(staging, { recursive: true, force: true });
  return { archive, manifest };
}

async function extractArchive(archive: string, staging: string): Promise<BackupManifest> {
  await tar.extract({
    file: archive,
    cwd: staging,
    strict: true,
    filter: (entryPath) => !path.isAbsolute(entryPath) && !entryPath.split('/').includes('..'),
  });
  const manifest = JSON.parse(await fs.readFile(path.join(staging, 'manifest.json'), 'utf8')) as BackupManifest;
  if (manifest.format !== 1 || !Array.isArray(manifest.files)) throw new Error('Unsupported backup format');
  for (const entry of manifest.files) {
    if (path.isAbsolute(entry.path) || entry.path.split('/').includes('..')) throw new Error(`Backup lists an unsafe path: ${entry.path}`);
    const target = path.join(staging, entry.path);
    if ((await sha256(target)) !== entry.sha256) throw new Error(`Backup file is corrupt: ${entry.path}`);
  }
  return manifest;
}

export async function verifyBackup(archive: string, paths: DataPaths): Promise<BackupManifest> {
  const staging = path.join(paths.backups, `.verify-${Date.now()}`);
  await fs.mkdir(staging, { recursive: true });
  try {
    return await extractArchive(archive, staging);
  } finally {
    await fs.rm(staging, { recursive: true, force: true });
  }
}

export async function restoreBackup(archive: string, paths: DataPaths): Promise<BackupManifest> {
  const staging = path.join(paths.backups, `.restore-${Date.now()}`);
  await fs.mkdir(staging, { recursive: true });
  try {
    const manifest = await extractArchive(archive, staging);

    const previous = path.join(paths.backups, `.previous-${Date.now()}`);
    await fs.mkdir(previous, { recursive: true });
    await moveIfPresent(paths.db, path.join(previous, 'app.db'));
    await moveIfPresent(paths.cms, path.join(previous, 'cms'));
    await moveIfPresent(paths.uploads, path.join(previous, 'uploads'));
    for (const suffix of ['-wal', '-shm']) {
      await fs.rm(`${paths.db}${suffix}`, { force: true });
    }

    try {
      await fs.copyFile(path.join(staging, 'db', 'app.db'), paths.db);
      await fs.cp(path.join(staging, 'cms'), paths.cms, { recursive: true });
      await fs.cp(path.join(staging, 'uploads'), paths.uploads, { recursive: true });
    } catch (err) {
      await moveIfPresent(path.join(previous, 'app.db'), paths.db);
      await moveIfPresent(path.join(previous, 'cms'), paths.cms);
      await moveIfPresent(path.join(previous, 'uploads'), paths.uploads);
      throw err;
    }
    await fs.rm(previous, { recursive: true, force: true });
    return manifest;
  } finally {
    await fs.rm(staging, { recursive: true, force: true });
  }
}
