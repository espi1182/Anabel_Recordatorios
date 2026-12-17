import { createContext, useContext } from 'react';
import type { Reminder, ReminderInput, ReminderView } from '@/types/reminder';
import type { PostponeOption } from '@/utils/postpone';

export interface ReminderEditorApi {
  /** Abre el formulario de creación (opcionalmente con fecha/hora u otros valores iniciales). */
  openCreate: (defaults?: Partial<ReminderInput>) => void;
  /** Edita el recordatorio (en una serie, la serie completa). */
  openEdit: (reminder: Reminder) => void;
  /** Abre la consulta; en una serie, centrada en la ocurrencia de la vista. */
  openDetail: (view: ReminderView) => void;
  /** Abre la consulta por id (p. ej. al tocar una notificación). date = fecha de la ocurrencia. */
  openDetailFor: (reminderId: string, date: string | null) => void;
  /** Completa / desmarca; en una serie, solo la ocurrencia de la vista. */
  toggleComplete: (view: ReminderView) => void;
  postpone: (view: ReminderView, option: PostponeOption) => void;
  requestDelete: (reminder: Reminder) => void;
}

export const ReminderEditorContext = createContext<ReminderEditorApi | null>(null);

export function useReminderEditor(): ReminderEditorApi {
  const ctx = useContext(ReminderEditorContext);
  if (!ctx) throw new Error('useReminderEditor debe usarse dentro de <ReminderEditorProvider>');
  return ctx;
}
