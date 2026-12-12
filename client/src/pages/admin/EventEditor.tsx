import type { AdminEvent, EventInput, Planet, RevealFlags } from '@shared/schemas';
import { ArrowLeft, Eye, Lock } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Field, Toggle } from '@/components/Field';
import { ImageField } from '@/components/ImageField';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Textarea } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ApiError, api, errorMessage } from '@/lib/api';
import { formatDateTime, fromLocalInput, toLocalInput } from '@/lib/format';
import { useApi } from '@/lib/useApi';

const REVEAL_FIELDS: [keyof RevealFlags, string, string][] = [
  ['date', 'Date', 'The day of the event'],
  ['time', 'Time', 'Start and end time'],
  ['venue', 'Venue', 'Where it happens'],
  ['description', 'Details', 'The full description'],
  ['tagline', 'Tagline', 'The one-line hook'],
  ['poster', 'Poster', 'The event image'],
];

const REGISTRATION_FIELDS: [keyof EventInput['registration']['fields'], string][] = [
  ['rollNumber', 'Roll number'],
  ['phone', 'Phone number'],
  ['department', 'Department'],
  ['year', 'Year'],
  ['teamName', 'Team name'],
];

const EMPTY: EventInput = {
  slug: '',
  name: '',
  tagline: '',
  description: '',
  category: 'Workshop',
  date: '',
  startTime: '',
  endTime: '',
  venue: '',
  planetId: '',
  poster: '',
  link: '',
  linkLabel: '',
  reveal: { tagline: false, date: false, time: false, venue: false, description: false, poster: false },
  revealAt: '',
  registration: {
    enabled: false,
    capacity: 0,
    waitlist: false,
    opensAt: '',
    closesAt: '',
    fields: { rollNumber: false, phone: false, department: false, year: false, teamName: false },
    instructions: '',
  },
  status: 'draft',
  featured: false,
};

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

