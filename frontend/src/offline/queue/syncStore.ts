import { create } from 'zustand';
import type { NetworkSyncState, ReadingScale, ThemeMode } from '@/types/domain';

interface AppPreferencesState {
  theme: ThemeMode;
  readingScale: ReadingScale;
  simulatedOffline: boolean;
  networkSyncState: NetworkSyncState;
  pendingCount: number;
  sidebarExpanded: boolean;
  setTheme: (theme: ThemeMode) => void;
  setReadingScale: (scale: ReadingScale) => void;
  setSimulatedOffline: (offline: boolean) => void;
  setNetworkSyncState: (state: NetworkSyncState) => void;
  setPendingCount: (count: number) => void;
  setSidebarExpanded: (expanded: boolean) => void;
}

const getInitialTheme = (): ThemeMode => {
  if (typeof window === 'undefined') return 'light';
  const saved = window.localStorage.getItem('fs_theme') as ThemeMode | null;
  return saved ?? 'light';
};

const getInitialScale = (): ReadingScale => {
  if (typeof window === 'undefined') return 'standard';
  const saved = window.localStorage.getItem('fs_reading_scale') as ReadingScale | null;
  return saved ?? 'standard';
};

const getInitialSidebar = (): boolean => {
  if (typeof window === 'undefined') return true;
  const saved = window.localStorage.getItem('fs_sidebar_expanded');
  return saved === null ? true : saved === 'true';
};

export const useAppPreferences = create<AppPreferencesState>((set) => ({
  theme: getInitialTheme(),
  readingScale: getInitialScale(),
  simulatedOffline: false,
  networkSyncState: typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'online',
  pendingCount: 0,
  sidebarExpanded: getInitialSidebar(),
  setTheme: (theme) => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('fs_theme', theme);
    }
    set({ theme });
  },
  setReadingScale: (readingScale) => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('fs_reading_scale', readingScale);
    }
    set({ readingScale });
  },
  setSimulatedOffline: (simulatedOffline) =>
    set((state) => ({
      simulatedOffline,
      networkSyncState: simulatedOffline
        ? 'offline'
        : state.pendingCount > 0
          ? 'pending_sync'
          : navigator.onLine
            ? 'online'
            : 'offline',
    })),
  setNetworkSyncState: (networkSyncState) => set({ networkSyncState }),
  setPendingCount: (pendingCount) => set({ pendingCount }),
  setSidebarExpanded: (sidebarExpanded) => {
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('fs_sidebar_expanded', String(sidebarExpanded));
    }
    set({ sidebarExpanded });
  },
}));

