// Gestione notifiche push nel service worker dell'app (importato da workbox, vedi vite.config.js)
self.addEventListener('push', (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch { d = { notification: { body: event.data && event.data.text() } }; }
  const n = d.notification || {};
  const link = (d.fcmOptions && d.fcmOptions.link) || (d.data && d.data.link) || '/app/formazione';
  event.waitUntil(self.registration.showNotification(n.title || 'Milano City Championship', {
    body: n.body || '', icon: n.icon || '/icons/icon-192.png', badge: '/icons/icon-192.png', tag: n.tag, data: { link },
  }));
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.link) || '/app/formazione';
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    // finestra già aperta: si porta in primo piano e si apre la formazione (navigate può fallire se la pagina
    // non è ancora controllata dal service worker: in quel caso si apre una finestra nuova)
    const c = list.find((x) => 'focus' in x);
    if (!c) return self.clients.openWindow(url);
    return c.focus().then((w) => (w && w.navigate ? w.navigate(url) : self.clients.openWindow(url))).catch(() => self.clients.openWindow(url));
  }));
});
