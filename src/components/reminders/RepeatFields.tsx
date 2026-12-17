import { useId } from 'react';
import { DEFAULT_REPEAT, type RepeatFrequency, type RepeatRule, type RepeatUnit } from '@/types/reminder';
import type { DateFormat } from '@/types/settings';
import { inputClass } from '@/components/common/FormField';
import { SegmentedControl, type SegmentOption } from '@/components/common/SegmentedControl';
import { formatRelativeDate, isValidDateKey, parseDateKey } from '@/utils/dates';
import { describeRepeat, nextOccurrences, WEEKDAY_NAMES, WEEKDAYS_MONDAY_FIRST } from '@/utils/recurrence';
import { cn } from '@/utils/cn';

/** Estado del formulario de repetición (los números se guardan como texto mientras se escriben). */
export interface RepeatState {
  frequency: RepeatFrequency;
  interval: string;
  unit: RepeatUnit;
  weekdays: number[];
  end: 'never' | 'date' | 'count';
  endDate: string;
  count: string;
}

export function repeatStateFrom(rule: RepeatRule | undefined): RepeatState {
  const r = rule ?? DEFAULT_REPEAT;
  return {
    frequency: r.frequency,
    interval: String(r.interval || 1),
    unit: r.unit,
    weekdays: [...r.weekdays],
    end: r.count != null ? 'count' : r.endDate != null ? 'date' : 'never',
    endDate: r.endDate ?? '',
    count: r.count != null ? String(r.count) : '10',
  };
}

const toInt = (text: string) => (/^\d+$/.test(text.trim()) ? Number(text.trim()) : Number.NaN);

export function repeatRuleFrom(s: RepeatState): RepeatRule {
  if (s.frequency === 'none') return { ...DEFAULT_REPEAT };
  return {
    frequency: s.frequency,
    interval: s.frequency === 'custom' ? toInt(s.interval) : 1,
    unit: s.unit,
    weekdays: s.weekdays,
    endDate: s.end === 'date' ? s.endDate || '' : null,
    count: s.end === 'count' ? toInt(s.count) : null,
  };
}

const FREQUENCY_OPTIONS: ReadonlyArray<{ value: RepeatFrequency; label: string }> = [
  { value: 'none', label: 'No se repite' },
  { value: 'daily', label: 'Todos los días' },
  { value: 'weekly', label: 'Cada semana' },
  { value: 'monthly', label: 'Cada mes' },
  { value: 'yearly', label: 'Cada año' },
  { value: 'custom', label: 'Personalizado…' },
];

const UNIT_OPTIONS: ReadonlyArray<{ value: RepeatUnit; label: string }> = [
  { value: 'day', label: 'días' },
  { value: 'week', label: 'semanas' },
  { value: 'month', label: 'meses' },
  { value: 'year', label: 'años' },
];

const END_OPTIONS: ReadonlyArray<SegmentOption<RepeatState['end']>> = [
  { value: 'never', label: 'Nunca' },
  { value: 'date', label: 'En una fecha' },
  { value: 'count', label: 'Tras N veces' },
];

const WEEKDAY_LETTERS: Record<number, string> = { 1: 'L', 2: 'M', 3: 'X', 4: 'J', 5: 'V', 6: 'S', 0: 'D' };

interface RepeatFieldsProps {
  value: RepeatState;
  onChange: (next: RepeatState) => void;
  /** Fecha de inicio ('yyyy-MM-dd'), para el día por defecto y la vista previa. */
  startDate: string;
  error?: string;
  dateFormat: DateFormat;
  now: Date;
}

