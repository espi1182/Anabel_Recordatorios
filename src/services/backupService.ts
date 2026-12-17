/**
 * Copias de seguridad en JSON: exportar e importar.
 *
 * Todo ocurre en el dispositivo. El archivo se genera en memoria y se descarga
 * (o se comparte con la hoja del sistema); nunca se envía a ningún servidor.
 *
 * Al importar, el archivo se valida por completo ANTES de tocar la base de datos,
 * y la escritura se hace en una única transacción: si algo falla, no cambia nada.
 */
import { db } from '@/database/db';
import { CURRENT_SCHEMA_VERSION } from '@/database/migrations';
import {
  BACKUP_APP_ID,
  BACKUP_FORMAT_VERSION,
  type BackupCounts,
  type BackupData,
  type BackupFile,
  type ImportMode,
  type ImportPlan,
  type MergeStats,
  type ParsedBackup,
} from '@/types/backup';
import { CATEGORY_COLORS, type Category } from '@/types/category';
import { PRIORITIES, STATUSES, type CompletedOccurrence, type Reminder, type ReminderRecord, type RepeatRule } from '@/types/reminder';
import type { AppSettings, SettingRecord } from '@/types/settings';
import { APP_VERSION } from '@/utils/appInfo';
import { isValidDateKey } from '@/utils/dates';
import { createId } from '@/utils/id';
import { isRecurring } from '@/utils/recurrence';
import { normalizeText } from '@/utils/text';
import { buildSearchTokens, normalizeRepeat, syncSeriesStatus, validateReminderInput } from './reminderService';
import { SETTING_VALIDATORS } from './settingsService';
import { LIMITS } from './validation';

/** Tamaño máximo del archivo que se acepta (una copia real ocupa muy poco). */
export const MAX_BACKUP_BYTES = 20 * 1024 * 1024;
/** Máximo de registros por tabla, como protección frente a archivos anómalos. */
const MAX_RECORDS = 100_000;
/** Cuántos problemas se detallan como máximo al rechazar un archivo. */
const MAX_PROBLEMS_SHOWN = 8;

/** El archivo no se puede importar; `problems` explica por qué (en lenguaje de usuario). */
export class BackupError extends Error {
  readonly problems: string[];

  constructor(message: string, problems: string[] = []) {
    super(message);
    this.name = 'BackupError';
    this.problems = problems;
  }
}

// ───────────────────────── Exportar ─────────────────────────

function countsOf(data: BackupData): BackupCounts {
  return {
    reminders: data.reminders.length,
    categories: data.categories.length,
    completedOccurrences: data.completedOccurrences.length,
    settings: data.settings.length,
  };
}

function stripRecord(record: ReminderRecord): Reminder {
  // El índice de búsqueda se reconstruye al importar: no forma parte de la copia.
  const { searchTokens: _omit, ...reminder } = record;
  void _omit;
  return reminder;
}

/** Lee toda la base de datos en una transacción (instantánea coherente). */
export async function createBackup(now = new Date()): Promise<BackupFile> {
  const data = await db.transaction('r', [db.reminders, db.categories, db.settings, db.completedOccurrences], async () => {
    const [reminders, categories, settings, completedOccurrences] = await Promise.all([
      db.reminders.toArray(),
      db.categories.orderBy('order').toArray(),
      db.settings.toArray(),
      db.completedOccurrences.toArray(),
    ]);
    return {
      reminders: reminders.map(stripRecord),
      categories,
      completedOccurrences,
      // Solo ajustes conocidos y válidos.
      settings: settings.filter((s) => s.key in SETTING_VALIDATORS && SETTING_VALIDATORS[s.key](s.value)),
    } satisfies BackupData;
  });

  return {
    app: BACKUP_APP_ID,
    formatVersion: BACKUP_FORMAT_VERSION,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    appVersion: APP_VERSION,
    exportedAt: now.toISOString(),
    counts: countsOf(data),
    data,
  };
}

