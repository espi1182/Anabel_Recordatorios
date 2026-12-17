import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { addHours, startOfHour } from 'date-fns';
import { PRIORITIES, PRIORITY_LABELS, type Priority, type Reminder, type ReminderInput } from '@/types/reminder';
import type { Category } from '@/types/category';
import { FormField, inputClass } from '@/components/common/FormField';
import { SegmentedControl } from '@/components/common/SegmentedControl';
import { validateReminderInput } from '@/services/reminderService';
import { LIMITS } from '@/services/validation';
import { toDateKey, toTimeKey } from '@/utils/dates';
import { cn } from '@/utils/cn';
import { useSettings } from '@/hooks/useData';
import { RepeatFields, repeatRuleFrom, repeatStateFrom, type RepeatState } from './RepeatFields';

export const REMINDER_FORM_ID = 'reminder-form';

interface FormState {
  title: string;
  description: string;
  date: string;
  allDay: boolean;
  time: string;
  categoryId: string;
  priority: Priority;
  notes: string;
  repeat: RepeatState;
}

function initialState(reminder: Reminder | undefined, defaults: Partial<ReminderInput> | undefined): FormState {
  if (reminder) {
    return {
      title: reminder.title,
      description: reminder.description,
      date: reminder.date,
      allDay: reminder.time === null,
      time: reminder.time ?? '09:00',
      categoryId: reminder.categoryId ?? '',
      priority: reminder.priority,
      notes: reminder.notes,
      repeat: repeatStateFrom(reminder.repeat),
    };
  }
  // Por defecto: la próxima hora en punto (si son las 23:xx, mañana a las 00:00).
  const next = addHours(startOfHour(new Date()), 1);
  const date = defaults?.date ?? toDateKey(next);
  const time = defaults?.time !== undefined ? defaults.time : defaults?.date ? '09:00' : toTimeKey(next);
  return {
    title: defaults?.title ?? '',
    description: defaults?.description ?? '',
    date,
    allDay: time === null,
    time: time ?? '09:00',
    categoryId: defaults?.categoryId ?? '',
    priority: defaults?.priority ?? 'medium',
    notes: defaults?.notes ?? '',
    repeat: repeatStateFrom(defaults?.repeat),
  };
}

function toInput(s: FormState): ReminderInput {
  return {
    title: s.title,
    description: s.description,
    date: s.date,
    time: s.allDay ? null : s.time,
    categoryId: s.categoryId || null,
    priority: s.priority,
    notes: s.notes,
    repeat: repeatRuleFrom(s.repeat),
  };
}

interface ReminderFormProps {
  reminder?: Reminder;
  defaults?: Partial<ReminderInput>;
  categories: readonly Category[];
  /** Debe lanzar ValidationError con `fieldErrors` si el servicio rechaza los datos. */
  onSubmit: (input: ReminderInput) => Promise<void>;
  onDirtyChange: (dirty: boolean) => void;
  onBusyChange: (busy: boolean) => void;
}

const PRIORITY_OPTIONS = PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABELS[p] }));

