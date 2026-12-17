import { db } from '@/database/db';
import {
  DEFAULT_REPEAT,
  PRIORITIES,
  type CompletedOccurrence,
  type Reminder,
  type ReminderInput,
  type ReminderRecord,
  type ReminderStatus,
  type RepeatRule,
} from '@/types/reminder';
import { createId } from '@/utils/id';
import { isValidDateKey, isValidTime } from '@/utils/dates';
import { currentOccurrence, isOccurrence, isRecurring, nextOccurrences } from '@/utils/recurrence';
import { tokenize } from '@/utils/text';
import { LIMITS, NotFoundError, ValidationError } from './validation';

const REPEAT_FREQUENCIES: ReadonlyArray<RepeatRule['frequency']> = ['none', 'daily', 'weekly', 'monthly', 'yearly', 'custom'];
const REPEAT_UNITS: ReadonlyArray<RepeatRule['unit']> = ['day', 'week', 'month', 'year'];

/** Devuelve los errores por campo; un objeto vacío significa que los datos son válidos. */
export function validateReminderInput(input: ReminderInput): Record<string, string> {
  const errors: Record<string, string> = {};
  const title = (input.title ?? '').trim();

  if (!title) errors.title = 'El título es obligatorio.';
  else if (title.length > LIMITS.title) errors.title = `Máximo ${LIMITS.title} caracteres.`;

  if ((input.description ?? '').length > LIMITS.description)
    errors.description = `Máximo ${LIMITS.description} caracteres.`;
  if ((input.notes ?? '').length > LIMITS.notes) errors.notes = `Máximo ${LIMITS.notes} caracteres.`;

  if (!isValidDateKey(input.date)) errors.date = 'Indica una fecha válida.';
  if (input.time != null && !isValidTime(input.time)) errors.time = 'Indica una hora válida.';
  if (input.priority != null && !PRIORITIES.includes(input.priority)) errors.priority = 'Prioridad no válida.';

  if (input.repeat) {
    const r = input.repeat;
    if (!REPEAT_FREQUENCIES.includes(r.frequency) || !REPEAT_UNITS.includes(r.unit))
      errors.repeat = 'Repetición no válida.';
    else if (!Number.isInteger(r.interval) || r.interval < 1 || r.interval > 999)
      errors.repeat = 'El intervalo debe ser un número entre 1 y 999.';
    else if (!Array.isArray(r.weekdays) || r.weekdays.some((d) => !Number.isInteger(d) || d < 0 || d > 6))
      errors.repeat = 'Días de la semana no válidos.';
    else if (r.endDate != null && !isValidDateKey(r.endDate)) errors.repeat = 'Fecha de finalización no válida.';
    else if (r.endDate != null && isValidDateKey(input.date) && r.endDate < input.date)
      errors.repeat = 'La fecha de finalización no puede ser anterior a la fecha de inicio.';
    else if (r.count != null && (!Number.isInteger(r.count) || r.count < 1 || r.count > 9999))
      errors.repeat = 'El número de repeticiones debe estar entre 1 y 9999.';
    else if (
      r.frequency !== 'none' &&
      isValidDateKey(input.date) &&
      nextOccurrences(normalizeRepeat(r), input.date, input.date, 1).length === 0
    )
      errors.repeat = 'Con esta repetición no habría ninguna fecha. Revisa los días o la fecha de finalización.';
  }
  return errors;
}

function assertValid(input: ReminderInput): void {
  const errors = validateReminderInput(input);
  if (Object.keys(errors).length > 0) throw new ValidationError(errors);
}

export function buildSearchTokens(title: string, description: string): string[] {
  return tokenize(`${title} ${description}`);
}

/** Quita el índice interno de búsqueda. */
function toReminder(record: ReminderRecord): Reminder {
  const { searchTokens: _omit, ...reminder } = record;
  void _omit;
  return reminder;
}

/** Si la categoría ya no existe, el recordatorio queda sin categoría. */
async function resolveCategoryId(categoryId: string | null | undefined): Promise<string | null> {
  if (!categoryId) return null;
  return (await db.categories.get(categoryId)) ? categoryId : null;
}

