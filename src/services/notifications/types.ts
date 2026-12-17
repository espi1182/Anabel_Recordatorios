import type { ReminderAlert } from './alerts';

/** Estado del permiso de notificaciones del sistema. */
export type NotificationPermissionState = 'granted' | 'default' | 'denied' | 'unsupported';

/**
 * Canal de notificaciones. La app trabaja contra esta interfaz; hay dos implementaciones:
 *
 *  - `web`: API Notification + service worker. Solo puede avisar mientras la app está
 *    abierta (o en segundo plano reciente): un navegador no ejecuta código de una web
 *    cerrada, y sin servidor de push no hay forma de despertarla.
 *  - `native`: Capacitor Local Notifications. El sistema operativo guarda los avisos
 *    programados y los muestra aunque la app esté cerrada.
 */
export interface NotificationChannel {
  readonly kind: 'web' | 'native';
  /** true si los avisos programados llegan con la app cerrada. */
  readonly worksWhenClosed: boolean;
  getPermission(): Promise<NotificationPermissionState>;
  /** Debe llamarse desde un gesto del usuario (pulsar un botón). */
  requestPermission(): Promise<NotificationPermissionState>;
  /** Muestra un aviso ahora mismo. */
  show(alert: ReminderAlert): Promise<void>;
  /**
   * Solo canales que funcionan con la app cerrada: sustituye toda la programación
   * pendiente por esta lista de avisos futuros.
   */
  syncSchedule?(alerts: readonly ReminderAlert[]): Promise<void>;
}

/** Dirección que abre el detalle de una ocurrencia (al tocar la notificación). */
export function reminderUrl(alert: Pick<ReminderAlert, 'reminderId' | 'date'>): string {
  return `/?recordatorio=${encodeURIComponent(alert.reminderId)}&fecha=${alert.date}`;
}
