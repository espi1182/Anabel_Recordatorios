import { useMemo } from 'react';
import { CheckCircle2, CircleAlert } from 'lucide-react';
import { useInstallState } from '@/hooks/useInstall';
import { detectCapabilities } from '@/utils/capabilities';
import { detectPlatform } from '@/utils/platform';

interface Item {
  label: string;
  ok: boolean;
  /** Qué hay disponible, o la alternativa que usa la app. */
  detail: string;
}

/** Qué funciones ofrece este navegador y, si falta alguna, qué hace la app en su lugar. */
export function CompatibilityInfo() {
  const install = useInstallState();
  const caps = useMemo(detectCapabilities, []);
  const platform = useMemo(() => detectPlatform(), []);
  const desktop = install.platform === 'desktop';

  const items: Item[] = [
    {
      label: 'Guardar datos en el dispositivo',
      ok: caps.persistentDatabase,
      detail: caps.persistentDatabase
        ? 'Base de datos local (IndexedDB).'
        : 'No disponible: modo temporal. Exporta una copia para no perder lo que hagas.',
    },
    {
      label: 'Uso sin conexión',
      ok: caps.serviceWorker,
      detail: caps.serviceWorker ? 'Disponible.' : 'No disponible: la app funciona como sitio web normal mientras haya conexión.',
    },
    {
      label: 'Notificaciones del sistema',
      ok: caps.notifications,
      detail: caps.notifications
        ? 'Disponibles con la app abierta o en segundo plano.'
        : install.platform === 'ios' && !install.standalone
          ? 'En iPhone/iPad requieren instalar la app (iOS 16.4 o posterior). Mientras, los avisos se muestran dentro de la app.'
          : 'No disponibles: los avisos se muestran dentro de la app mientras está abierta.',
    },
    {
      label: 'Instalar como aplicación',
      ok: install.standalone || install.canPrompt || !(desktop && install.browser === 'firefox'),
      detail: install.standalone
        ? 'Ya está instalada.'
        : install.canPrompt
          ? 'Disponible (ver "Instalación y uso sin conexión").'
          : desktop && install.browser === 'firefox'
            ? 'Firefox de escritorio no instala aplicaciones web: úsala como sitio web.'
            : 'Desde el menú del navegador (ver "Instalación y uso sin conexión").',
    },
    {
      label: 'Almacenamiento persistente',
      ok: caps.persistentStorage,
      detail: caps.persistentStorage ? 'Disponible (ver "Almacenamiento").' : 'No disponible: haz copias de seguridad periódicas.',
    },
    {
      label: 'Compartir archivos',
      ok: caps.shareFiles,
      detail: caps.shareFiles ? 'Las copias pueden enviarse con la hoja "Compartir".' : 'No disponible: las copias se descargan como archivo.',
    },
  ];

  return (
    <div className="space-y-3 p-4">
      <p className="text-sm text-slate-500 dark:text-slate-400">
        Navegador detectado: <span className="font-medium text-slate-700 dark:text-slate-200">{platform.label}</span>. Si
        alguna función no está disponible, la app usa una alternativa y sigue funcionando.
      </p>
      <ul aria-label="Funciones de este navegador" className="space-y-2.5">
        {items.map((it) => (
          <li key={it.label} className="flex items-start gap-3 text-sm">
            {it.ok ? (
              <CheckCircle2 aria-label="Disponible" className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            ) : (
              <CircleAlert aria-label="Con alternativa" className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
            )}
            <div className="min-w-0">
              <p className="font-medium">{it.label}</p>
              <p className="text-slate-500 dark:text-slate-400">{it.detail}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
