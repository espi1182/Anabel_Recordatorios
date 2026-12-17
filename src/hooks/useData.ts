import { useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/database/db';
import { listOccurrenceHistory, listReminders, searchReminders } from '@/services/reminderService';
import { listCategories } from '@/services/categoryService';
import { mergeSettings } from '@/services/settingsService';
import { DEFAULT_SETTINGS, type AppSettings } from '@/types/settings';
import type { Category } from '@/types/category';
import type { CompletedOccurrence, Reminder, ReminderView } from '@/types/reminder';
import {
  buildCompletionIndex,
  expandOccurrences,
  projectReminders,
  type CompletionIndex,
} from '@/utils/occurrences';

/*
 * Consultas reactivas: useLiveQuery vuelve a ejecutarse automáticamente cuando
 * cambian las tablas que usa (también si el cambio ocurre en otra pestaña).
 * Devuelven `undefined` mientras cargan.
 */

export function useReminders(): Reminder[] | undefined {
  return useLiveQuery(listReminders, []);
}

export function useReminderSearch(query: string): Reminder[] | undefined {
  return useLiveQuery(() => searchReminders(query), [query]);
}

export function useReminder(id: string | null): Reminder | null | undefined {
  return useLiveQuery(async () => (id ? ((await db.reminders.get(id)) ?? null) : null), [id]);
}

/** Índice de ocurrencias completadas de todas las series. */
export function useCompletionIndex(): CompletionIndex | undefined {
  return useLiveQuery(async () => buildCompletionIndex(await db.completedOccurrences.toArray()), []);
}

/** Historial de una serie (más reciente primero). */
export function useOccurrenceHistory(reminderId: string | null): CompletedOccurrence[] | undefined {
  return useLiveQuery(async () => (reminderId ? listOccurrenceHistory(reminderId) : []), [reminderId]);
}

/**
 * Convierte recordatorios en vistas para listas: cada serie aparece una vez,
 * con su ocurrencia actual.
 */
export function useProjected(list: Reminder[] | undefined, now: Date): ReminderView[] | undefined {
  const index = useCompletionIndex();
  return useMemo(() => (list && index ? projectReminders(list, index, now) : undefined), [list, index, now]);
}

export function useReminderViews(now: Date): ReminderView[] | undefined {
  return useProjected(useReminders(), now);
}

/** Todas las ocurrencias entre dos fechas ('yyyy-MM-dd', ambas incluidas), para el calendario. */
export function useOccurrencesBetween(fromKey: string, toKey: string): ReminderView[] | undefined {
  const reminders = useReminders();
  const index = useCompletionIndex();
  return useMemo(
    () => (reminders && index ? expandOccurrences(reminders, index, fromKey, toKey) : undefined),
    [reminders, index, fromKey, toKey],
  );
}

export function useCategories(): Category[] | undefined {
  return useLiveQuery(listCategories, []);
}

/** Mapa id → categoría, para pintar listas sin buscar en cada fila. */
export function useCategoryMap(): Map<string, Category> {
  const categories = useCategories();
  return useMemo(() => new Map((categories ?? []).map((c) => [c.id, c])), [categories]);
}

export function useSettings(): AppSettings {
  return useLiveQuery(async () => mergeSettings(await db.settings.toArray()), [], DEFAULT_SETTINGS);
}