export function serializeBackup(file: BackupFile): string {
  return JSON.stringify(file, null, 2);
}

/** recordatorios-copia-2026-12-17-1530.json (hora local). */
export function backupFileName(date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `recordatorios-copia-${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}.json`;
}

// ───────────────────────── Validar ─────────────────────────

type Obj = Record<string, unknown>;

const isObject = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isId = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 100;
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:\d{2})$/;
const isIso = (v: unknown): v is string => typeof v === 'string' && ISO_RE.test(v) && !Number.isNaN(Date.parse(v));
const time = (iso: string) => Date.parse(iso);

function excerpt(v: unknown): string {
  if (typeof v !== 'string' || !v.trim()) return '';
  const t = v.trim();
  return ` («${t.length > 40 ? `${t.slice(0, 40)}…` : t}»)`;
}

function checkRepeatShape(v: unknown): v is RepeatRule {
  return (
    isObject(v) &&
    typeof v.frequency === 'string' &&
    typeof v.interval === 'number' &&
    typeof v.unit === 'string' &&
    Array.isArray(v.weekdays) &&
    (v.endDate === null || typeof v.endDate === 'string') &&
    (v.count === null || typeof v.count === 'number')
  );
}

function parseReminder(v: unknown, i: number, problems: string[]): Reminder | null {
  const label = `Recordatorio n.º ${i + 1}${isObject(v) ? excerpt(v.title) : ''}`;
  if (!isObject(v)) {
    problems.push(`${label}: no tiene un formato válido.`);
    return null;
  }
  const errors: string[] = [];
  if (!isId(v.id)) errors.push('El identificador no es válido.');
  if (typeof v.title !== 'string') errors.push('Falta el título.');
  if (typeof v.description !== 'string') errors.push('La descripción no es válida.');
  if (typeof v.notes !== 'string') errors.push('Las notas no son válidas.');
  if (v.time !== null && typeof v.time !== 'string') errors.push('La hora no es válida.');
  if (v.categoryId !== null && !isId(v.categoryId)) errors.push('La categoría no es válida.');
  if (!PRIORITIES.includes(v.priority as Reminder['priority'])) errors.push('La prioridad no es válida.');
  if (!STATUSES.includes(v.status as Reminder['status'])) errors.push('El estado no es válido.');
  if (!isIso(v.createdAt) || !isIso(v.updatedAt)) errors.push('Las fechas de creación o modificación no son válidas.');
  if (v.completedAt !== null && !isIso(v.completedAt)) errors.push('La fecha de completado no es válida.');
  if (!checkRepeatShape(v.repeat)) errors.push('La repetición no es válida.');

  if (errors.length === 0) {
    // Mismas reglas que al crear un recordatorio desde el formulario.
    const fieldErrors = validateReminderInput({
      title: v.title as string,
      description: v.description as string,
      notes: v.notes as string,
      date: v.date as string,
      time: v.time as string | null,
      priority: v.priority as Reminder['priority'],
      repeat: v.repeat as RepeatRule,
    });
    errors.push(...Object.values(fieldErrors));
  }
  if (errors.length > 0) {
    problems.push(`${label}: ${errors.join(' ')}`);
    return null;
  }

  const repeat = normalizeRepeat(v.repeat as RepeatRule);
  const recurring = repeat.frequency !== 'none';
  let status = v.status as Reminder['status'];
  // Una serie no se pospone: el estado de cada ocurrencia sale del historial.
  if (recurring && status === 'postponed') status = 'pending';
  const updatedAt = v.updatedAt as string;
  const completedAt = status === 'completed' ? ((v.completedAt as string | null) ?? updatedAt) : null;

  return {
    id: v.id as string,
    title: (v.title as string).trim(),
    description: v.description as string,
    date: v.date as string,
    time: (v.time as string | null) ?? null,
    categoryId: (v.categoryId as string | null) ?? null,
    priority: v.priority as Reminder['priority'],
    status,
    repeat,
    notes: v.notes as string,
    createdAt: v.createdAt as string,
    updatedAt,
    completedAt,
  };
}

