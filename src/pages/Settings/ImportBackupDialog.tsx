import { useEffect, useId, useState } from 'react';
import { GitMerge, Replace, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/common/Button';
import { Dialog } from '@/components/common/Dialog';
import { inputClass } from '@/components/common/FormField';
import { SegmentedControl, type SegmentOption } from '@/components/common/SegmentedControl';
import { useSettings } from '@/hooks/useData';
import { planHasChanges, planImport } from '@/services/backupService';
import type { ImportMode, ImportPlan, MergeStats, ParsedBackup } from '@/types/backup';
import { formatTimestamp } from '@/utils/dates';
import { cn } from '@/utils/cn';

const MODE_OPTIONS: ReadonlyArray<SegmentOption<ImportMode>> = [
  { value: 'merge', label: 'Combinar', icon: GitMerge },
  { value: 'replace', label: 'Reemplazar todo', icon: Replace },
];

const REPLACE_WORD = 'REEMPLAZAR';

export function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** "2 nuevos · 1 actualizado · 3 ya estaban" */
function describeStats(s: MergeStats, gender: 'm' | 'f'): string {
  const o = gender === 'm' ? 'o' : 'a';
  const parts: string[] = [];
  if (s.added) parts.push(`${s.added} ${s.added === 1 ? `nuev${o}` : `nuev${o}s`}`);
  if (s.updated) parts.push(`${s.updated} ${s.updated === 1 ? `actualizad${o}` : `actualizad${o}s`}`);
  if (s.duplicates) parts.push(`${s.duplicates} ya ${s.duplicates === 1 ? 'estaba' : 'estaban'}`);
  if (s.keptLocal)
    parts.push(`${s.keptLocal} ${s.keptLocal === 1 ? 'se conserva' : 'se conservan'} como en este dispositivo (más reciente)`);
  return parts.length ? parts.join(' · ') : 'Nada';
}

/** Resumen corto para el aviso al terminar. */
export function summarizeImport(plan: ImportPlan): string {
  if (plan.mode === 'replace')
    return `Datos reemplazados: ${plural(plan.reminders.added, 'recordatorio', 'recordatorios')}, ${plural(plan.categories.added, 'categoría', 'categorías')}`;
  const r = plan.reminders;
  const parts = [`${plural(r.added, 'recordatorio nuevo', 'recordatorios nuevos')}`];
  if (r.updated) parts.push(plural(r.updated, 'actualizado', 'actualizados'));
  if (plan.categories.added) parts.push(plural(plan.categories.added, 'categoría nueva', 'categorías nuevas'));
  if (plan.completedOccurrences.added) parts.push(plural(plan.completedOccurrences.added, 'registro de historial', 'registros de historial'));
  return `Copia combinada: ${parts.join(', ')}`;
}

interface ImportBackupDialogProps {
  backup: ParsedBackup | null;
  fileName: string;
  onCancel: () => void;
  onConfirm: (mode: ImportMode, safetyCopy: boolean) => Promise<void>;
}

export function ImportBackupDialog({ backup, fileName, onCancel, onConfirm }: ImportBackupDialogProps) {
  const settings = useSettings();
  const [mode, setMode] = useState<ImportMode>('merge');
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [typed, setTyped] = useState('');
  const [safetyCopy, setSafetyCopy] = useState(true);
  const [busy, setBusy] = useState(false);
  const confirmId = useId();

  // Cada archivo empieza en "Combinar", que nunca borra nada.
  useEffect(() => {
    setMode('merge');
    setTyped('');
    setSafetyCopy(true);
  }, [backup]);

  useEffect(() => {
    if (!backup) return;
    let alive = true;
    setPlan(null);
    void planImport(backup, mode).then((p) => alive && setPlan(p));
    return () => {
      alive = false;
    };
  }, [backup, mode]);

  if (!backup) return <Dialog open={false} onClose={onCancel} title="Importar copia de seguridad" />;

  const c = backup.counts;
  const replace = mode === 'replace';
  const ready = plan !== null && plan.mode === mode;
  const hasChanges = ready && planHasChanges(plan);
  const canConfirm = ready && !busy && hasChanges && (!replace || typed.trim().toUpperCase() === REPLACE_WORD);

  const confirm = async () => {
    setBusy(true);
    try {
      await onConfirm(mode, replace && safetyCopy);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      onClose={busy ? () => undefined : onCancel}
      title="Importar copia de seguridad"
      description={fileName}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel} disabled={busy}>
            Cancelar
          </Button>
          <Button variant={replace ? 'danger' : 'primary'} onClick={() => void confirm()} disabled={!canConfirm}>
            {replace ? 'Reemplazar datos' : 'Combinar datos'}
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-sm">
        <p className="text-slate-600 dark:text-slate-300">
          Copia creada el {formatTimestamp(backup.exportedAt, settings.dateFormat, settings.timeFormat)} con la versión{' '}
          {backup.appVersion} de la aplicación.
        </p>

        <dl aria-label="Contenido de la copia" className="grid grid-cols-2 gap-2">
          {(
            [
              ['Recordatorios', c.reminders],
              ['Categorías', c.categories],
              ['Historial', c.completedOccurrences],
              ['Ajustes', c.settings],
            ] as const
          ).map(([label, n]) => (
            <div key={label} className="rounded-xl bg-slate-50 px-3 py-2 dark:bg-slate-800/50">
              <dt className="text-xs text-slate-500 dark:text-slate-400">{label}</dt>
              <dd className="text-lg font-semibold tabular-nums">{n}</dd>
            </div>
          ))}
        </dl>

        {backup.warnings.length > 0 && (
          <div className="rounded-xl bg-amber-50 p-3 text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
            <p className="font-medium">Avisos</p>
            <ul className="mt-1 list-disc space-y-1 pl-5">
              {backup.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </div>
        )}

        <SegmentedControl label="Modo de importación" options={MODE_OPTIONS} value={mode} onChange={setMode} fullWidth />

        {!ready ? (
          <p className="text-slate-500 dark:text-slate-400">Comparando con tus datos…</p>
        ) : !replace ? (
          <div className="space-y-2" aria-live="polite">
            <p className="text-slate-600 dark:text-slate-300">
              Se añade lo que falta y se conserva todo lo que ya tienes. Lo repetido se detecta y se omite.
            </p>
            <ul className="space-y-1 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/50">
              <li>
                <span className="font-medium">Recordatorios:</span> {describeStats(plan.reminders, 'm')}
              </li>
              <li>
                <span className="font-medium">Categorías:</span> {describeStats(plan.categories, 'f')}
              </li>
              <li>
                <span className="font-medium">Historial:</span> {describeStats(plan.completedOccurrences, 'm')}
              </li>
            </ul>
            <p className="text-slate-500 dark:text-slate-400">Tus ajustes actuales se mantienen.</p>
            {!hasChanges && (
              <p role="status" className="font-medium text-emerald-700 dark:text-emerald-400">
                Todo lo que contiene la copia ya está en este dispositivo: no hay nada que importar.
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-3" aria-live="polite">
            <div className="flex gap-3 rounded-xl bg-red-50 p-3 text-red-900 dark:bg-red-500/10 dark:text-red-200">
              <TriangleAlert aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" />
              <p>
                Se borrarán {plural(plan.current.reminders, 'recordatorio', 'recordatorios')},{' '}
                {plural(plan.current.categories, 'categoría', 'categorías')} y{' '}
                {plural(plan.current.completedOccurrences, 'registro', 'registros')} del historial de este dispositivo, y se
                sustituirán por los de la copia. También se aplicarán sus ajustes.
              </p>
            </div>
            <label className="flex items-start gap-3">
              <input
                type="checkbox"
                checked={safetyCopy}
                onChange={(e) => setSafetyCopy(e.target.checked)}
                className="mt-0.5 h-5 w-5 shrink-0 accent-indigo-600"
              />
              <span>Descargar antes una copia de los datos actuales</span>
            </label>
            <div>
              <label htmlFor={confirmId} className="mb-1.5 block font-medium text-slate-700 dark:text-slate-200">
                Escribe <strong>{REPLACE_WORD}</strong> para confirmar
              </label>
              <input
                id={confirmId}
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                autoComplete="off"
                autoCapitalize="characters"
                className={cn(inputClass, 'h-11')}
              />
            </div>
          </div>
        )}
      </div>
    </Dialog>
  );
}
