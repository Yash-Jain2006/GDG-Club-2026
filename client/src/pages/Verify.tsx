import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { api, errorMessage } from '@/lib/api';

export default function Verify() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const navigate = useNavigate();
  const started = useRef(false);
  const [failed, setFailed] = useState<string | null>(token ? null : 'This link is missing its verification token.');

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true;
    void (async () => {
      try {
        const res = await api<{ manageToken: string }>('/api/registrations/verify', { method: 'POST', body: JSON.stringify({ token }) });
        navigate(`/pass/${res.manageToken}`, { replace: true });
      } catch (err) {
        setFailed(errorMessage(err));
      }
    })();
  }, [token, navigate]);

  return (
    <div className="mx-auto max-w-xl px-4 py-14">
      <Card>
        <CardHeader>
          <p className="eyebrow">Email verification</p>
          <CardTitle as="h1" className="text-2xl">{failed ? 'That link did not work' : 'Confirming your email…'}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          {failed ? (
            <>
              <p className="text-sm text-muted">{failed}</p>
              <Button asChild variant="outline" className="justify-self-start">
                <Link to="/lookup">Send me a fresh link</Link>
              </Button>
            </>
          ) : (
            <p className="text-sm text-muted">Hold on while we confirm your seat and prepare your pass.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