export default function EventEditor() {
  const { id } = useParams();
  const isNew = !id || id === 'new';
  const navigate = useNavigate();
  const planets = useApi<{ items: Planet[] }>('/api/admin/planets');
  const [form, setForm] = useState<EventInput>(EMPTY);
  const [slugTouched, setSlugTouched] = useState(false);
  const [loading, setLoading] = useState(!isNew);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  useEffect(() => {
    if (isNew) {
      setForm((current) => ({ ...current, planetId: current.planetId || planets.data?.items[0]?.id || '' }));
      return;
    }
    let active = true;
    setLoading(true);
    api<{ event: AdminEvent }>(`/api/admin/events/${id}`)
      .then(({ event }) => {
        if (!active) return;
        const { id: _id, createdAt: _created, updatedAt: _updated, counts: _counts, ...input } = event;
        setForm(input);
        setSlugTouched(true);
        setLoadError(null);
      })
      .catch((err: unknown) => {
        if (active) setLoadError(errorMessage(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, isNew, planets.data]);

  const set = <K extends keyof EventInput>(key: K, value: EventInput[K]) => setForm((current) => ({ ...current, [key]: value }));
  const setRegistration = <K extends keyof EventInput['registration']>(key: K, value: EventInput['registration'][K]) =>
    setForm((current) => ({ ...current, registration: { ...current.registration, [key]: value } }));
  const setReveal = (key: keyof RevealFlags, value: boolean) => setForm((current) => ({ ...current, reveal: { ...current.reveal, [key]: value } }));
  const issue = (key: string) => error?.issueFor(key);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api<{ event: AdminEvent }>(isNew ? '/api/admin/events' : `/api/admin/events/${id}`, {
        method: isNew ? 'POST' : 'PUT',
        body: JSON.stringify(form),
      });
      toast.success(isNew ? 'Event created' : 'Event saved');
      navigate('/admin/events');
    } catch (err) {
      if (err instanceof ApiError) setError(err);
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Skeleton className="h-96 w-full" />;
  if (loadError) return <p className="text-sm text-g-red-dark">{loadError}</p>;

  const scheduled = form.revealAt !== '' && Date.parse(form.revealAt) > Date.now();
  const publicState = (shown: boolean) => (shown || scheduled ? 'Revealed' : 'Classified');

  return (
    <form onSubmit={(event) => void save(event)} className="grid max-w-4xl gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Button asChild variant="ghost" size="sm" className="mb-2">
            <Link to="/admin/events">
              <ArrowLeft /> Events
            </Link>
          </Button>
          <h1 className="font-display text-3xl font-bold">{isNew ? 'New event' : form.name}</h1>
        </div>
        <div className="flex gap-2">
          {!isNew && (
            <Button asChild type="button" variant="outline" size="sm">
              <Link to={`/events/${form.slug}`} target="_blank">
                <Eye /> Public page
              </Link>
            </Button>
          )}
          <Button type="submit" size="sm" disabled={saving}>
            {saving ? 'Saving…' : 'Save event'}
          </Button>
        </div>
      </div>

      {error && <p className="rounded-xl border border-g-red/30 bg-g-red-soft p-3 text-sm text-g-red-dark">{error.message}</p>}

      <Tabs defaultValue="basics">
        <TabsList>
          <TabsTrigger value="basics">Basics</TabsTrigger>
          <TabsTrigger value="reveal">Reveal</TabsTrigger>
          <TabsTrigger value="registration">Registration</TabsTrigger>
          <TabsTrigger value="poster">Poster</TabsTrigger>
        </TabsList>

        <TabsContent value="basics" className="grid gap-4">
          <Card>
            <CardContent className="grid gap-4 pt-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Name" htmlFor="ev-name" error={issue('name')}>
                  <Input
                    id="ev-name"
                    value={form.name}
                    onChange={(event) => {
                      const name = event.target.value;
                      setForm((current) => ({ ...current, name, slug: slugTouched ? current.slug : slugify(name) }));
                    }}
                    required
                    maxLength={100}
                  />
                </Field>
                <Field label="URL slug" htmlFor="ev-slug" hint="Lowercase letters, numbers and hyphens." error={issue('slug')}>
                  <Input
                    id="ev-slug"
                    value={form.slug}
                    onChange={(event) => {
                      setSlugTouched(true);
                      set('slug', event.target.value);
                    }}
                    required
                    pattern="[a-z0-9]+(-[a-z0-9]+)*"
                    maxLength={64}
                  />
                </Field>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Category" htmlFor="ev-category" error={issue('category')}>
                  <Input id="ev-category" value={form.category} onChange={(event) => set('category', event.target.value)} required maxLength={40} />
                </Field>
                <Field label="Planet" error={issue('planetId')}>
                  <Select value={form.planetId} onValueChange={(value) => set('planetId', value)}>
                    <SelectTrigger aria-label="Planet">
                      <SelectValue placeholder="Choose a planet" />
                    </SelectTrigger>
                    <SelectContent>
                      {(planets.data?.items ?? []).map((planet) => (
                        <SelectItem key={planet.id} value={planet.id}>
                          {planet.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Status" error={issue('status')}>
                  <Select value={form.status} onValueChange={(value) => set('status', value as EventInput['status'])}>
                    <SelectTrigger aria-label="Status">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="draft">Draft (hidden)</SelectItem>
                      <SelectItem value="published">Published</SelectItem>
                      <SelectItem value="archived">Archived</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
              </div>

              <Field label="Tagline" htmlFor="ev-tagline" error={issue('tagline')}>
                <Input id="ev-tagline" value={form.tagline} onChange={(event) => set('tagline', event.target.value)} maxLength={160} />
              </Field>

              <Field label="Description" htmlFor="ev-description" error={issue('description')}>
                <Textarea id="ev-description" value={form.description} onChange={(event) => set('description', event.target.value)} rows={6} maxLength={4000} />
              </Field>

              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Date" htmlFor="ev-date" error={issue('date')}>
                  <Input id="ev-date" type="date" value={form.date} onChange={(event) => set('date', event.target.value)} required />
                </Field>
                <Field label="Start time" htmlFor="ev-start" error={issue('startTime')}>
                  <Input id="ev-start" type="time" value={form.startTime} onChange={(event) => set('startTime', event.target.value)} required />
                </Field>
                <Field label="End time" htmlFor="ev-end" error={issue('endTime')}>
                  <Input id="ev-end" type="time" value={form.endTime} onChange={(event) => set('endTime', event.target.value)} required />
                </Field>
              </div>

              <Field label="Venue" htmlFor="ev-venue" error={issue('venue')}>
                <Input id="ev-venue" value={form.venue} onChange={(event) => set('venue', event.target.value)} maxLength={160} />
              </Field>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Official page link" htmlFor="ev-link" hint="Optional. Shown to visitors once the details are revealed." error={issue('link')}>
                  <Input id="ev-link" type="url" value={form.link ?? ''} onChange={(event) => set('link', event.target.value)} placeholder="https://" maxLength={300} />
                </Field>
                <Field label="Link label" htmlFor="ev-link-label" error={issue('linkLabel')}>
                  <Input id="ev-link-label" value={form.linkLabel ?? ''} onChange={(event) => set('linkLabel', event.target.value)} maxLength={40} />
                </Field>
              </div>

              <Toggle
                label="Featured"
                hint="Highlight this event on the home page."
                checked={form.featured}
                onChange={(value) => set('featured', value)}
              />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="reveal" className="grid gap-4">
          <Card>
            <CardHeader>
              <CardTitle>What the public can see</CardTitle>
              <p className="text-sm text-muted">
                The name is always public. Switch on only what you are ready to announce. Registration cannot open until the date is revealed.
              </p>
            </CardHeader>
            <CardContent className="grid gap-4">
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="outline" onClick={() => set('reveal', { tagline: true, date: true, time: true, venue: true, description: true, poster: true })}>
                  Reveal everything
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => set('reveal', { tagline: false, date: false, time: false, venue: false, description: false, poster: false })}>
                  Hide everything
                </Button>
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                {REVEAL_FIELDS.map(([key, label, hint]) => (
                  <Toggle key={key} label={label} hint={hint} checked={form.reveal[key]} onChange={(value) => setReveal(key, value)} />
                ))}
              </div>

              <Field
                label="Auto-reveal at (IST)"
                htmlFor="ev-reveal-at"
                hint="Optional. At this moment everything still hidden is revealed, with no one touching the site."
                error={issue('revealAt')}
              >
                <div className="flex flex-wrap gap-2">
                  <Input
                    id="ev-reveal-at"
                    type="datetime-local"
                    className="max-w-xs"
                    value={toLocalInput(form.revealAt)}
                    onChange={(event) => set('revealAt', fromLocalInput(event.target.value))}
                  />
                  {form.revealAt && (
                    <Button type="button" variant="ghost" size="sm" onClick={() => set('revealAt', '')}>
                      Clear
                    </Button>
                  )}
                </div>
              </Field>

              <div className="grid gap-2 rounded-2xl border border-line bg-panel-2 p-4">
                <p className="eyebrow">Right now</p>
                <ul className="grid gap-1.5 text-sm sm:grid-cols-2">
                  <li className="flex items-center gap-2">
                    <Eye className="size-4 text-g-green-dark" /> Name: public
                  </li>
                  {REVEAL_FIELDS.map(([key, label]) => (
                    <li key={key} className="flex items-center gap-2">
                      {form.reveal[key] || scheduled ? <Eye className="size-4 text-g-green-dark" /> : <Lock className="size-4 text-g-yellow-dark" />}
                      {label}: {publicState(form.reveal[key]).toLowerCase()}
                    </li>
                  ))}
                </ul>
                {scheduled && <p className="text-xs text-muted">Hidden fields are revealed automatically at {formatDateTime(form.revealAt)}.</p>}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="registration" className="grid gap-4">
          <Card>
            <CardContent className="grid gap-4 pt-5">
              <Toggle
                label="Registration open"
                hint="Students can reserve a seat once the date is revealed."
                checked={form.registration.enabled}
                onChange={(value) => setRegistration('enabled', value)}
              />
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Capacity" htmlFor="ev-capacity" hint="0 means unlimited." error={issue('registration.capacity')}>
                  <Input
                    id="ev-capacity"
                    type="number"
                    min={0}
                    max={100000}
                    value={form.registration.capacity}
                    onChange={(event) => setRegistration('capacity', Number(event.target.value) || 0)}
                    disabled={!form.registration.enabled}
                  />
                </Field>
                <div className="self-end">
                  <Toggle
                    label="Waitlist"
                    hint="Keep accepting sign-ups after the capacity is reached."
                    checked={form.registration.waitlist}
                    onChange={(value) => setRegistration('waitlist', value)}
                    disabled={!form.registration.enabled}
                  />
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Opens at (IST)" htmlFor="ev-opens" error={issue('registration.opensAt')}>
                  <Input
                    id="ev-opens"
                    type="datetime-local"
                    value={toLocalInput(form.registration.opensAt)}
                    onChange={(event) => setRegistration('opensAt', fromLocalInput(event.target.value))}
                    disabled={!form.registration.enabled}
                  />
                </Field>
                <Field label="Closes at (IST)" htmlFor="ev-closes" error={issue('registration.closesAt')}>
                  <Input
                    id="ev-closes"
                    type="datetime-local"
                    value={toLocalInput(form.registration.closesAt)}
                    onChange={(event) => setRegistration('closesAt', fromLocalInput(event.target.value))}
                    disabled={!form.registration.enabled}
                  />
                </Field>
              </div>
              <div className="grid gap-2">
                <p className="eyebrow">Required fields</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {REGISTRATION_FIELDS.map(([key, label]) => (
                    <Toggle
                      key={key}
                      label={label}
                      checked={form.registration.fields[key]}
                      onChange={(value) => setRegistration('fields', { ...form.registration.fields, [key]: value })}
                      disabled={!form.registration.enabled}
                    />
                  ))}
                </div>
              </div>
              <Field label="Instructions" htmlFor="ev-instructions" hint="Shown above the form." error={issue('registration.instructions')}>
                <Textarea
                  id="ev-instructions"
                  value={form.registration.instructions}
                  onChange={(event) => setRegistration('instructions', event.target.value)}
                  maxLength={500}
                  disabled={!form.registration.enabled}
                />
              </Field>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="poster">
          <Card>
            <CardContent className="pt-5">
              <ImageField kind="poster" label="Event poster" value={form.poster} onChange={(path) => set('poster', path)} />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </form>
  );
}
