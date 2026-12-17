import type { ReminderView } from '@/types/reminder';
import { isOverdue } from '@/utils/reminderLogic';

export type ItemTone = 'pending' | 'overdue' | 'done';

export function itemTone(v: ReminderView, now: Date): ItemTone {
  if (v.status === 'completed') return 'done';
  return isOverdue(v, now) ? 'overdue' : 'pending';
}

export const TONE_DOT: Record<ItemTone, string> = {
  pending: 'bg-indigo-500',
  overdue: 'bg-red-500',
  done: 'bg-emerald-500',
};

export const TONE_CHIP: Record<ItemTone, string> = {
  pending: 'bg-indigo-50 text-indigo-800 dark:bg-indigo-500/15 dark:text-indigo-200',
  overdue: 'bg-red-50 text-red-800 dark:bg-red-500/15 dark:text-red-200',
  done: 'bg-slate-100 text-slate-500 line-through dark:bg-slate-800 dark:text-slate-400',
};

/** Resumen para lectores de pantalla: "3 recordatorios, 1 atrasado, 1 completado". */
export function describeDay(items: readonly ReminderView[], now: Date): string {
  if (items.length === 0) return 'sin recordatorios';
  let overdue = 0;
  let done = 0;
  for (const v of items) {
    const t = itemTone(v, now);
    if (t === 'overdue') overdue++;
    else if (t === 'done') done++;
  }
  const parts = [`${items.length} ${items.length === 1 ? 'recordatorio' : 'recordatorios'}`];
  if (overdue) parts.push(`${overdue} ${overdue === 1 ? 'atrasado' : 'atrasados'}`);
  if (done) parts.push(`${done} ${done === 1 ? 'completado' : 'completados'}`);
  return parts.join(', ');
}
