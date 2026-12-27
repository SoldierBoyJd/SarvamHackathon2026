import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAppPreferences } from '@/offline/queue/syncStore';
import { useWorldStore } from '@/world/worldStore';
import { ErrorBoundary } from '@/components/feedback/ErrorBoundary';
import { registerPush } from '@/services/pushNotifications';
import { warmBackend } from '@/services/apnaaApi';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

export const AppProviders: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { theme, readingScale, setNetworkSyncState, simulatedOffline, pendingCount } =
    useAppPreferences();

  const reducedMotion = useWorldStore((s) => s.reducedMotion);
  React.useEffect(() => {
    document.documentElement.dataset.motion = reducedMotion ? 'reduced' : 'full';
  }, [reducedMotion]);

  // Apply theme and reading comfort scale to <html>
  React.useEffect(() => {
    const root = document.documentElement;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const resolvedTheme =
        theme === 'system' ? (mq.matches ? 'dark' : 'light') : theme;
      root.setAttribute('data-theme', resolvedTheme);
    };
    apply();
    root.setAttribute('data-reading-scale', readingScale);
    if (theme === 'system') {
      mq.addEventListener('change', apply);
      return () => mq.removeEventListener('change', apply);
    }
  }, [theme, readingScale]);

  // Listen to browser online/offline events
  React.useEffect(() => {
    const syncNetworkStatus = () => {
      if (simulatedOffline || !navigator.onLine) {
        setNetworkSyncState('offline');
      } else if (pendingCount > 0) {
        setNetworkSyncState('pending_sync');
      } else {
        setNetworkSyncState('online');
      }
    };
    window.addEventListener('online', syncNetworkStatus);
    window.addEventListener('offline', syncNetworkStatus);
    syncNetworkStatus();
    return () => {
      window.removeEventListener('online', syncNetworkStatus);
      window.removeEventListener('offline', syncNetworkStatus);
    };
  }, [simulatedOffline, pendingCount, setNetworkSyncState]);

  // Wake Render's free-tier instance immediately on app load.
  // This runs in background — no await — so the UI isn't blocked.
  React.useEffect(() => {
    void warmBackend();
    void registerPush();
  }, []);

  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </ErrorBoundary>
  );
};


