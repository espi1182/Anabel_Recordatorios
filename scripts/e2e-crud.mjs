/**
 * Prueba de extremo a extremo del CRUD en un navegador real (Edge o Chrome instalado).
 *
 * Uso:
 *   npm run build && npx vite preview --port 4179 --strictPort   (en otra terminal)
 *   node scripts/e2e-crud.mjs [carpetaCapturas]
 *
 * Variables opcionales: E2E_URL (por defecto http://localhost:4179), BROWSER_PATH.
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

const profile = mkdtempSync(join(tmpdir(), 'recordatorios-e2e-'));
const errors = [];
let step = 0;
let ctx;
let page;

function ok(msg) {
  console.log(`  ✓ ${++step}. ${msg}`);
}
function assert(cond, msg) {
  if (!cond) throw new Error(`FALLÓ: ${msg}`);
  ok(msg);
}

async function launch(viewport = { width: 390, height: 844 }) {
  const ctx = await chromium.launchPersistentContext(profile, { executablePath, headless: true, viewport });
  const page = ctx.pages()[0] ?? (await ctx.newPage());
  page.on('crash', () => errors.push('el renderizador de la página falló (crash)'));
  page.on('close', () => process.env.E2E_DEBUG && console.log('    [página cerrada]'));
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && !m.text().startsWith('Failed to load resource') && errors.push(`console: ${m.text()}`));
  page.on('response', (r) => r.status() >= 400 && !r.url().endsWith('/favicon.ico') && errors.push(`HTTP ${r.status()} ${r.url()}`));
  return { ctx, page };
}

/** Fila de un recordatorio (el botón cuyo nombre accesible empieza por el título). */
const item = (page, title) => page.getByRole('button', { name: new RegExp(`^${title}`) });

const shot = async (page, name) => SHOTS && page.screenshot({ path: join(SHOTS, `${name}.png`) });

