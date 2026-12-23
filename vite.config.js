import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
export default defineConfig({
  base: './',
  // Browsers can request the favicon again on the first map transition.
  // Keep the shared mark available even when connectivity drops after load.
  plugins: [{
    name: 'embedded-sunset',
    transformIndexHtml(html) {
      const logo = readFileSync(new URL('./public/sunset.svg', import.meta.url)).toString('base64')
      return html.replaceAll('./sunset.svg', 'data:image/svg+xml;base64,' + logo)
    },
  }],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/three/build/three.core.js')) return 'three-core'
          if (id.includes('/three/build/three.module.js')) return 'three-renderer'
        },
      },
    },
  },
})
