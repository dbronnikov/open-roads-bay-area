import * as T from 'three'
import type { DeckPanels } from './decks'

type Vertex = [number, number, number]
type Face = DeckPanels['face']
export type DixonSide = {
  half: number
  length: number
  cuts: number[]
  point: (station: number, offset: number, rise: number) => Vertex
}

// Dixon Landing Road over I-880, Caltrans 37-0581. The existing carriageways
// have different row counts, bend radii and end stations. Tie their inside
// edges together, taking every change of grade from both sides. The small
// raised crown replaces the two generic inside rails visually only.
function median(face: Face, east: DixonSide, west: DixonSide) {
  const cuts = [...new Set([...east.cuts.map(d => d / east.length), ...west.cuts.map(d => 1 - d / west.length)])]
  function section(t: number) {
    const a = east.point(t * east.length, -east.half, 0)
    const b = west.point((1 - t) * west.length, -west.half, 0)
    const p = (u: number, h: number): Vertex => [
      a[0] + (b[0] - a[0]) * u,
      a[1] + (b[1] - a[1]) * u + h,
      a[2] + (b[2] - a[2]) * u,
    ]
    return [p(0, -.415), a, p(.12, .045), p(.34, .14), p(.66, .14), p(.88, .045), b, p(1, -.415)]
  }
  // Recess the closure 15 mm into the existing soffit where they overlap.
  const colors = [0x494358, 0x908189, 0xc2ad98, 0xe4cdb2, 0xaa9791, 0x706977, 0x494358]
  const rows = cuts.sort((a, b) => a - b).map(section)
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1], b = rows[i]
    colors.forEach((tint, j) => face(a[j], a[j + 1], b[j + 1], b[j], tint))
    face(a[0], a[7], b[7], b[0], 0x39354b)
  }
  for (const r of [rows[0], rows.at(-1)!]) {
    face(r[0], r[1], r[6], r[7], 0x544f64)
    face(r[1], r[2], r[5], r[6], 0x867987)
    face(r[2], r[3], r[4], r[5], 0xb6a094)
  }
}

// One mipmapped, repeating diamond weave for both screens. A transparent
// mip average keeps the highway visible even at a grazing angle.
function meshScreen() {
  const positions: number[] = [], uv: number[] = [], indices: number[] = []
  function row(bottom: Vertex, top: Vertex, d: number, height: number, first: boolean) {
    const i = positions.length / 3
    positions.push(...bottom, ...top)
    uv.push(d / .15, 0, d / .15, height / .17)
    if (!first) indices.push(i - 2, i - 1, i, i - 1, i, i + 1)
  }
  function finish() {
    const pixels = new Uint8Array(32 * 32 * 4)
    for (let y = 0; y < 32; y++)
      for (let x = 0; x < 32; x++) {
        const wire = Math.abs(Math.abs(x - 16) + Math.abs(y - 16) - 16)
        pixels.set([255, 255, 255, wire === 0 ? 240 : wire === 1 ? 194 : wire === 2 ? 44 : 0], (y * 32 + x) * 4)
      }
    const map = new T.DataTexture(pixels, 32, 32)
    map.wrapS = map.wrapT = T.RepeatWrapping
    map.magFilter = T.LinearFilter
    map.minFilter = T.LinearMipmapLinearFilter
    map.anisotropy = 4
    map.generateMipmaps = map.needsUpdate = true
    const geometry = new T.BufferGeometry()
    geometry.setIndex(indices)
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    const material = new T.MeshBasicMaterial({
      map, color: 0x43445a, transparent: true, side: T.DoubleSide, depthWrite: false, forceSinglePass: true,
    })
    const screen = new T.Mesh(geometry, material)
    screen.name = 'Dixon Landing • wire screens'
    return screen
  }
  return { row, finish }
}

