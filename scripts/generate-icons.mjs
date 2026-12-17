/**
 * Genera los iconos de la PWA a partir de un SVG propio (sin servicios externos).
 * Usa el Edge/Chrome instalado para convertir el SVG a PNG.
 *
 * Uso: node scripts/generate-icons.mjs
 * Salida (en public/):
 *   favicon.svg, favicon.ico (32 px),
 *   icons/pwa-192x192.png, icons/pwa-512x512.png       (propósito "any", esquinas redondeadas)
 *   icons/maskable-512x512.png                         (propósito "maskable", con zona segura)
 *   icons/apple-touch-icon-180x180.png                 (iOS: fondo completo, iOS redondea)
 */
import { chromium } from 'playwright-core';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = join(ROOT, 'public');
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

/**
 * Icono: campana con marca de verificación sobre fondo índigo.
 * @param {object} o
 * @param {number} o.radius  radio de las esquinas del fondo (0 = cuadrado completo)
 * @param {number} o.scale   tamaño del dibujo respecto al lienzo (zona segura en maskable)
 */
function iconSvg({ radius, scale }) {
  // El dibujo se diseña en una cuadrícula de 24 (como los iconos de la app) y se centra.
  const s = (512 * scale) / 24;
  const offset = (512 - 24 * s) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#6366f1"/>
      <stop offset="1" stop-color="#4338ca"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="${radius}" fill="url(#bg)"/>
  <g transform="translate(${offset} ${offset}) scale(${s})" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
    <path d="M10.268 21a2 2 0 0 0 3.464 0"/>
    <path d="M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326"/>
    <path d="m9.25 9.75 1.9 1.9 3.6-3.6" stroke-width="1.7"/>
  </g>
</svg>`;
}

const ANY = iconSvg({ radius: 112, scale: 0.62 });
const FULL = iconSvg({ radius: 0, scale: 0.62 });
const MASKABLE = iconSvg({ radius: 0, scale: 0.5 }); // dentro del círculo seguro del 80 %

const OUTPUTS = [
  { file: 'icons/pwa-192x192.png', svg: ANY, size: 192 },
  { file: 'icons/pwa-512x512.png', svg: ANY, size: 512 },
  { file: 'icons/maskable-512x512.png', svg: MASKABLE, size: 512 },
  { file: 'icons/apple-touch-icon-180x180.png', svg: FULL, size: 180 },
  { file: 'favicon-32.png', svg: ANY, size: 32, temp: true },
];

/** ICO con una imagen PNG incrustada (formato admitido por todos los navegadores actuales). */
function pngToIco(png, size) {
  const header = Buffer.alloc(22);
  header.writeUInt16LE(0, 0); // reservado
  header.writeUInt16LE(1, 2); // tipo: icono
  header.writeUInt16LE(1, 4); // número de imágenes
  header.writeUInt8(size, 6);
  header.writeUInt8(size, 7);
  header.writeUInt8(0, 8); // paleta
  header.writeUInt8(0, 9);
  header.writeUInt16LE(1, 10); // planos
  header.writeUInt16LE(32, 12); // bits por píxel
  header.writeUInt32LE(png.length, 14);
  header.writeUInt32LE(22, 18); // desplazamiento de los datos
  return Buffer.concat([header, png]);
}

const browser = await chromium.launch({ executablePath, headless: true });
try {
  mkdirSync(join(PUBLIC, 'icons'), { recursive: true });
  writeFileSync(join(PUBLIC, 'favicon.svg'), ANY);

  for (const out of OUTPUTS) {
    const page = await browser.newPage({ viewport: { width: out.size, height: out.size }, deviceScaleFactor: 1 });
    await page.setContent(
      `<html><body style="margin:0;background:transparent">${out.svg.replace('<svg ', `<svg width="${out.size}" height="${out.size}" `)}</body></html>`,
    );
    const png = await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: out.size, height: out.size } });
    await page.close();
    if (out.temp) writeFileSync(join(PUBLIC, 'favicon.ico'), pngToIco(png, out.size));
    else writeFileSync(join(PUBLIC, out.file), png);
    console.log(`  ✓ ${out.temp ? 'favicon.ico' : out.file} (${out.size}×${out.size})`);
  }
  console.log('  ✓ favicon.svg');
} finally {
  await browser.close();
}
