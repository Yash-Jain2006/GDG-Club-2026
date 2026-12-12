import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { DataPaths } from '../storage/paths.js';
import { UPLOAD_KINDS } from '../storage/uploads.js';
import type { Cms } from './cms.js';

export async function pruneUploads(cms: Cms, paths: DataPaths, graceMs = 10 * 60_000): Promise<number> {
  const referenced = new Set<string>();
  const collections = await Promise.all([cms.events.read(), cms.team.read(), cms.gallery.read(), cms.planets.read(), cms.settings.read()]);
  for (const items of collections) {
    for (const item of items) {
      for (const value of Object.values(item)) {
        if (typeof value === 'string' && value.startsWith('/uploads/')) referenced.add(value);
      }
    }
  }

  let removed = 0;
  for (const kind of UPLOAD_KINDS) {
    const dir = path.join(paths.uploads, kind);
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isFile() || referenced.has(`/uploads/${kind}/${entry.name}`)) continue;
      const full = path.join(dir, entry.name);
      if (Date.now() - (await fs.stat(full)).mtimeMs < graceMs) continue;
      await fs.unlink(full);
      removed += 1;
    }
  }
  return removed;
}
