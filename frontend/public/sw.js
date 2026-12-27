self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('push', event => {
  let data;
  try { data = event.data?.json(); } catch { return; }
  if (data?.type !== 'message' || !/^[0-9a-f-]{36}$/i.test(data.thread)) return;
  event.waitUntil(self.registration.showNotification('Apnaa', {
    body: 'You have a new family message.',
    tag: 'message-' + data.thread,
    data: { thread: data.thread },
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const thread = event.notification.data?.thread;
  if (!thread) return;
  event.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const tab of tabs) {
      if (new URL(tab.url).origin !== self.location.origin) continue;
      await tab.focus();
      tab.postMessage({ type: 'open-message', thread });
      return;
    }
    await self.clients.openWindow('/conversations?thread=' + encodeURIComponent(thread));
  })());
});