function parseCategory(v: unknown, i: number, problems: string[]): Category | null {
  const label = `Categoría n.º ${i + 1}${isObject(v) ? excerpt(v.name) : ''}`;
  if (!isObject(v)) {
    problems.push(`${label}: no tiene un formato válido.`);
    return null;
  }
  const errors: string[] = [];
  const name = typeof v.name === 'string' ? v.name.trim() : '';
  if (!isId(v.id)) errors.push('El identificador no es válido.');
  if (!name) errors.push('Falta el nombre.');
  else if (name.length > LIMITS.categoryName) errors.push(`El nombre supera los ${LIMITS.categoryName} caracteres.`);
  if (!CATEGORY_COLORS.includes(v.color as Category['color'])) errors.push('El color no es válido.');
  if (typeof v.order !== 'number' || !Number.isFinite(v.order)) errors.push('El orden no es válido.');
  if (!isIso(v.createdAt) || !isIso(v.updatedAt)) errors.push('Las fechas de creación o modificación no son válidas.');
  if (errors.length > 0) {
    problems.push(`${label}: ${errors.join(' ')}`);
    return null;
  }
  return {
    id: v.id as string,
    name,
    color: v.color as Category['color'],
    order: v.order as number,
    createdAt: v.createdAt as string,
    updatedAt: v.updatedAt as string,
  };
}

function parseOccurrence(v: unknown, i: number, problems: string[]): CompletedOccurrence | null {
  const label = `Registro del historial n.º ${i + 1}`;
  if (!isObject(v) || !isId(v.id) || !isId(v.reminderId) || !isValidDateKey(v.occurrenceDate) || !isIso(v.completedAt)) {
    problems.push(`${label}: no tiene un formato válido.`);
    return null;
  }
  return { id: v.id, reminderId: v.reminderId, occurrenceDate: v.occurrenceDate, completedAt: v.completedAt };
}

function findDuplicates<T>(items: readonly T[], key: (item: T) => string): Set<string> {
  const seen = new Set<string>();
  const dup = new Set<string>();
  for (const it of items) {
    const k = key(it);
    if (seen.has(k)) dup.add(k);
    seen.add(k);
  }
  return dup;
}

function readArray(data: Obj, field: keyof BackupData, label: string, problems: string[], optional = false): unknown[] {
  const v = data[field];
  if (v === undefined && optional) return [];
  if (!Array.isArray(v)) {
    problems.push(`Falta la lista de ${label}.`);
    return [];
  }
  if (v.length > MAX_RECORDS) problems.push(`Demasiados registros de ${label} (${v.length}).`);
  return v;
}

function fail(problems: string[]): never {
  const shown = problems.slice(0, MAX_PROBLEMS_SHOWN);
  if (problems.length > shown.length) shown.push(`Y ${problems.length - shown.length} problemas más.`);
  throw new BackupError('El archivo tiene datos no válidos y no se ha importado nada.', shown);
}

/**
 * Valida el contenido de un archivo de copia y lo devuelve normalizado.
 * Lanza BackupError si no es una copia válida; no toca la base de datos.
 */
