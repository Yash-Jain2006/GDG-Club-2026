import { useState, type FormEvent } from 'react';
import { Field } from '@/components/Field';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { api, errorMessage } from '@/lib/api';

export default function Lookup() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ message: string }>('/api/registrations/lookup', { method: 'POST', body: JSON.stringify({ email }) });
      setSent(res.message);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-xl px-4 py-14">
      <Card>
        <CardHeader>
          <p className="eyebrow">Lost your pass?</p>
          <CardTitle as="h1" className="text-2xl">Find my pass</CardTitle>
        </CardHeader>
        <CardContent>
          {sent ? (
            <p className="text-sm text-muted">{sent}</p>
          ) : (
            <form onSubmit={(event) => void submit(event)} className="grid gap-4">
              <Field label="Email used while registering" htmlFor="lookup-email" error={error ?? undefined}>
                <Input id="lookup-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required />
              </Field>
              <Button type="submit" disabled={busy} className="justify-self-start">
                {busy ? 'Sending…' : 'Email me my passes'}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
