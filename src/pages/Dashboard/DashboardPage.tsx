import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { AlarmClock, ArrowRight, CalendarCheck, CheckCircle2, Clock, Inbox, Plus } from 'lucide-react';
import { Button } from '@/components/common/Button';
import { EmptyState } from '@/components/common/EmptyState';
import { SegmentedControl, type SegmentOption } from '@/components/common/SegmentedControl';
import { StatCard } from '@/components/common/StatCard';
import { ReminderList } from '@/components/reminders/ReminderList';
import { useReminderEditor } from '@/components/reminders/ReminderEditorContext';
import { useCategoryMap, useReminderViews } from '@/hooks/useData';
import { useNow } from '@/hooks/useNow';
import { getGreeting } from '@/utils/greeting';
import { computeStats, filterReminders } from '@/utils/reminderLogic';
import type { ReminderFilter } from '@/types/reminder';

const FILTERS: ReadonlyArray<SegmentOption<ReminderFilter>> = [
  { value: 'all', label: 'Todos' },
  { value: 'today', label: 'Hoy' },
  { value: 'upcoming', label: 'Próximos' },
  { value: 'overdue', label: 'Atrasados' },
  { value: 'completed', label: 'Completados' },
];

const EMPTY_TEXT: Record<ReminderFilter, { title: string; description: string }> = {
  all: { title: 'Sin recordatorios todavía', description: 'Crea tu primer recordatorio; se guarda solo en este dispositivo.' },
  today: { title: 'Nada para hoy', description: 'No tienes recordatorios con fecha de hoy.' },
  upcoming: { title: 'Sin próximos recordatorios', description: 'No tienes nada pendiente por delante.' },
  overdue: { title: 'Nada atrasado', description: '¡Todo al día!' },
  completed: { title: 'Aún no has completado nada', description: 'Los recordatorios completados aparecerán aquí.' },
};

const LIMIT = 8;

export default function DashboardPage() {
  const now = useNow();
  const reminders = useReminderViews(now);
  const categories = useCategoryMap();
  const { openCreate } = useReminderEditor();
  const [filter, setFilter] = useState<ReminderFilter>('upcoming');

  const stats = useMemo(() => (reminders ? computeStats(reminders, now) : null), [reminders, now]);
  const filtered = useMemo(() => (reminders ? filterReminders(reminders, filter, now) : []), [reminders, filter, now]);
  const loading = reminders === undefined;

  return (
    <>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-slate-500 first-letter:uppercase dark:text-slate-400">
            {format(now, "EEEE, d 'de' MMMM", { locale: es })}
          </p>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{getGreeting(now)}</h1>
        </div>
        <Button leftIcon={<Plus aria-hidden="true" className="h-4 w-4" />} onClick={() => openCreate()}>
          Nuevo recordatorio
        </Button>
      </header>

      <section aria-label="Resumen" className="mb-8 grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4">
        <StatCard label="Para hoy" value={stats?.today ?? null} icon={CalendarCheck} tone="indigo" />
        <StatCard label="Pendientes" value={stats?.pending ?? null} icon={Clock} tone="amber" />
        <StatCard label="Completados" value={stats?.completed ?? null} icon={CheckCircle2} tone="emerald" />
        <StatCard label="Atrasados" value={stats?.overdue ?? null} icon={AlarmClock} tone="red" />
      </section>

      {stats && stats.overdue > 0 && filter !== 'overdue' && (
        <div
          role="status"
          className="mb-6 flex flex-wrap items-center gap-3 rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-800 ring-1 ring-red-200 dark:bg-red-500/10 dark:text-red-200 dark:ring-red-500/30"
        >
          <AlarmClock aria-hidden="true" className="h-5 w-5 shrink-0" />
          <span className="min-w-0 flex-1">
            Tienes {stats.overdue} {stats.overdue === 1 ? 'recordatorio atrasado' : 'recordatorios atrasados'}.
          </span>
          <Button size="sm" variant="secondary" onClick={() => setFilter('overdue')}>
            Ver atrasados
          </Button>
        </div>
      )}

      <section aria-labelledby="lista-titulo">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 id="lista-titulo" className="text-lg font-semibold">
            Tus recordatorios
          </h2>
          <SegmentedControl label="Filtrar recordatorios" options={FILTERS} value={filter} onChange={setFilter} />
        </div>

        {!loading && (
          <ReminderList
            reminders={filtered.slice(0, LIMIT)}
            categories={categories}
            now={now}
            label="Recordatorios filtrados"
            empty={
              <EmptyState
                icon={Inbox}
                title={EMPTY_TEXT[filter].title}
                description={EMPTY_TEXT[filter].description}
                action={
                  filter === 'all' || filter === 'upcoming' || filter === 'today' ? (
                    <Button variant="secondary" onClick={() => openCreate()} leftIcon={<Plus aria-hidden="true" className="h-4 w-4" />}>
                      Crear recordatorio
                    </Button>
                  ) : undefined
                }
              />
            }
          />
        )}

        {filtered.length > LIMIT && (
          <Link
            to="/recordatorios"
            className="mt-3 inline-flex items-center gap-1 rounded-lg px-1 text-sm font-medium text-indigo-600 hover:underline dark:text-indigo-400"
          >
            Ver todos ({filtered.length})
            <ArrowRight aria-hidden="true" className="h-4 w-4" />
          </Link>
        )}
      </section>
    </>
  );
}
