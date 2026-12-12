import type { AdminEvent, UploadKind } from '@shared/schemas';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Field, Toggle } from '@/components/Field';
import { ImageField } from '@/components/ImageField';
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
import { Input, Textarea } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ApiError, api, errorMessage } from '@/lib/api';
import { useApi } from '@/lib/useApi';

export type FieldType = 'text' | 'textarea' | 'number' | 'boolean' | 'select' | 'image' | 'color' | 'date' | 'url' | 'email';

export interface ResourceField {
  key: string;
  label: string;
  type: FieldType;
  hint?: string;
  options?: { value: string; label: string }[];
  optionsFrom?: 'events';
  allowEmpty?: boolean;
  step?: string;
}

export interface ResourceColumn {
  key: string;
  label: string;
  render?: (item: Record<string, unknown>) => ReactNode;
}

export interface ResourceConfig {
  resource: 'team' | 'announcements' | 'gallery' | 'planets';
  title: string;
  singular: string;
  description: string;
  imageKind?: UploadKind;
  fields: ResourceField[];
  columns: ResourceColumn[];
  defaults: Record<string, unknown>;
}

const NONE = '__none__';
type Item = Record<string, unknown>;
const text = (item: Item, key: string) => String(item[key] ?? '');

export function ResourceManager({ config }: { config: ResourceConfig }) {
  const list = useApi<{ items: Item[] }>(`/api/admin/${config.resource}`);
  const events = useApi<{ events: AdminEvent[] }>(config.fields.some((field) => field.optionsFrom === 'events') ? '/api/admin/events' : null);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Item | null>(null);
  const [form, setForm] = useState<Item>(config.defaults);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  const startCreate = () => {
    setEditing(null);
    setForm({ ...config.defaults });
    setError(null);
    setOpen(true);
  };

  const startEdit = (item: Item) => {
    setEditing(item);
    setForm({ ...config.defaults, ...item });
    setError(null);
    setOpen(true);
  };

  const set = (key: string, value: unknown) => setForm((current) => ({ ...current, [key]: value }));

  const save = async (formEvent: FormEvent) => {
    formEvent.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const id = editing ? text(editing, 'id') : '';
      await api(`/api/admin/${config.resource}${id ? `/${id}` : ''}`, {
        method: id ? 'PUT' : 'POST',
        body: JSON.stringify(form),
      });
      toast.success(id ? 'Saved' : `Created ${config.singular}`);
      setOpen(false);
      list.reload();
    } catch (err) {
      if (err instanceof ApiError) setError(err);
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id: string) => {
    try {
      await api(`/api/admin/${config.resource}/${id}`, { method: 'DELETE' });
      toast.success('Deleted');
      list.reload();
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  const optionsFor = (field: ResourceField) => {
    if (field.optionsFrom === 'events') return (events.data?.events ?? []).map((event) => ({ value: event.id, label: event.name }));
    return field.options ?? [];
  };

  if (list.loading) return <Skeleton className="h-96 w-full" />;
  if (list.error || !list.data) return <p className="text-sm text-g-red-dark">{list.error}</p>;

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Content</p>
          <h1 className="font-display text-3xl font-bold">{config.title}</h1>
          <p className="mt-1 text-sm text-muted">{config.description}</p>
        </div>
        <Button size="sm" onClick={startCreate}>
          <Plus /> New {config.singular}
        </Button>
      </div>

      <div className="brutal">
        <Table>
          <TableHeader>
            <TableRow>
              {config.columns.map((column) => (
                <TableHead key={column.key}>{column.label}</TableHead>
              ))}
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.data.items.length === 0 && (
              <TableRow>
                <TableCell colSpan={config.columns.length + 1} className="p-6 text-center text-muted">
                  Nothing here yet.
                </TableCell>
              </TableRow>
            )}
            {list.data.items.map((item) => (
              <TableRow key={text(item, 'id')}>
                {config.columns.map((column) => (
                  <TableCell key={column.key}>{column.render ? column.render(item) : text(item, column.key) || '—'}</TableCell>
                ))}
                <TableCell>
                  <div className="flex justify-end gap-1">
                    <Button size="sm" variant="ghost" aria-label={`Edit ${text(item, 'id')}`} onClick={() => startEdit(item)}>
                      <Pencil />
                    </Button>
                    <Dialog>
                      <DialogTrigger asChild>
                        <Button size="sm" variant="ghost" aria-label={`Delete ${text(item, 'id')}`}>
                          <Trash2 />
                        </Button>
                      </DialogTrigger>
                      <DialogContent>
                        <DialogHeader>
                          <DialogTitle>Delete this {config.singular}?</DialogTitle>
                          <DialogDescription>This removes it from the public site straight away.</DialogDescription>
                        </DialogHeader>
                        <DialogFooter>
                          <DialogClose asChild>
                            <Button variant="outline">Keep it</Button>
                          </DialogClose>
                          <Button variant="red" onClick={() => void remove(text(item, 'id'))}>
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

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {editing ? `Edit ${config.singular}` : `New ${config.singular}`}
            </DialogTitle>
            <DialogDescription>Changes appear on the public site as soon as you save.</DialogDescription>
          </DialogHeader>
          <form onSubmit={(event) => void save(event)} className="grid gap-4">
            {config.fields.map((field) => {
              const value = form[field.key];
              const issue = error?.issueFor(field.key);
              if (field.type === 'boolean') {
                return (
                  <Toggle key={field.key} label={field.label} hint={field.hint} checked={Boolean(value)} onChange={(next) => set(field.key, next)} />
                );
              }
              if (field.type === 'image') {
                return (
                  <ImageField
                    key={field.key}
                    kind={config.imageKind ?? 'gallery'}
                    label={field.label}
                    value={text(form, field.key)}
                    onChange={(path) => set(field.key, path)}
                  />
                );
              }
              const controlId = `${config.resource}-${field.key}`;
              return (
                <Field key={field.key} label={field.label} htmlFor={controlId} hint={field.hint} error={issue}>
                  {field.type === 'textarea' ? (
                    <Textarea id={controlId} value={text(form, field.key)} onChange={(event) => set(field.key, event.target.value)} />
                  ) : field.type === 'number' ? (
                    <Input
                      id={controlId}
                      type="number"
                      step={field.step ?? '1'}
                      value={Number(value ?? 0)}
                      onChange={(event) => set(field.key, Number(event.target.value))}
                    />
                  ) : field.type === 'select' ? (
                    <Select
                      value={field.allowEmpty ? (text(form, field.key) || NONE) : text(form, field.key)}
                      onValueChange={(next) => set(field.key, next === NONE ? '' : next)}
                    >
                      <SelectTrigger id={controlId} aria-label={field.label}>
                        <SelectValue placeholder="Choose" />
                      </SelectTrigger>
                      <SelectContent>
                        {field.allowEmpty && <SelectItem value={NONE}>None</SelectItem>}
                        {optionsFor(field).map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input
                      id={controlId}
                      type={field.type === 'color' ? 'color' : field.type === 'date' ? 'date' : field.type === 'url' ? 'url' : field.type === 'email' ? 'email' : 'text'}
                      value={text(form, field.key)}
                      onChange={(event) => set(field.key, event.target.value)}
                      className={field.type === 'color' ? 'h-11 w-24 p-1' : undefined}
                    />
                  )}
                </Field>
              );
            })}
            {error && !error.issues.length && <p className="text-sm text-g-red-dark">{error.message}</p>}
            <DialogFooter>
              <DialogClose asChild>
                <Button type="button" variant="outline">
                  Cancel
                </Button>
              </DialogClose>
              <Button type="submit" disabled={saving}>
                {saving ? 'Saving…' : 'Save'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
