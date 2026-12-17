import {
  addDays,
  addMonths,
  addWeeks,
  differenceInCalendarDays,
  differenceInCalendarMonths,
  format,
  startOfWeek,
  subDays,
  subMonths,
} from 'date-fns';
import { es } from 'date-fns/locale';
import type { Reminder, RepeatRule, RepeatUnit } from '@/types/reminder';
import type { DateFormat } from '@/types/settings';
import { formatDate, isValidDateKey, parseDateKey, toDateKey } from './dates';
import { getDueDate } from './reminderLogic';

/*
 * Motor de repeticiones.
 *
 * Las ocurrencias NO se guardan: se calculan a partir de la fecha de inicio
 * (`reminder.date`) y de la regla. Así es imposible duplicar eventos, y editar la
 * regla actualiza toda la serie. Solo se guardan las ocurrencias completadas
 * (tabla `completedOccurrences`, con índice único [reminderId+occurrenceDate]).
 *
 * Reglas:
 *  - Diaria / Semanal / Mensual / Anual: cada 1 día / semana / mes / año.
 *  - Personalizada: cada N días / semanas / meses / años.
 *  - Semanal: en los días de la semana elegidos (si no hay, el día de la fecha de inicio).
 *  - Mensual: el mismo día del mes; si el mes no lo tiene (31 en abril), el último día.
 *    Se calcula siempre desde la fecha de inicio, sin arrastrar el ajuste (31 ene → 28 feb → 31 mar).
 *  - Anual: igual; un 29 de febrero pasa al 28 en años no bisiestos.
 *  - Termina tras `count` ocurrencias (la primera cuenta) y/o en `endDate` (incluida).
 */

const FREQUENCY_UNIT: Record<Exclude<RepeatRule['frequency'], 'none' | 'custom'>, RepeatUnit> = {
  daily: 'day',
  weekly: 'week',
  monthly: 'month',
  yearly: 'year',
};

/** Límite de seguridad para cualquier recorrido de una serie infinita. */
const MAX_STEPS = 100_000;

export interface EffectiveRule {
  unit: RepeatUnit;
  interval: number;
  /** 0 = domingo … 6 = sábado. Solo para `unit === 'week'`. */
  weekdays: number[];
  endDate: string | null;
  count: number | null;
}

export function isRecurring(r: { repeat: Pick<RepeatRule, 'frequency'> }): boolean {
  return r.repeat.frequency !== 'none';
}

/** Regla normalizada, o null si no se repite. */
export function effectiveRule(rule: RepeatRule, startKey: string): EffectiveRule | null {
  if (rule.frequency === 'none') return null;
  const custom = rule.frequency === 'custom';
  const unit = rule.frequency === 'custom' ? rule.unit : FREQUENCY_UNIT[rule.frequency];
  const interval = custom ? Math.max(1, Math.floor(rule.interval) || 1) : 1;
  let weekdays: number[] = [];
  if (unit === 'week') {
    weekdays = [...new Set(rule.weekdays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))];
    if (weekdays.length === 0) weekdays = [parseDateKey(startKey).getDay()];
  }
  return { unit, interval, weekdays, endDate: rule.endDate, count: rule.count };
}

/** Posición del día dentro de una semana que empieza en lunes (lunes = 0). */
const mondayIndex = (jsDay: number) => (jsDay + 6) % 7;

/**
 * Recorre las ocurrencias en orden, empezando por la primera >= `fromKey`.
 * Salta directamente a `fromKey` sin recorrer las anteriores (el número de
 * ocurrencia se calcula, así que `count` se respeta igualmente).
 */
export function* iterateOccurrences(rule: RepeatRule, startKey: string, fromKey: string = startKey): Generator<string> {
  if (!isValidDateKey(startKey)) return;
  const lowKey = fromKey > startKey ? fromKey : startKey;
  const eff = effectiveRule(rule, startKey);

  if (!eff) {
    if (startKey >= lowKey) yield startKey;
    return;
  }

  const { interval, count, endDate } = eff;
  const withinLimits = (key: string, index: number) =>
    (count == null || index < count) && (endDate == null || key <= endDate);

  const start = parseDateKey(startKey);
  const from = parseDateKey(lowKey);

  if (eff.unit === 'week') {
    const offsets = eff.weekdays.map(mondayIndex).sort((a, b) => a - b);
    const week0 = startOfWeek(start, { weekStartsOn: 1 });
    const startOffset = mondayIndex(start.getDay());
    const firstWeek = offsets.filter((o) => o >= startOffset);
    let w = Math.max(0, Math.floor(differenceInCalendarDays(from, week0) / (7 * interval)));

    for (let step = 0; step < MAX_STEPS; step++, w++) {
      const weekStart = addWeeks(week0, w * interval);
      const days = w === 0 ? firstWeek : offsets;
      for (let i = 0; i < days.length; i++) {
        const index = w === 0 ? i : firstWeek.length + (w - 1) * offsets.length + i;
        const key = toDateKey(addDays(weekStart, days[i]));
        if (!withinLimits(key, index)) return;
        if (key >= lowKey) yield key;
      }
    }
    return;
  }

  const monthsPerStep = eff.unit === 'year' ? 12 * interval : interval;
  const at = (k: number) => (eff.unit === 'day' ? addDays(start, k * interval) : addMonths(start, k * monthsPerStep));

  let k = 0;
  if (from > start) {
    k =
      eff.unit === 'day'
        ? Math.floor(differenceInCalendarDays(from, start) / interval)
        : Math.max(0, Math.floor(differenceInCalendarMonths(from, start) / monthsPerStep) - 1);
  }
  for (let step = 0; step < MAX_STEPS; step++, k++) {
    const key = toDateKey(at(k));
    if (!withinLimits(key, k)) return;
    if (key >= lowKey) yield key;
  }
}