export function RepeatFields({ value, onChange, startDate, error, dateFormat, now }: RepeatFieldsProps) {
  const ids = useId();
  const errorId = `${ids}-error`;
  const previewId = `${ids}-preview`;
  const startWeekday = isValidDateKey(startDate) ? parseDateKey(startDate).getDay() : 1;
  const isWeekly = value.frequency === 'weekly' || (value.frequency === 'custom' && value.unit === 'week');

  const update = (patch: Partial<RepeatState>) => {
    const next = { ...value, ...patch };
    const weekly = next.frequency === 'weekly' || (next.frequency === 'custom' && next.unit === 'week');
    // Al pasar a semanal, se marca por defecto el día de la semana de la fecha de inicio.
    if (weekly && next.weekdays.length === 0) next.weekdays = [startWeekday];
    onChange(next);
  };

  const toggleWeekday = (day: number) => {
    const has = value.weekdays.includes(day);
    // Siempre queda al menos un día marcado.
    if (has && value.weekdays.length === 1) return;
    update({ weekdays: has ? value.weekdays.filter((d) => d !== day) : [...value.weekdays, day] });
  };

  // Vista previa: solo si la regla actual es válida.
  let preview: string | null = null;
  if (value.frequency !== 'none' && !error && isValidDateKey(startDate)) {
    const rule = repeatRuleFrom(value);
    const okNumbers =
      (rule.frequency !== 'custom' || Number.isInteger(rule.interval)) && (rule.count == null || Number.isInteger(rule.count));
    const okEnd = rule.endDate == null || isValidDateKey(rule.endDate);
    if (okNumbers && okEnd) {
      const next = nextOccurrences(rule, startDate, startDate, 3).map((k) => formatRelativeDate(k, now, dateFormat));
      preview = next.length
        ? `${describeRepeat(rule, startDate, dateFormat)}. Primeras fechas: ${next.join(', ')}${next.length === 3 ? '…' : '.'}`
        : null;
    }
  }

  const describedBy = [error ? errorId : null, preview ? previewId : null].filter(Boolean).join(' ') || undefined;

  return (
    <fieldset className="space-y-3 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
      <legend className="px-1 text-sm font-medium text-slate-700 dark:text-slate-200">Repetición</legend>

      <select
        data-field="repeat"
        aria-label="Repetir"
        value={value.frequency}
        onChange={(e) => update({ frequency: e.target.value as RepeatFrequency })}
        aria-invalid={!!error}
        aria-describedby={describedBy}
        className={cn(inputClass, 'h-11')}
      >
        {FREQUENCY_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>

      {value.frequency === 'custom' && (
        <div className="flex items-center gap-2 text-sm">
          <label htmlFor={`${ids}-interval`}>Cada</label>
          <input
            id={`${ids}-interval`}
            type="number"
            inputMode="numeric"
            min={1}
            max={999}
            value={value.interval}
            onChange={(e) => update({ interval: e.target.value })}
            aria-invalid={!!error}
            className={cn(inputClass, 'h-11 w-20')}
          />
          <select
            aria-label="Unidad"
            value={value.unit}
            onChange={(e) => update({ unit: e.target.value as RepeatUnit })}
            className={cn(inputClass, 'h-11 flex-1')}
          >
            {UNIT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
      )}

      {isWeekly && (
        <div>
          <p id={`${ids}-days`} className="mb-1.5 text-sm text-slate-600 dark:text-slate-300">
            Días de la semana
          </p>
          <div role="group" aria-labelledby={`${ids}-days`} className="flex justify-between gap-1">
            {WEEKDAYS_MONDAY_FIRST.map((d) => {
              const active = value.weekdays.includes(d);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={active}
                  aria-label={WEEKDAY_NAMES[d]}
                  title={WEEKDAY_NAMES[d]}
                  onClick={() => toggleWeekday(d)}
                  className={cn(
                    'flex h-10 w-10 items-center justify-center rounded-full text-sm font-semibold transition-colors',
                    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500',
                    active
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700',
                  )}
                >
                  {WEEKDAY_LETTERS[d]}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {value.frequency !== 'none' && (
        <div className="space-y-2">
          <p className="text-sm text-slate-600 dark:text-slate-300">Termina</p>
          <SegmentedControl label="Cuándo termina" options={END_OPTIONS} value={value.end} onChange={(end) => update({ end })} fullWidth />
          {value.end === 'date' && (
            <input
              type="date"
              aria-label="Fecha de finalización"
              value={value.endDate}
              min={startDate}
              onChange={(e) => update({ endDate: e.target.value })}
              aria-invalid={!!error}
              className={cn(inputClass, 'h-11 appearance-none')}
            />
          )}
          {value.end === 'count' && (
            <div className="flex items-center gap-2 text-sm">
              <label htmlFor={`${ids}-count`} className="whitespace-nowrap">
                Después de
              </label>
              <input
                id={`${ids}-count`}
                type="number"
                inputMode="numeric"
                min={1}
                max={9999}
                value={value.count}
                onChange={(e) => update({ count: e.target.value })}
                aria-invalid={!!error}
                className={cn(inputClass, 'h-11 w-24')}
              />
              <span>veces</span>
            </div>
          )}
        </div>
      )}

      {error && (
        <p id={errorId} role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
      {preview && (
        <p id={previewId} aria-live="polite" className="rounded-lg bg-indigo-50 px-3 py-2 text-sm text-indigo-900 dark:bg-indigo-500/10 dark:text-indigo-200">
          {preview}
        </p>
      )}
    </fieldset>
  );
}
