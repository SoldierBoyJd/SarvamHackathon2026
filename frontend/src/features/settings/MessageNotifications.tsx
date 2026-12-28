import { useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import { type ReminderCadence, apnaaApi, ensureLiveContext } from '@/services/apnaaApi';

const supported = () => window.isSecureContext && 'Notification' in window &&
  'serviceWorker' in navigator && 'PushManager' in window;

function bytes(key: string) {
  const raw = key.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(raw.padEnd(Math.ceil(raw.length / 4) * 4, '=')), c => c.charCodeAt(0));
}

export function MessageNotifications() {
  const [status, setStatus] = useState<'checking'|'on'|'off'|'busy'|'unavailable'|'error'>('checking');
  const [notice, setNotice] = useState('');
  const [key, setKey] = useState('');
  const [cadence, setCadence] = useState<ReminderCadence>('off');
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let disposed = false;
    async function check() {
      if (!supported()) {
        setStatus('unavailable');
        setNotice('Use HTTPS and a browser that supports Web Push. On iPhone, open Apnaa from the Home Screen.');
        return;
      }
      await ensureLiveContext();
      const config = await apnaaApi.pushStatus();
      if (disposed) return;
      if (!config.public_key) {
        setStatus('unavailable');
        setNotice('Push is not configured on the server. In-app alerts are still available.');
        return;
      }
      setKey(config.public_key);
      setReady(Boolean(config.reminders_ready));
      setCadence(config.reminder || 'off');
      await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      const registration = await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();
      if (disposed) return;
      const active = existing && config.subscribed && Notification.permission === 'granted';
      setStatus(active ? 'on' : 'off');
      if (Notification.permission === 'denied') setNotice('Allow notifications in your browser’s site settings, then try again.');
    }
    void check().catch(() => {
      if (!disposed) { setStatus('error'); setNotice('Couldn’t check notifications.'); }
    });
    return () => { disposed = true; };
  }, [retry]);

  async function toggle() {
    setNotice('');
    if (status === 'error') {
      setStatus('checking');
      setRetry(r => r + 1);
      return;
    }
    const turnOn = status === 'off';
    setStatus('busy');
    try {
      if (turnOn && await Notification.requestPermission() !== 'granted') {
        setStatus('off');
        setNotice('Allow notifications in your browser’s site settings to enable alerts.');
        return;
      }
      const registration = await navigator.serviceWorker.ready;
      const previous = await registration.pushManager.getSubscription();
      if (!turnOn) {
        await apnaaApi.unsubscribe();
        await previous?.unsubscribe();
      } else {
        // A browser endpoint may still belong to a prior signed-in device.
        await previous?.unsubscribe();
        const subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true, applicationServerKey: bytes(key),
        });
        try {
          const { keys } = subscription.toJSON();
          if (!keys) throw new Error('missing_keys');
          await apnaaApi.subscribe(subscription.endpoint, keys);
        } catch (error) {
          await subscription.unsubscribe();
          throw error;
        }
      }
      setCadence('off');
      setStatus(turnOn ? 'on' : 'off');
      setNotice(turnOn ? 'Notifications are on for this device.' : 'Notifications are off for this device.');
    } catch {
      setStatus('error');
      setNotice('Couldn’t update notifications. Check your connection and permissions.');
    }
  }

  async function changeCadence(next: ReminderCadence) {
    setSaving(true);
    try {
      await apnaaApi.setReminder(next);
      setCadence(next);
      setNotice(next === 'off' ? 'Family reminders are off.' : 'Family reminders saved for this device.');
    } catch {
      setNotice('Couldn’t save your reminder. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  return <section className="flex flex-wrap items-center justify-between gap-4 rounded-[var(--radius-lg)] border border-[var(--room-muted)]/20 bg-[var(--room-panel)]/78 p-5 text-[var(--room-text)] sm:p-6">
    <div className="min-w-0 flex-1 basis-64">
      <h2 className="flex items-center gap-2 font-display text-xl"><Bell size={19}/> Message notifications</h2>
      <p className="mt-1 text-sm text-[var(--room-muted)]" role="status">
        {notice || 'Get alerts on this device when Apnaa is closed. Message contents stay private.'}
      </p>
    </div>
    <button className="glass-link" onClick={toggle} disabled={saving || ['checking','busy','unavailable'].includes(status)}>
      {{ checking:'Checking…', busy:'Updating…', unavailable:'Unavailable', error:'Retry', on:'Turn off', off:'Turn on' }[status]}
    </button>
    <div className="flex w-full flex-wrap items-center justify-between gap-3 border-t border-current/15 pt-4">
      <div className="min-w-0 flex-1 basis-56">
        <label htmlFor="family-reminders" className="font-display text-xl">A little time for family</label>
        <p className="mt-1 text-sm text-[var(--room-muted)]">
          {status !== 'on' ? 'Turn on notifications to choose when to get family prompts.'
            : ready ? 'Ideas for a call, a story or a family ritual at 6:30 pm India time.'
            : 'Scheduled reminders are unavailable right now.'}
        </p>
      </div>
      <select id="family-reminders" className="rounded-xl bg-[#fff5e5] px-3 py-3 text-sm text-[#422313]"
        disabled={status !== 'on' || saving || (!ready && cadence === 'off')}
        value={cadence} onChange={e => void changeCadence(e.target.value as ReminderCadence)}>
        <option value="off">Off</option>
        <option disabled={!ready} value="weekly">Every Sunday</option>
        <option disabled={!ready} value="twice">Wednesday & Sunday</option>
        <option disabled={!ready} value="daily">Every day</option>
      </select>
    </div>
  </section>;
}
