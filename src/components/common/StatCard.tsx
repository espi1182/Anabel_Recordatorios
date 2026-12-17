import type { LucideIcon } from 'lucide-react';
import { cn } from '@/utils/cn';
import { Card } from './Card';

type Tone = 'indigo' | 'amber' | 'emerald' | 'red';

const tones: Record<Tone, string> = {
  indigo: 'bg-indigo-100 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300',
  amber: 'bg-amber-100 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300',
  emerald: 'bg-emerald-100 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-300',
  red: 'bg-red-100 text-red-600 dark:bg-red-500/15 dark:text-red-300',
};

interface StatCardProps {
  label: string;
  /** null mientras no hay dato disponible: se muestra un guion. */
  value: number | null;
  icon: LucideIcon;
  tone: Tone;
}

export function StatCard({ label, value, icon: Icon, tone }: StatCardProps) {
  return (
    <Card className="p-4">
      <div className={cn('mb-3 flex h-9 w-9 items-center justify-center rounded-xl', tones[tone])}>
        <Icon aria-hidden="true" className="h-5 w-5" />
      </div>
      <p className="text-2xl font-bold tabular-nums">{value ?? '—'}</p>
      <p className="text-sm text-slate-500 dark:text-slate-400">{label}</p>
    </Card>
  );
}
