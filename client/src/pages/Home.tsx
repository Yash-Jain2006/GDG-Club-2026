import { ArrowRight, Megaphone, Pin } from 'lucide-react';
import { motion } from 'motion/react';
import { lazy, Suspense, useState } from 'react';
import { Link } from 'react-router-dom';
import { EventCard } from '@/components/EventCard';
import { PlanetOrbitFallback } from '@/components/PlanetOrbitFallback';
import { SceneBoundary } from '@/components/SceneBoundary';
import { useSiteData } from '@/components/SiteData';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDate } from '@/lib/format';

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
  if (!data) return null;

  const { settings, events, planets, announcements } = data;
  const upcoming = events.filter((event) => event.phase !== 'past');
  const lineup = [...events.filter((event) => event.phase === 'past'), ...upcoming];
  const classified = upcoming.filter((event) => Object.values(event.reveal).some((shown) => !shown)).length;
  const planetOf = (id: string) => planets.find((planet) => planet.id === id);
  const fallback = <PlanetOrbitFallback planets={planets} events={events} />;
  const stats: { label: string; value: number; dot: string }[] = [
    { label: 'Planets', value: planets.length, dot: 'bg-g-blue' },
    { label: 'Upcoming', value: upcoming.length, dot: 'bg-g-green' },
    { label: 'Classified', value: classified, dot: 'bg-g-yellow' },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4">
      <section className="grid items-center gap-8 py-10 lg:grid-cols-[1.02fr_1.1fr] lg:gap-8 lg:py-16">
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
          <dl className="mt-10 grid max-w-md grid-cols-3 divide-x divide-line rounded-2xl border border-line bg-panel/75 backdrop-blur-sm">
            {stats.map(({ label, value, dot }) => (
              <div key={label} className="px-4 py-3.5 sm:px-5 sm:py-4">
                <dt className="eyebrow flex items-center gap-1.5 text-[10px]">
                  <span className={`size-1.5 rounded-full ${dot}`} aria-hidden="true" />
                  {label}
                </dt>
                <dd className="mt-1 font-display text-2xl font-bold tabular-nums sm:text-3xl">{value}</dd>
              </div>
            ))}
          </dl>
        </motion.div>

        <div
          className="relative h-[340px] sm:h-[440px] lg:mr-[max(-16rem,min(0px,calc((72rem_-_100vw)/2_-_1rem)))] lg:h-[min(640px,calc(100svh_-_8rem))]"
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
            Select an event to open it
            <span aria-hidden="true"> · </span>
            <span className="hidden [@media(hover:hover)]:inline">Hover a planet to see its name</span>
            <span className="[@media(hover:hover)]:hidden">Tap a planet to see its name</span>
          </p>
        </div>
      </section>

      {settings.showAnnouncements && announcements.length > 0 && (
        <section className="py-6" aria-labelledby="bulletin">
          <div className="mb-4 flex items-center gap-2">
            <Megaphone className="size-5 text-g-blue-dark" />
            <h2 id="bulletin" className="font-display text-2xl font-bold">
              Bulletin
            </h2>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {announcements.slice(0, 3).map((item) => (
              <article key={item.id} className="brutal-sm grid gap-2 p-5">
                <div className="flex items-center gap-2">
                  {item.pinned && (
                    <Badge variant="default">
                      <Pin className="size-3" /> Pinned
                    </Badge>
                  )}
                  <span className="eyebrow text-[10px]">{formatDate(item.publishedAt.slice(0, 10))}</span>
                </div>
                <h3 className="font-display text-lg font-bold leading-snug">{item.title}</h3>
                <p className="text-sm leading-relaxed text-muted">{item.body}</p>
                {item.link && (
                  <a className="text-sm font-semibold text-link hover:underline" href={item.link} target="_blank" rel="noreferrer">
                    {item.linkLabel || 'Open link'}
                  </a>
                )}
              </article>
            ))}
          </div>
        </section>
      )}

      <section className="py-10" aria-labelledby="incoming">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="eyebrow">Lineup</p>
            <h2 id="incoming" className="font-display text-3xl font-bold">
              Events
            </h2>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link to="/events">
              All events <ArrowRight />
            </Link>
          </Button>
        </div>
        {lineup.length === 0 ? (
          <p className="brutal-sm p-6 text-sm text-muted">Nothing is scheduled right now. Watch the bulletin for the next drop.</p>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {lineup.map((event) => (
              <EventCard key={event.id} event={event} planet={planetOf(event.planetId)} onRevealed={() => void refresh()} />
            ))}
          </div>
        )}
      </section>

      <section className="py-10" aria-labelledby="about">
        <div className="brutal grid gap-8 p-6 sm:p-10 lg:grid-cols-[1.4fr_1fr]">
          <div>
            <p className="eyebrow">About</p>
            <h2 id="about" className="mt-1 font-display text-3xl font-bold">
              {settings.tagline}
            </h2>
            <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-muted sm:text-base">{settings.about}</p>
            {settings.joinLink && (
              <Button asChild variant="outline" className="mt-6">
                <a href={settings.joinLink} target="_blank" rel="noreferrer">
                  Join the club
                </a>
              </Button>
            )}
          </div>
          <div className="grid content-start gap-4">
            <p className="eyebrow">How reveals work</p>
            <ol className="grid gap-3 text-sm leading-relaxed text-muted">
              {STEPS.map((step, index) => (
                <li key={step} className="flex gap-3">
                  <span className={`grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold ${STEP_TONES[index]}`}>{index + 1}</span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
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
        <div className="mx-auto grid max-w-4xl gap-6 sm:grid-cols-3">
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