const PRESET_UNIT = { daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year' } as const;

/** Deja la regla en forma canónica (sin campos que no aplican a su frecuencia). */
export function normalizeRepeat(repeat: RepeatRule | undefined): RepeatRule {
  if (!repeat || repeat.frequency === 'none') return { ...DEFAULT_REPEAT };
  const custom = repeat.frequency === 'custom';
  const unit = repeat.frequency === 'custom' ? repeat.unit : PRESET_UNIT[repeat.frequency];
  return {
    frequency: repeat.frequency,
    interval: custom ? repeat.interval : 1,
    unit,
    weekdays: unit === 'week' ? [...new Set(repeat.weekdays)].sort((a, b) => a - b) : [],
    endDate: repeat.endDate ?? null,
    count: repeat.count ?? null,
  };
}

/**
 * En una serie, el estado guardado se mantiene coherente con el historial:
 * "completado" solo cuando ya no queda ninguna ocurrencia pendiente.
 * (Las pantallas calculan el estado de cada ocurrencia por su cuenta.)
 */
export async function syncSeriesStatus(record: ReminderRecord): Promise<ReminderRecord> {
  if (!isRecurring(record)) return record;
  const rows = await db.completedOccurrences.where('reminderId').equals(record.id).toArray();
  const done = new Map(rows.map((r) => [r.occurrenceDate, r.completedAt]));
  const finished = currentOccurrence(record, (k) => done.has(k), new Date()) === null;
  const completedAt = finished
    ? rows.reduce<string | null>((max, r) => (max && max > r.completedAt ? max : r.completedAt), null)
    : null;
  const status = finished ? 'completed' : 'pending';
  if (record.status === status && record.completedAt === completedAt) return record;
  const updated: ReminderRecord = { ...record, status, completedAt, updatedAt: new Date().toISOString() };
  await db.reminders.put(updated);
  return updated;
}

// ───────────────────────── Crear ─────────────────────────

export async function createReminder(input: ReminderInput): Promise<Reminder> {
  assertValid(input);
  const now = new Date().toISOString();
  const title = input.title.trim();
  const description = (input.description ?? '').trim();

  const record: ReminderRecord = {
    id: createId(),
    title,
    description,
    date: input.date,
    time: input.time ?? null,
    categoryId: await resolveCategoryId(input.categoryId),
    priority: input.priority ?? 'medium',
    status: 'pending',
    repeat: normalizeRepeat(input.repeat),
    notes: (input.notes ?? '').trim(),
    createdAt: now,
    updatedAt: now,
    completedAt: null,
    searchTokens: buildSearchTokens(title, description),
  };
  await db.reminders.add(record);
  return toReminder(record);
}

// ───────────────────────── Leer ─────────────────────────

export async function getReminder(id: string): Promise<Reminder | undefined> {
  const r = await db.reminders.get(id);
  return r && toReminder(r);
}

export async function listReminders(): Promise<Reminder[]> {
  return (await db.reminders.orderBy('date').toArray()).map(toReminder);
}

/** Recordatorios con fecha entre `start` y `end` (ambas incluidas, 'yyyy-MM-dd'). */
export async function listRemindersBetween(start: string, end: string): Promise<Reminder[]> {
  return (await db.reminders.where('date').between(start, end, true, true).toArray()).map(toReminder);
}

export async function listRemindersByStatus(status: ReminderStatus): Promise<Reminder[]> {
  return (await db.reminders.where('status').equals(status).toArray()).map(toReminder);
}

/**
 * Busca en título y descripción, sin distinguir mayúsculas ni tildes.
 * Cada palabra buscada debe coincidir con el inicio de alguna palabra del
 * recordatorio ("cumple" encuentra "cumpleaños"). Usa el índice multiEntry.
 */
export async function searchReminders(query: string): Promise<Reminder[]> {
  const terms = tokenize(query);
  if (terms.length === 0) return listReminders();

  // La palabra más larga es la más selectiva: se resuelve con el índice.
  const [first, ...rest] = [...terms].sort((a, b) => b.length - a.length);
  const candidates = await db.reminders.where('searchTokens').startsWith(first).distinct().toArray();

  return candidates
    .filter((r) => rest.every((t) => r.searchTokens.some((tok) => tok.startsWith(t))))
    .map(toReminder);
}

/** Búsqueda en memoria sobre una lista ya cargada (misma regla que `searchReminders`). */
export function matchesQuery(r: Pick<Reminder, 'title' | 'description'>, query: string): boolean {
  const terms = tokenize(query);
  if (terms.length === 0) return true;
  const tokens = tokenize(`${r.title} ${r.description}`);
  return terms.every((t) => tokens.some((tok) => tok.startsWith(t)));
}

// ───────────────────────── Actualizar ─────────────────────────

export async function updateReminder(id: string, changes: Partial<ReminderInput>): Promise<Reminder> {
  return db.transaction('rw', db.reminders, db.categories, db.completedOccurrences, async () => {
    const current = await db.reminders.get(id);
    if (!current) throw new NotFoundError('El recordatorio');

    const merged: ReminderInput = {
      title: changes.title ?? current.title,
      description: changes.description ?? current.description,
      date: changes.date ?? current.date,
      time: changes.time !== undefined ? changes.time : current.time,
      categoryId: changes.categoryId !== undefined ? changes.categoryId : current.categoryId,
      priority: changes.priority ?? current.priority,
      notes: changes.notes ?? current.notes,
      repeat: changes.repeat ?? current.repeat,
    };
    assertValid(merged);

    const title = merged.title.trim();
    const description = (merged.description ?? '').trim();
    const repeat = normalizeRepeat(merged.repeat);
    const updated: ReminderRecord = {
      ...current,
      title,
      description,
      date: merged.date,
      time: merged.time ?? null,
      categoryId: await resolveCategoryId(merged.categoryId),
      priority: merged.priority ?? current.priority,
      notes: (merged.notes ?? '').trim(),
      repeat,
      updatedAt: new Date().toISOString(),
      searchTokens: buildSearchTokens(title, description),
    };
    // Una serie que deja de repetirse vuelve a ser un recordatorio pendiente normal
    // (su historial de ocurrencias completadas se conserva).
    if (isRecurring(current) && !isRecurring(updated)) {
      updated.status = 'pending';
      updated.completedAt = null;
    }
    await db.reminders.put(updated);
    return toReminder(await syncSeriesStatus(updated));
  });
}

async function patch(id: string, fields: Partial<ReminderRecord>): Promise<Reminder> {
  return db.transaction('rw', db.reminders, async () => {
    const current = await db.reminders.get(id);
    if (!current) throw new NotFoundError('El recordatorio');
    const updated: ReminderRecord = { ...current, ...fields, updatedAt: new Date().toISOString() };
    await db.reminders.put(updated);
    return toReminder(updated);
  });
}

async function assertNotRecurring(id: string, message: string): Promise<void> {
  const r = await db.reminders.get(id);
  if (r && isRecurring(r)) throw new ValidationError({ repeat: message });
}

/**
 * Marca como completado o lo vuelve a dejar pendiente (recordatorios que no se repiten;
 * para las series se usan `completeOccurrence` / `uncompleteOccurrence`).
 */
export async function setReminderCompleted(id: string, completed: boolean): Promise<Reminder> {
  await assertNotRecurring(id, 'En un recordatorio que se repite se completa cada ocurrencia por separado.');
  return patch(
    id,
    completed
      ? { status: 'completed', completedAt: new Date().toISOString() }
      : { status: 'pending', completedAt: null },
  );
}

/** Pospone a una nueva fecha/hora y marca el estado como "pospuesto". */
export async function postponeReminder(id: string, date: string, time: string | null): Promise<Reminder> {
  if (!isValidDateKey(date)) throw new ValidationError({ date: 'Indica una fecha válida.' });
  if (time != null && !isValidTime(time)) throw new ValidationError({ time: 'Indica una hora válida.' });
  await assertNotRecurring(id, 'Los recordatorios que se repiten no se posponen: edita la repetición.');
  return patch(id, { date, time, status: 'postponed', completedAt: null });
}

// ───────────────────────── Ocurrencias de las series ─────────────────────────

async function getRecurring(id: string, occurrenceDate: string): Promise<ReminderRecord> {
  const r = await db.reminders.get(id);
  if (!r) throw new NotFoundError('El recordatorio');
  if (!isRecurring(r)) throw new ValidationError({ repeat: 'Este recordatorio no se repite.' });
  if (!isOccurrence(r.repeat, r.date, occurrenceDate))
    throw new ValidationError({ date: 'Esa fecha no corresponde a ninguna ocurrencia del recordatorio.' });
  return r;
}

/**
 * Marca una ocurrencia como completada y la guarda en el historial. Es idempotente:
 * completar dos veces la misma fecha no crea un registro duplicado (índice único).
 * `completedAt` permite restaurar el instante exacto al deshacer.
 */
export async function completeOccurrence(id: string, occurrenceDate: string, completedAt?: string): Promise<Reminder> {
  return db.transaction('rw', db.reminders, db.completedOccurrences, async () => {
    const r = await getRecurring(id, occurrenceDate);
    const existing = await db.completedOccurrences
      .where('[reminderId+occurrenceDate]')
      .equals([id, occurrenceDate])
      .first();
    if (!existing) {
      await db.completedOccurrences.add({
        id: createId(),
        reminderId: id,
        occurrenceDate,
        completedAt: completedAt ?? new Date().toISOString(),
      });
    }
    return toReminder(await syncSeriesStatus(r));
  });
}

/** Vuelve a dejar pendiente una ocurrencia (la quita del historial). */
export async function uncompleteOccurrence(id: string, occurrenceDate: string): Promise<Reminder> {
  return db.transaction('rw', db.reminders, db.completedOccurrences, async () => {
    const r = await db.reminders.get(id);
    if (!r) throw new NotFoundError('El recordatorio');
    await db.completedOccurrences.where('[reminderId+occurrenceDate]').equals([id, occurrenceDate]).delete();
    return toReminder(await syncSeriesStatus(r));
  });
}

/** Historial de ocurrencias completadas, de la más reciente a la más antigua. */
export async function listOccurrenceHistory(id: string): Promise<CompletedOccurrence[]> {
  const rows = await db.completedOccurrences.where('reminderId').equals(id).toArray();
  return rows.sort((a, b) => b.occurrenceDate.localeCompare(a.occurrenceDate));
}

export type ReminderState = Pick<Reminder, 'date' | 'time' | 'status' | 'completedAt'>;

/** Vuelve al estado previo exacto (para "Deshacer" tras completar o posponer). */
export async function restoreReminderState(id: string, state: ReminderState): Promise<Reminder> {
  return patch(id, { date: state.date, time: state.time, status: state.status, completedAt: state.completedAt });
}

// ───────────────────────── Eliminar ─────────────────────────

export interface DeletedReminderSnapshot {
  reminder: ReminderRecord;
  occurrences: CompletedOccurrence[];
}

/** Elimina el recordatorio y su historial. Devuelve una copia para poder deshacer. */
export async function deleteReminder(id: string): Promise<DeletedReminderSnapshot> {
  return db.transaction('rw', db.reminders, db.completedOccurrences, async () => {
    const reminder = await db.reminders.get(id);
    if (!reminder) throw new NotFoundError('El recordatorio');
    const occurrences = await db.completedOccurrences.where('reminderId').equals(id).toArray();
    await db.completedOccurrences.where('reminderId').equals(id).delete();
    await db.reminders.delete(id);
    return { reminder, occurrences };
  });
}

/** Deshace una eliminación. */
export async function restoreReminder(snapshot: DeletedReminderSnapshot): Promise<void> {
  await db.transaction('rw', db.reminders, db.completedOccurrences, db.categories, async () => {
    const categoryId = await resolveCategoryId(snapshot.reminder.categoryId);
    await db.reminders.put({ ...snapshot.reminder, categoryId });
    if (snapshot.occurrences.length) await db.completedOccurrences.bulkPut(snapshot.occurrences);
  });
}
