import type { Announcement, EventItem, GalleryItem, Planet, Settings, TeamMember } from '../shared/schemas.js';
import { seedAnnouncements, seedEvents, seedPlanets, seedSettings, seedTeam } from '../server/services/seed.js';

export function slugify(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || 'item'
  );
}

export function uniqueId(prefix: string, label: string, existing: Set<string>): string {
  const base = slugify(label).slice(0, 40) || prefix;
  if (!existing.has(base)) return base;
  let i = 2;
  while (existing.has(`${base}-${i}`)) i++;
  return `${base}-${i}`;
}

type CmsKey = 'events' | 'team' | 'announcements' | 'gallery' | 'planets' | 'settings';

const SEEDS: Record<CmsKey, () => unknown[]> = {
  events: seedEvents,
  team: seedTeam,
  announcements: seedAnnouncements,
  gallery: () => [],
  planets: seedPlanets,
  settings: seedSettings,
};

export class D1Cms {
  constructor(private readonly db: D1Database) {}

  async read<T>(key: CmsKey): Promise<T[]> {
    const row = await this.db.prepare('SELECT value FROM cms_store WHERE key = ?').bind(key).first<{ value: string }>();
    if (row) return JSON.parse(row.value) as T[];
    const initial = SEEDS[key]() as T[];
    await this.write(key, initial);
    if (key === 'events') await this.syncEventLimits(initial as unknown as EventItem[]);
    return initial;
  }

  async write<T>(key: CmsKey, items: T[]): Promise<T[]> {
    await this.db
      .prepare('INSERT INTO cms_store (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at')
      .bind(key, JSON.stringify(items), Date.now())
      .run();
    if (key === 'events') await this.syncEventLimits(items as unknown as EventItem[]);
    return items;
  }

  async syncEventLimits(events: EventItem[]): Promise<void> {
    const stmts = [
      this.db.prepare('DELETE FROM event_limits'),
      ...events.map((event) =>
        this.db
          .prepare('INSERT INTO event_limits (event_id, capacity, waitlist) VALUES (?, ?, ?)')
          .bind(event.id, event.registration.capacity, event.registration.waitlist ? 1 : 0),
      ),
    ];
    await this.db.batch(stmts);
  }

  async getSettings(): Promise<Settings> {
    const list = await this.read<Settings>('settings');
    return list[0];
  }

  async saveSettings(settings: Settings): Promise<Settings> {
    await this.write('settings', [settings]);
    return settings;
  }

  events = {
    read: () => this.read<EventItem>('events'),
    write: (items: EventItem[]) => this.write('events', items),
  };
  team = {
    read: () => this.read<TeamMember>('team'),
    write: (items: TeamMember[]) => this.write('team', items),
  };
  announcements = {
    read: () => this.read<Announcement>('announcements'),
    write: (items: Announcement[]) => this.write('announcements', items),
  };
  gallery = {
    read: () => this.read<GalleryItem>('gallery'),
    write: (items: GalleryItem[]) => this.write('gallery', items),
  };
  planets = {
    read: () => this.read<Planet>('planets'),
    write: (items: Planet[]) => this.write('planets', items),
  };
}
