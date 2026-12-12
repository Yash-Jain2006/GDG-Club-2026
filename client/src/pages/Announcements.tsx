import { ExternalLink, Pin } from 'lucide-react';
import { useSiteData } from '@/components/SiteData';
import { Badge } from '@/components/ui/badge';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';

export default function Announcements() {
  const { data } = useSiteData();
  if (!data) return null;

  const items = data.announcements;
  const gridCols =
    items.length === 1 ? 'max-w-2xl grid-cols-1' : items.length === 2 ? 'md:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-3';

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <h1 className="font-display text-4xl font-bold tracking-tight">Announcements</h1>
      <p className="mt-2 max-w-2xl text-sm text-muted">Club updates, reveal notices, and event announcements.</p>

      {items.length === 0 ? (
        <p className="brutal-sm mt-8 p-6 text-sm text-muted">There is nothing to report right now.</p>
      ) : (
        <div className={cn('mt-8 grid gap-6', gridCols)}>
          {items.map((item) => (
            <article
              key={item.id}
              className="brutal-sm flex flex-col overflow-hidden transition-transform duration-200 hover:-translate-y-0.5"
            >
              <div className={`h-1 w-full ${item.pinned ? 'bg-g-blue' : 'bg-line-strong'}`} />
              <div className="flex flex-1 flex-col gap-3 p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {item.pinned ? (
                    <Badge>
                      <Pin className="size-3" /> Pinned
                    </Badge>
                  ) : (
                    <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-g-blue-dark">Announcement</span>
                  )}
                  <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">
                    {formatDate(item.publishedAt.slice(0, 10))}
                  </span>
                </div>
                <h2 className="font-display text-2xl font-bold leading-snug">{item.title}</h2>
                <p className="whitespace-pre-line text-sm leading-relaxed text-muted">{item.body}</p>
                {item.link && (
                  <a
                    className="mt-auto inline-flex items-center gap-1.5 pt-2 text-sm font-semibold text-link hover:underline"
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
      )}
    </div>
  );
}
