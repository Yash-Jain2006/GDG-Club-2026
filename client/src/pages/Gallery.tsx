import { useState } from 'react';
import { useSiteData } from '@/components/SiteData';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { formatDate } from '@/lib/format';

export default function Gallery() {
  const { data } = useSiteData();
  const [active, setActive] = useState<string | null>(null);
  if (!data) return null;

  const current = data.gallery.find((item) => item.id === active) ?? null;
  const eventName = (id: string) => data.events.find((event) => event.id === id)?.name;

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <p className="eyebrow">Moments</p>
      <h1 className="mt-1 font-display text-4xl font-bold">Gallery</h1>
      {data.gallery.length === 0 ? (
        <p className="brutal-sm mt-8 p-6 text-sm text-muted">Photos from past events will show up here.</p>
      ) : (
        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {data.gallery.map((item) => (
            <button key={item.id} type="button" onClick={() => setActive(item.id)} className="brutal group overflow-hidden text-left transition-[transform,box-shadow] hover:-translate-y-1 hover:shadow-[0_10px_30px_rgba(60,64,67,0.16)]">
              <img src={item.image} alt={item.title} loading="lazy" className="h-56 w-full object-cover transition-transform group-hover:scale-105" />
              <div className="p-4">
                <h2 className="font-display text-lg font-bold leading-snug">{item.title}</h2>
                <p className="eyebrow mt-1 text-[10px]">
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
                <DialogDescription>{current.caption || [eventName(current.eventId), current.takenAt ? formatDate(current.takenAt) : ''].filter(Boolean).join(' · ')}</DialogDescription>
              </DialogHeader>
              <img src={current.image} alt={current.title} className="max-h-[70vh] w-full rounded-xl border border-line object-contain" />
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
