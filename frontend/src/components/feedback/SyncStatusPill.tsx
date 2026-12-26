import React from 'react';
import { CloudOff, RefreshCw, ShieldCheck, AlertTriangle } from 'lucide-react';
import { useAppPreferences } from '@/offline/queue/syncStore';

export const SyncStatusPill: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { networkSyncState, pendingCount, simulatedOffline, setSimulatedOffline } =
    useAppPreferences();

  const toggleOfflineDemo = () => {
    setSimulatedOffline(!simulatedOffline);
  };

  if (networkSyncState === 'offline') {
    return (
      <button
        type="button"
        onClick={toggleOfflineDemo}
        title="You are offline. New messages are saved locally and will sync when back online. Click to reconnect."
        className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-full border border-[var(--accent-ochre)]/35 bg-[var(--accent-ochre-soft)] px-3 py-1 text-xs font-medium text-[var(--accent-ochre)] transition-colors hover:opacity-90"
      >
        <CloudOff className="h-3.5 w-3.5 shrink-0" />
        <span>
          {compact
            ? 'Offline'
            : pendingCount > 0
              ? `Offline · ${pendingCount} queued`
              : 'Offline · Saved locally'}
        </span>
      </button>
    );
  }

  if (networkSyncState === 'syncing' || networkSyncState === 'pending_sync') {
    return (
      <div
        role="status"
        className="inline-flex min-h-9 items-center gap-2 rounded-full border border-[var(--accent-ochre)]/35 bg-[var(--accent-ochre-soft)] px-3 py-1 text-xs font-medium text-[var(--accent-ochre)]"
      >
        <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin" />
        <span>{compact ? 'Syncing' : `Synchronizing (${pendingCount})`}</span>
      </div>
    );
  }

  if (networkSyncState === 'sync_failed') {
    return (
      <button
        type="button"
        onClick={toggleOfflineDemo}
        className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-full border border-[var(--accent-crimson)]/35 bg-[var(--accent-crimson-soft)] px-3 py-1 text-xs font-medium text-[var(--accent-crimson)]"
      >
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
        <span>{compact ? 'Sync issue' : 'Sync paused · Retry'}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={toggleOfflineDemo}
      title="Connected and end-to-end encrypted. Click to preview offline mode."
      className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-full border border-[var(--accent-sage)]/25 bg-[var(--accent-sage-soft)] px-3 py-1 text-xs font-medium text-[var(--accent-sage)] transition-opacity hover:opacity-85"
    >
      <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
      <span>{compact ? 'Private' : 'Private · Synced'}</span>
    </button>
  );
};

