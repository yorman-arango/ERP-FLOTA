/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Flota',
        short_name: 'Flota',
        description: 'Control de la flota de buses: vehículos, combustible, gastos y liquidaciones.',
        lang: 'es-CO',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        background_color: '#1b1e23',
        theme_color: '#1b1e23',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Los tipos de archivo por defecto no incluyen las fuentes.
        globPatterns: ['**/*.{js,css,html,woff2}'],
        // Solo se guardan en caché los archivos de la app. Los datos de Supabase
        // siempre se piden en línea (no hay modo sin conexión en el Módulo 0).
        // El lector de la tarjeta integral pesa varios MB: se descarga solo al usarlo.
        globIgnores: ['**/lector/**'],
        navigateFallback: '/index.html',
      },
    }),
  ],
  build: {
    rollupOptions: {
      output: {
        chunkFileNames: (c) => (c.name === 'lector' ? 'assets/lector/[name]-[hash].js' : 'assets/[name]-[hash].js'),
        // El lector busca su idioma por el nombre exacto del archivo.
        assetFileNames: (a) => {
          const nombre = a.names[0] ?? ''
          if (nombre.includes('traineddata')) return 'assets/lector/[name][extname]'
          return /worker|tesseract/.test(nombre) ? 'assets/lector/[name]-[hash][extname]' : 'assets/[name]-[hash][extname]'
        },
      },
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})
