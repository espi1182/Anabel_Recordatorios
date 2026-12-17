import { PRIORITY_WEIGHT, type Reminder, type ReminderFilter } from '@/types/reminder';
import { combineDateTime, parseDateKey, toDateKey } from './dates';

/**
 * Momento en que vence un recordatorio. Los de "todo el día" vencen al terminar el día.
 * En las series se aplica a cada ocurrencia (ver ReminderView).
 */
export function getDueDate(r: Pick<Reminder, 'date' | 'time'>): Date {
  if (r.time) return combineDateTime(r.date, r.time);
  const end = parseDateKey(r.date);
  end.setHours(23, 59, 59, 999);
  return end;
}

export function isActive(r: Pick<Reminder, 'status'>): boolean {
  return r.status !== 'completed';
}

export function isOverdue(r: Reminder, now: Date): boolean {
  return isActive(r) && getDueDate(r).getTime() < now.getTime();
}

export function isUpcoming(r: Reminder, now: Date): boolean {
  return isActive(r) && getDueDate(r).getTime() >= now.getTime();
}

export function isOnDay(r: Pick<Reminder, 'date'>, dayKey: string): boolean {
  return r.date === dayKey;
}

/** Orden cronológico; "todo el día" primero dentro del día; luego prioridad y título. */
export function compareReminders(a: Reminder, b: Reminder): number {
  const ka = `${a.date}T${a.time ?? '00:00'}`;
  const kb = `${b.date}T${b.time ?? '00:00'}`;
  if (ka !== kb) return ka < kb ? -1 : 1;
  if (!!a.time !== !!b.time) return a.time ? 1 : -1;
  const p = PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
  if (p !== 0) return p;
  return a.title.localeCompare(b.title, 'es');
}

/** Completados: los más recientes primero. */
export function compareCompleted(a: Reminder, b: Reminder): number {
  return (b.completedAt ?? b.updatedAt).localeCompare(a.completedAt ?? a.updatedAt);
}

export function matchesFilter(r: Reminder, filter: ReminderFilter, now: Date): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'today':
      return isOnDay(r, toDateKey(now));
    case 'upcoming':
      return isUpcoming(r, now);
    case 'overdue':
      return isOverdue(r, now);
    case 'completed':
      return r.status === 'completed';
  }
}

/** Aplica un filtro y devuelve la lista ordenada. */
export function filterReminders<T extends Reminder>(list: readonly T[], filter: ReminderFilter, now: Date): T[] {
  const result = list.filter((r) => matchesFilter(r, filter, now));
  return result.sort(filter === 'completed' ? compareCompleted : compareReminders);
}

export interface ReminderStats {
  today: number;
  pending: number;
  completed: number;
  overdue: number;
}

export function computeStats(list: readonly Reminder[], now: Date): ReminderStats {
  const todayKey = toDateKey(now);
  const stats: ReminderStats = { today: 0, pending: 0, completed: 0, overdue: 0 };
  for (const r of list) {
    if (isOnDay(r, todayKey)) stats.today++;
    if (r.status === 'completed') stats.completed++;
    else {
      stats.pending++;
      if (isOverdue(r, now)) stats.overdue++;
    }
  }
  return stats;
}
