import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { slug } from '../shared/schemas.js';
import { createBackup, restoreBackup } from '../server/storage/backup.js';
import { openDatabase } from '../server/storage/db.js';
import { JsonStore } from '../server/storage/jsonStore.js';
import { ensureDataDirs, resolvePaths, type DataPaths } from '../server/storage/paths.js';
import { removeUpload, saveUpload } from '../server/storage/uploads.js';

const run = promisify(execFile);
const tsx = path.join(process.cwd(), 'node_modules', '.bin', 'tsx');
const worker = path.join(process.cwd(), 'tests', 'helpers', 'json-writer.ts');
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

let root: string;
let paths: DataPaths;

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'tv-storage-'));
  paths = resolvePaths(root);
  await ensureDataDirs(paths);
});

afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

const itemSchema = z.array(z.object({ id: slug, n: z.number() }));
type Item = z.infer<typeof itemSchema>[number];

describe('sqlite database', () => {
  it('creates the schema once and keeps data across reopen', () => {
    const db = openDatabase(paths.db);
    expect(db.pragma('user_version', { simple: true })).toBe(1);
    db.prepare('INSERT INTO admins (email, name, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)').run(
      'lead@example.edu',
      'Lead',
      'hash',
      'admin',
      Date.now(),
    );
    db.close();

    const again = openDatabase(paths.db);
    expect(again.prepare('SELECT COUNT(*) AS n FROM admins').get()).toEqual({ n: 1 });
    again.close();
  });

  it('enforces the one-active-registration rule per event and email', () => {
    const db = openDatabase(paths.db);
    const insert = db.prepare(
      `INSERT INTO registrations (public_id, event_id, full_name, email, status, created_at, updated_at)
       VALUES (?, 'ev', 'A', 'a@example.edu', ?, 1, 1)`,
    );
    insert.run('TV-1', 'confirmed');
    expect(() => insert.run('TV-2', 'waitlisted')).toThrow(/UNIQUE/);
    insert.run('TV-3', 'cancelled');
    expect(db.prepare('SELECT COUNT(*) AS n FROM registrations').get()).toEqual({ n: 2 });
    db.close();
  });
});

describe('json store', () => {
  const makeStore = (name = 'items.json') =>
    new JsonStore<Item>(path.join(paths.cms, name), itemSchema, () => [{ id: 'seed', n: 0 }]);

  it('seeds a missing file and persists writes', async () => {
    const store = makeStore();
    expect(await store.read()).toEqual([{ id: 'seed', n: 0 }]);
    await store.write((items) => [...items, { id: 'second', n: 1 }]);
    expect(await store.read()).toEqual([
      { id: 'seed', n: 0 },
      { id: 'second', n: 1 },
    ]);
    expect(await store.update('second', (item) => ({ ...item, n: 9 }))).toEqual({ id: 'second', n: 9 });
    expect(await store.remove('seed')).toBe(true);
    expect(await store.remove('seed')).toBe(false);
    expect(await store.read()).toEqual([{ id: 'second', n: 9 }]);
  });

  it('refuses invalid data and leaves the file untouched', async () => {
    const store = makeStore();
    await store.read();
    const before = await fs.readFile(path.join(paths.cms, 'items.json'), 'utf8');
    await expect(store.write(() => [{ id: 'Not A Slug', n: 1 }])).rejects.toThrow();
    expect(await fs.readFile(path.join(paths.cms, 'items.json'), 'utf8')).toBe(before);
  });

  it('serialises writes from several processes without losing any', async () => {
    const file = path.join(paths.cms, 'concurrent.json');
    const store = new JsonStore<Item>(file, itemSchema, () => []);
    await store.write(() => []);
    const writers = ['alpha', 'bravo', 'charlie', 'delta'].map((prefix) => run(tsx, [worker, file, prefix, '12']));
    await Promise.all(writers);
    const items = await store.read();
    expect(items).toHaveLength(48);
    expect(new Set(items.map((item) => item.id)).size).toBe(48);
  });
});

describe('uploads', () => {
  it('accepts a real PNG and rejects anything that is not an allowed image', async () => {
    const saved = await saveUpload(paths, 'poster', PNG);
    expect(saved.path).toMatch(/^\/uploads\/poster\/[0-9a-f-]+\.png$/);
    expect(saved.mime).toBe('image/png');

    await expect(saveUpload(paths, 'poster', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).rejects.toMatchObject({
      code: 'UNSUPPORTED_FILE',
    });
    await expect(saveUpload(paths, 'poster', Buffer.from('MZ fake executable'))).rejects.toMatchObject({ code: 'UNSUPPORTED_FILE' });
    await expect(saveUpload(paths, 'poster', Buffer.alloc(0))).rejects.toMatchObject({ code: 'EMPTY_FILE' });
  });

  it('only deletes files that live inside the uploads folder', async () => {
    const saved = await saveUpload(paths, 'gallery', PNG);
    const secret = path.join(paths.root, 'secret.txt');
    await fs.writeFile(secret, 'private');

    expect(await removeUpload(paths, '/uploads/gallery/../../secret.txt')).toBe(false);
    expect(await removeUpload(paths, '../../etc/passwd')).toBe(false);
    expect(await fs.readFile(secret, 'utf8')).toBe('private');
    expect(await removeUpload(paths, saved.path)).toBe(true);
    expect(await removeUpload(paths, saved.path)).toBe(false);
  });
});

describe('backup and restore', () => {
  it('restores the database, cms files and uploads to the backup point', async () => {
    const db = openDatabase(paths.db);
    db.prepare('INSERT INTO admins (email, name, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)').run(
      'lead@example.edu',
      'Lead',
      'hash',
      'admin',
      1,
    );
    const store = new JsonStore<Item>(path.join(paths.cms, 'items.json'), itemSchema, () => [{ id: 'original', n: 1 }]);
    await store.read();
    const image = await saveUpload(paths, 'team', PNG);

    const { archive, manifest } = await createBackup(db, paths);
    expect(manifest.files.map((file) => file.path)).toEqual(
      expect.arrayContaining(['cms/items.json', 'db/app.db', `uploads/team/${path.basename(image.path)}`]),
    );

    db.prepare('DELETE FROM admins').run();
    db.close();
    await store.write(() => [{ id: 'changed', n: 2 }]);
    await fs.rm(path.join(paths.uploads, 'team'), { recursive: true, force: true });

    await restoreBackup(archive, paths);

    const restored = openDatabase(paths.db);
    expect(restored.prepare('SELECT email FROM admins').all()).toEqual([{ email: 'lead@example.edu' }]);
    restored.close();
    expect(await store.read()).toEqual([{ id: 'original', n: 1 }]);
    expect(await fs.readFile(path.join(paths.uploads, 'team', path.basename(image.path)))).toEqual(PNG);
  });

  it('refuses a tampered archive and keeps the current data', async () => {
    const db = openDatabase(paths.db);
    db.prepare('INSERT INTO admins (email, name, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)').run(
      'lead@example.edu',
      'Lead',
      'hash',
      'admin',
      1,
    );
    const { archive } = await createBackup(db, paths);
    db.close();

    const tampered = path.join(paths.backups, 'tampered.tar.gz');
    const bytes = await fs.readFile(archive);
    bytes[bytes.length - 20] ^= 0xff;
    await fs.writeFile(tampered, bytes);

    await expect(restoreBackup(tampered, paths)).rejects.toThrow();
    const after = openDatabase(paths.db);
    expect(after.prepare('SELECT COUNT(*) AS n FROM admins').get()).toEqual({ n: 1 });
    after.close();
  });
});
