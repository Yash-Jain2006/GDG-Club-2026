import {
  Calendar,
  Images,
  LayoutDashboard,
  LogOut,
  Mail,
  Megaphone,
  Orbit,
  QrCode,
  Settings,
  Users,
  UsersRound,
  ExternalLink,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAdmin } from '@/components/AdminAuth';
import { ThemeToggle } from '@/components/ThemeToggle';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  adminOnly?: boolean;
  end?: boolean;
}

const NAV: NavItem[] = [
  { to: '/admin', label: 'Overview', icon: <LayoutDashboard />, end: true },
  { to: '/admin/events', label: 'Events', icon: <Calendar /> },
  { to: '/admin/registrations', label: 'Registrations', icon: <UsersRound /> },
  { to: '/admin/checkin', label: 'Check-in', icon: <QrCode /> },
  { to: '/admin/announcements', label: 'Announcements', icon: <Megaphone /> },
  { to: '/admin/team', label: 'Team', icon: <Users /> },
  { to: '/admin/gallery', label: 'Gallery', icon: <Images /> },
  { to: '/admin/planets', label: 'Planets', icon: <Orbit /> },
  { to: '/admin/settings', label: 'Settings', icon: <Settings /> },
  { to: '/admin/admins', label: 'Accounts', icon: <UsersRound />, adminOnly: true },
  { to: '/admin/outbox', label: 'Outbox', icon: <Mail />, adminOnly: true },
];

export function AdminLayout() {
  const { admin, signOut } = useAdmin();
  const navigate = useNavigate();
  const items = NAV.filter((item) => !item.adminOnly || admin?.role === 'admin');

  const leave = async () => {
    await signOut();
    navigate('/admin/login', { replace: true });
  };

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip lg:flex-row">
      <aside className="flex flex-col border-b border-line bg-panel lg:sticky lg:top-0 lg:h-screen lg:w-64 lg:shrink-0 lg:border-b-0 lg:border-r">
        <div className="gdg-bar h-1 w-full shrink-0" />
        <div className="flex items-center justify-between gap-2 border-b border-line/70 px-4 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <img src="/gdg-mark.png" alt="" className="h-7 w-auto shrink-0" />
            <div className="min-w-0">
              <p className="whitespace-nowrap font-display text-base font-bold leading-tight">Club console</p>
              <p className="eyebrow whitespace-nowrap text-[10px]">GDG on Campus</p>
            </div>
          </div>
          <Badge className="shrink-0" variant={admin?.role === 'admin' ? 'default' : 'blue'}>
            {admin?.role}
          </Badge>
        </div>

        <nav className="no-scrollbar flex gap-1 overflow-x-auto px-3 py-3 lg:grid lg:gap-1 lg:overflow-y-auto" aria-label="Admin">
          {items.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex shrink-0 items-center gap-2.5 rounded-xl border px-3 py-2 text-xs font-semibold uppercase tracking-wider transition-colors [&_svg]:size-4 ${
                  isActive ? 'border-transparent bg-g-blue-soft text-g-blue-dark' : 'border-transparent text-muted hover:bg-panel-2 hover:text-paper'
                }`
              }
            >
              {item.icon}
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="mt-auto hidden border-t border-line p-4 lg:grid lg:gap-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{admin?.name}</p>
              <p className="truncate text-xs text-muted">{admin?.email}</p>
            </div>
            <ThemeToggle />
          </div>
          <div className="flex items-center gap-2">
            <Button asChild size="sm" variant="outline" className="flex-1">
              <Link to="/">
                <ExternalLink /> Site
              </Link>
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void leave()}>
              <LogOut /> Sign out
            </Button>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center justify-end gap-2 border-b border-line px-4 py-2 lg:hidden">
          <ThemeToggle />
          <Button asChild size="sm" variant="outline">
            <Link to="/">Site</Link>
          </Button>
          <Button size="sm" variant="ghost" onClick={() => void leave()}>
            Sign out
          </Button>
        </div>
        <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
