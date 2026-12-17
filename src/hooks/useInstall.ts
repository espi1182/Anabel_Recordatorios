import { useSyncExternalStore } from 'react';
import { detectPlatform as detectOsAndBrowser, type Browser, type OS } from '@/utils/platform';

/*
 * Instalación de la PWA.
 *
 * - Chrome / Edge / Android: el navegador emite `beforeinstallprompt`; se guarda
 *   y se muestra un botón "Instalar" propio. El evento puede llegar antes de que
 *   React arranque, por eso este módulo se importa al inicio (main.tsx).
 * - iPhone / iPad (Safari): no existe ese evento; solo se puede instalar desde
 *   Compartir → "Añadir a pantalla de inicio". Se muestran esas instrucciones.
 * - Firefox de escritorio: no instala PWAs. Firefox para Android sí, desde su menú.
 * - Safari en macOS 14+: Archivo → "Añadir al Dock".
 * Si no se puede instalar, la app funciona igual como sitio web.
 */

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export type InstallPlatform = 'ios' | 'android' | 'desktop' | 'other';

export interface InstallState {
  /** Ya se está ejecutando como aplicación instalada. */
  standalone: boolean;
  /** El navegador permite mostrar el diálogo de instalación ahora. */
  canPrompt: boolean;
  /** Se instaló durante esta sesión. */
  installedNow: boolean;
  platform: InstallPlatform;
  os: OS;
  browser: Browser;
}

let deferred: BeforeInstallPromptEvent | null = null;
let installedNow = false;
const listeners = new Set<() => void>();
const emit = () => {
  cached = compute();
  listeners.forEach((l) => l());
};

const detected = detectOsAndBrowser();

function detectPlatform(): InstallPlatform {
  if (detected.os === 'ios' || detected.os === 'android') return detected.os;
  if (detected.os === 'other') return 'other';
  return 'desktop';
}

function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.matchMedia?.('(display-mode: window-controls-overlay)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

function compute(): InstallState {
  return {
    standalone: isStandalone(),
    canPrompt: deferred !== null,
    installedNow,
    platform: detectPlatform(),
    os: detected.os,
    browser: detected.browser,
  };
}

let cached: InstallState = compute();

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    // Evita la mini barra automática; la app ofrece su propio botón.
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
    emit();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    installedNow = true;
    emit();
  });
  window.matchMedia?.('(display-mode: standalone)').addEventListener?.('change', emit);
}

/** Muestra el diálogo del navegador. Devuelve true si el usuario aceptó. */
export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false;
  const event = deferred;
  deferred = null; // el evento solo se puede usar una vez
  emit();
  await event.prompt();
  const { outcome } = await event.userChoice;
  return outcome === 'accepted';
}

export function useInstallState(): InstallState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => cached,
  );
}
