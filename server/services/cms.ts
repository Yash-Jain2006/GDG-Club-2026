import path from 'node:path';
import { z } from 'zod';
import {
  announcementSchema,
  eventSchema,
  galleryItemSchema,
  planetSchema,
  settingsSchema,
  teamMemberSchema,
  type Announcement,
  type EventItem,
  type GalleryItem,
  type Planet,
  type Settings,
  type TeamMember,
} from '../../shared/schemas.js';
import type { Db } from '../storage/db.js';
import { JsonStore } from '../storage/jsonStore.js';
import type { DataPaths } from '../storage/paths.js';
import { seedAnnouncements, seedEvents, seedPlanets, seedSettings, seedTeam } from './seed.js';

export class Cms {
  readonly events: JsonStore<EventItem>;
  readonly team: JsonStore<TeamMember>;
  readonly announcements: JsonStore<Announcement>;
  readonly gallery: JsonStore<GalleryItem>;
  readonly planets: JsonStore<Planet>;
  readonly settings: JsonStore<Settings>;

  constructor(
    private readonly db: Db,
    paths: DataPaths,
  ) {
    const file = (name: string) => path.join(paths.cms, `${name}.json`);
    this.events = new JsonStore(file('events'), z.array(eventSchema), seedEvents);
    this.team = new JsonStore(file('team'), z.array(teamMemberSchema), seedTeam);
    this.announcements = new JsonStore(file('announcements'), z.array(announcementSchema), seedAnnouncements);
    this.gallery = new JsonStore(file('gallery'), z.array(galleryItemSchema), () => []);
    this.planets = new JsonStore(file('planets'), z.array(planetSchema), seedPlanets);
    this.settings = new JsonStore(file('settings'), z.array(settingsSchema), seedSettings);
  }

  async bootstrap(): Promise<void> {
    await Promise.all([this.events.read(), this.team.read(), this.announcements.read(), this.gallery.read(), this.planets.read(), this.settings.read()]);
    this.syncEventLimits(await this.events.read());
  }

  syncEventLimits(events: EventItem[]): void {
    this.db.transaction((rows: EventItem[]) => {
      this.db.prepare('DELETE FROM event_limits').run();
      const insert = this.db.prepare('INSERT INTO event_limits (event_id, capacity, waitlist) VALUES (?, ?, ?)');
      for (const event of rows) {
        insert.run(event.id, event.registration.capacity, event.registration.waitlist ? 1 : 0);
      }
    })(events);
  }

  async getSettings(): Promise<Settings> {
    return (await this.settings.read())[0];
  }

  async saveSettings(settings: Settings): Promise<Settings> {
    const items = await this.settings.write(() => [settings]);
    return items[0];
  }
}

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/g, '') || 'item';
}

export function uniqueId(base: string, taken: Iterable<string>): string {
  const used = new Set(taken);
  if (!used.has(base)) return base;
  for (let suffix = 2; suffix < 1000; suffix += 1) {
    const candidate = `${base}-${suffix}`;
    if (!used.has(candidate)) return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
}
