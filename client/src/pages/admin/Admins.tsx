import type { AdminAccount, AdminRole } from '@shared/schemas';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { useAdmin } from '@/components/AdminAuth';
import { Field, Toggle } from '@/components/Field';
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
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { api, errorMessage } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { useApi } from '@/lib/useApi';

const EMPTY_CREATE = { email: '', name: '', password: '', role: 'organizer' as AdminRole };

export default function AdminAdmins() {
  const { admin: me } = useAdmin();
  const { data, loading, error, reload } = useApi<{ admins: AdminAccount[] }>('/api/admin/admins');
  const [createOpen, setCreateOpen] = useState(false);
  const [draft, setDraft] = useState(EMPTY_CREATE);
  const [editing, setEditing] = useState<AdminAccount | null>(null);
  const [edit, setEdit] = useState({ name: '', role: 'organizer' as AdminRole, active: true, password: '' });
  const [busy, setBusy] = useState(false);

  const create = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      await api('/api/admin/admins', { method: 'POST', body: JSON.stringify(draft) });
      toast.success(`Created ${draft.email}`);
      setDraft(EMPTY_CREATE);
      setCreateOpen(false);
      reload();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const startEdit = (account: AdminAccount) => {
    setEditing(account);
    setEdit({ name: account.name, role: account.role, active: account.active, password: '' });
  };

  const update = async (event: FormEvent) => {
    event.preventDefault();
    if (!editing) return;
    setBusy(true);
    try {
      const body: Record<string, unknown> = { name: edit.name, role: edit.role, active: edit.active };
      if (edit.password) body.password = edit.password;
      await api(`/api/admin/admins/${editing.id}`, { method: 'PATCH', body: JSON.stringify(body) });
      toast.success('Account updated');
      setEditing(null);
      reload();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: number) => {
    try {
      await api(`/api/admin/admins/${id}`, { method: 'DELETE' });
      toast.success('Account deleted');
      reload();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  if (loading) return <Skeleton className="h-96 w-full" />;
  if (error || !data) return <p className="text-sm text-g-red-dark">{error}</p>;

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Access</p>
          <h1 className="font-display text-3xl font-bold">Accounts</h1>
          <p className="mt-1 text-sm text-muted">Admins manage the site. Organizers can view registrations, export lists and check students in.</p>
        </div>
        <Button size="sm" onClick={() => setCreateOpen(true)}>
          <Plus /> New account
        </Button>
      </div>

      <div className="brutal">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Last sign-in</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.admins.map((account) => (
              <TableRow key={account.id}>
                <TableCell>
                  <p className="font-medium">
                    {account.name} {account.id === me?.id && <span className="text-muted">(you)</span>}
                  </p>
                  <p className="text-xs text-muted">{account.email}</p>
                </TableCell>
                <TableCell>
                  <Badge variant={account.role === 'admin' ? 'default' : 'blue'}>{account.role}</Badge>
                </TableCell>
                <TableCell>{account.active ? <Badge variant="green">Active</Badge> : <Badge variant="muted">Disabled</Badge>}</TableCell>
                <TableCell className="text-xs">{account.lastLoginAt ? formatDateTime(account.lastLoginAt) : 'Never'}</TableCell>
                <TableCell>
                  <div className="flex justify-end gap-1">
                    <Button size="sm" variant="ghost" aria-label={`Edit ${account.name}`} onClick={() => startEdit(account)}>
                      <Pencil />
                    </Button>
                    {account.id !== me?.id && (
                      <Dialog>
                        <DialogTrigger asChild>
                          <Button size="sm" variant="ghost" aria-label={`Delete ${account.name}`}>
                            <Trash2 />
                          </Button>
                        </DialogTrigger>
                        <DialogContent>
                          <DialogHeader>
                            <DialogTitle>Delete {account.name}?</DialogTitle>
                            <DialogDescription>They lose access immediately. Their past check-ins stay on record.</DialogDescription>
                          </DialogHeader>
                          <DialogFooter>
                            <DialogClose asChild>
                              <Button variant="outline">Keep it</Button>
                            </DialogClose>
                            <Button variant="red" onClick={() => void remove(account.id)}>
                              Delete
                            </Button>
                          </DialogFooter>
                        </DialogContent>
                      </Dialog>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New account</DialogTitle>
            <DialogDescription>Passwords need at least 12 characters and are stored as Argon2id hashes.</DialogDescription>
          </DialogHeader>
          <form onSubmit={(event) => void create(event)} className="grid gap-4">
            <Field label="Name" htmlFor="new-name">
              <Input id="new-name" value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} required maxLength={80} />
            </Field>
            <Field label="Email" htmlFor="new-email">
              <Input id="new-email" type="email" value={draft.email} onChange={(event) => setDraft({ ...draft, email: event.target.value })} required maxLength={160} />
            </Field>
            <Field label="Password" htmlFor="new-password">
              <Input id="new-password" type="password" value={draft.password} onChange={(event) => setDraft({ ...draft, password: event.target.value })} required minLength={12} maxLength={200} />
            </Field>
            <Field label="Role">
              <Select value={draft.role} onValueChange={(value) => setDraft({ ...draft, role: value as AdminRole })}>
                <SelectTrigger aria-label="Role">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="organizer">Organizer</SelectItem>
                  <SelectItem value="admin">Admin</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <DialogFooter>
              <DialogClose asChild>
                <Button type="button" variant="outline">
                  Cancel
                </Button>
              </DialogClose>
              <Button type="submit" disabled={busy}>
                Create
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit {editing?.name}</DialogTitle>
            <DialogDescription>{editing?.email}</DialogDescription>
          </DialogHeader>
          <form onSubmit={(event) => void update(event)} className="grid gap-4">
            <Field label="Name" htmlFor="edit-name">
              <Input id="edit-name" value={edit.name} onChange={(event) => setEdit({ ...edit, name: event.target.value })} required maxLength={80} />
            </Field>
            <Field label="Role">
              <Select value={edit.role} onValueChange={(value) => setEdit({ ...edit, role: value as AdminRole })}>
                <SelectTrigger aria-label="Role">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="organizer">Organizer</SelectItem>
                  <SelectItem value="admin">Admin</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Toggle label="Active" hint="Disabled accounts are signed out at once." checked={edit.active} onChange={(value) => setEdit({ ...edit, active: value })} />
            <Field label="New password" htmlFor="edit-password" hint="Leave empty to keep the current password.">
              <Input id="edit-password" type="password" value={edit.password} onChange={(event) => setEdit({ ...edit, password: event.target.value })} minLength={12} maxLength={200} />
            </Field>
            <DialogFooter>
              <DialogClose asChild>
                <Button type="button" variant="outline">
                  Cancel
                </Button>
              </DialogClose>
              <Button type="submit" disabled={busy}>
                Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
