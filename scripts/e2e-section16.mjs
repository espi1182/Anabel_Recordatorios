/**
 * Pruebas obligatorias de la sección 16 de la especificación, en navegadores reales:
 *
 *   1-4  Crear un recordatorio, cerrar la app (el navegador entero), abrirla y comprobar que sigue.
 *   5-6  Sin internet: abrir la app, crear y editar recordatorios, cerrar y volver a abrir sin red.
 *   7-8  Exportar en Edge e importar en OTRO navegador (Google Chrome; si no está, otro perfil de Edge).
 *   9    Distintos tamaños de pantalla (móvil pequeño, móvil, horizontal, tableta, escritorio):
 *        sin desbordamiento horizontal, navegación correcta y formulario utilizable.
 *   10   Requisitos de instalación PWA que se pueden comprobar automáticamente (Android: criterios de
 *        Chrome; iOS: icono, metaetiquetas y manifiesto). La instalación en un iPhone/Android real
 *        es manual: ver docs/PRUEBAS.md.
 *
 * Uso:
 *   npm run build && npx vite preview --port 4179 --strictPort   (o: npx wrangler pages dev dist)
 *   node scripts/e2e-section16.mjs [carpetaCapturas]           (E2E_URL para otra dirección)
 */
import { chromium } from 'playwright-core';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const URL = process.env.E2E_URL ?? 'http://localhost:4179';
const SHOTS = process.argv[2];
const find = (paths) => paths.filter(Boolean).find((p) => existsSync(p));
const EDGE = find([
  process.env.BROWSER_PATH,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/usr/bin/microsoft-edge',
]);
const CHROME = find([
  process.env.SECOND_BROWSER_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  process.env.LOCALAPPDATA && `${process.env.LOCALAPPDATA}/Google/Chrome/Application/chrome.exe`,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
]);
const FIRST = EDGE ?? CHROME;
if (!FIRST) throw new Error('No se encontró Edge ni Chrome. Indica BROWSER_PATH.');
const SECOND = FIRST === EDGE && CHROME ? CHROME : FIRST;
const name = (p) => (p === CHROME ? 'Google Chrome' : 'Microsoft Edge');

const pad = (n) => String(n).padStart(2, '0');
const addDays = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const tmp = (label) => mkdtempSync(join(tmpdir(), `recordatorios-s16-${label}-`));
const profileA = tmp('a');
const profileB = tmp('b');
const files = tmp('files');
const errors = [];
const contexts = new Set();
let step = 0;

function assert(cond, msg) {
  if (!cond) throw new Error(`FALLÓ: ${msg}`);
  step++;
  console.log(`  ✓ ${msg}`);
}
const section = (t) => console.log(`\n${t}`);
const shot = async (p, n) => SHOTS && p.screenshot({ path: join(SHOTS, `${n}.png`) });

async function launch(executablePath, profile, extra = {}) {
  const ctx = await chromium.launchPersistentContext(profile, {
    executablePath,
    headless: true,
    viewport: { width: 390, height: 844 },
    acceptDownloads: true,
    ...extra,
  });
  contexts.add(ctx);
  const page = ctx.pages()[0] ?? (await ctx.newPage());
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const t = m.text();
    // Sin red, el navegador registra los intentos de buscar una versión nueva del service worker.
    if (t.startsWith('Failed to load resource') || /sw\.js|ERR_INTERNET_DISCONNECTED/.test(t)) return;
    errors.push(`console: ${t}`);
  });
  return { ctx, page };
}

async function close(ctx) {
  contexts.delete(ctx);
  await ctx.close();
}

const item = (page, title) => page.getByRole('button', { name: new RegExp(`^${title.replace(/[()]/g, '\\$&')}`) });

async function createReminder(page, { title, date, time, category }) {
  await page.getByRole('button', { name: 'Nuevo recordatorio' }).first().click();
  const form = page.getByRole('dialog', { name: 'Nuevo recordatorio' });
  await form.getByLabel('Título').fill(title);
  await form.getByLabel('Fecha').fill(date);
  if (time) await form.getByLabel('Hora', { exact: true }).fill(time);
  if (category) await form.getByLabel('Categoría').selectOption({ label: category });
  await page.getByRole('button', { name: 'Guardar' }).click();
  await form.waitFor({ state: 'hidden' });
}

