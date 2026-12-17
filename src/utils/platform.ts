/**
 * Sistema operativo y navegador, para adaptar textos e instrucciones (instalación,
 * notificaciones). NUNCA se usa para activar o desactivar funciones: para eso se
 * comprueba la propia API (ver utils/capabilities.ts).
 */

export type OS = 'ios' | 'android' | 'windows' | 'macos' | 'linux' | 'chromeos' | 'other';
export type Browser = 'safari' | 'chrome' | 'edge' | 'firefox' | 'samsung' | 'opera' | 'other';

export interface PlatformInfo {
  os: OS;
  browser: Browser;
  /** Nombre legible, p. ej. "Safari en iPhone/iPad". */
  label: string;
}

const OS_LABEL: Record<OS, string> = {
  ios: 'iPhone/iPad',
  android: 'Android',
  windows: 'Windows',
  macos: 'macOS',
  linux: 'Linux',
  chromeos: 'ChromeOS',
  other: 'este sistema',
};

const BROWSER_LABEL: Record<Browser, string> = {
  safari: 'Safari',
  chrome: 'Chrome',
  edge: 'Edge',
  firefox: 'Firefox',
  samsung: 'Samsung Internet',
  opera: 'Opera',
  other: 'Navegador',
};

export function detectPlatform(ua = typeof navigator === 'undefined' ? '' : navigator.userAgent, touchPoints = typeof navigator === 'undefined' ? 0 : navigator.maxTouchPoints): PlatformInfo {
  // iPadOS 13+ se presenta como Mac, pero con pantalla táctil.
  const os: OS =
    /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1)
      ? 'ios'
      : /Android/.test(ua)
        ? 'android'
        : /CrOS/.test(ua)
          ? 'chromeos'
          : /Windows/.test(ua)
            ? 'windows'
            : /Macintosh|Mac OS X/.test(ua)
              ? 'macos'
              : /Linux/.test(ua)
                ? 'linux'
                : 'other';

  // El orden importa: casi todos incluyen "Chrome" y "Safari" en su identificación.
  const browser: Browser = /SamsungBrowser/.test(ua)
    ? 'samsung'
    : /Edg(e|A|iOS)?\//.test(ua)
      ? 'edge'
      : /OPR\/|OPiOS|Opera/.test(ua)
        ? 'opera'
        : /Firefox\/|FxiOS/.test(ua)
          ? 'firefox'
          : /Chrome\/|CriOS|Chromium\//.test(ua)
            ? 'chrome'
            : /Safari\//.test(ua) && /Version\//.test(ua)
              ? 'safari'
              : 'other';

  return { os, browser, label: `${BROWSER_LABEL[browser]} en ${OS_LABEL[os]}` };
}
