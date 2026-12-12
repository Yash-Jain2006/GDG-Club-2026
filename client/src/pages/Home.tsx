import { ArrowRight, Megaphone, Pin } from 'lucide-react';
import { motion } from 'motion/react';
import { lazy, Suspense } from 'react';
import { Link } from 'react-router-dom';
import { EventCard } from '@/components/EventCard';
import { PlanetOrbitFallback } from '@/components/PlanetOrbitFallback';
import { SceneBoundary } from '@/components/SceneBoundary';
import { useSiteData } from '@/components/SiteData';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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

export default function Home() {
  const { data, refresh } = useSiteData();
  if (!data) return null;

  const { settings, events, planets, announcements } = data;
  const upcoming = events.filter((event) => event.phase !== 'past');
  const lineup = [...events.filter((event) => event.phase === 'past'), ...upcoming];
  const classified = upcoming.filter((event) => Object.values(event.reveal).some((shown) => !shown)).length;
  const planetOf = (id: string) => planets.find((planet) => planet.id === id);
  const fallback = <PlanetOrbitFallback planets={planets} events={events} />;
  const stats: [string, number][] = [
    ['Planets', planets.length],
    ['Upcoming', upcoming.length],
    ['Classified', classified],
  ];

  return (
    <div className="mx-auto max-w-6xl px-4">
      <section className="grid items-center gap-6 py-8 lg:grid-cols-[1fr_1.12fr] lg:gap-4 lg:py-14">
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, ease: [0.2, 0.8, 0.2, 1] }}>
          <p className="eyebrow inline-flex items-center gap-2.5">
            <span className="flex gap-1" aria-hidden="true">
              <span className="size-1.5 rounded-full bg-g-blue" />
              <span className="size-1.5 rounded-full bg-g-red" />
              <span className="size-1.5 rounded-full bg-g-yellow" />
              <span className="size-1.5 rounded-full bg-g-green" />
            </span>
            {settings.clubName} · {settings.campus}
          </p>
          <h1 className="mt-5 font-display text-4xl font-medium leading-[1.06] tracking-tight sm:text-5xl lg:text-[3.5rem]">{settings.heroTitle}</h1>
          <p className="mt-5 max-w-xl text-base leading-relaxed text-muted sm:text-lg">{settings.heroSubtitle}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild size="lg">
              <Link to="/events">
                Explore events <ArrowRight />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link to="/lookup">Find my pass</Link>
            </Button>
          </div>
          <dl className="mt-10 flex flex-wrap gap-x-9 gap-y-5">
            {stats.map(([label, value]) => (
              <div key={label}>
                <dt className="eyebrow">{label}</dt>
                <dd className="mt-1 font-display text-3xl font-bold tabular-nums">{value}</dd>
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
    </div>
  );
}