async function openList(page) {
  await page.goto(`${URL}/recordatorios`);
  await page.getByRole('heading', { level: 1 }).waitFor();
  await page.waitForTimeout(300);
}

try {
  console.log(`Navegador 1: ${name(FIRST)} (${FIRST})\nNavegador 2: ${name(SECOND)} (${SECOND})\nURL: ${URL}`);

  // ───────────── 1-4. Crear, cerrar, abrir y comprobar ─────────────
  section('1-4. Persistencia al cerrar y abrir la aplicación');
  let { ctx, page } = await launch(FIRST, profileA);
  await page.goto(URL);
  // La primera visita instala el service worker (necesario para el punto 5).
  await page.getByText('Lista para usarse sin conexión').waitFor({ timeout: 20000 });
  await createReminder(page, { title: 'Comprar pan', date: addDays(1), time: '18:00', category: 'Hogar' });
  assert(await item(page, 'Comprar pan').isVisible(), '1. Recordatorio creado');
  await close(ctx);
  assert(true, '2. Aplicación cerrada (se cerró el navegador por completo)');
  ({ ctx, page } = await launch(FIRST, profileA));
  await openList(page);
  assert(true, '3. Aplicación abierta de nuevo');
  assert(await item(page, 'Comprar pan').isVisible(), '4. El recordatorio sigue guardado');
  await item(page, 'Comprar pan').click();
  const detail = page.getByRole('dialog', { name: 'Comprar pan' });
  await detail.waitFor();
  assert((await detail.textContent()).includes('Hogar') && (await detail.textContent()).includes('18:00'), '4. Con todos sus datos (categoría y hora)');
  await page.keyboard.press('Escape');

  // ───────────── 5-6. Sin internet ─────────────
  section('5-6. Sin conexión a internet');
  await ctx.setOffline(true);
  await page.goto(URL);
  await page.getByRole('heading', { level: 1 }).waitFor();
  await page.getByText('Sin conexión. Todo sigue funcionando').waitFor({ timeout: 5000 });
  assert(true, '5. Sin internet la aplicación abre y avisa de que está sin conexión');
  await createReminder(page, { title: 'Llamar al banco', date: addDays(2), time: '09:15' });
  await openList(page);
  assert(await item(page, 'Llamar al banco').isVisible(), '6. Recordatorio creado sin conexión');
  await item(page, 'Llamar al banco').click();
  await page.getByRole('dialog', { name: 'Llamar al banco' }).getByRole('button', { name: 'Editar' }).click();
  const edit = page.getByRole('dialog', { name: 'Editar recordatorio' });
  await edit.getByLabel('Título').fill('Llamar al banco (editado)');
  await edit.getByRole('group', { name: 'Prioridad' }).getByRole('button', { name: 'Urgente' }).click();
  await page.getByRole('button', { name: 'Guardar' }).click();
  await page.getByText('Cambios guardados').waitFor();
  assert(await item(page, 'Llamar al banco (editado)').isVisible(), '6. Recordatorio editado sin conexión');
  await item(page, 'Comprar pan').click();
  await page.getByRole('dialog', { name: 'Comprar pan' }).getByRole('button', { name: 'Editar' }).click();
  await page.getByRole('dialog', { name: 'Editar recordatorio' }).getByLabel('Hora', { exact: true }).fill('19:30');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await page.getByText('Cambios guardados').waitFor();
  assert(true, '6. Recordatorio creado con conexión, editado sin conexión');
  await shot(page, '01-sin-conexion');

  // Cerrar y abrir otra vez, todavía sin red.
  await close(ctx);
  ({ ctx, page } = await launch(FIRST, profileA, { offline: true }));
  await openList(page);
  const list = await page.locator('main').textContent();
  assert(
    (await item(page, 'Llamar al banco (editado)').isVisible()) && list.includes('19:30') && list.includes('Comprar pan'),
    '6. Tras cerrar y abrir sin red, los cambios hechos sin conexión siguen guardados',
  );

  // ───────────── 7. Exportar ─────────────
  section('7-8. Exportar e importar en otro navegador');
  await page.goto(`${URL}/configuracion`);
  await page.getByRole('heading', { name: 'Copias de seguridad' }).scrollIntoViewIfNeeded();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exportar', exact: true }).click()]);
  const backupPath = join(files, download.suggestedFilename());
  await download.saveAs(backupPath);
  const backup = JSON.parse(readFileSync(backupPath, 'utf8'));
  assert(backup.counts.reminders === 2 && backup.data.reminders.some((r) => r.title === 'Llamar al banco (editado)'), `7. Datos exportados (sin conexión) a ${download.suggestedFilename()}`);
  await close(ctx);

  // ───────────── 8. Importar en otro navegador ─────────────
  const other = await launch(SECOND, profileB, { viewport: { width: 1280, height: 800 } });
  ({ ctx, page } = other);
  await page.goto(URL);
  await page.getByText('Lista para usarse sin conexión').waitFor({ timeout: 20000 });
  await openList(page);
  assert((await item(page, 'Comprar pan').count()) === 0, `8. ${name(SECOND)} empieza sin datos (almacenamiento independiente)`);
  await page.goto(`${URL}/configuracion`);
  await page.getByLabel('Archivo de copia de seguridad').setInputFiles(backupPath);
  const dialog = page.getByRole('dialog', { name: 'Importar copia de seguridad' });
  await dialog.getByText('Recordatorios: 2 nuevos').waitFor();
  await shot(page, '02-importar-otro-navegador');
  await page.getByRole('button', { name: 'Combinar datos' }).click();
  await page.getByText('Copia combinada: 2 recordatorios nuevos').waitFor();
  await openList(page);
  const imported = await page.locator('main').textContent();
  assert(
    (await item(page, 'Llamar al banco (editado)').isVisible()) && (await item(page, 'Comprar pan').isVisible()) && imported.includes('19:30'),
    `8. Datos importados en ${name(SECOND)}`,
  );
  await item(page, 'Comprar pan').click();
  assert((await page.getByRole('dialog', { name: 'Comprar pan' }).textContent()).includes('Hogar'), '8. Con su categoría');
  await page.keyboard.press('Escape');

  // ───────────── 9. Tamaños de pantalla ─────────────
  section('9. Adaptación a diferentes tamaños de pantalla');
  const VIEWPORTS = [
    ['Móvil pequeño (iPhone SE)', 320, 568],
    ['iPhone', 390, 844],
    ['Android', 412, 915],
    ['Móvil horizontal', 844, 390],
    ['Tableta vertical (iPad)', 768, 1024],
    ['Tableta horizontal', 1024, 768],
    ['Portátil', 1280, 800],
    ['Escritorio', 1920, 1080],
  ];
  const PAGES = ['/', '/calendario', '/calendario?vista=semana', '/calendario?vista=dia', '/recordatorios', '/configuracion'];
  for (const [label, width, height] of VIEWPORTS) {
    await page.setViewportSize({ width, height });
    const overflow = [];
    for (const path of PAGES) {
      await page.goto(`${URL}${path}`);
      await page.getByRole('heading', { level: 1 }).waitFor();
      await page.waitForTimeout(150);
      const o = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (o > 1) overflow.push(`${path} (+${o}px)`);
    }
    // Navegación: barra inferior en móvil/tableta, barra lateral en pantallas grandes (lg = 1024px).
    const navs = await page.getByRole('navigation', { name: 'Navegación principal' }).evaluateAll((els) =>
      els.filter((e) => e.getBoundingClientRect().width > 0).map((e) => (e.closest('aside') ? 'lateral' : 'inferior')),
    );
    const expected = width >= 1024 ? 'lateral' : 'inferior';
    // Formulario: cabe en pantalla y el botón Guardar es alcanzable.
    await page.goto(URL);
    await page.getByRole('heading', { level: 1 }).waitFor();
    await page.getByRole('button', { name: 'Nuevo recordatorio' }).first().click();
    const form = page.getByRole('dialog', { name: 'Nuevo recordatorio' });
    await form.waitFor();
    await page.waitForTimeout(250);
    const box = await form.boundingBox();
    const save = await page.getByRole('button', { name: 'Guardar' }).boundingBox();
    const fits = box.x >= 0 && box.x + box.width <= width + 1 && save.y + save.height <= height + 1 && save.y >= 0;
    if (SHOTS) await page.screenshot({ path: join(SHOTS, `09-${width}x${height}-formulario.png`) });
    await page.keyboard.press('Escape');
    await form.waitFor({ state: 'hidden' });
    if (SHOTS) await page.screenshot({ path: join(SHOTS, `09-${width}x${height}.png`) });
    assert(
      overflow.length === 0 && navs.length === 1 && navs[0] === expected && fits,
      `9. ${label} ${width}×${height}: ${PAGES.length} pantallas sin desbordamiento, navegación ${expected}, formulario completo a la vista` +
        (overflow.length ? ` — DESBORDA: ${overflow.join(', ')}` : '') +
        (navs[0] !== expected ? ` — navegación visible: ${navs.join(', ')}` : '') +
        (fits ? '' : ` — formulario fuera: ${JSON.stringify({ box, save })}`),
    );
  }

  // ───────────── 10. Instalación PWA ─────────────
  section('10. Requisitos de instalación PWA (comprobación automática)');
  await page.setViewportSize({ width: 412, height: 915 });
  await page.goto(URL);
  await page.getByRole('heading', { level: 1 }).waitFor();
  const cdp = await ctx.newCDPSession(page);
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
  assert(installabilityErrors.length === 0, `10. Android: cumple los criterios de instalación de Chrome${installabilityErrors.length ? `: ${JSON.stringify(installabilityErrors)}` : ''}`);
  const { errors: manifestErrors, data } = await cdp.send('Page.getAppManifest');
  const manifest = JSON.parse(data);
  await cdp.detach();
  assert(
    manifestErrors.length === 0 &&
      manifest.display === 'standalone' &&
      manifest.start_url === '/' &&
      ['192x192', '512x512'].every((s) => manifest.icons.some((i) => i.sizes === s)) &&
      manifest.icons.some((i) => i.purpose === 'maskable'),
    '10. Manifiesto sin errores: standalone, inicio "/", iconos 192 y 512 y versión adaptable (maskable)',
  );
  const ios = await page.evaluate(async () => {
    const meta = (n) => document.querySelector(`meta[name="${n}"]`)?.getAttribute('content');
    const href = document.querySelector('link[rel="apple-touch-icon"]')?.getAttribute('href');
    let size = null;
    if (href) {
      const res = await fetch(href);
      const bmp = await createImageBitmap(await res.blob());
      size = `${bmp.width}x${bmp.height}`;
    }
    return {
      capable: meta('apple-mobile-web-app-capable'),
      title: meta('apple-mobile-web-app-title'),
      viewport: meta('viewport'),
      size,
      controlled: !!navigator.serviceWorker.controller,
      secure: window.isSecureContext,
    };
  });
  assert(
    ios.capable === 'yes' && ios.title === 'Recordatorios' && ios.size === '180x180' && /viewport-fit=cover/.test(ios.viewport),
    '10. iOS: icono de pantalla de inicio 180×180, modo pantalla completa, título y área segura (notch)',
  );
  assert(ios.controlled && ios.secure, '10. Service worker activo en contexto seguro (en Cloudflare Pages: HTTPS)');

  assert(errors.length === 0, `Sin errores en la consola${errors.length ? `:\n${errors.join('\n')}` : ''}`);
  console.log(
    `\nTodas las comprobaciones pasaron (${step}).\n` +
      'Pendiente y manual: instalar en un iPhone (Safari → Compartir → Añadir a pantalla de inicio) y en un\n' +
      'Android (Chrome → Instalar aplicación) con la app ya publicada en HTTPS. Pasos en docs/PRUEBAS.md.',
  );
} catch (err) {
  console.error(`\n${err.message}`);
  if (errors.length) console.error(`Errores del navegador:\n${errors.join('\n')}`);
  process.exitCode = 1;
} finally {
  for (const ctx of contexts) await ctx.close().catch(() => {});
  for (const dir of [profileA, profileB, files]) {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      /* Windows puede retener el perfil unos segundos */
    }
  }
}
