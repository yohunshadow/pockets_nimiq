import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// host: true exposes the dev server on your LAN so Nimiq Pay on your phone can load it.
const hmrHost = process.env.VITE_HMR_HOST

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
    hmr: hmrHost ? { host: hmrHost, protocol: 'ws', clientPort: 5173 } : undefined,
  },
  preview: { port: 4173, host: true },
})