try {
  console.log(`Navegador: ${executablePath}\nURL: ${URL}\n`);
  ({ ctx, page } = await launch());
  await page.goto(URL);
  await page.getByRole('heading', { level: 1 }).waitFor();

  // ── Validación ──
  await page.getByRole('button', { name: 'Nuevo recordatorio' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Nuevo recordatorio' });
  await dialog.waitFor();
  await page.getByRole('button', { name: 'Guardar' }).click();
  assert(await dialog.getByText('El título es obligatorio.').isVisible(), 'el formulario exige título');

  // ── Crear ──
  await dialog.getByLabel('Título').fill('Llamar al médico');
  await dialog.getByLabel('Descripción').fill('Pedir cita para revisión anual');
  await dialog.getByRole('button', { name: 'Alta' }).click();
  await dialog.getByLabel('Categoría').selectOption({ label: 'Salud' });
  await shot(page, '1-formulario');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await page.getByText('Recordatorio creado').waitFor();
  assert(await item(page, 'Llamar al médico').isVisible(), 'recordatorio creado y visible en el inicio');

  // Uno de todo el día con fecha pasada, para comprobar "atrasados".
  await page.getByRole('button', { name: 'Nuevo recordatorio' }).first().click();
  await dialog.getByLabel('Título').fill('Pagar factura de luz');
  await dialog.getByLabel('Fecha').fill('2020-01-15');
  await dialog.getByLabel('Todo el día (sin hora concreta)').check();
  await page.getByRole('button', { name: 'Guardar' }).click();
  await page.getByText('Recordatorio creado').last().waitFor();
  await shot(page, '2-inicio');

  // ── Persistencia: cerrar el navegador y volver a abrir ──
  await ctx.close();
  ({ ctx, page } = await launch());
  await page.goto(URL);
  await item(page, 'Llamar al médico').waitFor();
  assert(true, 'tras cerrar y reabrir el navegador, el recordatorio sigue guardado');
  const overdueCard = page.locator('section[aria-label="Resumen"] >> text=Atrasados').locator('..');
  assert((await overdueCard.textContent()).includes('1'), 'contador de atrasados = 1');

  // ── Consultar y editar ──
  await item(page, 'Llamar al médico').click();
  const detail = page.getByRole('dialog', { name: 'Llamar al médico' });
  await detail.waitFor();
  assert(await detail.getByText('Pedir cita para revisión anual').isVisible(), 'el detalle muestra la descripción');
  await page.waitForTimeout(300);
  await shot(page, '3-detalle');
  await detail.getByRole('button', { name: 'Editar' }).click();
  const edit = page.getByRole('dialog', { name: 'Editar recordatorio' });
  await edit.getByLabel('Título').fill('Llamar al médico de cabecera');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await page.getByText('Cambios guardados').waitFor();
  assert(await item(page, 'Llamar al médico de cabecera').isVisible(), 'edición guardada');

  // ── Descartar cambios pide confirmación ──
  await page.getByRole('button', { name: 'Nuevo recordatorio' }).first().click();
  await page.getByRole('dialog', { name: 'Nuevo recordatorio' }).getByLabel('Título').fill('borrador');
  await page.keyboard.press('Escape');
  const discard = page.getByRole('alertdialog', { name: '¿Descartar cambios?' });
  assert(await discard.isVisible(), 'cerrar con cambios sin guardar pide confirmación');
  await discard.getByRole('button', { name: 'Descartar' }).click();

  // ── Aviso de atrasados ──
  await page.getByRole('button', { name: 'Ver atrasados' }).click();
  assert(await item(page, 'Pagar factura de luz').isVisible(), 'el aviso de atrasados muestra el recordatorio vencido');

  // ── Completar y deshacer ──
  await page.getByRole('button', { name: 'Marcar como completado: Pagar factura de luz' }).click();
  await page.getByText('"Pagar factura de luz" completado').waitFor();
  const completedCard = page.locator('section[aria-label="Resumen"] >> text=Completados').locator('..');
  assert((await completedCard.textContent()).includes('1'), 'completar actualiza el contador');
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await page.waitForTimeout(300);
  assert((await completedCard.textContent()).includes('0'), 'deshacer completado restaura el estado');

  // ── Buscar ──
  await page.getByRole('link', { name: 'Recordatorios' }).first().click();
  await page.getByLabel('Buscar recordatorios').fill('MEDICO cabe');
  await page.waitForTimeout(400);
  assert(
    (await item(page, 'Llamar al médico de cabecera').count()) === 1 &&
      (await item(page, 'Pagar factura').count()) === 0,
    'búsqueda sin tildes ni mayúsculas',
  );
  await shot(page, '4-busqueda');
  await page.getByLabel('Borrar búsqueda').click();

  // ── Eliminar y deshacer ──
  await item(page, 'Pagar factura de luz').click();
  await page.getByRole('dialog', { name: 'Pagar factura de luz' }).getByRole('button', { name: 'Eliminar' }).click();
  const confirm = page.getByRole('alertdialog', { name: '¿Eliminar recordatorio?' });
  await shot(page, '5-confirmar-eliminar');
  await confirm.getByRole('button', { name: 'Eliminar' }).click();
  await page.getByText('"Pagar factura de luz" eliminado').waitFor();
  assert((await item(page, 'Pagar factura de luz').count()) === 0, 'eliminado tras confirmar');
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await item(page, 'Pagar factura de luz').waitFor();
  assert(true, 'deshacer eliminación lo recupera');

  // ── Categorías ──
  await page.getByRole('link', { name: 'Configuración' }).first().click();
  await page.getByRole('button', { name: 'Añadir categoría' }).click();
  const catDialog = page.getByRole('dialog', { name: 'Nueva categoría' });
  await catDialog.getByLabel('Nombre').fill('salud');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await catDialog.getByText('Ya existe una categoría con ese nombre.').waitFor({ timeout: 5000 });
  assert(true, 'impide categorías duplicadas');
  await catDialog.getByLabel('Nombre').fill('Viajes');
  await catDialog.getByRole('button', { name: 'Turquesa' }).click();
  await page.getByRole('button', { name: 'Guardar' }).click();
  await page.getByText('Categoría "Viajes" creada').waitFor();
  assert(true, 'categoría creada');
  await shot(page, '6-configuracion');

  // ── Escritorio ──
  await ctx.close();
  ({ ctx, page } = await launch({ width: 1366, height: 850 }));
  await page.goto(URL);
  await item(page, 'Llamar al médico').waitFor();
  await shot(page, '7-escritorio');
  await item(page, 'Llamar al médico').click();
  await page.getByRole('dialog', { name: /Llamar al médico/ }).waitFor();
  await page.waitForTimeout(300);
  await shot(page, '8-escritorio-detalle');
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
