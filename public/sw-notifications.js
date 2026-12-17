/*
 * Se incorpora al service worker generado por Workbox (vite.config.ts → workbox.importScripts).
 * Al tocar una notificación de un recordatorio:
 *  - si la app está abierta, la enfoca y le pide abrir el detalle;
 *  - si no, abre la app directamente en el detalle (/?recordatorio=…&fecha=…).
 * No hace ninguna petición de red.
 */
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  if (!data.reminderId) return;
  const target = new URL(data.url || '/', self.location.origin).href;

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const client = windows.find((c) => new URL(c.url).origin === self.location.origin);
      if (client) {
        await client.focus();
        client.postMessage({ type: 'open-reminder', reminderId: data.reminderId, date: data.date });
        return;
      }
      await self.clients.openWindow(target);
    })(),
  );
});
