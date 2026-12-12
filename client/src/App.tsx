import { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AdminAuthProvider, RequireAdmin } from '@/components/AdminAuth';
import { AdminLayout } from '@/components/AdminLayout';
import { PublicLayout } from '@/components/PublicLayout';
import { SiteDataProvider } from '@/components/SiteData';
import { ThemeProvider } from '@/components/Theme';
import { Skeleton } from '@/components/ui/skeleton';
import { Toaster } from '@/components/ui/sonner';

const Home = lazy(() => import('@/pages/Home'));
const Events = lazy(() => import('@/pages/Events'));
const EventDetail = lazy(() => import('@/pages/EventDetail'));
const Team = lazy(() => import('@/pages/Team'));
const Gallery = lazy(() => import('@/pages/Gallery'));
const Announcements = lazy(() => import('@/pages/Announcements'));
const Lookup = lazy(() => import('@/pages/Lookup'));
const Verify = lazy(() => import('@/pages/Verify'));
const Pass = lazy(() => import('@/pages/Pass'));
const NotFound = lazy(() => import('@/pages/NotFound'));

const AdminLogin = lazy(() => import('@/pages/admin/Login'));
const AdminOverview = lazy(() => import('@/pages/admin/Overview'));
const AdminEvents = lazy(() => import('@/pages/admin/Events'));
const AdminEventEditor = lazy(() => import('@/pages/admin/EventEditor'));
const AdminRegistrations = lazy(() => import('@/pages/admin/Registrations'));
const AdminCheckIn = lazy(() => import('@/pages/admin/CheckIn'));
const AdminResources = lazy(() => import('@/pages/admin/Resources'));
const AdminSettings = lazy(() => import('@/pages/admin/Settings'));
const AdminAdmins = lazy(() => import('@/pages/admin/Admins'));
const AdminOutbox = lazy(() => import('@/pages/admin/Outbox'));

function PageFallback() {
  return (
    <div className="mx-auto grid max-w-6xl gap-4 px-4 py-10">
      <Skeleton className="h-10 w-64" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <BrowserRouter>
        <SiteDataProvider>
          <AdminAuthProvider>
            <Suspense fallback={<PageFallback />}>
              <Routes>
                <Route element={<PublicLayout />}>
                  <Route index element={<Home />} />
                  <Route path="events" element={<Events />} />
                  <Route path="events/:slug" element={<EventDetail />} />
                  <Route path="team" element={<Team />} />
                  <Route path="gallery" element={<Gallery />} />
                  <Route path="announcements" element={<Announcements />} />
                  <Route path="lookup" element={<Lookup />} />
                  <Route path="verify" element={<Verify />} />
                  <Route path="pass/:token" element={<Pass />} />
                  <Route path="*" element={<NotFound />} />
                </Route>
                <Route path="/admin/login" element={<AdminLogin />} />
                <Route
                  path="/admin"
                  element={
                    <RequireAdmin>
                      <AdminLayout />
                    </RequireAdmin>
                  }
                >
                  <Route index element={<AdminOverview />} />
                  <Route path="events" element={<AdminEvents />} />
                  <Route path="events/:id" element={<AdminEventEditor />} />
                  <Route path="registrations" element={<AdminRegistrations />} />
                  <Route path="checkin" element={<AdminCheckIn />} />
                  <Route path=":resource" element={<AdminResources />} />
                  <Route path="settings" element={<AdminSettings />} />
                  <Route path="admins" element={<AdminAdmins />} />
                  <Route path="outbox" element={<AdminOutbox />} />
                </Route>
              </Routes>
            </Suspense>
            <Toaster />
          </AdminAuthProvider>
        </SiteDataProvider>
      </BrowserRouter>
    </ThemeProvider>
  );
}