export function parseBackup(text: string): ParsedBackup {
  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new BackupError('El archivo no es un JSON válido. Puede estar dañado o incompleto.');
  }
  if (!isObject(raw) || raw.app !== BACKUP_APP_ID)
    throw new BackupError('Este archivo no es una copia de seguridad de Recordatorios.');

  const version = raw.formatVersion;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1)
    throw new BackupError('La versión del formato del archivo no es válida.');
  if (version > BACKUP_FORMAT_VERSION)
    throw new BackupError(
      `Esta copia se creó con una versión más reciente de la aplicación (formato ${version}). Actualiza la aplicación para importarla.`,
    );
  // Cuando exista el formato 2, aquí se convertirán los archivos de versiones anteriores.

  if (!isIso(raw.exportedAt)) throw new BackupError('Falta la fecha de la copia o no es válida.');
  if (!isObject(raw.data)) throw new BackupError('El archivo no contiene datos.');

  const problems: string[] = [];
  const warnings: string[] = [];
  const rawData = raw.data;
  const rawReminders = readArray(rawData, 'reminders', 'recordatorios', problems);
  const rawCategories = readArray(rawData, 'categories', 'categorías', problems);
  const rawOccurrences = readArray(rawData, 'completedOccurrences', 'historial', problems);
  const rawSettings = readArray(rawData, 'settings', 'ajustes', problems, true);
  if (problems.length > 0) fail(problems);

  // El archivo declara cuántos registros contiene: si no coincide, está truncado o se editó a mano.
  if (raw.counts !== undefined) {
    const declared = isObject(raw.counts) ? raw.counts : {};
    const actual: Array<[keyof BackupCounts, number, string]> = [
      ['reminders', rawReminders.length, 'recordatorios'],
      ['categories', rawCategories.length, 'categorías'],
      ['completedOccurrences', rawOccurrences.length, 'registros del historial'],
      ['settings', rawSettings.length, 'ajustes'],
    ];
    for (const [key, count, label] of actual) {
      if (declared[key] !== count)
        problems.push(`El archivo indica ${String(declared[key] ?? '?')} ${label}, pero contiene ${count}.`);
    }
    if (problems.length > 0)
      throw new BackupError('El archivo está incompleto o se modificó después de exportarlo. No se ha importado nada.', problems);
  }

  const categories = rawCategories.map((v, i) => parseCategory(v, i, problems)).filter((c): c is Category => c !== null);
  const reminders = rawReminders.map((v, i) => parseReminder(v, i, problems)).filter((r): r is Reminder => r !== null);
  let completedOccurrences = rawOccurrences
    .map((v, i) => parseOccurrence(v, i, problems))
    .filter((o): o is CompletedOccurrence => o !== null);

  // Identificadores y nombres únicos (como exige la base de datos).
  for (const id of findDuplicates(categories, (c) => c.id)) problems.push(`Hay categorías repetidas con el identificador ${id}.`);
  for (const name of findDuplicates(categories, (c) => normalizeText(c.name)))
    problems.push(`Hay varias categorías con el nombre «${name}».`);
  for (const id of findDuplicates(reminders, (r) => r.id)) problems.push(`Hay recordatorios repetidos con el identificador ${id}.`);
  for (const id of findDuplicates(completedOccurrences, (o) => o.id))
    problems.push(`Hay registros del historial repetidos con el identificador ${id}.`);
  if (problems.length > 0) fail(problems);

  // Referencias rotas: se corrigen y se avisa, sin rechazar el archivo.
  const categoryIds = new Set(categories.map((c) => c.id));
  let orphanCategory = 0;
  for (const r of reminders) {
    if (r.categoryId && !categoryIds.has(r.categoryId)) {
      r.categoryId = null;
      orphanCategory++;
    }
  }
  if (orphanCategory > 0)
    warnings.push(`${orphanCategory} recordatorio(s) tenían una categoría que no está en el archivo: quedarán sin categoría.`);

  const reminderById = new Map(reminders.map((r) => [r.id, r]));
  const before = completedOccurrences.length;
  const seenKeys = new Set<string>();
  completedOccurrences = completedOccurrences.filter((o) => {
    const r = reminderById.get(o.reminderId);
    const key = `${o.reminderId}|${o.occurrenceDate}`;
    if (!r || seenKeys.has(key)) return false;
    seenKeys.add(key);
    return true;
  });
  if (completedOccurrences.length < before)
    warnings.push(
      `${before - completedOccurrences.length} registro(s) del historial no corresponden a ningún recordatorio del archivo o están repetidos: se ignoran.`,
    );

  const settings: SettingRecord[] = [];
  let ignoredSettings = 0;
  for (const s of rawSettings) {
    const key = isObject(s) ? s.key : undefined;
    if (isObject(s) && typeof key === 'string' && key in SETTING_VALIDATORS && SETTING_VALIDATORS[key as keyof AppSettings](s.value))
      settings.push({ key, value: s.value } as SettingRecord);
    else ignoredSettings++;
  }
  if (ignoredSettings > 0) warnings.push(`${ignoredSettings} ajuste(s) desconocidos o no válidos se ignoran.`);

  const data: BackupData = { reminders, categories, completedOccurrences, settings };
  return {
    formatVersion: version,
    appVersion: typeof raw.appVersion === 'string' ? raw.appVersion.slice(0, 40) : 'desconocida',
    exportedAt: raw.exportedAt,
    data,
    counts: countsOf(data),
    warnings,
  };
}

