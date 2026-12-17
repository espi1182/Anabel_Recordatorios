import { useId, type ReactNode } from 'react';
import { cn } from '@/utils/cn';

/** Clases compartidas por input, textarea y select. */
export const inputClass = cn(
  'w-full rounded-xl bg-white px-3 text-base ring-1 ring-inset ring-slate-300 transition-shadow',
  'placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500',
  'disabled:cursor-not-allowed disabled:opacity-50',
  'aria-[invalid=true]:ring-red-500 dark:bg-slate-950 dark:ring-slate-700',
);

interface FormFieldProps {
  label: string;
  error?: string;
  hint?: string;
  optional?: boolean;
  className?: string;
  /** Recibe el id del control y los ids de ayuda/errores para enlazarlos (accesibilidad). */
  children: (ids: { id: string; describedBy: string | undefined; invalid: boolean }) => ReactNode;
}

export function FormField({ label, error, hint, optional, className, children }: FormFieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint && hintId, error && errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 flex items-baseline justify-between text-sm font-medium text-slate-700 dark:text-slate-200">
        {label}
        {optional && <span className="text-xs font-normal text-slate-400">Opcional</span>}
      </label>
      {children({ id, describedBy, invalid: !!error })}
      {hint && !error && (
        <p id={hintId} className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="mt-1 text-xs font-medium text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}
