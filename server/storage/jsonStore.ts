import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import lockfile from 'proper-lockfile';
import type { z } from 'zod';

const LOCK_OPTIONS = {
  realpath: false,
  stale: 15_000,
  retries: { retries: 40, minTimeout: 20, maxTimeout: 250, factor: 1.2 },
};

/**
 * A JSON collection on disk. Writes take an inter-process lock, re-read the latest
 * content, validate it, then replace the file by rename so readers never see a partial file.
 */
export class JsonStore<T extends { id: string }> {
  private readonly file: string;
  private readonly schema: z.ZodType<T[]>;
  private readonly seed: () => T[];

  constructor(file: string, schema: z.ZodType<T[]>, seed: () => T[]) {
    this.file = file;
    this.schema = schema;
    this.seed = seed;
  }

  private async readRaw(): Promise<T[] | null> {
    let text: string;
    try {
      text = await fs.readFile(this.file, 'utf8');
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw err;
    }
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== 'object' || parsed === null || !Array.isArray((parsed as { items?: unknown }).items)) {
      throw new Error(`${this.file} must contain {"items": [...]}`);
    }
    return this.schema.parse((parsed as { items: unknown[] }).items);
  }

  async read(): Promise<T[]> {
    const items = await this.readRaw();
    if (items) return items;
    return this.write((current) => current);
  }

  async write(mutator: (items: T[]) => T[]): Promise<T[]> {
    await fs.mkdir(path.dirname(this.file), { recursive: true, mode: 0o750 });
    const release = await lockfile.lock(this.file, LOCK_OPTIONS);
    try {
      const current = (await this.readRaw()) ?? this.seed();
      const next = this.schema.parse(mutator(structuredClone(current)));
      const temp = `${this.file}.${process.pid}.${randomUUID()}.tmp`;
      const handle = await fs.open(temp, 'w', 0o640);
      try {
        await handle.writeFile(`${JSON.stringify({ items: next }, null, 2)}\n`);
        await handle.sync();
      } finally {
        await handle.close();
      }
      await fs.rename(temp, this.file);
      const dir = await fs.open(path.dirname(this.file), 'r');
      try {
        await dir.sync();
      } finally {
        await dir.close();
      }
      return next;
    } finally {
      await release();
    }
  }

  async update(id: string, updater: (item: T) => T): Promise<T | null> {
    let updated: T | null = null;
    await this.write((items) =>
      items.map((item) => {
        if (item.id !== id) return item;
        updated = updater(item);
        return updated;
      }),
    );
    return updated;
  }

  async remove(id: string): Promise<boolean> {
    let removed = false;
    await this.write((items) => {
      const next = items.filter((item) => item.id !== id);
      removed = next.length !== items.length;
      return next;
    });
    return removed;
  }
}
