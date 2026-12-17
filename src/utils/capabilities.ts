/**
 * Detección de capacidades del navegador. Se comprueba cada API directamente (nunca por
 * el nombre del navegador), y la app tiene una alternativa para cada una que falte:
 *
 * | Capacidad             | Si falta…                                                        |
 * |-----------------------|------------------------------------------------------------------|
 * | IndexedDB             | Modo temporal en memoria (database/db.ts), con aviso permanente  |
 * | Service worker        | Funciona como sitio web normal, solo con conexión                |
 * | Notification API      | Avisos dentro de la app mientras está abierta                    |
 * | Almacenamiento persistente | Se recomienda hacer copias de seguridad                     |
 * | Compartir archivos    | La copia de seguridad se descarga como archivo                   |
 * | <dialog> modal        | Se abre como elemento normal por encima del contenido            |
 * | crypto.randomUUID     | crypto.getRandomValues (utils/id.ts)                             |
 */
import { isTemporaryDatabase } from '@/database/db';
import { canShareFiles } from './download';

export interface Capabilities {
  persistentDatabase: boolean;
  serviceWorker: boolean;
  notifications: boolean;
  persistentStorage: boolean;
  shareFiles: boolean;
  modalDialog: boolean;
}

export function detectCapabilities(): Capabilities {
  return {
    persistentDatabase: !isTemporaryDatabase(),
    serviceWorker: 'serviceWorker' in navigator,
    notifications: 'Notification' in window,
    persistentStorage: typeof navigator.storage?.persist === 'function',
    shareFiles: canShareFiles(),
    modalDialog: typeof HTMLDialogElement === 'function' && typeof HTMLDialogElement.prototype.showModal === 'function',
  };
}
