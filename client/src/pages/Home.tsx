import type { PublicEvent } from '@shared/schemas';
import { ArrowRight, Calendar, ChevronLeft, ChevronRight, Clock, ExternalLink, Lock, MapPin, Megaphone, Pin } from 'lucide-react';
import { motion } from 'motion/react';
import { Fragment, lazy, Suspense, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Countdown } from '@/components/Countdown';
import { LockedRow } from '@/components/EventCard';
import { PlanetOrbitFallback } from '@/components/PlanetOrbitFallback';
import { SceneBoundary } from '@/components/SceneBoundary';
import { Signal } from '@/components/Signal';
import { useSiteData } from '@/components/SiteData';
import { Tilt } from '@/components/Tilt';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDate, formatTimeRange } from '@/lib/format';

const PlanetScene = lazy(() => import('@/components/PlanetScene'));

const STEPS = [
  'Every event is a planet. The name is always public.',
  'Date, time, venue and details stay classified until the club unlocks them.',
  'Registration opens once the date is revealed. Passes arrive by email.',
  'Show the QR pass at the door for check-in.',
];

const STEP_TONES = ['bg-g-blue-soft text-g-blue-dark', 'bg-g-red-soft text-g-red-dark', 'bg-g-yellow-soft text-g-yellow-dark', 'bg-g-green-soft text-g-green-dark'];

interface OrganizerProfile {
  name: string;
  role: string;
  photo: string;
  bio: string;
}

const ORGANIZERS: OrganizerProfile[] = [
  {
    name: 'Devanshu Pal',
    role: 'GDGoC Organizer',
    photo: '/organizers/devanshu-pal.jpg',
    bio: 'Leading Google Developer Groups on Campus at Medicaps University — coordinating developer events, workshops, and community initiatives.',
  },
  {
    name: 'Anoop Verma',
    role: 'GDGoC Organizer',
    photo: '/organizers/anoop-verma.jpg',
    bio: 'Organizing technical sessions, hands-on study jams, and campus developer programs with Google Developer Groups on Campus at Medicaps University.',
  },
  {
    name: 'Angel Neema',
    role: 'GDGoC Organizer',
    photo: '/organizers/angel-neema.jpg',
    bio: 'Driving community engagement, speaker sessions, and student developer outreach for Google Developer Groups on Campus at Medicaps University.',
  },
];

