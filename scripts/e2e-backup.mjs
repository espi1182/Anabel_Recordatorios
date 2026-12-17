/**
 * Prueba de extremo a extremo de las copias de seguridad (Etapa 7) en un navegador real:
 * exportar, validar, detectar duplicados, combinar, deshacer, reemplazar y archivos no válidos.
 *
 * Uso:
 *   npm run build && npx vite preview --port 4179 --strictPort   (en otra terminal)
 *   node scripts/e2e-backup.mjs [carpetaCapturas]
 */
import { chromium } from 'playwright-core';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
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
const addDays = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return dateKey(d);
};

const profile = mkdtempSync(join(tmpdir(), 'recordatorios-e2e-backup-'));
const files = mkdtempSync(join(tmpdir(), 'recordatorios-e2e-backup-files-'));
const errors = [];
let step = 0;
let ctx;
let page;

function assert(cond, msg) {
  if (!cond) throw new Error(`FALLÓ: ${msg}`);
  console.log(`  ✓ ${++step}. ${msg}`);
}

const shot = async (p, name) => SHOTS && p.screenshot({ path: join(SHOTS, `${name}.png`) });

/** Lee una tabla de IndexedDB directamente (sin pasar por la app). */
const readTable = (p, store) =>
  p.evaluate(
    (store) =>
      new Promise((resolve, reject) => {
        const req = indexedDB.open('recordatorios');
        req.onerror = () => reject(req.error);
        req.onsuccess = () => {
          const db = req.result;
          const q = db.transaction(store).objectStore(store).getAll();
          q.onsuccess = () => {
            resolve(q.result);
            db.close();
          };
          q.onerror = () => reject(q.error);
        };
      }),
    store,
  );

async function createReminder(p, { title, date, time, category, repeat }) {
  await p.getByRole('button', { name: 'Nuevo recordatorio' }).first().click();
  const form = p.getByRole('dialog', { name: 'Nuevo recordatorio' });
  await form.getByLabel('Título').fill(title);
  await form.getByLabel('Fecha').fill(date);
  if (time) await form.getByLabel('Hora', { exact: true }).fill(time);
  if (category) await form.getByLabel('Categoría').selectOption({ label: category });
  if (repeat) await form.getByLabel('Repetir').selectOption(repeat);
  await p.getByRole('button', { name: 'Guardar' }).click();
  await form.waitFor({ state: 'hidden' });
}

async function exportFile(p, name) {
  const [download] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Exportar', exact: true }).click()]);
  const path = join(files, name);
  await download.saveAs(path);
  return { path, suggested: download.suggestedFilename(), json: JSON.parse(readFileSync(path, 'utf8')) };
}

const fileInput = (p) => p.getByLabel('Archivo de copia de seguridad');
const importDialog = (p) => p.getByRole('dialog', { name: 'Importar copia de seguridad' });
const errorDialog = (p) => p.getByRole('alertdialog', { name: 'No se pudo importar la copia' });
const upload = (p, name, json) =>
  fileInput(p).setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.from(typeof json === 'string' ? json : JSON.stringify(json)) });

async function reminderTitles(p) {
  return (await readTable(p, 'reminders')).map((r) => r.title).sort();
}

