/**
 * Compatibilidad multinavegador:
 *
 *  A. Flujo completo en los tres motores: Chromium (Edge), Firefox (Gecko) y WebKit (el de Safari).
 *     Crear, editar, completar, repetir, calendario, búsqueda, copia de seguridad, sin conexión,
 *     tamaños de pantalla y detección de capacidades.
 *  B. Instrucciones de instalación y de notificaciones adaptadas a cada sistema y navegador
 *     (iPhone con Safari y con Chrome, Android con Chrome y Firefox, Firefox/Edge/Safari de escritorio).
 *  C. Sin APIs: se eliminan IndexedDB, service worker, notificaciones, almacenamiento persistente,
 *     compartir, <dialog> modal y crypto.randomUUID. La app no se bloquea y usa sus alternativas.
 *
 * Requiere los navegadores de Playwright: npx playwright-core install firefox webkit
 *
 * Uso:
 *   npm run build && npx vite preview --port 4179 --strictPort   (o: npx wrangler pages dev dist)
 *   node scripts/e2e-browsers.mjs [carpetaCapturas]
 */
import { chromium, firefox, webkit, devices } from 'playwright-core';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const URL = process.env.E2E_URL ?? 'http://localhost:4179';
const SHOTS = process.argv[2];
const EDGE = [
  process.env.BROWSER_PATH,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
]
  .filter(Boolean)
  .find((p) => existsSync(p));

const pad = (n) => String(n).padStart(2, '0');
const addDays = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const files = mkdtempSync(join(tmpdir(), 'recordatorios-browsers-'));
const browsers = new Set();
let step = 0;
let currentErrors = [];

function assert(cond, msg) {
  if (!cond) throw new Error(`FALLÓ: ${msg}`);
  step++;
  console.log(`  ✓ ${msg}`);
}
// Al capturar, Playwright inyecta un <style> (cursor, barras de desplazamiento) que la CSP estricta bloquea
// en WebKit. Ese aviso se ignora SOLO durante la captura: sin capturas, la app no produce ninguno.
let inShot = false;
const shot = async (p, n) => {
  if (!SHOTS) return;
  inShot = true;
  try {
    await p.screenshot({ path: join(SHOTS, `${n}.png`), caret: 'initial' });
    await p.waitForTimeout(100);
  } finally {
    inShot = false;
  }
};
let lastPage;

const ENGINES = {
  chromium: { type: chromium, name: 'Chromium (Edge)', launch: { executablePath: EDGE } },
  firefox: { type: firefox, name: 'Firefox', launch: {} },
  webkit: { type: webkit, name: 'WebKit (Safari)', launch: {} },
};

/** Motores cuyo ejecutable existe (el antivirus puede bloquear alguno). */
const available = (engine) => {
  const e = ENGINES[engine];
  const path = e.launch.executablePath ?? e.type.executablePath();
  return Boolean(path) && existsSync(path);
};
const skipped = [];
function skip(what, engine) {
  skipped.push(`${what} (${ENGINES[engine].name}: el navegador de pruebas no está instalado o está bloqueado)`);
  console.log(`  – NO PROBADO: ${what}`);
}

async function open(engine, contextOptions = {}, initScript) {
  const e = ENGINES[engine];
  const browser = await e.type.launch({ headless: true, ...e.launch });
  browsers.add(browser);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, acceptDownloads: true, ...contextOptions });
  if (initScript) await ctx.addInitScript(initScript);
  const page = await ctx.newPage();
  lastPage = page;
  currentErrors = [];
  page.on('pageerror', (err) => currentErrors.push(`pageerror: ${err.message}`));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const t = m.text();
    if (/Failed to load resource|ERR_INTERNET_DISCONNECTED|NetworkError|sw\.js/.test(t)) return;
    if (inShot && /Refused to apply a stylesheet/.test(t)) return;
    currentErrors.push(`console: ${t}`);
  });
  return { browser, ctx, page };
}

async function closeBrowser(browser) {
  browsers.delete(browser);
  await browser.close();
}

