# Compatibilidad multinavegador y multiplataforma

Una sola base de código, con estándares web (HTML, CSS, JavaScript, IndexedDB y Service Worker), para
todos los navegadores y sistemas. No hay código ni dependencias exclusivas de un navegador.

## Navegadores objetivo

| Navegador | Versión recomendada | Motor |
|---|---|---|
| Safari (macOS) | 16.4 o posterior | WebKit |
| Safari para iOS / iPadOS | iOS 16.4 o posterior | WebKit |
| Google Chrome (escritorio y Android) | 111 o posterior | Chromium |
| Microsoft Edge | 111 o posterior | Chromium |
| Mozilla Firefox (escritorio y Android) | 128 o posterior | Gecko |

Son las versiones de los últimos tres años, y las que la hoja de estilos (Tailwind CSS 4) admite al
completo. El CSS generado incluye alternativas (`@supports`) para los colores y las propiedades modernas,
así que versiones algo anteriores (desde Safari 15.4 y Firefox 98) deberían funcionar con pequeñas
diferencias visuales; esas versiones no se prueban. En iPhone, todos los navegadores usan WebKit, así que
la compatibilidad depende de la versión de iOS.

## Cómo se adapta: detección de capacidades

La app **nunca** decide qué hacer según el nombre del navegador. Comprueba cada API antes de usarla
(`src/utils/capabilities.ts`) y, si falta, usa una alternativa. El nombre del navegador
(`src/utils/platform.ts`) solo sirve para mostrar las instrucciones adecuadas.

| Función | Si no está disponible | Cuándo pasa |
|---|---|---|
| IndexedDB (datos) | **Modo temporal**: misma app con la base de datos en memoria y un aviso permanente. Se puede importar y exportar. Los datos se pierden al cerrar o recargar | Cookies o almacenamiento bloqueados para el sitio, algunos modos privados |
| Service Worker (sin conexión) | Funciona como sitio web normal, con conexión | Firefox en navegación privada, navegadores sin soporte |
| Notification API | Avisos dentro de la app mientras está abierta | Safari en iPhone sin instalar la app, iOS < 16.4 |
| Instalación (`beforeinstallprompt`) | Instrucciones del menú del navegador; si no se puede instalar, se usa como sitio web | Safari, Firefox (solo existe en Chrome, Edge y Samsung Internet) |
| Almacenamiento persistente | Recomendación de hacer copias de seguridad | Navegadores sin `navigator.storage.persist` |
| Compartir archivos (Web Share) | La copia de seguridad se descarga como archivo | Escritorio, la mayoría de navegadores |
| `<dialog>` modal (`showModal`) | Se abre como elemento normal por encima de todo, con fondo oscurecido | Navegadores muy antiguos |
| Unidades `dvh` | Se usa `vh` | Navegadores antiguos |
| `crypto.randomUUID` | `crypto.getRandomValues` | Páginas sin HTTPS (p. ej. pruebas en la red local) |
| `localStorage` (tema, último aviso) | Se usan los valores predeterminados | Almacenamiento bloqueado |

En **Configuración → Compatibilidad de este navegador** se ve qué detectó la app y qué alternativa usa.

## Dos modos de uso: navegador y aplicación

Es una sola aplicación, con el mismo código para todos los dispositivos, y se usa de dos formas:

- **Modo navegador**: se abre la dirección web en cualquier navegador y se usa directamente, sin instalar
  nada. Tras la primera visita también funciona sin conexión (si el navegador tiene service worker).
- **Modo aplicación**: se instala desde el navegador y se abre con su propio icono, en su ventana y sin
  conexión. En iPhone/iPad solo así puede mostrar notificaciones del sistema (iOS 16.4+).

Las funciones son las mismas. Cambia **cómo de seguros están los datos**, porque en modo navegador dependen
del navegador:

| Riesgo en modo navegador | Navegadores |
|---|---|
| Se borran al borrar los datos de navegación (historial, cookies y datos de sitios) | Todos |
| No se conservan en una ventana privada o de incógnito | Todos |
| El navegador puede borrarlos si el dispositivo se queda sin espacio | Todos (salvo con almacenamiento persistente concedido) |
| Puede borrarlos si pasan **7 días sin abrir la web** | Safari (iPhone, iPad y Mac) |

Instalada, el sistema la trata como una aplicación: Safari no aplica el límite de 7 días y los navegadores
suelen conceder el almacenamiento persistente. Aun así, la única garantía es una copia de seguridad.

