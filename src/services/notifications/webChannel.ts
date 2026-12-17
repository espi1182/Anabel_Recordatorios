import type { ReminderAlert } from './alerts';
import { reminderUrl, type NotificationChannel, type NotificationPermissionState } from './types';

/*
 * Canal web: notificaciones del sistema mostradas por la propia página.
 *
 * - Se muestran con `ServiceWorkerRegistration.showNotification` (obligatorio en
 *   Chrome Android, donde `new Notification()` no está permitido). Si no hay
 *   service worker (modo desarrollo), se usa `new Notification()`.
 * - Al tocarla, el service worker (public/sw-notifications.js) enfoca la app y
 *   abre el detalle del recordatorio.
 * - `tag` = clave del aviso: si dos pestañas avisan a la vez, el sistema muestra una sola.
 * - Si el navegador no tiene la API (Safari en iPhone sin instalar la app, navegadores
 *   antiguos…), el canal informa "unsupported" y la app avisa solo dentro de la página.
 */

/** Safari antiguo usaba un callback en lugar de una promesa. */
function askPermission(): Promise<NotificationPermission> {
  return new Promise((resolve) => {
    const maybe = Notification.requestPermission((p) => resolve(p));
    if (maybe && typeof maybe.then === 'function') void maybe.then(resolve, () => resolve(Notification.permission));
  });
}

function supported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

function currentPermission(): NotificationPermissionState {
  if (!supported()) return 'unsupported';
  return Notification.permission as NotificationPermissionState;
}

export const webChannel: NotificationChannel = {
  kind: 'web',
  worksWhenClosed: false,

  async getPermission() {
    return currentPermission();
  },

  async requestPermission() {
    if (!supported()) return 'unsupported';
    if (Notification.permission !== 'default') return currentPermission();
    return (await askPermission()) as NotificationPermissionState;
  },

  async show(alert: ReminderAlert) {
    if (currentPermission() !== 'granted') return;
    const options: NotificationOptions = {
      body: alert.body,
      tag: alert.key,
      icon: '/icons/pwa-192x192.png',
      badge: '/icons/pwa-192x192.png',
      lang: 'es',
      data: { reminderId: alert.reminderId, date: alert.date, url: reminderUrl(alert) },
    };
    // 1. Por el service worker (único método válido en Chrome Android).
    try {
      const registration = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
      if (registration?.active && typeof registration.showNotification === 'function') {
        await registration.showNotification(alert.title, options);
        return;
      }
    } catch {
      /* se intenta el método directo */
    }
    // 2. Directamente desde la página (escritorio sin service worker, p. ej. navegación privada en Firefox).
    //    Si tampoco se permite, el error llega a quien llamó: el aviso dentro de la app ya se mostró.
    const n = new Notification(alert.title, options);
    n.onclick = () => {
      window.focus();
      window.location.assign(reminderUrl(alert));
      n.close();
    };
  },
};
