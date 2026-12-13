import { ArrowUp, Mail, MapPin, Menu, Phone, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useSiteData } from '@/components/SiteData';
import { ThemeToggle } from '@/components/ThemeToggle';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

function Mark({ logo }: { logo: string }) {
  if (logo) return <img src={logo} alt="" className="size-10 rounded-xl border border-line object-cover" />;
  return <img src="/gdg-mark.png" alt="" className="h-9 w-auto" />;
}

function navClass({ isActive }: { isActive: boolean }) {
  return `rounded-full px-3.5 py-2 text-sm font-medium transition-colors ${
    isActive ? 'bg-g-blue-soft text-g-blue-dark' : 'text-muted hover:bg-panel-2 hover:text-paper'
  }`;
}

export function PublicLayout() {
  const { data, loading, error, refresh } = useSiteData();
  const [open, setOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    setOpen(false);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [location.pathname]);

  if (loading) {
    return (
      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-10 sm:px-6 lg:px-8">
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-72 w-full" />
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          <Skeleton className="h-56" />
          <Skeleton className="h-56" />
          <Skeleton className="h-56" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto grid max-w-xl gap-4 px-4 py-24 text-center">
        <p className="eyebrow">Connection lost</p>
        <h1 className="font-display text-3xl font-bold">The site could not load its data.</h1>
        <p className="text-sm text-muted">{error}</p>
        <Button onClick={() => void refresh()} className="justify-self-center">
          Try again
        </Button>
      </div>
    );
  }

  const { settings } = data;
  if (settings.maintenanceMode) {
    return (
      <div className="mx-auto grid max-w-xl gap-4 px-4 py-24 text-center">
        <div className="mx-auto flex">
          <Mark logo={settings.logo} />
        </div>
        <p className="eyebrow">
          {settings.clubName} · {settings.campus}
        </p>
        <h1 className="font-display text-4xl font-bold">We will be back soon.</h1>
        <p className="text-sm text-muted">
          The site is under maintenance. Registered students can still open their pass links from their email.
        </p>
        <Link to="/admin" className="eyebrow text-link hover:underline">
          Organizer sign-in
        </Link>
      </div>
    );
  }

  const links = [
    { to: '/events', label: 'Events', show: true },
    { to: '/announcements', label: 'Announcements', show: settings.showAnnouncements },
    { to: '/team', label: 'Team', show: settings.showTeam },
    { to: '/gallery', label: 'Gallery', show: settings.showGallery },
  ].filter((link) => link.show);

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip">
      <header className="sticky top-0 z-40 border-b border-line/80 bg-panel/85 backdrop-blur-md print:hidden">
        <div className="gdg-bar h-1 w-full" />
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
          <Link to="/" className="flex items-center gap-3">
            <Mark logo={settings.logo} />
            <span className="grid leading-tight">
              <span className="font-display text-lg font-bold tracking-tight text-paper">{settings.shortName}</span>
              <span className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted">{settings.campus}</span>
            </span>
          </Link>

          <nav className="hidden items-center gap-1 md:flex" aria-label="Main">
            {links.map((link) => (
              <NavLink key={link.to} to={link.to} className={navClass}>
                {link.label}
              </NavLink>
            ))}
            <ThemeToggle className="ml-2" />
            <Button asChild size="sm" className="ml-1">
              <Link to="/lookup">Find my pass</Link>
            </Button>
          </nav>

          <div className="flex items-center gap-2 md:hidden">
            <ThemeToggle />
            <button
              type="button"
              className="rounded-xl border border-line p-2 text-paper hover:bg-panel-2"
              aria-label={open ? 'Close menu' : 'Open menu'}
              aria-expanded={open}
              onClick={() => setOpen((value) => !value)}
            >
              {open ? <X className="size-5" /> : <Menu className="size-5" />}
            </button>
          </div>
        </div>

        {open && (
          <nav className="grid gap-1 border-t border-line bg-panel px-4 py-3 md:hidden" aria-label="Mobile">
            {links.map((link) => (
              <NavLink key={link.to} to={link.to} className={navClass}>
                {link.label}
              </NavLink>
            ))}
            <NavLink to="/lookup" className="rounded-full px-3.5 py-2 text-sm font-semibold text-link hover:bg-g-blue-soft">
              Find my pass
            </NavLink>
          </nav>
        )}
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="mt-20 border-t border-line bg-panel-2 print:hidden">
        <div className="gdg-bar h-1 w-full" />
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:grid-cols-2 sm:px-6 lg:grid-cols-[1.5fr_0.9fr_1.1fr] lg:px-8">
          <div className="grid content-start gap-4">
            <img
              src="/gdg-lockup.png"
              alt={`Google Developer Groups On Campus, ${settings.campus}`}
              className="h-20 w-auto justify-self-start dark:hidden"
            />
            <img
              src="/gdg-lockup-dark.png"
              alt=""
              aria-hidden="true"
              className="hidden h-20 w-auto justify-self-start dark:block"
            />
            <p className="max-w-sm text-sm leading-relaxed text-muted">
              {settings.footerNote || 'Built and self-hosted by the club.'} Student-led developer community at {settings.campus}.
            </p>
            <div className="flex items-center gap-2.5 pt-1">
              {[
                {
                  label: 'GitHub',
                  href: settings.socials.find((s) => /github/i.test(s.label))?.url ?? 'https://github.com',
                  icon: (
                    <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4" />
                      <path d="M9 18c-4.51 2-5-2-7-2" />
                    </svg>
                  ),
                },
                {
                  label: 'LinkedIn',
                  href: settings.socials.find((s) => /linkedin/i.test(s.label))?.url ?? 'https://www.linkedin.com/company/gdgmu/',
                  icon: (
                    <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z" />
                      <rect width="4" height="12" x="2" y="9" />
                      <circle cx="4" cy="4" r="2" />
                    </svg>
                  ),
                },
                {
                  label: 'Instagram',
                  href: settings.socials.find((s) => /instagram/i.test(s.label))?.url ?? 'https://www.instagram.com/gdscmu',
                  icon: (
                    <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
                      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                      <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
                    </svg>
                  ),
                },
                {
                  label: 'Twitter',
                  href: settings.socials.find((s) => /twitter|x\b/i.test(s.label))?.url ?? 'https://x.com/mugdsc',
                  icon: (
                    <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M22 4s-.7 2.1-2 3.4c1.6 10-9.4 17.3-18 11.6 2.2.1 4.4-.6 6-2C3 15.5.5 9.6 3 5c2.2 2.6 5.6 4.1 9 4-.9-4.2 4-6.6 7-3.8 1.1 0 3-1.2 3-1.2z" />
                    </svg>
                  ),
                },
              ].map((item) => (
                <a
                  key={item.label}
                  href={item.href}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={item.label}
                  className="grid size-10 place-items-center rounded-full border border-line bg-panel text-muted transition-colors hover:border-line-strong hover:bg-panel-2 hover:text-paper"
                >
                  {item.icon}
                </a>
              ))}
            </div>
          </div>

          <div className="grid content-start gap-2.5">
            <p className="eyebrow">Explore</p>
            <Link className="text-sm text-muted transition-colors hover:text-g-blue-dark" to="/events">
              Events
            </Link>
            <Link className="text-sm text-muted transition-colors hover:text-g-blue-dark" to="/announcements">
              Announcements
            </Link>
            <Link className="text-sm text-muted transition-colors hover:text-g-blue-dark" to="/team">
              Team
            </Link>
            <Link className="text-sm text-muted transition-colors hover:text-g-blue-dark" to="/gallery">
              Gallery
            </Link>
            <Link className="text-sm text-muted transition-colors hover:text-g-blue-dark" to="/lookup">
              Find my pass
            </Link>
            <Link className="text-sm text-muted transition-colors hover:text-g-blue-dark" to="/admin">
              Admin dashboard
            </Link>
          </div>

          <div className="grid content-start gap-3">
            <p className="eyebrow">Contact</p>
            <a
              className="flex items-center gap-2.5 text-sm text-muted transition-colors hover:text-g-blue-dark"
              href={`mailto:${settings.contactEmail || 'noreply@gdg.community.dev'}`}
            >
              <Mail className="size-4 shrink-0 text-g-blue" />
              <span>{settings.contactEmail || 'noreply@gdg.community.dev'}</span>
            </a>
            <a
              className="flex items-center gap-2.5 text-sm text-muted transition-colors hover:text-g-blue-dark"
              href="tel:+918770862204"
            >
              <Phone className="size-4 shrink-0 text-g-green" />
              <span>+91 87708 62204</span>
            </a>
            <div className="flex items-start gap-2.5 text-sm text-muted">
              <MapPin className="mt-0.5 size-4 shrink-0 text-g-red" />
              <span>{settings.campus}, Pigdamber, Rau, Indore</span>
            </div>
            {settings.joinLink && (
              <a
                className="pt-1 text-sm font-semibold text-link hover:underline"
                href={settings.joinLink}
                target="_blank"
                rel="noreferrer"
              >
                Join the club
              </a>
            )}
          </div>
        </div>
        <div className="relative border-t border-line/70">
          <div className="relative mx-auto flex max-w-7xl flex-col items-start justify-between gap-2 px-4 py-5 text-xs text-muted sm:flex-row sm:items-center sm:gap-4 sm:px-6 lg:px-8">
            <p className="pr-14 sm:pr-0">
              © {new Date().getFullYear()} {settings.clubName.replace(/\bGDG\b/g, 'Google Developer Groups')} · {settings.campus}
            </p>
            <p className="sm:pr-14">Built by students, for students.</p>
            <button
              type="button"
              aria-label="Back to top"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              className="absolute -top-5 right-4 grid size-10 place-items-center rounded-full border border-line bg-panel text-muted shadow-md transition-all hover:-translate-y-0.5 hover:border-line-strong hover:bg-panel-2 hover:text-paper sm:right-6 lg:right-8"
            >
              <ArrowUp className="size-4" />
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
