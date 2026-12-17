import type { LucideIcon } from 'lucide-react';
import { cn } from '@/utils/cn';

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
  icon?: LucideIcon;
}

interface SegmentedControlProps<T extends string> {
  options: ReadonlyArray<SegmentOption<T>>;
  value: T;
  onChange: (value: T) => void;
  label: string;
  /** Si es true, los segmentos ocupan todo el ancho; si no, se desplazan horizontalmente. */
  fullWidth?: boolean;
}

/** Grupo de opciones excluyentes (filtros, selector de tema, vistas). */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  label,
  fullWidth = false,
}: SegmentedControlProps<T>) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn(
        'flex gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800/70',
        fullWidth ? 'w-full' : 'no-scrollbar max-w-full overflow-x-auto',
      )}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        const Icon = opt.icon;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(opt.value)}
            className={cn(
              'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition-all duration-150',
              'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-indigo-500',
              fullWidth && 'flex-1',
              active
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200',
            )}
          >
            {Icon && <Icon aria-hidden="true" className="h-4 w-4" />}
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
