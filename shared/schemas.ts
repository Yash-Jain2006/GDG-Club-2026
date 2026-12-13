import { z } from 'zod';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_TIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/;

export const isoDate = z
  .string()
  .regex(DATE_RE, 'Use YYYY-MM-DD')
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  }, 'That date does not exist');

export const clockTime = z.string().regex(TIME_RE, 'Use HH:MM');
export const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use #RRGGBB');
export const slug = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use lowercase letters, numbers and single hyphens');
export const optionalUrl = z.union([z.literal(''), z.url().max(300)]);
const optionalHttpUrl = z.union([
  z.literal(''),
  z
    .url()
    .max(300)
    .refine((value) => /^https?:\/\//i.test(value), 'Use an http or https link'),
]);
export const optionalEmail = z.union([z.literal(''), z.email().max(160)]);
export const optionalDateTime = z.union([
  z.literal(''),
  z
    .string()
    .regex(DATE_TIME_RE, 'Use an ISO date and time with a time zone')
    .refine((value) => Number.isFinite(Date.parse(value)), 'That date and time is not valid'),
]);
export const uploadPath = z.union([
  z.literal(''),
  z
    .string()
    .max(300)
    .regex(/^\/uploads\/(poster|team|gallery|planet|logo)\/[0-9a-f-]+\.(png|jpg|webp)$/, 'Upload an image first'),
]);
export const uploadKind = z.enum(['poster', 'team', 'gallery', 'planet', 'logo']);

export const revealFlagsSchema = z.object({
  tagline: z.boolean(),
  date: z.boolean(),
  time: z.boolean(),
  venue: z.boolean(),
  description: z.boolean(),
  poster: z.boolean(),
});

export const registrationFieldsSchema = z.object({
  rollNumber: z.boolean(),
  phone: z.boolean(),
  department: z.boolean(),
  year: z.boolean(),
  teamName: z.boolean(),
});

export const registrationConfigSchema = z.object({
  enabled: z.boolean(),
  capacity: z.number().int().min(0).max(100000),
  waitlist: z.boolean(),
  opensAt: optionalDateTime,
  closesAt: optionalDateTime,
  fields: registrationFieldsSchema,
  instructions: z.string().max(500),
});

export const eventSchema = z.object({
  id: slug,
  slug,
  name: z.string().trim().min(1).max(100),
  tagline: z.string().max(160),
  description: z.string().max(4000),
  category: z.string().trim().min(1).max(40),
  date: isoDate,
  startTime: clockTime,
  endTime: clockTime,
  venue: z.string().max(160),
  planetId: slug,
  poster: uploadPath,
  link: optionalHttpUrl.default(''),
  linkLabel: z.string().max(40).default(''),
  reveal: revealFlagsSchema,
  revealAt: optionalDateTime,
  registration: registrationConfigSchema,
  status: z.enum(['draft', 'published', 'archived']),
  featured: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export const eventInputSchema = eventSchema.omit({ id: true, createdAt: true, updatedAt: true });

export const planetSchema = z.object({
  id: slug,
  name: z.string().trim().min(1).max(40),
  tagline: z.string().max(120),
  color: hexColor,
  accent: hexColor,
  size: z.number().min(0.5).max(2),
  orbit: z.number().int().min(1).max(8),
  texture: z.enum(['rocky', 'gas', 'ice', 'lava', 'ocean', 'circuit']),
  illustration: uploadPath,
  visible: z.boolean(),
});
export const planetInputSchema = planetSchema.omit({ id: true });

export const teamMemberSchema = z.object({
  id: slug,
  name: z.string().trim().min(1).max(80),
  role: z.string().trim().min(1).max(80),
  department: z.string().max(80),
  year: z.string().max(20),
  bio: z.string().max(600),
  photo: uploadPath,
  linkedin: optionalUrl,
  github: optionalUrl,
  instagram: optionalUrl,
  email: optionalEmail,
  order: z.number().int().min(0).max(9999),
  visible: z.boolean(),
});
export const teamMemberInputSchema = teamMemberSchema.omit({ id: true });

export const announcementSchema = z.object({
  id: slug,
  title: z.string().trim().min(1).max(140),
  body: z.string().max(1500),
  link: optionalUrl,
  linkLabel: z.string().max(40),
  pinned: z.boolean(),
  publishedAt: z.string().min(1).max(40),
  expiresAt: optionalDateTime,
  visible: z.boolean(),
});
export const announcementInputSchema = announcementSchema.omit({ id: true });

export const galleryItemSchema = z.object({
  id: slug,
  title: z.string().trim().min(1).max(120),
  caption: z.string().max(300),
  image: uploadPath.refine((value) => value !== '', 'Upload an image first'),
  eventId: z.union([z.literal(''), slug]),
  takenAt: z.union([z.literal(''), isoDate]),
  order: z.number().int().min(0).max(9999),
  visible: z.boolean(),
});
export const galleryItemInputSchema = galleryItemSchema.omit({ id: true });

export const settingsSchema = z.object({
  id: z.literal('settings').default('settings'),
  clubName: z.string().trim().min(1).max(80),
  shortName: z.string().trim().min(1).max(40),
  campus: z.string().trim().min(1).max(80),
  tagline: z.string().max(160),
  heroTitle: z.string().max(140),
  heroSubtitle: z.string().max(400),
  about: z.string().max(3000),
  logo: uploadPath,
  contactEmail: optionalEmail,
  joinLink: optionalUrl,
  socials: z.array(z.object({ label: z.string().trim().min(1).max(30), url: z.url().max(300) })).max(10),
  showTeam: z.boolean(),
  showGallery: z.boolean(),
  showAnnouncements: z.boolean(),
  maintenanceMode: z.boolean(),
  footerNote: z.string().max(200),
});

export const settingsInputSchema = settingsSchema.omit({ id: true });

export const registrationInputSchema = z.object({
  eventId: slug,
  fullName: z.string().trim().min(2).max(100),
  email: z.email().max(160).transform((value) => value.toLowerCase()),
  rollNumber: z.string().trim().max(40).default(''),
  phone: z.string().trim().max(20).default(''),
  department: z.string().trim().max(80).default(''),
  year: z.string().trim().max(20).default(''),
  teamName: z.string().trim().max(80).default(''),
  website: z.string().max(200).optional(),
});

export const tokenSchema = z.string().trim().min(20).max(200);
export const tokenBodySchema = z.object({ token: tokenSchema });
export const publicIdSchema = z.string().trim().regex(/^TV-\d{4}-[A-Z0-9]{6}$/, 'That is not a registration ID');
export const adminIdSchema = z.coerce.number().int().positive();
export const lookupSchema = z.object({ email: z.email().max(160).transform((value) => value.toLowerCase()) });

export const loginSchema = z.object({
  email: z.string().trim().min(3).max(160).transform((value) => value.toLowerCase()),
  password: z.string().min(1).max(200),
});

export const adminCreateSchema = z.object({
  email: z.email().max(160).transform((value) => value.toLowerCase()),
  name: z.string().trim().min(1).max(80),
  password: z.string().min(12).max(200),
  role: z.enum(['admin', 'organizer']),
});

export const adminUpdateSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  role: z.enum(['admin', 'organizer']).optional(),
  active: z.boolean().optional(),
  password: z.string().min(12).max(200).optional(),
});

export const checkInSchema = z.object({
  code: z.string().trim().min(4).max(200),
  eventId: z.union([z.literal(''), slug]).default(''),
  note: z.string().trim().max(200).default(''),
});

export const idParamSchema = z.object({ id: slug });
export const slugParamSchema = z.object({ slug });
export const resourceParamSchema = z.object({ resource: z.enum(['team', 'announcements', 'gallery', 'planets']) });
export const eventRegistrationsQuerySchema = z.object({
  status: z.enum(['all', 'confirmed', 'waitlisted', 'cancelled', 'expired']).default('all'),
  q: z.string().trim().max(120).default(''),
  limit: z.coerce.number().int().min(1).max(500).default(100),
  offset: z.coerce.number().int().min(0).default(0),
});

export type RevealFlags = z.infer<typeof revealFlagsSchema>;
export type RegistrationFields = z.infer<typeof registrationFieldsSchema>;
export type RegistrationConfig = z.infer<typeof registrationConfigSchema>;
export type EventItem = z.infer<typeof eventSchema>;
export type EventInput = z.infer<typeof eventInputSchema>;
export type Planet = z.infer<typeof planetSchema>;
export type TeamMember = z.infer<typeof teamMemberSchema>;
export type Announcement = z.infer<typeof announcementSchema>;
export type GalleryItem = z.infer<typeof galleryItemSchema>;
export type Settings = z.infer<typeof settingsSchema>;
export type SettingsInput = z.infer<typeof settingsInputSchema>;
export type UploadKind = z.infer<typeof uploadKind>;
export type RegistrationInput = z.infer<typeof registrationInputSchema>;
export type AdminRole = 'admin' | 'organizer';
export type RegistrationStatus = 'confirmed' | 'waitlisted' | 'cancelled' | 'expired';
export type RegistrationState = 'disabled' | 'upcoming' | 'open' | 'full' | 'closed';
export type EventPhase = 'upcoming' | 'live' | 'past';

export interface PublicRegistration {
  enabled: boolean;
  state: RegistrationState;
  spotsLeft: number | null;
  waitlist: boolean;
  fields: RegistrationFields;
  instructions: string;
  opensAt: string;
  closesAt: string;
}

export interface PublicEvent {
  id: string;
  slug: string;
  name: string;
  category: string;
  featured: boolean;
  planetId: string;
  reveal: RevealFlags;
  phase: EventPhase;
  tagline?: string;
  date?: string;
  startTime?: string;
  endTime?: string;
  venue?: string;
  description?: string;
  poster?: string;
  link?: string;
  linkLabel?: string;
  startIso?: string;
  endIso?: string;
  revealAt?: string;
  registration: PublicRegistration;
}

export interface AdminUser {
  id: number;
  email: string;
  name: string;
  role: AdminRole;
}

export interface PassView {
  registration: {
    publicId: string;
    fullName: string;
    email: string;
    status: RegistrationStatus;
    emailVerified: boolean;
    createdAt: string;
    waitlistPosition: number | null;
  };
  event: PublicEvent | null;
  ticket: { code: string; qrDataUrl: string; issuedAt: string } | null;
  attendance: { checkedInAt: string } | null;
}

export interface BootstrapData {
  serverTime: string;
  settings: Settings;
  planets: Planet[];
  events: PublicEvent[];
  team: TeamMember[];
  gallery: GalleryItem[];
  announcements: Announcement[];
}

export interface EventCountsView {
  confirmed: number;
  waitlisted: number;
  checkedIn: number;
}

export interface AdminEvent extends EventItem {
  counts: EventCountsView;
}

export interface AdminRegistration {
  publicId: string;
  eventId: string;
  fullName: string;
  email: string;
  rollNumber: string;
  phone: string;
  department: string;
  year: string;
  teamName: string;
  status: RegistrationStatus;
  emailVerified: boolean;
  createdAt: string;
  updatedAt: string;
  verifiedAt: string | null;
  cancelledAt: string | null;
  ticketCode: string | null;
  checkedInAt: string | null;
}

export interface AdminAccount extends AdminUser {
  active: boolean;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface OverviewEvent {
  id: string;
  name: string;
  slug: string;
  status: EventItem['status'];
  phase: EventPhase;
  registrationEnabled: boolean;
  capacity: number;
  waitlist: boolean;
  classified: boolean;
  counts: EventCountsView;
}

export interface OverviewData {
  counts: {
    events: number;
    published: number;
    classified: number;
    team: number;
    gallery: number;
    announcements: number;
    confirmed: number;
    waitlisted: number;
    checkedIn: number;
  };
  events: OverviewEvent[];
  recent: { publicId: string; fullName: string; eventId: string; status: RegistrationStatus; createdAt: string }[];
}

export interface CheckInResult {
  publicId: string;
  fullName: string;
  email: string;
  eventId: string;
  checkedInAt: string;
}

export interface OutboxMessage {
  id: string;
  to: string;
  subject: string;
  text: string;
  sentAt: string;
}
