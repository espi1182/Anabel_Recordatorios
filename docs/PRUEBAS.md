# Pruebas

## Automáticas

| Comando | Qué cubre |
|---|---|
| `npm test` | Pruebas unitarias (Vitest + IndexedDB en memoria): base de datos, CRUD, búsqueda, recurrencias, avisos, copias de seguridad |
| `npm run typecheck` | Tipos de TypeScript |
| `npm run test:e2e` | Navegador real (Edge/Chrome con Playwright) contra la versión compilada |

`test:e2e` necesita la app compilada y servida:

```bash
npm run build
npx vite preview --port 4179 --strictPort        # en otra terminal
npm run test:e2e
```

Para probar exactamente como en Cloudflare Pages (cabeceras de `_headers`, rutas SPA, redirecciones):

```bash
npm run build
npx wrangler pages dev dist --port 8788           # en otra terminal
E2E_URL=http://127.0.0.1:8788 npm run test:e2e    # PowerShell: $env:E2E_URL='http://127.0.0.1:8788'; npm run test:e2e
```

Cada script acepta una carpeta para guardar capturas: `node scripts/e2e-section16.mjs ./capturas`.

| Script | Contenido |
|---|---|
| `e2e-crud.mjs` | Crear, editar, completar, posponer, eliminar y deshacer; categorías; búsqueda |
| `e2e-calendar.mjs` | Vistas mes/semana/día, teclado, recurrencias sin duplicados, historial |
| `e2e-pwa.mjs` | Service worker, precaché, manifiesto, arranque sin red, actualización con aviso |
| `e2e-notifications.mjs` | Aviso real al vencer un recordatorio, sin repeticiones, apertura del detalle |
| `e2e-backup.mjs` | Exportar, validar, duplicados, combinar, deshacer, reemplazar, archivos no válidos |
| `e2e-section16.mjs` | Pruebas obligatorias de la sección 16 (abajo) |
| `e2e-browsers.mjs` | Chromium, WebKit (Safari) y Firefox; instrucciones por plataforma; aviso del modo navegador; navegador sin APIs. Requiere `npm run browsers`; un motor que no esté disponible se indica como **NO PROBADO** |

## Sección 16: pruebas obligatorias

| # | Prueba | Cómo se comprueba | Resultado |
|---|---|---|---|
| 1 | Crear un recordatorio | Automática (`e2e-section16`) | ✅ |
| 2 | Cerrar la aplicación | Se cierra el navegador entero, no solo la pestaña | ✅ |
| 3 | Abrirla nuevamente | Mismo perfil de navegador | ✅ |
| 4 | El recordatorio sigue guardado | Con su categoría y hora | ✅ |
| 5 | Desconectar internet | Sin red: la app abre desde la caché y avisa "Sin conexión" | ✅ |
| 6 | Crear y editar recordatorios offline | Crear, editar título, prioridad y hora sin red; cerrar y abrir sin red; los cambios siguen | ✅ |
| 7 | Exportar los datos | Exportación hecha sin conexión | ✅ |
| 8 | Importarlos en otro navegador | Exportado en Microsoft Edge, importado en Google Chrome | ✅ |
| 9 | Diferentes tamaños de pantalla | 8 tamaños, de 320×568 a 1920×1080, incluido móvil en horizontal; 6 pantallas en cada uno: sin desbordamiento horizontal, navegación adecuada y formulario completo a la vista | ✅ |
| 10 | Instalación PWA en iOS y Android | Automático: criterios de instalación de Chrome/Android, manifiesto, icono iOS 180×180, metaetiquetas, service worker. **En dispositivos reales: manual (abajo)** | ✅ automático · ⏳ manual |

## Comprobación manual en dispositivos reales (punto 10)

Requiere la app publicada en HTTPS (Cloudflare Pages). Marca cada casilla.

### iPhone / iPad (Safari)

- [ ] Abrir la dirección en **Safari** (en iOS, solo Safari, o Chrome desde iOS 16.4, permiten añadirla a la pantalla de inicio).
- [ ] Sin instalar, aparece el aviso "Estás usando la app en el navegador" con el riesgo de los 7 días. **Cómo instalarla** lleva a las instrucciones.
- [ ] Compartir (□↑) → **Añadir a pantalla de inicio** → Añadir. El icono es la campana sobre fondo índigo y el nombre es "Recordatorios".
- [ ] Abrirla desde el icono: se ve a pantalla completa, sin barra de Safari, y respeta la muesca. Ya no aparece el aviso del modo navegador.
- [ ] Crear un recordatorio, cerrar la app desde el selector de apps y volver a abrirla: sigue ahí.
- [ ] Activar el **modo avión**, abrir la app: arranca, avisa "Sin conexión", y se puede crear y editar.
- [ ] Configuración → Copias de seguridad → **Compartir** → Guardar en Archivos: el archivo `.json` queda en Archivos.
- [ ] Importar ese archivo con **Importar**: se ve la vista previa.
- [ ] (iOS 16.4+) Configuración → Notificaciones → activar → permitir. Crear un recordatorio para dentro de 2 minutos y dejar la app abierta: llega el aviso.

> Importante en iOS: la app instalada y Safari **no comparten datos**. Lo creado en una pestaña de
> Safari no aparece en la app instalada (y al revés). Usa siempre la app instalada, o pasa los datos con
> una copia de seguridad.

### Android (Chrome)

- [ ] Abrir la dirección en **Chrome**. Aparece "Instalar aplicación" (o menú ⋮ → **Instalar aplicación**).
- [ ] Instalar: aparece en el cajón de apps con el icono adaptable (sin bordes blancos).
- [ ] Abrirla: ventana propia, sin barra de direcciones.
- [ ] Mantener pulsado el icono: aparecen los accesos directos "Nuevo recordatorio" y "Calendario".
- [ ] Cerrar y volver a abrir: los datos siguen. En modo avión: funciona.
- [ ] Notificaciones: activar, crear un recordatorio para dentro de 2 minutos con la app en segundo plano: llega el aviso.
- [ ] Publicar una versión nueva y abrir la app: aparece "Hay una versión nueva…"; **Actualizar** conserva los datos.

### Firefox (escritorio y Android)

Pendiente de comprobar a mano: en el equipo de desarrollo, el antivirus bloquea el Firefox de pruebas.

- [ ] Abrir la app en Firefox: crear, editar, completar y borrar un recordatorio.
- [ ] Calendario: mes, semana y día. Fechas y horas se escriben bien con los selectores de Firefox.
- [ ] Configuración → Compatibilidad: "Firefox en …", con almacenamiento y uso sin conexión disponibles.
- [ ] Escritorio: Instalación indica que Firefox no instala aplicaciones web, y el aviso del modo navegador solo recomienda copias. Android: menú ⋮ → Instalar.
- [ ] Sin conexión (modo avión o Archivo → Trabajar sin conexión): la app abre y guarda.
- [ ] Exportar una copia e importarla en otro navegador.
- [ ] Notificaciones: activar, permitir y recibir un aviso con la app abierta.
- [ ] Navegación privada: la app funciona (sin el modo sin conexión: Firefox desactiva ahí los service workers).

### Escritorio (Windows / macOS)

- [ ] Edge o Chrome: icono de instalar en la barra de direcciones → Instalar. Safari en macOS 14+: Archivo → **Añadir al Dock**.
- [ ] Redimensionar la ventana: el menú pasa de barra inferior a barra lateral a partir de 1024 px.
