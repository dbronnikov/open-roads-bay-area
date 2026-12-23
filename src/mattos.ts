import { Color } from 'three'
import type { Lot, Terrain } from './map'
import type { Batches } from './batch'
import type { Vertex } from './roof'
import { footprint } from './businessEvidence.ts'
import { mattosWalk } from './mattosWalk.ts'

export type Panels = { quad(a: Vertex, b: Vertex, c: Vertex, d: Vertex, color: Color, top?: Color): void }
type Point = (u: number, h: number, d: number) => Vertex

const orange = '#ed6522', edge = '#ff9134', charcoal = '#343c49', concrete = '#b8bbc0'

// The 2020 Santa Clara 3DEP returns show a covered span at about 8 m
// over grade behind the two street elevations. Exterior silhouette only.
function span(batch: Batches, base: number) {
  const add = batch.frame(-1243.25, base, 3282.7, .13)
  for (const [h, depth, color] of [[4.12, .36, orange], [7.94, .24, charcoal], [8.11, .12, concrete]] as const)
    add('box', 0, h, 0, 5.45, depth, 14.4, color)
  for (const side of [-1, 1]) {
    const x = side * 2.52
    for (const z of [-5.75, -.1, 5.55]) add('box', x, 6.07, z, .16, 3.82, .18, orange)
    for (let i = 0; i < 54; i++) add('box', x, 4.87, (i - 26.5) * .26, .055, 1.18, .05, orange)
    add('box', x, 5.48, 0, .105, .09, 14.15, edge)
    add('box', x, 7.69, 0, .21, .26, 14.15, orange)
  }
  // West return meets the projecting part of the lower wing.
  add('box', -2.15, 4.12, -5.92, 4.7, .36, 2.28, orange)
  add('box', -2.15, 7.94, -5.92, 4.7, .24, 2.28, charcoal)
}

export function mattosFront(b: Lot, batch: Batches, map: Terrain, shell: Panels, glass: Panels) {
  const north = b.osmId === 1217462013
  if (b.plan || b.suites || b.roof == null || footprint(b.ring) !== (north ? 4164426724 : 693733181)) return
  if (north) {
    span(batch, b.base!)
    mattosWalk(batch, map, shell)
  }

  // Surface dispatch only. Retain the original roofs, wall contacts,
  // shadow and seeded choices for all the elevations facing away.
  return (i: number, w: number, pt: Point, yaw: number) => {
    if (!(north ? [0, 4, 5, 7] : [5, 6, 8, 10, 11]).includes(i)) return false
    const add = batch.frame(...pt(0, 0, 0), yaw)
    const panel = (u: number, y: number, t: number, width: number, h: number, color: string, shine = false, gain = .86) => {
      const right = u + width / 2, left = u - width / 2
      const tint = new Color(color)
      const surface = shine ? glass : shell
      surface.quad(pt(left, y, t), pt(right, y, t), pt(right, y + h, t), pt(left, y + h, t),
        tint.clone().multiplyScalar(gain), tint)
    }
    const low = north && (i === 0 || i === 7)
    const pier = north && i === 5
    const end = !north && (i === 11 || i === 5)
    const inset = !north && i === 8
    const h = low ? 5.72 : north ? 9.65 : 9.94
    const face = inset ? orange : pier || end ? '#92989e' : '#e0dfda'
    panel(0, -1.45, .045, w, h + 1.45, face, false, .69)
    // High and low parapets above the baked roof planes.
    add('box', 0, h - 1, -.1, w, 2, .27, face)
    add('box', 0, h + .04, -.08, w + .09, .12, .39, charcoal)
    panel(0, -.6, .063, w, 1.03, '#62666a')
    for (let x = -w / 2 + 2.25; x < w / 2; x += 2.25)
      panel(x, .43, .061, .029, h - .43, '#777c83')

    // Leave the tall solid panel unlettered. The school's art is not part of this model.
    if (pier) {
      add('box', w / 2 - .47, 4.56, .15, .86, 9.28, .34, orange)
      panel(-.26, .73, .084, w - 2.17, 2.41, charcoal)
      for (let k = -1; k <= 1; k++) panel(-.26 + 2.32*k, .84, .113, 2.22, 2.17, '#637e92', true, .46)
      return true
    }
    const count = Math.max(2, Math.round(w / (end ? 6.5 : 3.55)))
    const step = (w - 1.5) / count
    for (let j = 0; j < (low ? 1 : 2); j++) {
      const sill = j ? 5.25 : .84
      const height = j ? 2.15 : 2.4
      if (!end) panel(0, sill - .23, .073, w - .79, height + .46, inset ? charcoal : '#59646d')
      for (let k = 0; k < count; k++) {
        const x = (k - (count - 1) / 2) * step
        const size = step * (end ? .56 : .9)
        const warm = (k + 3*i + j) % 5 === 1
        panel(x, sill - .095, .088, size + .18, height + .19, charcoal)
        panel(x, sill, .112, size, height, warm ? '#ffdc9d' : '#7196ae', true, warm ? .68 : .34)
        panel(x, sill + height - .48, .134, size, .069, charcoal)
        panel(x, sill, .136, .075, height, charcoal)
        add('box', x, sill + height + .13, .33, size + .22, .12, .7, end ? orange : concrete)
        if (k && !end) add('box', x - step / 2, sill + height / 2, .25, .14, height + .43, .46, face)
      }
    }
    if (end) {
      add('box', (i === 11 ? -1 : 1) * (w / 2 - 1.04), 4.91, .1, 1.9, 9.84, .22, orange)
    } else if (!inset) {
      const reach = low ? 1.32 : 1.06
      add('box', 0, 3.76, reach / 2, w - .18, .23, reach, charcoal)
      add('box', 0, 3.79, reach, w - .14, .24, .085, orange)
      for (let k = 1; k < count; k += 2)
        add('box', (k - count / 2) * step, 3.63, .65, .78, .054, .15, '#ffd195', 0, true)
    }
    return true
  }
}
