import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'

const api = { '/api': { target: `http://localhost:${process.env.PORT || 8787}`, changeOrigin: true } }

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@shared': fileURLToPath(new URL('./shared', import.meta.url)) } },
  // Diakses lewat Cloudflare Tunnel.
  server: { allowedHosts: ['flowforge.kodr.tech'], proxy: api },
  preview: { allowedHosts: ['flowforge.kodr.tech'], proxy: api },
})
