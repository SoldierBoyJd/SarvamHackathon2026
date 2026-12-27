// Apnaa service worker — handles Web Push notifications.
// Keep this file tiny; it only does push dispatch.

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  if (!event.data) return;
  let data;
  try { data = event.data.json(); } catch { return; }

  const { type, title, body, tag, url } = data;
  if (!title) return;

  const icon = '/images/apnaa-icon-192.png';
  const badge = '/images/apnaa-badge-96.png';

  const options = {
    body: body || '',
    tag: tag || type || 'apnaa',
    icon,
    badge,
    data: { url: url || '/' },
    requireInteraction: type === 'call',
    vibrate: type === 'call' ? [300, 100, 300, 100, 300] : [100],
    actions: type === 'call'
      ? [{ action: 'answer', title: 'Answer' }, { action: 'decline', title: 'Decline' }]
      : [],
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = (event.notification.data?.url) || '/';

  if (event.action === 'decline') return; // ignore decline — the caller will time out

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if (new URL(client.url).origin === self.location.origin) {
          client.focus();
          client.postMessage({ type: 'sw_navigate', url: target });
          return;
        }
      }
      return self.clients.openWindow(target);
    }),
  );
});
