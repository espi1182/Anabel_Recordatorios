import { browserRiskText } from '@/components/common/BrowserModeNotice';
import { useEffect, useState, type ReactNode } from 'react';
import { CheckCircle2, CloudOff, Download, Share, SquarePlus } from 'lucide-react';
import { Button } from '@/components/common/Button';
import { useToast } from '@/components/common/Toast';
import { promptInstall, useInstallState } from '@/hooks/useInstall';
import type { Browser, OS } from '@/utils/platform';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { requestPersistentStorage } from '@/services/storageService';

type OfflineState = 'checking' | 'ready' | 'unavailable' | 'unsupported';

/** ¿Hay un service worker activo con la app en caché? */
function useOfflineState(): OfflineState {
  const [state, setState] = useState<OfflineState>(() => ('serviceWorker' in navigator ? 'checking' : 'unsupported'));
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    let alive = true;
    const timer = window.setTimeout(() => alive && setState((s) => (s === 'checking' ? 'unavailable' : s)), 4000);
    void navigator.serviceWorker.ready.then(() => alive && setState('ready'));
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, []);
  return state;
}

const OFFLINE_TEXT: Record<OfflineState, { title: string; description: string }> = {
  checking: { title: 'Comprobando…', description: '' },
  ready: {
    title: 'Disponible sin conexión',
    description: 'La aplicación está guardada en este dispositivo y abre aunque no tengas internet.',
  },
  unavailable: {
    title: 'Aún no disponible sin conexión',
    description: 'Se prepara automáticamente en la primera visita con conexión (y no en el modo de desarrollo).',
  },
  unsupported: {
    title: 'Sin modo sin conexión',
    description: 'Este navegador no admite service workers (por ejemplo, en navegación privada).',
  },
};

const Steps = ({ children }: { children: ReactNode }) => (
  <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-600 dark:text-slate-300">{children}</ol>
);
const Note = ({ children }: { children: ReactNode }) => (
  <p className="text-sm text-slate-500 dark:text-slate-400">{children}</p>
);
const ShareIcon = () => <Share aria-label="Compartir" className="inline h-4 w-4 align-text-bottom" />;

/**
 * Instrucciones cuando el navegador no ofrece su diálogo de instalación
 * (Safari, Firefox, o Chrome/Edge antes de cumplir sus criterios).
 */
function ManualInstall({ os, browser }: { os: OS; browser: Browser }) {
  if (os === 'ios') {
    return (
      <>
        <p className="font-medium">Instalar en iPhone o iPad</p>
        {browser === 'safari' ? (
          <Steps>
            <li>
              Pulsa <ShareIcon /> <strong>Compartir</strong> en la barra de Safari.
            </li>
            <li>
              Elige <SquarePlus aria-hidden="true" className="inline h-4 w-4 align-text-bottom" />{' '}
              <strong>Añadir a pantalla de inicio</strong> y luego <strong>Añadir</strong>.
            </li>
          </Steps>
        ) : (
          <Note>
            Con iOS 16.4 o posterior puedes hacerlo desde este navegador: <ShareIcon /> <strong>Compartir</strong> →{' '}
            <strong>Añadir a pantalla de inicio</strong>. Si no aparece la opción, abre esta página en <strong>Safari</strong>.
          </Note>
        )}
      </>
    );
  }

  const text: string = (() => {
    if (os === 'android') {
      if (browser === 'firefox') return 'Abre el menú de Firefox (⋮) y elige "Instalar" o "Añadir a pantalla de inicio".';
      if (browser === 'samsung') return 'Abre el menú (≡) → "Añadir página a" → "Pantalla de inicio".';
      return 'Abre el menú del navegador (⋮) y elige "Instalar aplicación" o "Añadir a pantalla de inicio".';
    }
    if (browser === 'firefox')
      return 'Firefox no permite instalar aplicaciones web en el escritorio. Puedes usarla aquí como sitio web o abrirla en Chrome, Edge o Safari para instalarla.';
    if (browser === 'safari') return 'En la barra de menús de Safari: Archivo → "Añadir al Dock" (macOS 14 Sonoma o posterior).';
    if (browser === 'edge') return 'Usa el icono de instalar de la barra de direcciones, o el menú (…) → Aplicaciones → "Instalar este sitio como aplicación".';
    if (browser === 'chrome' || browser === 'opera')
      return 'Usa el icono de instalar de la barra de direcciones, o el menú del navegador → "Instalar Recordatorios".';
    return 'Si tu navegador permite instalar aplicaciones web, búscalo en su menú. Chrome, Edge y Safari lo permiten.';
  })();

  return (
    <>
      <p className="font-medium">Instalar en este dispositivo</p>
      <Note>{text}</Note>
    </>
  );
}

export function InstallInfo() {
  const toast = useToast();
  const install = useInstallState();
  const offline = useOfflineState();
  const online = useOnlineStatus();

  const handleInstall = async () => {
    const accepted = await promptInstall();
    if (!accepted) return;
    toast({ message: 'Aplicación instalada' });
    // Los navegadores suelen conceder el almacenamiento persistente a las apps instaladas.
    void requestPersistentStorage();
  };

  return (
    <>
      <div className="flex items-start gap-3 p-4">
        {install.standalone || install.installedNow ? (
          <CheckCircle2 aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
        ) : (
          <Download aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-indigo-500" />
        )}
        <div className="min-w-0 flex-1 space-y-2">
          {install.standalone ? (
            <>
              <p className="font-medium">Aplicación instalada</p>
              <p className="text-sm text-slate-500 dark:text-slate-400">Estás usando la versión instalada.</p>
            </>
          ) : install.installedNow ? (
            <>
              <p className="font-medium">Aplicación instalada</p>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Ábrela desde la pantalla de inicio o el menú de aplicaciones.
              </p>
            </>
          ) : install.canPrompt ? (
            <>
              <p className="font-medium">Instalar en este dispositivo</p>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Tendrás un icono propio, se abre en su ventana y funciona sin conexión.
              </p>
              <Button size="sm" onClick={() => void handleInstall()} leftIcon={<Download aria-hidden="true" className="h-4 w-4" />}>
                Instalar aplicación
              </Button>
            </>
          ) : (
            <ManualInstall os={install.os} browser={install.browser} />
          )}
          {!install.standalone && !install.installedNow && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Instalarla es opcional: como sitio web funciona igual, pero los datos dependen del navegador.{' '}
              {browserRiskText(install)} Instalada, el sistema la trata como una app y los conserva mejor.
            </p>
          )}
        </div>
      </div>

      <div className="flex items-start gap-3 p-4">
        {offline === 'ready' ? (
          <CheckCircle2 aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
        ) : (
          <CloudOff aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" />
        )}
        <div className="min-w-0 flex-1">
          <p className="font-medium">{OFFLINE_TEXT[offline].title}</p>
          <p className="text-sm text-slate-500 dark:text-slate-400">{OFFLINE_TEXT[offline].description}</p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Conexión ahora: {online ? 'en línea' : 'sin conexión'}
          </p>
        </div>
      </div>
    </>
  );
}
