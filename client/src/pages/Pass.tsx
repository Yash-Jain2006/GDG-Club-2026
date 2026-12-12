import type { PassView } from '@shared/schemas';
import { CheckCircle2, Clock, Printer, XCircle } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
import { api, errorMessage } from '@/lib/api';
import { formatDate, formatDateTime, formatTimeRange } from '@/lib/format';

export default function Pass() {
  const { token = '' } = useParams();
  const [pass, setPass] = useState<PassView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [cancelling, setCancelling] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setPass(await api<PassView>(`/api/registrations/manage?token=${encodeURIComponent(token)}`));
      setError(null);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  const cancel = async () => {
    setCancelling(true);
    try {
      await api('/api/registrations/cancel', { method: 'POST', body: JSON.stringify({ token }) });
      toast.success('Your registration was cancelled.');
      await load();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setCancelling(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto grid max-w-xl gap-4 px-4 py-14">
        <Skeleton className="h-12 w-48" />
        <Skeleton className="h-96 w-full" />
      </div>
    );
  }

  if (error || !pass) {
    return (
      <div className="mx-auto max-w-xl px-4 py-14">
        <Card>
          <CardHeader>
            <p className="eyebrow">Pass</p>
            <CardTitle as="h1" className="text-2xl">This link is not valid</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            <p className="text-sm text-muted">{error ?? 'The pass could not be found.'} Pass links are replaced whenever a new one is emailed.</p>
            <Button asChild variant="outline" className="justify-self-start">
              <Link to="/lookup">Email me a new link</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const { registration, event, ticket, attendance } = pass;
  const active = registration.status === 'confirmed' || registration.status === 'waitlisted';

  return (
    <div className="mx-auto max-w-xl px-4 py-10">
      <Card className="overflow-hidden">
        <div className="gdg-bar h-1.5 w-full" />
        <CardHeader>
          <p className="eyebrow">Event pass · {registration.publicId}</p>
          <CardTitle as="h1" className="text-3xl">{event?.name ?? 'Event'}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-5">
          <div className="grid gap-1">
            <p className="font-display text-xl font-bold">{registration.fullName}</p>
            <p className="text-sm text-muted">{registration.email}</p>
          </div>

          {event && (
            <dl className="grid gap-1 border-y border-line py-3 text-sm">
              {event.date && (
                <div className="flex justify-between gap-4">
                  <dt className="eyebrow">Date</dt>
                  <dd>{formatDate(event.date)}</dd>
                </div>
              )}
              {event.startTime && (
                <div className="flex justify-between gap-4">
                  <dt className="eyebrow">Time</dt>
                  <dd>{formatTimeRange(event.startTime, event.endTime)}</dd>
                </div>
              )}
              {event.venue && (
                <div className="flex justify-between gap-4">
                  <dt className="eyebrow">Venue</dt>
                  <dd className="text-right">{event.venue}</dd>
                </div>
              )}
            </dl>
          )}

          {registration.status === 'confirmed' && ticket && (
            <div className="grid justify-items-center gap-3">
              <img src={ticket.qrDataUrl} alt="QR code for your event pass" className="size-64 rounded-2xl border border-line bg-white p-3" />
              <p className="rounded-full bg-panel-2 px-3 py-1 font-mono text-sm font-bold tracking-[0.2em]">{ticket.code}</p>
              <p className="text-center text-xs text-muted">Show this code at the door. It works once.</p>
            </div>
          )}

          {registration.status === 'confirmed' && !ticket && (
            <div className="grid gap-2 rounded-2xl border border-g-yellow/40 bg-g-yellow-soft p-4">
              <p className="flex items-center gap-2 font-display font-bold text-g-yellow-dark">
                <Clock className="size-4" /> Email not confirmed yet
              </p>
              <p className="text-sm text-muted">Your seat is held for now. Open the confirmation link in your email to get the QR code, or request a fresh link.</p>
              <Button asChild variant="outline" size="sm" className="justify-self-start">
                <Link to="/lookup">Send a new confirmation link</Link>
              </Button>
            </div>
          )}

          {registration.status === 'waitlisted' && (
            <div className="grid gap-1 rounded-2xl border border-g-blue/30 bg-g-blue-soft p-4">
              <p className="font-display font-bold text-g-blue-dark">You are on the waitlist</p>
              <p className="text-sm text-muted">
                Position {registration.waitlistPosition ?? '—'}. If a seat frees up, you are moved up automatically and emailed a new pass.
                {!registration.emailVerified && ' Confirm your email so the seat is not given away.'}
              </p>
            </div>
          )}

          {registration.status === 'cancelled' && (
            <p className="flex items-center gap-2 text-sm text-muted">
              <XCircle className="size-4 text-g-red-dark" /> This registration was cancelled.
            </p>
          )}
          {registration.status === 'expired' && (
            <p className="flex items-center gap-2 text-sm text-muted">
              <XCircle className="size-4 text-g-red-dark" /> The email was never confirmed, so the seat was released.
            </p>
          )}

          {attendance && (
            <p className="flex items-center gap-2 text-sm font-medium text-g-green-dark">
              <CheckCircle2 className="size-4" /> Checked in at {formatDateTime(attendance.checkedInAt)}
            </p>
          )}

          <div className="flex flex-wrap gap-3 print:hidden">
            {ticket && (
              <Button variant="outline" size="sm" onClick={() => window.print()}>
                <Printer /> Print or save
              </Button>
            )}
            {active && (
              <Dialog>
                <DialogTrigger asChild>
                  <Button variant="ghost" size="sm">
                    Cancel registration
                  </Button>
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Cancel this registration?</DialogTitle>
                    <DialogDescription>
                      Your seat goes to the next person on the waitlist. You can register again later if there is room.
                    </DialogDescription>
                  </DialogHeader>
                  <DialogFooter>
                    <DialogClose asChild>
                      <Button variant="outline">Keep my seat</Button>
                    </DialogClose>
                    <Button variant="red" disabled={cancelling} onClick={() => void cancel()}>
                      {cancelling ? 'Cancelling…' : 'Cancel it'}
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
