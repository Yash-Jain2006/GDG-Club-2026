import type { TeamMember } from '@shared/schemas';
import { useState } from 'react';
import { useSiteData } from '@/components/SiteData';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

const PLACEHOLDER_IDS = new Set(['club-lead', 'tech-lead', 'design-lead', 'outreach-lead']);

const ROSTER_2026_27: TeamMember[] = [
  { id: 'devanshu-pal', name: 'Devanshu Pal', role: 'Organizer', department: '', year: '', bio: '', photo: '/organizers/devanshu-pal.jpg', linkedin: '', github: '', instagram: '', email: '', order: 1, visible: true },
  { id: 'anoop-verma', name: 'Anoop Verma', role: 'President', department: '', year: '', bio: '', photo: '/organizers/anoop-verma.jpg', linkedin: '', github: '', instagram: '', email: '', order: 2, visible: true },
  { id: 'angel-neema', name: 'Angel Neema', role: 'Vice President', department: '', year: '', bio: '', photo: '/organizers/angel-neema.jpg', linkedin: '', github: '', instagram: '', email: '', order: 3, visible: true },
  { id: 'anirudra-gupta', name: 'Anirudra Gupta', role: 'Secretary', department: '', year: '3rd Year', bio: '', photo: '', linkedin: '', github: '', instagram: '', email: '', order: 4, visible: true },
  { id: 'aditya-rajpoot', name: 'Aditya Rajpoot', role: 'Design & Graphics Head', department: '', year: '3rd Year', bio: '', photo: '', linkedin: '', github: '', instagram: '', email: '', order: 2, visible: true },
  { id: 'yash-jain', name: 'Yash Jain', role: 'Technical Head', department: '', year: '3rd Year', bio: '', photo: '/team/yash-jain.jpg', linkedin: '', github: '', instagram: '', email: '', order: 6, visible: true },
  { id: 'ashwin-kriplani', name: 'Ashwin Kriplani', role: 'Corporate & PR Head', department: '', year: '3rd Year', bio: '', photo: '', linkedin: '', github: '', instagram: '', email: '', order: 7, visible: true },
  { id: 'suryanshi-mourya', name: 'Suryanshi Mourya', role: 'Content & Ideation Head', department: '', year: '3rd Year', bio: '', photo: '/team/suryanshi-mourya.jpg', linkedin: '', github: '', instagram: '', email: '', order: 8, visible: true },
  { id: 'swetabh-tripathy', name: 'Swetabh Tripathy', role: 'Operations & Management Head', department: '', year: '3rd Year', bio: '', photo: '', linkedin: '', github: '', instagram: '', email: '', order: 9, visible: true },
  { id: 'chaitanya-vishwakarma', name: 'Chaitanya Swaroop Vishwakarma', role: 'Operations & Management Co-Head', department: '', year: '2nd Year', bio: '', photo: '/team/chaitanya-vishwakarma.jpg', linkedin: '', github: '', instagram: '', email: '', order: 10, visible: true },
  { id: 'tanishq-agrawal', name: 'Tanishq Agrawal', role: 'Technical Co-Head', department: '', year: '3rd Year', bio: '', photo: '/team/tanishq-agrawal.jpg', linkedin: '', github: '', instagram: '', email: '', order: 11, visible: true },
  { id: 'parth-pare', name: 'Parth Pare', role: 'Content & Ideation Co-Head', department: '', year: '2nd Year', bio: '', photo: '/team/parth-pare.jpg', linkedin: '', github: '', instagram: '', email: '', order: 12, visible: true },
  { id: 'bhuvan-bhaskar-mishra', name: 'Bhuvan Bhaskar Mishra', role: 'Techno Ambassador', department: '', year: '', bio: '', photo: '/team/bhuvan-bhaskar-mishra.jpg', linkedin: '', github: '', instagram: '', email: '', order: 13, visible: true },
  { id: 'janmejay-tiwari', name: 'Janmejay Tiwari', role: 'Web Development Mentor', department: '', year: '2nd Year', bio: '', photo: '', linkedin: '', github: '', instagram: '', email: '', order: 10, visible: true },
  { id: 'yash-joshi', name: 'Yash Joshi', role: 'AI/ML Mentor', department: '', year: '3rd Year', bio: '', photo: '', linkedin: '', github: '', instagram: '', email: '', order: 11, visible: true },
  { id: 'taizun-kaptan', name: 'Taizun Kaptan', role: 'Product Development & Startup Mentor', department: '', year: '3rd Year', bio: '', photo: '', linkedin: '', github: '', instagram: '', email: '', order: 12, visible: true },
  { id: 'pratyush-verma', name: 'Pratyush Verma', role: 'Tech Executive', department: '', year: '2nd Year', bio: '', photo: '', linkedin: '', github: '', instagram: '', email: '', order: 13, visible: true },
  { id: 'tarun-yadav', name: 'Tarun Yadav', role: 'Tech Executive', department: '', year: '2nd Year', bio: '', photo: '', linkedin: '', github: '', instagram: '', email: '', order: 14, visible: true },
  { id: 'atharva-maheshwari', name: 'Atharva Maheshwari', role: 'Tech Executive', department: '', year: '2nd Year', bio: '', photo: '/team/atharva-maheshwari.jpg', linkedin: '', github: '', instagram: '', email: '', order: 15, visible: true },
  { id: 'sparsh-choudhary', name: 'Sparsh Choudhary', role: 'Tech Executive', department: '', year: '3rd Year', bio: '', photo: '', linkedin: '', github: '', instagram: '', email: '', order: 16, visible: true },
  { id: 'utkarsh-kushwaha', name: 'Utkarsh Kushwaha', role: 'Tech Executive', department: '', year: '3rd Year', bio: '', photo: '', linkedin: '', github: '', instagram: '', email: '', order: 17, visible: true },
  { id: 'anushka-singh', name: 'Anushka Singh', role: 'Corporate & PR Executive', department: '', year: '2nd Year', bio: '', photo: '', linkedin: '', github: '', instagram: '', email: '', order: 18, visible: true },
  { id: 'arya-yadav', name: 'Arya Yadav', role: 'Corporate & PR Executive', department: '', year: '3rd Year', bio: '', photo: '', linkedin: '', github: '', instagram: '', email: '', order: 19, visible: true },
  { id: 'meha-yadav', name: 'Meha Yadav', role: 'Corporate & PR Executive', department: '', year: '2nd Year', bio: '', photo: '', linkedin: '', github: '', instagram: '', email: '', order: 20, visible: true },
  { id: 'nilaksh-trivedi', name: 'Nilaksh Trivedi', role: 'Corporate & PR Executive', department: '', year: '2nd Year', bio: '', photo: '', linkedin: '', github: '', instagram: '', email: '', order: 21, visible: true },
  { id: 'piyush-jain', name: 'Piyush Jain', role: 'Operations & Management Executive', department: '', year: '2nd Year', bio: '', photo: '', linkedin: '', github: '', instagram: '', email: '', order: 22, visible: true },
  { id: 'pragya-patidar', name: 'Pragya Patidar', role: 'Operations & Management Executive', department: '', year: '3rd Year', bio: '', photo: '', linkedin: '', github: '', instagram: '', email: '', order: 23, visible: true },
  { id: 'shreyansh-nema', name: 'Shreyansh Nema', role: 'Operations & Management Executive', department: '', year: '2nd Year', bio: '', photo: '', linkedin: '', github: '', instagram: '', email: '', order: 24, visible: true },
  { id: 'aniket-singh', name: 'Aniket Singh', role: 'Design & Graphics Executive', department: '', year: '2nd Year', bio: '', photo: '', linkedin: '', github: '', instagram: '', email: '', order: 25, visible: true },
  { id: 'harshit-rajput', name: 'Harshit Rajput', role: 'Design & Graphics Executive', department: '', year: '3rd Year', bio: '', photo: '', linkedin: '', github: '', instagram: '', email: '', order: 26, visible: true },
  { id: 'aditya-sharma', name: 'Aditya Sharma', role: 'Design & Graphics Executive', department: '', year: '3rd Year', bio: '', photo: '/team/aditya-sharma.jpg', linkedin: '', github: '', instagram: '', email: '', order: 27, visible: true },
  { id: 'tanishk-malviya', name: 'Tanishk Malviya', role: 'Design & Graphics Executive', department: '', year: '3rd Year', bio: '', photo: '', linkedin: '', github: '', instagram: '', email: '', order: 28, visible: true },
  { id: 'adarsh-shukla', name: 'Adarsh Shukla', role: 'Content & Ideation Executive', department: '', year: '2nd Year', bio: '', photo: '', linkedin: '', github: '', instagram: '', email: '', order: 29, visible: true },
  { id: 'riya-srivastava', name: 'Riya Srivastava', role: 'Content & Ideation Executive', department: '', year: '2nd Year', bio: '', photo: '', linkedin: '', github: '', instagram: '', email: '', order: 30, visible: true },
  { id: 'shivam-singh', name: 'Shivam Singh', role: 'Content & Ideation Executive', department: '', year: '2nd Year', bio: '', photo: '', linkedin: '', github: '', instagram: '', email: '', order: 31, visible: true },
  { id: 'disha-chourey', name: 'Disha Chourey', role: 'Content & Ideation Executive', department: '', year: '3rd Year', bio: '', photo: '', linkedin: '', github: '', instagram: '', email: '', order: 32, visible: true },
];