/** Lee y valida un archivo elegido por el usuario. */
export async function readBackupFile(file: Blob): Promise<ParsedBackup> {
  if (file.size === 0) throw new BackupError('El archivo está vacío.');
  if (file.size > MAX_BACKUP_BYTES)
    throw new BackupError(`El archivo es demasiado grande (máximo ${MAX_BACKUP_BYTES / 1024 / 1024} MB). No parece una copia de esta aplicación.`);
  let text: string;
  try {
    text = await file.text();
  } catch {
    throw new BackupError('No se pudo leer el archivo.');
  }
  return parseBackup(text);
}

// ───────────────────────── Combinar ─────────────────────────

interface LocalData {
  reminders: Reminder[];
  categories: Category[];
  completedOccurrences: CompletedOccurrence[];
}

interface MergeResult {
  categories: MergeStats;
  reminders: MergeStats;
  completedOccurrences: MergeStats;
  categoriesToPut: Category[];
  remindersToPut: Reminder[];
  occurrencesToAdd: CompletedOccurrence[];
  /** Recordatorios cuyo estado de serie hay que recalcular después. */
  touched: Set<string>;
}

const emptyStats = (): MergeStats => ({ added: 0, updated: 0, duplicates: 0, keptLocal: 0 });

const REMINDER_FIELDS = [
  'title', 'description', 'date', 'time', 'categoryId', 'priority', 'status', 'repeat', 'notes', 'completedAt',
] as const satisfies ReadonlyArray<keyof Reminder>;

function sameReminder(a: Reminder, b: Reminder): boolean {
  return REMINDER_FIELDS.every((f) => JSON.stringify(a[f]) === JSON.stringify(b[f]));
}

/** Mismo título, fecha, hora y repetición = el mismo recordatorio creado dos veces. */
function reminderContentKey(r: Reminder): string {
  return [normalizeText(r.title.trim()), r.date, r.time ?? '', JSON.stringify(normalizeRepeat(r.repeat))].join('|');
}

/**
 * Calcula qué cambia al combinar el archivo con los datos actuales (función pura).
 *  - Mismo identificador: si son iguales se omite; si no, gana la versión modificada más tarde.
 *  - Distinto identificador pero mismo contenido (categoría con el mismo nombre, o recordatorio
 *    con mismo título, fecha, hora y repetición): es un duplicado y se omite.
 *  - El historial se une sin repetir ocurrencias.
 */
