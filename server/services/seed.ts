import type { Announcement, EventItem, Planet, Settings, TeamMember } from '../../shared/schemas.js';

const stamp = () => new Date().toISOString();

const baseRegistration = {
  enabled: false,
  capacity: 0,
  waitlist: false,
  opensAt: '',
  closesAt: '',
  fields: { rollNumber: false, phone: false, department: false, year: false, teamName: false },
  instructions: '',
};

export const seedEvents = (): EventItem[] => [
  {
    id: 'llm',
    slug: 'llm',
    name: 'LLM Behind the Scenes',
    tagline: 'It speaks your language.',
    description:
      'What large language models actually are, how to prompt them well, and how to build a first app on top of one.',
    category: 'Workshop',
    date: '2026-12-06',
    startTime: '11:00',
    endTime: '13:00',
    venue: 'Auditorium, Medicaps University',
    planetId: 'mercury',
    poster: '/events/llm-behind-the-scenes.jpg',
    link: 'https://gdg.community.dev/events/details/google-gdg-on-campus-medi-caps-university-indore-india-presents-llm-behind-the-scenes/',
    linkLabel: 'GDG Community page',
    reveal: { tagline: true, date: true, time: true, venue: true, description: true, poster: true },
    revealAt: '',
    registration: { ...baseRegistration },
    status: 'published',
    featured: false,
    createdAt: stamp(),
    updatedAt: stamp(),
  },
  {
    id: 'mentor-session',
    slug: 'mentor-session',
    name: 'Mentor Session',
    tagline: 'Bring your questions.',
    description:
      'Small-group mentoring on projects, internships and what to learn next. Come with questions and whatever you are building.',
    category: 'Mentorship',
    date: '2027-01-30',
    startTime: '11:00',
    endTime: '13:00',
    venue: 'Seminar Hall, Medicaps University',
    planetId: 'venus',
    poster: '',
    link: '',
    linkLabel: '',
    reveal: { tagline: false, date: false, time: false, venue: false, description: false, poster: false },
    revealAt: '2027-01-20T18:00:00+05:30',
    registration: {
      ...baseRegistration,
      enabled: true,
      capacity: 60,
      waitlist: true,
      fields: { rollNumber: true, phone: false, department: true, year: true, teamName: false },
      instructions: 'Bring a notebook and one question you want answered.',
    },
    status: 'published',
    featured: true,
    createdAt: stamp(),
    updatedAt: stamp(),
  },
  {
    id: 'hackathon',
    slug: 'hackathon',
    name: 'Hackathon',
    tagline: 'One day. One theme. Build.',
    description:
      'A full-day build sprint. Teams of up to four, a theme announced at the start, demos at the end.',
    category: 'Hackathon',
    date: '2027-02-13',
    startTime: '09:00',
    endTime: '18:00',
    venue: 'Main Block, Medicaps University',
    planetId: 'earth',
    poster: '',
    link: '',
    linkLabel: '',
    reveal: { tagline: false, date: false, time: false, venue: false, description: false, poster: false },
    revealAt: '2027-02-05T18:00:00+05:30',
    registration: {
      ...baseRegistration,
      enabled: true,
      capacity: 200,
      waitlist: true,
      fields: { rollNumber: true, phone: true, department: true, year: true, teamName: true },
      instructions: 'One registration per team lead. Bring a laptop and a charger.',
    },
    status: 'published',
    featured: true,
    createdAt: stamp(),
    updatedAt: stamp(),
  },
];