const GROUPS = ['All', 'Heads & Leads', 'Mentors', 'Technical', 'Design & Graphics', 'Corporate & PR', 'Operations', 'Content & Ideation'] as const;

function matchesGroup(role: string, selected: (typeof GROUPS)[number]): boolean {
  switch (selected) {
    case 'All':
      return true;
    case 'Heads & Leads':
      return /organizer|president|secretary|\bhead\b/i.test(role);
    case 'Mentors':
      return /mentor/i.test(role);
    case 'Technical':
      return /tech/i.test(role);
    case 'Design & Graphics':
      return /design|graphics/i.test(role);
    case 'Corporate & PR':
      return /corporate|\bpr\b/i.test(role);
    case 'Operations':
      return /operations|management/i.test(role);
    case 'Content & Ideation':
      return /content|ideation/i.test(role);
  }
}

function toneOf(role: string): string {
  if (/tech|web|ai\/ml/i.test(role)) return 'bg-g-blue-soft text-g-blue-dark ring-g-blue/25';
  if (/design|graphics/i.test(role)) return 'bg-g-red-soft text-g-red-dark ring-g-red/25';
  if (/corporate|pr|operations|management/i.test(role)) return 'bg-g-yellow-soft text-g-yellow-dark ring-g-yellow/25';
  return 'bg-g-green-soft text-g-green-dark ring-g-green/25';
}

