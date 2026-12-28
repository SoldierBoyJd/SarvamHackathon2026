self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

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