export const seedPlanets = (): Planet[] => [
  { id: 'mercury', name: 'Mercury', tagline: 'Small, grey and closest to the sun', color: '#9a958c', accent: '#c9c4ba', size: 0.8, orbit: 1, texture: 'rocky', illustration: '', visible: true },
  { id: 'venus', name: 'Venus', tagline: 'A world hidden under yellow cloud', color: '#e3c78c', accent: '#f3e3b8', size: 1.04, orbit: 2, texture: 'gas', illustration: '', visible: true },
  { id: 'earth', name: 'Earth', tagline: 'Blue oceans, white cloud, home', color: '#3b82d6', accent: '#8fc0ff', size: 1.1, orbit: 3, texture: 'ocean', illustration: '', visible: true },
  { id: 'mars', name: 'Mars', tagline: 'Rust desert under a thin sky', color: '#c1582e', accent: '#e59a6d', size: 0.88, orbit: 4, texture: 'rocky', illustration: '', visible: true },
  { id: 'jupiter', name: 'Jupiter', tagline: 'The largest planet, banded and stormy', color: '#c9a27a', accent: '#ecd9b8', size: 1.9, orbit: 5, texture: 'gas', illustration: '', visible: true },
  { id: 'saturn', name: 'Saturn', tagline: 'Famous for its rings', color: '#d8c38e', accent: '#efe2b8', size: 1.7, orbit: 6, texture: 'gas', illustration: '', visible: true },
  { id: 'uranus', name: 'Uranus', tagline: 'A pale blue giant rolling on its side', color: '#9fdbe6', accent: '#cdf0f4', size: 1.24, orbit: 7, texture: 'ice', illustration: '', visible: true },
  { id: 'neptune', name: 'Neptune', tagline: 'The cold, windy blue at the edge', color: '#3a63d8', accent: '#86a8ff', size: 1.2, orbit: 8, texture: 'ice', illustration: '', visible: true },
];

export const seedTeam = (): TeamMember[] => [
  { id: 'club-lead', name: 'Club Lead', role: 'Lead', department: '', year: '', bio: 'Replace this placeholder with a real team member from the admin dashboard.', photo: '', linkedin: '', github: '', instagram: '', email: '', order: 1, visible: true },
  { id: 'tech-lead', name: 'Tech Lead', role: 'Technology', department: '', year: '', bio: 'Replace this placeholder with a real team member from the admin dashboard.', photo: '', linkedin: '', github: '', instagram: '', email: '', order: 2, visible: true },
  { id: 'design-lead', name: 'Design Lead', role: 'Design', department: '', year: '', bio: 'Replace this placeholder with a real team member from the admin dashboard.', photo: '', linkedin: '', github: '', instagram: '', email: '', order: 3, visible: true },
  { id: 'outreach-lead', name: 'Outreach Lead', role: 'Outreach', department: '', year: '', bio: 'Replace this placeholder with a real team member from the admin dashboard.', photo: '', linkedin: '', github: '', instagram: '', email: '', order: 4, visible: true },
];

export const seedAnnouncements = (): Announcement[] => [
  {
    id: 'welcome-to-techverse',
    title: 'Welcome to GDG on Campus',
    body: 'Every event is a planet. Names are public; dates, venues and details unlock when the countdown ends.',
    link: '',
    linkLabel: '',
    pinned: true,
    publishedAt: stamp(),
    expiresAt: '',
    visible: true,
  },
  {
    id: 'next-drops',
    title: 'The next drops are being prepared',
    body: 'Mentor Session and Hackathon details are still classified. Watch this board.',
    link: '',
    linkLabel: '',
    pinned: false,
    publishedAt: stamp(),
    expiresAt: '',
    visible: true,
  },
];

export const seedSettings = (): Settings[] => [
  {
    id: 'settings',
    clubName: 'GDG on Campus',
    shortName: 'GDG on Campus',
    campus: 'Medicaps University',
    tagline: "Explore what's next",
    heroTitle: 'Every event is a planet. Details drop when the countdown ends.',
    heroSubtitle: 'Pick a planet to see what is coming. Dates, venues and details stay classified until the club unlocks them.',
    about:
      'Google Developer Groups on Campus Medicaps University is a thriving community of tech enthusiasts, driven by a shared passion for technology and innovation. We organize hackathons, collaborative projects, and expert-led technical sessions that bridge the gap between theory and practical application. We provide valuable resources, mentorship, and a collaborative platform for growth.\n\nJoin us to enhance your skills, learn from industry leaders, and contribute to shaping the future of technology.',
    logo: '',
    contactEmail: '',
    joinLink: '',
    socials: [],
    showTeam: true,
    showGallery: true,
    showAnnouncements: true,
    maintenanceMode: false,
    footerNote: 'Built and self-hosted by the club.',
  },
];
