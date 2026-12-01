import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

// Public base path. Root by default (Vercel, Netlify); GitHub Pages and other
// sub-path hosts set BASE_PATH (e.g. "/lovescore/") and every URL below follows.
const base = process.env.BASE_PATH || '/'

// https://vite.dev/config/
export default defineConfig({
  base,
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      // The manifest is emitted verbatim, so every URL here includes the base.
      manifest: {
        id: base,
        name: 'LoveScore',
        short_name: 'LoveScore',
        description: 'A private, playful scoreboard for two.',
        start_url: base,
        scope: base,
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#fbf6f2',
        theme_color: '#fbf6f2',
        categories: ['lifestyle', 'social'],
        shortcuts: [
          { name: 'Log a hug', short_name: 'Hug', url: `${base}#/?quick=hug`, icons: [{ src: `${base}icons/shortcut-hug.png`, sizes: '96x96' }] },
          { name: 'Activity', short_name: 'Feed', url: `${base}#/feed` },
        ],
        icons: [
          { src: `${base}icons/icon-192.png`, sizes: '192x192', type: 'image/png' },
          { src: `${base}icons/icon-512.png`, sizes: '512x512', type: 'image/png' },
          { src: `${base}icons/icon-maskable-512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // The app shell is precached so the scoreboard opens offline; backend
        // traffic (Supabase) is never cached by the service worker. The default
        // relative navigateFallback ("index.html") resolves inside the SW scope.
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
      },
      devOptions: { enabled: false },
    }),
  ],
  define: {
    __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? '1.0.0'),
  },
  // `npm run dev:all` runs the self-hosted server on :3000; the app then
  // auto-detects it on the same origin and uses it instead of demo mode.
  server: {
    proxy: {
      '/api': 'http://localhost:3000',
      '/ws': { target: 'ws://localhost:3000', ws: true },
    },
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    rollupOptions: {
      output: {
        // Keep heavy, rarely-changing libraries in their own cached files.
        manualChunks(id) {
          if (id.includes('node_modules/recharts') || id.includes('node_modules/d3-')) return 'charts'
          if (id.includes('node_modules/@supabase')) return 'supabase'
          if (id.includes('node_modules/motion') || id.includes('node_modules/framer-motion')) return 'motion'
          return undefined
        },
      },
    },
  },
})
