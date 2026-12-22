/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { VitePWA } from 'vite-plugin-pwa';

// Shown in Settings, so you can tell which version a device has.
const built = new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
const commit = process.env.GITHUB_SHA?.slice(0, 7);

// Relative base so the build works at https://<user>.github.io/movie-app/
// (and anywhere else) without hard-coding the repo name.
export default defineConfig({
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(commit ? `${built} · ${commit}` : built),
  },
  plugins: [
    svelte(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Movie Log',
        short_name: 'Movies',
        description: 'Personal log of the movies I watch.',
        start_url: './',
        scope: './',
        display: 'standalone',
        background_color: '#121114',
        theme_color: '#3b3245',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest,woff2}'],
        navigateFallback: 'index.html',
        runtimeCaching: [
          {
            // Wikipedia's posters seen once stay available offline. Loaded with
            // crossorigin="anonymous", so only real (non-opaque) answers are kept.
            urlPattern: /^https:\/\/upload\.wikimedia\.org\//,
            handler: 'CacheFirst',
            options: {
              cacheName: 'wikimedia-images',
              cacheableResponse: { statuses: [200] },
              expiration: { maxEntries: 3000, maxAgeSeconds: 365 * 24 * 60 * 60, purgeOnQuotaError: true },
            },
          },
        ],
      },
    }),
  ],
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
