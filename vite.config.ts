import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Keep fonts as files so the strict font-src 'self' policy holds.
  build: { assetsInlineLimit: 0 },
})
