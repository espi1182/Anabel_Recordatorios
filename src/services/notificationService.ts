/**
 * Punto de entrada de las notificaciones: elige el canal (web o nativo con Capacitor)
 * y reexporta el cálculo de avisos. Detalles y limitaciones en docs/NOTIFICACIONES.md.
 */
import { isNativeAvailable, nativeChannel } from './notifications/nativeChannel';
import type { NotificationChannel } from './notifications/types';
import { webChannel } from './notifications/webChannel';

export type { NotificationChannel, NotificationPermissionState } from './notifications/types';
export { reminderUrl } from './notifications/types';
export { alertKey, alertTime, computeAlerts, type ReminderAlert } from './notifications/alerts';
export { wasNotified, markNotified } from './notifications/notifiedLog';

/** Canal disponible: nativo dentro de Capacitor; web en cualquier navegador. */
export function getNotificationChannel(): NotificationChannel {
  return isNativeAvailable() ? nativeChannel : webChannel;
}

export type NotificationPlatform = 'ios' | 'android' | 'desktop' | 'other';

/** Explicación honesta de lo que se puede esperar en cada caso. */
export function describeNotificationSupport(
  channel: NotificationChannel,
  platform: NotificationPlatform,
  standalone: boolean,
): string {
  if (channel.worksWhenClosed)
    return 'Los avisos los programa el sistema y llegan aunque la aplicación esté cerrada.';
  if (platform === 'ios' && !standalone)
    return 'En iPhone y iPad las notificaciones solo funcionan con la app instalada en la pantalla de inicio (iOS 16.4 o posterior).';
  return 'Los avisos llegan mientras la aplicación está abierta, aunque sea en segundo plano. Si la cierras por completo, el navegador no puede avisarte.';
}
