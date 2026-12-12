import type { AdminEvent, CheckInResult } from '@shared/schemas';
import { CheckCircle2, QrCode, XCircle } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { Field } from '@/components/Field';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { api, errorMessage } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { useApi } from '@/lib/useApi';

type Outcome = { ok: true; attendance: CheckInResult } | { ok: false; message: string };

export default function AdminCheckIn() {
  const events = useApi<{ events: AdminEvent[] }>('/api/admin/events');
  const [eventId, setEventId] = useState('any');
  const [code, setCode] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const submit = async (formEvent: FormEvent) => {
    formEvent.preventDefault();
    setBusy(true);
    try {
      const res = await api<{ attendance: CheckInResult }>('/api/admin/checkin', {
        method: 'POST',
        body: JSON.stringify({ code: code.trim(), eventId: eventId === 'any' ? '' : eventId, note }),
      });
      setOutcome({ ok: true, attendance: res.attendance });
      setCode('');
      setNote('');
    } catch (err) {
      setOutcome({ ok: false, message: errorMessage(err) });
    } finally {
      setBusy(false);
      input.current?.focus();
    }
  };

  const nameOf = (id: string) => events.data?.events.find((event) => event.id === id)?.name ?? id;

  return (
    <div className="grid max-w-2xl gap-6">
      <div>
        <p className="eyebrow">Door</p>
        <h1 className="font-display text-3xl font-bold">Check-in</h1>
        <p className="mt-1 text-sm text-muted">Scan the QR with a handheld reader, or type the code printed under it. Each pass works once.</p>
      </div>

      <Card>
        <CardContent className="grid gap-4 pt-5">
          <form onSubmit={(event) => void submit(event)} className="grid gap-4">
            <Field label="Event">
              <Select value={eventId} onValueChange={setEventId}>
                <SelectTrigger aria-label="Event">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="any">Any event</SelectItem>
                  {(events.data?.events ?? []).map((event) => (
                    <SelectItem key={event.id} value={event.id}>
                      {event.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field label="Ticket code or QR payload" htmlFor="checkin-code">
              <Input
                id="checkin-code"
                ref={input}
                value={code}
                onChange={(event) => setCode(event.target.value)}
                placeholder="TV1.ABCD… or ABCDEFGHJKLMNPQR"
                autoComplete="off"
                autoFocus
                required
              />
            </Field>
            <Field label="Note (optional)" htmlFor="checkin-note">
              <Input id="checkin-note" value={note} onChange={(event) => setNote(event.target.value)} maxLength={200} />
            </Field>
            <Button type="submit" disabled={busy} className="justify-self-start">
              <QrCode /> {busy ? 'Checking…' : 'Check in'}
            </Button>
          </form>
        </CardContent>
      </Card>

      {outcome?.ok && (
        <Card className="border-g-green/40 bg-g-green-soft/40">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-g-green-dark">
              <CheckCircle2 className="size-5" /> Checked in
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-1 text-sm">
            <p className="font-display text-xl font-bold text-paper">{outcome.attendance.fullName}</p>
            <p className="text-muted">{outcome.attendance.email}</p>
            <p>
              {nameOf(outcome.attendance.eventId)} · {outcome.attendance.publicId}
            </p>
            <p className="text-muted">{formatDateTime(outcome.attendance.checkedInAt)}</p>
          </CardContent>
        </Card>
      )}

      {outcome && !outcome.ok && (
        <Card className="border-g-red/40 bg-g-red-soft/40">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-g-red-dark">
              <XCircle className="size-5" /> Not checked in
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted">{outcome.message}</CardContent>
        </Card>
      )}
    </div>
  );
}
