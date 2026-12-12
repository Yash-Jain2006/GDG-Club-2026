import type { AdminEvent, AdminRegistration } from '@shared/schemas';
import { Download, Search } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { api, errorMessage } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { useApi } from '@/lib/useApi';

interface ListResponse {
  items: AdminRegistration[];
  total: number;
  counts: { confirmed: number; waitlisted: number; cancelled: number; expired: number };
}

const STATUS_VARIANT = { confirmed: 'green', waitlisted: 'blue', cancelled: 'muted', expired: 'red' } as const;

export default function AdminRegistrations() {
  const [params, setParams] = useSearchParams();
  const events = useApi<{ events: AdminEvent[] }>('/api/admin/events');
  const eventId = params.get('event') ?? events.data?.events[0]?.id ?? '';
  const [status, setStatus] = useState('all');
  const [draft, setDraft] = useState('');
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const list = useApi<ListResponse>(
    eventId ? `/api/admin/events/${eventId}/registrations?status=${status}&q=${encodeURIComponent(query)}&limit=300` : null,
  );
  const event = events.data?.events.find((item) => item.id === eventId);

  const search = (formEvent: FormEvent) => {
    formEvent.preventDefault();
    setQuery(draft.trim());
  };

  const cancel = async (publicId: string) => {
    setBusy(publicId);
    try {
      await api(`/api/admin/registrations/${publicId}/cancel`, { method: 'POST' });
      toast.success(`Cancelled ${publicId}`);
      list.reload();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  if (events.loading) return <Skeleton className="h-96 w-full" />;
  if (events.error || !events.data) return <p className="text-sm text-g-red-dark">{events.error}</p>;

  return (
    <div className="grid gap-6">
      <div>
        <p className="eyebrow">People</p>
        <h1 className="font-display text-3xl font-bold">Registrations</h1>
      </div>

      <div className="brutal grid gap-4 p-4">
        <div className="grid gap-3 lg:grid-cols-[1fr_200px_1fr_auto] lg:items-end">
          <div className="grid gap-1.5">
            <span className="eyebrow">Event</span>
            <Select value={eventId} onValueChange={(value) => setParams({ event: value })}>
              <SelectTrigger aria-label="Event">
                <SelectValue placeholder="Choose an event" />
              </SelectTrigger>
              <SelectContent>
                {events.data.events.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <span className="eyebrow">Status</span>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger aria-label="Status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {['all', 'confirmed', 'waitlisted', 'cancelled', 'expired'].map((value) => (
                  <SelectItem key={value} value={value}>
                    {value}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <form onSubmit={search} className="grid gap-1.5">
            <span className="eyebrow">Search</span>
            <div className="flex gap-2">
              <Input value={draft} onChange={(event_) => setDraft(event_.target.value)} placeholder="Name, email, ID or roll number" aria-label="Search registrations" />
              <Button type="submit" variant="outline" size="icon" aria-label="Search">
                <Search />
              </Button>
            </div>
          </form>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm" disabled={!eventId}>
              <a href={`/api/admin/events/${eventId}/registrations.csv`}>
                <Download /> Registrations CSV
              </a>
            </Button>
            <Button asChild variant="outline" size="sm" disabled={!eventId}>
              <a href={`/api/admin/events/${eventId}/attendance.csv`}>
                <Download /> Attendance CSV
              </a>
            </Button>
          </div>
        </div>

        {list.data && (
          <div className="flex flex-wrap gap-3 text-sm">
            <span>
              <strong>{list.data.total}</strong> shown
            </span>
            <span className="text-g-green-dark">Confirmed {list.data.counts.confirmed}</span>
            <span className="text-g-blue-dark">Waitlisted {list.data.counts.waitlisted}</span>
            <span className="text-muted">Cancelled {list.data.counts.cancelled}</span>
            <span className="text-g-red-dark">Expired {list.data.counts.expired}</span>
            {event && event.registration.capacity > 0 && <span className="text-muted">Capacity {event.registration.capacity}</span>}
          </div>
        )}
      </div>

      {list.loading ? (
        <Skeleton className="h-64 w-full" />
      ) : list.error ? (
        <p className="text-sm text-g-red-dark">{list.error}</p>
      ) : (
        <div className="brutal">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>ID</TableHead>
                <TableHead>Student</TableHead>
                <TableHead>Details</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Ticket</TableHead>
                <TableHead>Checked in</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(list.data?.items ?? []).length === 0 && (
                <TableRow>
                  <TableCell colSpan={8} className="p-6 text-center text-muted">
                    No registrations match this view.
                  </TableCell>
                </TableRow>
              )}
              {(list.data?.items ?? []).map((item) => (
                <TableRow key={item.publicId}>
                  <TableCell className="font-mono text-xs">{item.publicId}</TableCell>
                  <TableCell>
                    <p className="font-medium">{item.fullName}</p>
                    <p className="text-xs text-muted">{item.email}</p>
                  </TableCell>
                  <TableCell className="text-xs text-muted">
                    {[item.rollNumber, item.department, item.year, item.teamName].filter(Boolean).join(' · ') || '—'}
                  </TableCell>
                  <TableCell>
                    <Badge variant={STATUS_VARIANT[item.status]}>{item.status}</Badge>
                  </TableCell>
                  <TableCell>{item.emailVerified ? <Badge variant="outline">Verified</Badge> : <Badge variant="muted">Pending</Badge>}</TableCell>
                  <TableCell className="font-mono text-xs">{item.ticketCode ?? '—'}</TableCell>
                  <TableCell className="text-xs">{item.checkedInAt ? formatDateTime(item.checkedInAt) : '—'}</TableCell>
                  <TableCell className="text-right">
                    {(item.status === 'confirmed' || item.status === 'waitlisted') && (
                      <Button size="sm" variant="ghost" disabled={busy === item.publicId} onClick={() => void cancel(item.publicId)}>
                        Cancel
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