export function computeMerge(backup: BackupData, local: LocalData): MergeResult {
  const result: MergeResult = {
    categories: emptyStats(),
    reminders: emptyStats(),
    completedOccurrences: emptyStats(),
    categoriesToPut: [],
    remindersToPut: [],
    occurrencesToAdd: [],
    touched: new Set(),
  };

  // Categorías
  const catById = new Map(local.categories.map((c) => [c.id, c]));
  const catByName = new Map(local.categories.map((c) => [normalizeText(c.name), c]));
  const catMap = new Map<string, string>(); // id en el archivo → id final
  let nextOrder = local.categories.reduce((max, c) => Math.max(max, c.order), -1) + 1;

  for (const c of [...backup.categories].sort((a, b) => a.order - b.order)) {
    const nameKey = normalizeText(c.name);
    const existing = catById.get(c.id);
    if (existing) {
      catMap.set(c.id, c.id);
      const nameOwner = catByName.get(nameKey);
      if (existing.name === c.name && existing.color === c.color) result.categories.duplicates++;
      else if (time(c.updatedAt) > time(existing.updatedAt) && (!nameOwner || nameOwner.id === c.id)) {
        const updated: Category = { ...existing, name: c.name, color: c.color, updatedAt: c.updatedAt };
        catByName.delete(normalizeText(existing.name));
        catByName.set(nameKey, updated);
        catById.set(c.id, updated);
        result.categoriesToPut.push(updated);
        result.categories.updated++;
      } else result.categories.keptLocal++;
      continue;
    }
    const sameName = catByName.get(nameKey);
    if (sameName) {
      catMap.set(c.id, sameName.id);
      result.categories.duplicates++;
      continue;
    }
    const added: Category = { ...c, order: nextOrder++ };
    catById.set(c.id, added);
    catByName.set(nameKey, added);
    catMap.set(c.id, c.id);
    result.categoriesToPut.push(added);
    result.categories.added++;
  }

  // Recordatorios
  const remById = new Map(local.reminders.map((r) => [r.id, r]));
  const remByContent = new Map(local.reminders.map((r) => [reminderContentKey(r), r]));
  const remMap = new Map<string, string>(); // id en el archivo → id final

  for (const original of backup.reminders) {
    const categoryId = original.categoryId ? (catMap.get(original.categoryId) ?? null) : null;
    const r: Reminder = { ...original, categoryId };
    const existing = remById.get(r.id);
    if (existing) {
      remMap.set(r.id, r.id);
      if (sameReminder(existing, r)) result.reminders.duplicates++;
      else if (time(r.updatedAt) > time(existing.updatedAt)) {
        const updated: Reminder = { ...r, createdAt: existing.createdAt };
        remById.set(r.id, updated);
        result.remindersToPut.push(updated);
        result.touched.add(r.id);
        result.reminders.updated++;
      } else result.reminders.keptLocal++;
      continue;
    }
    const twin = remByContent.get(reminderContentKey(r));
    if (twin) {
      remMap.set(r.id, twin.id);
      result.reminders.duplicates++;
      continue;
    }
    remById.set(r.id, r);
    remByContent.set(reminderContentKey(r), r);
    remMap.set(r.id, r.id);
    result.remindersToPut.push(r);
    result.touched.add(r.id);
    result.reminders.added++;
  }

  // Historial de ocurrencias completadas
  const occKeys = new Set(local.completedOccurrences.map((o) => `${o.reminderId}|${o.occurrenceDate}`));
  const occIds = new Set(local.completedOccurrences.map((o) => o.id));
  for (const o of backup.completedOccurrences) {
    const reminderId = remMap.get(o.reminderId);
    // (Siempre existe: parseBackup descarta el historial sin recordatorio.)
    if (!reminderId || !remById.has(reminderId)) continue;
    const key = `${reminderId}|${o.occurrenceDate}`;
    if (occKeys.has(key)) {
      result.completedOccurrences.duplicates++;
      continue;
    }
    const id = occIds.has(o.id) ? createId() : o.id;
    occKeys.add(key);
    occIds.add(id);
    result.occurrencesToAdd.push({ ...o, id, reminderId });
    result.touched.add(reminderId);
    result.completedOccurrences.added++;
  }

  return result;
}

// ───────────────────────── Importar ─────────────────────────

const ALL_TABLES = () => [db.reminders, db.categories, db.settings, db.completedOccurrences];

async function readLocal(): Promise<LocalData> {
  const [reminders, categories, completedOccurrences] = await Promise.all([
    db.reminders.toArray(),
    db.categories.toArray(),
    db.completedOccurrences.toArray(),
  ]);
  return { reminders: reminders.map(stripRecord), categories, completedOccurrences };
}