export function ReminderForm({ reminder, defaults, categories, onSubmit, onDirtyChange, onBusyChange }: ReminderFormProps) {
  const [initial] = useState(() => initialState(reminder, defaults));
  const [state, setState] = useState<FormState>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(false);
  const settings = useSettings();

  const dirty = useMemo(() => JSON.stringify(state) !== JSON.stringify(initial), [state, initial]);
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    const next = { ...state, [key]: value };
    setState(next);
    // Tras el primer intento de guardar, revalida mientras se escribe.
    if (submitted) setErrors(validateReminderInput(toInput(next)));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitted(true);
    const input = toInput(state);
    const found = validateReminderInput(input);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      // Lleva el foco al primer campo con error.
      const first = Object.keys(found)[0];
      document.querySelector<HTMLElement>(`#${REMINDER_FORM_ID} [data-field="${first}"]`)?.focus();
      return;
    }
    onBusyChange(true);
    try {
      await onSubmit(input);
    } catch (err) {
      const fieldErrors = (err as { fieldErrors?: Record<string, string> }).fieldErrors;
      if (fieldErrors) setErrors(fieldErrors);
      else throw err;
    } finally {
      onBusyChange(false);
    }
  };

  return (
    <form id={REMINDER_FORM_ID} onSubmit={handleSubmit} noValidate className="space-y-4 pb-2">
      <FormField label="Título" error={errors.title}>
        {({ id, describedBy, invalid }) => (
          <input
            id={id}
            data-field="title"
            value={state.title}
            onChange={(e) => set('title', e.target.value)}
            maxLength={LIMITS.title}
            autoFocus={!reminder}
            autoComplete="off"
            enterKeyHint="done"
            placeholder="¿Qué quieres recordar?"
            aria-invalid={invalid}
            aria-describedby={describedBy}
            aria-required="true"
            className={cn(inputClass, 'h-11')}
          />
        )}
      </FormField>

      <FormField label="Descripción" optional error={errors.description}>
        {({ id, describedBy, invalid }) => (
          <textarea
            id={id}
            data-field="description"
            value={state.description}
            onChange={(e) => set('description', e.target.value)}
            maxLength={LIMITS.description}
            rows={2}
            aria-invalid={invalid}
            aria-describedby={describedBy}
            className={cn(inputClass, 'resize-y py-2.5')}
          />
        )}
      </FormField>

      <div className="grid grid-cols-2 gap-3">
        <FormField label={state.repeat.frequency === 'none' ? 'Fecha' : 'Empieza el'} error={errors.date}>
          {({ id, describedBy, invalid }) => (
            <input
              id={id}
              data-field="date"
              type="date"
              value={state.date}
              onChange={(e) => set('date', e.target.value)}
              aria-invalid={invalid}
              aria-describedby={describedBy}
              aria-required="true"
              className={cn(inputClass, 'h-11 appearance-none')}
            />
          )}
        </FormField>
        <FormField label="Hora" error={errors.time}>
          {({ id, describedBy, invalid }) => (
            <input
              id={id}
              data-field="time"
              type="time"
              value={state.allDay ? '' : state.time}
              onChange={(e) => set('time', e.target.value)}
              disabled={state.allDay}
              aria-invalid={invalid}
              aria-describedby={describedBy}
              className={cn(inputClass, 'h-11 appearance-none')}
            />
          )}
        </FormField>
      </div>

      <label className="flex cursor-pointer items-center gap-3 text-sm font-medium">
        <input
          type="checkbox"
          checked={state.allDay}
          onChange={(e) => set('allDay', e.target.checked)}
          className="h-5 w-5 rounded accent-indigo-600"
        />
        Todo el día (sin hora concreta)
      </label>

      <RepeatFields
        value={state.repeat}
        onChange={(next) => set('repeat', next)}
        startDate={state.date}
        error={errors.repeat}
        dateFormat={settings.dateFormat}
        now={new Date()}
      />

      <FormField label="Categoría">
        {({ id }) => (
          <select
            id={id}
            value={state.categoryId}
            onChange={(e) => set('categoryId', e.target.value)}
            className={cn(inputClass, 'h-11')}
          >
            <option value="">Sin categoría</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        )}
      </FormField>

      <div>
        <p className="mb-1.5 text-sm font-medium text-slate-700 dark:text-slate-200">Prioridad</p>
        <SegmentedControl
          label="Prioridad"
          options={PRIORITY_OPTIONS}
          value={state.priority}
          onChange={(v) => set('priority', v)}
          fullWidth
        />
      </div>

      <FormField label="Notas adicionales" optional error={errors.notes}>
        {({ id, describedBy, invalid }) => (
          <textarea
            id={id}
            data-field="notes"
            value={state.notes}
            onChange={(e) => set('notes', e.target.value)}
            maxLength={LIMITS.notes}
            rows={3}
            aria-invalid={invalid}
            aria-describedby={describedBy}
            className={cn(inputClass, 'resize-y py-2.5')}
          />
        )}
      </FormField>
    </form>
  );
}
