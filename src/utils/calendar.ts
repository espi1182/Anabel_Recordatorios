import {
  addDays,
  addMonths,
  addWeeks,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  isSameYear,
  startOfMonth,
  startOfWeek,
} from 'date-fns';
import { es } from 'date-fns/locale';
import { formatLongDate, parseDateKey, toDateKey } from './dates';

export type CalendarView = 'month' | 'week' | 'day';

/** Las semanas empiezan en lunes. */
const WEEK = { weekStartsOn: 1 } as const;

export interface CalendarRange {
  from: string;
  to: string;
  /** Días visibles, en orden. */
  days: string[];
}

export function getCalendarRange(view: CalendarView, cursorKey: string): CalendarRange {
  const cursor = parseDateKey(cursorKey);
  let start: Date;
  let end: Date;
  if (view === 'month') {
    start = startOfWeek(startOfMonth(cursor), WEEK);
    end = endOfWeek(endOfMonth(cursor), WEEK);
  } else if (view === 'week') {
    start = startOfWeek(cursor, WEEK);
    end = endOfWeek(cursor, WEEK);
  } else {
    start = end = cursor;
  }
  const days = eachDayOfInterval({ start, end }).map(toDateKey);
  return { from: days[0], to: days[days.length - 1], days };
}

/** Avanza o retrocede un periodo (mes / semana / día). */
export function shiftCursor(view: CalendarView, cursorKey: string, direction: 1 | -1): string {
  const cursor = parseDateKey(cursorKey);
  if (view === 'month') return toDateKey(addMonths(cursor, direction));
  if (view === 'week') return toDateKey(addWeeks(cursor, direction));
  return toDateKey(addDays(cursor, direction));
}

/** Título del periodo: "Diciembre de 2026", "14 – 20 de diciembre de 2026"… */
export function calendarTitle(view: CalendarView, cursorKey: string): string {
  const cursor = parseDateKey(cursorKey);
  let text: string;
  if (view === 'month') text = format(cursor, "MMMM 'de' yyyy", { locale: es });
  else if (view === 'day') text = formatLongDate(cursorKey);
  else {
    const start = startOfWeek(cursor, WEEK);
    const end = endOfWeek(cursor, WEEK);
    if (isSameMonth(start, end)) text = `${format(start, 'd')} – ${format(end, "d 'de' MMMM 'de' yyyy", { locale: es })}`;
    else if (isSameYear(start, end))
      text = `${format(start, "d 'de' MMM", { locale: es })} – ${format(end, "d 'de' MMM 'de' yyyy", { locale: es })}`;
    else text = `${format(start, 'd MMM yyyy', { locale: es })} – ${format(end, 'd MMM yyyy', { locale: es })}`;
  }
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Cabecera de columnas del mes, empezando en lunes. */
export const WEEKDAY_HEADERS = [
  { short: 'L', long: 'lunes' },
  { short: 'M', long: 'martes' },
  { short: 'X', long: 'miércoles' },
  { short: 'J', long: 'jueves' },
  { short: 'V', long: 'viernes' },
  { short: 'S', long: 'sábado' },
  { short: 'D', long: 'domingo' },
] as const;