const item = (page, title) => page.getByRole('button', { name: new RegExp(`^${title.replace(/[()]/g, '\\$&')}`) });
/** Espera (hasta 5 s) a que el elemento sea visible. */
const visible = (locator) => locator.first().waitFor({ timeout: 5000 }).then(() => true, () => false);
const h1 = (page) => page.getByRole('heading', { level: 1 }).waitFor();

async function createReminder(page, { title, date, time, repeat }) {
  await page.getByRole('button', { name: 'Nuevo recordatorio' }).first().click();
  const form = page.getByRole('dialog', { name: 'Nuevo recordatorio' });
  await form.getByLabel('Título').fill(title);
  await form.getByLabel('Fecha').fill(date);
  if (time) await form.getByLabel('Hora', { exact: true }).fill(time);
  else await form.getByLabel('Todo el día (sin hora concreta)').check();
  if (repeat) await form.getByLabel('Repetir').selectOption(repeat);
  await page.getByRole('button', { name: 'Guardar' }).click();
  await form.waitFor({ state: 'hidden' });
}

async function noOverflow(page, paths) {
  const bad = [];
  for (const path of paths) {
    await page.goto(`${URL}${path}`);
    await h1(page);
    await page.waitForTimeout(150);
    const o = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (o > 1) bad.push(`${path} +${o}px`);
  }
  return bad;
}

async function swReady(page) {
  return page.evaluate(
    () =>
      'serviceWorker' in navigator &&
      Promise.race([navigator.serviceWorker.ready.then(() => true), new Promise((r) => setTimeout(() => r(false), 15000))]),
  );
}

/** Texto de una fila de "Compatibilidad de este navegador". */
const capability = (page, label) =>
  page.getByRole('list', { name: 'Funciones de este navegador' }).getByRole('listitem').filter({ hasText: new RegExp(`^${label}`) }).innerText();

async function settingsText(page) {
  await page.goto(`${URL}/configuracion`);
  await h1(page);
  await page.waitForTimeout(300);
  return page.locator('main').innerText();
}

// ─────────────────────────── A. Tres motores ───────────────────────────

