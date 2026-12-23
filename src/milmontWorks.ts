import { Color } from 'three'
import { footprint } from './businessEvidence.ts'
import type { Add, Batches } from './batch'
import type { Lot, Terrain } from './map'
import type { Vertex } from './roof'

// Southwest side of Milmont, north of Dixon Landing. The operator plan,
// 2022 NAIP and 2020 3DEP show a projecting entrance flanked by lower
// single-storey wings. Bay divisions, colours and lighting are estimated.
export function isMilmontWorks(b: Lot) {
  return b.osmId === 174668791 && b.base === 4.2 && footprint(b.ring) === 2428466776
}

type Shell = {
  quad(a: Vertex, b: Vertex, c: Vertex, d: Vertex, color: Color, top?: Color): void
}
type Wall = {
  mx: number
  mz: number
  w: number
  add: Add
  pos(u: number, h: number, out: number): Vertex
  panel(u: number, h: number, out: number, width: number, height: number, color: string, lit?: boolean, shade?: number): void
}

export function milmontWall(b: Lot, batch: Batches, map: Terrain, shell: Shell, wall: Wall) {
  const { mx, mz, w, add, pos, panel } = wall
  const edge = b.ring.findIndex(([x, z], i) => {
    const [a, d] = b.ring[(i + 1) % b.ring.length]
    return (x + a) * 0.5 === mx && (z + d) * 0.5 === mz
  })
  if (edge < 0 || edge > 6) return false // Leave all three rear runs alone.
  const portal = edge >= 2 && edge <= 4
  const end = edge === 0 || edge === 6
  const cap = portal ? 7.84 : 7.16
  const stone = '#e0dcd2', trim = '#aaa7a2', joint = '#969289', frame = '#263849'
  const day = typeof location !== 'undefined' && location.search.includes('daylight')
  const box = (u: number, h: number, out: number, width: number, rise: number, depth: number, color: string) =>
    add('box', u, h, out, width, rise, depth, color)
  panel(0, 2.83, 0.038, w, 7.64, stone, false, 0.64)
  // Cover the old thin eave without changing the fitted roof or its contacts.
  box(0, (cap + 6.25) / 2, -0.02, w + 0.075, cap - 6.25, 0.36, stone)
  box(0, cap - 0.055, -0.025, w + 0.14, 0.115, 0.44, trim)
  panel(0, 0.11, 0.061, w, 0.85, '#89847e', false, 0.48)
  panel(0, 5.12, 0.072, w, 0.12, trim)
  panel(0, 5.24, 0.078, w, 0.067, '#fff4df')
  panel(0, cap - 0.51, 0.176, w, 0.081, joint)
  const count = portal ? 1 : Math.round(w / 7.65)
  const pitch = w / count
  for (let j = 1; j < count; j++) {
    const u = j * pitch - w / 2
    panel(u, 3.58, 0.18, 0.065, 6.95, joint)
    panel(u + 0.065, 3.58, 0.182, 0.053, 6.95, '#fff8ee')
  }
  if (edge === 2 || edge === 4) return true

  function glass(mid: number, width: number, panes: number, entrance: boolean) {
    const sill = entrance ? 0.06 : 0.69
    const head = entrance ? 4.55 : 3.74
    const cy = (head + sill) / 2, h = head - sill, step = width / panes
    box(mid, cy, 0.113, width + 0.15, h + 0.13, 0.15, frame)
    for (let i = 0; i < panes; i++) {
      const u = mid - width / 2 + (i + 0.5) * step
      const door = entrance && Math.abs(i + 0.5 - panes / 2) < 1
      const tint = day ? ['#608490', '#638997', '#577988'][i % 3] : entrance ? '#d69962' : '#43506a'
      panel(u, cy, 0.204, step - 0.078, h - 0.044, tint, true, door ? 0.16 : 0.32)
      panel(u, head - 0.42, 0.215, step - 0.08, 0.78, day ? '#83a5ae' : entrance ? '#efc58d' : '#56657c', true, 0.75)
      if (door) {
        box(u, 0.19, 0.23, step, 0.24, 0.06, frame)
        box(u + Math.sign(mid - u) * (step / 2 - 0.17), 1.24, 0.29, 0.049, 0.85, 0.072, '#c3b9a7')
      }
    }
    box(mid, head - 0.84, 0.22, width, 0.075, 0.069, frame)
    if (!entrance) box(mid, sill - 0.085, 0.14, width + 0.3, 0.14, 0.36, trim)
  }

  if (edge === 3) {
    // Segmental arch with a deep, shaded soffit. Keep the dark glazing
    // back against the original wall and use the cell's two existing meshes.
    glass(0, 10.38, 8, true)
    const face = new Color(stone), rim = new Color('#bab1a2'), under = new Color('#726e6b')
    // Transom recessed behind the soffit, with a dark gasket along the sill.
    panel(0, 5.16, 0.192, 10.38, 1.21, day ? '#7095a0' : '#cc955e', true, 0.35)
    for (let i = -3; i <= 3; i++) box(i * 10.38 / 8, 5.13, 0.211, 0.069, 1.1, 0.044, frame)
    box(0, 4.58, 0.219, 10.43, 0.093, 0.071, frame)
    const rise = (u: number) => 4.35 + 1.23 * (1 - (u / 5.3) ** 2)
    for (let i = 0; i < 16; i++) {
      const l = (i - 8) * 5.3 / 8, r = (i - 7) * 5.3 / 8
      const a = rise(l), d = rise(r)
      shell.quad(pos(l, a, 0.87), pos(r, d, 0.87), pos(r, 6.54, 0.87), pos(l, 6.54, 0.87), face)
      shell.quad(pos(l, a, 0.08), pos(r, d, 0.08), pos(r, d, 0.87), pos(l, a, 0.87), under)
      shell.quad(pos(l, a, 0.89), pos(r, d, 0.89), pos(r, d + 0.19, 0.89), pos(l, a + 0.19, 0.89), rim)
    }
    box(0, 6.57, 0.46, 10.6, 0.14, 0.91, trim)
    for (const side of [-1, 1]) {
      const u = side * (w / 2 + 5.3) * 0.5
      box(u, 3.14, 0.425, w / 2 - 5.3, 6.98, 0.91, stone)
      box(u, 0.35, 0.46, w / 2 - 5.25, 0.93, 0.96, trim)
      box(u, 4.28, 0.47, w / 2 - 5.21, 0.14, 1.02, trim)
    }
    verge(batch, map, shell)
  } else {
    // Sparse panes on the end returns. Inboard blank tilt-up panels
    // separate the ribbons from the projecting centre bay.
    for (let j = 0; j < count; j++) {
      const u = (j + 0.5) * pitch - w / 2
      const corner = edge === 0 ? j === 0 : j === count - 1
      const blank = j === 2 || (edge === 1 && j === 5)
      if (end ? !corner : blank) continue
      glass(u, pitch - 1.15, 5, false)
      box(u, 3.91, 0.13, pitch - 0.86, 0.17, 0.4, '#c7c4b9')
    }
  }
  return true
}

