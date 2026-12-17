import { useEffect, useRef } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router';
import { Plus } from 'lucide-react';
import { useReminderEditor } from '@/components/reminders/ReminderEditorContext';
import { Sidebar } from './Sidebar';
import { BottomNav } from './BottomNav';
import { PwaStatus } from '@/components/common/PwaStatus';
import { TemporaryStorageBanner } from '@/components/common/TemporaryStorageBanner';
import { BrowserModeNotice } from '@/components/common/BrowserModeNotice';
import { ReminderAlerts } from '@/components/reminders/ReminderAlerts';
import { isValidDateKey, toDateKey } from '@/utils/dates';

/**
 * Estructura general: barra lateral en escritorio, navegación inferior en móvil.
 * Respeta las zonas seguras del iPhone (notch y barra de inicio).
 */
/** En el calendario, el botón crea en el día seleccionado. */
function fabDefaults(pathname: string, search: string): { date: string } | undefined {
  if (pathname !== '/calendario') return undefined;
  const date = new URLSearchParams(search).get('fecha');
  return { date: date && isValidDateKey(date) ? date : toDateKey(new Date()) };
}

export function AppLayout() {
  const { pathname, search, hash } = useLocation();
  const { openCreate } = useReminderEditor();
  const showFab = pathname !== '/configuracion';
  const navigate = useNavigate();
  const mainRef = useRef<HTMLElement>(null);

  // Atajo "Nuevo recordatorio" del icono instalado (manifest → shortcuts): /?nuevo=1
  useEffect(() => {
    if (!new URLSearchParams(search).has('nuevo')) return;
    navigate(pathname, { replace: true });
    openCreate();
  }, [search, pathname, navigate, openCreate]);
  const firstRender = useRef(true);

  // Al cambiar de sección: volver arriba y mover el foco al contenido (lectores de pantalla).
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    // Con #ancla (p. ej. /configuracion#copias) la página ya se desplazó a esa sección.
    if (!hash) window.scrollTo({ top: 0 });
    mainRef.current?.focus({ preventScroll: true });
  }, [pathname]);

  return (
    <div className="min-h-screen">
      <a
        href="#contenido"
        className="sr-only z-50 rounded-lg bg-indigo-600 px-4 py-2 text-white focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Saltar al contenido
      </a>

      <ReminderAlerts />
      <Sidebar />

      <main
        id="contenido"
        ref={mainRef}
        tabIndex={-1}
        className="outline-none lg:pl-64"
      >
        <div className="mx-auto w-full max-w-5xl px-4 pb-[calc(6rem+env(safe-area-inset-bottom))] pt-[calc(1.5rem+env(safe-area-inset-top))] sm:px-6 lg:px-10 lg:pb-12 lg:pt-10">
          {/* Fuera del bloque animado: no se vuelve a montar al cambiar de sección. */}
          <TemporaryStorageBanner />
          <BrowserModeNotice />
          <PwaStatus />
          <div key={pathname} className="animate-page-in">
            <Outlet />
          </div>
        </div>
      </main>

      {/* Acceso rápido para crear en móvil (en escritorio hay botón en cada página). */}
      {showFab && (
        <button
          type="button"
          onClick={() => openCreate(fabDefaults(pathname, search))}
          aria-label="Nuevo recordatorio"
          className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-4 z-30 flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-lg shadow-indigo-600/30 transition-transform hover:bg-indigo-500 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 lg:hidden"
        >
          <Plus aria-hidden="true" className="h-6 w-6" />
        </button>
      )}

      <BottomNav />
    </div>
  );
}
