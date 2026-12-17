import { addDays } from 'date-fns';
import type { Reminder, ReminderView } from '@/types/reminder';
import type { AppSettings } from '@/types/settings';
import { combineDateTime, formatTime, toDateKey } from '@/utils/dates';
import { expandOccurrences, type CompletionIndex } from '@/utils/occurrences';

/** Un aviso concreto: una ocurrencia de un recordatorio en un instante. */
export interface ReminderAlert {
  /** Identificador estable: `${reminderId}@${fecha}`. Evita avisar dos veces lo mismo. */
  key: string;
  reminderId: string;
  /** Fecha de la ocurrencia ('yyyy-MM-dd'). */
  date: string;
  /** Instante del aviso (ms desde 1970). */
  fireAt: number;
  title: string;
  body: string;
}

export const alertKey = (reminderId: string, date: string) => `${reminderId}@${date}`;

type AlertSettings = Pick<AppSettings, 'notifyLeadMinutes' | 'allDayAlertTime' | 'timeFormat'>;

/**
 * Instante del aviso de una ocurrencia:
 *  - con hora: la hora menos la antelación elegida;
 *  - de "todo el día": a la hora fijada en Configuración (sin antelación).
 */
export function alertTime(v: Pick<ReminderView, 'date' | 'time'>, s: AlertSettings): number {
  if (!v.time) return combineDateTime(v.date, s.allDayAlertTime).getTime();
  return combineDateTime(v.date, v.time).getTime() - s.notifyLeadMinutes * 60_000;
}

function alertBody(v: ReminderView, s: AlertSettings): string {
  const when = v.time
    ? s.notifyLeadMinutes > 0
      ? `En ${s.notifyLeadMinutes === 60 ? '1 hora' : `${s.notifyLeadMinutes} min`} (${formatTime(v.time, s.timeFormat)})`
      : `Ahora (${formatTime(v.time, s.timeFormat)})`
    : 'Hoy, todo el día';
  const detail = v.description.trim();
  return detail ? `${when} · ${detail.length > 120 ? `${detail.slice(0, 117)}…` : detail}` : when;
}

/**
 * Avisos (de ocurrencias no completadas) con instante en el intervalo (from, to].
 * Ordenados por instante. Sirve para disparar los inmediatos y para programar
 * con antelación en una plataforma nativa.
 */
export function computeAlerts(
  reminders: readonly Reminder[],
  index: CompletionIndex,
  from: number,
  to: number,
  settings: AlertSettings,
): ReminderAlert[] {
  // Margen de un día por la antelación (un aviso a las 23:30 puede ser de un recordatorio de mañana a las 00:15).
  const fromKey = toDateKey(addDays(new Date(from), -1));
  const toKey = toDateKey(addDays(new Date(to), 1));
  const alerts: ReminderAlert[] = [];
  for (const v of expandOccurrences(reminders, index, fromKey, toKey)) {
    if (v.status === 'completed') continue;
    const fireAt = alertTime(v, settings);
    if (fireAt <= from || fireAt > to) continue;
    alerts.push({
      key: alertKey(v.id, v.date),
      reminderId: v.id,
      date: v.date,
      fireAt,
      title: v.title,
      body: alertBody(v, settings),
    });
  }
  return alerts.sort((a, b) => a.fireAt - b.fireAt || a.title.localeCompare(b.title, 'es'));
}
