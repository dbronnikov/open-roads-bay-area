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
          // Keep shared runtime modules out of lazy car/cockpit chunks so index never statically imports them.
          if (
            id.includes('/src/vehicles.ts') ||
            id.includes('/src/powertrain.ts') ||
            id.includes('/src/cars/axles.ts') ||
            id.includes('/src/cockpit/fit.ts') ||
            id.includes('/three/examples/jsm/utils/BufferGeometryUtils.js')
          )
            return 'shared-core'
          if (id.includes('/src/cockpit/hood.ts')) return 'cockpit-hood'
          if (
            id.includes('/src/cockpit/') &&
            !id.includes('/src/cockpit/views.ts') &&
            !id.includes('/src/cockpit/loader.ts') &&
            !id.includes('/src/cockpit/fit.ts') &&
            !id.endsWith('.css')
          )
            return 'cockpit-cabin'
          if (
            id.includes('/src/cars/wheels.ts') ||
            id.includes('/src/cars/sti04Wheels.ts') ||
            id.includes('/src/cars/gt310Wheels.ts') ||
            id.includes('/src/cars/tundraWheel.ts') ||
            id.includes('/src/cars/shape.ts') ||
            id.includes('/src/cars/finish.ts') ||
            id.includes('/src/cars/surface.ts') ||
            id.includes('/src/cars/seam.ts')
          )
            return 'car-shared'
          if (
            id.includes('/src/cars/face.ts') ||
            id.includes('/src/cars/rearBase.ts') ||
            id.includes('/src/cars/interior.ts')
          )
            return 'car-face'
          if (id.includes('/src/cars/front.ts')) return 'car-front'
          if (id.includes('/src/cars/sti04')) return 'car-sti04'
          if (id.includes('/src/cars/gt310')) return 'car-gt310'
          if (id.includes('/src/cars/nsx')) return 'car-nsx91'
          if (id.includes('/src/cars/lightweight') || id.includes('/src/cars/rearLightweight')) return 'car-lightweight'
          if (
            id.includes('/src/cars/evo9') ||
            id.includes('/src/cars/z06') ||
            id.includes('/src/cars/performance')
          )
            return 'car-performance'
          if (id.includes('/src/cars/etron') || id.includes('/src/cars/rivian')) return 'car-electric'
          if (
            id.includes('/src/cars/crown') ||
            id.includes('/src/cars/prius') ||
            id.includes('/src/cars/tundra')
          )
            return 'car-everyday'
          if (
            id.includes('/src/cars/body.ts') ||
            id.includes('/src/cars/cabin.ts') ||
            id.includes('/src/cars/e90') ||
            id.includes('/src/cars/z3m') ||
            id.includes('/src/cars/coachwork') ||
            id.includes('/src/cars/rearBmw')
          )
            return 'car-bmw'
        },
      },
    },
  },
})
