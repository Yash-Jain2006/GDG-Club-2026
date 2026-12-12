import type { AdminUser } from '@shared/schemas';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { api, setCsrfToken } from '@/lib/api';
import { Skeleton } from '@/components/ui/skeleton';

interface AdminState {
  admin: AdminUser | null;
  loading: boolean;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AdminContext = createContext<AdminState | null>(null);

export function AdminAuthProvider({ children }: { children: ReactNode }) {
  const [admin, setAdmin] = useState<AdminUser | null>(null);
  const [loading, setLoading] = useState(true);
  const location = useLocation();
  const onAdmin = location.pathname.startsWith('/admin');

  const refresh = useCallback(async () => {
    try {
      const res = await api<{ admin: AdminUser | null }>('/api/auth/session');
      setAdmin(res.admin);
    } catch (err) {
      console.error(err);
      setAdmin(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (onAdmin) void refresh();
    else setLoading(false);
  }, [onAdmin, refresh]);

  useEffect(() => {
    const reset = () => setAdmin(null);
    window.addEventListener('tv:unauthorized', reset);
    return () => window.removeEventListener('tv:unauthorized', reset);
  }, []);

  const signOut = useCallback(async () => {
    await api('/api/auth/logout', { method: 'POST' });
    setCsrfToken(null);
    setAdmin(null);
  }, []);

  const value = useMemo(() => ({ admin, loading, refresh, signOut }), [admin, loading, refresh, signOut]);
  return <AdminContext.Provider value={value}>{children}</AdminContext.Provider>;
}

export function useAdmin(): AdminState {
  const value = useContext(AdminContext);
  if (!value) throw new Error('useAdmin must be used inside AdminAuthProvider');
  return value;
}

export function RequireAdmin({ children }: { children: ReactNode }) {
  const { admin, loading } = useAdmin();
  const location = useLocation();
  if (loading) {
    return (
      <div className="mx-auto grid max-w-6xl gap-4 p-6">
        <Skeleton className="h-12 w-64" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (!admin) return <Navigate to="/admin/login" state={{ from: location.pathname }} replace />;
  return <>{children}</>;
}
