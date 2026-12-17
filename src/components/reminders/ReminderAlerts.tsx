import { useCallback, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useToast } from '@/components/common/Toast';
import { useReminderAlerts } from '@/hooks/useReminderAlerts';
import type { ReminderAlert } from '@/services/notificationService';
import { isValidDateKey } from '@/utils/dates';
import { useReminderEditor } from './ReminderEditorContext';

/**
 * Sin interfaz propia:
 *  - muestra cada aviso también dentro de la app (útil si no hay permiso de notificaciones);
 *  - abre el detalle al tocar una notificación (mensaje del service worker o ?recordatorio=…).
 */
export function ReminderAlerts() {
  const toast = useToast();
  const { openDetailFor } = useReminderEditor();
  const { pathname, search } = useLocation();
  const navigate = useNavigate();

  const onAlert = useCallback(
    (alert: ReminderAlert) =>
      toast({
        message: `${alert.title} · ${alert.body}`,
        tone: 'reminder',
        durationMs: 15_000,
        action: { label: 'Ver', onClick: () => openDetailFor(alert.reminderId, alert.date) },
      }),
    [toast, openDetailFor],
  );
  useReminderAlerts(onAlert);

  // Notificación tocada con la app cerrada: se abre /?recordatorio=ID&fecha=AAAA-MM-DD
  useEffect(() => {
    const params = new URLSearchParams(search);
    const id = params.get('recordatorio');
    if (!id) return;
    const date = params.get('fecha');
    navigate(pathname, { replace: true });
    openDetailFor(id, date && isValidDateKey(date) ? date : null);
  }, [search, pathname, navigate, openDetailFor]);

  // Notificación tocada con la app abierta: el service worker la enfoca y envía un mensaje.
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const onMessage = (e: MessageEvent) => {
      const data = e.data as { type?: string; reminderId?: string; date?: string } | null;
      if (data?.type === 'open-reminder' && data.reminderId)
        openDetailFor(data.reminderId, data.date && isValidDateKey(data.date) ? data.date : null);
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, [openDetailFor]);

  return null;
}
