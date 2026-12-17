import type { Category } from './category';
import type { CompletedOccurrence, Reminder } from './reminder';
import type { SettingRecord } from './settings';

/**
 * Formato de las copias de seguridad (archivo JSON).
 *
 * `formatVersion` es la versión del FORMATO DEL ARCHIVO, independiente de la versión
 * de la app y del esquema de IndexedDB. Si algún día cambia, se sube el número y
 * `upgradeBackup` (backupService) convierte los archivos antiguos al formato actual.
 */
export const BACKUP_APP_ID = 'recordatorios';
export const BACKUP_FORMAT_VERSION = 1;

export interface BackupData {
  reminders: Reminder[];
  categories: Category[];
  completedOccurrences: CompletedOccurrence[];
  settings: SettingRecord[];
}

export type BackupCounts = { [K in keyof BackupData]: number };

export interface BackupFile {
  app: typeof BACKUP_APP_ID;
  formatVersion: number;
  /** Versión del esquema de IndexedDB con el que se exportó. */
  schemaVersion: number;
  /** Versión de la aplicación que creó el archivo. */
  appVersion: string;
  /** Instante de la exportación (ISO 8601). */
  exportedAt: string;
  counts: BackupCounts;
  data: BackupData;
}

/** Copia ya validada, lista para previsualizar o importar. */
export interface ParsedBackup {
  formatVersion: number;
  appVersion: string;
  exportedAt: string;
  data: BackupData;
  counts: BackupCounts;
  /** Avisos no bloqueantes (p. ej. ajustes desconocidos que se ignoran). */
  warnings: string[];
}

/** combinar: añade lo nuevo y conserva lo existente. reemplazar: borra todo y carga el archivo. */
export type ImportMode = 'merge' | 'replace';

export interface MergeStats {
  /** Registros nuevos que se añaden. */
  added: number;
  /** Registros existentes que se actualizan con la versión más reciente del archivo. */
  updated: number;
  /** Duplicados: ya existen iguales en el dispositivo y se omiten. */
  duplicates: number;
  /** Existen en el dispositivo con cambios más recientes: se conserva la versión local. */
  keptLocal: number;
}

export interface ImportPlan {
  mode: ImportMode;
  reminders: MergeStats;
  categories: MergeStats;
  completedOccurrences: MergeStats;
  /** Ajustes que se aplican (en "combinar" se conservan los del dispositivo). */
  settings: number;
  /** Registros que hay ahora en el dispositivo (lo que se borra al reemplazar). */
  current: Omit<BackupCounts, 'settings'>;
}
