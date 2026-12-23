import { STRIDE, type Lot, type Lots, type Point, type Road, type Streets } from './map.ts'
import type { Destination } from './places.ts'

type Region = {
  id: string
  origin: number[]
  tie: number[]
  nodes: Record<number, [number, number, number]>
  roads: [number, number, Omit<Road, 'chain'>, Point[]][]
  controls: NonNullable<Streets['controls']>
  loop: number[]
  anchors: Destination[]
  peak: Point
  zones: { name: string; rings: [number, number][][] }[]
  extent: { x: number; z: number; step: number; w: number; h: number }
  ribbon: [number, number]
  words: number
}
export type Corridor = Pick<Region, 'anchors' | 'id' | 'peak' | 'zones'> & {
  loop: number[]
  east: number
  top: number
  bottom: number
  height: (x: number, z: number) => number
}

// Draw and drive on exactly the same 2 m triangulation. Most of the scenery
// east of the original grid needs only 8 m samples. The narrow graded ribbon
// overriding it uses sparse 192 m pages matching the engine's cell size.
function surface(data: Region, values: Uint16Array, city: Streets, grid: Uint16Array) {
  const { x: left, z: top, w, h, step } = data.extent
  const { size, nx, nz, x: x0, z: z0 } = city.bounds
  const stride = nx * size / 2 + 1
  const { heightOffset } = city
  const bottom = top + (h - 1) * step, east = left + (w - 1) * step
  if (values.length !== data.words || city.bounds.step !== 2 || size !== 192 ||
      x0 + nx * size !== left || top < z0 || bottom > z0 + nz * size ||
      grid.length !== stride * (nz * size / 2 + 1) || heightOffset !== 16) throw Error('Incompatible terrain')
  for (let i = 1; i < values.length; ++i) values[i] += values[i - 1]
  const pages = new Map<number, Uint16Array>()
  const [startX, startZ] = data.ribbon
  let k = w * h
  while (k < values.length) {
    const x = startX + 2 * values[k++], z = startZ + 2 * values[k++], count = values[k++]
    if (!count || x < x0 || x + 2 * count > east || z < top || z > bottom || k + count > values.length)
      throw Error('Invalid corridor row')
    for (let t = 0; t < count; ++t) {
      const u = x + 2 * t
      if (u <= left) {
        grid[(z - z0) / 2 * stride + (u - x0) / 2] = values[k++]
        continue
      }
      const i = Math.floor(u / 192), j = Math.floor(z / 192)
      const key = i + STRIDE * j
      let tile = pages.get(key)
      if (!tile) pages.set(key, tile = new Uint16Array(96 * 96))
      tile[(u - i * 192) / 2 + (z - j * 192) * 48] = values[k++]
    }
  }
  function sample(x: number, z: number) {
    const i = Math.floor(x / 192), j = Math.floor(z / 192)
    const detail = pages.get(i + STRIDE * j)?.[(x - i * 192) / 2 + (z - j * 192) * 48]
    if (detail) return detail
    const u = (x - left) / step, v = (z - top) / step
    const a = Math.min(w - 2, Math.floor(u)), b = Math.min(h - 2, Math.floor(v))
    const dx = u - a, dz = v - b, p = a + b * w
    const raw = (1 - dz) * ((1 - dx) * values[p] + dx * values[p + 1]) +
      dz * ((1 - dx) * values[p + w] + dx * values[p + w + 1])
    if (u >= 6) return raw
    // Retain *every* old edge sample, including those between coarse
    // vertices. Ease the residual away over the first six coarse columns.
    const old = grid[(z - z0) / 2 * stride + stride - 1]
    const residual = old - (1 - dz) * values[b * w] - dz * values[(b + 1) * w]
    const t = u / 6
    return raw + residual * (1 - t * t * (3 - 2 * t))
  }
  function height(x: number, z: number) {
    const u = Math.min(east, Math.max(left, x)), v = Math.min(bottom, Math.max(top, z))
    const a = Math.min(east - 2, Math.floor(u / 2) * 2), b = Math.min(bottom - 2, Math.floor(v / 2) * 2)
    const dx = (u - a) / 2, dz = (v - b) / 2
    if (!dx && !dz) return sample(a, b) * .02 - heightOffset
    return (dx + dz <= 1
      ? (1 - dx - dz) * sample(a, b) + dx * sample(a + 2, b) + dz * sample(a, b + 2)
      : (dx + dz - 1) * sample(a + 2, b + 2) + (1 - dx) * sample(a, b + 2) + (1 - dz) * sample(a + 2, b)
    ) * .02 - heightOffset
  }
  return { east, top, bottom, height }
}

