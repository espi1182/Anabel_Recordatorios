import { CalendarPlus, CalendarX2, Plus } from 'lucide-react';
import type { ReminderView } from '@/types/reminder';
import type { Category } from '@/types/category';
import { Button } from '@/components/common/Button';
import { EmptyState } from '@/components/common/EmptyState';
import { ReminderList } from '@/components/reminders/ReminderList';
import { useReminderEditor } from '@/components/reminders/ReminderEditorContext';
import { formatLongDate } from '@/utils/dates';

interface DayAgendaProps {
  dateKey: string;
  items: readonly ReminderView[];
  categories: Map<string, Category>;
  now: Date;
  /** Nivel del encabezado (h2 en mes/día). */
  headingId: string;
}

/** Lista de un día con botón para crear un recordatorio en esa fecha. */
export function DayAgenda({ dateKey, items, categories, now, headingId }: DayAgendaProps) {
  const { openCreate } = useReminderEditor();
  const create = () => openCreate({ date: dateKey });

  return (
    <section aria-labelledby={headingId}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 id={headingId} className="text-lg font-semibold first-letter:uppercase">
            {formatLongDate(dateKey)}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {items.length === 0 ? 'Sin recordatorios' : `${items.length} ${items.length === 1 ? 'recordatorio' : 'recordatorios'}`}
          </p>
        </div>
        <Button size="sm" variant="secondary" onClick={create} leftIcon={<Plus aria-hidden="true" className="h-4 w-4" />}>
          <span>
            Nuevo<span className="sr-only"> recordatorio el {formatLongDate(dateKey)}</span>
          </span>
        </Button>
      </div>
      <ReminderList
        reminders={items}
        categories={categories}
        now={now}
        label={`Recordatorios del ${formatLongDate(dateKey)}`}
        empty={
          <EmptyState
            icon={CalendarX2}
            title="Día libre"
            description="No hay nada programado para este día."
            action={
              <Button variant="secondary" onClick={create} leftIcon={<CalendarPlus aria-hidden="true" className="h-4 w-4" />}>
                Crear para este día
              </Button>
            }
          />
        }
      />
    </section>
  );
}