// u increases northwest along the street, v southwest into the frontage.
// The southeast end curves away from the tangent just before the apron.
const walk = (u: number) => Math.max(0, (-47.6 - u) * 0.051, 1 + (-67.9 - u) * 0.105)
function verge(batch: Batches, map: Terrain, shell: Shell) {
  function point(u: number, v: number, h: number): Vertex {
    const x = -3015.92 - 0.79954 * u - 0.60061 * v
    const z = -2397.48 - 0.60061 * u + 0.79954 * v
    return [x, map.height(x, z) + h, z]
  }
  const face = new Color('#787379'), top = new Color('#d1c9bc')
  function curb(u: number, v: number, t: number): Vertex {
    const drop = Math.min(1, (u + 70.3) / 2.1, (47.4 - u) / 2.1)
    return point(u, walk(u) + v, t > 0 ? 0.025 + 0.108 * drop : -0.14)
  }
  for (let i = 0; i < 60; i++) {
    const a = -70.3 + i * 117.7 / 60, b = -70.3 + (i + 1) * 117.7 / 60
    const p = curb(a, 6.45, 1), q = curb(b, 6.45, 1)
    shell.quad(curb(a, 6.45, 0), curb(b, 6.45, 0), q, p, face, top)
    shell.quad(p, q, curb(b, 6.76, 1), curb(a, 6.76, 1), top)
    shell.quad(curb(b, 6.76, 0), curb(a, 6.76, 0), curb(a, 6.76, 1), curb(b, 6.76, 1), face)
  }
  // Broken planting at the feet of the surveyed crowns. No evidence
  // for a continuous fence or gate across this frontage.
  for (const [u, v, n] of [[-65, 11.8, 5], [-56, 11.8, 5], [-33, 12.3, 4], [-4, 12, 5],
    [24, 12, 4], [39, 11.35, 4], [-19, 29.7, 3], [-6, 28.4, 3]]) {
    for (let i = 0; i < n; i++) {
      const [x, y, z] = point(u + 1.14 * i, v + Math.sin(i * 1.4) * 0.26, -0.09)
      batch.shape('shrub' + (i % 2), x, y, z, 1.92, 0.72 + (i % 3) * 0.17, 1.48, '#e2d8ae', i * 2.4)
    }
  }
}

// Paint only the public walk and the two existing crossings (384316987).
// No driveway flag, parking polygons or new connections.
export function paintMilmontWalk(ctx: CanvasRenderingContext2D, x: number, z: number, size: number) {
  if (x > -2950 || x + size < -3076 || z > -2330 || z + size < -2434) return
  ctx.save()
  ctx.transform(-0.79954, -0.60061, -0.60061, 0.79954, -3015.92, -2397.48)
  const slab = (a: number, b: number, v: number, d: number, tone: string) => {
    ctx.fillStyle = tone
    ctx.beginPath()
    ctx.moveTo(a, walk(a) + v)
    ctx.lineTo(b, walk(b) + v)
    ctx.lineTo(b, walk(b) + v + d)
    ctx.lineTo(a, walk(a) + v + d)
    ctx.fill()
  }
  const breaks = [-70.3, -67.9, -47.6, 47.4]
  for (let j = 1; j < breaks.length; j++) {
    const a = breaks[j - 1], b = breaks[j]
    slab(a, b, 8.41, 3.17, '#526354')
    slab(a, b, 6.58, 1.82, '#a39c97')
    slab(a, b, 6.75, 0.11, '#716d74')
  }
  for (let u = -68; u < 47; u += 2.44) slab(u, u + 0.064, 6.86, 1.54, '#756e70')
  for (const mid of [-76, 53.1]) {
    ctx.beginPath()
    for (const [s, t] of [[-5.7, 6.36], [5.7, 6.36], [3.61, 10.98], [-3.61, 10.98]])
      ctx.lineTo(mid + s, walk(mid + s) + t)
    ctx.closePath()
    ctx.fillStyle = '#938d89'
    ctx.fill()
    for (const u of [-1.9, 1.9]) slab(mid + u, mid + u + 0.091, 6.52, 4.43, '#68616b')
    slab(mid - 4.6, mid + 4.6, 8.43, 0.11, '#68616b')
  }
  ctx.restore()
}
