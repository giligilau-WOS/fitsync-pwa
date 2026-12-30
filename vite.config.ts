import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

const builtAt = new Date().toLocaleString('sv-SE', {
  timeZone: 'Asia/Taipei',
  dateStyle: 'short',
  timeStyle: 'short',
});
const commit = process.env.GITHUB_SHA?.slice(0, 7) ?? 'dev';

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(`${builtAt} (${commit})`) },
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false, // registered in UpdateBanner
      includeAssets: ['icon.svg', 'favicon.png', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png'],
      manifest: {
        name: 'FitSync 減重與肌力追蹤',
        short_name: 'FitSync',
        description: '整合 OKOK 體重計 19 項指標、居家/健身房重訓、有氧紀錄與 Google Sheets 雲端同步的減重 PWA。',
        theme_color: '#15171b',
        background_color: '#15171b',
        display: 'standalone',
        orientation: 'portrait',
        start_url: './',
        scope: './',
        icons: [
          {
            src: './icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any maskable',
          },
          {
            src: './icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
          {
            src: './icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
          },
        ],
      },
      workbox: {
        skipWaiting: true,
        clientsClaim: true,
        importScripts: ['sw-replace-old-app.js'],
        globIgnores: ['sw-replace-old-app.js'],
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
      },
    }),
  ],
  server: {
    port: 5173,
    host: true,
  },
});
