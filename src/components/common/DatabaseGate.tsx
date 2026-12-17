import { useEffect, useState, type ReactNode } from 'react';
import { DatabaseZap } from 'lucide-react';
import { db, switchToMemoryDatabase } from '@/database/db';
import { requestPersistentStorage } from '@/services/storageService';
import { Button } from './Button';

type State =
  | { status: 'opening' }
  | { status: 'ready' }
  | { status: 'error'; message: string; canUseTemporary: boolean };

function errorName(err: unknown): string | undefined {
  const e = err as { name?: string; inner?: { name?: string } } | null;
  // Dexie envuelve el error original del navegador en OpenFailedError.
  return e?.name === 'OpenFailedError' && e.inner?.name ? e.inner.name : e?.name;
}

function describe(err: unknown): string {
  const name = errorName(err);
  if (name === 'MissingAPIError' || name === 'InvalidStateError' || name === 'SecurityError' || name === 'UnknownError')
    return 'Este navegador no permite guardar datos en el dispositivo. Suele deberse a que el almacenamiento o las cookies están bloqueados para este sitio, o a algunos modos de navegación privada.';
  if (name === 'VersionError')
    return 'Los datos guardados pertenecen a una versión más nueva de la app. Recarga para obtener la última versión.';
  if (name === 'QuotaExceededError') return 'El dispositivo no tiene espacio suficiente para guardar datos.';
  return err instanceof Error ? err.message : 'Error desconocido al abrir la base de datos.';
}

/** Abre IndexedDB antes de mostrar la app y explica el problema si no es posible. */
export function DatabaseGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ status: 'opening' });

  useEffect(() => {
    let cancelled = false;
    db.open()
      .then(() => {
        if (cancelled) return;
        setState({ status: 'ready' });
        // Petición discreta: si el navegador decide sin preguntar, queda resuelta.
        void requestPersistentStorage();
      })
      .catch(
        (err: unknown) =>
          !cancelled &&
          // Con datos de una versión más nueva no se ofrece el modo temporal: ocultaría esos datos.
          setState({ status: 'error', message: describe(err), canUseTemporary: errorName(err) !== 'VersionError' }),
      );
    return () => {
      cancelled = true;
    };
  }, []);

  const startTemporaryMode = async () => {
    setState({ status: 'opening' });
    try {
      await switchToMemoryDatabase();
      setState({ status: 'ready' });
    } catch (err) {
      setState({ status: 'error', message: describe(err), canUseTemporary: false });
    }
  };

  if (state.status === 'ready') return <>{children}</>;
  if (state.status === 'opening') return <div className="min-h-screen" aria-busy="true" />;

  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="max-w-sm text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-red-100 text-red-600 dark:bg-red-500/15 dark:text-red-300">
          <DatabaseZap aria-hidden="true" className="h-7 w-7" />
        </div>
        <h1 className="text-lg font-semibold">No se pudo abrir el almacenamiento local</h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{state.message}</p>
        <div className="mt-6 flex flex-col gap-2">
          <Button onClick={() => window.location.reload()}>Reintentar</Button>
          {state.canUseTemporary && (
            <>
              <Button variant="secondary" onClick={() => void startTemporaryMode()}>
                Usar sin guardar (modo temporal)
              </Button>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                En modo temporal la app funciona con normalidad, pero lo que hagas se pierde al cerrar la página, salvo que
                exportes una copia de seguridad.
              </p>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
