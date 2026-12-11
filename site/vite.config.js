import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Served from https://venukumaraitech.github.io/teamly/
export default defineConfig({
  base: '/teamly/',
  plugins: [react()],
  server: { port: 5180 }
})
