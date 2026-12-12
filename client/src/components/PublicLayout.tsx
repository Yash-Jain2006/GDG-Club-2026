import { Menu, X } from 'lucide-react';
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
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-10">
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
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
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
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr]">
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
            {settings.footerNote && <p className="max-w-sm text-sm leading-relaxed text-muted">{settings.footerNote}</p>}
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
          </div>
          <div className="grid content-start gap-2.5">
            <p className="eyebrow">Connect</p>
            {settings.contactEmail && (
              <a className="text-sm text-muted transition-colors hover:text-g-blue-dark" href={`mailto:${settings.contactEmail}`}>
                {settings.contactEmail}
              </a>
            )}
            {settings.socials.map((social) => (
              <a
                key={social.label}
                className="text-sm text-muted transition-colors hover:text-g-blue-dark"
                href={social.url}
                target="_blank"
                rel="noreferrer"
              >
                {social.label}
              </a>
            ))}
            {settings.joinLink && (
              <a
                className="text-sm font-semibold text-link hover:underline"
                href={settings.joinLink}
                target="_blank"
                rel="noreferrer"
              >
                Join the club
              </a>
            )}
            <Link className="text-sm text-muted transition-colors hover:text-g-blue-dark" to="/lookup">
              Find my pass
            </Link>
            <Link className="text-sm text-muted transition-colors hover:text-g-blue-dark" to="/admin">
              Admin dashboard
            </Link>
          </div>
        </div>
        <div className="border-t border-line/70">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-5 text-xs text-muted">
            <p>
              © {new Date().getFullYear()} {settings.clubName.replace(/\bGDG\b/g, 'Google Developer Groups')} · {settings.campus}
            </p>
            <p>Open to every student on campus.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
