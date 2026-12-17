import { useRef, useState } from 'react';
import { Download, Info, Share, Upload } from 'lucide-react';
import { Button } from '@/components/common/Button';
import { Dialog } from '@/components/common/Dialog';
import { useToast } from '@/components/common/Toast';
import { useSettings } from '@/hooks/useData';
import { useInstallState } from '@/hooks/useInstall';
import {
  BackupError,
  backupFileName,
  createBackup,
  getLastBackupAt,
  importBackup,
  parseBackup,
  readBackupFile,
  serializeBackup,
  setLastBackupAt,
} from '@/services/backupService';
import type { ImportMode, ParsedBackup } from '@/types/backup';
import { formatTimestamp } from '@/utils/dates';
import { canShareFiles, downloadFile, shareFile } from '@/utils/download';
import { ImportBackupDialog, summarizeImport } from './ImportBackupDialog';

interface ImportError {
  message: string;
  problems: string[];
}

export function BackupSettings() {
  const toast = useToast();
  const settings = useSettings();
  const { platform } = useInstallState();
  const fileInput = useRef<HTMLInputElement>(null);
  const [lastBackup, setLastBackup] = useState(getLastBackupAt);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<{ backup: ParsedBackup; fileName: string } | null>(null);
  const [error, setError] = useState<ImportError | null>(null);
  // En móvil, "Compartir" permite guardar la copia en Archivos, Drive, etc.
  const [shareable] = useState(() => (platform === 'ios' || platform === 'android') && canShareFiles());

  const buildExport = async () => {
    const file = await createBackup();
    return { text: serializeBackup(file), name: backupFileName(new Date(file.exportedAt)), at: file.exportedAt };
  };

  const remember = (at: string) => {
    setLastBackupAt(at);
    setLastBackup(at);
  };

  const exportBackup = async (via: 'download' | 'share') => {
    setBusy(true);
    try {
      const { text, name, at } = await buildExport();
      if (via === 'share') {
        if (!(await shareFile(text, name))) return;
        toast({ message: 'Copia de seguridad compartida' });
      } else {
        downloadFile(text, name);
        toast({ message: `Copia descargada: ${name}` });
      }
      remember(at);
    } catch {
      toast({ message: 'No se pudo crear la copia de seguridad.', tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const pickFile = async (file: File | undefined) => {
    if (fileInput.current) fileInput.current.value = ''; // permite volver a elegir el mismo archivo
    if (!file) return;
    try {
      setPending({ backup: await readBackupFile(file), fileName: file.name });
    } catch (err) {
      setError(
        err instanceof BackupError
          ? { message: err.message, problems: err.problems }
          : { message: 'No se pudo leer el archivo.', problems: [] },
      );
    }
  };

  const runImport = async (mode: ImportMode, safetyCopy: boolean) => {
    if (!pending) return;
    try {
      // Instantánea previa en memoria para poder deshacer la importación.
      const before = await createBackup();
      if (safetyCopy) {
        downloadFile(serializeBackup(before), backupFileName(new Date()).replace('-copia-', '-antes-de-importar-'));
      }
      const plan = await importBackup(pending.backup, mode);
      setPending(null);
      toast({
        message: summarizeImport(plan),
        durationMs: 12_000,
        action: {
          label: 'Deshacer',
          onClick: () =>
            void importBackup(parseBackup(serializeBackup(before)), 'replace')
              .then(() => toast({ message: 'Importación deshecha' }))
              .catch(() => toast({ message: 'No se pudo deshacer la importación.', tone: 'error' })),
        },
      });
    } catch (err) {
      setPending(null);
      setError({
        message: 'La importación falló.',
        problems: err instanceof Error && err.message ? [err.message] : [],
      });
    }
  };

  return (
    <>
      <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="font-medium">Exportar copia de seguridad</p>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Un archivo JSON con tus recordatorios, categorías, historial y ajustes.
          </p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400" data-testid="last-backup">
            {lastBackup
              ? `Última copia: ${formatTimestamp(lastBackup, settings.dateFormat, settings.timeFormat)}`
              : 'Aún no has hecho ninguna copia en este dispositivo.'}
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button variant="secondary" leftIcon={<Download aria-hidden="true" className="h-4 w-4" />} onClick={() => void exportBackup('download')} disabled={busy}>
            Exportar
          </Button>
          {shareable && (
            <Button variant="secondary" leftIcon={<Share aria-hidden="true" className="h-4 w-4" />} onClick={() => void exportBackup('share')} disabled={busy}>
              Compartir
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="font-medium">Importar copia de seguridad</p>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Combina o restaura datos desde un archivo exportado con esta aplicación. Antes de cambiar nada verás qué contiene.
          </p>
        </div>
        <div className="shrink-0">
          <Button variant="secondary" leftIcon={<Upload aria-hidden="true" className="h-4 w-4" />} onClick={() => fileInput.current?.click()}>
            Importar
          </Button>
        </div>
        <input
          ref={fileInput}
          type="file"
          // En iOS, filtrar por tipo puede dejar en gris los .json de Archivos; el contenido se valida igualmente.
          accept={platform === 'ios' ? undefined : '.json,application/json'}
          aria-label="Archivo de copia de seguridad"
          className="hidden"
          onChange={(e) => void pickFile(e.target.files?.[0])}
        />
      </div>

      <div className="flex gap-3 bg-slate-50 p-4 text-sm text-slate-600 dark:bg-slate-800/40 dark:text-slate-300">
        <Info aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-slate-400" />
        <p>
          La copia se guarda en tu dispositivo y nunca se envía a ningún servidor. Guárdala en un lugar seguro: contiene tus
          datos sin cifrar. Para pasar tus recordatorios a otro dispositivo, exporta aquí e importa allí.
        </p>
      </div>

      <ImportBackupDialog
        backup={pending?.backup ?? null}
        fileName={pending?.fileName ?? ''}
        onCancel={() => setPending(null)}
        onConfirm={runImport}
      />

      <Dialog
        open={error !== null}
        onClose={() => setError(null)}
        title="No se pudo importar la copia"
        size="sm"
        alert
        footer={
          <Button onClick={() => setError(null)} autoFocus>
            Entendido
          </Button>
        }
      >
        {error && (
          <div className="space-y-3 text-sm text-slate-600 dark:text-slate-300">
            <p>{error.message}</p>
            {error.problems.length > 0 && (
              <ul className="list-disc space-y-1 pl-5" aria-label="Problemas encontrados">
                {error.problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            )}
            <p className="text-slate-500 dark:text-slate-400">Tus datos actuales no se han modificado.</p>
          </div>
        )}
      </Dialog>
    </>
  );
}
