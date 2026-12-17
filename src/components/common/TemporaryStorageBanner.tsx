import { HardDriveDownload, TriangleAlert } from 'lucide-react';
import { useNavigate } from 'react-router';
import { isTemporaryDatabase } from '@/database/db';
import { Button } from './Button';

/** Aviso permanente en modo temporal: los datos solo están en memoria. */
export function TemporaryStorageBanner() {
  const navigate = useNavigate();
  if (!isTemporaryDatabase()) return null;
  return (
    <div
      role="status"
      className="mb-5 flex flex-col gap-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900 sm:flex-row sm:items-center ring-1 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-100 dark:ring-amber-500/30"
    >
      <div className="flex min-w-0 flex-1 gap-3">
        <TriangleAlert aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" />
        <p>
          <strong>Modo temporal.</strong> Este navegador no permite guardar datos: lo que hagas se perderá al cerrar o
          recargar la página. Exporta una copia de seguridad para conservarlo.
        </p>
      </div>
      <Button
        className="self-start sm:self-auto"
        size="sm"
        variant="secondary"
        leftIcon={<HardDriveDownload aria-hidden="true" className="h-4 w-4" />}
        onClick={() => navigate('/configuracion#copias')}
      >
        Copias de seguridad
      </Button>
    </div>
  );
}
