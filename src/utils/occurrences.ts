import type { CompletedOccurrence, Reminder, ReminderView } from '@/types/reminder';
import { currentOccurrence, isRecurring, occurrencesBetween } from './recurrence';

/** reminderId → (fecha de ocurrencia → instante en que se completó). */
export type CompletionIndex = ReadonlyMap<string, ReadonlyMap<string, string>>;

export function buildCompletionIndex(rows: readonly CompletedOccurrence[]): CompletionIndex {
  const index = new Map<string, Map<string, string>>();
  for (const row of rows) {
    let dates = index.get(row.reminderId);
    if (!dates) index.set(row.reminderId, (dates = new Map()));
    dates.set(row.occurrenceDate, row.completedAt);
  }
  return index;
}

/** Vista de un recordatorio que no se repite (sin cambios). */
export function singleView(r: Reminder): ReminderView {
  return { ...r, occurrence: null, seriesStart: r.date };
}

/** Vista de una ocurrencia concreta de una serie. */
export function occurrenceView(r: Reminder, occurrence: string, done: ReadonlyMap<string, string> | undefined): ReminderView {
  const completedAt = done?.get(occurrence) ?? null;
  return {
    ...r,
    date: occurrence,
    status: completedAt ? 'completed' : 'pending',
    completedAt,
    occurrence,
    seriesStart: r.date,
  };
}

/**
 * Vista para listas y contadores: los que se repiten muestran su ocurrencia actual
 * (ver `currentOccurrence`); si la serie ya terminó, la última completada.
 */
export function projectReminder(r: Reminder, index: CompletionIndex, now: Date): ReminderView {
  if (!isRecurring(r)) return singleView(r);
  const done = index.get(r.id);
  const current = currentOccurrence(r, (k) => !!done?.has(k), now);
  if (current) return occurrenceView(r, current, done);

  let last = r.date;
  for (const key of done?.keys() ?? []) if (key > last) last = key;
  return occurrenceView(r, last, done);
}

export function projectReminders(list: readonly Reminder[], index: CompletionIndex, now: Date): ReminderView[] {
  return list.map((r) => projectReminder(r, index, now));
}

/** Todas las ocurrencias (de cualquier recordatorio) entre dos fechas, ambas incluidas. */
export function expandOccurrences(
  list: readonly Reminder[],
  index: CompletionIndex,
  fromKey: string,
  toKey: string,
): ReminderView[] {
  const out: ReminderView[] = [];
  for (const r of list) {
    if (!isRecurring(r)) {
      if (r.date >= fromKey && r.date <= toKey) out.push(singleView(r));
      continue;
    }
    const done = index.get(r.id);
    for (const key of occurrencesBetween(r.repeat, r.date, fromKey, toKey)) out.push(occurrenceView(r, key, done));
  }
  return out;
}

/** Agrupa por fecha ('yyyy-MM-dd'). */
export function groupByDate(list: readonly ReminderView[]): Map<string, ReminderView[]> {
  const map = new Map<string, ReminderView[]>();
  for (const v of list) {
    const group = map.get(v.date);
    if (group) group.push(v);
    else map.set(v.date, [v]);
  }
  return map;
}
