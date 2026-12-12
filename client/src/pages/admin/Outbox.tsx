import type { OutboxMessage } from '@shared/schemas';
import { Mail } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDateTime } from '@/lib/format';
import { useApi } from '@/lib/useApi';

export default function AdminOutbox() {
  const { data, loading, error } = useApi<{ messages: OutboxMessage[] }>('/api/admin/outbox');

  if (loading) return <Skeleton className="h-96 w-full" />;
  if (error || !data) return <p className="text-sm text-g-red-dark">{error}</p>;

  return (
    <div className="grid max-w-4xl gap-6">
      <div>
        <p className="eyebrow">Mail</p>
        <h1 className="font-display text-3xl font-bold">Outbox</h1>
        <p className="mt-1 text-sm text-muted">
          When the server runs with MAIL_MODE=outbox, messages are written to disk instead of being delivered. With SMTP this page stays empty.
        </p>
      </div>

      {data.messages.length === 0 ? (
        <p className="brutal-sm p-6 text-sm text-muted">No messages have been written to the outbox.</p>
      ) : (
        <div className="grid gap-4">
          {data.messages.map((message) => (
            <Card key={message.id}>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Mail className="size-4 text-g-blue-dark" /> {message.subject}
                </CardTitle>
                <p className="eyebrow text-[10px]">
                  {message.to} · {formatDateTime(message.sentAt)}
                </p>
              </CardHeader>
              <CardContent>
                <pre className="overflow-x-auto whitespace-pre-wrap break-words rounded-xl border border-line bg-panel-2 p-3 font-mono text-xs text-muted">{message.text}</pre>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
