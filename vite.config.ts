/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath, URL } from 'node:url';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8')) as { version: string };

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      // "prompt": la nueva versión espera a que el usuario pulse "Actualizar".
      // Así nunca se recarga la página a mitad de editar un recordatorio.
      registerType: 'prompt',
      // El registro lo hace la app (components/common/PwaStatus.tsx), para mostrar los avisos.
      injectRegister: false,
      // public/manifest.json en la estructura pedida; se genera al compilar a partir de esta configuración.
      manifestFilename: 'manifest.json',
      // Los iconos ya entran en la precaché por globPatterns: así no se listan dos veces.
      includeManifestIcons: false,
      manifest: {
        id: '/',
        name: 'Recordatorios',
        short_name: 'Recordatorios',
        description: 'Aplicación personal de recordatorios. Funciona sin conexión y guarda los datos solo en este dispositivo.',
        lang: 'es',
        dir: 'ltr',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'any',
        background_color: '#f8fafc',
        theme_color: '#4f46e5',
        categories: ['productivity', 'utilities'],
        icons: [
          { src: '/icons/pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icons/pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icons/maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          {
            name: 'Nuevo recordatorio',
            short_name: 'Nuevo',
            url: '/?nuevo=1',
            icons: [{ src: '/icons/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
          },
          {
            name: 'Calendario',
            url: '/calendario',
            icons: [{ src: '/icons/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
          },
        ],
      },
      workbox: {
        // Todo lo necesario para arrancar sin conexión queda en caché al instalar.
        globPatterns: ['**/*.{js,css,html,svg,png,ico,json}'],
        // Página 404 de /assets (Cloudflare Pages): no forma parte de la app.
        globIgnores: ['assets/404.html'],
        // Cualquier ruta de la app (/calendario, /configuracion…) se sirve desde index.html sin red.
        navigateFallback: '/index.html',
        cleanupOutdatedCaches: true,
        // No hay peticiones a servidores externos: no se necesita caché en tiempo de ejecución.
        runtimeCaching: [],
        // Abrir el recordatorio al tocar una notificación (public/sw-notifications.js).
        importScripts: ['/sw-notifications.js'],
      },
      devOptions: { enabled: false },
    }),
  ],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.ts'],
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
    target: 'es2020',
    // Un único paquete JS a propósito (~160 KB comprimido). Con páginas cargadas bajo demanda,
    // una pestaña abierta con la versión anterior podría pedir un fragmento que la actualización
    // del service worker ya borró. Todo queda en la precaché igualmente.
    chunkSizeWarningLimit: 700,
  },
});
