import { useSyncExternalStore } from 'react';

export type ThemePreference = 'light' | 'dark' | 'system';

const STORAGE_KEY = 'theme';
const media = window.matchMedia('(prefers-color-scheme: dark)');
const listeners = new Set<() => void>();

function readPreference(): ThemePreference {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    if (v === 'light' || v === 'dark') return v;
  } catch {
    /* localStorage no disponible (p. ej. modo privado estricto) */
  }
  return 'system';
}

let preference: ThemePreference = readPreference();

function isDark(pref: ThemePreference): boolean {
  return pref === 'dark' || (pref === 'system' && media.matches);
}

/** Aplica la clase .dark y actualiza el color de la barra del navegador. */
function apply(): void {
  const dark = isDark(preference);
  const root = document.documentElement;
  root.classList.toggle('dark', dark);
  root.style.colorScheme = dark ? 'dark' : 'light';
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
    m.setAttribute('content', dark ? '#020617' : '#f8fafc');
  });
}

function emit(): void {
  apply();
  listeners.forEach((l) => l());
}

media.addEventListener('change', () => {
  if (preference === 'system') emit();
});

// Sincroniza entre pestañas abiertas.
window.addEventListener('storage', (e) => {
  if (e.key === STORAGE_KEY) {
    preference = readPreference();
    emit();
  }
});

apply();

export function setThemePreference(pref: ThemePreference): void {
  preference = pref;
  try {
    if (pref === 'system') localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, pref);
  } catch {
    /* sin persistencia: el tema se aplica solo durante la sesión */
  }
  emit();
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** Tema elegido y tema efectivo (resuelto contra la preferencia del sistema). */
export function useTheme() {
  const pref = useSyncExternalStore(subscribe, () => preference);
  const resolved = useSyncExternalStore(subscribe, () => (isDark(preference) ? 'dark' : 'light'));
  return { preference: pref, resolved, setPreference: setThemePreference } as const;
}
