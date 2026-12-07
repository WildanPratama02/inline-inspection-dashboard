import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    chunkSizeWarningLimit: 1600,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('react') || id.includes('react-dom')) {
              return 'vendor-react';
            }
            if (id.includes('recharts')) {
              return 'vendor-recharts';
            }
            if (id.includes('jspdf') || id.includes('html-to-image') || id.includes('html2canvas') || id.includes('purify')) {
              return 'vendor-pdf';
            }
            return 'vendor';
          }
        }
      }
    }
  },
  server: {
    host: '192.168.43.210',
    port: 5173, // 4173 dipakai server dashboard (npm run psi-server)

    proxy: {
      '/appsheet-img': {
        target: 'https://www.appsheet.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/appsheet-img/, '')
      },
      // API server PSI (server/index.mjs) — data PSI LV.2 dari DB m100 + foto defect
      '/api/psi': {
        target: `http://localhost:${process.env.PSI_API_PORT || 4173}`,
        changeOrigin: true
      },
      '/photos': {
        target: `http://localhost:${process.env.PSI_API_PORT || 4173}`,
        changeOrigin: true
      }
    }
  }
})