async function fullFlow(engine) {
  const e = ENGINES[engine];
  console.log(`\nA. ${e.name}`);
  const { browser, ctx, page } = await open(engine);
  const version = browser.version();

  await page.goto(URL);
  await h1(page);
  const sw = await swReady(page);
  assert(true, `${e.name} ${version}: la app carga${sw ? ' y el service worker queda activo' : ' (este navegador de pruebas no tiene service worker)'}`);

  await createReminder(page, { title: 'Revisión del coche', date: addDays(2), time: '11:45' });
  await createReminder(page, { title: 'Regar plantas', date: addDays(-1), repeat: 'daily' });
  await page.goto(`${URL}/recordatorios`);
  await h1(page);
  assert((await visible(item(page, 'Revisión del coche'))) && (await visible(item(page, 'Regar plantas'))), 'Crear (con hora y repetitivo)');

  await item(page, 'Revisión del coche').click();
  await page.getByRole('dialog', { name: 'Revisión del coche' }).getByRole('button', { name: 'Editar' }).click();
  const edit = page.getByRole('dialog', { name: 'Editar recordatorio' });
  await edit.getByLabel('Título').fill('Revisión del coche (ITV)');
  await edit.getByRole('group', { name: 'Prioridad' }).getByRole('button', { name: 'Alta' }).click();
  await page.getByRole('button', { name: 'Guardar' }).click();
  await page.getByText('Cambios guardados').waitFor();
  assert(await visible(item(page, 'Revisión del coche (ITV)')), 'Editar');

  await page.getByRole('button', { name: 'Marcar como completado: Regar plantas' }).first().click();
  await page.getByText(/"Regar plantas" completado/).waitFor();
  assert(true, 'Completar una ocurrencia de una serie');

  await page.getByRole('searchbox').fill('itv');
  await page.waitForTimeout(400);
  assert((await visible(item(page, 'Revisión del coche (ITV)'))) && (await item(page, 'Regar plantas').count()) === 0, 'Buscar');

  await page.goto(`${URL}/calendario`);
  await h1(page);
  await page.getByRole('heading', { name: /de \d{4}$/ }).first().waitFor();
  await page.goto(`${URL}/calendario?vista=semana`);
  await page.getByRole('list', { name: 'Días de la semana' }).waitFor();
  await page.goto(`${URL}/calendario?vista=dia&fecha=${addDays(2)}`);
  await page.getByText('Revisión del coche (ITV)').first().waitFor();
  assert(true, 'Calendario: mes, semana y día');

  const text = await settingsText(page);
  const expectedName = { chromium: 'Edge', firefox: 'Firefox', webkit: 'Safari' }[engine];
  assert(text.includes(`Navegador detectado: ${expectedName}`), `Detecta el navegador (${text.match(/Navegador detectado: ([^.]+)/)?.[1]})`);
  const db = await capability(page, 'Guardar datos en el dispositivo');
  const offline = await capability(page, 'Uso sin conexión');
  assert(
    db.includes('IndexedDB') && offline.includes(sw ? 'Disponible' : 'No disponible'),
    `Detección de capacidades coherente con el navegador (${db.split('\n').pop()} · ${offline.split('\n').pop()})`,
  );
  await page.getByRole('heading', { name: 'Compatibilidad de este navegador' }).scrollIntoViewIfNeeded();
  await shot(page, `A-${engine}-compatibilidad`);

  // Copia de seguridad: exportar y volver a importar (todo duplicado).
  await page.getByRole('heading', { name: 'Copias de seguridad' }).scrollIntoViewIfNeeded();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exportar', exact: true }).click()]);
  const path = join(files, `${engine}.json`);
  await download.saveAs(path);
  const json = JSON.parse(readFileSync(path, 'utf8'));
  await page.getByLabel('Archivo de copia de seguridad').setInputFiles(path);
  await page.getByRole('dialog', { name: 'Importar copia de seguridad' }).getByText('no hay nada que importar').waitFor();
  await page.getByRole('button', { name: 'Cancelar' }).click();
  assert(json.counts.reminders === 2 && json.counts.completedOccurrences === 1, 'Exportar e importar copia de seguridad');

  const narrow = await noOverflow(page, ['/', '/calendario', '/recordatorios', '/configuracion']);
  await page.setViewportSize({ width: 1280, height: 800 });
  const wide = await noOverflow(page, ['/', '/calendario', '/recordatorios', '/configuracion']);
  await shot(page, `A-${engine}-escritorio`);
  assert(narrow.length + wide.length === 0, `Móvil (390) y escritorio (1280) sin desbordamiento ${[...narrow, ...wide].join(', ')}`);

  if (sw) {
    await page.goto(URL);
    await h1(page);
    await ctx.setOffline(true);
    await page.reload();
    await h1(page);
    await page.goto(`${URL}/recordatorios`);
    await h1(page);
    assert(await visible(item(page, 'Revisión del coche (ITV)')), 'Sin conexión: abre y muestra los datos');
    await ctx.setOffline(false);
  }

  assert(currentErrors.length === 0, `Sin errores en la consola${currentErrors.length ? `:\n${currentErrors.join('\n')}` : ''}`);
  await closeBrowser(browser);
  return { engine, version, sw };
}

// ─────────────────────────── B. Instalación y avisos por plataforma ───────────────────────────

const UA = {
  iosChrome:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.6478.54 Mobile/15E148 Safari/604.1',
  androidFirefox: 'Mozilla/5.0 (Android 14; Mobile; rv:127.0) Gecko/127.0 Firefox/127.0',
  windowsFirefox: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:127.0) Gecko/20100101 Firefox/127.0',
  macSafari:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
};

