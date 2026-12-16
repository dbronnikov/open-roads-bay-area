import { civicLight } from './civicLight'
import * as T from 'three'
import type { Batches } from './batch'
import type { Terrain } from './map'
import type { Block } from './storefronts'
import { civicXZ, civicYaw } from './civicSite'

// Elevations relative to the level entrance landing. Ground at the street
// edge is lower, so paving outside the landing samples the actual road mesh.
export const landing = 7.65
export type Plan = [number, number]
export type Vertex = [number, number, number]
export const at = ([x, z]: Plan, y: number): Vertex => [x, y, z]
export const mix = (a: Plan, b: Plan, t: number): Plan => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
export function arc(x: number, z: number, rx: number, rz: number, a: number, b: number, n: number) {
  return Array.from({ length: n + 1 }, (_, i): Plan => {
    const t = a + ((b - a) * i) / n
    return [x + rx * Math.sin(t), z + rz * Math.cos(t)]
  })
}

// A handful of draw calls for all the curved silhouettes, stone joints,
// glazing and inlaid paving, regardless of how many bays face the camera.
function surface(finish: 'stone' | 'glazing' | 'water' | 'light' | 'clear') {
  const lit = finish !== 'stone'
  const pos: number[] = [],
    rgb: number[] = []
  const tint = new T.Color()
  function vertex(p: Vertex, col: string) {
    pos.push(...p)
    tint.set(col)
    rgb.push(tint.r, tint.g, tint.b)
  }
  function quad(a: Vertex, b: Vertex, c: Vertex, d: Vertex, col: string, top = col) {
    vertex(a, col)
    vertex(b, col)
    vertex(c, top)
    vertex(a, col)
    vertex(c, top)
    vertex(d, top)
  }
  function wall(a: Plan, b: Plan, lo: number, hi: number, col: string, top = col) {
    quad(at(a, lo), at(b, lo), at(b, hi), at(a, hi), col, top)
  }
  function floor(ring: Plan[], y: number, col: string, down = false) {
    const path = ring.map(([x, z]) => new T.Vector2(x, z))
    for (const tri of T.ShapeUtils.triangulateShape(path, [])) {
      for (const i of down ? tri : tri.reverse()) vertex(at(ring[i], y), col)
    }
  }
  function commit(batch: Batches) {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
    if (!lit || finish === 'glazing') geo.computeVertexNormals()
    const Material = lit ? T.MeshBasicMaterial : T.MeshLambertMaterial
    const mat = new Material({ vertexColors: true, side: T.DoubleSide })
    if (finish === 'clear') {
      mat.transparent = true
      mat.opacity = 0.245
      mat.depthWrite = false
    } else if (finish !== 'light') civicLight(mat, finish)
    attach(batch, new T.Mesh(geo, mat))
  }
  return { quad, wall, floor, commit }
}
export function attach(batch: Batches, mesh: T.Mesh) {
  const [x, z] = civicXZ(0, 0)
  mesh.position.set(x, landing, z)
  mesh.rotation.y = civicYaw
  batch.attach(mesh)
}
export function civicModel(batch: Batches, map: Terrain, block: Block) {
  const [x, z] = civicXZ(0, 0)
  const add = batch.frame(x, landing, z, civicYaw)
  const solid = surface('stone'),
    light = surface('light')
  const glass = surface('glazing'),
    clear = surface('clear'),
    water = surface('water')
  function finish() {
    for (const part of [solid, light, glass, clear, water]) part.commit(batch)
  }
  const height = (u: number, v: number) => map.height(...civicXZ(u, v)) - landing
  function barrier(u: number, v: number, w: number, d: number, angle = 0) {
    const [a, b] = civicXZ(u, v)
    block(a, b, w, d, civicYaw + angle)
  }
  function beam(p: Vertex, q: Vertex, r: number, color: string) {
    const world = ([a, h, b]: Vertex) => {
      const [u, v] = civicXZ(a, b)
      return [u, landing + h, v]
    }
    batch.beam(world(p), world(q), r, color, 'box')
  }
  // Coordinates of a point on a bay. Positive offsets project outward.
  function bay(a: Plan, b: Plan) {
    const w = Math.hypot(b[0] - a[0], b[1] - a[1])
    const angle = Math.atan2(a[1] - b[1], b[0] - a[0])
    const point = (t: number, depth = 0): Plan => {
      const [u, v] = mix(a, b, t)
      return [u + Math.sin(angle) * depth, v + Math.cos(angle) * depth]
    }
    function bar(
      t: number,
      y: number,
      d: number,
      width: number,
      h: number,
      depth: number,
      col: string,
      lit = false,
    ) {
      const [u, v] = point(t, d)
      add('box', u, y, v, width, h, depth, col, angle, lit)
    }
    return { w, angle, point, bar }
  }
  function prism(ring: Plan[], lo: number, hi: number, col: string, roof = col, soffit = col) {
    solid.floor(ring, hi, roof)
    solid.floor(ring, lo, soffit, true)
    ring.forEach((p, i) => solid.wall(p, ring[(i + 1) % ring.length], lo, hi, col))
  }
  function label(u: number, y: number, v: number, angle: number, w: number, h: number, lines: string[]) {
    const canvas = document.createElement('canvas')
    canvas.width = 768
    canvas.height = Math.round((768 * h) / w)
    const ctx = canvas.getContext('2d')!
    const pitch = canvas.height / lines.length
    ctx.font = '500 ' + pitch * 0.86 + 'px Georgia, "Times New Roman", serif'
    ctx.textBaseline = 'middle'
    ctx.shadowColor = '#4336428c'
    ctx.shadowOffsetX = 3
    ctx.shadowOffsetY = 6
    ctx.shadowBlur = 4
    ctx.fillStyle = '#302735'
    lines.forEach((line, i) => ctx.fillText(line, 4, (i + 0.51) * pitch, 754))
    const map = new T.CanvasTexture(canvas)
    map.colorSpace = T.SRGBColorSpace
    map.anisotropy = 4
    const mat = new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false })
    const mesh = new T.Mesh(new T.PlaneGeometry(w, h), mat)
    const [x, z] = civicXZ(u, v)
    mesh.position.set(x, y + landing, z)
    mesh.rotation.y = civicYaw + angle
    batch.attach(mesh)
  }
  return { batch, add, solid, light, glass, clear, water, finish, height, barrier, beam, bay, prism, label }
}
export type CivicModel = ReturnType<typeof civicModel>
