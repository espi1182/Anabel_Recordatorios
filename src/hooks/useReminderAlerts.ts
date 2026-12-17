import { useEffect, useMemo, useRef, useState } from 'react';
import { useCompletionIndex, useReminders, useSettings } from '@/hooks/useData';
import {
  computeAlerts,
  getNotificationChannel,
  markNotified,
  wasNotified,
  type ReminderAlert,
} from '@/services/notificationService';

/** Avisos vencidos hace poco que aún se muestran al abrir la app (p. ej. tras reiniciar el navegador). */
export const CATCH_UP_MS = 15 * 60 * 1000;
/** Hasta dónde se programa por adelantado en el canal nativo. */
const NATIVE_HORIZON_MS = 30 * 24 * 60 * 60 * 1000;
/** setTimeout no admite esperas mayores (~24,8 días). */
const MAX_TIMEOUT_MS = 2_147_483_000;

/**
 * Vigila los recordatorios y dispara sus avisos a su hora.
 *
 * Canal web: un temporizador apunta al siguiente aviso. Funciona mientras la app está
 * abierta; en segundo plano el navegador puede retrasar el temporizador hasta ~1 min.
 * Al volver a la app se revisa de nuevo. Los avisos de hace más de 15 min no se
 * muestran: esos recordatorios ya aparecen como atrasados en la app.
 *
 * Canal nativo (Capacitor): además se entrega al sistema la lista de los próximos
 * avisos, que llegan con la app cerrada.
 *
 * `onAlert` se llama para cada aviso (para mostrarlo también dentro de la app).
 */
export function useReminderAlerts(onAlert: (alert: ReminderAlert) => void): void {
  const settings = useSettings();
  const reminders = useReminders();
  const index = useCompletionIndex();
  const channel = useMemo(() => getNotificationChannel(), []);
  const [tick, setTick] = useState(0);
  const onAlertRef = useRef(onAlert);
  onAlertRef.current = onAlert;

  // Al volver a la app (los temporizadores en segundo plano pueden haberse retrasado o congelado).
  useEffect(() => {
    const wake = () => document.visibilityState === 'visible' && setTick((t) => t + 1);
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('focus', wake);
    return () => {
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('focus', wake);
    };
  }, []);

  useEffect(() => {
    if (!reminders || !index) return;
    const now = Date.now();
    const lastChange = new Map(reminders.map((r) => [r.id, Date.parse(r.updatedAt)]));

    // 1. Avisos que tocan ya. No se avisa de algo creado o editado después de su hora de aviso.
    const due = computeAlerts(reminders, index, now - CATCH_UP_MS, now, settings).filter(
      (a) => a.fireAt >= (lastChange.get(a.reminderId) ?? 0) && !wasNotified(a.key),
    );
    for (const alert of due) {
      if (!markNotified(alert.key, now)) continue;
      onAlertRef.current(alert);
      if (settings.notificationsEnabled && channel.kind === 'web') void channel.show(alert).catch(() => {});
    }

    // 2. Siguiente aviso: temporizador exacto.
    const upcoming = computeAlerts(reminders, index, now, now + MAX_TIMEOUT_MS, settings);
    if (upcoming.length === 0) return;
    const delay = Math.min(upcoming[0].fireAt - now + 250, MAX_TIMEOUT_MS);
    const id = window.setTimeout(() => setTick((t) => t + 1), delay);
    return () => window.clearTimeout(id);
  }, [reminders, index, settings, channel, tick]);

  // Canal nativo: el sistema operativo guarda la programación.
  useEffect(() => {
    if (!channel.syncSchedule || !reminders || !index) return;
    const now = Date.now();
    const list = settings.notificationsEnabled
      ? computeAlerts(reminders, index, now, now + NATIVE_HORIZON_MS, settings)
      : [];
    void channel.syncSchedule(list).catch((err) => console.warn('No se pudieron programar los avisos:', err));
  }, [reminders, index, settings, channel]);
}