async function platformCase(label, engine, contextOptions, checks, shotName) {
  // Las instrucciones dependen solo de la identificación del navegador: si falta el motor,
  // se comprueba con otro motor que se presenta con la misma identificación.
  if (!available(engine)) {
    if (!contextOptions.userAgent) return skip(label, engine);
    label += ` [motor ${ENGINES.chromium.name} con identificación de ${ENGINES[engine].name}]`;
    engine = 'chromium';
  }
  const { browser, page } = await open(engine, contextOptions);
  await page.goto(URL);
  await h1(page);
  const text = await settingsText(page);
  if (shotName) {
    await page.getByRole('heading', { name: 'Instalación y uso sin conexión' }).scrollIntoViewIfNeeded();
    await shot(page, shotName);
  }
  const missing = checks.filter((c) => !text.includes(c));
  assert(missing.length === 0 && currentErrors.length === 0, `${label}${missing.length ? ` — falta: ${missing.join(' | ')}` : ''}${currentErrors.join('\n')}`);
  await closeBrowser(browser);
}

async function platforms() {
  console.log('\nB. Instalación y notificaciones según sistema y navegador');
  const iphone = devices['iPhone 15'] ?? devices['iPhone 13'];
  await platformCase(
    'iPhone con Safari: pasos "Compartir → Añadir a pantalla de inicio"; notificaciones solo instalada',
    'webkit',
    iphone,
    ['Navegador detectado: Safari en iPhone/iPad', 'Instalar en iPhone o iPad', 'Añadir a pantalla de inicio', 'requieren instalar la app', 'Estás usando la app en el navegador', '7 días sin abrir esta web'],
    'B-iphone-safari',
  );
  await platformCase('iPhone con Chrome: desde el menú Compartir o, si no aparece, en Safari', 'webkit', { ...iphone, userAgent: UA.iosChrome }, [
    'Chrome en iPhone/iPad',
    'abre esta página en Safari',
  ]);
  const pixel = devices['Pixel 7'] ?? devices['Pixel 5'];
  await platformCase('Android con Chrome: botón "Instalar aplicación" o instrucciones del menú', 'chromium', pixel, ['Chrome en Android', 'Instalar aplicación']);
  await platformCase('Android con Firefox: menú de Firefox → Instalar', 'firefox', { userAgent: UA.androidFirefox, viewport: { width: 412, height: 915 } }, [
    'Firefox en Android',
    'Abre el menú de Firefox',
  ]);
  await platformCase(
    'Firefox de escritorio: explica que no instala y que funciona como sitio web',
    'firefox',
    { userAgent: UA.windowsFirefox, viewport: { width: 1280, height: 800 } },
    ['Firefox no permite instalar aplicaciones web en el escritorio', 'como sitio web funciona igual', 'Este navegador no permite instalar la app: haz copias de seguridad periódicas'],
    'B-firefox-escritorio',
  );
  await platformCase('Safari en macOS: Archivo → Añadir al Dock', 'webkit', { userAgent: UA.macSafari, viewport: { width: 1280, height: 800 } }, [
    'Safari en macOS',
    'Añadir al Dock',
  ]);
  await platformCase('Edge de escritorio: instalar desde la barra de direcciones o el menú', 'chromium', { viewport: { width: 1280, height: 800 } }, [
    'Edge en Windows',
    'Instalar',
    'usas una ventana privada',
  ]);
}

// ─────────────────────────── B2. Aviso del modo navegador ───────────────────────────

const notice = (page) => page.getByRole('complementary', { name: 'Aviso: uso en el navegador' });

