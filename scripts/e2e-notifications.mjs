/**
 * Prueba de extremo a extremo de las notificaciones (Etapa 6) en un navegador real.
 * Tarda ~1-2 minutos: espera a que venza de verdad un recordatorio.
 *
 * Uso:
 *   npm run build && npx vite preview --port 4179 --strictPort   (en otra terminal)
 *   node scripts/e2e-notifications.mjs [carpetaCapturas]
 */
import { chromium } from 'playwright-core';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const URL = process.env.E2E_URL ?? 'http://localhost:4179';
const SHOTS = process.argv[2];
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

const pad = (n) => String(n).padStart(2, '0');
const dateKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const timeKey = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

const profile = mkdtempSync(join(tmpdir(), 'recordatorios-e2e-notif-'));
const errors = [];
let step = 0;
let ctx;
let page;

function assert(cond, msg) {
  if (!cond) throw new Error(`FALLÓ: ${msg}`);
  console.log(`  ✓ ${++step}. ${msg}`);
}

async function launch() {
  const c = await chromium.launchPersistentContext(profile, {
    executablePath,
    headless: true,
    viewport: { width: 390, height: 844 },
    permissions: ['notifications'],
  });
  const p = c.pages()[0] ?? (await c.newPage());
  p.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  p.on('console', (m) => m.type() === 'error' && !m.text().startsWith('Failed to load resource') && errors.push(`console: ${m.text()}`));
  return { ctx: c, page: p };
}

const shot = async (p, name) => SHOTS && p.screenshot({ path: join(SHOTS, `${name}.png`) });
/** Títulos de las notificaciones del sistema mostradas por la app. */
const shownNotifications = (p) =>
  p.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => n.title));

async function createReminder(p, title, date, time) {
  await p.getByRole('button', { name: 'Nuevo recordatorio' }).first().click();
  const form = p.getByRole('dialog', { name: 'Nuevo recordatorio' });
  await form.getByLabel('Título').fill(title);
  await form.getByLabel('Fecha').fill(date);
  await form.getByLabel('Hora', { exact: true }).fill(time);
  await p.getByRole('button', { name: 'Guardar' }).click();
  await p.getByText('Recordatorio creado').last().waitFor();
}

try {
  console.log(`Navegador: ${executablePath}\nURL: ${URL}\n`);
  ({ ctx, page } = await launch());
  await page.goto(URL);
  await page.getByText('Lista para usarse sin conexión').waitFor({ timeout: 15000 });
  await page.reload(); // la página pasa a estar controlada por el service worker

  // ── Activar en Configuración ──
  await page.goto(`${URL}/configuracion`);
  const toggle = page.getByRole('switch', { name: 'Notificaciones del sistema' });
  await toggle.waitFor();
  assert((await toggle.getAttribute('aria-checked')) === 'false', 'las notificaciones empiezan desactivadas');
  assert(
    await page.getByText(/Los avisos llegan mientras la aplicación está abierta/).isVisible(),
    'Configuración explica honestamente cuándo llegan los avisos',
  );
  await toggle.click();
  await page.getByText('Avisos activados').waitFor();
  assert((await toggle.getAttribute('aria-checked')) === 'true', 'activarlas pide permiso y quedan activadas');

  await page.getByRole('button', { name: 'Enviar notificación de prueba' }).click();
  await page.getByText('Notificación de prueba enviada').waitFor();
  await page.waitForTimeout(500);
  assert((await shownNotifications(page)).includes('Notificación de prueba'), 'la notificación de prueba llega al sistema');
  await page.getByText('Cómo funcionan los avisos').scrollIntoViewIfNeeded();
  await shot(page, '1-configuracion');

  // ── Aviso real a su hora ──
  await page.goto(URL);
  await page.getByRole('heading', { level: 1 }).waitFor();
  // Deja margen para crear ambos antes de que cambie el minuto.
  if (new Date().getSeconds() > 45) await page.waitForTimeout((61 - new Date().getSeconds()) * 1000);
  const now = new Date();
  // Un recordatorio para el minuto actual (hora ya pasada al guardarlo): no debe avisar.
  await createReminder(page, 'Recién creado con hora pasada', dateKey(now), timeKey(now));
  // Uno para el minuto siguiente: debe avisar cuando llegue.
  const next = new Date(now.getTime() + 60_000);
  await createReminder(page, 'Pagar el alquiler', dateKey(next), timeKey(next));
  console.log(`    (esperando al aviso de las ${timeKey(next)}…)`);
  const alertToast = page.getByText(`Pagar el alquiler · Ahora (${timeKey(next)})`);
  await alertToast.waitFor({ timeout: 90_000 });
  assert(true, 'a su hora aparece el aviso dentro de la app');
  await shot(page, '2-aviso');
  assert((await shownNotifications(page)).includes('Pagar el alquiler'), 'y la notificación del sistema');
  assert(
    (await page.getByText(/Recién creado con hora pasada ·/).count()) === 0 &&
      !(await shownNotifications(page)).includes('Recién creado con hora pasada'),
    'no avisa de un recordatorio creado después de su hora',
  );

  // ── Abrir desde el aviso ──
  await page.getByRole('button', { name: 'Ver', exact: true }).click();
  await page.getByRole('dialog', { name: 'Pagar el alquiler' }).waitFor();
  assert(true, 'el botón "Ver" del aviso abre el recordatorio');
  await page.keyboard.press('Escape');

  // ── Sin repetir tras recargar ──
  await page.reload();
  await page.getByRole('heading', { level: 1 }).waitFor();
  await page.waitForTimeout(2500);
  assert((await page.getByText('Pagar el alquiler · Ahora').count()) === 0, 'al recargar la página no repite el aviso');

  // ── Abrir desde la notificación (dirección que usa el service worker) ──
  const id = await page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open('recordatorios');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const all = req.result.transaction('reminders').objectStore('reminders').getAll();
          all.onsuccess = () => resolve(all.result.find((r) => r.title === 'Pagar el alquiler').id);
        };
      }),
  );
  await page.goto(`${URL}/?recordatorio=${id}&fecha=${dateKey(next)}`);
  await page.getByRole('dialog', { name: 'Pagar el alquiler' }).waitFor();
  assert(!page.url().includes('recordatorio='), 'tocar la notificación abre el detalle del recordatorio');

  // ── El service worker incluye el manejador de clics ──
  const swHasHandler = await page.evaluate(async () => {
    const res = await fetch('/sw.js');
    return (await res.text()).includes('sw-notifications.js');
  });
  assert(swHasHandler, 'el service worker importa el manejador de clic en notificaciones');

  await ctx.close();
  assert(errors.length === 0, `sin errores en la consola${errors.length ? `:\n${errors.join('\n')}` : ''}`);
  console.log('\nTodas las comprobaciones pasaron.');
} catch (err) {
  console.error(`\n${err.message}`);
  if (errors.length) console.error(`Errores del navegador:\n${errors.join('\n')}`);
  process.exitCode = 1;
} finally {
  await ctx?.close().catch(() => {});
  try {
    rmSync(profile, { recursive: true, force: true });
  } catch {
    /* Windows puede retener el perfil unos segundos */
  }
}
