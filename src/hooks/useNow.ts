import { useEffect, useState } from 'react';

/**
 * Devuelve la hora actual y se actualiza cada `intervalMs` (por defecto, al
 * cambiar el minuto) y también al volver a la app, para que el saludo y la fecha
 * no queden desfasados si el dispositivo estuvo en reposo.
 */
export function useNow(intervalMs = 60_000): Date {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let timer: number | undefined;

    const tick = () => {
      setNow(new Date());
      // Alinea el siguiente tic con el inicio del próximo intervalo.
      const delay = intervalMs - (Date.now() % intervalMs);
      timer = window.setTimeout(tick, delay);
    };

    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        window.clearTimeout(timer);
        tick();
      }
    };

    timer = window.setTimeout(tick, intervalMs - (Date.now() % intervalMs));
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [intervalMs]);

  return now;
}
