import { useState } from 'react';
import { Download, HardDriveDownload, Info, X } from 'lucide-react';
import { useNavigate } from 'react-router';
import { isTemporaryDatabase } from '@/database/db';
import { promptInstall, useInstallState, type InstallState } from '@/hooks/useInstall';
import { Button } from './Button';

/*
 * Aviso del "modo navegador": la app se usa como sitio web, sin instalar.
 *
 * Funciona igual que instalada, pero los datos dependen del navegador: se borran si
 * se borran los datos de navegación, no se guardan en ventanas privadas y el
 * navegador puede eliminarlos si falta espacio. Safari (iPhone, iPad y Mac) además
 * puede borrarlos si pasan 7 días sin abrir la web; con la app instalada no pasa.
 *
 * Se muestra en cualquier navegador mientras la app no esté instalada. Se puede
 * ocultar; vuelve a aparecer pasados 30 días para recordar las copias.
 */

const DISMISS_KEY = 'browser-notice-dismissed-at';
const REMIND_AFTER_MS = 30 * 24 * 60 * 60 * 1000;

function dismissedRecently(now = Date.now()): boolean {
  try {
    const at = Date.parse(localStorage.getItem(DISMISS_KEY) ?? '');
    return Number.isFinite(at) && now - at < REMIND_AFTER_MS && at <= now;
  } catch {
    return false;
  }
}

function rememberDismiss(): void {
  try {
    localStorage.setItem(DISMISS_KEY, new Date().toISOString());
  } catch {
    /* sin localStorage: el aviso volverá a mostrarse en la próxima visita */
  }
}

/** Para "Borrar todos los datos": el aviso vuelve a mostrarse. */
export function resetBrowserModeNotice(): void {
  try {
    localStorage.removeItem(DISMISS_KEY);
  } catch {
    /* nada que hacer */
  }
}

/** Firefox de escritorio no instala aplicaciones web. */
function canBeInstalled({ os, browser }: InstallState): boolean {
  const desktop = os === 'windows' || os === 'macos' || os === 'linux' || os === 'chromeos';
  return !(desktop && browser === 'firefox');
}

export function browserRiskText(state: InstallState): string {
  if (state.browser === 'safari') {
    return 'Safari puede borrarlos si pasan 7 días sin abrir esta web, y también se pierden si borras los datos de navegación.';
  }
  return 'Se pierden si borras los datos de navegación o usas una ventana privada, y el navegador podría borrarlos si falta espacio.';
}

export function BrowserModeNotice() {
  const install = useInstallState();
  const navigate = useNavigate();
  const [hidden, setHidden] = useState(dismissedRecently);

  if (hidden || install.standalone || install.installedNow || isTemporaryDatabase()) return null;

  const installable = canBeInstalled(install);
  const hide = () => {
    rememberDismiss();
    setHidden(true);
  };

  return (
    <aside
      aria-label="Aviso: uso en el navegador"
      className="mb-5 flex flex-col gap-3 rounded-2xl bg-sky-50 px-4 py-3 text-sm text-sky-950 ring-1 ring-sky-200 dark:bg-sky-500/10 dark:text-sky-100 dark:ring-sky-500/30"
    >
      <div className="flex gap-3">
        <Info aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" />
        <p className="min-w-0 flex-1">
          <strong>Estás usando la app en el navegador.</strong> Tus recordatorios se guardan solo en este navegador.{' '}
          {browserRiskText(install)}{' '}
          {installable
            ? 'Para protegerlos, instala la app o haz copias de seguridad.'
            : 'Este navegador no permite instalar la app: haz copias de seguridad periódicas.'}
        </p>
        <button
          type="button"
          onClick={hide}
          aria-label="Ocultar aviso"
          className="-m-1 h-8 w-8 shrink-0 rounded-lg p-1.5 hover:bg-sky-100 focus-visible:outline-2 focus-visible:outline-sky-500 dark:hover:bg-sky-500/20"
        >
          <X aria-hidden="true" className="h-5 w-5" />
        </button>
      </div>
      <div className="flex flex-wrap gap-2 pl-8">
        {installable &&
          (install.canPrompt ? (
            <Button
              size="sm"
              leftIcon={<Download aria-hidden="true" className="h-4 w-4" />}
              onClick={() => void promptInstall()}
            >
              Instalar la app
            </Button>
          ) : (
            <Button
              size="sm"
              variant="secondary"
              leftIcon={<Download aria-hidden="true" className="h-4 w-4" />}
              onClick={() => navigate('/configuracion#instalacion')}
            >
              Cómo instalarla
            </Button>
          ))}
        <Button
          size="sm"
          variant="secondary"
          leftIcon={<HardDriveDownload aria-hidden="true" className="h-4 w-4" />}
          onClick={() => navigate('/configuracion#copias')}
        >
          Hacer una copia
        </Button>
      </div>
    </aside>
  );
}
