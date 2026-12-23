import type { Batches } from './batch'
import type { Flat } from './ground'
import type { Terrain } from './map'
import type { Block } from './storefronts'

// Metres from the NW corner of the low wing, OSM 1098086912. v runs
// back towards Calaveras. Use this frame for both the lot and the building.
export const yaw = 0.25
const c = Math.cos(yaw),
  s = Math.sin(yaw)
export function point(u: number, v: number): [number, number] {
  return [47.38 + c * u + s * v, -270.65 - s * u + c * v]
}

// 2020 Santa Clara County returns, checked against USDA NAIP 2022.
// Retain the breaks at the cross aisles. Narrow the two east edges to
// clear the game's parking lamps. Posts sit beyond the marked bay ends.
export function sportsSolar(batch: Batches, map: Terrain, decor: Flat, block: Block, night: boolean) {
  function array(u: number, v: number, w: number, length: number, rise: number, cross = false) {
    const turn = yaw + (cross ? Math.PI / 2 : 0)
    const at = (i: number, j: number) => point(u + (cross ? j : i), v + (cross ? -i : j))
    const [x, z] = at(0, 0)
    const top = map.height(x, z) + (rise > 1 ? 4.48 : 3.97)
    const tilt = Math.atan(rise / w)
    const span = Math.hypot(w, rise)
    const metal = '#a0a4a6',
      rail = '#656f7b'
    function panel(
      i: number,
      h: number,
      j: number,
      a: number,
      b: number,
      d: number,
      color: string,
      lit = false,
    ) {
      const o = batch.obj,
        [px, pz] = at(i, j)
      o.position.set(px, top + h + (i * rise) / w, pz)
      o.rotation.set(0, turn, tilt, 'YXZ')
      o.scale.set(a, b, d)
      batch.put(lit ? 'boxLit' : 'box', color)
    }
    panel(0, 0, 0, span, 0.11, length, metal)
    panel(0, 0.076, 0, span - 0.09, 0.052, length - 0.09, '#384868')
    for (let j = 2; j < length - 0.2; j += 2) panel(0, 0.11, j - length / 2, span, 0.02, 0.043, '#7584a0')
    const strips = Math.round(w / 1.62)
    for (let i = 0; i <= strips; i++) {
      const edge = (i / strips - 0.5) * (w - 0.06)
      panel(edge, 0.097, 0, 0.062, 0.047, length, '#929fb7')
      panel(edge, -0.136, 0, 0.095, 0.164, length, rail)
    }
    const posts = Math.max(2, Math.round(length / 8))
    for (let k = 0; k < posts; k++) {
      // Two short, perpendicular parking rows occupy the end bays
      // at the middle crossing. Cantilever the last panel past them.
      const inset = u < -46 ? (v > 150 && k === 0 ? 2.4 : v < 150 && k === posts - 1 ? -2.4 : 0) : 0
      const d = length * ((k + 0.5) / posts - 0.5) + inset
      const [px, pz] = at(0, d)
      const y = map.height(px, pz)
      const add = batch.frame(px, y, pz, turn)
      const h = top - y - 0.32
      add('cylinder', 0, 0.26, 0, 0.61, 0.91, 0.61, '#b6aca1')
      add('box', 0, 0.735, 0, 0.44, 0.072, 0.43, rail)
      add('box', 0, (h + 0.73) / 2, 0, 0.25, h - 0.73, 0.32, metal)
      add('box', 0, (h + 0.73) / 2, 0, 0.17, h - 0.73, 0.33, '#737e88')
      panel(0, -0.335, d, span - 0.62, 0.24, 0.15, rail)
      panel(0, -0.471, d, span - 0.57, 0.042, 0.27, metal)
      for (const side of [-1, 1]) {
        const [bx, bz] = at(side * w * 0.23, d)
        batch.beam([px, top - 1.45, pz], [bx, top - 0.42 + side * rise * 0.23, bz], 0.135, metal, 'box')
      }
      if (k % 2 === 0) {
        panel(1.09, -0.533, d, 0.87, 0.09, 0.22, night ? '#ffdfb1' : '#dedbd4', night)
        if (night) decor.lights.push([px, pz, 6])
      }
      block(px, pz, 0.61, 0.61, turn)
    }
    // Split long contact shadows at the terrain painter's culling radius.
    const pieces = Math.ceil(length / 40)
    for (let i = 0; i < pieces; i++) {
      const [sx, sz] = at(0, length * ((i + 0.5) / pieces - 0.5))
      decor.shadows.push([sx, sz, length / pieces / 2, -turn, w / 2])
    }
  }
  for (const u of [-48.42, -28.58]) {
    array(u, 189.75, u < -40 ? 10.1 : 9.38, 62.7, 0.89)
    array(u, u < -40 ? 116.5 : 120.25, u < -40 ? 10.1 : 8.4, u < -40 ? 68 : 60.5, 0.89)
  }
  array(-13, 120, 5.8, 39, 0.54)
  array(-40.7, 37.9, 12.2, 29.8, 2.13)
  array(-40.7, -13.1, 12.2, 46.4, 2.13)
  array(-4, -30.5, 10.8, 41, 1.94, true)
}
