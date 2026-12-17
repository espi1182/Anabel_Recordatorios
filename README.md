# Recordatorios

Aplicación personal de recordatorios. Es una PWA: se instala en iPhone, Android, Windows, macOS y
tabletas, y funciona sin conexión.

**Privacidad.** No hay cuentas, servidor, base de datos en la nube, analíticas ni publicidad. Todos los
datos se guardan solo en el dispositivo (IndexedDB) y nunca se envían a ningún sitio. La política de
seguridad de contenidos (`public/_headers`) bloquea en el navegador cualquier conexión a otro dominio.

## Funciones

- **Inicio**: contadores (hoy, pendientes, completados, atrasados) y filtros Todos / Hoy / Próximos / Atrasados / Completados.
- **Recordatorios**: crear, editar, completar, posponer y eliminar (con deshacer). Prioridad Baja / Media / Alta / Urgente, categorías, notas y búsqueda sin distinguir tildes.
- **Repeticiones**: diaria, semanal (días concretos), mensual, anual o personalizada (cada N días, semanas, meses o años). Puede terminar en una fecha o tras N veces. Cada ocurrencia se completa por separado y queda un historial. Las ocurrencias no se duplican.
- **Calendario**: vistas de mes, semana y día, con indicadores de actividad. Se puede crear un recordatorio desde una fecha.
- **Avisos**: dentro de la app y como notificación del sistema, con la antelación que elijas. Ver las [limitaciones](docs/NOTIFICACIONES.md).
- **Copias de seguridad**: exportar e importar JSON con validación, detección de duplicados y modo combinar o reemplazar. Ver [docs/COPIAS_DE_SEGURIDAD.md](docs/COPIAS_DE_SEGURIDAD.md).
- **Configuración**: tema claro, oscuro o del sistema; formato de fecha y hora; zona horaria; categorías; instalación; almacenamiento persistente; borrar todos los datos.

## Navegadores

Safari (macOS e iOS), Chrome, Edge y Firefox, en escritorio, móvil y tableta, con una única base de
código. La app comprueba cada función antes de usarla y, si falta, usa una alternativa sin bloquearse.
Si el navegador no permite guardar datos, ofrece un modo temporal. Instalarla es opcional: como sitio
web funciona igual. Detalles en [docs/COMPATIBILIDAD.md](docs/COMPATIBILIDAD.md).

## Requisitos

- Node.js 22.12 o posterior (el archivo `.node-version` fija la 22 para Cloudflare).
- Para las pruebas en navegador: Microsoft Edge o Google Chrome instalados. Para probar también WebKit
  (Safari) y Firefox: `npm run browsers`, que descarga los navegadores de prueba de Playwright.

## Desarrollo

```bash
npm install
npm run dev          # servidor de desarrollo (sin service worker)
```

| Script | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo con recarga en caliente |
| `npm run build` | Comprueba los tipos y genera `dist/` (incluye el service worker y el manifiesto) |
| `npm run preview` | Sirve `dist/` en local |
| `npm run typecheck` | Solo comprobación de tipos |
| `npm test` | Pruebas unitarias |
| `npm run test:e2e` | Pruebas en navegador real (requiere `dist/` servido; ver [docs/PRUEBAS.md](docs/PRUEBAS.md)) |
| `npm run browsers` | Descarga WebKit y Firefox de Playwright, para las pruebas multinavegador |
| `npm run icons` | Regenera los iconos PWA a partir del SVG de `scripts/generate-icons.mjs` |

## Estructura

```
src/
  components/   common/ layout/ reminders/ calendar/
  pages/        Dashboard/ Reminders/ Calendar/ Settings/
  database/     db.ts (Dexie) · migrations.ts (versiones del esquema)
  services/     reminderService.ts · notificationService.ts (+ notifications/) · backupService.ts
                categoryService.ts · settingsService.ts · storageService.ts
  hooks/  utils/  types/  styles/  test/
  App.tsx  main.tsx
public/
  icons/            iconos PWA (192, 512, adaptable y Apple 180)
  _headers          cabeceras de Cloudflare Pages (seguridad y caché)
  sw-notifications.js  apertura del recordatorio al tocar una notificación
  theme-init.js     aplica el tema antes de pintar
  assets/404.html   404 real para archivos de /assets inexistentes
scripts/            pruebas e2e y generador de iconos
docs/               notificaciones, copias de seguridad y pruebas
```

El manifiesto (`manifest.json`) y el service worker (`sw.js`) se generan al compilar a partir de
`vite.config.ts`. Así los iconos, la precaché y la versión siempre coinciden.

## Despliegue en Cloudflare Pages

| Ajuste | Valor |
|---|---|
| Framework preset | `None` (o `React (Vite)`) |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Node | lo toma de `.node-version` (22); también se puede fijar con la variable `NODE_VERSION` |

