import { useCallback, useEffect, useMemo, useState } from 'react';
import { BellOff, BellRing, Info } from 'lucide-react';
import { Button } from '@/components/common/Button';
import { inputClass } from '@/components/common/FormField';
import { useToast } from '@/components/common/Toast';
import { useSettings } from '@/hooks/useData';
import { useInstallState } from '@/hooks/useInstall';
import {
  alertKey,
  describeNotificationSupport,
  getNotificationChannel,
  type NotificationPermissionState,
} from '@/services/notificationService';
import { setSetting } from '@/services/settingsService';
import { NOTIFY_LEADS, type NotifyLead } from '@/types/settings';
import { isValidTime } from '@/utils/dates';
import { cn } from '@/utils/cn';

const LEAD_LABELS: Record<NotifyLead, string> = {
  0: 'A la hora exacta',
  5: '5 minutos antes',
  10: '10 minutos antes',
  15: '15 minutos antes',
  30: '30 minutos antes',
  60: '1 hora antes',
};

const PERMISSION_TEXT: Record<NotificationPermissionState, string> = {
  granted: 'Permiso concedido.',
  default: 'Al activarlos, el navegador te pedirá permiso.',
  denied:
    'Bloqueaste las notificaciones para esta app. Para recibirlas, permítelas en la configuración del navegador (icono del candado junto a la dirección) o del sistema.',
  unsupported: 'Este navegador no permite notificaciones del sistema. Verás los avisos dentro de la app mientras esté abierta.',
};

/** Texto del estado del permiso, con la causa real cuando el navegador no tiene notificaciones. */
function permissionText(permission: NotificationPermissionState, platform: string, standalone: boolean): string {
  if (permission === 'unsupported' && platform === 'ios')
    return standalone
      ? 'Esta versión de iOS no admite notificaciones web (hace falta iOS 16.4 o posterior). Verás los avisos dentro de la app mientras esté abierta.'
      : 'En iPhone y iPad, primero instala la app (Compartir → Añadir a pantalla de inicio) y ábrela desde su icono para poder activar las notificaciones (iOS 16.4 o posterior).';
  return PERMISSION_TEXT[permission];
}

function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 disabled:opacity-50',
        checked ? 'bg-indigo-600' : 'bg-slate-300 dark:bg-slate-700',
      )}
    >
      <span
        aria-hidden="true"
        className={cn('inline-block h-5 w-5 rounded-full bg-white shadow transition-transform', checked ? 'translate-x-6' : 'translate-x-1')}
      />
    </button>
  );
}

export function NotificationSettings() {
  const toast = useToast();
  const settings = useSettings();
  const install = useInstallState();
  const channel = useMemo(() => getNotificationChannel(), []);
  const [permission, setPermission] = useState<NotificationPermissionState | null>(null);
  const [allDayTime, setAllDayTime] = useState(settings.allDayAlertTime);

  useEffect(() => setAllDayTime(settings.allDayAlertTime), [settings.allDayAlertTime]);

  // El permiso puede cambiarse desde el navegador: se vuelve a leer al volver a la app.
  const refresh = useCallback(() => void channel.getPermission().then(setPermission), [channel]);
  useEffect(() => {
    refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, [refresh]);

  const active = settings.notificationsEnabled && permission === 'granted';

  const toggle = async (enable: boolean) => {
    if (!enable) {
      await setSetting('notificationsEnabled', false);
      return;
    }
    const result = await channel.requestPermission();
    setPermission(result);
    if (result === 'granted') {
      await setSetting('notificationsEnabled', true);
      toast({ message: 'Avisos activados' });
    } else {
      toast({ message: result === 'denied' ? 'El permiso de notificaciones está bloqueado.' : 'No se concedió el permiso.', tone: 'error' });
    }
  };

  const sendTest = async () => {
    try {
      await channel.show({
        key: alertKey('prueba', String(Date.now())),
        reminderId: 'prueba',
        date: '',
        fireAt: Date.now(),
        title: 'Notificación de prueba',
        body: 'Así se verán los avisos de tus recordatorios.',
      });
      toast({ message: 'Notificación de prueba enviada' });
    } catch {
      toast({ message: 'El sistema no permitió mostrar la notificación.', tone: 'error' });
    }
  };

  const saveAllDayTime = (value: string) => {
    setAllDayTime(value);
    if (isValidTime(value)) void setSetting('allDayAlertTime', value);
  };

  const unsupported = permission === 'unsupported';

  return (
    <>
      <div className="flex items-start gap-3 p-4">
        {active ? (
          <BellRing aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-indigo-500" />
        ) : (
          <BellOff aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-slate-400" />
        )}
        <div className="min-w-0 flex-1">
          <p id="notif-label" className="font-medium">
            Notificaciones del sistema
          </p>
          <p className="text-sm text-slate-500 dark:text-slate-400">{permission ? permissionText(permission, install.platform, install.standalone) : 'Comprobando…'}</p>
        </div>
        <Switch
          checked={active}
          onChange={(v) => void toggle(v)}
          label="Notificaciones del sistema"
          disabled={!permission || unsupported || (permission === 'denied' && !settings.notificationsEnabled)}
        />
      </div>

      <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <label htmlFor="notif-lead" className="font-medium">
            Avisar
          </label>
          <p className="text-sm text-slate-500 dark:text-slate-400">Para recordatorios con hora.</p>
        </div>
        <select
          id="notif-lead"
          value={settings.notifyLeadMinutes}
          onChange={(e) => void setSetting('notifyLeadMinutes', Number(e.target.value) as NotifyLead)}
          className={cn(inputClass, 'h-11 sm:w-56')}
        >
          {NOTIFY_LEADS.map((m) => (
            <option key={m} value={m}>
              {LEAD_LABELS[m]}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <label htmlFor="notif-allday" className="font-medium">
            Hora del aviso de "todo el día"
          </label>
          <p className="text-sm text-slate-500 dark:text-slate-400">Para recordatorios sin hora concreta.</p>
        </div>
        <input
          id="notif-allday"
          type="time"
          value={allDayTime}
          onChange={(e) => saveAllDayTime(e.target.value)}
          className={cn(inputClass, 'h-11 appearance-none sm:w-56')}
        />
      </div>

      {active && (
        <div className="p-4">
          <Button size="sm" variant="secondary" onClick={() => void sendTest()}>
            Enviar notificación de prueba
          </Button>
        </div>
      )}

      <div className="flex gap-3 bg-slate-50 p-4 text-sm text-slate-600 dark:bg-slate-800/40 dark:text-slate-300">
        <Info aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-slate-400" />
        <div className="space-y-2">
          <p className="font-medium text-slate-800 dark:text-slate-100">Cómo funcionan los avisos</p>
          <p>{describeNotificationSupport(channel, install.platform, install.standalone)}</p>
          {!channel.worksWhenClosed && (
            <ul className="list-disc space-y-1 pl-5">
              <li>Con la app abierta verás el aviso también dentro de ella, aunque no actives las notificaciones.</li>
              <li>
                Esta app no usa servidores, así que no puede enviarte avisos con la app cerrada. Si te perdiste uno, lo
                verás como atrasado al abrirla.
              </li>
              <li>Para avisos importantes, deja la app abierta o instalada y en segundo plano.</li>
            </ul>
          )}
        </div>
      </div>
    </>
  );
}