/** Ocurrencias entre `fromKey` y `toKey` (ambas incluidas). */
export function occurrencesBetween(
  rule: RepeatRule,
  startKey: string,
  fromKey: string,
  toKey: string,
  max = 1000,
): string[] {
  const out: string[] = [];
  for (const key of iterateOccurrences(rule, startKey, fromKey)) {
    if (key > toKey || out.length >= max) break;
    out.push(key);
  }
  return out;
}

/** Las siguientes `n` ocurrencias desde `fromKey` (incluida). */
export function nextOccurrences(rule: RepeatRule, startKey: string, fromKey: string, n: number): string[] {
  const out: string[] = [];
  if (n <= 0) return out;
  for (const key of iterateOccurrences(rule, startKey, fromKey)) {
    out.push(key);
    if (out.length >= n) break;
  }
  return out;
}

/** ¿Es `key` una fecha en la que ocurre la serie? */
export function isOccurrence(rule: RepeatRule, startKey: string, key: string): boolean {
  if (!isValidDateKey(key)) return false;
  return iterateOccurrences(rule, startKey, key).next().value === key;
}

/** Fecha desde la que buscar hacia atrás para no perder la última ocurrencia pasada. */
function lookBehind(eff: EffectiveRule, now: Date): string {
  switch (eff.unit) {
    case 'day':
      return toDateKey(subDays(now, 2 * eff.interval));
    case 'week':
      return toDateKey(subDays(now, 14 * eff.interval));
    case 'month':
      return toDateKey(subMonths(now, 2 * eff.interval));
    case 'year':
      return toDateKey(subMonths(now, 24 * eff.interval));
  }
}

/**
 * Ocurrencia "actual" de una serie, la que se muestra en listas y contadores:
 *  - si la última ocurrencia ya vencida no está completada → esa (atrasada);
 *  - si no, la siguiente ocurrencia futura sin completar.
 * Las ocurrencias vencidas más antiguas no se acumulan como atrasadas (siguen
 * visibles en el calendario). Devuelve null si la serie terminó por completo.
 */
export function currentOccurrence(
  r: Pick<Reminder, 'date' | 'time' | 'repeat'>,
  isDone: (key: string) => boolean,
  now: Date,
): string | null {
  const eff = effectiveRule(r.repeat, r.date);
  if (!eff) return isDone(r.date) ? null : r.date;

  const nowMs = now.getTime();
  let lastPast: string | null = null;
  let steps = 0;
  for (const key of iterateOccurrences(r.repeat, r.date, lookBehind(eff, now))) {
    if (++steps > 5000) break;
    if (getDueDate({ date: key, time: r.time }).getTime() < nowMs) {
      lastPast = key;
      continue;
    }
    if (lastPast && !isDone(lastPast)) return lastPast;
    if (!isDone(key)) return key;
  }
  return lastPast && !isDone(lastPast) ? lastPast : null;
}

// ───────────────────────── Textos ─────────────────────────

export const WEEKDAY_NAMES = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'] as const;
/** Orden de presentación: lunes primero. */
export const WEEKDAYS_MONDAY_FIRST = [1, 2, 3, 4, 5, 6, 0] as const;

function joinSpanish(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} y ${items[items.length - 1]}`;
}

function describeWeekdays(weekdays: number[]): string {
  const sorted = [...weekdays].sort((a, b) => mondayIndex(a) - mondayIndex(b));
  const key = sorted.join(',');
  if (key === '1,2,3,4,5') return 'de lunes a viernes';
  if (key === '6,0') return 'los fines de semana';
  if (sorted.length === 7) return 'todos los días';
  return `el ${joinSpanish(sorted.map((d) => WEEKDAY_NAMES[d]))}`;
}

/** Descripción legible, p. ej. "Cada 2 semanas el lunes y jueves, 10 veces". */
export function describeRepeat(rule: RepeatRule, startKey: string, dateFormat: DateFormat = 'dd/MM/yyyy'): string {
  const eff = effectiveRule(rule, startKey);
  if (!eff || !isValidDateKey(startKey)) return 'No se repite';
  const start = parseDateKey(startKey);
  const n = eff.interval;
  let text: string;

  switch (eff.unit) {
    case 'day':
      text = n === 1 ? 'Todos los días' : `Cada ${n} días`;
      break;
    case 'week': {
      const days = describeWeekdays(eff.weekdays);
      text = n === 1 ? `Cada semana ${days}` : `Cada ${n} semanas ${days}`;
      break;
    }
    case 'month': {
      const day = start.getDate();
      text = `${n === 1 ? 'Cada mes' : `Cada ${n} meses`} el día ${day}`;
      if (day > 28) text += ' (o el último día del mes)';
      break;
    }
    case 'year':
      text = `${n === 1 ? 'Cada año' : `Cada ${n} años`} el ${format(start, "d 'de' MMMM", { locale: es })}`;
      break;
  }

  if (eff.count != null) text += eff.count === 1 ? ', 1 vez' : `, ${eff.count} veces`;
  if (eff.endDate != null) text += `, hasta el ${formatDate(eff.endDate, dateFormat)}`;
  return text;
}
