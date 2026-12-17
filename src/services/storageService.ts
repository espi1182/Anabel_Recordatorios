import { db } from '@/database/db';
import { defaultCategories } from '@/database/migrations';

export type PersistenceState = 'persisted' | 'not-persisted' | 'unsupported';

/** Estado actual del almacenamiento persistente (sin pedir nada al usuario). */
export async function getPersistenceState(): Promise<PersistenceState> {
  if (!navigator.storage?.persisted) return 'unsupported';
  try {
    return (await navigator.storage.persisted()) ? 'persisted' : 'not-persisted';
  } catch {
    return 'unsupported';
  }
}

/**
 * Pide al navegador que no borre los datos de la app cuando falte espacio.
 * Chrome/Edge lo conceden según el uso (o al instalar la PWA); Firefox puede
 * preguntar al usuario; Safari lo admite desde iOS/macOS 17 y en PWAs instaladas.
 * Si el navegador no lo concede, los datos se siguen guardando igual.
 */
export async function requestPersistentStorage(): Promise<PersistenceState> {
  if (!navigator.storage?.persist) return 'unsupported';
  try {
    if (await navigator.storage.persisted()) return 'persisted';
    return (await navigator.storage.persist()) ? 'persisted' : 'not-persisted';
  } catch {
    return 'unsupported';
  }
}

export interface StorageUsage {
  usage: number;
  quota: number;
}

export async function getStorageUsage(): Promise<StorageUsage | null> {
  if (!navigator.storage?.estimate) return null;
  try {
    const { usage = 0, quota = 0 } = await navigator.storage.estimate();
    return { usage, quota };
  } catch {
    return null;
  }
}

/** Borra todos los datos y restaura las categorías iniciales. Operación irreversible. */
export async function clearAllData(): Promise<void> {
  await db.transaction('rw', [db.reminders, db.categories, db.settings, db.completedOccurrences], async () => {
    await Promise.all([db.reminders.clear(), db.categories.clear(), db.settings.clear(), db.completedOccurrences.clear()]);
    await db.categories.bulkAdd(defaultCategories());
  });
}
