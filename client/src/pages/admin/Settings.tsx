import type { Settings, SettingsInput } from '@shared/schemas';
import { Plus, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Field, Toggle } from '@/components/Field';
import { ImageField } from '@/components/ImageField';
import { useSiteData } from '@/components/SiteData';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Textarea } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError, api, errorMessage } from '@/lib/api';
import { useApi } from '@/lib/useApi';

export default function AdminSettings() {
  const { data, loading, error } = useApi<{ settings: Settings }>('/api/admin/settings');
  const { refresh } = useSiteData();
  const [form, setForm] = useState<SettingsInput | null>(null);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<ApiError | null>(null);

  useEffect(() => {
    if (!data) return;
    const { id: _id, ...input } = data.settings;
    setForm(input);
  }, [data]);

  if (loading || !form) return <Skeleton className="h-96 w-full" />;
  if (error) return <p className="text-sm text-g-red-dark">{error}</p>;

  const set = <K extends keyof SettingsInput>(key: K, value: SettingsInput[K]) =>
    setForm((current) => (current ? { ...current, [key]: value } : current));
  const issue = (key: string) => failure?.issueFor(key);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setFailure(null);
    try {
      await api('/api/admin/settings', { method: 'PUT', body: JSON.stringify(form) });
      toast.success('Settings saved');
      await refresh();
    } catch (err) {
      if (err instanceof ApiError) setFailure(err);
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={(event) => void save(event)} className="grid max-w-4xl gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Site</p>
          <h1 className="font-display text-3xl font-bold">Settings</h1>
        </div>
        <Button type="submit" size="sm" disabled={saving}>
          {saving ? 'Saving…' : 'Save settings'}
        </Button>
      </div>

      {failure && <p className="rounded-xl border border-g-red/30 bg-g-red-soft p-3 text-sm text-g-red-dark">{failure.message}</p>}

      <Card>
        <CardHeader>
          <CardTitle>Identity</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Club name" htmlFor="set-club" error={issue('clubName')}>
              <Input id="set-club" value={form.clubName} onChange={(event) => set('clubName', event.target.value)} required maxLength={80} />
            </Field>
            <Field label="Short name" htmlFor="set-short" error={issue('shortName')}>
              <Input id="set-short" value={form.shortName} onChange={(event) => set('shortName', event.target.value)} required maxLength={40} />
            </Field>
            <Field label="Campus" htmlFor="set-campus" error={issue('campus')}>
              <Input id="set-campus" value={form.campus} onChange={(event) => set('campus', event.target.value)} required maxLength={80} />
            </Field>
          </div>
          <Field label="Tagline" htmlFor="set-tagline" error={issue('tagline')}>
            <Input id="set-tagline" value={form.tagline} onChange={(event) => set('tagline', event.target.value)} maxLength={160} />
          </Field>
          <ImageField kind="logo" label="Logo" value={form.logo} onChange={(path) => set('logo', path)} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Home page</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <Field label="Hero title" htmlFor="set-hero" error={issue('heroTitle')}>
            <Input id="set-hero" value={form.heroTitle} onChange={(event) => set('heroTitle', event.target.value)} maxLength={140} />
          </Field>
          <Field label="Hero subtitle" htmlFor="set-sub" error={issue('heroSubtitle')}>
            <Textarea id="set-sub" value={form.heroSubtitle} onChange={(event) => set('heroSubtitle', event.target.value)} maxLength={400} />
          </Field>
          <Field label="About" htmlFor="set-about" error={issue('about')}>
            <Textarea id="set-about" value={form.about} onChange={(event) => set('about', event.target.value)} rows={6} maxLength={3000} />
          </Field>
          <Field label="Footer note" htmlFor="set-footer" error={issue('footerNote')}>
            <Input id="set-footer" value={form.footerNote} onChange={(event) => set('footerNote', event.target.value)} maxLength={200} />
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Sections</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-2 sm:grid-cols-2">
          <Toggle label="Show team page" checked={form.showTeam} onChange={(value) => set('showTeam', value)} />
          <Toggle label="Show gallery page" checked={form.showGallery} onChange={(value) => set('showGallery', value)} />
          <Toggle label="Show announcements" checked={form.showAnnouncements} onChange={(value) => set('showAnnouncements', value)} />
          <Toggle label="Maintenance mode" hint="Visitors see a holding page. Pass links still work." checked={form.maintenanceMode} onChange={(value) => set('maintenanceMode', value)} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Contact and links</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Contact email" htmlFor="set-email" error={issue('contactEmail')}>
              <Input id="set-email" type="email" value={form.contactEmail} onChange={(event) => set('contactEmail', event.target.value)} maxLength={160} />
            </Field>
            <Field label="Join link" htmlFor="set-join" error={issue('joinLink')}>
              <Input id="set-join" type="url" value={form.joinLink} onChange={(event) => set('joinLink', event.target.value)} maxLength={300} />
            </Field>
          </div>
          <div className="grid gap-2">
            <span className="eyebrow">Social links</span>
            {form.socials.map((social, index) => (
              <div key={index} className="flex flex-wrap gap-2">
                <Input
                  className="max-w-40"
                  value={social.label}
                  placeholder="Label"
                  aria-label={`Social label ${index + 1}`}
                  onChange={(event) =>
                    set('socials', form.socials.map((item, position) => (position === index ? { ...item, label: event.target.value } : item)))
                  }
                />
                <Input
                  className="min-w-48 flex-1"
                  type="url"
                  value={social.url}
                  placeholder="https://"
                  aria-label={`Social URL ${index + 1}`}
                  onChange={(event) =>
                    set('socials', form.socials.map((item, position) => (position === index ? { ...item, url: event.target.value } : item)))
                  }
                />
                <Button type="button" variant="ghost" size="icon" aria-label="Remove link" onClick={() => set('socials', form.socials.filter((_, position) => position !== index))}>
                  <Trash2 />
                </Button>
              </div>
            ))}
            {form.socials.length < 10 && (
              <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={() => set('socials', [...form.socials, { label: '', url: '' }])}>
                <Plus /> Add link
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    </form>
  );
}