function buildPlan(mode: ImportMode, backup: ParsedBackup, local: LocalData): { plan: ImportPlan; merge: MergeResult | null } {
  const current = {
    reminders: local.reminders.length,
    categories: local.categories.length,
    completedOccurrences: local.completedOccurrences.length,
  };
  if (mode === 'replace') {
    const all = (n: number): MergeStats => ({ ...emptyStats(), added: n });
    return {
      merge: null,
      plan: {
        mode,
        reminders: all(backup.counts.reminders),
        categories: all(backup.counts.categories),
        completedOccurrences: all(backup.counts.completedOccurrences),
        settings: backup.counts.settings,
        current,
      },
    };
  }
  const merge = computeMerge(backup.data, local);
  return {
    merge,
    plan: {
      mode,
      reminders: merge.reminders,
      categories: merge.categories,
      completedOccurrences: merge.completedOccurrences,
      settings: 0,
      current,
    },
  };
}

/** Vista previa: qué pasaría al importar, sin modificar nada. */
export async function planImport(backup: ParsedBackup, mode: ImportMode): Promise<ImportPlan> {
  const local = await db.transaction('r', ALL_TABLES(), readLocal);
  return buildPlan(mode, backup, local).plan;
}

const toRecord = (r: Reminder): ReminderRecord => ({ ...r, searchTokens: buildSearchTokens(r.title, r.description) });

/** ¿Hay algo que cambiar al combinar? */
export function planHasChanges(plan: ImportPlan): boolean {
  if (plan.mode === 'replace') return true;
  return [plan.reminders, plan.categories, plan.completedOccurrences].some((s) => s.added + s.updated > 0);
}

/**
 * Importa la copia en una única transacción. El plan se recalcula dentro de ella
 * con los datos de ese momento, así que siempre es coherente con lo que se escribe.
 */
export async function importBackup(backup: ParsedBackup, mode: ImportMode): Promise<ImportPlan> {
  return db.transaction('rw', ALL_TABLES(), async () => {
    const local = await readLocal();
    const { plan, merge } = buildPlan(mode, backup, local);

    let touched: Iterable<string>;
    if (mode === 'replace') {
      await Promise.all([db.reminders.clear(), db.categories.clear(), db.settings.clear(), db.completedOccurrences.clear()]);
      await db.categories.bulkAdd(backup.data.categories);
      await db.reminders.bulkAdd(backup.data.reminders.map(toRecord));
      await db.completedOccurrences.bulkAdd(backup.data.completedOccurrences);
      await db.settings.bulkPut(backup.data.settings);
      touched = backup.data.reminders.map((r) => r.id);
    } else {
      const m = merge!;
      await db.categories.bulkPut(m.categoriesToPut);
      await db.reminders.bulkPut(m.remindersToPut.map(toRecord));
      await db.completedOccurrences.bulkAdd(m.occurrencesToAdd);
      touched = m.touched;
    }

    // El estado de cada serie depende de su historial y de la fecha actual.
    for (const id of touched) {
      const record = await db.reminders.get(id);
      if (record && isRecurring(record)) await syncSeriesStatus(record);
    }
    return plan;
  });
}

// ───────────────────────── Última copia ─────────────────────────

const LAST_BACKUP_KEY = 'last-backup-at';

/** Instante de la última copia exportada en este dispositivo (solo informativo). */
export function getLastBackupAt(): string | null {
  try {
    const v = localStorage.getItem(LAST_BACKUP_KEY);
    return isIso(v) ? v : null;
  } catch {
    return null;
  }
}

export function setLastBackupAt(iso: string | null): void {
  try {
    if (iso) localStorage.setItem(LAST_BACKUP_KEY, iso);
    else localStorage.removeItem(LAST_BACKUP_KEY);
  } catch {
    /* localStorage no disponible: solo se pierde el dato informativo */
  }
}
