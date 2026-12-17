import { Flag } from 'lucide-react';
import { PRIORITY_LABELS, STATUS_LABELS, type Priority, type ReminderStatus } from '@/types/reminder';
import type { Category } from '@/types/category';
import { CATEGORY_CHIP } from '@/utils/categoryColors';
import { cn } from '@/utils/cn';

const base = 'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium';

const PRIORITY_CLASS: Record<Priority, string> = {
  low: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  medium: 'bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300',
  high: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  urgent: 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300',
};

export function PriorityBadge({ priority }: { priority: Priority }) {
  return (
    <span className={cn(base, PRIORITY_CLASS[priority])}>
      <Flag aria-hidden="true" className="h-3 w-3" />
      <span className="sr-only">Prioridad </span>
      {PRIORITY_LABELS[priority]}
    </span>
  );
}

const STATUS_CLASS: Record<ReminderStatus, string> = {
  pending: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  postponed: 'bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300',
  completed: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
};

export function StatusBadge({ status }: { status: ReminderStatus }) {
  return <span className={cn(base, STATUS_CLASS[status])}>{STATUS_LABELS[status]}</span>;
}

export function CategoryChip({ category }: { category: Category }) {
  return <span className={cn(base, CATEGORY_CHIP[category.color])}>{category.name}</span>;
}
