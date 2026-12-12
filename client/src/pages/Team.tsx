import { useSiteData } from '@/components/SiteData';

export default function Team() {
  const { data } = useSiteData();
  if (!data) return null;

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <p className="eyebrow">People</p>
      <h1 className="mt-1 font-display text-4xl font-bold">Team</h1>
      <p className="mt-2 max-w-2xl text-sm text-muted">The students who run {data.settings.clubName} at {data.settings.campus}.</p>

      {data.team.length === 0 ? (
        <p className="brutal-sm mt-8 p-6 text-sm text-muted">The team page is being updated.</p>
      ) : (
        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {data.team.map((member) => (
            <article key={member.id} className="brutal flex flex-col gap-4 p-5">
              <div className="flex items-center gap-4">
                {member.photo ? (
                  <img src={member.photo} alt={member.name} className="size-16 rounded-full border border-line object-cover" />
                ) : (
                  <span className="grid size-16 place-items-center rounded-full bg-g-blue-soft font-display text-xl font-bold text-g-blue-dark ring-1 ring-g-blue/20">
                    {member.name
                      .split(' ')
                      .map((part) => part[0])
                      .slice(0, 2)
                      .join('')}
                  </span>
                )}
                <div>
                  <h2 className="font-display text-xl font-bold leading-tight">{member.name}</h2>
                  <p className="eyebrow text-[11px]">{member.role}</p>
                  {(member.department || member.year) && (
                    <p className="mt-1 text-xs text-muted">{[member.department, member.year].filter(Boolean).join(' · ')}</p>
                  )}
                </div>
              </div>
              {member.bio && <p className="text-sm text-muted">{member.bio}</p>}
              <div className="mt-auto flex flex-wrap gap-2">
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
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
