import { FamilyGate } from '@/features/families/FamilyGate';
import React, { Suspense, lazy } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useWorldStore } from '@/world/worldStore';
import { AppShell } from '@/app/layouts/AppShell';
import { CardGridSkeleton } from '@/components/feedback/Skeleton';
import { HomePage } from '@/features/home/HomePage';
import type { Account } from '@/services/apnaaApi';
import { useQueryClient } from '@tanstack/react-query';
import { followDemo } from '@/demo/space';
import { useToastStore } from '@/components/feedback/Toast';

export default function Rooms({ member, account }: { member: boolean; account?: Account }) {
  const queries = useQueryClient();
  React.useEffect(() => {
    if (!member) return followDemo(queries, () =>
      useToastStore.getState().pushToast('Couldn’t save the demo changes on this device.', 'warning'));
  }, [member, queries]);
  return member ? <FamilyGate account={account}><SceneRoutes /></FamilyGate> : <SceneRoutes />;
}

// Lazy-load secondary & heavy feature routes for a fast initial bundle
const RootsPage = lazy(() => import('@/features/roots/RootsPage'));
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
    const timer = window.setTimeout(() => setDisplayed(location), 120);
    return () => window.clearTimeout(timer);
  }, [location, leaving]);

  return (
      <Routes location={leaving ? displayed : location}>
        <Route element={<AppShell nextKey={location.key} nextPath={location.pathname} leaving={leaving} />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/roots" element={<Suspense fallback={<RouteFallback />}><RootsPage /></Suspense>} />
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

