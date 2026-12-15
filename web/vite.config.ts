import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// base relatif supaya bisa dipasang di subfolder (mis. GitHub Pages)
export default defineConfig({
  base: './',
  plugins: [react()],
})
