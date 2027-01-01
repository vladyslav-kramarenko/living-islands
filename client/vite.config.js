import { defineConfig } from 'vite'
import preact from '@preact/preset-vite'
import { VitePWA } from 'vite-plugin-pwa'
import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

// The release shown in the home-screen footer. The version comes from the
// root package.json (bumped at the end of every phase, see CHANGELOG.md);
// the commit from GitHub Actions, or from git for local builds.
const APP_VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version
function shortCommit() {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA.slice(0, 7)
  try { return execSync('git rev-parse --short=7 HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() }
  catch { return 'dev' }
}

const APP_COMMIT = shortCommit()
const releaseMarker = JSON.stringify({ build: APP_COMMIT, version: APP_VERSION })

// The marker and the footer are generated from the exact same build.
const releaseMarkerPlugin = {
  name: 'living-islands-release-marker',
  configureServer(server) {
    server.middlewares.use('/__client-version.json', (_req, res) => {
      res.setHeader('Content-Type', 'application/json')
      res.setHeader('Cache-Control', 'no-store')
      res.end(releaseMarker)
    })
  },
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: '__client-version.json', source: releaseMarker })
  },
}

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(APP_VERSION),
    __APP_COMMIT__: JSON.stringify(APP_COMMIT),
  },
  plugins: [
    preact(),
    releaseMarkerPlugin,
    VitePWA({
      disable: process.env.LIVING_ISLANDS_PRODUCTION !== '1',
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'icons/*.png', 'icons/favicon.ico'],
      manifest: {
        name: 'Living Islands',
        short_name: 'Living Islands',
        description: 'An island-building multiplayer game for friends',
        theme_color: '#154212',
        background_color: '#fafaf3',
        display: 'standalone',
        orientation: 'portrait-primary',
        start_url: '/',
        icons: [
          { src: '/icons/pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: '/icons/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,woff2,png,ico}'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/__preview\//, /[?&]__refresh=/],
        runtimeCaching: [
          { urlPattern: ({url,sameOrigin}) => sameOrigin && url.pathname === '/__client-version.json', handler: 'NetworkOnly' },
          {
            // Optional art assets are cached on first use, not installed with the default SVG mode.
            urlPattern: ({url,sameOrigin}) => sameOrigin && /\/assets\/[^/]+\.webp$/.test(url.pathname),
            handler: 'CacheFirst',
            options: {cacheName:'living-islands-realistic-art',expiration:{maxEntries:35,maxAgeSeconds:30*24*60*60}},
          },
          {
            // Realtime traffic to the room Durable Object is never cached.
            urlPattern: ({ url }) => url.pathname.startsWith('/parties/'),
            handler: 'NetworkOnly',
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: {
      react: 'preact/compat',
      'react-dom/test-utils': 'preact/test-utils',
      'react-dom': 'preact/compat',
      'react/jsx-runtime': 'preact/jsx-runtime',
    },
  },
  server: {
    port: 5173,
    // Loopback by default. To reach HMR from a phone on your Wi-Fi, opt in
    // explicitly: `npm run dev:client -- --host` (binds all interfaces).
    host: '127.0.0.1',
  },
})
