/**
 * Prueba de extremo a extremo de la PWA (Etapa 5) en un navegador real:
 * instalabilidad, caché del service worker, funcionamiento sin conexión y aviso de actualización.
 *
 * Uso:
 *   npm run build && npx vite preview --port 4179 --strictPort   (en otra terminal)
 *   node scripts/e2e-pwa.mjs [carpetaCapturas]
 *
 * Nota: para probar el aviso de actualización, modifica temporalmente dist/sw.js
 * (le añade un comentario) y lo restaura al terminar.
 */
import { chromium } from 'playwright-core';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const URL = process.env.E2E_URL ?? 'http://localhost:4179';
const SHOTS = process.argv[2];
const SW_FILE = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'sw.js');
const CANDIDATES = [
  process.env.BROWSER_PATH,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
].filter(Boolean);
const executablePath = CANDIDATES.find((p) => existsSync(p));
if (!executablePath) throw new Error('No se encontró Edge ni Chrome. Indica BROWSER_PATH.');

const profile = mkdtempSync(join(tmpdir(), 'recordatorios-e2e-pwa-'));
const errors = [];
let step = 0;
let ctx;
let page;
const originalSw = readFileSync(SW_FILE, 'utf8');

function assert(cond, msg) {
  if (!cond) throw new Error(`FALLÓ: ${msg}`);
  console.log(`  ✓ ${++step}. ${msg}`);
}

async function launch(viewport = { width: 390, height: 844 }) {
  const c = await chromium.launchPersistentContext(profile, { executablePath, headless: true, viewport });
  const p = c.pages()[0] ?? (await c.newPage());
  p.on('crash', () => errors.push('el renderizador de la página falló (crash)'));
  p.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  p.on('console', (m) => m.type() === 'error' && !m.text().startsWith('Failed to load resource') && errors.push(`console: ${m.text()}`));
  return { ctx: c, page: p };
}

const item = (p, title) => p.getByRole('button', { name: new RegExp(`^${title}`) });
const shot = async (p, name) => SHOTS && p.screenshot({ path: join(SHOTS, `${name}.png`) });
const controlled = (p) => p.evaluate(() => !!navigator.serviceWorker.controller);

async function createReminder(p, title) {
  await p.getByRole('button', { name: 'Nuevo recordatorio' }).first().click();
  const form = p.getByRole('dialog', { name: 'Nuevo recordatorio' });
  await form.getByLabel('Título').fill(title);
  await p.getByRole('button', { name: 'Guardar' }).click();
  await p.getByText('Recordatorio creado').last().waitFor();
}

