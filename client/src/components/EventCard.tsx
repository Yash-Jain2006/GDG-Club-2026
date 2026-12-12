import type { Planet, PublicEvent } from '@shared/schemas';
import { ArrowRight, Calendar, Clock, Lock, MapPin } from 'lucide-react';
import { motion } from 'motion/react';
import type { CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { Countdown } from '@/components/Countdown';
import { Signal } from '@/components/Signal';
import { Tilt } from '@/components/Tilt';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatDate, formatTimeRange } from '@/lib/format';

interface EventCardProps {
  event: PublicEvent;
  planet?: Planet;
  onRevealed?: () => void;
}

export function LockedRow({ label }: { label: string }) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-line px-2.5 py-2">
      <span className="eyebrow shrink-0 text-[10px]">{label}</span>
      <span className="flex min-w-0 flex-1 items-center gap-1" aria-hidden="true">
        <span className="redacted h-2 flex-1 rounded-full" />
        <span className="redacted h-2 max-w-6 flex-1 rounded-full [--delay:140ms]" />
      </span>
      <span className="flex shrink-0 items-center gap-1 text-[10px] font-semibold text-muted" title="Classified">
        <Lock className="size-3 text-g-yellow-dark" />
        <span className="hidden sm:inline">Locked</span>
      </span>
    </div>
  );
}

export function EventCard({ event, planet, onRevealed }: EventCardProps) {
  const classified = Object.values(event.reveal).some((shown) => !shown);
  const registration = event.registration;
  const banner = event.poster || (event.slug === 'llm' && event.reveal.poster ? '/events/llm-behind-the-scenes.jpg' : '');

  return (
    <motion.article
      initial={{ opacity: 0, y: 12 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-40px' }}
      transition={{ duration: 0.35, ease: [0.2, 0.8, 0.2, 1] }}
      className="tilt-stage h-full"
    >
      <Tilt className="brutal relative flex h-full flex-col overflow-hidden hover:shadow-card-hover">
        <div className="h-1 w-full" style={{ backgroundColor: planet?.color ?? '#fbbc04' }} />
        {banner && (
          <div className="h-36 w-full overflow-hidden border-b border-line bg-white">
            <img src={banner} alt={event.name} className="size-full object-contain" />
          </div>
        )}
        {classified && <span className="scan-sweep" style={{ '--sweep': planet?.color ?? '#fbbc04' } as CSSProperties} aria-hidden="true" />}
        <div className="flex flex-1 flex-col gap-4 p-5 sm:p-6">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">{event.category}</Badge>
            {event.phase === 'live' && <Badge variant="green">Live</Badge>}
            {event.phase === 'past' && <Badge variant="muted">Past</Badge>}
            {classified && (
              <Badge>
                <Lock className="size-3" /> Classified
              </Badge>
            )}
          </div>

          <div>
            <h3 className="font-display text-2xl font-bold leading-tight">{event.name}</h3>
            {event.tagline && <p className="mt-1 text-sm text-muted">{event.tagline}</p>}
          </div>

          {classified ? (
            <div className="grid gap-3">
              {event.revealAt && (
                <div className="grid gap-1.5">
                  <span className="eyebrow flex items-center gap-2">
                    <Signal /> Details drop in
                  </span>
                  <Countdown target={event.revealAt} onDone={onRevealed} />
                </div>
              )}
              <div className="grid grid-cols-2 gap-2">
                {!event.reveal.date && <LockedRow label="Date" />}
                {!event.reveal.time && <LockedRow label="Time" />}
                {!event.reveal.venue && <LockedRow label="Venue" />}
                {!event.reveal.description && <LockedRow label="Details" />}
              </div>
            </div>
          ) : (
            <dl className="decode-in grid gap-2.5 text-sm">
              <div className="flex items-center gap-2.5">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-g-blue-soft text-g-blue-dark">
                  <Calendar className="size-4" />
                </span>
                <dt className="sr-only">Date</dt>
                <dd className="font-medium">{formatDate(event.date)}</dd>
              </div>
              <div className="flex items-center gap-2.5">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-g-yellow-soft text-g-yellow-dark">
                  <Clock className="size-4" />
                </span>
                <dt className="sr-only">Time</dt>
                <dd className="font-medium">{formatTimeRange(event.startTime, event.endTime)}</dd>
              </div>
              <div className="flex items-center gap-2.5">
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-g-red-soft text-g-red-dark">
                  <MapPin className="size-4" />
                </span>
                <dt className="sr-only">Venue</dt>
                <dd className="font-medium">{event.venue}</dd>
              </div>
            </dl>
          )}

          <div className="mt-auto flex flex-wrap items-center gap-3 pt-2">
            <Button asChild size="sm">
              <Link to={`/events/${event.slug}`}>
                {registration.state === 'open' ? 'Register' : 'Open event'} <ArrowRight />
              </Link>
            </Button>
            {registration.state === 'open' && registration.spotsLeft !== null && (
              <span className="eyebrow">{registration.spotsLeft} spots left</span>
            )}
            {event.link && (
              <a className="text-sm font-semibold text-link hover:underline" href={event.link} target="_blank" rel="noreferrer">
                {event.linkLabel || 'Official page'}
              </a>
            )}
          </div>
        </div>
      </Tilt>
    </motion.article>
  );
}
