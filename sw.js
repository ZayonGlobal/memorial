// Memorial service worker: makes the site installable and shows the family's
// alerts for new tributes and photos. It does not cache pages or data.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Odusina Israel Memorial', {
    body: d.body || '',
    icon: '/assets/img/icon-192.png',
    badge: '/assets/img/badge-96.png',
    tag: d.tag || undefined,
    renotify: !!d.tag,
    data: { url: d.url || '/admin?v=moderation' }
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '/admin?v=moderation', self.location.origin).href;
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) {
      if (new URL(w.url).pathname.startsWith('/admin')) { try { await w.navigate(url); } catch {} return w.focus(); }
    }
    return self.clients.openWindow(url);
  })());
});