export default function Team() {
  const { data } = useSiteData();
  const [group, setGroup] = useState<(typeof GROUPS)[number]>('All');
  if (!data) return null;

  const isSeedPlaceholderOnly = data.team.length > 0 && data.team.every((member) => PLACEHOLDER_IDS.has(member.id));
  const members = data.team.length === 0 || isSeedPlaceholderOnly ? ROSTER_2026_27 : data.team;
  const visibleMembers = members.filter((member) => matchesGroup(member.role, group));

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-bold tracking-tight">Team</h1>
          <p className="mt-2 text-sm text-muted">
            GDG on Campus Medicaps Team 2026-27 · {members.length} members running {data.settings.clubName} at {data.settings.campus}.
          </p>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap gap-2" role="group" aria-label="Filter team by wing">
        {GROUPS.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setGroup(item)}
            aria-pressed={group === item}
            className={cn(
              'h-9 rounded-full border px-4 text-xs font-semibold uppercase tracking-wider transition-colors',
              group === item
                ? 'border-transparent bg-g-blue-soft text-g-blue-dark'
                : 'border-line bg-panel text-muted hover:bg-panel-2 hover:text-paper',
            )}
          >
            {item}
          </button>
        ))}
      </div>

      <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {visibleMembers.map((member) => (
          <article
            key={member.id}
            className="brutal-sm flex flex-col gap-3.5 p-5 transition-transform duration-200 hover:-translate-y-0.5"
          >
            <div className="flex items-center gap-3.5">
              {member.photo ? (
                <img src={member.photo} alt={member.name} className="size-14 shrink-0 rounded-full border border-line object-cover" />
              ) : (
                <span
                  className={cn(
                    'grid size-14 shrink-0 place-items-center rounded-full font-display text-lg font-bold ring-1',
                    toneOf(member.role),
                  )}
                >
                  {member.name
                    .split(' ')
                    .map((part) => part[0])
                    .slice(0, 2)
                    .join('')}
                </span>
              )}
              <div className="min-w-0">
                <h2 className="truncate font-display text-lg font-bold leading-tight">{member.name}</h2>
                <p className="mt-0.5 text-xs font-medium text-muted">{member.role}</p>
                {(member.department || member.year) && (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    <Badge variant="outline" className="text-[10px]">
                      {[member.department, member.year].filter(Boolean).join(' · ')}
                    </Badge>
                  </div>
                )}
              </div>
            </div>
            {member.bio && <p className="text-xs leading-relaxed text-muted">{member.bio}</p>}
            {(member.linkedin || member.github || member.instagram || member.email) && (
              <div className="mt-auto flex flex-wrap gap-2 pt-1">
                {(
                  [
                    ['LinkedIn', member.linkedin],
                    ['GitHub', member.github],
                    ['Instagram', member.instagram],
                    ['Email', member.email ? `mailto:${member.email}` : ''],
                  ] as [string, string][]
                )
                  .filter(([, href]) => href)
                  .map(([label, href]) => (
                    <a
                      key={label}
                      href={href}
                      target={label === 'Email' ? undefined : '_blank'}
                      rel={label === 'Email' ? undefined : 'noreferrer'}
                      className="rounded-full border border-line bg-panel px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted transition-colors hover:border-line-strong hover:bg-panel-2 hover:text-paper"
                    >
                      {label}
                    </a>
                  ))}
              </div>
            )}
          </article>
        ))}
      </div>
    </div>
  );
}
