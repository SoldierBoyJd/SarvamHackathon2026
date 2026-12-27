import { parseInvite, rememberInvite } from '@/features/families/inviteLink';
import { FamilyGate } from '@/features/families/FamilyGate';
import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useWorldStore } from '@/world/worldStore';
import { AppShell } from '@/app/layouts/AppShell';
import { CardGridSkeleton } from '@/components/feedback/Skeleton';
import { AuthProvider, useAuth } from '@/features/auth/AuthProvider';
import { AuthPage } from '@/features/auth/AuthPage';
import { HomePage } from '@/features/home/HomePage';

// Lazy-load secondary & heavy feature routes for a fast initial bundle (<200KB gzipped)
const ConversationsPage = lazy(() =>
  import('@/features/conversations/ConversationsPage').then((m) => ({
    default: m.ConversationsPage,
  })),
);
const CallsPage = lazy(() =>
  import('@/features/calls/CallsPage').then((m) => ({ default: m.CallsPage })),
);
const MemoriesPage = lazy(() =>
  import('@/features/memories/MemoriesPage').then((m) => ({ default: m.MemoriesPage })),
);
const ActivitiesPage = lazy(() =>
  import('@/features/activities/ActivitiesPage').then((m) => ({ default: m.ActivitiesPage })),
);
const TogetherPage = lazy(() =>
  import('@/features/together/TogetherPage').then((m) => ({ default: m.TogetherPage })),
);
const FamilyPage = lazy(() =>
  import('@/features/families/FamilyPage').then((m) => ({ default: m.FamilyPage })),
);
const AICompanionPage = lazy(() =>
  import('@/features/ai-companion/AICompanionPage').then((m) => ({
    default: m.AICompanionPage,
  })),
);
const SettingsPage = lazy(() =>
  import('@/features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);

const RouteFallback: React.FC = () => (
  <div className="room-loading mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-10" aria-label="Opening room">
    <CardGridSkeleton count={3} />
  </div>
);

// Keep the previous route (including its search parameters and scroll position)
// alive for the exit. A second navigation cancels the first pending swap.
function SceneRoutes() {
  const location = useLocation();
  const reduced = useWorldStore(s => s.reducedMotion);
  const [displayed, setDisplayed] = React.useState(location);
  const leaving = !reduced && displayed.pathname !== location.pathname;
  React.useLayoutEffect(() => {
    if (!leaving) {
      setDisplayed(location);
      return;
    }
    const timer = window.setTimeout(() => setDisplayed(location), 210);
    return () => window.clearTimeout(timer);
  }, [location, leaving]);

  return (
      <Routes location={leaving ? displayed : location}>
        <Route element={<AppShell nextKey={location.key} nextPath={location.pathname} leaving={leaving} />}>
          <Route path="/" element={<HomePage />} />
          <Route
            path="/conversations"
            element={
              <Suspense fallback={<RouteFallback />}>
                <ConversationsPage />
              </Suspense>
            }
          />
          <Route
            path="/calls"
            element={
              <Suspense fallback={<RouteFallback />}>
                <CallsPage />
              </Suspense>
            }
          />
          <Route
            path="/memories"
            element={
              <Suspense fallback={<RouteFallback />}>
                <MemoriesPage />
              </Suspense>
            }
          />
          <Route
            path="/activities"
            element={
              <Suspense fallback={<RouteFallback />}>
                <ActivitiesPage />
              </Suspense>
            }
          />
          <Route
            path="/together"
            element={
              <Suspense fallback={<RouteFallback />}>
                <TogetherPage />
              </Suspense>
            }
          />
          <Route
            path="/family"
            element={
              <Suspense fallback={<RouteFallback />}>
                <FamilyPage />
              </Suspense>
            }
          />
          <Route
            path="/ai-companion"
            element={
              <Suspense fallback={<RouteFallback />}>
                <AICompanionPage />
              </Suspense>
            }
          />
          <Route
            path="/settings"
            element={
              <Suspense fallback={<RouteFallback />}>
                <SettingsPage />
              </Suspense>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
  );
}

function CaptureInvitation() {
  const { pathname, hash } = useLocation();
  const [ready, setReady] = React.useState(false);
  React.useEffect(() => {
    rememberInvite(parseInvite(location.origin + pathname + hash, location.origin));
    setReady(true);
  }, [pathname, hash]);
  return ready ? <Navigate replace to="/family?invite=1" /> : null;
}

function SessionRoutes() {
  const { session } = useAuth();
  const { pathname, search, hash, state } = useLocation();
  if (session.kind === 'loading' || pathname === '/auth/callback') {
    return <main className="auth-loading" role="status">Opening Apnaa…</main>;
  }
  if (session.kind === 'recovery' && pathname !== '/reset-password') {
    return <Navigate replace to="/reset-password"/>;
  }
  const from = state?.from;
  const destination = typeof from === 'string' &&
    /^\/(?:conversations|calls|memories|activities|together|family|ai-companion|settings)?(?:[?#]|$)/.test(from) ? from : '/';
  const rooms = session.kind === 'member' ? <FamilyGate><SceneRoutes /></FamilyGate> : <SceneRoutes />;
  return <Routes>
    <Route path="/join/:token?" element={<CaptureInvitation />} />
    {(['login', 'signup', 'forgot-password', 'check-email', 'reset-password'] as const).map(page =>
      <Route key={page} path={'/' + page} element={session.kind === 'member'
        ? <Navigate to={destination} replace /> : <AuthPage page={page} destination={destination} />} />)}
    <Route path="/register" element={<Navigate to="/signup" replace />} />
    <Route path="/sign-in" element={<Navigate to="/login" replace />} />
    <Route path="/sign-up" element={<Navigate to="/signup" replace />} />
    <Route path="*" element={session.kind === 'member' || session.kind === 'demo' ? rooms :
      <Navigate to="/login" state={{ from: pathname + search + hash }} replace />} />
  </Routes>;
}

export function AppRouter() {
  return <BrowserRouter><AuthProvider><SessionRoutes /></AuthProvider></BrowserRouter>;
}