export default function Home() {
  const { data, refresh } = useSiteData();
  const [selectedOrganizer, setSelectedOrganizer] = useState<OrganizerProfile | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<PublicEvent | null>(null);
  const lineupRef = useRef<HTMLDivElement | null>(null);
  if (!data) return null;

  const scrollLineup = (direction: -1 | 1) => {
    lineupRef.current?.scrollBy({ left: direction * 320, behavior: 'smooth' });
  };

  const { settings, events, planets, announcements } = data;
  const upcoming = events.filter((event) => event.phase !== 'past');
  const lineup = [...events.filter((event) => event.phase === 'past'), ...upcoming];
  const classified = upcoming.filter((event) => Object.values(event.reveal).some((shown) => !shown)).length;
  const planetOf = (id: string) => planets.find((planet) => planet.id === id);
  const posterOf = (event: PublicEvent) =>
    event.poster || (event.slug === 'llm' && event.reveal.poster ? '/events/llm-behind-the-scenes.jpg' : '');
  const fallback = <PlanetOrbitFallback planets={planets} events={events} />;
  const stats: { label: string; value: number; dot: string }[] = [
    { label: 'Planets', value: planets.length, dot: 'bg-g-blue' },
    { label: 'Upcoming', value: upcoming.length, dot: 'bg-g-green' },
    { label: 'Classified', value: classified, dot: 'bg-g-yellow' },
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
      <section className="grid items-center gap-6 pt-4 pb-8 lg:grid-cols-[1.02fr_1.1fr] lg:gap-8 lg:pt-6 lg:pb-12">
        <motion.div
          className="relative"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.2, 0.8, 0.2, 1] }}
        >
          <div className="inline-flex items-center gap-2.5 rounded-full border border-line bg-panel/80 px-3.5 py-1.5 backdrop-blur-sm">
            <span className="flex gap-1.5" aria-hidden="true">
              <span className="size-2 rounded-full bg-g-blue" />
              <span className="size-2 rounded-full bg-g-red" />
              <span className="size-2 rounded-full bg-g-yellow" />
              <span className="size-2 rounded-full bg-g-green" />
            </span>
            <span className="eyebrow text-[11px] tracking-[0.14em] text-paper/90">
              {settings.clubName} · {settings.campus}
            </span>
          </div>
          <h1 className="mt-6 font-display text-4xl font-bold leading-[1.08] tracking-tight sm:text-5xl lg:text-[3.35rem]">
            {settings.heroTitle}
          </h1>
          <p className="mt-5 max-w-lg text-base leading-relaxed text-muted sm:text-[17px]">{settings.heroSubtitle}</p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Button asChild size="lg">
              <Link to="/events">
                Explore events <ArrowRight />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link to="/lookup">Find my pass</Link>
            </Button>
          </div>
          <div className="tilt-stage mt-10 max-w-md">
            <Tilt
              max={7}
              className="relative overflow-hidden rounded-2xl border border-g-blue/30 bg-gradient-to-br from-panel/90 via-panel/80 to-g-blue/10 shadow-[0_18px_42px_-16px_rgba(66,133,244,0.38)] backdrop-blur-md"
            >
              <div
                className="pointer-events-none absolute -right-10 -top-12 size-36 rounded-full bg-g-blue/15 blur-2xl"
                aria-hidden="true"
              />
              <div
                className="pointer-events-none absolute -bottom-10 left-6 size-28 rounded-full bg-g-yellow/10 blur-2xl"
                aria-hidden="true"
              />
              <dl className="relative grid grid-cols-3 divide-x divide-line/80">
                {stats.map(({ label, value, dot }) => (
                  <div key={label} className="px-4 py-3.5 sm:px-5 sm:py-4">
                    <dt className="eyebrow flex items-center gap-1.5 text-[10px]">
                      <span className={`size-1.5 rounded-full shadow-[0_0_8px_currentColor] ${dot}`} aria-hidden="true" />
                      {label}
                    </dt>
                    <dd className="mt-1 font-display text-2xl font-bold tabular-nums drop-shadow-[0_2px_10px_rgba(66,133,244,0.28)] sm:text-3xl">
                      {value}
                    </dd>
                  </div>
                ))}
              </dl>
            </Tilt>
          </div>
        </motion.div>

        <div
          className="relative h-[340px] sm:h-[420px] lg:mr-[max(-16rem,min(0px,calc((72rem_-_100vw)/2_-_1rem)))] lg:h-[min(560px,calc(100svh_-_9rem))]"
          aria-label="Interactive solar system. The planets with events carry a tag."
        >
          <div className="pointer-events-none absolute inset-8 rounded-full bg-g-blue/10 opacity-0 blur-3xl dark:opacity-100" aria-hidden="true" />
          <div className="pointer-events-none absolute inset-x-12 bottom-8 h-10 rounded-full bg-black/[0.06] blur-2xl dark:opacity-0" aria-hidden="true" />
          <Suspense
            fallback={
              <div className="grid h-full place-items-center">
                <Skeleton className="size-40 rounded-full" />
              </div>
            }
          >
            <SceneBoundary fallback={fallback}>
              <PlanetScene planets={planets} events={events} />
            </SceneBoundary>
          </Suspense>
          <p className="pointer-events-none absolute bottom-0 left-1/2 -translate-x-1/2 whitespace-nowrap text-[11px] font-medium text-muted">
            Drag to orbit
            <span aria-hidden="true"> · </span>
            Select an event to open it
            <span aria-hidden="true"> · </span>
            <span className="hidden [@media(hover:hover)]:inline">Hover a planet to see its name</span>
            <span className="[@media(hover:hover)]:hidden">Tap a planet to see its name</span>
          </p>
        </div>
      </section>

      {settings.showAnnouncements && announcements.length > 0 && (() => {
        const visibleAnnouncements = announcements.slice(0, 3);
        const gridCols =
          visibleAnnouncements.length === 1
            ? 'grid-cols-1'
            : visibleAnnouncements.length === 2
              ? 'md:grid-cols-2'
              : 'md:grid-cols-3';

        return (
          <section className="py-8" aria-labelledby="bulletin">
            <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="eyebrow">Updates</p>
                <h2 id="bulletin" className="mt-0.5 flex items-center gap-2 font-display text-2xl font-bold sm:text-3xl">
                  <Megaphone className="size-5 text-g-blue-dark" />
                  Bulletin
                </h2>
              </div>
              <Button asChild variant="outline" size="sm">
                <Link to="/announcements">
                  All updates <ArrowRight />
                </Link>
              </Button>
            </div>
            <div className={`grid gap-4 ${gridCols}`}>
              {visibleAnnouncements.map((item) => (
                <article
                  key={item.id}
                  className="brutal-sm flex flex-col overflow-hidden transition-transform duration-200 hover:-translate-y-0.5"
                >
                  <div className={`h-1 w-full ${item.pinned ? 'bg-g-blue' : 'bg-line-strong'}`} />
                  <div className="flex flex-1 flex-col gap-2.5 p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {item.pinned ? (
                        <Badge variant="default">
                          <Pin className="size-3" /> Pinned
                        </Badge>
                      ) : (
                        <span className="eyebrow text-[10px] text-g-blue-dark">Announcement</span>
                      )}
                      <span className="eyebrow text-[10px]">{formatDate(item.publishedAt.slice(0, 10))}</span>
                    </div>
                    <h3 className="font-display text-lg font-bold leading-snug">{item.title}</h3>
                    <p className="text-sm leading-relaxed text-muted">{item.body}</p>
                    {item.link && (
                      <a
                        className="mt-auto inline-flex items-center gap-1 pt-1 text-sm font-semibold text-link hover:underline"
                        href={item.link}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {item.linkLabel || 'Open link'} <ExternalLink className="size-3.5" />
                      </a>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </section>
        );
      })()}

      <section className="py-10" aria-labelledby="incoming">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="eyebrow">Lineup</p>
            <h2 id="incoming" className="font-display text-3xl font-bold">
              Events
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {lineup.length > 0 && (
              <div className="hidden items-center gap-1 sm:flex">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="size-8 rounded-full"
                  aria-label="Scroll events left"
                  onClick={() => scrollLineup(-1)}
                >
                  <ChevronLeft className="size-4" />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="size-8 rounded-full"
                  aria-label="Scroll events right"
                  onClick={() => scrollLineup(1)}
                >
                  <ChevronRight className="size-4" />
                </Button>
              </div>
            )}
            <Button asChild variant="outline" size="sm">
              <Link to="/events">
                All events <ArrowRight />
              </Link>
            </Button>
          </div>
        </div>
        {lineup.length === 0 ? (
          <p className="brutal-sm p-6 text-sm text-muted">Nothing is scheduled right now. Watch the bulletin for the next drop.</p>
        ) : (
          <>
            <div
              ref={lineupRef}
              className="no-scrollbar flex items-stretch gap-2.5 overflow-x-auto pb-2 snap-x snap-mandatory"
              role="list"
              aria-label="Events lineup"
            >
              {lineup.map((event, index) => {
                const planet = planetOf(event.planetId);
                const isClassified = Object.values(event.reveal).some((shown) => !shown);
                const banner = posterOf(event);

                return (
                  <Fragment key={event.id}>
                    <button
                      type="button"
                      role="listitem"
                      onClick={() => setSelectedEvent(event)}
                      className="brutal group flex w-[295px] shrink-0 snap-start flex-col overflow-hidden text-left transition-all duration-200 hover:-translate-y-0.5 hover:shadow-card-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-g-blue sm:w-[325px]"
                    >
                      <div className={`relative h-32 w-full overflow-hidden border-b border-line ${banner ? 'bg-white' : 'bg-panel-2'}`}>
                        {banner ? (
                          <img
                            src={banner}
                            alt={event.name}
                            className="size-full object-contain transition-transform duration-300 group-hover:scale-[1.02]"
                          />
                        ) : (
                          <div className="relative flex size-full flex-col justify-between p-3.5">
                            <div
                              className="pointer-events-none absolute -right-8 -top-8 size-32 rounded-full opacity-25 blur-2xl"
                              style={{ backgroundColor: planet?.color ?? '#4285f4' }}
                              aria-hidden="true"
                            />
                            <div className="flex items-center justify-between">
                              <span
                                className="inline-block size-2.5 rounded-full ring-4 ring-white/5"
                                style={{ backgroundColor: planet?.color ?? '#fbbc04' }}
                                aria-hidden="true"
                              />
                              {isClassified && (
                                <Badge>
                                  <Lock className="size-3" /> Classified
                                </Badge>
                              )}
                            </div>
                            <p className="eyebrow text-[10px] text-muted">{planet?.name ?? 'Event'} Orbit</p>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-1 flex-col gap-3 p-4 sm:p-5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="outline">{event.category}</Badge>
                          {event.phase === 'live' && <Badge variant="green">Live</Badge>}
                          {event.phase === 'past' && <Badge variant="muted">Past</Badge>}
                        </div>

                        <div>
                          <h3 className="font-display text-lg font-bold leading-snug group-hover:text-g-blue">{event.name}</h3>
                          {event.tagline && <p className="mt-0.5 line-clamp-1 text-xs text-muted">{event.tagline}</p>}
                        </div>

                        {isClassified && event.revealAt ? (
                          <div className="mt-auto grid gap-1 pt-1">
                            <span className="eyebrow flex items-center gap-2 text-[10px]">
                              <Signal /> Details drop in
                            </span>
                            <Countdown target={event.revealAt} onDone={() => void refresh()} />
                          </div>
                        ) : (
                          <div className="mt-auto grid gap-1 pt-1 text-xs text-muted">
                            {event.date && (
                              <span className="flex items-center gap-2">
                                <Calendar className="size-3.5 text-g-blue-dark" />
                                {formatDate(event.date)}
                              </span>
                            )}
                            {event.venue && (
                              <span className="flex items-center gap-2">
                                <MapPin className="size-3.5 text-g-red-dark" />
                                <span className="truncate">{event.venue}</span>
                              </span>
                            )}
                          </div>
                        )}

                        <span className="mt-1 inline-flex items-center gap-1.5 text-xs font-semibold text-link">
                          View details <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
                        </span>
                      </div>
                    </button>

                    {index < lineup.length - 1 && (
                      <div className="flex shrink-0 items-center justify-center px-0.5" aria-hidden="true">
                        <div className="flex items-center">
                          <span className="h-[2px] w-4 rounded-full bg-paper/35 sm:w-6" />
                          <ArrowRight className="-ml-1.5 size-5 stroke-[2.25] text-paper/75" />
                        </div>
                      </div>
                    )}
                  </Fragment>
                );
              })}
            </div>

            <Dialog open={selectedEvent !== null} onOpenChange={(open) => !open && setSelectedEvent(null)}>
              <DialogContent className="max-w-xl p-0 overflow-hidden">
                {selectedEvent && (() => {
                  const isClassified = Object.values(selectedEvent.reveal).some((shown) => !shown);
                  const banner = posterOf(selectedEvent);

                  return (
                    <>
                      {banner && (
                        <div className="w-full overflow-hidden border-b border-line bg-white">
                          <img src={banner} alt={selectedEvent.name} className="max-h-56 w-full object-contain" />
                        </div>
                      )}
                      <div className="grid gap-4 p-6">
                        <DialogHeader>
                          <div className="mb-1 flex flex-wrap items-center gap-2">
                            <Badge variant="outline">{selectedEvent.category}</Badge>
                            {selectedEvent.phase === 'live' && <Badge variant="green">Live</Badge>}
                            {selectedEvent.phase === 'past' && <Badge variant="muted">Past</Badge>}
                            {isClassified && (
                              <Badge>
                                <Lock className="size-3" /> Classified
                              </Badge>
                            )}
                          </div>
                          <DialogTitle className="text-2xl">{selectedEvent.name}</DialogTitle>
                          {selectedEvent.tagline && <DialogDescription>{selectedEvent.tagline}</DialogDescription>}
                        </DialogHeader>

                        {selectedEvent.reveal.description && selectedEvent.description && (
                          <p className="text-sm leading-relaxed text-muted">{selectedEvent.description}</p>
                        )}

                        {isClassified ? (
                          <div className="grid gap-3">
                            {selectedEvent.revealAt && (
                              <div className="grid gap-1.5">
                                <span className="eyebrow flex items-center gap-2">
                                  <Signal /> Details drop in
                                </span>
                                <Countdown target={selectedEvent.revealAt} onDone={() => void refresh()} />
                              </div>
                            )}
                            <div className="grid grid-cols-2 gap-2">
                              {!selectedEvent.reveal.date && <LockedRow label="Date" />}
                              {!selectedEvent.reveal.time && <LockedRow label="Time" />}
                              {!selectedEvent.reveal.venue && <LockedRow label="Venue" />}
                              {!selectedEvent.reveal.description && <LockedRow label="Details" />}
                            </div>
                          </div>
                        ) : (
                          <dl className="grid gap-2.5 text-sm">
                            {selectedEvent.date && (
                              <div className="flex items-center gap-2.5">
                                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-g-blue-soft text-g-blue-dark">
                                  <Calendar className="size-4" />
                                </span>
                                <dt className="sr-only">Date</dt>
                                <dd className="font-medium">{formatDate(selectedEvent.date)}</dd>
                              </div>
                            )}
                            {selectedEvent.startTime && (
                              <div className="flex items-center gap-2.5">
                                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-g-yellow-soft text-g-yellow-dark">
                                  <Clock className="size-4" />
                                </span>
                                <dt className="sr-only">Time</dt>
                                <dd className="font-medium">{formatTimeRange(selectedEvent.startTime, selectedEvent.endTime)}</dd>
                              </div>
                            )}
                            {selectedEvent.venue && (
                              <div className="flex items-center gap-2.5">
                                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-g-red-soft text-g-red-dark">
                                  <MapPin className="size-4" />
                                </span>
                                <dt className="sr-only">Venue</dt>
                                <dd className="font-medium">{selectedEvent.venue}</dd>
                              </div>
                            )}
                          </dl>
                        )}

                        <div className="flex flex-wrap items-center gap-3 pt-2">
                          <Button asChild size="sm">
                            <Link to={`/events/${selectedEvent.slug}`} onClick={() => setSelectedEvent(null)}>
                              {selectedEvent.registration.state === 'open' ? 'Register' : 'Open event page'} <ArrowRight />
                            </Link>
                          </Button>
                          {selectedEvent.link && (
                            <Button asChild variant="outline" size="sm">
                              <a href={selectedEvent.link} target="_blank" rel="noreferrer">
                                {selectedEvent.linkLabel || 'External link'} <ExternalLink />
                              </a>
                            </Button>
                          )}
                        </div>
                      </div>
                    </>
                  );
                })()}
              </DialogContent>
            </Dialog>
          </>
        )}
      </section>

      <section className="py-10" aria-labelledby="about">
        <div className="brutal relative overflow-hidden">
          <div className="gdg-bar h-1 w-full" />
          <div
            className="pointer-events-none absolute -left-16 -top-16 size-56 rounded-full bg-g-blue/10 blur-3xl"
            aria-hidden="true"
          />
          <div className="relative grid gap-8 p-6 sm:p-10 lg:grid-cols-[1.25fr_1fr] lg:items-center">
            <div className="flex flex-col items-start">
              <p className="eyebrow">About the chapter</p>
              <h2 id="about" className="mt-1.5 font-display text-3xl font-bold tracking-tight">
                {settings.tagline}
              </h2>
              <p className="mt-3 max-w-xl whitespace-pre-line text-sm leading-relaxed text-muted sm:text-base">
                Google Developer Groups on Campus Medicaps University is a thriving community of tech enthusiasts, driven by a shared passion for technology and innovation. We organize hackathons, collaborative projects, and expert-led technical sessions that bridge the gap between theory and practical application. We provide valuable resources, mentorship, and a collaborative platform for growth.
              </p>
              <p className="mt-3 max-w-xl text-sm leading-relaxed text-muted sm:text-base">
                Join us to enhance your skills, learn from industry leaders, and contribute to shaping the future of technology.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Button asChild size="sm">
                  <Link to="/events">
                    Explore events <ArrowRight />
                  </Link>
                </Button>
                <Button asChild variant="outline" size="sm">
                  <Link to="/team">Meet the team</Link>
                </Button>
                {settings.joinLink && (
                  <Button asChild variant="outline" size="sm">
                    <a href={settings.joinLink} target="_blank" rel="noreferrer">
                      Join the club <ExternalLink />
                    </a>
                  </Button>
                )}
              </div>
            </div>
            <div className="grid content-start gap-3">
              <p className="eyebrow">How reveals work</p>
              <ol className="grid gap-2.5 text-sm leading-relaxed text-muted">
                {STEPS.map((step, index) => (
                  <li
                    key={step}
                    className="flex items-start gap-3 rounded-xl border border-line/70 bg-panel-2/70 px-3.5 py-2.5"
                  >
                    <span className={`mt-0.5 grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold ${STEP_TONES[index]}`}>
                      {index + 1}
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      </section>

      <section className="py-12" aria-labelledby="organizers">
        <div className="mb-8 text-center">
          <p className="eyebrow">People</p>
          <h2 id="organizers" className="mt-1 font-display text-3xl font-bold tracking-tight">
            Organizers
          </h2>
        </div>
        <div className="mx-auto grid max-w-5xl gap-6 sm:grid-cols-3">
          {ORGANIZERS.map((organizer) => (
            <article
              key={organizer.name}
              className="brutal-sm flex flex-col items-center p-6 text-center transition-transform duration-200 hover:-translate-y-0.5"
            >
              <div className="size-28 overflow-hidden rounded-full border-2 border-line bg-panel-2 shadow-sm">
                <img src={organizer.photo} alt={organizer.name} className="size-full scale-[1.04] object-cover" />
              </div>
              <h3 className="mt-4 font-display text-lg font-bold tracking-tight">{organizer.name}</h3>
              <p className="mt-1 text-sm text-muted">{organizer.role}</p>
              <Button type="button" variant="outline" size="sm" className="mt-4" onClick={() => setSelectedOrganizer(organizer)}>
                See bio
              </Button>
            </article>
          ))}
        </div>

        <Dialog open={selectedOrganizer !== null} onOpenChange={(open) => !open && setSelectedOrganizer(null)}>
          <DialogContent>
            {selectedOrganizer && (
              <>
                <DialogHeader>
                  <div className="flex items-center gap-4">
                    <div className="size-16 shrink-0 overflow-hidden rounded-full border border-line bg-panel-2">
                      <img src={selectedOrganizer.photo} alt={selectedOrganizer.name} className="size-full scale-[1.04] object-cover" />
                    </div>
                    <div>
                      <DialogTitle>{selectedOrganizer.name}</DialogTitle>
                      <DialogDescription className="mt-0.5">
                        {selectedOrganizer.role} · Google Developer Groups on Campus, {settings.campus}
                      </DialogDescription>
                    </div>
                  </div>
                </DialogHeader>
                <p className="text-sm leading-relaxed text-muted">{selectedOrganizer.bio}</p>
              </>
            )}
          </DialogContent>
        </Dialog>
      </section>
    </div>
  );
}
