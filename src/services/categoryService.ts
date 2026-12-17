import { db } from '@/database/db';
import { CATEGORY_COLORS, type Category, type CategoryColor } from '@/types/category';
import { createId } from '@/utils/id';
import { normalizeText } from '@/utils/text';
import { LIMITS, NotFoundError, ValidationError } from './validation';

export interface CategoryInput {
  name: string;
  color: CategoryColor;
}

async function validate(input: CategoryInput, excludeId?: string): Promise<void> {
  const name = input.name.trim();
  if (!name) throw new ValidationError({ name: 'El nombre es obligatorio.' });
  if (name.length > LIMITS.categoryName) throw new ValidationError({ name: `Máximo ${LIMITS.categoryName} caracteres.` });
  if (!CATEGORY_COLORS.includes(input.color)) throw new ValidationError({ color: 'Color no válido.' });

  const key = normalizeText(name);
  const all = await db.categories.toArray();
  if (all.some((c) => c.id !== excludeId && normalizeText(c.name) === key))
    throw new ValidationError({ name: 'Ya existe una categoría con ese nombre.' });
}

export async function listCategories(): Promise<Category[]> {
  return db.categories.orderBy('order').toArray();
}

export async function createCategory(input: CategoryInput): Promise<Category> {
  return db.transaction('rw', db.categories, async () => {
    await validate(input);
    const last = await db.categories.orderBy('order').last();
    const now = new Date().toISOString();
    const category: Category = {
      id: createId(),
      name: input.name.trim(),
      color: input.color,
      order: (last?.order ?? -1) + 1,
      createdAt: now,
      updatedAt: now,
    };
    await db.categories.add(category);
    return category;
  });
}

export async function updateCategory(id: string, input: CategoryInput): Promise<Category> {
  return db.transaction('rw', db.categories, async () => {
    const current = await db.categories.get(id);
    if (!current) throw new NotFoundError('La categoría');
    await validate(input, id);
    const updated: Category = { ...current, name: input.name.trim(), color: input.color, updatedAt: new Date().toISOString() };
    await db.categories.put(updated);
    return updated;
  });
}

/** Cuántos recordatorios usan la categoría (para avisar antes de borrarla). */
export function countRemindersInCategory(id: string): Promise<number> {
  return db.reminders.where('categoryId').equals(id).count();
}

/** Borra la categoría; sus recordatorios se conservan, sin categoría. */
export async function deleteCategory(id: string): Promise<void> {
  await db.transaction('rw', db.categories, db.reminders, async () => {
    if (!(await db.categories.get(id))) throw new NotFoundError('La categoría');
    await db.reminders.where('categoryId').equals(id).modify({ categoryId: null });
    await db.categories.delete(id);
  });
}