try {
  console.log(`Navegador: ${executablePath}\nURL: ${URL}\n`);
  ctx = await chromium.launchPersistentContext(profile, {
    executablePath,
    headless: true,
    viewport: { width: 390, height: 844 },
    acceptDownloads: true,
  });
  page = ctx.pages()[0] ?? (await ctx.newPage());
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && !m.text().startsWith('Failed to load resource') && errors.push(`console: ${m.text()}`));

  // ── Datos de partida ──
  await page.goto(URL);
  await createReminder(page, { title: 'Dentista', date: addDays(3), time: '10:30', category: 'Salud' });
  await createReminder(page, { title: 'Vitaminas', date: addDays(-2), time: '08:00', repeat: 'daily' });
  await page.getByRole('button', { name: 'Todos', exact: true }).click();
  await page.getByRole('button', { name: 'Marcar como completado: Vitaminas' }).first().click();
  await page.getByText('Recordatorio completado').last().waitFor().catch(() => {});
  await page.waitForFunction(
    () =>
      new Promise((res) => {
        const r = indexedDB.open('recordatorios');
        r.onsuccess = () => {
          const q = r.result.transaction('completedOccurrences').objectStore('completedOccurrences').count();
          q.onsuccess = () => {
            res(q.result === 1);
            r.result.close();
          };
        };
      }),
  );

  await page.goto(`${URL}/configuracion`);
  await page.getByRole('button', { name: '2026-12-31' }).click(); // formato de fecha yyyy-MM-dd
  const section = page.getByRole('heading', { name: 'Copias de seguridad' });
  await section.scrollIntoViewIfNeeded();
  assert(
    (await page.getByTestId('last-backup').textContent()).includes('Aún no has hecho ninguna copia'),
    'Configuración muestra que aún no hay ninguna copia',
  );
  await shot(page, '01-seccion-copias');

  // ── Exportar ──
  const original = await exportFile(page, 'original.json');
  const j = original.json;
  assert(/^recordatorios-copia-\d{4}-\d{2}-\d{2}-\d{4}\.json$/.test(original.suggested), `Descarga con nombre fechado (${original.suggested})`);
  assert(j.app === 'recordatorios' && j.formatVersion === 1 && j.schemaVersion === 1 && typeof j.appVersion === 'string', 'El archivo lleva identificador, versión del formato, del esquema y de la app');
  assert(
    j.counts.reminders === 2 && j.counts.categories === 5 && j.counts.completedOccurrences === 1 && j.data.reminders.length === 2,
    `Totales correctos (${JSON.stringify(j.counts)})`,
  );
  assert(j.data.reminders.every((r) => !('searchTokens' in r)), 'No exporta el índice interno de búsqueda');
  assert(j.data.settings.some((s) => s.key === 'dateFormat' && s.value === 'yyyy-MM-dd'), 'Incluye los ajustes');
  assert((await page.getByTestId('last-backup').textContent()).startsWith('Última copia:'), 'Se muestra la fecha de la última copia');

  // ── Importar la misma copia: todo duplicado ──
  await upload(page, 'original.json', j);
  await importDialog(page).waitFor();
  await importDialog(page).getByText('no hay nada que importar').waitFor();
  assert(
    (await importDialog(page).getByText('Recordatorios: 2 ya estaban').count()) === 1 &&
      (await page.getByRole('button', { name: 'Combinar datos' }).isDisabled()),
    'Importar la misma copia detecta los 2 duplicados y no deja combinar',
  );
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await importDialog(page).waitFor({ state: 'hidden' });

  // ── Combinar con datos nuevos y duplicados por contenido ──
  await page.goto(URL);
  await createReminder(page, { title: 'Mío', date: addDays(5) });
  await page.goto(`${URL}/configuracion`);
  await page.getByRole('button', { name: '31/12/2026' }).click(); // cambio local de ajuste

  const other = structuredClone(j);
  const dentist = other.data.reminders.find((r) => r.title === 'Dentista');
  other.data.reminders.push(
    { ...dentist, id: 'otro-dispositivo-1', title: 'dentista' }, // mismo contenido, otro id
    { ...dentist, id: 'otro-dispositivo-2', title: 'Desde otro dispositivo', categoryId: null },
  );
  other.counts.reminders = other.data.reminders.length;
  await upload(page, 'otro.json', other);
  await importDialog(page).waitFor();
  await importDialog(page).getByText('Recordatorios: 1 nuevo · 3 ya estaban').waitFor();
  assert(true, 'Vista previa al combinar: 1 nuevo y 3 duplicados (2 por id, 1 por contenido)');
  await shot(page, '02-importar-combinar');
  await page.getByRole('button', { name: 'Combinar datos' }).click();
  await page.getByText('Copia combinada: 1 recordatorio nuevo').waitFor();
  let titles = await reminderTitles(page);
  assert(
    JSON.stringify(titles) === JSON.stringify(['Dentista', 'Desde otro dispositivo', 'Mío', 'Vitaminas']),
    `Tras combinar: ${titles.join(', ')}`,
  );
  const settings = await readTable(page, 'settings');
  assert(settings.find((s) => s.key === 'dateFormat')?.value === 'dd/MM/yyyy', 'Al combinar se mantienen los ajustes del dispositivo');

  // ── Deshacer ──
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await page.getByText('Importación deshecha').waitFor();
  titles = await reminderTitles(page);
  assert(JSON.stringify(titles) === JSON.stringify(['Dentista', 'Mío', 'Vitaminas']), 'Deshacer devuelve los datos al estado anterior');

  // ── Archivos no válidos ──
  await upload(page, 'roto.json', '{"app":"recordatorios", "data": [');
  await errorDialog(page).getByText('no es un JSON válido').waitFor();
  assert(true, 'Un JSON dañado se rechaza con un mensaje claro');
  await page.getByRole('button', { name: 'Entendido' }).click();

  await upload(page, 'otra-app.json', { foo: 1 });
  await errorDialog(page).getByText('no es una copia de seguridad de Recordatorios').waitFor();
  assert(true, 'Un JSON de otra aplicación se rechaza');
  await page.getByRole('button', { name: 'Entendido' }).click();

  const bad = structuredClone(j);
  bad.data.reminders.find((r) => r.title === 'Dentista').date = '2026-02-30';
  await upload(page, 'malo.json', bad);
  await errorDialog(page).getByText(/«Dentista»\): Indica una fecha válida/).waitFor();
  await shot(page, '03-archivo-no-valido');
  assert(true, 'Un registro no válido se rechaza indicando cuál y por qué');
  await page.getByRole('button', { name: 'Entendido' }).click();

  const truncated = structuredClone(j);
  truncated.data.reminders.pop();
  await upload(page, 'truncado.json', truncated);
  await errorDialog(page).getByText(/incompleto o se modificó/).waitFor();
  assert(true, 'Un archivo truncado (totales que no cuadran) se rechaza');
  await page.getByRole('button', { name: 'Entendido' }).click();

  const newer = { ...j, formatVersion: 99 };
  await upload(page, 'futuro.json', newer);
  await errorDialog(page).getByText(/versión más reciente/).waitFor();
  assert(true, 'Una copia de un formato más reciente pide actualizar la app');
  await page.getByRole('button', { name: 'Entendido' }).click();
  titles = await reminderTitles(page);
  assert(titles.length === 3, 'Ningún archivo rechazado modificó los datos');

  // ── Reemplazar ──
  await upload(page, 'original.json', j);
  await importDialog(page).waitFor();
  await importDialog(page).getByRole('button', { name: 'Reemplazar todo' }).click();
  await importDialog(page).getByText('Se borrarán 3 recordatorios').waitFor();
  const replaceBtn = page.getByRole('button', { name: 'Reemplazar datos' });
  assert(await replaceBtn.isDisabled(), 'Reemplazar exige escribir la palabra de confirmación');
  await importDialog(page).getByLabel('Escribe REEMPLAZAR para confirmar').fill('reemplazar');
  await shot(page, '04-importar-reemplazar');
  const [safety] = await Promise.all([page.waitForEvent('download'), replaceBtn.click()]);
  assert(/antes-de-importar/.test(safety.suggestedFilename()), `Descarga la copia de seguridad previa (${safety.suggestedFilename()})`);
  const safetyPath = join(files, 'previa.json');
  await safety.saveAs(safetyPath);
  const safetyJson = JSON.parse(readFileSync(safetyPath, 'utf8'));
  assert(safetyJson.data.reminders.some((r) => r.title === 'Mío'), 'La copia previa contiene los datos que se iban a borrar');
  await page.getByText('Datos reemplazados: 2 recordatorios').waitFor();
  titles = await reminderTitles(page);
  assert(JSON.stringify(titles) === JSON.stringify(['Dentista', 'Vitaminas']), 'Tras reemplazar quedan exactamente los datos de la copia');
  const occ = await readTable(page, 'completedOccurrences');
  const rem = await readTable(page, 'reminders');
  assert(occ.length === 1 && rem.every((r) => Array.isArray(r.searchTokens) && r.searchTokens.length > 0), 'Historial restaurado e índice de búsqueda reconstruido');
  assert(
    (await page.getByRole('button', { name: '2026-12-31' }).getAttribute('aria-pressed')) === 'true',
    'Al reemplazar se aplican los ajustes de la copia (formato de fecha)',
  );

  // La búsqueda funciona sobre los datos importados.
  await page.goto(`${URL}/recordatorios`);
  await page.getByRole('searchbox').fill('denti');
  await page.getByText('Dentista').first().waitFor();
  assert(true, 'La búsqueda encuentra los recordatorios importados');

  // ── Sin conexión ──
  await page.goto(`${URL}/configuracion`);
  await page.getByText('Lista para usarse sin conexión').waitFor({ timeout: 15000 }).catch(() => {});
  await ctx.setOffline(true);
  const offline = await exportFile(page, 'offline.json');
  assert(offline.json.counts.reminders === 2, 'Exportar funciona sin conexión (todo ocurre en el dispositivo)');
  await ctx.setOffline(false);

  assert(errors.length === 0, `Sin errores en la consola${errors.length ? `:\n${errors.join('\n')}` : ''}`);
  console.log(`\nTodo correcto (${step} comprobaciones).`);
} catch (err) {
  console.error(`\n${err.message}`);
  if (SHOTS) await page?.screenshot({ path: join(SHOTS, 'fallo.png') }).catch(() => {});
  if (errors.length) console.error(`Errores del navegador:\n${errors.join('\n')}`);
  process.exitCode = 1;
} finally {
  await ctx?.close().catch(() => {});
  for (const dir of [profile, files]) {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      /* Windows puede retener el perfil unos segundos */
    }
  }
}
