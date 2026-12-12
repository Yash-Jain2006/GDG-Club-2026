import { Navigate, useParams } from 'react-router-dom';
import { ResourceManager, type ResourceConfig } from '@/components/ResourceManager';
import { Badge } from '@/components/ui/badge';

const visible = (item: Record<string, unknown>) =>
  item.visible ? <Badge variant="green">Visible</Badge> : <Badge variant="muted">Hidden</Badge>;

const swatch = (item: Record<string, unknown>) => (
  <span className="inline-flex items-center gap-2">
    <span className="size-4 rounded-full border border-line" style={{ backgroundColor: String(item.color ?? '#4285f4') }} />
    {String(item.color ?? '')}
  </span>
);

const today = () => new Date().toISOString().slice(0, 10);

const RESOURCES: Record<string, ResourceConfig> = {
  team: {
    resource: 'team',
    title: 'Team',
    singular: 'member',
    description: 'People shown on the public team page. Order controls who appears first.',
    imageKind: 'team',
    defaults: { name: '', role: '', department: '', year: '', bio: '', photo: '', linkedin: '', github: '', instagram: '', email: '', order: 1, visible: true },
    fields: [
      { key: 'name', label: 'Name', type: 'text' },
      { key: 'role', label: 'Role', type: 'text' },
      { key: 'department', label: 'Department', type: 'text' },
      { key: 'year', label: 'Year', type: 'text' },
      { key: 'bio', label: 'Bio', type: 'textarea' },
      { key: 'photo', label: 'Photo', type: 'image' },
      { key: 'linkedin', label: 'LinkedIn URL', type: 'url' },
      { key: 'github', label: 'GitHub URL', type: 'url' },
      { key: 'instagram', label: 'Instagram URL', type: 'url' },
      { key: 'email', label: 'Email', type: 'email' },
      { key: 'order', label: 'Order', type: 'number' },
      { key: 'visible', label: 'Visible', type: 'boolean', hint: 'Hidden members stay in the list but not on the site.' },
    ],
    columns: [{ key: 'name', label: 'Name' }, { key: 'role', label: 'Role' }, { key: 'order', label: 'Order' }, { key: 'visible', label: 'Visibility', render: visible }],
  },
  announcements: {
    resource: 'announcements',
    title: 'Announcements',
    singular: 'announcement',
    description: 'Short notices on the bulletin board. Pinned ones show first.',
    defaults: { title: '', body: '', link: '', linkLabel: '', pinned: false, publishedAt: today(), expiresAt: '', visible: true },
    fields: [
      { key: 'title', label: 'Title', type: 'text' },
      { key: 'body', label: 'Body', type: 'textarea' },
      { key: 'link', label: 'Link URL', type: 'url' },
      { key: 'linkLabel', label: 'Link label', type: 'text' },
      { key: 'pinned', label: 'Pinned', type: 'boolean' },
      { key: 'publishedAt', label: 'Published on', type: 'date' },
      { key: 'expiresAt', label: 'Expires at', type: 'text', hint: 'Optional, as an ISO date and time such as 2027-02-01T18:00:00+05:30.' },
      { key: 'visible', label: 'Visible', type: 'boolean' },
    ],
    columns: [
      { key: 'title', label: 'Title' },
      { key: 'publishedAt', label: 'Published' },
      { key: 'pinned', label: 'Pinned', render: (item) => (item.pinned ? <Badge>Pinned</Badge> : '—') },
      { key: 'visible', label: 'Visibility', render: visible },
    ],
  },
  gallery: {
    resource: 'gallery',
    title: 'Gallery',
    singular: 'photo',
    description: 'Photos from past events.',
    imageKind: 'gallery',
    defaults: { title: '', caption: '', image: '', eventId: '', takenAt: '', order: 1, visible: true },
    fields: [
      { key: 'title', label: 'Title', type: 'text' },
      { key: 'caption', label: 'Caption', type: 'textarea' },
      { key: 'image', label: 'Photo', type: 'image' },
      { key: 'eventId', label: 'Event', type: 'select', optionsFrom: 'events', allowEmpty: true },
      { key: 'takenAt', label: 'Taken on', type: 'date' },
      { key: 'order', label: 'Order', type: 'number' },
      { key: 'visible', label: 'Visible', type: 'boolean' },
    ],
    columns: [
      {
        key: 'image',
        label: 'Photo',
        render: (item) =>
          item.image ? <img src={String(item.image)} alt="" className="size-12 rounded-lg border border-line object-cover" /> : <span className="text-muted">—</span>,
      },
      { key: 'title', label: 'Title' },
      { key: 'takenAt', label: 'Taken' },
      { key: 'order', label: 'Order' },
      { key: 'visible', label: 'Visibility', render: visible },
    ],
  },
  planets: {
    resource: 'planets',
    title: 'Planets',
    singular: 'planet',
    description: 'The planets on the home page. Each event is assigned to one.',
    imageKind: 'planet',
    defaults: { name: '', tagline: '', color: '#4285f4', accent: '#8ab4f8', size: 1, orbit: 8, texture: 'rocky', illustration: '', visible: true },
    fields: [
      { key: 'name', label: 'Name', type: 'text' },
      { key: 'tagline', label: 'Tagline', type: 'text' },
      { key: 'color', label: 'Main colour', type: 'color' },
      { key: 'accent', label: 'Accent colour', type: 'color' },
      { key: 'size', label: 'Size', type: 'number', step: '0.05', hint: 'Between 0.5 and 2.' },
      { key: 'orbit', label: 'Orbit', type: 'number', hint: '1 is closest to the sun, 8 is farthest.' },
      {
        key: 'texture',
        label: 'Texture',
        type: 'select',
        options: ['rocky', 'gas', 'ice', 'lava', 'ocean', 'circuit'].map((value) => ({ value, label: value })),
      },
      { key: 'illustration', label: 'Illustration', type: 'image', hint: 'Optional. Replaces the generated surface.' },
      { key: 'visible', label: 'Visible', type: 'boolean' },
    ],
    columns: [
      { key: 'name', label: 'Name' },
      { key: 'color', label: 'Colour', render: swatch },
      { key: 'texture', label: 'Texture' },
      { key: 'orbit', label: 'Orbit' },
      { key: 'visible', label: 'Visibility', render: visible },
    ],
  },
};

export default function AdminResources() {
  const { resource = '' } = useParams();
  const config = RESOURCES[resource];
  if (!config) return <Navigate to="/admin" replace />;
  return <ResourceManager key={resource} config={config} />;
}