async function browserModeNotice() {
  console.log('\nB2. Aviso del modo navegador (sin instalar)');
  const engine = 'chromium';
  const { browser, page } = await open(engine, { viewport: { width: 390, height: 844 } });
  await page.goto(URL);
  await h1(page);
  assert(await visible(notice(page)), 'Sin instalar, el inicio muestra el aviso "Estás usando la app en el navegador"');
  await shot(page, 'B2-aviso-navegador');

  await notice(page).getByRole('button', { name: /Cómo instalarla|Instalar la app/ }).first().waitFor();
  const how = notice(page).getByRole('button', { name: 'Cómo instalarla' });
  if (await how.count()) {
    await how.click();
    await page.waitForURL(/\/configuracion#instalacion$/);
    await page.waitForTimeout(400);
    const top = await page.getByRole('heading', { name: 'Instalación y uso sin conexión' }).evaluate((el) => el.getBoundingClientRect().top);
    assert(top >= 0 && top < 844, '"Cómo instalarla" lleva a Configuración → Instalación');
  } else {
    assert(true, 'El navegador permite instalar: el aviso ofrece directamente "Instalar la app"');
  }

  await notice(page).getByRole('button', { name: 'Hacer una copia' }).click();
  await page.waitForURL(/\/configuracion#copias$/);
  assert(true, '"Hacer una copia" lleva a Configuración → Copias de seguridad');

  await notice(page).getByRole('button', { name: 'Ocultar aviso' }).click();
  await notice(page).waitFor({ state: 'detached', timeout: 5000 });
  assert(true, 'El aviso se puede ocultar');
  await page.goto(URL);
  await h1(page);
  await page.waitForTimeout(300);
  assert((await notice(page).count()) === 0, 'Oculto, no vuelve a aparecer al recargar');
  const back = await page.evaluate(() => {
    localStorage.setItem('browser-notice-dismissed-at', new Date(Date.now() - 31 * 864e5).toISOString());
    return true;
  });
  await page.goto(URL);
  await h1(page);
  assert(back && (await visible(notice(page))), 'Vuelve a aparecer pasados 30 días');
  assert(currentErrors.length === 0, `Sin errores en la consola${currentErrors.join('\n')}`);
  await closeBrowser(browser);

  // Instalada (ventana propia): no hay aviso.
  const standalone = () => {
    const real = window.matchMedia.bind(window);
    window.matchMedia = (q) =>
      /display-mode:\s*standalone/.test(q)
        ? { matches: true, media: q, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false }
        : real(q);
  };
  const inst = await open(engine, {}, standalone);
  await inst.page.goto(URL);
  await h1(inst.page);
  await inst.page.waitForTimeout(300);
  assert((await notice(inst.page).count()) === 0, 'Con la app instalada no se muestra el aviso');
  await closeBrowser(inst.browser);
}
// ─────────────────────────── C. Sin APIs ───────────────────────────

/** Simula un navegador que no tiene (o bloquea) estas APIs. */
const REMOVE_APIS = () => {
  Object.defineProperty(window, 'indexedDB', { value: undefined, configurable: true });
  delete window.Notification;
  delete Navigator.prototype.serviceWorker;
  delete Navigator.prototype.share;
  delete Navigator.prototype.canShare;
  if (window.StorageManager) {
    delete StorageManager.prototype.persist;
    delete StorageManager.prototype.persisted;
    delete StorageManager.prototype.estimate;
  }
  delete HTMLDialogElement.prototype.showModal;
  delete Crypto.prototype.randomUUID;
};

/** IndexedDB existe pero el navegador la bloquea (p. ej. cookies bloqueadas). */
const BLOCK_INDEXEDDB = () => {
  IDBFactory.prototype.open = function () {
    throw new DOMException('The user denied permission to access the database.', 'SecurityError');
  };
};

/** Navegación dentro de la app (sin recargar: el modo temporal vive en memoria). */
async function navTo(page, name) {
  await page.getByRole('navigation', { name: 'Navegación principal' }).getByRole('link', { name }).click();
  await h1(page);
  await page.waitForTimeout(300);
}

async function withoutApis() {
  console.log('\nC. Navegador sin APIs (alternativas)');
  {
    const { browser, page } = await open('chromium', {}, BLOCK_INDEXEDDB);
    await page.goto(URL);
    await page.getByRole('heading', { name: 'No se pudo abrir el almacenamiento local' }).waitFor();
    const t = await page.locator('main').innerText();
    assert(
      t.includes('las cookies están bloqueados') && (await page.getByRole('button', { name: 'Usar sin guardar (modo temporal)' }).isVisible()),
      'IndexedDB bloqueada: explica la causa y ofrece el modo temporal',
    );
    await closeBrowser(browser);
  }

  const { browser, page } = await open('chromium', {}, REMOVE_APIS);
  await page.goto(URL);
  await page.getByRole('button', { name: 'Usar sin guardar (modo temporal)' }).click();
  await h1(page);
  await page.getByText('Modo temporal.').waitFor();
  await shot(page, 'C-modo-temporal');
  assert(true, 'Sin IndexedDB: la app arranca en modo temporal con un aviso permanente');

  await createReminder(page, { title: 'Sin APIs', date: addDays(1), time: '10:00' });
  await navTo(page, 'Recordatorios');
  assert(await visible(item(page, 'Sin APIs')), 'Sin <dialog> modal ni crypto.randomUUID: el formulario abre y guarda');
  await item(page, 'Sin APIs').click();
  await page.getByRole('dialog', { name: 'Sin APIs' }).getByRole('button', { name: 'Editar' }).click();
  await page.getByRole('dialog', { name: 'Editar recordatorio' }).getByLabel('Título').fill('Sin APIs (editado)');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await page.getByText('Cambios guardados').waitFor();
  assert(await visible(item(page, 'Sin APIs (editado)')), 'Editar en modo temporal');

  await navTo(page, 'Configuración');
  const text = await page.locator('main').innerText();
  await page.getByRole('heading', { name: 'Compatibilidad de este navegador' }).scrollIntoViewIfNeeded();
  await shot(page, 'C-compatibilidad');
  assert(
    [
      'No disponible: modo temporal',
      'No disponible: la app funciona como sitio web normal',
      'los avisos se muestran dentro de la app',
      'No disponible: haz copias de seguridad',
      'No disponible: las copias se descargan como archivo',
    ].every((s) => text.includes(s)),
    'Compatibilidad: cada función ausente indica su alternativa',
  );
  assert(text.includes('Este navegador no permite notificaciones del sistema'), 'Notificaciones: estado "no disponible", sin interruptor que falle');
  assert(text.includes('Sin modo sin conexión'), 'Sin service worker: lo indica y la app sigue funcionando');

  await page.getByRole('heading', { name: 'Copias de seguridad' }).scrollIntoViewIfNeeded();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Exportar', exact: true }).click()]);
  const path = join(files, 'temporal.json');
  await download.saveAs(path);
  assert(JSON.parse(readFileSync(path, 'utf8')).data.reminders[0].title === 'Sin APIs (editado)', 'En modo temporal se puede exportar la copia');

  assert(currentErrors.length === 0, `Sin errores en la consola${currentErrors.length ? `:\n${currentErrors.join('\n')}` : ''}`);
  await closeBrowser(browser);
}

try {
  console.log(`URL: ${URL}`);
  const results = [];
  for (const engine of ['chromium', 'firefox', 'webkit']) {
    if (available(engine)) results.push(await fullFlow(engine));
    else {
      console.log(`\nA. ${ENGINES[engine].name}`);
      skip('Flujo completo', engine);
    }
  }
  await platforms();
  await browserModeNotice();
  await withoutApis();
  console.log('\nResumen de motores:');
  for (const r of results) console.log(`  ${ENGINES[r.engine].name} ${r.version} — service worker: ${r.sw ? 'sí' : 'no'}`);
  if (skipped.length) console.log(`\nNo probado (${skipped.length}):\n  ${skipped.join('\n  ')}`);
  console.log(`\nTodas las comprobaciones ejecutadas pasaron (${step}).`);
} catch (err) {
  console.error(`\n${err.message}`);
  if (SHOTS) await lastPage?.screenshot({ path: join(SHOTS, 'fallo.png'), caret: 'initial' }).catch(() => {});
  if (currentErrors.length) console.error(`Errores del navegador:\n${currentErrors.join('\n')}`);
  process.exitCode = 1;
} finally {
  for (const b of browsers) await b.close().catch(() => {});
  try {
    rmSync(files, { recursive: true, force: true });
  } catch {
    /* sin importancia */
  }
}
