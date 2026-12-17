import type { ReactNode } from 'react';
import type { ReminderView } from '@/types/reminder';
import type { Category } from '@/types/category';
import { useSettings } from '@/hooks/useData';
import { Card } from '@/components/common/Card';
import { useReminderEditor } from './ReminderEditorContext';
import { ReminderItem } from './ReminderItem';

interface ReminderListProps {
  reminders: readonly ReminderView[];
  categories: Map<string, Category>;
  now: Date;
  empty?: ReactNode;
  label?: string;
}

export function ReminderList({ reminders, categories, now, empty, label }: ReminderListProps) {
  const settings = useSettings();
  const { toggleComplete, openDetail } = useReminderEditor();

  if (reminders.length === 0) return empty ? <Card>{empty}</Card> : null;

  return (
    <Card className="overflow-hidden">
      <ul aria-label={label} className="divide-y divide-slate-100 dark:divide-slate-800">
        {reminders.map((r) => (
          <ReminderItem
            key={r.occurrence ? `${r.id}:${r.occurrence}` : r.id}
            reminder={r}
            category={r.categoryId ? categories.get(r.categoryId) : undefined}
            now={now}
            settings={settings}
            onToggle={toggleComplete}
            onOpen={openDetail}
          />
        ))}
      </ul>
    </Card>
  );
}
