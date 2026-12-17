import { addDays, addHours, addWeeks } from 'date-fns';
import type { Reminder } from '@/types/reminder';
import { getDueDate } from './reminderLogic';
import { toDateKey, toTimeKey } from './dates';

export type PostponeOption = 'hour' | 'day' | 'week';

export const POSTPONE_LABELS: Record<PostponeOption, string> = {
  hour: '+1 hora',
  day: '+1 día',
  week: '+1 semana',
};

/** "+1 hora" solo tiene sentido si el recordatorio tiene hora. */
export function availablePostponeOptions(r: Pick<Reminder, 'time'>): PostponeOption[] {
  return r.time ? ['hour', 'day', 'week'] : ['day', 'week'];
}

/**
 * Nueva fecha al posponer. Se cuenta desde el vencimiento si aún no ha llegado,
 * o desde ahora si ya pasó (posponer algo atrasado "+1 día" lo lleva a mañana).
 */
export function computePostpone(
  r: Pick<Reminder, 'date' | 'time'>,
  option: PostponeOption,
  now: Date,
): { date: string; time: string | null } {
  const due = getDueDate(r);
  const base = due.getTime() > now.getTime() ? due : now;

  if (option === 'hour') {
    const d = addHours(base, 1);
    d.setSeconds(0, 0);
    return { date: toDateKey(d), time: toTimeKey(d) };
  }
  const d = option === 'day' ? addDays(base, 1) : addWeeks(base, 1);
  return { date: toDateKey(d), time: r.time };
}
