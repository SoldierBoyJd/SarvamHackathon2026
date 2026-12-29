import { demoSelf } from '@/demo/accounts';
import { Discovery } from '@/features/families/Invitations';
import { apnaaApi } from '@/services/apnaaApi';
import { FamilySwitcher, useFamilyHome } from '@/features/families/FamilyGate';
import { useAuth } from '@/features/auth/AuthProvider';
import { MessageNotifications } from './MessageNotifications';
import { SignOutButton } from '@/features/auth/SignOutButton';
import { BRAND } from '@/config/brand';
import { RoomIntro } from '@/components/scene/RoomIntro';
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Box, CloudOff, Laptop, Moon, ShieldCheck, Smartphone, Sun, Type } from 'lucide-react';
import { useAppPreferences } from '@/offline/queue/syncStore';
import { useWorldStore } from '@/world/worldStore';
import { e2eeAdapter } from '@/crypto/e2eeAdapter';
import { familyService } from '@/services/familyService';
import { useToastStore } from '@/components/feedback/Toast';
import type { ReadingScale, ThemeMode } from '@/types/domain';

export const SettingsPage: React.FC = () => {
  const {
    theme,
    readingScale,
    simulatedOffline,
    setTheme,
    setReadingScale,
    setSimulatedOffline,
  } = useAppPreferences();
  const { session } = useAuth();
  const home = useFamilyHome();
  const { pushToast } = useToastStore();
  const webglSupported = useWorldStore((s) => s.webglSupported);
  const deviceTier = useWorldStore((s) => s.deviceTier);
  const prefer2DFallback = useWorldStore((s) => s.prefer2DFallback);
  const exploreWorldMode = useWorldStore((s) => s.exploreWorldMode);
  const reducedMotion = useWorldStore((s) => s.reducedMotion);
  const setPrefer2DFallback = useWorldStore((s) => s.setPrefer2DFallback);
  const setExploreWorldMode = useWorldStore((s) => s.setExploreWorldMode);
  const enable3D = useWorldStore((s) => s.enable3D);
  const setReducedMotion = useWorldStore((s) => s.setReducedMotion);
  const is3DShowing = webglSupported && !prefer2DFallback && exploreWorldMode;

  const { data: devices = [], refetch: refreshDevices } = useQuery({
    queryKey: ['devices'],
    queryFn: familyService.getDeviceSessions,
  });

  const encryption = home ? e2eeAdapter.getFamilyEncryptionSummary() : {
    humanLabel:'Demo privacy', explanation:'Sample family edits are stored in this browser and visible to all three demo profiles. Use sample content only. You can clear it from the profile picker.', safetyPhrase:'',
  };

  return (
    <div className="animate-calm-enter mx-auto max-w-4xl px-4 py-4 sm:px-6 lg:px-10 lg:py-6">
      <RoomIntro caption="Your preferences" title={<>Settings <em>&amp; Privacy</em></>}
        description="Adjust reading comfort, appearance, offline storage and your family’s verified devices." />

      <div className="mt-8 space-y-6">
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-[var(--radius-lg)] border border-white/20 bg-[var(--room-panel)]/85 p-5 sm:p-6">
          <div className="min-w-0 text-[var(--room-text)]">
            <h2 className="font-display [overflow-wrap:anywhere]">
              {session.kind === 'member' ? session.name || 'Apnaa account' : demoSelf.full+' · Demo'}
            </h2>
            <p className="mt-1 text-sm text-[var(--room-muted)]">{home ? home.active.name : 'These rooms use sample family data.'}</p>
          </div>
          {!home && <a className="glass-link" href="/demo">Switch demo profile</a>}
          <SignOutButton className="glass-link" />
        </section>
        <FamilySwitcher />
        {home && <MessageNotifications />}
        {home && <details className="invite-ui"><summary>Username &amp; invitation preferences</summary>
          <Discovery user={home.user} onSaved={home.onSaved} /></details>}
        {/* 3D World & Motion Comfort */}
        <section data-room-action="motion" tabIndex={-1} className="rounded-[var(--radius-lg)] border border-[var(--room-muted)]/20 bg-[var(--room-panel)]/78 p-5 text-[var(--room-text)] backdrop-blur-md sm:p-6">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Box className="h-5 w-5 text-[var(--room-accent)]" />
              <h2 className="font-display text-xl font-medium">3D Courtyard & Motion</h2>
            </div>
            <span className="rounded-full border border-white/15 bg-black/30 px-2.5 py-0.5 text-[11px] text-[var(--room-muted)]/80">
              Tier: {deviceTier.toUpperCase()}
            </span>
          </div>
          <p className="mt-1 text-xs text-[var(--room-muted)]/75">
            Switch between the interactive 3D Evening Courtyard and the lightweight 2D view, or reduce motion throughout {BRAND.name}.
          </p>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => {
                if (is3DShowing) {
                  setExploreWorldMode(false);
                  setPrefer2DFallback(true);
                } else if (enable3D()) {
                  setExploreWorldMode(true);
                } else {
                  pushToast('3D needs WebGL 2. Check browser hardware acceleration and try again.', 'info');
                }
              }}
              className={`flex min-h-12 cursor-pointer items-center justify-between rounded-[var(--radius-md)] border px-4 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                is3DShowing
                  ? 'border-[var(--room-accent)] bg-[var(--room-accent)]/20 text-[var(--room-text)]'
                  : 'border-white/15 bg-black/25 text-[var(--room-muted)]'
              }`}
            >
              <span>{webglSupported ? '3D Interactive World' : 'Retry 3D Courtyard'}</span>
              <span className="text-xs opacity-80">
                {is3DShowing ? 'On' : '2D'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setReducedMotion(!reducedMotion)}
              className={`flex min-h-12 cursor-pointer items-center justify-between rounded-[var(--radius-md)] border px-4 text-sm font-medium transition-colors ${
                reducedMotion
                  ? 'border-[var(--room-accent)] bg-[var(--room-accent)]/20 text-[var(--room-text)]'
                  : 'border-white/15 bg-black/25 text-[var(--room-muted)]'
              }`}
            >
              <span>Reduce motion</span>
              <span className="text-xs opacity-80">{reducedMotion ? 'On' : 'Off'}</span>
            </button>
          </div>
        </section>

        {/* Appearance */}
        <section className="rounded-[var(--radius-lg)] border border-[var(--room-muted)]/20 bg-[var(--room-panel)]/78 p-5 text-[var(--room-text)] backdrop-blur-md sm:p-6">
          <h2 className="font-display text-xl font-medium">Appearance</h2>
          <p className="mt-1 text-xs text-[var(--room-muted)]/75">
            Choose a brighter lake, a night sky, or follow your device.
          </p>
          <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-3">
            {(
              [
                { id: 'light', label: 'Daylight', icon: Sun },
                { id: 'dark', label: 'Night', icon: Moon },
                { id: 'system', label: 'System', icon: Laptop },
              ] as Array<{ id: ThemeMode; label: string; icon: React.ComponentType<{ className?: string }> }>
            ).map((opt) => {
              const Icon = opt.icon;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTheme(opt.id)}
                  className={`flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-[var(--radius-md)] border text-sm font-medium transition-colors ${
                    theme === opt.id
                      ? 'border-[var(--room-accent)] bg-[var(--room-accent)]/25 text-[var(--room-text)]'
                      : 'border-white/15 bg-black/25 text-[var(--room-muted)]'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Multigenerational Reading Comfort */}
        <section data-room-action="reading" tabIndex={-1} className="rounded-[var(--radius-lg)] border border-[var(--room-muted)]/20 bg-[var(--room-panel)]/78 p-5 text-[var(--room-text)] backdrop-blur-md sm:p-6">
          <div className="flex items-center gap-2">
            <Type className="h-5 w-5 text-[var(--room-accent)]" />
            <h2 className="font-display text-xl font-medium">Reading Comfort (Text Size)</h2>
          </div>
          <p className="mt-1 text-xs text-[var(--room-muted)]/75">
            Larger text makes conversations and memories effortless to read across generations.
          </p>
          <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-3">
            {(
              [
                { id: 'standard', label: 'Standard (16px)' },
                { id: 'large', label: 'Comfortable (18px)' },
                { id: 'xlarge', label: 'Large (20px)' },
              ] as Array<{ id: ReadingScale; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setReadingScale(opt.id);
                  pushToast(`Text size set to ${opt.label}.`, 'success');
                }}
                className={`min-h-12 cursor-pointer rounded-[var(--radius-md)] border px-3 text-xs font-medium sm:text-sm ${
                  readingScale === opt.id
                    ? 'border-[var(--room-accent)] bg-[var(--room-accent)]/25 text-[var(--room-text)]'
                    : 'border-white/15 bg-black/25 text-[var(--room-muted)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </section>

        {/* Offline & Sync Testing */}
        <section className="rounded-[var(--radius-lg)] border border-[var(--room-muted)]/20 bg-[var(--room-panel)]/78 p-5 text-[var(--room-text)] backdrop-blur-md sm:p-6">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <div className="flex items-center gap-2">
                <CloudOff className="h-5 w-5 text-[var(--room-accent)]" />
                <h2 className="font-display text-xl font-medium">Offline Mode Preview</h2>
              </div>
              <p className="mt-1 text-xs text-[var(--room-muted)]/75">
                Test how messages queue safely in IndexedDB when traveling or without signal.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={simulatedOffline}
              onClick={() => setSimulatedOffline(!simulatedOffline)}
              className={`min-h-11 cursor-pointer rounded-full px-5 text-sm font-medium transition-colors ${
                simulatedOffline
                  ? 'bg-[var(--room-accent)] text-[var(--room-ink)]'
                  : 'border border-white/20 bg-black/30 text-[var(--room-text)]'
              }`}
            >
              {simulatedOffline ? 'Offline Preview: ON' : 'Offline Preview: OFF'}
            </button>
          </div>
        </section>

        {/* Privacy & Verified Devices */}
        <section className="rounded-[var(--radius-lg)] border border-[var(--room-muted)]/20 bg-[var(--room-panel)]/78 p-5 text-[var(--room-text)] backdrop-blur-md sm:p-6">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[#9FD1B9]" />
            <h2 className="font-display text-xl font-medium">{encryption.humanLabel}</h2>
          </div>
          <p className="mt-1.5 text-sm leading-relaxed text-[var(--room-muted)]/85">
            {encryption.explanation}
          </p>
          {home && <p className="mt-2 font-mono-meta text-xs text-[var(--room-accent)]">
            Family safety phrase: {encryption.safetyPhrase}
          </p>}

          <h3 className="mt-6 text-xs font-semibold tracking-wider text-[var(--room-muted)]/70 uppercase">
            {home ? 'Your Signed-In Devices' : 'Example devices'}
          </h3>
          <div className="mt-3 divide-y divide-white/10 rounded-[var(--radius-md)] border border-white/12 bg-black/20">
            {devices.map((dev) => (
              <div key={dev.id} className="flex flex-wrap gap-2 items-center justify-between p-3.5 text-sm">
                <div className="flex items-center gap-3">
                  <Smartphone className="h-4.5 w-4.5 text-[var(--room-accent)]" />
                  <div>
                    <p className="font-medium text-[var(--room-text)]">{dev.deviceName}</p>
                    <p className="text-xs text-[var(--room-muted)]/70">
                      {dev.location} · {dev.lastSeen}
                    </p>
                  </div>
                </div>
                <span className="rounded-full bg-[#3B6654]/40 px-2.5 py-0.5 text-xs font-medium text-[#9FD1B9]">
                  {dev.isCurrent ? 'This session' : 'Registered'}
                </span>
                {home && !dev.isCurrent && <button className="glass-link" onClick={async () => {
                  if (!window.confirm('Sign out this device? It will need to sign in again.')) return;
                  try {
                    await apnaaApi.revokeDevice(dev.id);
                    await refreshDevices();
                    pushToast('Device signed out.', 'success');
                  } catch { pushToast('Could not sign out this device.', 'warning'); }
                }}>Sign out</button>}
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};

