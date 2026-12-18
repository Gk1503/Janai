import { copyFileSync, existsSync, renameSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

const here = (path) => fileURLToPath(new URL(path, import.meta.url))

// Files from public/ the staff app uses (logo, product-image fallbacks). The storefront's large hero
// images stay out of the APK.
const APP_PUBLIC_FILES = ['Janai-logo.jpg', 'icons.svg', 'fruit.jpg', 'grocery.jpg', 'Vegatables.png']

// The staff app is a second entry page, app.html, built with `--mode app` into dist-app/ as index.html,
// which is what Capacitor packages into the APK (see capacitor.config.json).
function staffApp() {
  let outDir = ''
  return [
    {
      name: 'janai-staff-app-dev',
      apply: 'serve',
      // `npm run dev:app`: every page load gets the staff app, so deep links like /admin/orders work.
      configureServer(server) {
        server.middlewares.use((req, _res, next) => {
          if (req.method === 'GET' && req.headers.accept?.includes('text/html')) req.url = '/app.html'
          next()
        })
      },
    },
    {
      name: 'janai-staff-app-build',
      apply: 'build',
      configResolved(config) { outDir = resolve(config.root, config.build.outDir) },
      // After Vite has written everything: Capacitor needs the page as index.html.
      closeBundle() {
        renameSync(resolve(outDir, 'app.html'), resolve(outDir, 'index.html'))
        for (const file of APP_PUBLIC_FILES) copyFileSync(here(`./public/${file}`), resolve(outDir, file))
      },
    },
  ]
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const app = mode === 'app'
  return {
    plugins: [react(), tailwindcss(), ...(app ? staffApp() : [])],
    server: {
      proxy: {
        '/api': 'http://localhost:5002',
        // Live updates (Socket.IO) share the API server.
        '/socket.io': { target: 'http://localhost:5002', ws: true },
      },
    },
    ...(app && {
      // Push notifications are compiled in only once Firebase is set up for the Android app; calling
      // Firebase without its google-services.json would crash the app.
      define: { 'import.meta.env.VITE_PUSH_ENABLED': JSON.stringify(String(existsSync(here('./android/app/google-services.json')))) },
      build: { outDir: 'dist-app', emptyOutDir: true, copyPublicDir: false, rolldownOptions: { input: here('./app.html') } },
    }),
  }
})
