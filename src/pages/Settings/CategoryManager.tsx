import { useState, type FormEvent } from 'react';
import { Check, Pencil, Plus, Trash2 } from 'lucide-react';
import { CATEGORY_COLORS, type Category, type CategoryColor } from '@/types/category';
import { Button } from '@/components/common/Button';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Dialog } from '@/components/common/Dialog';
import { FormField, inputClass } from '@/components/common/FormField';
import { useToast } from '@/components/common/Toast';
import { useCategories } from '@/hooks/useData';
import {
  countRemindersInCategory,
  createCategory,
  deleteCategory,
  updateCategory,
} from '@/services/categoryService';
import { LIMITS, ValidationError } from '@/services/validation';
import { CATEGORY_COLOR_LABELS, CATEGORY_DOT } from '@/utils/categoryColors';
import { cn } from '@/utils/cn';

const FORM_ID = 'category-form';

function CategoryForm({
  initial,
  onSaved,
}: {
  initial?: Category;
  onSaved: (name: string) => void;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [color, setColor] = useState<CategoryColor>(initial?.color ?? 'indigo');
  const [error, setError] = useState<string>();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      if (initial) await updateCategory(initial.id, { name, color });
      else await createCategory({ name, color });
      onSaved(name.trim());
    } catch (err) {
      setError(err instanceof ValidationError ? err.message : 'No se pudo guardar la categoría.');
    }
  };

  return (
    <form id={FORM_ID} onSubmit={submit} noValidate className="space-y-4 pb-2">
      <FormField label="Nombre" error={error}>
        {({ id, describedBy, invalid }) => (
          <input
            id={id}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setError(undefined);
            }}
            maxLength={LIMITS.categoryName}
            autoFocus
            autoComplete="off"
            aria-invalid={invalid}
            aria-describedby={describedBy}
            className={cn(inputClass, 'h-11')}
          />
        )}
      </FormField>
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-slate-700 dark:text-slate-200">Color</legend>
        <div className="flex flex-wrap gap-2">
          {CATEGORY_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setColor(c)}
              aria-pressed={color === c}
              aria-label={CATEGORY_COLOR_LABELS[c]}
              title={CATEGORY_COLOR_LABELS[c]}
              className={cn(
                'flex h-9 w-9 items-center justify-center rounded-full text-white transition-transform',
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500',
                CATEGORY_DOT[c],
                color === c ? 'scale-110 ring-2 ring-slate-900 ring-offset-2 ring-offset-white dark:ring-white dark:ring-offset-slate-900' : 'hover:scale-105',
              )}
            >
              {color === c && <Check aria-hidden="true" className="h-4 w-4" strokeWidth={3} />}
            </button>
          ))}
        </div>
      </fieldset>
    </form>
  );
}

export function CategoryManager() {
  const categories = useCategories();
  const toast = useToast();
  const [editing, setEditing] = useState<Category | 'new' | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [toDelete, setToDelete] = useState<{ category: Category; count: number } | null>(null);

  const open = (target: Category | 'new') => {
    setEditing(target);
    setFormKey((k) => k + 1);
  };

  const askDelete = async (category: Category) => {
    setToDelete({ category, count: await countRemindersInCategory(category.id) });
  };

  const confirmDelete = async () => {
    if (!toDelete) return;
    try {
      await deleteCategory(toDelete.category.id);
      toast({ message: `Categoría "${toDelete.category.name}" eliminada` });
    } catch (err) {
      toast({ message: err instanceof Error ? err.message : 'No se pudo eliminar.', tone: 'error' });
    }
    setToDelete(null);
  };

  return (
    <>
      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {(categories ?? []).map((c) => (
          <li key={c.id} className="flex items-center gap-3 px-4 py-2.5">
            <span aria-hidden="true" className={cn('h-3 w-3 shrink-0 rounded-full', CATEGORY_DOT[c.color])} />
            <span className="min-w-0 flex-1 truncate font-medium">{c.name}</span>
            <Button variant="ghost" size="icon" onClick={() => open(c)} aria-label={`Editar categoría ${c.name}`}>
              <Pencil aria-hidden="true" className="h-4 w-4" />
            </Button>
            <Button
              variant="danger-ghost"
              size="icon"
              onClick={() => void askDelete(c)}
              aria-label={`Eliminar categoría ${c.name}`}
            >
              <Trash2 aria-hidden="true" className="h-4 w-4" />
            </Button>
          </li>
        ))}
        {categories?.length === 0 && <li className="px-4 py-3 text-sm text-slate-500">No hay categorías.</li>}
      </ul>
      <div className="p-3">
        <Button variant="secondary" size="sm" onClick={() => open('new')} leftIcon={<Plus aria-hidden="true" className="h-4 w-4" />}>
          Añadir categoría
        </Button>
      </div>

      <Dialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing === 'new' ? 'Nueva categoría' : 'Editar categoría'}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditing(null)}>
              Cancelar
            </Button>
            <Button type="submit" form={FORM_ID}>
              Guardar
            </Button>
          </>
        }
      >
        {editing !== null && (
          <CategoryForm
            key={formKey}
            initial={editing === 'new' ? undefined : editing}
            onSaved={(name) => {
              toast({ message: editing === 'new' ? `Categoría "${name}" creada` : 'Categoría actualizada' });
              setEditing(null);
            }}
          />
        )}
      </Dialog>

      <ConfirmDialog
        open={toDelete !== null}
        title="¿Eliminar categoría?"
        message={
          toDelete && (
            <>
              Se eliminará la categoría <strong>"{toDelete.category.name}"</strong>.{' '}
              {toDelete.count > 0
                ? `${toDelete.count} ${toDelete.count === 1 ? 'recordatorio quedará' : 'recordatorios quedarán'} sin categoría; no se borra ninguno.`
                : 'Ningún recordatorio la usa.'}
            </>
          )
        }
        confirmLabel="Eliminar"
        destructive
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      />
    </>
  );
}
