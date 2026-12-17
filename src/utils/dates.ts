import { addDays, format, isValid } from 'date-fns';
import { es } from 'date-fns/locale';
import type { DateFormat, TimeFormat } from '@/types/settings';

const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** Fecha local → 'yyyy-MM-dd'. */
export function toDateKey(date: Date): string {
  return format(date, 'yyyy-MM-dd');
}

/** Fecha local → 'HH:mm'. */
export function toTimeKey(date: Date): string {
  return format(date, 'HH:mm');
}

export function isValidDateKey(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const m = DATE_KEY_RE.exec(value);
  if (!m) return false;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  // Rechaza fechas imposibles como 2026-02-30.
  return isValid(d) && d.getFullYear() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3]);
}

export function isValidTime(value: unknown): value is string {
  return typeof value === 'string' && TIME_RE.test(value);
}

/** 'yyyy-MM-dd' → Date a las 00:00 locales. */
export function parseDateKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** Combina fecha y hora locales. */
export function combineDateTime(dateKey: string, time: string): Date {
  const d = parseDateKey(dateKey);
  const [h, min] = time.split(':').map(Number);
  d.setHours(h, min, 0, 0);
  return d;
}

export function formatTime(time: string, timeFormat: TimeFormat): string {
  if (timeFormat === '24h') return time;
  const [h, m] = time.split(':').map(Number);
  const suffix = h < 12 ? 'a. m.' : 'p. m.';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

/** Fecha según el formato elegido, p. ej. "17/12/2026". */
export function formatDate(dateKey: string, dateFormat: DateFormat): string {
  return format(parseDateKey(dateKey), dateFormat);
}

/** Etiqueta corta y relativa: "Hoy", "Mañana", "Ayer" o "lun 21/12/2026". */
export function formatRelativeDate(dateKey: string, now: Date, dateFormat: DateFormat): string {
  const today = toDateKey(now);
  if (dateKey === today) return 'Hoy';
  if (dateKey === toDateKey(addDays(now, 1))) return 'Mañana';
  if (dateKey === toDateKey(addDays(now, -1))) return 'Ayer';
  const d = parseDateKey(dateKey);
  return `${format(d, 'EEE', { locale: es })} ${format(d, dateFormat)}`;
}

/** Fecha larga: "jueves, 17 de diciembre de 2026". */
export function formatLongDate(dateKey: string): string {
  return format(parseDateKey(dateKey), "EEEE, d 'de' MMMM 'de' yyyy", { locale: es });
}

/** Instante ISO → texto legible en la zona local. */
export function formatTimestamp(iso: string, dateFormat: DateFormat, timeFormat: TimeFormat): string {
  const d = new Date(iso);
  if (!isValid(d)) return '—';
  return `${format(d, dateFormat)} ${formatTime(toTimeKey(d), timeFormat)}`;
}