**Opción A: desde un repositorio Git (GitHub o GitLab).** Sube el proyecto a un repositorio. Después,
en Cloudflare: Workers & Pages → Create → Pages → Connect to Git, y elige el repositorio con los ajustes
de la tabla. Cada `git push` publica una versión nueva.

**Opción B: subida directa, sin Git.**

```bash
npm run build
npx wrangler login                                   # una vez
npx wrangler pages deploy dist --project-name recordatorios
```

También se puede arrastrar la carpeta `dist/` en Workers & Pages → Create → Pages → Upload assets.

**Ya resuelto en el proyecto**
- **HTTPS**: Cloudflare lo da automáticamente en `*.pages.dev` y en dominios propios. Es obligatorio para el service worker y la instalación.
- **Navegación SPA**: como no hay `404.html` en la raíz, Cloudflare sirve `index.html` en cualquier ruta (`/calendario`, `/configuracion`…). Sin conexión lo hace el service worker. Solo `/assets/*` devuelve un 404 real.
- **Caché y actualizaciones**: `sw.js`, `manifest.json` e `index.html` se sirven con `no-cache`. Los archivos con hash en `/assets/` se guardan un año. Tras cada despliegue, la app abierta detecta la versión nueva (al volver a ella y cada hora) y muestra "Hay una versión nueva… Actualizar". Nunca recarga sola en mitad de una edición.
- **Seguridad**: CSP estricta sin scripts en línea, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: no-referrer` y `Permissions-Policy`.

**Probar en local exactamente como en Cloudflare**

```bash
npm run build
npx wrangler pages dev dist --port 8788
```

## Dos modos de uso

- **Modo navegador**: abrir la dirección web en cualquier navegador y usarla, sin instalar nada.
- **Modo aplicación**: instalarla y abrirla con su propio icono, también sin conexión.

Funcionan igual, pero en modo navegador los datos dependen del navegador: se pierden al borrar los datos
de navegación o en una ventana privada, y Safari puede borrarlos si pasan 7 días sin abrir la web. Por eso,
mientras no esté instalada, la app muestra un aviso que recomienda instalarla o hacer copias de seguridad.
Detalles en [docs/COMPATIBILIDAD.md](docs/COMPATIBILIDAD.md#dos-modos-de-uso-navegador-y-aplicación).

## Instalar la aplicación

- **iPhone / iPad**: abrir en Safari → Compartir → **Añadir a pantalla de inicio**.
- **Android**: abrir en Chrome → **Instalar aplicación** (aviso automático o menú ⋮).
- **Windows / macOS**: en Edge o Chrome, icono de instalar en la barra de direcciones. En Safari (macOS 14+): Archivo → **Añadir al Dock**.
- También desde la app: Configuración → Instalación y uso sin conexión.

## Limitaciones conocidas

- **Avisos con la app cerrada**: sin un servidor de push, el navegador no puede avisar con la app cerrada del todo. Los avisos llegan con la app abierta o en segundo plano; uno perdido aparece como atrasado. Para avisos garantizados, la arquitectura está preparada para Capacitor (notificaciones nativas). Ver [docs/NOTIFICACIONES.md](docs/NOTIFICACIONES.md).
- **Modo temporal**: si el navegador bloquea el almacenamiento (por ejemplo, con "bloquear todas las cookies"), la app funciona en memoria y los datos se pierden al cerrar o recargar. Hay que exportar una copia antes de salir.
- **Sin sincronización**: cada dispositivo y cada navegador tiene sus propios datos. Para pasarlos de uno a otro, exporta e importa una copia.
- **iOS**: la app instalada y Safari no comparten datos entre sí.
- **Safari sin instalar**: Safari (iPhone, iPad y Mac) puede borrar los datos de una web que no se abre en 7 días. Instalada, no aplica ese límite.
- **Espacio**: si el dispositivo se queda sin espacio, el navegador podría borrar los datos. La app pide almacenamiento persistente (Configuración → Almacenamiento), pero lo único seguro es hacer copias de seguridad periódicas.

## Documentación

- [docs/NOTIFICACIONES.md](docs/NOTIFICACIONES.md): cómo funcionan los avisos en cada plataforma, sus límites y la integración con Capacitor.
- [docs/COPIAS_DE_SEGURIDAD.md](docs/COPIAS_DE_SEGURIDAD.md): formato del archivo, validación y duplicados.
- [docs/COMPATIBILIDAD.md](docs/COMPATIBILIDAD.md): navegadores, detección de capacidades, alternativas, instalación y notificaciones por plataforma.
- [docs/PRUEBAS.md](docs/PRUEBAS.md): pruebas automáticas, sección 16 y lista de comprobación manual en iPhone y Android.
