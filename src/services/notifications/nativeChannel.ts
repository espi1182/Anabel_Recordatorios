import type { ReminderAlert } from './alerts';
import { reminderUrl, type NotificationChannel, type NotificationPermissionState } from './types';

/*
 * Canal nativo: Capacitor Local Notifications (@capacitor/local-notifications).
 *
 * Solo se activa si la app se ejecuta dentro de un contenedor nativo de Capacitor
 * (iOS / Android). En el navegador no existe `window.Capacitor` y se usa el canal web.
 * Se accede al plugin a través del objeto global que inyecta Capacitor, así que la
 * versión web no depende de ningún paquete nativo. Pasos de integración en
 * docs/NOTIFICACIONES.md.
 *
 * El sistema operativo conserva los avisos programados y los muestra con la app
 * cerrada. iOS admite como máximo 64 pendientes, por eso se programan solo los próximos.
 */

/** Máximo de avisos programados a la vez (límite de iOS: 64). */
export const NATIVE_SCHEDULE_LIMIT = 60;

interface LocalNotificationSchema {
  id: number;
  title: string;
  body: string;
  schedule?: { at: Date; allowWhileIdle?: boolean };
  extra?: unknown;
}

interface LocalNotificationsPlugin {
  checkPermissions(): Promise<{ display: string }>;
  requestPermissions(): Promise<{ display: string }>;
  schedule(options: { notifications: LocalNotificationSchema[] }): Promise<unknown>;
  getPending(): Promise<{ notifications: { id: number }[] }>;
  cancel(options: { notifications: { id: number }[] }): Promise<void>;
  addListener(
    event: 'localNotificationActionPerformed',
    cb: (e: { notification: { extra?: { url?: string } } }) => void,
  ): Promise<unknown>;
}

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  Plugins?: { LocalNotifications?: LocalNotificationsPlugin };
}

function plugin(): LocalNotificationsPlugin | null {
  const cap = (globalThis as { Capacitor?: CapacitorGlobal }).Capacitor;
  if (!cap?.isNativePlatform?.()) return null;
  return cap.Plugins?.LocalNotifications ?? null;
}

export function isNativeAvailable(): boolean {
  return plugin() !== null;
}

/** Id numérico estable (32 bits con signo positivo) a partir de la clave del aviso. */
export function numericId(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 1) || 1;
}

function mapPermission(display: string): NotificationPermissionState {
  if (display === 'granted') return 'granted';
  if (display === 'denied') return 'denied';
  return 'default';
}

function toNative(alert: ReminderAlert): LocalNotificationSchema {
  return {
    id: numericId(alert.key),
    title: alert.title,
    body: alert.body,
    schedule: { at: new Date(alert.fireAt), allowWhileIdle: true },
    extra: { url: reminderUrl(alert) },
  };
}

let listening = false;

export const nativeChannel: NotificationChannel = {
  kind: 'native',
  worksWhenClosed: true,

  async getPermission() {
    const p = plugin();
    return p ? mapPermission((await p.checkPermissions()).display) : 'unsupported';
  },

  async requestPermission() {
    const p = plugin();
    return p ? mapPermission((await p.requestPermissions()).display) : 'unsupported';
  },

  async show(alert) {
    const p = plugin();
    if (!p) return;
    await p.schedule({ notifications: [{ ...toNative(alert), schedule: undefined }] });
  },

  async syncSchedule(alerts) {
    const p = plugin();
    if (!p) return;
    if (!listening) {
      listening = true;
      // Al tocar la notificación, abre el detalle del recordatorio.
      await p.addListener('localNotificationActionPerformed', (e) => {
        const url = e.notification.extra?.url;
        if (url) window.location.assign(url);
      });
    }
    const pending = await p.getPending();
    if (pending.notifications.length) await p.cancel({ notifications: pending.notifications.map((n) => ({ id: n.id })) });
    const next = alerts.slice(0, NATIVE_SCHEDULE_LIMIT).map(toNative);
    if (next.length) await p.schedule({ notifications: next });
  },
};
