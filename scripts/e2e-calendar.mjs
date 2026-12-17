/**
 * Prueba de extremo a extremo del calendario y las repeticiones (Etapa 4),
 * en un navegador real (Edge o Chrome instalado).
 *
 * Uso:
 *   npm run build && npx vite preview --port 4179 --strictPort   (en otra terminal)
 *   node scripts/e2e-calendar.mjs [carpetaCapturas]
 *
 * Las fechas se calculan a partir de hoy, así que la prueba vale cualquier día.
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

const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const pad = (n) => String(n).padStart(2, '0');
const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const plusDays = (n) => {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + n);
  return d;
};

const profile = mkdtempSync(join(tmpdir(), 'recordatorios-e2e-cal-'));
const errors = [];
let step = 0;
let ctx;
let page;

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
  p.on('response', (r) => r.status() >= 400 && !r.url().endsWith('/favicon.ico') && errors.push(`HTTP ${r.status()} ${r.url()}`));
  return { ctx: c, page: p };
}

const item = (p, title) => p.getByRole('button', { name: new RegExp(`^${title}`) });
const shot = async (p, name) => SHOTS && p.screenshot({ path: join(SHOTS, `${name}.png`) });
const dayView = (p, dateKey) => p.goto(`${URL}/calendario?vista=dia&fecha=${dateKey}`);

// Serie de prueba: semanal desde mañana, el día de mañana y dos días después, 4 veces.
const tomorrow = plusDays(1);
const second = plusDays(3);
const days = new Set([tomorrow.getDay(), second.getDay()]);
const expected = [];
for (let i = 1; expected.length < 4; i++) if (days.has(plusDays(i).getDay())) expected.push(key(plusDays(i)));
const afterLast = []; // fechas del mismo patrón que ya no deben aparecer
for (let i = 1; afterLast.length < 2; i++) {
  const d = plusDays(i);
  if (days.has(d.getDay()) && key(d) > expected[3]) afterLast.push(key(d));
}

try {
  console.log(`Navegador: ${executablePath}\nURL: ${URL}\nSerie esperada: ${expected.join(', ')}\n`);
  ({ ctx, page } = await launch());

  // ── Vista mensual y teclado ──
  await page.goto(`${URL}/calendario`);
  const todayCell = page.locator(`[data-date="${key(plusDays(0))}"]`);
  await todayCell.waitFor();
  assert((await todayCell.getAttribute('aria-current')) === 'date', 'la vista mensual marca el día de hoy');
  await todayCell.focus();
  await page.keyboard.press('ArrowRight');
  await page.waitForURL(new RegExp(`fecha=${key(tomorrow)}`));
  const focused = await page
    .waitForFunction((k) => document.activeElement?.getAttribute('data-date') === k, key(tomorrow), { timeout: 3000 })
    .then(() => true, () => false);
  assert(focused, 'las flechas del teclado mueven la selección y el foco al día siguiente');

  // ── Crear desde una fecha del calendario, con repetición ──
  await page.locator('section[aria-labelledby="agenda-dia"]').getByRole('button', { name: /^Nuevo/ }).click();
  const form = page.getByRole('dialog', { name: 'Nuevo recordatorio' });
  await form.waitFor();
  assert((await form.getByLabel('Fecha').inputValue()) === key(tomorrow), 'el formulario llega con la fecha elegida en el calendario');
  await form.getByLabel('Título').fill('Clase de yoga');
  await form.getByLabel('Repetir').selectOption('weekly');
  assert(
    (await form.getByRole('button', { name: WEEKDAYS[tomorrow.getDay()], exact: true }).getAttribute('aria-pressed')) === 'true',
    'al elegir "Cada semana" se marca el día de la semana de la fecha',
  );
  await form.getByRole('button', { name: WEEKDAYS[second.getDay()], exact: true }).click();
  await form.getByRole('button', { name: 'Tras N veces' }).click();
  await form.getByLabel('Después de').fill('4');
  const preview = await form.getByText(/Primeras fechas/).textContent();
  assert(preview.includes('4 veces'), `vista previa de la regla: "${preview}"`);
  assert((await form.getByLabel('Empieza el').count()) === 1, 'con repetición, la fecha pasa a ser "Empieza el"');
  await shot(page, '1-formulario-repeticion');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await page.getByText('Recordatorio creado').waitFor();

  // ── Cada ocurrencia aparece en su día, y solo esas ──
  for (const k of expected) {
    await dayView(page, k);
    await page.getByRole('heading', { name: /de \d{4}$/ }).first().waitFor();
    if ((await item(page, 'Clase de yoga').count()) !== 1) throw new Error(`FALLÓ: falta la ocurrencia del ${k}`);
  }
  assert(true, `las 4 ocurrencias aparecen en la vista diaria (${expected.join(', ')})`);
  for (const k of afterLast) {
    await dayView(page, k);
    await page.getByRole('heading', { name: /de \d{4}$/ }).first().waitFor();
    if ((await item(page, 'Clase de yoga').count()) !== 0) throw new Error(`FALLÓ: ocurrencia de más el ${k}`);
  }
  assert(true, 'no hay ocurrencias después de la 4.ª (respeta "Tras N veces")');

  // ── Indicadores del mes ──
  await page.goto(`${URL}/calendario?fecha=${expected[0]}`);
  const cell = page.locator(`[data-date="${expected[0]}"]`);
  await cell.waitFor();
  assert((await cell.getAttribute('aria-label')).includes('1 recordatorio'), 'la celda del mes indica la actividad del día');
  await shot(page, '2-mes-movil');

  // ── Completar una ocurrencia ──
  await dayView(page, expected[0]);
  await page.getByRole('button', { name: 'Marcar como completado: Clase de yoga' }).click();
  await page.getByText(/"Clase de yoga" completado/).waitFor();
  assert(
    (await page.getByRole('button', { name: 'Marcar como pendiente: Clase de yoga' }).count()) === 1,
    'se completa solo esa ocurrencia',
  );
  await dayView(page, expected[1]);
  await item(page, 'Clase de yoga').waitFor();
  assert(
    (await page.getByRole('button', { name: 'Marcar como completado: Clase de yoga' }).count()) === 1,
    'la siguiente ocurrencia sigue pendiente',
  );

  // ── Detalle: historial y regla ──
  await item(page, 'Clase de yoga').click();
  const detail = page.getByRole('dialog', { name: 'Clase de yoga' });
  await detail.waitFor();
  assert(await detail.getByText('1 ocurrencia completada').isVisible(), 'el detalle muestra el historial de ocurrencias completadas');
  assert(await detail.getByText(/^Cada semana .*, 4 veces$/).isVisible(), 'el detalle describe la regla de repetición');
  await page.waitForTimeout(300);
  await shot(page, '3-detalle-serie');

  // ── Editar edita la serie (fecha de inicio, no la de la ocurrencia) ──
  await detail.getByRole('button', { name: 'Editar' }).click();
  const edit = page.getByRole('dialog', { name: 'Editar recordatorio' });
  await edit.waitFor();
  assert((await edit.getByLabel('Empieza el').inputValue()) === key(tomorrow), 'editar abre la serie con su fecha de inicio');
  await page.getByRole('button', { name: 'Cancelar' }).click();

  // ── Inicio: la serie aparece una vez, con su ocurrencia actual ──
  await page.goto(URL);
  await page.getByRole('heading', { level: 1 }).waitFor();
  await page.getByRole('button', { name: 'Todos', exact: true }).click();
  assert((await item(page, 'Clase de yoga').count()) === 1, 'en el inicio la serie aparece una sola vez (sin duplicados)');

  // ── Serie diaria empezada hace 5 días: solo cuenta 1 atrasado ──
  await page.getByRole('button', { name: 'Nuevo recordatorio' }).first().click();
  await form.getByLabel('Título').fill('Tomar vitaminas');
  await form.getByLabel('Fecha').fill(key(plusDays(-5)));
  await form.getByLabel('Todo el día (sin hora concreta)').check();
  await form.getByLabel('Repetir').selectOption('daily');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await page.getByText('Recordatorio creado').last().waitFor();
  const overdueCard = page.locator('section[aria-label="Resumen"] >> text=Atrasados').locator('..');
  await page.waitForTimeout(300);
  assert((await overdueCard.textContent()).replace(/\D/g, '') === '1', 'una serie diaria sin completar cuenta como 1 atrasado, no 5');
  await page.getByRole('button', { name: 'Marcar como completado: Tomar vitaminas' }).first().click();
  await page.getByText(/"Tomar vitaminas" completado \(ayer\)/).waitFor();
  await page.waitForTimeout(300);
  assert((await overdueCard.textContent()).replace(/\D/g, '') === '0', 'al completar la atrasada pasa a la de hoy');

  // ── Vista semanal: crear desde un día ──
  await page.goto(`${URL}/calendario?vista=semana`);
  const weekDays = page.getByRole('list', { name: 'Días de la semana' }).locator(':scope > li');
  await weekDays.first().waitFor();
  assert((await weekDays.count()) === 7, 'la vista semanal muestra 7 días');
  await shot(page, '4-semana-movil');
  const lastDay = page.getByRole('button', { name: /^Nuevo recordatorio el / }).last();
  await lastDay.click();
  await form.waitFor();
  const prefilled = await form.getByLabel('Fecha').inputValue();
  assert(new Date(`${prefilled}T12:00`).getDay() === 0, 'el "+" de un día de la semana crea en esa fecha (domingo)');
  await page.keyboard.press('Escape');

  // ── Escritorio ──
  await ctx.close();
  ({ ctx, page } = await launch({ width: 1366, height: 900 }));
  await page.goto(`${URL}/calendario?fecha=${expected[0]}`);
  await page.locator(`[data-date="${expected[0]}"]`).waitFor();
  await page.waitForTimeout(300);
  await shot(page, '5-mes-escritorio');
  await page.goto(`${URL}/calendario?vista=semana&fecha=${expected[0]}`);
  await page.waitForTimeout(300);
  await shot(page, '6-semana-escritorio');

  // ── Eliminar la serie ──
  await dayView(page, expected[1]);
  await item(page, 'Clase de yoga').click();
  await page.getByRole('dialog', { name: 'Clase de yoga' }).getByRole('button', { name: 'Eliminar' }).click();
  const confirm = page.getByRole('alertdialog', { name: '¿Eliminar recordatorio?' });
  assert(await confirm.getByText(/historial de ocurrencias/).isVisible(), 'eliminar una serie avisa de que se borra su historial');
  await confirm.getByRole('button', { name: 'Eliminar' }).click();
  await page.getByText('"Clase de yoga" eliminado').waitFor();
  assert((await item(page, 'Clase de yoga').count()) === 0, 'serie eliminada');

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
