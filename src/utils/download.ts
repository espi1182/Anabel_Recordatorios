/**
 * Guardar archivos generados en el propio dispositivo, sin pasar por ningún servidor:
 * el contenido se convierte en un Blob local y el navegador lo descarga.
 */
export function downloadFile(content: string, fileName: string, type = 'application/json'): void {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Safari necesita que la URL siga viva un momento después del clic.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** ¿Puede abrirse la hoja "Compartir" del sistema con un archivo? (iOS, Android y algunos escritorios). */
export function canShareFiles(): boolean {
  try {
    const probe = new File(['{}'], 'copia.json', { type: 'application/json' });
    return typeof navigator.share === 'function' && navigator.canShare?.({ files: [probe] }) === true;
  } catch {
    return false;
  }
}

/**
 * Abre la hoja "Compartir" del sistema (p. ej. "Guardar en Archivos" en iPhone).
 * Devuelve false si el usuario la cerró sin elegir nada.
 */
export async function shareFile(content: string, fileName: string, type = 'application/json'): Promise<boolean> {
  const file = new File([content], fileName, { type });
  try {
    await navigator.share({ files: [file], title: fileName });
    return true;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return false;
    throw err;
  }
}
