import { Color } from 'three'
import { footprint } from './businessEvidence.ts'
import type { Lot } from './map.ts'
import type { Vertex } from './roof.ts'

type Skin = {
  quad(a: Vertex, b: Vertex, c: Vertex, d: Vertex, color: Color, top?: Color): void
}

const frame = new Color(0x252b35)
const reveal = new Color(0x39363a)
const metal = new Color(0x656467)
const bronze = new Color(0xac8970)
const warm = new Color(0xefbd87)
const tile = new Color(0x966552)
const clay = new Color(0xa97259)
const ridge = new Color(0xc28a68)
const cedar = new Color(0xb97847)
const wood = new Color(0x8f5535)

// 888 E Tasman. Clockwise from the street-side west corner. The OSM
// perimeter remains the contact line. All recesses run into the building.
export function tasmanOffice(b: Lot, shell: Skin, glass: Skin, foot: number) {
  if (b.osmId !== 505907824 || b.suites || footprint(b.ring) !== 90968549) return false
  const span = 54.842, depth = 54.104, base = b.base!
  const [sw, se, ne, nw] = b.ring
  function point(u: number, h: number, v: number): Vertex {
    const s = u / span, t = v / depth
    return [
      nw[0] + s * (ne[0] - nw[0]) + t * (sw[0] - nw[0]),
      base + h,
      nw[1] + s * (ne[1] - nw[1]) + t * (sw[1] - nw[1]),
    ]
  }

  // 2020 3DEP sections put the hip crest 10–11 m in from the drip
  // edge, a metre above the white membrane visible in 2022 NAIP.
  const inset = 10.65, lip = 7.82, crest = 11.27, deck = 10.1
  shell.quad(point(inset, deck, inset), point(inset, deck, depth - inset),
    point(span - inset, deck, depth - inset), point(span - inset, deck, inset), new Color(0xc9c6bf))

  for (let side = 0; side < 4; side++) {
    const width = side % 2 ? depth : span
    function p(u: number, h: number, d = 0) {
      if (side === 0) return point(u, h, d)
      if (side === 1) return point(span - d, h, u)
      if (side === 2) return point(span - u, h, depth - d)
      return point(d, h, depth - u)
    }
    function panel(l: number, r: number, lo: number, hi: number, d: number,
      color: Color, top = color, surface = shell) {
      surface.quad(p(r, lo, d), p(l, lo, d), p(l, hi, d), p(r, hi, d), color, top)
    }
    function ledge(l: number, r: number, h: number, front: number, back: number, color: Color) {
      shell.quad(p(r, h, front), p(l, h, front), p(l, h, back), p(r, h, back), color)
    }
    function jamb(u: number, lo: number, hi: number, d: number, end: number, color: Color) {
      shell.quad(p(u, lo, d), p(u, lo, end), p(u, hi, end), p(u, hi, d), color)
    }

    // Group the tile courses in pairs and shade across the pitch.
    // Individual projecting lips alias at the distance of the traffic lanes.
    const rows = 12
    for (let j = 0; j < rows; j++) {
      const a = inset * j / rows, c = inset * (j + 1) / rows
      const y = lip + (crest - lip) * j / rows
      const h = lip + (crest - lip) * (j + 1) / rows
      shell.quad(p(width - a, y, a), p(a, y, a), p(c, h, c), p(width - c, h, c),
        j === rows - 1 ? ridge : clay, tile)
    }
    panel(inset, width - inset, deck, crest, inset, metal)
    panel(0, width, 7.48, lip, 0, frame, bronze)
    ledge(0, width, 7.48, 0, .52, reveal)

    // Two floors per the city permit. Frame pitch, interior light, wood
    // reveal and trim are estimates from the operator's concept views.
    function windows(l: number, r: number, bays: number) {
      panel(l, r, foot - base, 7.48, .43, frame)
      panel(l, r, foot - base, .43, .17, reveal, metal)
      ledge(l, r, .43, .17, .43, metal)
      panel(l, r, 3.36, 4.19, .19, frame, metal)
      panel(l, r, 3.46, 3.54, .18, bronze)
      ledge(l, r, 3.36, .19, .43, frame)
      ledge(l, r, 4.19, .19, .43, metal)
      const pitch = (r - l) / bays
      for (let i = 0; i < bays; i++) {
        const x = l + i * pitch
        const pier = i % 3 === 0 ? .21 : .087
        panel(x, x + pier, .4, 7.48, .13, frame, metal)
        jamb(x, .4, 7.48, .13, .43, frame)
        jamb(x + pier, .4, 7.48, .13, .43, reveal)
        for (let floor = 0; floor < 2; floor++) {
          const lo = floor ? 4.26 : .5, hi = floor ? 7.28 : 3.29
          const a = x + pier, c = x + pitch - .034
          const lit = (Math.floor((x + 1) / 6.5) + side * 2 + floor * 3) % 7 === 2
          const tint = new Color(side % 2 ? 0x6d8596 : 0x829aab).multiplyScalar(.84 + .08 * (i % 4))
          panel(a, c, lo, hi - .63, .36, lit ? bronze : frame, lit ? warm : tint, glass)
          panel(a, c, hi - .55, hi, .36, lit ? warm : tint, lit ? warm : metal, glass)
        }
      }
    }
    if (side === 0) {
      // Low returns under the eaves at u ~13–23 m. Treat as a shaded
      // entry bay, with no projecting canopy, signage or change to access.
      const l = 13, r = 23, d = 2.74
      windows(.5, l, 6)
      windows(r, width - .5, 15)
      ledge(l, r, 7.48, .52, d, bronze)
      ledge(l, r, .06, 0, d, metal)
      panel(l, r, foot - base, .06, 0, reveal)
      panel(l, r, .06, 7.48, d, frame)
      for (const x of [l, r - .82]) {
        panel(x, x + .82, .06, 7.48, .1, wood, cedar)
        for (let i = 0; i < 12; i++) {
          const a = .1 + (d - .1) * i / 12, end = .1 + (d - .1) * (i + 1) / 12
          const plank = i % 3 === 0 ? wood : cedar
          jamb(x, .06, 7.48, a, end, plank)
          jamb(x + .82, .06, 7.48, a, end, plank)
        }
        for (let i = 1; i <= 4; i++) panel(x + i * .16, x + i * .16 + .022, .06, 7.48, .08, reveal)
      }
      for (let i = 0; i < 6; i++) {
        const a = l + .88 + i * 1.38
        panel(a, a + 1.29, .1, 2.67, d - .07, reveal, i === 2 || i === 3 ? warm : bronze, glass)
        panel(a, a + 1.29, 2.8, 6.84, d - .07, metal, warm, glass)
      }
      for (const x of [17.8, 18.12]) panel(x, x + .055, .76, 1.71, d - .16, bronze, warm)
      panel(l + .82, r - .82, 3.04, 3.43, .25, reveal, bronze)
      ledge(l + .82, r - .82, 3.04, .25, d, bronze)
      panel(l + 1, r - 1, 3.07, 3.15, .22, warm, warm, glass)
    } else windows(.5, width - .5, 26)
    // Solid corner returns close the recessed curtain wall on both faces.
    for (const a of [0, width - .5]) panel(a, a + .5, foot - base, 7.48, 0, frame, metal)
    jamb(.5, foot - base, 7.48, 0, .52, reveal)
    jamb(width - .5, foot - base, 7.48, .52, 0, reveal)
  }
  return true
}
