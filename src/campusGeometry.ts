import * as T from 'three'
import type { Batches } from './batch'
import type { Flat } from './ground'
import type { Terrain, Lot } from './map'
import { decodeRoof, type Vertex } from './roof'
import { sign, halo } from './signs'
import type { Block } from './storefronts'

export type Point = [number, number]
const opaque = new T.MeshLambertMaterial({ side: T.DoubleSide, vertexColors: true })
const unlit = new T.MeshBasicMaterial({ side: T.DoubleSide, vertexColors: true })

// Two static meshes per site for sloping walls, glass, trim and roof planes.
// The game already batches repeated posts, details and plantings by cell.
class Skin {
  pos: number[] = []
  rgb: number[] = []
  tint = new T.Color()
  vertex(p: Vertex, color: string) {
    this.pos.push(...p)
    const c = this.tint.set(color)
    this.rgb.push(c.r, c.g, c.b)
  }
  quad(a: Vertex, b: Vertex, c: Vertex, d: Vertex, low: string, high = low) {
    for (const p of [a, b, c, a, c, d]) this.vertex(p, p === a || p === b ? low : high)
  }
  finish(batch: Batches, mat: T.Material) {
    if (!this.pos.length) return
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(this.rgb, 3))
    if (mat === opaque) g.computeVertexNormals()
    g.computeBoundingBox()
    const mesh = new T.Mesh(g, mat)
    g.boundingBox!.getCenter(mesh.position)
    g.translate(-mesh.position.x, -mesh.position.y, -mesh.position.z)
    batch.attach(mesh)
  }
}

