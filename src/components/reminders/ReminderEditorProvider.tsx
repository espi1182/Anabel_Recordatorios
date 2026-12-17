import { useCallback, useMemo, useState, type ReactNode } from 'react';
import type { Reminder, ReminderInput, ReminderView } from '@/types/reminder';
import { Button } from '@/components/common/Button';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Dialog } from '@/components/common/Dialog';
import { useToast } from '@/components/common/Toast';
import { useCategories, useCategoryMap, useOccurrenceHistory, useReminder, useSettings } from '@/hooks/useData';
import { useNow } from '@/hooks/useNow';
import {
  completeOccurrence,
  createReminder,
  deleteReminder,
  getReminder,
  postponeReminder,
  restoreReminder,
  restoreReminderState,
  setReminderCompleted,
  uncompleteOccurrence,
  updateReminder,
} from '@/services/reminderService';
import { computePostpone, type PostponeOption } from '@/utils/postpone';
import { formatRelativeDate, formatTime } from '@/utils/dates';
import { isOccurrence, isRecurring } from '@/utils/recurrence';
import { occurrenceView, projectReminder, singleView } from '@/utils/occurrences';
import { ReminderEditorContext, type ReminderEditorApi } from './ReminderEditorContext';
import { REMINDER_FORM_ID, ReminderForm } from './ReminderForm';
import { ReminderDetail, ReminderDetailActions } from './ReminderDetail';

type FormTarget = { mode: 'create'; defaults?: Partial<ReminderInput> } | { mode: 'edit'; reminder: Reminder };

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : 'Ocurrió un error inesperado.';
}

/**
 * Centraliza crear, consultar, editar, completar, posponer y eliminar, para que
 * cualquier pantalla (inicio, lista, calendario) use los mismos diálogos.
 */
