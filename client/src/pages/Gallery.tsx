import { ArrowRight } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useSiteData } from '@/components/SiteData';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';

export default function Gallery() {
  const { data } = useSiteData();
  const [active, setActive] = useState<string | null>(null);
  if (!data) return null;

  const items = data.gallery;
  const current = items.find((item) => item.id === active) ?? null;
  const eventName = (id: string) => data.events.find((event) => event.id === id)?.name;
  const gridCols =
    items.length === 1 ? 'max-w-xl grid-cols-1' : items.length === 2 ? 'md:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-3';

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <h1 className="font-display text-4xl font-bold tracking-tight">Gallery</h1>
      <p className="mt-2 max-w-2xl text-sm text-muted">Highlights and snapshots from past sessions and campus builds.</p>

      {items.length === 0 ? (
        <div className="brutal-sm mt-8 flex flex-wrap items-center justify-between gap-4 p-6">
          <p className="text-sm text-muted">Photos from past events will show up here.</p>
          <Button asChild variant="outline" size="sm">
            <Link to="/events">
              Explore events <ArrowRight />
            </Link>
          </Button>
        </div>
      ) : (
        <div className={cn('mt-8 grid gap-6', gridCols)}>
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActive(item.id)}
              className="brutal group overflow-hidden text-left transition-[transform,box-shadow] hover:-translate-y-1 hover:shadow-[0_10px_30px_rgba(60,64,67,0.16)]"
            >
              <img src={item.image} alt={item.title} loading="lazy" className="h-60 w-full object-cover transition-transform group-hover:scale-105" />
              <div className="p-4">
                <h2 className="font-display text-lg font-bold leading-snug">{item.title}</h2>
                <p className="mt-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">
                  {[eventName(item.eventId), item.takenAt ? formatDate(item.takenAt) : ''].filter(Boolean).join(' · ')}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}

      <Dialog open={current !== null} onOpenChange={(open) => !open && setActive(null)}>
        <DialogContent className="max-w-3xl">
          {current && (
            <>
              <DialogHeader>
                <DialogTitle>{current.title}</DialogTitle>
                <DialogDescription>
                  {current.caption || [eventName(current.eventId), current.takenAt ? formatDate(current.takenAt) : ''].filter(Boolean).join(' · ')}
                </DialogDescription>
              </DialogHeader>
              <img src={current.image} alt={current.title} className="max-h-[70vh] w-full rounded-xl border border-line object-contain" />
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