export function model(batch: Batches, map: Terrain, decor: Flat, block: Block) {
  const shell = new Skin(),
    light = new Skin()
  const ground = (x: number, z: number) => map.height(x, z)
  const shade = (x: number, z: number, r: number) => decor.shadows.push([x, z, r])
  function tree(x: number, z: number, h: number, kind: 'oak' | 'cypress' | 'shrub' = 'oak', width = h) {
    const side = Math.abs(Math.floor(x + z)) % 2
    batch.shape(
      kind + side,
      x,
      ground(x, z) - 0.09,
      z,
      width,
      h,
      width,
      side ? '#fff1db' : '#c6ddcb',
      x * 0.84,
    )
    shade(x - 0.18 * h, z, Math.min(5, width * 0.51))
    if (kind !== 'shrub') block(x, z, 0.34, 0.34)
  }
  // u increases to screen right, v toward the viewer on the outside.
  function frame(x: number, z: number, yaw: number, y = ground(x, z)) {
    const c = Math.cos(yaw),
      s = Math.sin(yaw)
    const at = (u: number, v: number): Point => [x + c * u + s * v, z - s * u + c * v]
    const pt = (u: number, h: number, v: number): Vertex => [x + c * u + s * v, y + h, z - s * u + c * v]
    const box = (
      u: number,
      h: number,
      v: number,
      w: number,
      t: number,
      d: number,
      color: string,
      lit = false,
    ) => batch.shape('box', ...pt(u, h, v), w, t, d, color, yaw, lit)
    const solid = (u: number, v: number, w: number, d: number) => block(...at(u, v), w, d, yaw)
    const pane = (
      u: number,
      lo: number,
      hi: number,
      v: number,
      w: number,
      low: string,
      top = low,
      lit = false,
    ) => {
      const a = u - w / 2,
        b = u + w / 2
      ;(lit ? light : shell).quad(pt(a, lo, v), pt(b, lo, v), pt(b, hi, v), pt(a, hi, v), low, top)
    }
    const lettering = (
      u: number,
      h: number,
      v: number,
      w: number,
      t: number,
      label: string,
      bg: string,
      fg = '#fff0cf',
    ) => sign(batch, ...pt(u, h, v), yaw, w, t, label, bg, fg, 'bold', false)
    const paving = (u: number, v: number, w: number, d: number, color = '#9b9092', grass = false) => {
      const [x, z] = at(u, v)
      decor.paving.push({ x, z, w, d, yaw: -yaw, color, grass })
    }
    const glow = (u: number, h: number, v: number, r = 2.4) => {
      halo(batch, ...pt(u, h, v), r, '#ffbd72', 0.25)
      decor.lights.push([...at(u, v), r * 1.2])
    }
    // A stepped plinth follows the terrain. Glazing reflects the warm
    // sky high in each bay and drops to a dark sill at eye level.
    function glass(
      u: number,
      w: number,
      lo: number,
      hi: number,
      n: number,
      tint: string,
      v = 0.07,
      warmEvery = 5,
    ) {
      const pitch = w / n,
        bar = Math.min(0.085, pitch * 0.075)
      pane(u, lo - 0.09, hi + 0.09, v, w + 0.17, '#252938')
      for (let i = 0; i < n; i++) {
        const a = u - w / 2 + (i + 0.5) * pitch,
          hot = (i + 2) % warmEvery === 0
        const horizon = hi - (hi - lo) * 0.29
        pane(
          a,
          lo,
          horizon,
          v + 0.025,
          pitch - bar,
          hot ? '#926152' : '#283450',
          hot ? '#ffd596' : '#788ea5',
          true,
        )
        pane(
          a,
          horizon,
          hi,
          v + 0.025,
          pitch - bar,
          hot ? '#ffda9c' : '#79849a',
          hot ? '#da9069' : '#3f516b',
          true,
        )
        if (hot) pane(a, horizon + 0.05, horizon + 0.11, v + 0.034, pitch * 0.68, '#fff2bc', undefined, true)
        pane(a, lo + (hi - lo) * 0.72, lo + (hi - lo) * 0.72 + 0.065, v + 0.044, pitch, tint)
        if (i) box(a - pitch / 2, (lo + hi) / 2, v + 0.055, bar, hi - lo + 0.1, 0.11, tint)
      }
      box(u, lo - 0.06, v + 0.05, w + 0.2, 0.11, 0.24, tint)
    }
    function doors(u: number, v: number, color: string, wood = false) {
      const low = ground(...at(u, v)) - y
      box(u, low + 1.19, v, 2.69, 2.67, 0.21, '#282336')
      for (const side of [-1, 1]) {
        const a = u + side * 0.63
        box(a, low + 1.18, v + 0.13, 1.22, 2.44, 0.12, color)
        pane(
          a,
          low + (wood ? 1.15 : 0.36),
          low + 2.24,
          v + 0.202,
          wood ? 0.31 : 1.02,
          '#634b4a',
          '#ffd69b',
          true,
        )
        box(u + side * 0.14, low + 1.11, v + 0.25, 0.048, 0.51, 0.1, '#ffdda2')
        box(a, low + 0.14, v + 0.2, 1.15, 0.14, 0.04, '#928288')
      }
    }
    function canopy(
      u: number,
      v: number,
      w: number,
      d: number,
      h: number,
      color: string,
      post: string,
      count = 2,
    ) {
      box(u, h, v + d * 0.5, w, 0.27, d, color)
      box(u, h - 0.18, v + d * 0.5, w - 0.22, 0.14, d - 0.22, '#595265')
      box(u, h + 0.165, v + d * 0.5, w + 0.08, 0.07, d + 0.1, '#e7ddcf')
      for (let i = 0; i < count; i++) {
        const a = u + (i / (count - 1) - 0.5) * (w - 0.92),
          b = v + d - 0.43
        const floor = ground(...at(a, b)) - y - 0.35
        box(a, (h + floor) / 2, b, 0.18, h - floor, 0.19, post)
        box(a, floor + 0.42, b, 0.33, 0.84, 0.34, '#aa9690')
        solid(a, b, 0.34, 0.34)
      }
      const n = Math.max(1, Math.round(w / 4))
      for (let j = 0; j < n; j++)
        box(u + ((j + 0.5) / n - 0.5) * w, h - 0.26, v + d - 0.53, 0.82, 0.055, 0.23, '#ffe0a0', true)
    }
    function bed(u: number, v: number, w: number, depth = 1.35, rise = 1) {
      paving(u, v, w + 0.35, depth + 0.3, '#bdac97')
      paving(u, v, w, depth, '#644f51')
      const n = Math.ceil(w / 1.08)
      for (let j = 0; j < n; j++)
        tree(...at(u + ((j + 0.5) / n - 0.5) * w, v), (0.74 + ((j * 13) % 5) * 0.087) * rise, 'shrub', 1.45)
    }
    function rail(u: number, v: number, w: number, color: string, height = 1.26) {
      const n = Math.ceil(w / 2.6)
      for (let i = 0; i <= n; i++) {
        const a = u + w * (i / n - 0.5),
          b = a + w / n
        const floor = ground(...at(a, v)) - y
        box(a, floor + height / 2 - 0.05, v, 0.089, height + 0.25, 0.092, color)
        if (i === n) break
        for (const h of [0.24, height])
          batch.beam(pt(a, floor + h, v), pt(b, ground(...at(b, v)) - y + h, v), 0.076, color, 'box')
        for (let j = 1; j < 9; j++)
          box(a + ((w / n) * j) / 9, floor + height * 0.55, v, 0.046, height - 0.09, 0.05, color)
      }
      solid(u, v, w, 0.11)
    }
    return { at, pt, box, solid, pane, lettering, paving, glow, glass, doors, canopy, bed, rail }
  }
  function edge(a: Point, b: Point, y: number) {
    const w = Math.hypot(b[0] - a[0], b[1] - a[1])
    return { ...frame((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.atan2(a[1] - b[1], b[0] - a[0]), y), w }
  }
  // Extrude exactly along the public outline. Facades receive outward
  // normals regardless of the winding of the corresponding OSM way.
  function flat(plan: Point[], y: number, h: number, wall: string, roof: string, accent: string, base = -3) {
    const verts = plan.map(([x, z]) => new T.Vector2(x, z))
    const cw = T.ShapeUtils.isClockWise(verts)
    for (const tri of T.ShapeUtils.triangulateShape(verts, []))
      for (const i of tri) shell.vertex([plan[i][0], y + h, plan[i][1]], roof)
    return plan.map((a, i) => {
      const b = plan[(i + 1) % plan.length],
        f = cw ? edge(a, b, y) : edge(b, a, y)
      f.pane(0, base, h, 0, f.w, '#67596a', wall)
      f.box(0, h - 0.13, 0, f.w + 0.06, 0.27, 0.27, accent)
      f.box(0, h + 0.015, 0, f.w + 0.09, 0.062, 0.34, roof)
      if (base <= 0) f.solid(0, 0, f.w, 0.15)
      return f
    })
  }
  // Keep the actual 3DEP crease lines including the broken roof at St John.
  function fitted(lot: Lot, roofs: Uint16Array, wall: string) {
    const { points, indices, perimeter } = decodeRoof(lot, roofs)
    const roof = '#' + lot.rgb!.toString(16).padStart(6, '0')
    for (const i of indices) shell.vertex(points[i], roof)
    for (let i = 0; i < perimeter; i++) {
      const a = points[i],
        b = points[(i + 1) % perimeter]
      const width = Math.hypot(a[0] - b[0], a[2] - b[2])
      if (width < 0.04) continue
      const low = lot.base! - 2.4
      shell.quad([a[0], low, a[2]], [b[0], low, b[2]], b, a, '#705a5b', wall)
      batch.beam(a, b, 0.19, '#59424a', 'box')
      block((a[0] + b[0]) / 2, (a[2] + b[2]) / 2, width, 0.17, Math.atan2(a[2] - b[2], b[0] - a[0]))
    }
  }
  return {
    batch,
    ground,
    shade,
    tree,
    frame,
    edge,
    flat,
    fitted,
    shell,
    light,
    finish() {
      shell.finish(batch, opaque)
      light.finish(batch, unlit)
    },
  }
}
export type Model = ReturnType<typeof model>
export type Front = ReturnType<Model['frame']>
