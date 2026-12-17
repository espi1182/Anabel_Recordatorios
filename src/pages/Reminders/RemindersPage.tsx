import { useMemo, useState } from 'react';
import { ListChecks, Plus, Search, SearchX, X } from 'lucide-react';
import { Button } from '@/components/common/Button';
import { EmptyState } from '@/components/common/EmptyState';
import { PageHeader } from '@/components/common/PageHeader';
import { SegmentedControl, type SegmentOption } from '@/components/common/SegmentedControl';
import { ReminderList } from '@/components/reminders/ReminderList';
import { useReminderEditor } from '@/components/reminders/ReminderEditorContext';
import { useCategories, useCategoryMap, useProjected, useReminderSearch } from '@/hooks/useData';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { useNow } from '@/hooks/useNow';
import type { ReminderStatus, ReminderView } from '@/types/reminder';
import { toDateKey } from '@/utils/dates';
import { compareCompleted, compareReminders, isOverdue } from '@/utils/reminderLogic';

type StatusFilter = 'all' | ReminderStatus;

const STATUS_FILTERS: ReadonlyArray<SegmentOption<StatusFilter>> = [
  { value: 'all', label: 'Todos' },
  { value: 'pending', label: 'Pendientes' },
  { value: 'postponed', label: 'Pospuestos' },
  { value: 'completed', label: 'Completados' },
];

interface Group {
  key: string;
  title: string;
  items: ReminderView[];
}

/** Agrupa en Atrasados / Hoy / Próximos / Completados. */
function groupReminders(list: readonly ReminderView[], now: Date): Group[] {
  const today = toDateKey(now);
  const groups: Group[] = [
    { key: 'overdue', title: 'Atrasados', items: [] },
    { key: 'today', title: 'Hoy', items: [] },
    { key: 'upcoming', title: 'Próximos', items: [] },
    { key: 'completed', title: 'Completados', items: [] },
  ];
  for (const r of list) {
    if (r.status === 'completed') groups[3].items.push(r);
    else if (isOverdue(r, now)) groups[0].items.push(r);
    else if (r.date === today) groups[1].items.push(r);
    else groups[2].items.push(r);
  }
  groups[0].items.sort(compareReminders);
  groups[1].items.sort(compareReminders);
  groups[2].items.sort(compareReminders);
  groups[3].items.sort(compareCompleted);
  return groups.filter((g) => g.items.length > 0);
}

export default function RemindersPage() {
  const now = useNow();
  const { openCreate } = useReminderEditor();
  const [query, setQuery] = useState('');
  const debounced = useDebouncedValue(query.trim(), 150);
  const [status, setStatus] = useState<StatusFilter>('all');
  const [categoryId, setCategoryId] = useState<string>('all');

  const results = useProjected(useReminderSearch(debounced), now);
  const categories = useCategories();
  const categoryMap = useCategoryMap();

  const categoryOptions = useMemo<ReadonlyArray<SegmentOption<string>>>(
    () => [
      { value: 'all', label: 'Todas' },
      ...(categories ?? []).map((c) => ({ value: c.id, label: c.name })),
      { value: 'none', label: 'Sin categoría' },
    ],
    [categories],
  );

  const filtered = useMemo(() => {
    if (!results) return undefined;
    return results.filter(
      (r) =>
        (status === 'all' || r.status === status) &&
        (categoryId === 'all' || (categoryId === 'none' ? r.categoryId === null : r.categoryId === categoryId)),
    );
  }, [results, status, categoryId]);

  const groups = useMemo(() => (filtered ? groupReminders(filtered, now) : []), [filtered, now]);
  const hasFilters = debounced !== '' || status !== 'all' || categoryId !== 'all';

  return (
    <>
      <PageHeader
        title="Recordatorios"
        subtitle={filtered ? `${filtered.length} ${filtered.length === 1 ? 'recordatorio' : 'recordatorios'}` : undefined}
        actions={
          <Button leftIcon={<Plus aria-hidden="true" className="h-4 w-4" />} onClick={() => openCreate()}>
            Nuevo
          </Button>
        }
      />

      <div className="relative mb-3">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400"
        />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar por título o descripción"
          aria-label="Buscar recordatorios"
          enterKeyHint="search"
          className="h-12 w-full rounded-xl bg-white pl-11 pr-11 text-base ring-1 ring-slate-200 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:bg-slate-900 dark:ring-slate-800 [&::-webkit-search-cancel-button]:hidden"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="Borrar búsqueda"
            className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="mb-5 flex flex-col gap-2">
        <SegmentedControl label="Filtrar por estado" options={STATUS_FILTERS} value={status} onChange={setStatus} />
        {categories && categories.length > 0 && (
          <SegmentedControl label="Filtrar por categoría" options={categoryOptions} value={categoryId} onChange={setCategoryId} />
        )}
      </div>

      {filtered && groups.length === 0 && (
        <ReminderList
          reminders={[]}
          categories={categoryMap}
          now={now}
          empty={
            hasFilters ? (
              <EmptyState icon={SearchX} title="Sin resultados" description="Prueba con otras palabras o quita los filtros." />
            ) : (
              <EmptyState
                icon={ListChecks}
                title="No hay recordatorios"
                description="Crea tu primer recordatorio. Se guarda solo en este dispositivo y funciona sin conexión."
                action={
                  <Button variant="secondary" onClick={() => openCreate()} leftIcon={<Plus aria-hidden="true" className="h-4 w-4" />}>
                    Crear recordatorio
                  </Button>
                }
              />
            )
          }
        />
      )}

      <div className="space-y-6">
        {groups.map((g) => (
          <section key={g.key} aria-labelledby={`grupo-${g.key}`}>
            <h2
              id={`grupo-${g.key}`}
              className={
                'mb-2 px-1 text-sm font-semibold uppercase tracking-wide ' +
                (g.key === 'overdue' ? 'text-red-600 dark:text-red-400' : 'text-slate-500 dark:text-slate-400')
              }
            >
              {g.title} <span className="font-normal">({g.items.length})</span>
            </h2>
            <ReminderList reminders={g.items} categories={categoryMap} now={now} label={g.title} />
          </section>
        ))}
      </div>
    </>
  );
}
