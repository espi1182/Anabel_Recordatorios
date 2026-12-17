import { useEffect, useRef, type KeyboardEvent } from 'react';
import { addDays, format } from 'date-fns';
import { es } from 'date-fns/locale';
import type { ReminderView } from '@/types/reminder';
import type { TimeFormat } from '@/types/settings';
import { WEEKDAY_HEADERS } from '@/utils/calendar';
import { formatTime, parseDateKey, toDateKey } from '@/utils/dates';
import { cn } from '@/utils/cn';
import { describeDay, itemTone, TONE_DOT, TONE_CHIP } from './indicators';

interface MonthViewProps {
  days: readonly string[];
  /** Día seleccionado (determina el mes mostrado). */
  selected: string;
  today: string;
  byDate: ReadonlyMap<string, ReminderView[]>;
  now: Date;
  timeFormat: TimeFormat;
  onSelect: (dateKey: string) => void;
}

const MAX_CHIPS = 2;
const MAX_DOTS = 3;

/** Cuadrícula mensual. Flechas del teclado: cambiar de día (← → ↑ ↓), Inicio/Fin de semana. */
export function MonthView({ days, selected, today, byDate, now, timeFormat, onSelect }: MonthViewProps) {
  const gridRef = useRef<HTMLDivElement>(null);
  const keyboardMove = useRef(false);
  const month = selected.slice(0, 7);

  // Tras moverse con el teclado, el foco sigue al día seleccionado (aunque cambie de mes).
  useEffect(() => {
    if (!keyboardMove.current) return;
    keyboardMove.current = false;
    gridRef.current?.querySelector<HTMLButtonElement>(`[data-date="${selected}"]`)?.focus();
  }, [selected]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const deltas: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    const date = parseDateKey(selected);
    let target: Date | null = null;
    if (e.key in deltas) target = addDays(date, deltas[e.key]);
    else if (e.key === 'Home') target = addDays(date, -((date.getDay() + 6) % 7));
    else if (e.key === 'End') target = addDays(date, 6 - ((date.getDay() + 6) % 7));
    if (!target) return;
    e.preventDefault();
    keyboardMove.current = true;
    onSelect(toDateKey(target));
  };

  return (
    <div className="overflow-hidden rounded-2xl bg-white ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-800">
      <div aria-hidden="true" className="grid grid-cols-7 border-b border-slate-100 dark:border-slate-800">
        {WEEKDAY_HEADERS.map((d) => (
          <div key={d.long} className="py-2 text-center text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">
            <span className="sm:hidden">{d.short}</span>
            <span className="hidden sm:inline">{d.long.slice(0, 3)}</span>
          </div>
        ))}
      </div>

      <div ref={gridRef} onKeyDown={onKeyDown} className="grid grid-cols-7">
        {days.map((key, i) => {
          const items = byDate.get(key) ?? [];
          const inMonth = key.startsWith(month);
          const isSelected = key === selected;
          const isToday = key === today;
          const tones = items.map((v) => itemTone(v, now));
          const label = `${format(parseDateKey(key), "EEEE d 'de' MMMM", { locale: es })}${isToday ? ' (hoy)' : ''}, ${describeDay(items, now)}`;

          return (
            <button
              key={key}
              type="button"
              data-date={key}
              onClick={() => onSelect(key)}
              aria-label={label}
              aria-pressed={isSelected}
              aria-current={isToday ? 'date' : undefined}
              // Solo el día seleccionado entra en el orden de tabulación; el resto, con flechas.
              tabIndex={isSelected ? 0 : -1}
              className={cn(
                'relative flex min-h-14 flex-col items-center gap-1 border-slate-100 p-1 text-left transition-colors sm:min-h-24 sm:items-stretch sm:p-1.5 dark:border-slate-800',
                i % 7 !== 6 && 'border-r',
                i < days.length - 7 && 'border-b',
                'focus-visible:z-10 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-500',
                isSelected ? 'bg-indigo-50 dark:bg-indigo-500/10' : 'hover:bg-slate-50 dark:hover:bg-slate-800/50',
                !inMonth && !isSelected && 'bg-slate-50/60 dark:bg-slate-950/40',
              )}
            >
              <span
                className={cn(
                  'flex h-7 w-7 items-center justify-center rounded-full text-sm sm:self-start',
                  isToday
                    ? 'bg-indigo-600 font-semibold text-white'
                    : inMonth
                      ? 'text-slate-800 dark:text-slate-100'
                      : 'text-slate-400 dark:text-slate-600',
                  isSelected && !isToday && 'font-bold text-indigo-700 dark:text-indigo-300',
                )}
              >
                {Number(key.slice(8))}
              </span>

              {/* Móvil: puntos */}
              {items.length > 0 && (
                <span aria-hidden="true" className="flex items-center gap-0.5 sm:hidden">
                  {tones.slice(0, MAX_DOTS).map((t, j) => (
                    <span key={j} className={cn('h-1.5 w-1.5 rounded-full', TONE_DOT[t])} />
                  ))}
                  {items.length > MAX_DOTS && (
                    <span className="ml-0.5 text-[10px] font-medium leading-none text-slate-500">+{items.length - MAX_DOTS}</span>
                  )}
                </span>
              )}

              {/* Escritorio / tableta: títulos */}
              {items.length > 0 && (
                <span aria-hidden="true" className="hidden min-w-0 flex-col gap-0.5 sm:flex">
                  {items.slice(0, MAX_CHIPS).map((v, j) => (
                    <span
                      key={`${v.id}:${j}`}
                      className={cn('truncate rounded px-1.5 py-0.5 text-xs font-medium', TONE_CHIP[tones[j]])}
                    >
                      {v.time && <span className="mr-1 tabular-nums opacity-75">{formatTime(v.time, timeFormat)}</span>}
                      {v.title}
                    </span>
                  ))}
                  {items.length > MAX_CHIPS && (
                    <span className="px-1.5 text-xs text-slate-500 dark:text-slate-400">+{items.length - MAX_CHIPS} más</span>
                  )}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