export function ReminderEditorProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const settings = useSettings();
  const categories = useCategories() ?? [];
  const categoryMap = useCategoryMap();
  const now = useNow();

  const [form, setForm] = useState<FormTarget | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  // Consulta: id del recordatorio y, en una serie, la ocurrencia elegida.
  const [detailTarget, setDetailTarget] = useState<{ id: string; occurrence: string | null } | null>(null);
  const detailRaw = useReminder(detailTarget?.id ?? null);
  const detailRecurring = !!detailRaw && isRecurring(detailRaw);
  const history = useOccurrenceHistory(detailRecurring && detailRaw ? detailRaw.id : null);

  const detail = useMemo<ReminderView | null>(() => {
    if (!detailRaw || !detailTarget) return null;
    if (!isRecurring(detailRaw)) return singleView(detailRaw);
    if (!history) return null;
    const done = new Map(history.map((h) => [h.occurrenceDate, h.completedAt]));
    const occ = detailTarget.occurrence;
    // Si la regla cambió y la fecha ya no es una ocurrencia, se muestra la actual.
    if (occ && isOccurrence(detailRaw.repeat, detailRaw.date, occ)) return occurrenceView(detailRaw, occ, done);
    return projectReminder(detailRaw, new Map([[detailRaw.id, done]]), now);
  }, [detailRaw, detailTarget, history, now]);

  const [deleteTarget, setDeleteTarget] = useState<Reminder | null>(null);

  // ── Acciones ──

  const openCreate = useCallback((defaults?: Partial<ReminderInput>) => {
    setForm({ mode: 'create', defaults });
    setFormKey((k) => k + 1);
    setDirty(false);
  }, []);

  const openEdit = useCallback(
    async (r: Reminder) => {
      // Se lee de la base de datos: una vista de una serie lleva la fecha de la ocurrencia,
      // pero el formulario edita la serie (fecha de inicio).
      const fresh = await getReminder(r.id);
      if (!fresh) {
        toast({ message: 'El recordatorio ya no existe.', tone: 'error' });
        return;
      }
      setDetailTarget(null);
      setForm({ mode: 'edit', reminder: fresh });
      setFormKey((k) => k + 1);
      setDirty(false);
    },
    [toast],
  );

  const openDetail = useCallback(
    (v: ReminderView) => setDetailTarget({ id: v.id, occurrence: v.occurrence }),
    [],
  );

  const openDetailFor = useCallback(
    (reminderId: string, date: string | null) => setDetailTarget({ id: reminderId, occurrence: date }),
    [],
  );

  const toggleComplete = useCallback(
    async (v: ReminderView) => {
      const completing = v.status !== 'completed';
      try {
        if (v.occurrence) {
          // Serie: solo esta ocurrencia. Deshacer restaura también la hora exacta de completado.
          const occ = v.occurrence;
          const previousCompletedAt = v.completedAt ?? undefined;
          if (completing) await completeOccurrence(v.id, occ);
          else await uncompleteOccurrence(v.id, occ);
          const day = formatRelativeDate(occ, new Date(), settings.dateFormat).toLowerCase();
          toast({
            message: completing ? `"${v.title}" completado (${day})` : `"${v.title}" (${day}) vuelve a estar pendiente`,
            action: {
              label: 'Deshacer',
              onClick: () =>
                void (completing ? uncompleteOccurrence(v.id, occ) : completeOccurrence(v.id, occ, previousCompletedAt)).catch(
                  (err) => toast({ message: errorMessage(err), tone: 'error' }),
                ),
            },
          });
          return;
        }
        const previous = { date: v.date, time: v.time, status: v.status, completedAt: v.completedAt };
        await setReminderCompleted(v.id, completing);
        toast({
          message: completing ? `"${v.title}" completado` : `"${v.title}" vuelve a estar pendiente`,
          action: { label: 'Deshacer', onClick: () => void restoreReminderState(v.id, previous) },
        });
      } catch (err) {
        toast({ message: errorMessage(err), tone: 'error' });
      }
    },
    [toast, settings.dateFormat],
  );

  const postpone = useCallback(
    async (r: ReminderView, option: PostponeOption) => {
      const { date, time } = computePostpone(r, option, new Date());
      const previous = { date: r.date, time: r.time, status: r.status, completedAt: r.completedAt };
      try {
        await postponeReminder(r.id, date, time);
        const when = `${formatRelativeDate(date, new Date(), settings.dateFormat)}${time ? ` a las ${formatTime(time, settings.timeFormat)}` : ''}`;
        toast({
          message: `Pospuesto para ${when.charAt(0).toLowerCase()}${when.slice(1)}`,
          action: {
            label: 'Deshacer',
            onClick: () => void restoreReminderState(r.id, previous),
          },
        });
      } catch (err) {
        toast({ message: errorMessage(err), tone: 'error' });
      }
    },
    [toast, settings.dateFormat, settings.timeFormat],
  );

  const requestDelete = useCallback((r: Reminder) => setDeleteTarget(r), []);

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    try {
      const snapshot = await deleteReminder(target.id);
      setDeleteTarget(null);
      if (detailTarget?.id === target.id) setDetailTarget(null);
      toast({
        message: `"${target.title}" eliminado`,
        action: {
          label: 'Deshacer',
          onClick: () =>
            void restoreReminder(snapshot).catch((err) => toast({ message: errorMessage(err), tone: 'error' })),
        },
      });
    } catch (err) {
      setDeleteTarget(null);
      toast({ message: errorMessage(err), tone: 'error' });
    }
  };

  // ── Formulario ──

  const closeForm = () => {
    setForm(null);
    setDirty(false);
    setConfirmDiscard(false);
  };

  const requestCloseForm = () => {
    if (busy) return;
    if (dirty) setConfirmDiscard(true);
    else closeForm();
  };

  const submitForm = async (input: ReminderInput) => {
    if (!form) return;
    try {
      if (form.mode === 'create') {
        await createReminder(input);
        toast({ message: 'Recordatorio creado' });
      } else {
        await updateReminder(form.reminder.id, input);
        toast({ message: 'Cambios guardados' });
      }
      closeForm();
    } catch (err) {
      if ((err as { fieldErrors?: unknown }).fieldErrors) throw err;
      toast({ message: errorMessage(err), tone: 'error' });
    }
  };

  const api = useMemo<ReminderEditorApi>(
    () => ({ openCreate, openEdit, openDetail, openDetailFor, toggleComplete, postpone, requestDelete }),
    [openCreate, openEdit, openDetail, openDetailFor, toggleComplete, postpone, requestDelete],
  );

  return (
    <ReminderEditorContext.Provider value={api}>
      {children}

      {/* Formulario de creación / edición */}
      <Dialog
        open={form !== null}
        onClose={requestCloseForm}
        title={form?.mode === 'edit' ? 'Editar recordatorio' : 'Nuevo recordatorio'}
        footer={
          <>
            <Button variant="secondary" onClick={requestCloseForm} disabled={busy}>
              Cancelar
            </Button>
            <Button type="submit" form={REMINDER_FORM_ID} disabled={busy}>
              {busy ? 'Guardando…' : 'Guardar'}
            </Button>
          </>
        }
      >
        {form && (
          <ReminderForm
            key={formKey}
            reminder={form.mode === 'edit' ? form.reminder : undefined}
            defaults={form.mode === 'create' ? form.defaults : undefined}
            categories={categories}
            onSubmit={submitForm}
            onDirtyChange={setDirty}
            onBusyChange={setBusy}
          />
        )}
      </Dialog>

      <ConfirmDialog
        open={confirmDiscard}
        title="¿Descartar cambios?"
        message="Los cambios que hiciste en este recordatorio no se guardarán."
        confirmLabel="Descartar"
        cancelLabel="Seguir editando"
        destructive
        onConfirm={closeForm}
        onCancel={() => setConfirmDiscard(false)}
      />

      {/* Consulta */}
      <Dialog
        open={detailTarget !== null && !!detail}
        onClose={() => setDetailTarget(null)}
        title={detail?.title ?? ''}
        footer={
          detail && (
            <ReminderDetailActions
              reminder={detail}
              onDelete={() => requestDelete(detail)}
              onEdit={() => void openEdit(detail)}
              onToggle={() => void toggleComplete(detail)}
            />
          )
        }
      >
        {detail && (
          <ReminderDetail
            reminder={detail}
            history={history ?? []}
            category={detail.categoryId ? categoryMap.get(detail.categoryId) : undefined}
            settings={settings}
            now={now}
            onPostpone={(opt) => void postpone(detail, opt)}
            onSelectOccurrence={(occurrence) => setDetailTarget({ id: detail.id, occurrence })}
          />
        )}
      </Dialog>

      <ConfirmDialog
        open={deleteTarget !== null}
        title="¿Eliminar recordatorio?"
        message={
          <>
            Se eliminará <strong className="break-words">"{deleteTarget?.title}"</strong>
            {deleteTarget?.repeat.frequency !== 'none' && ' junto con su historial de ocurrencias completadas'}.
            Podrás deshacerlo durante unos segundos.
          </>
        }
        confirmLabel="Eliminar"
        destructive
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </ReminderEditorContext.Provider>
  );
}
