import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [svelte()],
  clearScreen: false,
  // Tauri expects a fixed port in dev
  server: { port: 1420, strictPort: true },
  // canvas.html is the diagram drawing surface, shown in a frame
  build: { target: 'chrome110', rollupOptions: { input: ['index.html', 'canvas.html'] } },
})
