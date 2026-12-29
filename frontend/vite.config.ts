import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  if (command === 'build' && env.VITE_API_MODE === 'http' && !env.VITE_API_URL) throw new Error('VITE_API_MODE=http also needs VITE_API_URL, the address of the server.')
  return {
  // android/ contains a built copy of the app; don't watch it
  server: { watch: { ignored: ['**/android/**'] } },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'favicon.ico', 'apple-touch-icon-180x180.png'],
      manifest: {
        name: 'DeskDusk',
        short_name: 'DeskDusk',
        description: 'Desks by day. Classes by dusk.',
        lang: 'en-SG',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#f3f6fb',
        theme_color: '#1b3361',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // a new version takes over straight away, so returning visitors always get the latest build
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
        // single-page app: every route serves index.html, also offline
        navigateFallback: '/index.html',
        globPatterns: ['**/*.{js,css,html,svg,png,ico}'],
      },
    }),
  ],
  }
})
