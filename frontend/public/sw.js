// Only the read-only reader and its immutable build assets are cached.
// Never cache session, API, invitation or authenticated navigation responses.
const readerCache = 'apnaa-question-reader-v2';
const readerPath = '/offline.html';
async function installReader() {
  const response = await fetch(readerPath, {cache:'reload'});
  if (!response.ok) return;
  const html = await response.text();
  const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[\w.-]+\.(?:js|css))"/g)]
    .map(match => match[1]);
  if (!assets.length) return;
  const cache = await caches.open(readerCache);
  await cache.addAll([...new Set(assets)]);
  // Static hosts may redirect /offline.html to /offline. A redirected
  // response cannot be replayed for a navigation with manual redirects.
  await cache.put(readerPath, new Response(html, {
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  }));
}
self.addEventListener('install', event => event.waitUntil(
  installReader().catch(() => {}).then(() => self.skipWaiting())
));
self.addEventListener('activate', event => event.waitUntil(Promise.all([
  self.clients.claim(), caches.delete('apnaa-question-reader-v1'),
])));
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/assets/') && /\.(js|css)$/.test(url.pathname)) {
    event.respondWith(caches.match(req, {cacheName:readerCache}).then(hit => hit || fetch(req)));
  } else if (req.mode === 'navigate' && ['/', '/activities', '/activities/', readerPath].includes(url.pathname)) {
    event.respondWith(fetch(req).catch(async () =>
      await caches.match(readerPath, {cacheName:readerCache}) || Response.error()));
  }
});

const reminders = [
  ['Chai break together?', 'Call someone who always asks if you’ve eaten.', '/calls'],
  ['One photo, a whole story', 'Pick an old photo. Who remembers what happened next?', '/memories'],
  ['Where did it begin?', 'Ask who started a favourite family tradition. Save their story.', '/roots'],
  ['Save a seat for Sunday', 'Pick a time for everyone to catch up over chai.', '/together'],
  ['Pass the phone around', 'Try today’s family question. A ten-second voice note is enough.', '/activities'],
  ['A recipe worth keeping', 'Write down the family recipe that starts with “just a pinch”.', '/memories'],
];
const icons = { icon: '/apnaa-192.png', badge: '/favicon.png' };
self.addEventListener('push', event => {
  let data;
  try { data = event.data?.json(); } catch { return; }
  if (data?.type === 'reminder' && Number.isInteger(data.card) && reminders[data.card]) {
    const [title, body] = reminders[data.card];
    event.waitUntil(self.registration.showNotification(title, {
      ...icons, body, tag: 'apnaa-reminder', data: { card: data.card },
    }));
    return;
  }
  if (data?.type !== 'message' || !/^[0-9a-f-]{36}$/i.test(data.thread)) return;
  event.waitUntil(self.registration.showNotification('Apnaa', {
    ...icons,
    body: 'You have a new family message.',
    tag: 'message-' + data.thread,
    data: { thread: data.thread },
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const thread = event.notification.data?.thread;
  const card = event.notification.data?.card;
  const path = Number.isInteger(card) && reminders[card]?.[2];
  if (!path && !/^[0-9a-f-]{36}$/i.test(thread)) return;
  event.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const tab of tabs) {
      if (new URL(tab.url).origin !== self.location.origin) continue;
      await tab.focus();
      tab.postMessage(path ? { type: 'open-reminder', path } : { type: 'open-message', thread });
      return;
    }
    await self.clients.openWindow(path || '/conversations?thread=' + encodeURIComponent(thread));
  })());
});
