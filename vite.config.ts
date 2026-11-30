import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'

// changeOrigin harus false: Host asli dipakai server untuk menolak akses lewat tunnel publik.
const api = { '/api': { target: `http://localhost:${process.env.PORT || 8787}`, changeOrigin: false } }

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@shared': path.resolve(import.meta.dirname, 'shared') } },
  server: { port: 5181, strictPort: true, proxy: api, allowedHosts: ['flowforge.kodr.tech'] },
  preview: { allowedHosts: ['flowforge.kodr.tech'], proxy: api },
})
