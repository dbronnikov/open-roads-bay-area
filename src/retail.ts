import type { Batches } from './batch'
import type { Flat } from './ground'
import { homeDepot } from './homeDepot'
import type { Lot, Terrain } from './map'
import { halo, sign } from './signs'
import { glazing, type Block } from './storefronts'

type Store = {
  osmId: number
  // Center of the entrance on the original footprint and outward wall rotation.
  face: [number, number, number]
  width: number
  label: string
  subtitle: string
  paint: string
  trim: string
  crown: 'frame' | 'gable' | 'tile' | 'slats'
}

// These entrances line up with the approach aisles above. Seafood City's
// door is an OSM entrance node. Other doors are inferred along mapped walls.
// Colors and typography are illustrated treatments, with no external assets.
const stores: Store[] = [
  {
    osmId: 174702116,
    face: [-957.19, 98.69, -0.3398],
    width: 34,
    label: 'INDIA METRO',
    subtitle: 'H Y P E R M A R K E T',
    paint: '#972c44',
    trim: '#315952',
    crown: 'tile',
  },
  {
    osmId: 39157812,
    face: [668.28, 2361.87, 2.3667],
    width: 38,
    label: 'TARGET',
    subtitle: 'ORDER PICKUP',
    paint: '#bc2d43',
    trim: '#a33848',
    crown: 'frame',
  },
  {
    osmId: 39041328,
    face: [670.47, 2110.27, 0.3182],
    width: 48,
    label: 'SEAFOOD CITY',
    subtitle: 'S U P E R M A R K E T',
    paint: '#22678e',
    trim: '#9d4240',
    crown: 'slats',
  },
  {
    osmId: 117455287,
    face: [-3209.39, 433.77, 1.3279],
    width: 45,
    label: 'Walmart',
    subtitle: 'SUPERCENTER',
    paint: '#235488',
    trim: '#cf8c40',
    crown: 'frame',
  },
  {
    osmId: 39042041,
    face: [-3402.42, 835.31, 1.3154],
    width: 38,
    label: 'BEST BUY',
    subtitle: 'STORE PICKUP',
    paint: '#264889',
    trim: '#e9b540',
    crown: 'gable',
  },
  {
    osmId: 39041861,
    face: [-2382.34, 776.22, 1.1431],
    width: 36,
    label: 'GROCERY OUTLET',
    subtitle: 'BARGAIN MARKET',
    paint: '#a3314a',
    trim: '#cc843b',
    crown: 'slats',
  },
  {
    osmId: 157811628,
    face: [-1608.51, -1334.77, 0.0651],
    width: 41,
    label: 'Smart & Final',
    subtitle: 'EXTRA!',
    paint: '#99374a',
    trim: '#3c5482',
    crown: 'frame',
  },
  {
    osmId: 315255689,
    face: [-2310.84, -2335.76, -1.394],
    width: 45,
    label: 'LION SUPERMARKET',
    subtitle: 'PRODUCE    •    SEAFOOD',
    paint: '#9f383b',
    trim: '#296353',
    crown: 'tile',
  },
]

