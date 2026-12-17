import { Dexie, type DexieOptions, type EntityTable } from 'dexie';
import type { CompletedOccurrence, ReminderRecord } from '@/types/reminder';
import type { Category } from '@/types/category';
import type { SettingRecord } from '@/types/settings';
import { applyMigrations, defaultCategories } from './migrations';

export const DB_NAME = 'recordatorios';

export class RemindersDatabase extends Dexie {
  reminders!: EntityTable<ReminderRecord, 'id'>;
  categories!: EntityTable<Category, 'id'>;
  settings!: EntityTable<SettingRecord, 'key'>;
  completedOccurrences!: EntityTable<CompletedOccurrence, 'id'>;

  constructor(name = DB_NAME, options?: DexieOptions) {
    super(name, options);
    applyMigrations(this);

    // Solo se ejecuta la primera vez que se crea la base de datos en el dispositivo.
    this.on('populate', (tx) => {
      tx.table('categories').bulkAdd(defaultCategories());
    });
  }
}

/**
 * Única instancia de la base de datos local (IndexedDB).
 * Es `let` porque puede sustituirse por la versión en memoria (ver abajo); los módulos
 * que la importan ven siempre la instancia actual (enlace vivo de los módulos ES).
 */
export let db = new RemindersDatabase();

let temporary = false;

/** true si los datos solo están en memoria y se perderán al cerrar la página. */
export function isTemporaryDatabase(): boolean {
  return temporary;
}

/**
 * Alternativa cuando el navegador no permite IndexedDB (almacenamiento o cookies bloqueados,
 * algunos modos privados): la misma base de datos, pero en memoria. La app funciona con
 * normalidad, y se puede importar y exportar una copia; al cerrar la página se pierde todo.
 * La implementación en memoria solo se descarga si hace falta.
 */
export async function switchToMemoryDatabase(): Promise<void> {
  const { indexedDB, IDBKeyRange } = await import('fake-indexeddb');
  // También como dependencia global: las consultas en vivo (liveQuery) de Dexie la usan
  // y, sin ella, nunca se resolverían (los contadores y las listas se quedarían vacíos).
  Dexie.dependencies.indexedDB = indexedDB;
  Dexie.dependencies.IDBKeyRange = IDBKeyRange;
  db.close();
  db = new RemindersDatabase(`${DB_NAME}-temporal`, { indexedDB, IDBKeyRange });
  await db.open();
  temporary = true;
}
