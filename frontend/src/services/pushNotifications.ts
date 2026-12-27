/**
 * Web Push notification registration and dispatch.
 *
 * Flow:
 *  1. App calls `registerPush()` after the user has authenticated.
 *  2. We register the service worker, subscribe to push with the VAPID public key,
 *     and POST the PushSubscription to the backend (/api/v1/push/subscribe).
 *  3. The backend stores it and sends push messages via the Web Push protocol.
 *  4. The SW (public/sw.js) receives them and shows the notification.
 *
 * The VITE_VAPID_PUBLIC_KEY env var must be set to the VAPID public key
 * (base64url, 65-byte uncompressed EC point).
 */

const VAPID_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined;

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

let registered = false;

export async function registerPush(): Promise<void> {
  if (registered) return;
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !VAPID_KEY) return;

  try {
    const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
    await navigator.serviceWorker.ready;

    // Don't re-subscribe if we already have a valid subscription.
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') return;
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_KEY),
      });
    }

    // POST the subscription to the backend. Fire-and-forget; failures are non-fatal.
    await fetch('/api/v1/push/subscribe', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-Apnaa': '1' },
      body: JSON.stringify(sub.toJSON()),
    }).catch(() => undefined);

    registered = true;

    // Forward SW navigation messages to the app router.
    navigator.serviceWorker.addEventListener('message', (e) => {
      if (e.data?.type === 'sw_navigate' && typeof e.data.url === 'string') {
        window.location.href = e.data.url;
      }
    });
  } catch {
    // Push unavailable or blocked — degrade gracefully.
  }
}

export async function unregisterPush(): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration('/');
    if (!reg) return;
    const sub = await reg.pushManager.getSubscription();
    if (!sub) return;
    await fetch('/api/v1/push/unsubscribe', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-Apnaa': '1' },
      body: JSON.stringify({ endpoint: sub.endpoint }),
    }).catch(() => undefined);
    await sub.unsubscribe();
    registered = false;
  } catch {
    // ignore
  }
}
