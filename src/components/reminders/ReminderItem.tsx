import { memo } from 'react';
import { AlertCircle, Check, Clock, Repeat } from 'lucide-react';
import type { ReminderView } from '@/types/reminder';
import type { Category } from '@/types/category';
import type { AppSettings } from '@/types/settings';
import { formatRelativeDate, formatTime } from '@/utils/dates';
import { isOverdue } from '@/utils/reminderLogic';
import { cn } from '@/utils/cn';
import { CategoryChip, PriorityBadge, StatusBadge } from './Badges';

interface ReminderItemProps {
  reminder: ReminderView;
  category: Category | undefined;
  now: Date;
  settings: AppSettings;
  onToggle: (r: ReminderView) => void;
  onOpen: (r: ReminderView) => void;
}

export const ReminderItem = memo(function ReminderItem({
  reminder: r,
  category,
  now,
  settings,
  onToggle,
  onOpen,
}: ReminderItemProps) {
  const done = r.status === 'completed';
  const overdue = isOverdue(r, now);
  const when = [
    formatRelativeDate(r.date, now, settings.dateFormat),
    r.time ? formatTime(r.time, settings.timeFormat) : 'Todo el día',
  ].join(' · ');

  return (
    <li className="flex items-start gap-3 px-4 py-3.5 transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
      <button
        type="button"
        onClick={() => onToggle(r)}
        aria-pressed={done}
        aria-label={done ? `Marcar como pendiente: ${r.title}` : `Marcar como completado: ${r.title}`}
        className={cn(
          'mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition-colors',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500',
          done
            ? 'border-emerald-500 bg-emerald-500 text-white'
            : 'border-slate-300 hover:border-indigo-500 dark:border-slate-600 dark:hover:border-indigo-400',
        )}
      >
        {done && <Check aria-hidden="true" className="h-4 w-4" strokeWidth={3} />}
      </button>

      <button
        type="button"
        onClick={() => onOpen(r)}
        className="min-w-0 flex-1 rounded-lg text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500"
      >
        <p className={cn('font-medium break-words', done && 'text-slate-400 line-through dark:text-slate-500')}>{r.title}</p>
        {r.description && (
          <p className="mt-0.5 line-clamp-1 text-sm text-slate-500 dark:text-slate-400">{r.description}</p>
        )}
        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs">
          <span
            className={cn(
              'inline-flex items-center gap-1',
              overdue ? 'font-semibold text-red-600 dark:text-red-400' : 'text-slate-500 dark:text-slate-400',
            )}
          >
            {overdue ? (
              <AlertCircle aria-hidden="true" className="h-3.5 w-3.5" />
            ) : (
              <Clock aria-hidden="true" className="h-3.5 w-3.5" />
            )}
            {overdue && <span className="sr-only">Atrasado: </span>}
            {when}
          </span>
          {r.occurrence && (
            <span className="inline-flex items-center text-slate-500 dark:text-slate-400" title="Se repite">
              <Repeat aria-hidden="true" className="h-3.5 w-3.5" />
              <span className="sr-only">Se repite</span>
            </span>
          )}
          {r.status === 'postponed' && <StatusBadge status="postponed" />}
          {category && <CategoryChip category={category} />}
          {!done && r.priority !== 'medium' && <PriorityBadge priority={r.priority} />}
        </div>
      </button>
    </li>
  );
});
