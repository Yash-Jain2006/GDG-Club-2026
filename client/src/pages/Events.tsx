import { useState } from 'react';
import { EventCard } from '@/components/EventCard';
import { useSiteData } from '@/components/SiteData';
import { cn } from '@/lib/utils';

export default function Events() {
  const { data, refresh } = useSiteData();
  const [category, setCategory] = useState('all');
  if (!data) return null;

  const categories = [...new Set(data.events.map((event) => event.category))];
  const filtered = category === 'all' ? data.events : data.events.filter((event) => event.category === category);
  const upcoming = filtered.filter((event) => event.phase !== 'past');
  const past = filtered.filter((event) => event.phase === 'past');
  const planetOf = (id: string) => data.planets.find((planet) => planet.id === id);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <h1 className="font-display text-4xl font-bold tracking-tight">Events</h1>
      <p className="mt-2 max-w-2xl text-sm text-muted">
        Names are public. Anything marked classified is revealed by the club, either by hand or when its countdown ends.
      </p>

      {categories.length > 1 && (
        <div className="mt-6 flex flex-wrap gap-2" role="group" aria-label="Filter by category">
          {['all', ...categories].map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setCategory(value)}
              aria-pressed={category === value}
              className={cn(
                'h-9 rounded-full border px-4 text-xs font-semibold uppercase tracking-wider transition-colors',
                category === value ? 'border-transparent bg-g-blue-soft text-g-blue-dark' : 'border-line bg-panel text-muted hover:bg-panel-2 hover:text-paper',
              )}
            >
              {value}
            </button>
          ))}
        </div>
      )}

      <section className="mt-8">
        <h2 className="mb-4 font-display text-2xl font-bold">Upcoming</h2>
        {upcoming.length === 0 ? (
          <p className="brutal-sm p-6 text-sm text-muted">No upcoming events in this view.</p>
        ) : (
          <div className={cn('grid gap-6', upcoming.length === 1 ? 'max-w-xl grid-cols-1' : upcoming.length === 2 ? 'md:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-3')}>
            {upcoming.map((event) => (
              <EventCard key={event.id} event={event} planet={planetOf(event.planetId)} onRevealed={() => void refresh()} />
            ))}
          </div>
        )}
      </section>

      {past.length > 0 && (
        <section className="mt-12">
          <h2 className="mb-4 font-display text-2xl font-bold">Past</h2>
          <div className={cn('grid gap-6', past.length === 1 ? 'max-w-xl grid-cols-1' : past.length === 2 ? 'md:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-3')}>
            {past.map((event) => (
              <EventCard key={event.id} event={event} planet={planetOf(event.planetId)} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
