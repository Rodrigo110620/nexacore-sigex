import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import type { Plugin } from 'vite'
import { resolve } from 'node:path'

/** Genera /sw.js con la lista de archivos del build: la app abre aunque el servidor esté caído. */
function serviceWorkerSigex(): Plugin {
  return {
    name: 'sigex-service-worker',
    apply: 'build',
    generateBundle(_opciones, bundle) {
      const archivos = Object.keys(bundle)
        // El detector de rostro y los mapas no hacen falta para trabajar sin conexión.
        .filter((f) => !f.endsWith('.map') && !/mediapipe|wasm/i.test(f))
        .map((f) => `/${f}`)
      const publicos = ['/favicon.png', '/favicon.ico', '/logo_app.png', '/logo_app_sidebar.png', '/apple-touch-icon.png']
      const plantilla = readFileSync(resolve(__dirname, 'src/pwa/sw-plantilla.js'), 'utf8')
      const version = Date.now().toString(36)
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: plantilla.replace('__VERSION__', version).replace('__ARCHIVOS__', JSON.stringify([...archivos, ...publicos])),
      })
    },
  }
}

export default defineConfig(({ command, mode, isPreview }) => {
  // Lee .env de la raíz del monorepo (junto a docker-compose)
  const envDir = resolve(__dirname, '..')
  const env = loadEnv(mode, envDir, '')
  const frontendPort = Number(env.FRONTEND_PORT || 3000)
  const backendPort = Number(env.SERVER_PORT || 8080)
  const hmrHost = env.VITE_HMR_HOST || undefined
  let https: { cert: Buffer; key: Buffer } | undefined

  // Solo desarrollo: certificados externos, sin generarlos ni instalar confianza.
  if (command === 'serve' && !isPreview) {
    const certPath = env.DEV_HTTPS_CERT_PATH?.trim()
    const keyPath = env.DEV_HTTPS_KEY_PATH?.trim()
    if (certPath || keyPath) {
      if (!certPath || !keyPath) {
        throw new Error('HTTPS local requiere DEV_HTTPS_CERT_PATH y DEV_HTTPS_KEY_PATH.')
      }
      https = {
        cert: readFileSync(resolve(envDir, certPath)),
        key: readFileSync(resolve(envDir, keyPath)),
      }
    }
  }

  return {
    plugins: [react(), serviceWorkerSigex()],
    envDir,
    build: {
      rollupOptions: {
        output: {
          // Librerías en archivos aparte: el navegador las guarda en caché y no las vuelve a
          // descargar cuando solo cambia el código de SIGEX.
          manualChunks(id: string) {
            // El worker del lector QR se sigue cargando solo al abrir la cámara.
            if (!id.includes('node_modules') || id.includes('qr-scanner-worker')) return undefined
            // El detector de rostro (CTA-02) solo se descarga al activar la cámara.
            if (id.includes('@mediapipe')) return undefined
            // El visor de PDF (vista previa del acta) solo se descarga al usarlo, no al abrir la app.
            if (id.includes('pdfjs-dist')) return 'pdf'
            if (/[\\/]node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/.test(id)) {
              return 'react'
            }
            return 'librerias'
          },
        },
      },
    },
    server: {
      // Escucha en todas las interfaces → PC, otro navegador en LAN y móvil (misma WiFi)
      host: true,
      https,
      port: Number.isFinite(frontendPort) ? frontendPort : 3000,
      // Si 3000 está ocupado, Vite usa 3001, 3002, ...
      strictPort: false,
      // El front llama a /api/v1 (misma origen); Vite reenvía al backend.
      // Así funciona con localhost o con la IP de la máquina sin cambiar .env.
      proxy: {
        '/api': {
          target: `http://127.0.0.1:${Number.isFinite(backendPort) ? backendPort : 8080}`,
          changeOrigin: true,
          configure: (proxy) => {
            // El navegador móvil conserva su Origin LAN al pasar por Vite. El backend
            // solo necesita ver el origen local del proxy, no la IP del dispositivo.
            proxy.on('proxyReq', (proxyReq) => {
              proxyReq.setHeader('origin', `http://127.0.0.1:${Number.isFinite(frontendPort) ? frontendPort : 3000}`)
            })
          },
        },
      },
      hmr: hmrHost
        ? { host: hmrHost, protocol: https ? 'wss' : 'ws' }
        : undefined,
    },
  }
})
