import type { OverviewData } from '@shared/schemas';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDateTime } from '@/lib/format';
import { useApi } from '@/lib/useApi';

export default function AdminOverview() {
  const { data, error, loading } = useApi<OverviewData>('/api/admin/overview');

  if (loading) return <Skeleton className="h-96 w-full" />;
  if (error || !data) return <p className="text-sm text-g-red-dark">{error}</p>;

  const stats: [string, number, string, string][] = [
    ['Events', data.counts.events, `${data.counts.published} published`, 'bg-g-blue'],
    ['Classified', data.counts.classified, 'still hiding details', 'bg-g-yellow'],
    ['Confirmed', data.counts.confirmed, 'seats taken', 'bg-g-green'],
    ['Waitlisted', data.counts.waitlisted, 'waiting for a seat', 'bg-g-red'],
    ['Checked in', data.counts.checkedIn, 'at the door', 'bg-g-blue'],
  ];

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-display text-3xl font-bold tracking-tight">Overview</h1>
        <Button asChild size="sm">
          <Link to="/admin/events/new">New event</Link>
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {stats.map(([label, value, hint, dot]) => (
          <Card key={label} className="transition-transform duration-200 hover:-translate-y-0.5">
            <CardContent className="p-4">
              <p className="eyebrow flex items-center gap-1.5 text-[10px]">
                <span className={`size-1.5 rounded-full ${dot}`} aria-hidden="true" />
                {label}
              </p>
              <p className="mt-1 font-display text-3xl font-bold tabular-nums">{value}</p>
              <p className="mt-0.5 text-xs text-muted">{hint}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Events</CardTitle>
        </CardHeader>
        <CardContent className="px-0 pb-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Event</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Capacity</TableHead>
                <TableHead>Confirmed</TableHead>
                <TableHead>Waitlist</TableHead>
                <TableHead>Checked in</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.events.map((event) => (
                <TableRow key={event.id}>
                  <TableCell>
                    <Link to={`/admin/events/${event.id}`} className="font-medium text-link hover:underline">
                      {event.name}
                    </Link>
                    {event.classified && (
                      <Badge className="ml-2" variant="default">
                        Classified
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant={event.status === 'published' ? 'green' : 'muted'}>{event.status}</Badge>
                  </TableCell>
                  <TableCell>{event.registrationEnabled ? (event.capacity > 0 ? event.capacity : 'Unlimited') : 'Off'}</TableCell>
                  <TableCell>{event.counts.confirmed}</TableCell>
                  <TableCell>{event.counts.waitlisted}</TableCell>
                  <TableCell>{event.counts.checkedIn}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Latest registrations</CardTitle>
        </CardHeader>
        <CardContent>
          {data.recent.length === 0 ? (
            <p className="text-sm text-muted">No registrations yet.</p>
          ) : (
            <ul className="grid gap-2 text-sm">
              {data.recent.map((item) => (
                <li key={item.publicId} className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2">
                  <span>
                    <span className="font-medium">{item.fullName}</span>{' '}
                    <span className="text-muted">
                      · {data.events.find((event) => event.id === item.eventId)?.name ?? item.eventId}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    <Badge variant={item.status === 'confirmed' ? 'green' : item.status === 'waitlisted' ? 'blue' : 'muted'}>{item.status}</Badge>
                    <span className="eyebrow text-[10px]">{formatDateTime(item.createdAt)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
