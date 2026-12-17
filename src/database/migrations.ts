import type { Dexie, Transaction } from 'dexie';
import type { Category } from '@/types/category';

/**
 * Historial de versiones del esquema de IndexedDB.
 *
 * Reglas para futuras migraciones:
 *  - Nunca modificar ni borrar una versión ya publicada.
 *  - Añadir una nueva entrada con `version` mayor, declarando solo las tablas que
 *    cambian (Dexie hereda el resto) y, si hace falta, una función `upgrade`
 *    que transforme los datos existentes.
 *  - Para eliminar una tabla, declararla con valor `null`.
 *
 * Sintaxis de índices de Dexie: la primera clave es la clave primaria;
 * `&` = único, `*` = multiEntry (un índice por cada elemento de un array),
 * `[a+b]` = índice compuesto.
 */
export interface Migration {
  version: number;
  stores: Record<string, string | null>;
  upgrade?: (tx: Transaction) => Promise<void> | void;
}

export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    stores: {
      // date: listados y rangos del calendario; status: contadores;
      // categoryId: desvincular al borrar categorías; *searchTokens: búsqueda por palabras.
      reminders: 'id, date, status, categoryId, updatedAt, *searchTokens',
      categories: 'id, &name, order',
      settings: 'key',
      // El índice compuesto único impide registrar dos veces la misma ocurrencia.
      completedOccurrences: 'id, reminderId, &[reminderId+occurrenceDate], completedAt',
    },
  },
];

export const CURRENT_SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1].version;

export function applyMigrations(db: Dexie): void {
  for (const m of MIGRATIONS) {
    const v = db.version(m.version).stores(m.stores);
    if (m.upgrade) v.upgrade(m.upgrade);
  }
}

/** Categorías iniciales. IDs fijos para que coincidan entre dispositivos al importar copias. */
export function defaultCategories(now = new Date().toISOString()): Category[] {
  const base: Array<Pick<Category, 'id' | 'name' | 'color'>> = [
    { id: 'cat-personal', name: 'Personal', color: 'indigo' },
    { id: 'cat-trabajo', name: 'Trabajo', color: 'sky' },
    { id: 'cat-salud', name: 'Salud', color: 'emerald' },
    { id: 'cat-hogar', name: 'Hogar', color: 'amber' },
    { id: 'cat-finanzas', name: 'Finanzas', color: 'violet' },
  ];
  return base.map((c, i) => ({ ...c, order: i, createdAt: now, updatedAt: now }));
}
