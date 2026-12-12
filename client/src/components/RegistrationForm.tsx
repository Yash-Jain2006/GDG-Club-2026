import type { PublicEvent } from '@shared/schemas';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Field } from '@/components/Field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api, errorMessage } from '@/lib/api';

const EMPTY = { fullName: '', email: '', rollNumber: '', phone: '', department: '', year: '', teamName: '' };

export function RegistrationForm({ event }: { event: PublicEvent }) {
  const [values, setValues] = useState(EMPTY);
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { fields, instructions, waitlist } = event.registration;
  const joiningWaitlist = event.registration.state === 'full';

  const update = (key: keyof typeof EMPTY) => (event: { target: { value: string } }) =>
    setValues((current) => ({ ...current, [key]: event.target.value }));

  const submit = async (formEvent: FormEvent) => {
    formEvent.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await api<{ message: string }>('/api/registrations', {
        method: 'POST',
        body: JSON.stringify({ eventId: event.id, ...values, website: '' }),
      });
      setSent(res.message);
      setValues(EMPTY);
    } catch (err) {
      setError(errorMessage(err));
      toast.error(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  if (sent) {
    return (
      <div className="grid gap-3">
        <p className="font-display text-lg font-bold text-g-green-dark">Request received</p>
        <p className="text-sm text-muted">{sent}</p>
        <p className="text-sm text-muted">Nothing else is needed from you here. Your pass appears once the email is confirmed.</p>
        <Button variant="outline" size="sm" onClick={() => setSent(null)} className="justify-self-start">
          Register another person
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={(event_) => void submit(event_)} className="grid gap-4">
      {instructions && <p className="rounded-r-xl border-l-4 border-g-yellow bg-g-yellow-soft/70 py-2 pl-3 pr-3 text-sm text-muted">{instructions}</p>}
      <Field label="Full name" htmlFor="reg-name">
        <Input id="reg-name" value={values.fullName} onChange={update('fullName')} autoComplete="name" required maxLength={100} />
      </Field>
      <Field label="Email" htmlFor="reg-email" hint="The pass and confirmation link go here.">
        <Input id="reg-email" type="email" value={values.email} onChange={update('email')} autoComplete="email" required maxLength={160} />
      </Field>
      {fields.rollNumber && (
        <Field label="Roll number" htmlFor="reg-roll">
          <Input id="reg-roll" value={values.rollNumber} onChange={update('rollNumber')} required maxLength={40} />
        </Field>
      )}
      {fields.phone && (
        <Field label="Phone number" htmlFor="reg-phone">
          <Input id="reg-phone" type="tel" value={values.phone} onChange={update('phone')} autoComplete="tel" required maxLength={20} />
        </Field>
      )}
      {fields.department && (
        <Field label="Department" htmlFor="reg-department">
          <Input id="reg-department" value={values.department} onChange={update('department')} required maxLength={80} />
        </Field>
      )}
      {fields.year && (
        <Field label="Year" htmlFor="reg-year">
          <Input id="reg-year" value={values.year} onChange={update('year')} required maxLength={20} placeholder="1st, 2nd, 3rd or 4th" />
        </Field>
      )}
      {fields.teamName && (
        <Field label="Team name" htmlFor="reg-team">
          <Input id="reg-team" value={values.teamName} onChange={update('teamName')} required maxLength={80} />
        </Field>
      )}
      <input type="text" name="website" value="" readOnly tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />
      {error && <p className="text-sm font-medium text-g-red-dark">{error}</p>}
      <Button type="submit" disabled={submitting} className="justify-self-start">
        {submitting ? 'Sending…' : joiningWaitlist ? 'Join the waitlist' : 'Reserve my seat'}
      </Button>
    </form>
  );
}