try {
  console.log(`Navegador: ${executablePath}\nURL: ${URL}\n`);
  ({ ctx, page } = await launch());

  // ── Primera visita: instala el service worker y precachea ──
  await page.goto(URL);
  await page.getByRole('heading', { level: 1 }).waitFor();
  await page.getByText('Lista para usarse sin conexión').waitFor({ timeout: 15000 });
  assert(true, 'el service worker se instala y avisa de que la app está lista sin conexión');

  const cache = await page.evaluate(async () => {
    const keys = await caches.keys();
    const entries = (await Promise.all(keys.map(async (k) => (await (await caches.open(k)).keys()).map((r) => new window.URL(r.url).pathname)))).flat();
    return entries;
  });
  assert(
    ['/index.html', '/manifest.json', '/icons/pwa-192x192.png'].every((p) => cache.includes(p)) &&
      cache.some((p) => /^\/assets\/index-.*\.js$/.test(p)) &&
      cache.some((p) => /^\/assets\/index-.*\.css$/.test(p)),
    `la caché contiene HTML, JS, CSS, manifiesto e iconos (${cache.length} archivos)`,
  );

  // ── Instalabilidad según el propio navegador ──
  const cdp = await ctx.newCDPSession(page);
  const manifest = await cdp.send('Page.getAppManifest');
  assert(manifest.errors.length === 0, `el manifiesto no tiene errores${manifest.errors.length ? `: ${JSON.stringify(manifest.errors)}` : ''}`);
  const parsed = JSON.parse(manifest.data);
  assert(
    parsed.display === 'standalone' && parsed.icons.some((i) => i.purpose === 'maskable') && parsed.lang === 'es',
    'manifiesto: standalone, idioma español e icono adaptable (maskable)',
  );
  for (const icon of parsed.icons) {
    const res = await page.request.get(`${URL}${icon.src}`);
    if (res.status() !== 200 || res.headers()['content-type'] !== 'image/png') throw new Error(`FALLÓ: icono ${icon.src}`);
  }
  assert(true, 'todos los iconos del manifiesto se sirven como PNG');

  await page.reload();
  await page.getByRole('heading', { level: 1 }).waitFor();
  assert(await controlled(page), 'tras recargar, la página está controlada por el service worker');
  const installability = await cdp.send('Page.getInstallabilityErrors').catch(() => null);
  if (installability) {
    const errs = installability.installabilityErrors.map((e) => e.errorId);
    assert(errs.length === 0, `el navegador considera la app instalable${errs.length ? ` (errores: ${errs.join(', ')})` : ''}`);
  } else {
    console.log('    (este navegador no ofrece Page.getInstallabilityErrors; se omite)');
  }

  // Una sesión CDP propia abierta impide que "sin red" se refleje en navigator.onLine.
  await cdp.detach();

  // ── Sin conexión ──
  await createReminder(page, 'Creado con conexión');
  await ctx.setOffline(true);
  await page.reload();
  await page.getByRole('heading', { level: 1 }).waitFor();
  await page.getByText('Sin conexión. Todo sigue funcionando').waitFor({ timeout: 5000 }).catch(() => {});
  assert(await page.getByText('Sin conexión. Todo sigue funcionando').isVisible(), 'sin red, la app arranca y muestra el aviso de "Sin conexión"');
  assert(await item(page, 'Creado con conexión').isVisible(), 'sin red, los datos siguen disponibles');
  await shot(page, '1-sin-conexion');

  await page.goto(`${URL}/calendario?vista=semana`);
  await page.getByRole('list', { name: 'Días de la semana' }).waitFor();
  assert(true, 'sin red, una dirección interna (/calendario) abre directamente');

  await page.goto(URL);
  await page.getByRole('heading', { level: 1 }).waitFor();
  await createReminder(page, 'Creado sin conexión');
  assert(await item(page, 'Creado sin conexión').isVisible(), 'sin red, se pueden crear recordatorios');

  // Cerrar el navegador por completo y abrirlo de nuevo, todavía sin red.
  await ctx.close();
  ({ ctx, page } = await launch());
  await ctx.setOffline(true);
  await page.goto(URL);
  await page.getByRole('heading', { level: 1 }).waitFor();
  await item(page, 'Creado sin conexión').waitFor();
  assert(
    (await item(page, 'Creado con conexión').count()) === 1,
    'tras cerrar y reabrir el navegador sin red, la app abre con todos los datos',
  );
  await ctx.setOffline(false);

  // ── Atajo del icono instalado ──
  await page.goto(`${URL}/?nuevo=1`);
  await page.getByRole('dialog', { name: 'Nuevo recordatorio' }).waitFor();
  assert(!page.url().includes('nuevo'), 'el atajo "Nuevo recordatorio" (/?nuevo=1) abre el formulario y limpia la dirección');
  await page.keyboard.press('Escape');

  // ── Configuración ──
  await page.goto(`${URL}/configuracion`);
  await page.getByText('Disponible sin conexión').waitFor();
  assert(true, 'Configuración indica que la app está disponible sin conexión');
  await page.getByText('Disponible sin conexión').scrollIntoViewIfNeeded();
  await shot(page, '2-configuracion');

  // ── Nueva versión: aviso, sin recarga automática ──
  await page.goto(URL);
  await page.getByRole('heading', { level: 1 }).waitFor();
  writeFileSync(SW_FILE, `${originalSw}\n// e2e: versión nueva ${Date.now()}\n`);
  await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.update());
  await page.getByText('Hay una versión nueva de la aplicación').waitFor({ timeout: 15000 });
  assert(true, 'al publicar una versión nueva aparece el aviso "Actualizar"');
  await shot(page, '3-actualizacion');
  const before = await page.evaluate(() => navigator.serviceWorker.controller?.scriptURL);
  await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'Actualizar' }).click()]);
  await page.getByRole('heading', { level: 1 }).waitFor();
  const waiting = await page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())?.waiting);
  assert(
    before && !waiting && (await page.getByText('Hay una versión nueva').count()) === 0,
    'al pulsar "Actualizar" se activa la versión nueva y se recarga',
  );
  assert(await item(page, 'Creado sin conexión').isVisible(), 'los datos se conservan tras actualizar');

  await ctx.close();
  assert(errors.length === 0, `sin errores en la consola${errors.length ? `:\n${errors.join('\n')}` : ''}`);
  console.log('\nTodas las comprobaciones pasaron.');
} catch (err) {
  console.error(`\n${err.message}`);
  if (errors.length) console.error(`Errores del navegador:\n${errors.join('\n')}`);
  process.exitCode = 1;
} finally {
  writeFileSync(SW_FILE, originalSw);
  await ctx?.close().catch(() => {});
  try {
    rmSync(profile, { recursive: true, force: true });
  } catch {
    /* Windows puede retener el perfil unos segundos */
  }
}
