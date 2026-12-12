import { Pin } from 'lucide-react';
import { useSiteData } from '@/components/SiteData';
import { Badge } from '@/components/ui/badge';
import { formatDate } from '@/lib/format';

export default function Announcements() {
  const { data } = useSiteData();
  if (!data) return null;

  return (
    <div className="mx-auto max-w-4xl px-4 py-10">
      <p className="eyebrow">Bulletin</p>
      <h1 className="mt-1 font-display text-4xl font-bold">Announcements</h1>
      {data.announcements.length === 0 ? (
        <p className="brutal-sm mt-8 p-6 text-sm text-muted">There is nothing to report right now.</p>
      ) : (
        <div className="mt-8 grid gap-4">
          {data.announcements.map((item) => (
            <article key={item.id} className="brutal grid gap-2 p-5">
              <div className="flex flex-wrap items-center gap-2">
                {item.pinned && (
                  <Badge>
                    <Pin className="size-3" /> Pinned
                  </Badge>
                )}
                <span className="eyebrow text-[10px]">{formatDate(item.publishedAt.slice(0, 10))}</span>
              </div>
              <h2 className="font-display text-2xl font-bold leading-snug">{item.title}</h2>
              <p className="whitespace-pre-line text-sm leading-relaxed text-muted">{item.body}</p>
              {item.link && (
                <a className="text-sm font-semibold text-link hover:underline" href={item.link} target="_blank" rel="noreferrer">
                  {item.linkLabel || 'Open link'}
                </a>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