// Keep the measured building, roof, and collision geometry. The shopfronts
// sit against the wall, with cantilevered awnings above the driving envelope.
export function retail(batch: Batches, map: Terrain, buildings: Lot[], decor: Flat, block: Block = () => {}) {
  glazing(batch)
  const byId = new Map(stores.map((store) => [store.osmId, store]))
  for (const b of buildings) {
    if (b.osmId === 157809680 && !b.omitted) {
      homeDepot(batch, map, b, decor, block)
      continue
    }
    const store = byId.get(b.osmId)
    if (!store || b.omitted) continue
    const {
      face: [x, z, yaw],
      width,
      label,
      subtitle,
      paint,
      trim,
      crown,
    } = store
    const y = map.height(x, z)
    const add = batch.frame(x, y, z, yaw)
    const s = Math.sin(yaw),
      c = Math.cos(yaw)
    const cream = '#e4c6a5',
      ink = '#353543',
      light = '#ffe2af'
    const h = Math.max(6.8, Math.min(9.4, (b.base ?? y) - y + (b.survey ?? 7)))
    const faceWidth = Math.min(width - 9, Math.max(15, label.length * 1.52))
    const lettering = (depth: number, height: number, w: number, size: number, text: string, bg: string) =>
      sign(batch, x + s * depth, y + height, z + c * depth, yaw, w, size, text, bg, '#fff4d9', 'bold', false)

    // Recessed glazing, bases and a pair of sliding entry doors.
    add('box', 0, 1.47, -0.32, width, 5.1, 1.38, ink)
    add('box', 0, 0.01, 0.36, width, 0.86, 0.12, '#957d78')
    const display = (u: number, w: number, variant: number) => {
      const a = x + u * c + 0.48 * s,
        b = z - u * s + 0.48 * c
      const base = variant === 3 ? map.height(a, b) + 0.04 : y + 0.43
      const top = y + 2.95
      batch.shape('display' + variant, a, (base + top) / 2, b, w, top - base, 1, '#fff', yaw)
    }
    display(0, 5.93, 3)
    const count = Math.round((width - 6) / 11)
    const pitch = ((width - 6) * 0.5) / count
    for (const side of [-1, 1]) {
      for (let j = 0; j < count; j++) {
        const u = side * (3 + (j + 0.5) * pitch)
        display(u, pitch - 0.1, (j + (side > 0 ? 1 : 0)) % 3)
        add('box', u, 0.53, 0.48, pitch - 0.04, 0.21, 0.12, trim)
      }
      for (const u of [3.08, faceWidth / 2 + 0.5, width / 2 - 0.39]) {
        add('box', u * side, 1.47, 0.25, 0.54, 4.78, 1.1, cream)
        add('box', u * side, 0.19, 0.27, 0.68, 1.55, 1.18, trim)
      }
    }

    // Fascia returns, stacked sign boxes and lit canopy.
    add('box', 0, 3.49, 0.08, width, 1.12, 1.82, trim)
    add('box', 0, 3.2, 1.13, width + 0.35, 0.29, 2.73, ink)
    add('box', 0, 3.44, 1.24, width + 0.5, 0.37, 2.73, paint)
    add('box', 0, 3.29, 2.62, width + 0.42, 0.077, 0.055, light, 0, true)
    for (let j = -2; j <= 2; j++) {
      const u = j * width * 0.18
      add('box', u, 3.03, 1.81, 1.45, 0.08, 0.4, light, 0, true)
      decor.lights.push([x + u * c + s * 2.2, z - u * s + c * 2.2, 5.6])
    }
    add('box', 0, h / 2 + 1.77, -0.06, faceWidth + 2.3, h - 3.28, 2.1, cream)
    add('box', 0, h / 2 + 1.83, 1.04, faceWidth + 0.16, h - 3.63, 0.34, paint)
    lettering(1.24, h / 2 + 2.21, faceWidth, Math.min(3.5, h - 4.78), label, paint)
    lettering(1.25, 4.14, faceWidth * 0.74, 0.83, subtitle, trim)
    if (crown === 'tile') {
      add('hip', 0, h, 0.35, faceWidth + 4, 1.51, 3.98, trim)
      add('box', 0, h, 0.35, faceWidth + 4, 0.22, 4, '#ab714d')
      for (const side of [-1, 1]) {
        const u = side * (faceWidth / 2 + 0.58)
        add('cylinder', u, h - 0.73, 1.59, 0.78, 1.1, 0.78, '#e9543f', 0, true)
        add('cylinder', u, h - 1.45, 1.59, 0.18, 0.33, 0.18, light, 0, true)
      }
    } else if (crown === 'gable') {
      add('gable', 0, h, 0.18, 2.99, 2.25, faceWidth + 3.6, paint, Math.PI / 2)
      for (const side of [-1, 1])
        batch.beam(
          [x + 1.7 * s, y + h + 2.27, z + 1.7 * c],
          [
            x + 1.7 * s + side * c * (faceWidth / 2 + 1.8),
            y + h,
            z + 1.7 * c - side * s * (faceWidth / 2 + 1.8),
          ],
          0.28,
          trim,
          'box',
        )
    } else if (crown === 'slats') {
      for (let j = 0; j < 4; j++)
        add('box', 0, 4.24 + j * 0.48, 0.41, width - 0.4, 0.29, 0.46, j % 2 ? cream : trim)
    } else {
      for (const side of [-1, 1])
        add('box', side * (faceWidth / 2 + 0.8), h / 2 + 1.79, 0.84, 1.44, h - 2.88, 1.08, paint)
      add('box', 0, h + 0.21, 0.71, faceWidth + 3.1, 0.56, 1.36, paint)
    }
    halo(batch, x + 2.75 * s, y + 3.12, z + 2.75 * c, 5.35, '#ffc990', 0.24)
  }
}
