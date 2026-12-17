/*
 * Registro de avisos ya mostrados (clave → instante), para no repetir un aviso al
 * recargar la página o si hay dos pestañas abiertas. Se guarda en localStorage
 * (síncrono: la comprobación y la marca ocurren sin espera entre medias) y se
 * purgan las entradas de más de 3 días.
 */

const STORAGE_KEY = 'notified-alerts';
const KEEP_MS = 3 * 24 * 60 * 60 * 1000;

function read(): Record<string, number> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, number>) : {};
  } catch {
    return {};
  }
}

export function wasNotified(key: string): boolean {
  return key in read();
}

/** Marca el aviso como mostrado. Devuelve false si ya lo estaba (otra pestaña se adelantó). */
export function markNotified(key: string, now = Date.now()): boolean {
  const log = read();
  if (key in log) return false;
  for (const [k, t] of Object.entries(log)) if (now - t > KEEP_MS) delete log[k];
  log[key] = now;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(log));
  } catch {
    /* almacenamiento lleno o bloqueado: en el peor caso se repetiría un aviso */
  }
  return true;
}