Por eso, **mientras la app no esté instalada, se muestra un aviso en cualquier navegador** ("Estás usando
la app en el navegador"):

- Explica el riesgo del navegador en uso (en Safari, el de los 7 días).
- Ofrece **Instalar la app** (si el navegador muestra su diálogo de instalación) o **Cómo instalarla**
  (lleva a Configuración → Instalación), y **Hacer una copia** (lleva a Copias de seguridad).
- En navegadores que no instalan aplicaciones web (Firefox de escritorio) solo recomienda las copias.
- Se puede ocultar con **✕**; vuelve a aparecer pasados 30 días, como recordatorio de hacer copias.
  "Borrar todos los datos" también lo vuelve a mostrar.
- No aparece en la app instalada ni en modo temporal (ese modo tiene su propio aviso).

Configuración → *Instalación y uso sin conexión* repite la misma explicación debajo de las instrucciones.

> Los datos del modo navegador y los del modo aplicación **no se comparten** en iPhone/iPad (Safari y la
> app instalada tienen almacenamientos separados). En Android y escritorio, la app instalada desde un
> navegador comparte los datos con ese navegador. Para pasar datos entre ambos: exportar e importar una copia.

## Instalación según sistema y navegador

| Sistema | Navegador | Cómo se instala |
|---|---|---|
| iOS / iPadOS | Safari | Compartir → **Añadir a pantalla de inicio** |
| iOS / iPadOS | Chrome, Edge, Firefox | iOS 16.4+: Compartir → Añadir a pantalla de inicio; si no aparece, desde Safari |
| Android | Chrome, Edge, Samsung Internet | Botón **Instalar aplicación** de la app (o menú del navegador) |
| Android | Firefox | Menú ⋮ → Instalar / Añadir a pantalla de inicio |
| Windows, Linux, ChromeOS | Chrome, Edge | Botón **Instalar aplicación** de la app, o el icono de la barra de direcciones |
| macOS | Safari 17+ (macOS 14+) | Archivo → **Añadir al Dock** |
| macOS | Chrome, Edge | Botón **Instalar aplicación** de la app, o el icono de la barra de direcciones |
| Escritorio | Firefox | No instala aplicaciones web: se usa como sitio web (funciona igual, también sin conexión) |

Configuración → *Instalación y uso sin conexión* muestra solo las instrucciones del navegador en uso.
Instalarla siempre es opcional.

## Notificaciones según la plataforma real

Sin un servidor de push (la app no usa servidores), **ningún navegador** puede avisar con la app cerrada
del todo. La app no promete lo contrario. Detalles en [NOTIFICACIONES.md](NOTIFICACIONES.md).

| Plataforma | Notificaciones del sistema | Alternativa |
|---|---|---|
| Chrome / Edge / Firefox en escritorio | Sí, con la app abierta o en segundo plano | — |
| Safari en macOS | Sí, con la app abierta o en segundo plano | — |
| Chrome / Firefox / Samsung en Android | Sí, por el service worker; Android puede pausar las pestañas en segundo plano | Aviso dentro de la app |
| Safari en iPhone/iPad sin instalar | No (Apple no lo permite) | Aviso dentro de la app; instrucciones para instalarla |
| App instalada en iOS 16.4+ | Sí, mientras está abierta | Aviso dentro de la app |
| Navegador sin Notification API | No | Aviso dentro de la app |

## Cómo se ha verificado

`scripts/e2e-browsers.mjs` (48 comprobaciones), contra la versión compilada servida por el emulador
oficial de Cloudflare Pages, con la política de seguridad de contenidos real:

- **Flujo completo** en **Chromium** (Edge 159) y **WebKit** (27.2, el motor de Safari): crear, editar,
  completar una serie, buscar, calendario mes/semana/día, detección de capacidades, exportar e importar,
  móvil y escritorio sin desbordamiento, sin conexión y sin errores en la consola.
- **Instrucciones por plataforma**: iPhone con Safari y con Chrome, Android con Chrome y Firefox,
  Firefox de escritorio, Safari en macOS y Edge de escritorio, incluido el texto del aviso del modo
  navegador de cada uno (7 días en Safari; solo copias en Firefox de escritorio).
- **Aviso del modo navegador**: aparece sin instalar; "Cómo instalarla" y "Hacer una copia" llevan a su
  sección; se oculta, sigue oculto al recargar y vuelve a los 30 días; con la app instalada no aparece.
- **Sin APIs**: IndexedDB bloqueada (error de seguridad) y ausente, sin service worker, sin
  notificaciones, sin almacenamiento persistente, sin compartir, sin `<dialog>` modal y sin
  `crypto.randomUUID`. La app arranca en modo temporal, crea, edita, exporta y explica cada alternativa.
- **Detección del navegador**: `src/utils/platform.test.ts`, con 18 identificaciones reales.

**Pendiente: Firefox (motor Gecko).** En el equipo de desarrollo, el antivirus de Windows bloquea el
ejecutable de Firefox que usa Playwright, así que el flujo completo no se ha ejecutado en Gecko. Las
instrucciones para Firefox sí se probaron, porque dependen solo de la identificación del navegador. En
cuanto el ejecutable esté disponible, el mismo script lo prueba sin cambios. Antes de publicar, conviene
hacer la comprobación manual con Firefox de [PRUEBAS.md](PRUEBAS.md).
