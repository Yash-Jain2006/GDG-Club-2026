import { ArrowLeft, Calendar, Clock, ExternalLink, Info, Lock, MapPin } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Countdown } from '@/components/Countdown';
import { LockedRow } from '@/components/EventCard';
import { RegistrationForm } from '@/components/RegistrationForm';
import { Signal } from '@/components/Signal';
import { useSiteData } from '@/components/SiteData';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatDate, formatDateTime, formatTimeRange } from '@/lib/format';
import { cn } from '@/lib/utils';
import NotFound from '@/pages/NotFound';

function Detail({ icon, label, tone, children }: { icon: ReactNode; label: string; tone: string; children: ReactNode }) {
  return (
    <div className="decode-in flex items-start gap-3">
      <span className={cn('mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl [&_svg]:size-4', tone)}>{icon}</span>
      <div>
        <p className="eyebrow text-[10px]">{label}</p>
        <p className="text-base font-medium leading-snug">{children}</p>
      </div>
    </div>
  );
}

export default function EventDetail() {
  const { slug = '' } = useParams();
  const { data, refresh } = useSiteData();
  if (!data) return null;

  const event = data.events.find((item) => item.slug === slug);
  if (!event) return <NotFound />;

  const planet = data.planets.find((item) => item.id === event.planetId);
  const registration = event.registration;
  const classified = Object.values(event.reveal).some((shown) => !shown);

  return (
    <div className="mx-auto max-w-5xl px-4 py-10">
      <Button asChild variant="ghost" size="sm" className="mb-4">
        <Link to="/events">
          <ArrowLeft /> All events
        </Link>
      </Button>

      <div className="brutal overflow-hidden">
        <div className="h-1.5 w-full" style={{ backgroundColor: planet?.color ?? '#fbbc04' }} />
        <div className="grid gap-6 p-6 sm:p-8">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">{event.category}</Badge>
            {planet && <Badge variant="muted">{planet.name}</Badge>}
            {event.phase === 'live' && <Badge variant="green">Live</Badge>}
            {event.phase === 'past' && <Badge variant="muted">Past</Badge>}
            {classified && (
              <Badge>
                <Lock className="size-3" /> Classified
              </Badge>
            )}
          </div>

          <div>
            <h1 className="font-display text-4xl font-bold leading-tight sm:text-5xl">{event.name}</h1>
            {event.tagline && <p className="mt-2 text-lg text-muted">{event.tagline}</p>}
          </div>

          {event.poster && <img src={event.poster} alt={`${event.name} poster`} className="max-h-[420px] w-full rounded-2xl border border-line object-cover" />}

          {classified && (
            <div className="grid gap-3 rounded-2xl border border-line bg-panel-2 p-5">
              {event.revealAt ? (
                <>
                  <p className="eyebrow flex items-center gap-2">
                    <Signal /> Details drop in
                  </p>
                  <Countdown target={event.revealAt} onDone={() => void refresh()} />
                  <p className="text-xs text-muted">Scheduled for {formatDateTime(event.revealAt)}. The page updates itself when the time comes.</p>
                </>
              ) : (
                <p className="text-sm text-muted">The club has not announced the date, time or venue yet. Check back soon.</p>
              )}
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            {event.reveal.date ? (
              <Detail icon={<Calendar />} label="Date" tone="bg-g-blue-soft text-g-blue-dark">
                {formatDate(event.date)}
              </Detail>
            ) : (
              <LockedRow label="Date" />
            )}
            {event.reveal.time ? (
              <Detail icon={<Clock />} label="Time" tone="bg-g-yellow-soft text-g-yellow-dark">
                {formatTimeRange(event.startTime, event.endTime)}
              </Detail>
            ) : (
              <LockedRow label="Time" />
            )}
            {event.reveal.venue ? (
              <Detail icon={<MapPin />} label="Venue" tone="bg-g-red-soft text-g-red-dark">
                {event.venue}
              </Detail>
            ) : (
              <LockedRow label="Venue" />
            )}
            {event.reveal.description ? (
              <Detail icon={<Info />} label="Details" tone="bg-g-green-soft text-g-green-dark">
                {event.description}
              </Detail>
            ) : (
              <LockedRow label="Details" />
            )}
          </div>

          {event.link && (
            <div>
              <Button asChild variant="outline" size="sm">
                <a href={event.link} target="_blank" rel="noreferrer">
                  {event.linkLabel || 'Official event page'} <ExternalLink />
                </a>
              </Button>
            </div>
          )}
        </div>
      </div>

      <Card className="mt-8">
        <CardHeader>
          <CardTitle>Registration</CardTitle>
        </CardHeader>
        <CardContent>
          {event.phase === 'past' && <p className="text-sm text-muted">This event has already taken place.</p>}
          {event.phase !== 'past' && registration.state === 'open' && (
            <div className="grid gap-4">
              {registration.spotsLeft !== null && (
                <p className="eyebrow">
                  {registration.spotsLeft} of the seats are still free{registration.closesAt ? ` · closes ${formatDateTime(registration.closesAt)}` : ''}
                </p>
              )}
              <RegistrationForm event={event} />
            </div>
          )}
          {event.phase !== 'past' && registration.state === 'full' &&
            (registration.waitlist ? (
              <div className="grid gap-4">
                <p className="text-sm text-muted">Every seat is taken. Join the waitlist and you will be moved up automatically if someone cancels.</p>
                <RegistrationForm event={event} />
              </div>
            ) : (
              <p className="text-sm text-muted">This event is full.</p>
            ))}
          {event.phase !== 'past' && registration.state === 'upcoming' && (
            <p className="text-sm text-muted">
              Registration opens once the club reveals the date{registration.opensAt ? ` (${formatDateTime(registration.opensAt)})` : ''}.
            </p>
          )}
          {event.phase !== 'past' && registration.state === 'closed' && <p className="text-sm text-muted">Registration is closed.</p>}
          {event.phase !== 'past' && registration.state === 'disabled' && <p className="text-sm text-muted">This event does not need registration.</p>}
        </CardContent>
      </Card>
    </div>
  );
}
