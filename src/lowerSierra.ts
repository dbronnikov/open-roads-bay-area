import type { Batches } from './batch'
import type { Flat } from './ground'
import { STRIDE, type Terrain } from './map.ts'
import type { halo } from './signs'
import { piedmontTree } from './piedmontTrees'
import { lowerBank } from './lowerSierraBank'
import { grove, lamps, point, streetTrees, walks, walls } from './lowerSierraPlan'

// The district containing the width change owns the whole strip. All
// detail shares the existing Lambert materials and unloads with that cell.
export function lowerSierra(batch: Batches, map: Terrain, key: number, decor: Flat, glow: typeof halo) {
  if (key !== 18 + 20 * STRIDE) return
  const mobile = document.documentElement.classList.contains('touch-ui')
  const day = location.search.includes('daylight')
  const h = (s: number, u: number) => map.height(...point(s, u))
  lowerBank(batch, map, mobile)
  if (!batch.parts.has('piedmontTree'))
    batch.parts.set('piedmontTree', { geo: piedmontTree(mobile), mat: batch.parts.get('oak0')!.mat })
  for (const group of [grove, streetTrees])
    group.forEach(([s, u, y, w], i) => {
      const [x, z] = point(s, u)
      const tint =
        group === grove
          ? ['#e1ce94', '#b9cdad', '#c3b97a', '#afc98d'][i % 4]
          : i >= 5
            ? '#c2d6ca'
            : i === 3
              ? '#f3ad91'
              : '#d6e0a8'
      batch.shape('piedmontTree', x, h(s, u) - 0.06, z, w, y, w * (0.88 + 0.1 * Math.sin(s)), tint, s * 0.79)
    })

  // Interpret broad low returns on the 2020 survey as a clipped
  // hedge on the high shoulder and a rougher understory opposite it.
  function brush(s: number, u: number, width: number, height: number, tint: string) {
    const [x, z] = point(s, u)
    batch.shape('shrub0', x, h(s, u) - 0.09, z, width, height, width * 0.85, tint, s * 1.91)
  }
  for (let i = 0; i < 27; i++) {
    const s = -210.2 + 1.39 * i
    brush(s, 6.27 + 0.12 * Math.sin(i), 2.67, 1.76 + 0.17 * Math.cos(i), i % 2 ? '#b9cc86' : '#d3cb8c')
  }
  for (let i = 0; i < 41; i++) {
    const s = -117.3 + i * 1.55
    brush(
      s,
      -7.8 + 1.32 * Math.sin(i * 1.06),
      2.3 + 0.6 * Math.sin(i),
      1.42 + 0.73 * Math.cos(i * 1.86),
      i % 3 ? '#9aa879' : '#c6bd72',
    )
  }

  // Align the rails, coping and short curb sections with the grade.
  function rail(s: number, t: number, u: number, rise: number, depth: number, width: number, color: string) {
    const a = h(s, u) + rise,
      b = h(t, u) + rise
    const [x, z] = point((s + t) * 0.5, u)
    const o = batch.obj
    o.position.set(x, (a + b) / 2, z)
    o.rotation.set(0, (-5 * Math.PI) / 6, Math.atan2(b - a, t - s))
    o.scale.set(Math.hypot(t - s, b - a) + 0.01, depth, width)
    batch.put('box', color)
  }
  for (const [start, end, u] of walks) {
    const n = Math.ceil((end - start) / 1.78)
    for (let i = 0; i < n; i++) {
      const a = start + ((end - start) * i) / n,
        b = start + ((end - start) * (i + 1)) / n
      const rise = i === 0 || i === n - 1 ? 0.043 : 0.121
      rail(a, b, u, rise - 0.145, 0.29, 0.197, i % 3 ? '#bbafa1' : '#c8baa7')
    }
  }
  for (const [start, end, u, top] of walls) {
    const n = Math.ceil((end - start) / 2.23)
    for (let i = 0; i < n; i++) {
      const a = start + ((end - start) * i) / n,
        b = start + ((end - start) * (i + 1)) / n
      rail(a, b, u, 0.05, 0.55, 0.26, '#9e8975')
      // Vertical battens above a continuous footing, capped in shorter
      // sections. Leave the heights of individual courses approximate.
      rail(a, b, u, (top + 0.19) / 2, top - 0.27, 0.122, '#584034')
      for (let j = 0; j < 12; j++) {
        const s = a + ((b - a) * (j + 0.5)) / 12
        const [x, z] = point(s, u)
        batch.shape(
          'box',
          x,
          h(s, u) + (top + 0.22) / 2,
          z,
          (b - a) / 12 - 0.012,
          top - 0.22,
          0.157,
          ['#96644b', '#835543', '#956549', '#a37657'][(i * 3 + j * 7) % 4],
          Math.PI / 6,
        )
      }
      rail(a, b, u, top - 0.077, 0.055, 0.187, '#503f40')
      rail(a, b, u, top, 0.078, 0.23, '#bd936c')
      const [x, z] = point(a, u)
      batch.shape('box', x, h(a, u) + top / 2, z, 0.158, top + 0.19, 0.202, '#76584a', Math.PI / 6)
    }
  }

  // Three San José steel poles with 8 ft arms. Emit into the existing
  // ground texture only at night or dusk, without additional scene lights.
  for (const [s, u] of lamps) {
    const y = h(s, u),
      sign = Math.sign(u)
    const pos = (reach: number, rise: number) => {
      const [x, z] = point(s, u - reach * sign)
      return [x, y + rise, z]
    }
    const [x, z] = point(s, u)
    batch.shape('cylinder', x, y + 0.24, z, 0.35, 0.85, 0.35, '#696170')
    batch.shape('cylinder', x, y + 2.3, z, 0.202, 4.6, 0.202, '#898995')
    batch.shape('cylinder', x, y + 6.18, z, 0.137, 3.21, 0.137, '#a8a7a5')
    batch.beam(pos(0, 7.57), pos(0.82, 8.07), 0.115, '#8a8989')
    batch.beam(pos(0.82, 8.07), pos(2.44, 8.2), 0.093, '#aaa9ab')
    const [a, b, d] = pos(2.44, 8.19)
    batch.shape('box', a, b, d, 0.38, 0.16, 0.72, '#635e6a', Math.PI / 6)
    batch.shape('box', a, b - 0.096, d, 0.314, 0.07, 0.58, day ? '#dad9ca' : '#fff4cf', Math.PI / 6, !day)
    if (!day) {
      glow(batch, a, b - 0.15, d, 3.18, '#ffc78c', 0.7)
      decor.lights.push([a, d, 11.2])
    }
  }
}
