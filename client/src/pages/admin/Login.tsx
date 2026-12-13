import type { AdminUser } from '@shared/schemas';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { useAdmin } from '@/components/AdminAuth';
import { Field } from '@/components/Field';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { api, errorMessage, setCsrfToken } from '@/lib/api';

export default function AdminLogin() {
  const { admin, refresh } = useAdmin();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const from = (location.state as { from?: string } | null)?.from ?? '/admin';

  useEffect(() => {
    if (admin) navigate(from, { replace: true });
  }, [admin, from, navigate]);

  useEffect(() => () => setPassword(''), []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const submittedPassword = password;
    setPassword('');
    setBusy(true);
    try {
      const res = await api<{ admin: AdminUser; csrfToken: string }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password: submittedPassword }),
      });
      setCsrfToken(res.csrfToken);
      await refresh();
      toast.success(`Welcome back, ${res.admin.name}`);
      navigate(from, { replace: true });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto grid min-h-screen max-w-md content-center gap-6 px-4 py-10">
      <img src="/gdg-mark.png" alt="Google Developer Groups" className="mx-auto h-12 w-auto" />
      <Card className="overflow-hidden">
        <div className="gdg-bar h-1.5 w-full" />
        <CardHeader>
          <p className="eyebrow">GDG on Campus</p>
          <CardTitle as="h1" className="text-2xl">Organizer sign-in</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={(event) => void submit(event)} className="grid gap-4">
            <Field label="Email" htmlFor="admin-email">
              <Input id="admin-email" type="text" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="username" required />
            </Field>
            <Field label="Password" htmlFor="admin-password">
              <Input id="admin-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required />
            </Field>
            <Button type="submit" disabled={busy} className="justify-self-start">
              {busy ? 'Signing in…' : 'Sign in'}
            </Button>
            <Link to="/" className="text-sm font-medium text-link hover:underline">
              Back to the public site
            </Link>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
