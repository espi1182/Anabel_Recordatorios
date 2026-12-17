import type { ReactNode } from 'react';
import { addDays } from 'date-fns';
import {
  AlarmClock,
  CalendarClock,
  Check,
  FileText,
  History,
  Pencil,
  Repeat,
  RotateCcw,
  StickyNote,
  Tag,
  Trash2,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { CompletedOccurrence, ReminderView } from '@/types/reminder';
import type { Category } from '@/types/category';
import type { AppSettings } from '@/types/settings';
import { Button } from '@/components/common/Button';
import {
  formatDate,
  formatLongDate,
  formatRelativeDate,
  formatTime,
  formatTimestamp,
  parseDateKey,
  toDateKey,
} from '@/utils/dates';
import { describeRepeat, nextOccurrences } from '@/utils/recurrence';
import { isOverdue } from '@/utils/reminderLogic';
import { availablePostponeOptions, POSTPONE_LABELS, type PostponeOption } from '@/utils/postpone';
import { CategoryChip, PriorityBadge, StatusBadge } from './Badges';

function Row({ icon: Icon, label, children }: { icon: LucideIcon; label: string; children: ReactNode }) {
  return (
    <div className="flex gap-3 py-3">
      <Icon aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-slate-400" />
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">{label}</p>
        <div className="mt-0.5 break-words">{children}</div>
      </div>
    </div>
  );
}

interface ReminderDetailProps {
  reminder: ReminderView;
  /** Ocurrencias completadas (series), más reciente primero. */
  history: readonly CompletedOccurrence[];
  category: Category | undefined;
  settings: AppSettings;
  now: Date;
  onPostpone: (option: PostponeOption) => void;
  onSelectOccurrence: (occurrence: string) => void;
}

const HISTORY_PREVIEW = 5;

/** Contenido del diálogo de consulta. Las acciones principales van en el pie del diálogo. */
export function ReminderDetail({
  reminder: r,
  history,
  category,
  settings,
  now,
  onPostpone,
  onSelectOccurrence,
}: ReminderDetailProps) {
  const done = r.status === 'completed';
  const overdue = isOverdue(r, now);
  const recurring = r.occurrence !== null;
  const upcoming = recurring
    ? nextOccurrences(r.repeat, r.seriesStart, toDateKey(addDays(parseDateKey(r.date), 1)), 3)
    : [];

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <StatusBadge status={r.status} />
        <PriorityBadge priority={r.priority} />
        {overdue && (
          <span className="inline-flex rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-700 dark:bg-red-500/15 dark:text-red-300">
            Atrasado
          </span>
        )}
      </div>

      <div className="divide-y divide-slate-100 dark:divide-slate-800">
        <Row icon={CalendarClock} label={recurring ? 'Esta ocurrencia' : 'Cuándo'}>
          <span className="inline-block first-letter:uppercase">{formatLongDate(r.date)}</span>
          {' · '}
          {r.time ? formatTime(r.time, settings.timeFormat) : 'Todo el día'}
        </Row>

        {r.description && (
          <Row icon={FileText} label="Descripción">
            <p className="whitespace-pre-wrap">{r.description}</p>
          </Row>
        )}

        <Row icon={Tag} label="Categoría">
          {category ? <CategoryChip category={category} /> : <span className="text-slate-500">Sin categoría</span>}
        </Row>

        <Row icon={Repeat} label="Repetición">
          <p>{describeRepeat(r.repeat, r.seriesStart, settings.dateFormat)}</p>
          {recurring && (
            <>
              <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
                Desde el {formatDate(r.seriesStart, settings.dateFormat)}
              </p>
              {upcoming.length > 0 && (
                <div className="mt-2">
                  <p className="text-sm text-slate-500 dark:text-slate-400">Siguientes:</p>
                  <div className="mt-1 flex flex-wrap gap-2">
                    {upcoming.map((key) => (
                      <Button key={key} size="sm" variant="secondary" onClick={() => onSelectOccurrence(key)}>
                        {formatRelativeDate(key, now, settings.dateFormat)}
                      </Button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </Row>

        {recurring && (
          <Row icon={History} label="Historial">
            {history.length === 0 ? (
              <span className="text-slate-500 dark:text-slate-400">Aún no has completado ninguna ocurrencia.</span>
            ) : (
              <>
                <p>
                  {history.length} {history.length === 1 ? 'ocurrencia completada' : 'ocurrencias completadas'}
                </p>
                <ul className="mt-1 space-y-0.5 text-sm text-slate-600 dark:text-slate-300">
                  {history.slice(0, HISTORY_PREVIEW).map((h) => (
                    <li key={h.id} className="flex items-center gap-1.5">
                      <Check aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                      <button
                        type="button"
                        onClick={() => onSelectOccurrence(h.occurrenceDate)}
                        className="rounded text-left hover:underline focus-visible:outline-2 focus-visible:outline-indigo-500"
                      >
                        {formatRelativeDate(h.occurrenceDate, now, settings.dateFormat)}
                      </button>
                      <span className="text-xs text-slate-400">
                        · hecho el {formatTimestamp(h.completedAt, settings.dateFormat, settings.timeFormat)}
                      </span>
                    </li>
                  ))}
                </ul>
                {history.length > HISTORY_PREVIEW && (
                  <p className="mt-1 text-xs text-slate-500">y {history.length - HISTORY_PREVIEW} más</p>
                )}
              </>
            )}
          </Row>
        )}

        {r.notes && (
          <Row icon={StickyNote} label="Notas">
            <p className="whitespace-pre-wrap">{r.notes}</p>
          </Row>
        )}

        {!done && !recurring && (
          <Row icon={AlarmClock} label="Posponer">
            <div className="mt-1 flex flex-wrap gap-2">
              {availablePostponeOptions(r).map((opt) => (
                <Button key={opt} size="sm" variant="secondary" onClick={() => onPostpone(opt)}>
                  {POSTPONE_LABELS[opt]}
                </Button>
              ))}
            </div>
          </Row>
        )}
      </div>

      <dl className="mt-3 grid grid-cols-1 gap-1 rounded-xl bg-slate-50 p-3 text-xs text-slate-500 sm:grid-cols-2 dark:bg-slate-800/50 dark:text-slate-400">
        <div>
          <dt className="inline">Creado: </dt>
          <dd className="inline">{formatTimestamp(r.createdAt, settings.dateFormat, settings.timeFormat)}</dd>
        </div>
        <div>
          <dt className="inline">Modificado: </dt>
          <dd className="inline">{formatTimestamp(r.updatedAt, settings.dateFormat, settings.timeFormat)}</dd>
        </div>
        {r.completedAt && (
          <div>
            <dt className="inline">Completado: </dt>
            <dd className="inline">{formatTimestamp(r.completedAt, settings.dateFormat, settings.timeFormat)}</dd>
          </div>
        )}
      </dl>
    </div>
  );
}

interface DetailActionsProps {
  reminder: ReminderView;
  onDelete: () => void;
  onEdit: () => void;
  onToggle: () => void;
}

export function ReminderDetailActions({ reminder, onDelete, onEdit, onToggle }: DetailActionsProps) {
  const done = reminder.status === 'completed';
  return (
    <>
      <Button
        variant="danger-ghost"
        onClick={onDelete}
        leftIcon={<Trash2 aria-hidden="true" className="h-4 w-4" />}
        className="sm:mr-auto"
      >
        Eliminar
      </Button>
      <Button variant="secondary" onClick={onEdit} leftIcon={<Pencil aria-hidden="true" className="h-4 w-4" />}>
        Editar
      </Button>
      <Button
        onClick={onToggle}
        leftIcon={
          done ? <RotateCcw aria-hidden="true" className="h-4 w-4" /> : <Check aria-hidden="true" className="h-4 w-4" />
        }
      >
        {done ? 'Marcar pendiente' : reminder.occurrence ? 'Completar esta vez' : 'Completar'}
      </Button>
    </>
  );
}
