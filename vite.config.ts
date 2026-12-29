import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  build: {
    target: 'es2022',
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: [
        'favicon.svg',
        'share-target-sw.js',
        'icons/apple-touch-icon.png',
        'icons/icon-192.png',
        'icons/icon-512.png',
        'icons/icon-maskable-512.png',
      ],
      manifest: {
        name: 'DocScan Web - Pemindai Dokumen PDF',
        short_name: 'DocScan',
        description:
          'Pemindai dokumen ke PDF 100% lokal di perangkat tanpa watermark dan siap offline.',
        lang: 'id',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        theme_color: '#0F766E',
        background_color: '#F1F5F9',
        orientation: 'portrait-primary',
        icons: [
          {
            src: '/icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
        share_target: {
          action: '/?share-target=1',
          method: 'POST',
          enctype: 'multipart/form-data',
          params: {
            title: 'title',
            text: 'text',
            files: [
              {
                name: 'shared_files',
                accept: ['image/*', 'application/pdf'],
              },
            ],
          },
        },
      },
      workbox: {
        importScripts: ['/share-target-sw.js'],
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        globIgnores: ['**/opencv/**', '**/pdf.worker*', '**/og-image.png', '**/samples/**'],
        runtimeCaching: [
          {
            urlPattern: /\/opencv\/.*\.(?:js|wasm)$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'opencv-wasm-cache',
              expiration: {
                maxEntries: 4,
                maxAgeSeconds: 60 * 60 * 24 * 90,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
          {
            urlPattern: /pdf\.worker.*\.m?js$/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'pdfjs-worker-cache',
              expiration: {
                maxEntries: 4,
                maxAgeSeconds: 60 * 60 * 24 * 90,
              },
              cacheableResponse: {
                statuses: [0, 200],
              },
            },
          },
        ],
      },
    }),
  ],
  worker: {
    format: 'es',
  },
});
