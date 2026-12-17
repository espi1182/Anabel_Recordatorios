# Notificaciones: qué funciona, qué no y por qué

Esta aplicación no tiene servidor, cuentas ni servicio de push. Eso protege la
privacidad, pero limita qué puede hacer una aplicación web para avisarte.

## Resumen

| Situación | ¿Llega el aviso? |
|---|---|
| App abierta y visible | Sí: notificación del sistema (si diste permiso) y aviso dentro de la app |
| App abierta en segundo plano (otra pestaña o ventana, móvil con la app recién minimizada) | Sí, normalmente. El navegador puede retrasarlo hasta ~1 minuto |
| App cerrada por completo | **No** (versión web). Al abrirla verás el recordatorio como atrasado |
| Abres la app hasta 15 min después de la hora del aviso | Sí, se muestra al abrirla |
| Versión nativa con Capacitor (ver abajo) | Sí, también con la app cerrada |

## Por qué una web no puede avisar con la app cerrada

- Un navegador no ejecuta el código de una página cerrada. El *service worker*
  solo se despierta por eventos: una petición de red, un mensaje **push**
  enviado desde un servidor o una sincronización en segundo plano.
- **Push** necesita un servidor que envíe el mensaje a la hora indicada. Eso
  supondría guardar tus recordatorios fuera del dispositivo, y la especificación
  lo prohíbe (sin backend, sin servicios externos y sin enviar datos personales).
- La API que permitía programar notificaciones locales desde la web (*Notification
  Triggers*) fue un experimento de Chrome que se abandonó y no está disponible en
  ningún navegador. **No se simula**: esta app no promete avisos que el navegador
  no puede garantizar.
- *Periodic Background Sync* (solo Chrome/Edge, solo con la app instalada) se
  ejecuta como mucho unas pocas veces al día, cuando el navegador decide. No sirve
  para avisar a una hora concreta, así que no se usa.

## Por plataforma (versión web)

- **Windows / macOS / Linux (Chrome, Edge, Firefox):** notificaciones del sistema
  mientras el navegador o la app instalada estén abiertos. La pestaña puede estar
  en segundo plano.
- **Android (Chrome, Edge):** igual. Al minimizar la app, Android puede suspenderla
  pasado un tiempo; a partir de entonces no hay avisos hasta que vuelvas a abrirla.
- **iPhone / iPad:** las notificaciones web exigen **iOS/iPadOS 16.4 o posterior** y
  la app **instalada** en la pantalla de inicio (Safari → Compartir → "Añadir a
  pantalla de inicio"). En Safari sin instalar no existen. iOS congela las apps web
  en segundo plano casi de inmediato, así que en la práctica los avisos llegan
  sobre todo con la app en primer plano.

Sin permiso de notificaciones, o en navegadores que no las admiten, la app muestra
igualmente el aviso dentro de la propia app mientras está abierta.

## Cómo está construido

```
src/services/notificationService.ts   Punto de entrada: elige el canal (nativo si hay Capacitor; si no, web)
src/services/notifications/
  alerts.ts         Cálculo puro: qué avisos tocan y cuándo (probado en alerts.test.ts)
  types.ts          Interfaz NotificationChannel
  webChannel.ts     Canal web: Notification API + service worker
  nativeChannel.ts  Canal nativo: Capacitor Local Notifications
  notifiedLog.ts    Registro para no repetir un aviso (recargas, varias pestañas)
src/hooks/useReminderAlerts.ts         Temporizador hasta el próximo aviso + programación nativa
src/components/reminders/ReminderAlerts.tsx  Aviso dentro de la app y apertura del detalle
public/sw-notifications.js             Al tocar la notificación, abre el recordatorio
```

- **Momento del aviso:** a la hora del recordatorio menos la antelación elegida
  (Configuración → Notificaciones). Los de "todo el día" avisan a una hora fija
  (09:00 por defecto, configurable).
- **Series:** cada ocurrencia pendiente tiene su aviso. Las completadas no avisan.
- **Sin duplicados:** cada aviso tiene una clave (`idRecordatorio@fecha`). Se anota
  al mostrarlo y la notificación usa esa clave como `tag`, así que dos pestañas
  abiertas producen una sola notificación.
- **No avisa de lo que acabas de crear o editar** con una hora ya pasada.

## Integración con Capacitor (avisos con la app cerrada)

La app ya incluye el canal nativo (`nativeChannel.ts`). Se activa solo cuando se
ejecuta dentro de Capacitor, y en ese caso entrega al sistema operativo la lista de
los próximos avisos (hasta 60, por el límite de 64 de iOS). Los reprograma cada vez
que cambian los recordatorios o los ajustes. Para generar las apps nativas:

```bash
npm install @capacitor/core @capacitor/local-notifications
npm install -D @capacitor/cli
npx cap init Recordatorios com.tu-dominio.recordatorios --web-dir dist
npm install @capacitor/android @capacitor/ios
npx cap add android
npx cap add ios            # requiere macOS con Xcode
npm run build && npx cap sync
npx cap open android       # o: npx cap open ios
```

Notas:

- No hace falta cambiar código: `nativeChannel.ts` usa el plugin a través del objeto
  global `window.Capacitor`, que solo existe dentro de la app nativa.
- **Android 13+** pide el permiso de notificaciones al activarlas en Configuración.
  Para avisos a la hora exacta, Android 12+ puede requerir el permiso
  `SCHEDULE_EXACT_ALARM` (consulta la documentación de `@capacitor/local-notifications`).
- **iOS** muestra el diálogo de permiso la primera vez.
- Los avisos programados solo se actualizan cuando la app se abre. Si creas un
  recordatorio, ya queda programado. La reprogramación cubre los próximos 30 días
  (como máximo 60 avisos), así que conviene abrir la app de vez en cuando.
