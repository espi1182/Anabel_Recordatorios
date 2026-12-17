import { useMemo } from 'react';
import { useSearchParams } from 'react-router';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { Button } from '@/components/common/Button';
import { PageHeader } from '@/components/common/PageHeader';
import { SegmentedControl, type SegmentOption } from '@/components/common/SegmentedControl';
import { DayAgenda } from '@/components/calendar/DayAgenda';
import { MonthView } from '@/components/calendar/MonthView';
import { WeekView } from '@/components/calendar/WeekView';
import { useReminderEditor } from '@/components/reminders/ReminderEditorContext';
import { useCategoryMap, useOccurrencesBetween, useSettings } from '@/hooks/useData';
import { useNow } from '@/hooks/useNow';
import type { ReminderView } from '@/types/reminder';
import { calendarTitle, getCalendarRange, shiftCursor, type CalendarView } from '@/utils/calendar';
import { isValidDateKey, toDateKey } from '@/utils/dates';
import { groupByDate } from '@/utils/occurrences';
import { compareReminders } from '@/utils/reminderLogic';

const VIEWS: ReadonlyArray<SegmentOption<CalendarView>> = [
  { value: 'month', label: 'Mes' },
  { value: 'week', label: 'Semana' },
  { value: 'day', label: 'Día' },
];

const VIEW_PARAM: Record<CalendarView, string> = { month: 'mes', week: 'semana', day: 'dia' };
const PARAM_VIEW: Record<string, CalendarView> = { mes: 'month', semana: 'week', dia: 'day' };

const PREV_LABEL: Record<CalendarView, string> = { month: 'Mes anterior', week: 'Semana anterior', day: 'Día anterior' };
const NEXT_LABEL: Record<CalendarView, string> = { month: 'Mes siguiente', week: 'Semana siguiente', day: 'Día siguiente' };

const EMPTY: ReminderView[] = [];

export default function CalendarPage() {
  const now = useNow();
  const today = toDateKey(now);
  const settings = useSettings();
  const categories = useCategoryMap();
  const { openCreate } = useReminderEditor();

  // Vista y día seleccionados viven en la URL (?vista=semana&fecha=2026-12-17):
  // sobreviven a recargar la página y funcionan con "Atrás".
  const [params, setParams] = useSearchParams();
  const view = PARAM_VIEW[params.get('vista') ?? ''] ?? 'month';
  const dateParam = params.get('fecha');
  const cursor = dateParam && isValidDateKey(dateParam) ? dateParam : today;

  const navigate = (nextView: CalendarView, nextCursor: string) => {
    const next = new URLSearchParams();
    if (nextView !== 'month') next.set('vista', VIEW_PARAM[nextView]);
    if (nextCursor !== today) next.set('fecha', nextCursor);
    setParams(next, { replace: true });
  };

  const range = useMemo(() => getCalendarRange(view, cursor), [view, cursor]);
  const occurrences = useOccurrencesBetween(range.from, range.to);
  const byDate = useMemo(() => {
    const map = groupByDate(occurrences ?? []);
    for (const list of map.values()) list.sort(compareReminders);
    return map;
  }, [occurrences]);

  const title = calendarTitle(view, cursor);

  return (
    <>
      <PageHeader
        title="Calendario"
        actions={
          <SegmentedControl label="Vista del calendario" options={VIEWS} value={view} onChange={(v) => navigate(v, cursor)} />
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex items-center">
          <Button variant="ghost" size="icon" aria-label={PREV_LABEL[view]} onClick={() => navigate(view, shiftCursor(view, cursor, -1))}>
            <ChevronLeft aria-hidden="true" className="h-5 w-5" />
          </Button>
          <Button variant="ghost" size="icon" aria-label={NEXT_LABEL[view]} onClick={() => navigate(view, shiftCursor(view, cursor, 1))}>
            <ChevronRight aria-hidden="true" className="h-5 w-5" />
          </Button>
        </div>
        <p aria-live="polite" className="min-w-0 flex-1 text-base font-semibold sm:text-lg">
          {title}
        </p>
        <Button size="sm" variant="secondary" onClick={() => navigate(view, today)} disabled={cursor === today}>
          Hoy
        </Button>
        {/* En móvil se usa el botón flotante, que también crea en el día seleccionado. */}
        <div className="hidden lg:block">
          <Button size="sm" onClick={() => openCreate({ date: cursor })} leftIcon={<Plus aria-hidden="true" className="h-4 w-4" />}>
            Nuevo
          </Button>
        </div>
      </div>

      {occurrences === undefined ? (
        <div className="h-96 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-900" aria-hidden="true" />
      ) : view === 'month' ? (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
          <MonthView
            days={range.days}
            selected={cursor}
            today={today}
            byDate={byDate}
            now={now}
            timeFormat={settings.timeFormat}
            onSelect={(key) => navigate('month', key)}
          />
          <DayAgenda dateKey={cursor} items={byDate.get(cursor) ?? EMPTY} categories={categories} now={now} headingId="agenda-dia" />
        </div>
      ) : view === 'week' ? (
        <WeekView
          days={range.days}
          today={today}
          byDate={byDate}
          categories={categories}
          now={now}
          onOpenDay={(key) => navigate('day', key)}
        />
      ) : (
        <DayAgenda dateKey={cursor} items={byDate.get(cursor) ?? EMPTY} categories={categories} now={now} headingId="agenda-dia" />
      )}
    </>
  );
}
