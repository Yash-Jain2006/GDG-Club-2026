import { Router } from 'express';
import { slugParamSchema, type BootstrapData } from '../../shared/schemas.js';
import { AppError } from '../errors.js';
import type { Cms } from '../services/cms.js';
import { sortPublicEvents, toPublicEvent } from '../services/events.js';
import type { RegistrationService } from '../services/registration.js';

export interface PublicDeps {
  cms: Cms;
  registrations: RegistrationService;
  now?: () => number;
}

export function createPublicRouter(deps: PublicDeps): Router {
  const router = Router();
  const clock = deps.now ?? Date.now;

  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  const publicEvents = async () => {
    const now = clock();
    const counts = deps.registrations.eventCounts();
    const events = (await deps.cms.events.read()).filter((event) => event.status === 'published');
    return sortPublicEvents(events.map((event) => toPublicEvent(event, now, counts.get(event.id)?.confirmed ?? 0)));
  };

  const visibleTeam = async () => (await deps.cms.team.read()).filter((member) => member.visible).sort((a, b) => a.order - b.order);

  const visibleGallery = async () =>
    (await deps.cms.gallery.read())
      .filter((item) => item.visible)
      .sort((a, b) => a.order - b.order || (a.takenAt < b.takenAt ? 1 : -1));

  const visibleAnnouncements = async () => {
    const now = clock();
    return (await deps.cms.announcements.read())
      .filter((item) => item.visible && (item.expiresAt === '' || Date.parse(item.expiresAt) > now))
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || (Date.parse(b.publishedAt) || 0) - (Date.parse(a.publishedAt) || 0));
  };

  const visiblePlanets = async () => (await deps.cms.planets.read()).filter((planet) => planet.visible).sort((a, b) => a.orbit - b.orbit);

  router.get('/bootstrap', async (_req, res) => {
    const [settings, planets, events, team, gallery, announcements] = await Promise.all([
      deps.cms.getSettings(),
      visiblePlanets(),
      publicEvents(),
      visibleTeam(),
      visibleGallery(),
      visibleAnnouncements(),
    ]);
    const payload: BootstrapData = { serverTime: new Date(clock()).toISOString(), settings, planets, events, team, gallery, announcements };
    res.json(payload);
  });

  router.get('/events', async (_req, res) => {
    res.json({ events: await publicEvents() });
  });

  router.get('/events/:slug', async (req, res) => {
    const { slug } = slugParamSchema.parse(req.params);
    const event = (await publicEvents()).find((item) => item.slug === slug);
    if (!event) throw new AppError(404, 'EVENT_NOT_FOUND', 'That event does not exist.');
    res.json({ event });
  });

  router.get('/team', async (_req, res) => {
    res.json({ team: await visibleTeam() });
  });

  router.get('/gallery', async (_req, res) => {
    res.json({ gallery: await visibleGallery() });
  });

  router.get('/announcements', async (_req, res) => {
    res.json({ announcements: await visibleAnnouncements() });
  });

  router.get('/planets', async (_req, res) => {
    res.json({ planets: await visiblePlanets() });
  });

  router.get('/settings', async (_req, res) => {
    res.json({ settings: await deps.cms.getSettings() });
  });

  return router;
}
