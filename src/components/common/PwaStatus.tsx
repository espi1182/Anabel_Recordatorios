import { useEffect, useRef } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { RefreshCw, WifiOff } from 'lucide-react';
import { Button } from '@/components/common/Button';
import { useToast } from '@/components/common/Toast';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';

/** Cada cuánto se comprueba si hay una versión nueva publicada (además de al volver a la app). */
const UPDATE_CHECK_MS = 60 * 60 * 1000;

/**
 * Registra el service worker y muestra, dentro del contenido:
 *  - un aviso cuando hay una versión nueva (no recarga sola: el usuario decide cuándo);
 *  - un aviso discreto cuando no hay conexión;
 *  - un mensaje la primera vez que la app queda lista para funcionar sin conexión.
 */
export function PwaStatus() {
  const toast = useToast();
  const online = useOnlineStatus();
  const registration = useRef<ServiceWorkerRegistration | null>(null);

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      registration.current = reg ?? null;
    },
    onRegisterError(error) {
      // Sin service worker la app funciona igual con conexión; solo se pierde el modo sin conexión.
      console.warn('No se pudo registrar el service worker:', error);
    },
  });

  // Busca actualizaciones periódicamente y al volver a la app (útil en móviles, que no recargan).
  useEffect(() => {
    const check = () => {
      if (navigator.onLine && document.visibilityState === 'visible') void registration.current?.update().catch(() => {});
    };
    const id = window.setInterval(check, UPDATE_CHECK_MS);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);

  useEffect(() => {
    if (!offlineReady) return;
    toast({ message: 'Lista para usarse sin conexión' });
    setOfflineReady(false);
  }, [offlineReady, setOfflineReady, toast]);

  return (
    <>
      {needRefresh && (
        <div
          role="status"
          className="mb-5 flex flex-wrap items-center gap-3 rounded-2xl bg-indigo-50 px-4 py-3 text-sm text-indigo-900 ring-1 ring-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-100 dark:ring-indigo-500/30"
        >
          <div className="flex w-full min-w-0 items-center gap-3 sm:w-auto sm:flex-1">
            <RefreshCw aria-hidden="true" className="h-5 w-5 shrink-0" />
            <span className="min-w-0">Hay una versión nueva de la aplicación. Tus datos no se ven afectados.</span>
          </div>
          <div className="ml-auto flex gap-2">
            <Button size="sm" variant="ghost" onClick={() => setNeedRefresh(false)}>
              Más tarde
            </Button>
            <Button size="sm" onClick={() => void updateServiceWorker(true)}>
              Actualizar
            </Button>
          </div>
        </div>
      )}

      {!online && (
        <div
          role="status"
          className="mb-5 flex items-center gap-3 rounded-2xl bg-slate-100 px-4 py-2.5 text-sm text-slate-700 dark:bg-slate-800/70 dark:text-slate-200"
        >
          <WifiOff aria-hidden="true" className="h-4 w-4 shrink-0" />
          <span>Sin conexión. Todo sigue funcionando: tus datos están en este dispositivo.</span>
        </div>
      )}
    </>
  );
}
