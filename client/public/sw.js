// Notifications du téléphone et ouverture sans réseau.
const CACHE = 'dorek-1';
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(['/', '/icon-192.png']))); self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api')) return;
  const keep = r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request.mode === 'navigate' ? '/' : e.request, c)); } return r; };
  if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).then(keep).catch(() => caches.match('/')));
  else if (u.pathname.startsWith('/assets/')) e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(keep)));
});
self.addEventListener('push', e => {
  const d = e.data ? e.data.json() : {};
  e.waitUntil(self.registration.showNotification(d.title || 'Dorek', { body: d.body, tag: d.tag, renotify: true, icon: '/icon-192.png', badge: '/icon-192.png', lang: d.lang, dir: d.lang === 'ar' ? 'rtl' : 'ltr', vibrate: d.urgent ? [400, 150, 400, 150, 600] : [200], requireInteraction: !!d.urgent, data: { url: d.url || '/' } }));
});
self.addEventListener('notificationclick', e => { e.notification.close(); const url = e.notification.data.url; e.waitUntil(self.clients.matchAll({ type: 'window' }).then(l => { const c = l.find(x => 'navigate' in x); return c ? c.navigate(url).then(x => (x || c).focus()) : self.clients.openWindow(url); })); });
