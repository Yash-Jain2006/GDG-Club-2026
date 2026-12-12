import { Router } from 'express';
import { lookupSchema, registrationInputSchema, tokenBodySchema, tokenSchema } from '../../shared/schemas.js';
import { AppError } from '../errors.js';
import type { Limiters } from '../middleware/rateLimit.js';
import type { Cms } from '../services/cms.js';
import { registrationGate } from '../services/events.js';
import { buildPassView } from '../services/pass.js';
import type { RegistrationService } from '../services/registration.js';

export interface RegistrationDeps {
  cms: Cms;
  registrations: RegistrationService;
  limiters: Limiters;
  ticketSecret: string;
  now?: () => number;
}

const SENT = 'If that works, an email is on its way. Open it to confirm your seat or open your pass.';
const LOOKUP_SENT = 'If there are registrations for that email, a link to each pass is on its way.';

export function createRegistrationRouter(deps: RegistrationDeps): Router {
  const router = Router();
  const clock = deps.now ?? Date.now;

  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  router.post('/', deps.limiters.register, async (req, res) => {
    const input = registrationInputSchema.parse(req.body);
    if (input.website) {
      res.status(202).json({ ok: true, message: SENT });
      return;
    }
    const event = (await deps.cms.events.read()).find((item) => item.id === input.eventId);
    if (!event || event.status !== 'published') throw new AppError(404, 'EVENT_NOT_FOUND', 'That event does not exist.');
    await deps.registrations.register(input, registrationGate(event, clock()));
    res.status(202).json({ ok: true, message: SENT });
  });

  router.post('/verify', async (req, res) => {
    const { token } = tokenBodySchema.parse(req.body ?? {});
    const result = await deps.registrations.verify(token);
    res.json(result);
  });

  router.get('/manage', async (req, res) => {
    const token = tokenSchema.parse(req.query.token);
    const view = deps.registrations.manage(token);
    res.json(await buildPassView(deps.cms, deps.registrations, deps.ticketSecret, view, clock()));
  });

  router.post('/cancel', async (req, res) => {
    const { token } = tokenBodySchema.parse(req.body ?? {});
    res.json(await deps.registrations.cancelByToken(token));
  });

  router.post('/lookup', deps.limiters.lookup, async (req, res) => {
    const { email } = lookupSchema.parse(req.body);
    await deps.registrations.lookup(email);
    res.json({ ok: true, message: LOOKUP_SENT });
  });

  return router;
}
