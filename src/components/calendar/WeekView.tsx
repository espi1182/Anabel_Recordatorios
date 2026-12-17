import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { Plus } from 'lucide-react';
import type { ReminderView } from '@/types/reminder';
import type { Category } from '@/types/category';
import { ReminderList } from '@/components/reminders/ReminderList';
import { useReminderEditor } from '@/components/reminders/ReminderEditorContext';
import { formatLongDate, parseDateKey } from '@/utils/dates';
import { cn } from '@/utils/cn';
import { describeDay } from './indicators';

interface WeekViewProps {
  days: readonly string[];
  today: string;
  byDate: ReadonlyMap<string, ReminderView[]>;
  categories: Map<string, Category>;
  now: Date;
  /** Abre la vista diaria de ese día. */
  onOpenDay: (dateKey: string) => void;
}

/** Semana como agenda: un bloque por día, de lunes a domingo. */
export function WeekView({ days, today, byDate, categories, now, onOpenDay }: WeekViewProps) {
  const { openCreate } = useReminderEditor();

  return (
    <ol className="space-y-4" aria-label="Días de la semana">
      {days.map((key) => {
        const items = byDate.get(key) ?? [];
        const date = parseDateKey(key);
        const isToday = key === today;
        return (
          <li key={key}>
            <div className="mb-2 flex items-center gap-2">
              <button
                type="button"
                onClick={() => onOpenDay(key)}
                aria-label={`Ver ${formatLongDate(key)}${isToday ? ' (hoy)' : ''}, ${describeDay(items, now)}`}
                aria-current={isToday ? 'date' : undefined}
                className="flex min-w-0 flex-1 items-center gap-3 rounded-xl px-1 py-1 text-left hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-indigo-500 dark:hover:bg-slate-800/60"
              >
                <span
                  className={cn(
                    'flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-xl text-center leading-none',
                    isToday ? 'bg-indigo-600 text-white' : 'bg-white ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800',
                  )}
                >
                  <span className="text-[10px] font-semibold uppercase">{format(date, 'EEE', { locale: es })}</span>
                  <span className="text-base font-bold">{format(date, 'd')}</span>
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold first-letter:uppercase">{format(date, "EEEE, d 'de' MMMM", { locale: es })}</span>
                  <span className="block text-xs text-slate-500 dark:text-slate-400">{describeDay(items, now)}</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => openCreate({ date: key })}
                aria-label={`Nuevo recordatorio el ${formatLongDate(key)}`}
                title="Nuevo recordatorio en este día"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-indigo-600 focus-visible:outline-2 focus-visible:outline-indigo-500 dark:hover:bg-slate-800"
              >
                <Plus aria-hidden="true" className="h-5 w-5" />
              </button>
            </div>
            {items.length > 0 && (
              <ReminderList reminders={items} categories={categories} now={now} label={`Recordatorios del ${formatLongDate(key)}`} />
            )}
          </li>
        );
      })}
    </ol>
  );
}