// April 2020 3DEP profiles give a low solid band, sparse high returns and a
// continuous upper line. The raised walk is only on the south (eastbound)
// side. Compress its width to fit the game, keeping all relief outboard.
function parapet(face: Face, screen: ReturnType<typeof meshScreen>, side: DixonSide, south: boolean) {
  const { point, cuts, length, half } = side
  const walk = south ? 1.04 : 0, cap = south ? .94 : .87, top = south ? 2.82 : 2.71
  const p = (d: number, u: number, y: number) => point(d, half + u, y)
  const band = (a: number, b: number, u: number, y: number, v: number, h: number, tint: number) =>
    face(p(a, u, y), p(a, v, h), p(b, v, h), p(b, u, y), tint)
  const profile = (d: number) => {
    const v = (u: number, y: number) => p(d, walk + u, y)
    return [v(0, south ? .21 : 0), v(.01, south ? .28 : .11), v(.15, .43), v(.21, cap - .05),
      v(.24, cap), v(.47, cap), v(.47, -.17), v(.42, -.415), v(0, -.415)]
  }
  const colors = [0x534d61, 0x978a91, 0xb1a1a0, 0xe6ceb3, 0xd6c2b6, 0x918595, 0x645969, 0x423c53]
  for (let i = 1; i < cuts.length; i++) {
    const a = cuts[i - 1], b = cuts[i]
    if (south) {
      band(a, b, 0, -.415, 0, .13, 0x726575)
      band(a, b, 0, .13, .05, .18, 0xe8ccb2)
      band(a, b, .05, .18, walk, .21, 0xb19fa0)
      band(a, b, 0, -.415, walk, -.415, 0x423c53)
    }
    const r = profile(a), s = profile(b)
    colors.forEach((tint, j) => face(r[j], r[j + 1], s[j + 1], s[j], tint))
  }
  for (const d of [0, length]) {
    const r = profile(d)
    if (south) face(p(d, 0, -.415), p(d, 0, .18), r[0], r[8], 0x847480)
    face(r[8], r[0], r[1], r[7], 0x726576)
    face(r[1], r[2], r[6], r[7], 0x978792)
    const lip = p(d, walk + .47, cap - .05)
    face(r[2], r[3], lip, r[6], 0xb19b97)
    face(r[3], r[4], r[5], lip, 0xd8bfa6)
  }

  // End the north screen at the limits of the clear returns. Steel colour,
  // post spacing, foot plates and mesh pattern are visual estimates.
  const start = south ? .15 : 4.1, end = length - (south ? .15 : 12.6)
  const stations = [start, ...cuts.filter(d => d > start && d < end), end]
  const u = walk + .34
  stations.forEach((d, i) => {
    screen.row(p(d, u, cap + .08), p(d, u - .05, top - .03), d, top - cap - .11, i === 0)
    if (!i) return
    const a = stations[i - 1]
    band(a, d, u - .03, cap + .045, u + .03, cap + .105, 0x56546a)
    band(a, d, u - .08, top - .065, u - .08, top - .015, 0x59566a)
    band(a, d, u - .08, top - .015, u - .02, top, 0xe3c8b3)
    band(a, d, u - .02, top, u - .02, top - .065, 0x9492a2)
  })
  const n = Math.ceil((end - start) / 3.1)
  for (let j = 0; j <= n; j++) {
    const d = start + (end - start) * j / n
    const post = (w: number, y: number, h: number, shift: number) => {
      const foot = (s: number, t: number) => p(d + s * w, u + t * w, y)
      const tip = (s: number, t: number) => p(d + s * w, u + t * w - shift, h)
      for (const k of [-1, 1]) {
        face(foot(-1, k), foot(1, k), tip(1, k), tip(-1, k), 0x807e8c)
        face(foot(k, -1), foot(k, 1), tip(k, 1), tip(k, -1), k < 0 ? 0x49475d : 0xb9a59e)
      }
      face(tip(-1, -1), tip(-1, 1), tip(1, 1), tip(1, -1), 0xdbc5ae)
    }
    post(.085, cap, cap + .044, 0)
    post(.038, cap + .044, top + .012, .05)
    if (south) band(d - .016, d + .016, .05, .183, walk, .213, 0x746979)
  }
}

export function dixonOvercrossing(
  scene: T.Scene, panels: DeckPanels, concrete: T.Material, east: DixonSide, west: DixonSide,
) {
  const screen = meshScreen()
  median(panels.face, east, west)
  parapet(panels.face, screen, east, true)
  parapet(panels.face, screen, west, false)
  const edges = panels.mesh(concrete)
  edges.name = 'Dixon Landing • median and parapets'
  scene.add(edges, screen.finish())
}
