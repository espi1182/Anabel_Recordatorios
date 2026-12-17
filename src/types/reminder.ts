/**
 * Modelo de datos de los recordatorios.
 *
 * Fechas y horas se guardan como "hora de reloj" (flotante): `date` = 'yyyy-MM-dd'
 * y `time` = 'HH:mm', interpretadas en la zona horaria actual del dispositivo.
 * Así, un recordatorio a las 09:00 sigue sonando a las 09:00 si viajas a otra zona.
 * `createdAt` / `updatedAt` / `completedAt` son instantes absolutos en ISO 8601 (UTC).
 */

export type Priority = 'low' | 'medium' | 'high' | 'urgent';
export type ReminderStatus = 'pending' | 'completed' | 'postponed';
export type RepeatFrequency = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'custom';
export type RepeatUnit = 'day' | 'week' | 'month' | 'year';

export interface RepeatRule {
  frequency: RepeatFrequency;
  /** Cada cuántas unidades se repite (>= 1). */
  interval: number;
  /** Unidad para la frecuencia personalizada. */
  unit: RepeatUnit;
  /** Días de la semana (0 = domingo ... 6 = sábado) para repeticiones semanales. */
  weekdays: number[];
  /** Último día posible ('yyyy-MM-dd'), o null si no termina por fecha. */
  endDate: string | null;
  /** Número máximo de ocurrencias, o null si no termina por cantidad. */
  count: number | null;
}

export interface Reminder {
  id: string;
  title: string;
  description: string;
  /** 'yyyy-MM-dd' (primera ocurrencia si se repite). */
  date: string;
  /** 'HH:mm' o null si es "todo el día". */
  time: string | null;
  categoryId: string | null;
  priority: Priority;
  status: ReminderStatus;
  repeat: RepeatRule;
  notes: string;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

/** Registro tal como se guarda en IndexedDB (incluye el índice de búsqueda). */
export interface ReminderRecord extends Reminder {
  searchTokens: string[];
}

/** Ocurrencia completada de un recordatorio repetitivo (historial). */
export interface CompletedOccurrence {
  id: string;
  reminderId: string;
  /** Fecha de la ocurrencia completada ('yyyy-MM-dd'). */
  occurrenceDate: string;
  completedAt: string;
}

/**
 * Recordatorio tal como se muestra en listas y calendario. En los que se repiten,
 * `date`, `status` y `completedAt` corresponden a UNA ocurrencia concreta;
 * la fecha de inicio guardada queda en `seriesStart`.
 */
export interface ReminderView extends Reminder {
  /** Fecha de la ocurrencia mostrada, o null si el recordatorio no se repite. */
  occurrence: string | null;
  /** Fecha de inicio guardada en la base de datos. */
  seriesStart: string;
}

/** Datos editables desde el formulario. */
export interface ReminderInput {
  title: string;
  description?: string;
  date: string;
  time?: string | null;
  categoryId?: string | null;
  priority?: Priority;
  notes?: string;
  repeat?: RepeatRule;
}

export type ReminderFilter = 'all' | 'today' | 'upcoming' | 'overdue' | 'completed';

export const PRIORITIES: readonly Priority[] = ['low', 'medium', 'high', 'urgent'];
export const STATUSES: readonly ReminderStatus[] = ['pending', 'completed', 'postponed'];

export const PRIORITY_LABELS: Record<Priority, string> = {
  low: 'Baja',
  medium: 'Media',
  high: 'Alta',
  urgent: 'Urgente',
};

export const STATUS_LABELS: Record<ReminderStatus, string> = {
  pending: 'Pendiente',
  completed: 'Completado',
  postponed: 'Pospuesto',
};

export const PRIORITY_WEIGHT: Record<Priority, number> = { low: 0, medium: 1, high: 2, urgent: 3 };

export const DEFAULT_REPEAT: RepeatRule = {
  frequency: 'none',
  interval: 1,
  unit: 'day',
  weekdays: [],
  endDate: null,
  count: null,
};
