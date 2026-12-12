import type { AdminEvent } from '@shared/schemas';
import { Pencil, Trash2, Users } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { api, errorMessage } from '@/lib/api';
import { formatDate, formatTimeRange } from '@/lib/format';
import { useApi } from '@/lib/useApi';

export default function AdminEvents() {
  const { data, error, loading, reload } = useApi<{ events: AdminEvent[] }>('/api/admin/events');
  const [deleting, setDeleting] = useState<string | null>(null);

  const remove = async (id: string) => {
    setDeleting(id);
    try {
      await api(`/api/admin/events/${id}`, { method: 'DELETE' });
      toast.success('Event deleted');
      reload();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setDeleting(null);
    }
  };

  if (loading) return <Skeleton className="h-96 w-full" />;
  if (error || !data) return <p className="text-sm text-g-red-dark">{error}</p>;

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Content</p>
          <h1 className="font-display text-3xl font-bold">Events</h1>
          <p className="mt-1 text-sm text-muted">Create events, choose what stays classified and open registration.</p>
        </div>
        <Button asChild size="sm">
          <Link to="/admin/events/new">New event</Link>
        </Button>
      </div>

      <div className="brutal">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Event</TableHead>
              <TableHead>When</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Registrations</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.events.map((event) => (
              <TableRow key={event.id}>
                <TableCell>
                  <p className="font-medium">{event.name}</p>
                  <p className="eyebrow text-[10px]">/{event.slug}</p>
                </TableCell>
                <TableCell>
                  <p>{formatDate(event.date)}</p>
                  <p className="text-xs text-muted">{formatTimeRange(event.startTime, event.endTime)}</p>
                </TableCell>
                <TableCell>
                  <div className="flex flex-wrap gap-1">
                    <Badge variant={event.status === 'published' ? 'green' : 'muted'}>{event.status}</Badge>
                    {Object.values(event.reveal).some((shown) => !shown) && <Badge>Classified</Badge>}
                  </div>
                </TableCell>
                <TableCell>
                  {event.registration.enabled ? (
                    <span className="text-sm">
                      {event.counts.confirmed}/{event.registration.capacity > 0 ? event.registration.capacity : '∞'}
                      {event.counts.waitlisted > 0 && <span className="text-muted"> · {event.counts.waitlisted} waiting</span>}
                    </span>
                  ) : (
                    <span className="text-sm text-muted">Off</span>
                  )}
                </TableCell>
                <TableCell>
                  <div className="flex justify-end gap-1">
                    <Button asChild size="sm" variant="ghost" aria-label={`Registrations for ${event.name}`}>
                      <Link to={`/admin/registrations?event=${event.id}`}>
                        <Users />
                      </Link>
                    </Button>
                    <Button asChild size="sm" variant="ghost" aria-label={`Edit ${event.name}`}>
                      <Link to={`/admin/events/${event.id}`}>
                        <Pencil />
                      </Link>
                    </Button>
                    <Dialog>
                      <DialogTrigger asChild>
                        <Button size="sm" variant="ghost" aria-label={`Delete ${event.name}`}>
                          <Trash2 />
                        </Button>
                      </DialogTrigger>
                      <DialogContent>
                        <DialogHeader>
                          <DialogTitle>Delete {event.name}?</DialogTitle>
                          <DialogDescription>This removes the event from the site. Events with registrations cannot be deleted; archive them instead.</DialogDescription>
                        </DialogHeader>
                        <DialogFooter>
                          <DialogClose asChild>
                            <Button variant="outline">Keep it</Button>
                          </DialogClose>
                          <Button variant="red" disabled={deleting === event.id} onClick={() => void remove(event.id)}>
                            Delete
                          </Button>
                        </DialogFooter>
                      </DialogContent>
                    </Dialog>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