export function connectCorridor(city: Streets, grid: Uint16Array, data: Region, values: Uint16Array) {
  const { points, profiles } = city
  const ids = new Map<number, number>()
  points.forEach((p, i) => { if (p[3]) ids.set(p[3], i) })
  for (const id of data.tie) {
    const p = points[ids.get(id)!]
    if (!p || p.slice(0, 3).some((v, i) => v !== data.nodes[id][i])) throw Error('Changed seam ' + id)
  }
  for (const [key, p] of Object.entries(data.nodes)) {
    const id = Number(key)
    if (data.tie.includes(id)) continue
    if (ids.has(id)) throw Error('Unexpected overlap at ' + id)
    ids.set(id, points.push([...p, id]) - 1)
  }
  for (const [a, b, props, inner] of data.roads) {
    const chain = [ids.get(a)!, ...inner.map(p => points.push(p) - 1), ids.get(b)!]
    profiles.push({ ...props, chain, region: data.id })
  }
  const loop = data.loop.map(id => ids.get(id)!)
  // Reject any missing or wrongly directed edge before retiring either cut.
  const links = new Set<number>()
  const edge = (a: number, b: number) => a * points.length + b
  for (const { chain, dir } of profiles) {
    const a = chain[0], b = chain.at(-1)!
    links.add(edge(a, b))
    if (!dir) links.add(edge(b, a))
  }
  if (loop.at(-1) !== loop[0] || !data.tie.every(id => data.loop.includes(id)) ||
      loop.some((v, i) => v == null || (i > 0 && !links.has(edge(loop[i - 1], v)))))
    throw Error('Incomplete corridor ' + data.id)
  const { id, anchors, peak, zones } = data
  city.corridor = { id, anchors, peak, zones, loop, ...surface(data, values, city, grid) }
  city.controls = [...(city.controls ?? []), ...data.controls]
  city.boundsCuts = city.boundsCuts.filter(id => !data.tie.includes(id))
  if (data.tie.includes(city.pad[3]!)) city.padRadius = 0
}

export async function loadCorridor(id: string) {
  const fetchFile = async (suffix: string) => {
    const r = await fetch('./data/regions/' + id + suffix)
    if (!r.ok) throw Error('Missing region file ' + suffix)
    return r
  }
  const json = async <T>(suffix: string): Promise<T> => (await fetchFile(suffix)).json()
  const binary = async (suffix: string) => {
    const r = await fetchFile(suffix)
    return new Uint16Array(await new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
  }
  const [data, terrain, extra, roof] = await Promise.all([
    json<Region>('.json'), binary('.bin'),
    json<{region: string; buildings: Lot[]}>('.houses.json'), binary('.roofs.bin'),
  ])
  if (data.id !== id || extra.region !== id) throw Error('Mismatched corridor files')
  return (streets: Streets, grid: Uint16Array, lots: Lots, roofs: Uint16Array) => {
    connectCorridor(streets, grid, data, terrain)
    const combined = new Uint16Array(roofs.length + roof.length)
    combined.set(roofs)
    combined.set(roof, roofs.length)
    for (const lot of extra.buildings) {
      if (lot.fallback != null) lot.fallback += roofs.length
      lots.buildings.push(lot)
    }
    return combined
  }
}
