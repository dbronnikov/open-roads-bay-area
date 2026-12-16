import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, copyFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { ShapeUtils, Vector2 } from 'three'
import { landmarkIds, Terrain } from '../src/map.ts'

const read = (path) => JSON.parse(readFileSync(path, 'utf8'))
const round = (x) => Math.round(x * 100) / 100
const area = (ring) =>
  ring.reduce((sum, [x, z], i) => {
    const [u, v] = ring[(i + 1) % ring.length]
    return sum + (x * v - z * u) * 0.5
  }, 0)

// Where plane fitting failed, split an ear-clipped footprint on a ridge
// parallel to its longest edge. Clip each triangle separately so concave
// floor plans still have complete coverage, including the recessed corners.
function simplified(ring, high, rise) {
  const plan = area(ring) > 0 ? ring : [...ring].reverse()
  const edges = plan.map(([x, z], i) => {
    const [a, b] = plan[(i + 1) % plan.length]
    return [a - x, b - z, Math.hypot(a - x, b - z)]
  })
  const [dx, dz, l] = edges.sort((a, b) => b[2] - a[2])[0]
  const project = ([x, z]) => (dx * z - dz * x) / l
  const d = plan.map(project),
    low = Math.min(...d),
    span = Math.max(...d) - low
  const points = plan.map(([x, z], i) => [x, z, rise ? ((d[i] - low) / span) * 2 - 1 : 0])
  const verts = [],
    faces = [],
    ids = new Map()
  function add([x, z, t]) {
    const key = round(x) + ',' + round(z)
    if (!ids.has(key)) {
      ids.set(key, verts.length / 3)
      verts.push(x, z, high - rise * Math.abs(t))
    }
    return ids.get(key)
  }
  const crosses = (p, q) => p[2] * q[2] < 0
  const cut = ([x, z, t], [a, b, u]) => [x + ((a - x) * t) / (t - u), z + ((b - z) * t) / (t - u), 0]
  function clip(list, sign) {
    const line = []
    list.forEach((p, i) => {
      const q = list[(i + 1) % list.length]
      if (p[2] * sign >= 0) line.push(add(p))
      if (crosses(p, q)) line.push(add(cut(p, q)))
    })
    return line
  }
  clip(points, 0)
  const n = ids.size
  for (const tri of ShapeUtils.triangulateShape(
    plan.map(([x, z]) => new Vector2(x, z)),
    [],
  )) {
    for (const sign of rise ? [1, -1] : [0]) {
      const part = clip(
        tri.map((i) => points[i]),
        sign,
      )
      for (let i = 2; i < part.length; i++)
        if (new Set([part[0], part[i], part[i - 1]]).size === 3) faces.push(part[0], part[i], part[i - 1])
    }
  }
  return [n, verts, faces]
}

// Estimated road widths can clip a facade. Keep the back wall fixed
// and compress the entire model perpendicular to the affected road.
function setback(map, ring) {
  let pts = ring,
    scale = 1
  const shifts = []
  for (let pass = 0; pass < 7; pass++) {
    let worst = 0.52,
      conflict
    for (let i = 0; i < pts.length; i++) {
      const [x, z] = pts[i],
        [a, b] = pts[(i + 1) % pts.length]
      const steps = Math.ceil(Math.hypot(a - x, b - z) / 1.4)
      for (let j = 0; j < steps; j++) {
        const u = x + ((a - x) * j) / steps,
          v = z + ((b - z) * j) / steps
        for (const seg of map.near(u, v)) {
          if (seg.road.deck) continue
          const t = Math.max(
            0,
            Math.min(1, ((u - seg.a[0]) * seg.dx + (v - seg.a[1]) * seg.dz) / (seg.l * seg.l)),
          )
          const dx = u - seg.a[0] - t * seg.dx,
            dz = v - seg.a[1] - t * seg.dz,
            d = Math.hypot(dx, dz),
            margin = d - seg.road.width / 2
          if (margin < worst) {
            worst = margin
            conflict = [dx / d, dz / d, u, v]
          }
        }
      }
    }
    if (!conflict) return { pts, shifts }
    const [x, z, u, v] = conflict
    const back = Math.max(...pts.map(([a, b]) => a * x + b * z))
    const fraction = (0.62 - worst) / (back - u * x - v * z)
    scale *= 1 - fraction
    if (!Number.isFinite(scale) || scale < 0.57) return
    const shift = ([a, b]) => {
      const delta = (back - a * x - b * z) * fraction
      return [a + x * delta, b + z * delta]
    }
    shifts.push(shift)
    pts = pts.map(shift)
  }
}

export function architecture(buildings, streets, grid) {
  const map = new Terrain(streets, grid)
  const lidar = read('src/generated/lidar.json').buildings
  const shapes = read('src/generated/roof-shapes.json').buildings
  const colors = read('src/generated/roof-colors.json')
  const packed = []
  for (const b of buildings) {
    const id = b.osmId,
      ring = b.ring,
      footprint = Math.abs(area(ring))
    const [r, g, blue, confidence] = colors[id] ?? []
    if (confidence >= 0.35) b.rgb = r * 65536 + g * 256 + blue
    if (landmarkIds.has(id) || (b.name && b.name !== 'José María Alviso Adobe') || id === 39041819) {
      b.custom = true
      continue
    }
    const fit = setback(map, ring)
    if (footprint < 2 || [304323237, 304323238, 304323239].includes(id) || !fit) {
      b.omitted = true
      continue
    }
    if (fit.shifts.length) b.plan = fit.pts.map((p) => p.map(round))
    const levels = fit.pts.map(([x, z]) => map.height(x, z)).sort((a, b) => a - b)
    b.base = round(levels[Math.floor(levels.length / 2)])
    const [ground, low, , p95, p99, coverage, count] = lidar[id] ?? []
    const h = round(p99 - ground)
    if (h >= 2.1 && h <= 70 && coverage >= 0.35 && count >= 15 && p95 - ground >= 1.9) b.survey = h
    if (
      footprint <= 525 &&
      ['yes', 'house', 'detached', 'semidetached_house', 'residential', 'terrace', 'static_caravan'].includes(
        b.type,
      ) &&
      (b.survey ?? b.height ?? 0) < 11.9
    )
      b.home = true
    const fitted = b.survey !== undefined && shapes[id]
    const top =
      b.survey ??
      b.height ??
      (b.levels ?? (b.home ? (id % 5 === 0 ? 2 : 1) : footprint > 590 ? 2 : 1)) * 3.2 + (b.home ? 1.2 : 0)
    const pitch =
      b.home && footprint > 54
        ? Math.min(2.15, Math.max(0, top - 2.64), b.survey ? Math.max(0, p99 - low + 0.18) : 1.58)
        : 0
    const [n, vertices, faces] = fitted || simplified(ring, top, pitch < 0.55 ? 0 : pitch)
    if (!faces.length) {
      b.omitted = true
      continue
    }
    if (fitted) b.roof = packed.length
    else b.fallback = packed.length
    const [x0, z0] = ring[0]
    assert(n >= 3 && n <= vertices.length / 3 && faces.length / 3 < 65536 && vertices.length / 3 < 65536)
    packed.push(n, vertices.length / 3, faces.length / 3)
    for (let i = 0; i < vertices.length; i += 3) {
      let p = [vertices[i], vertices[i + 1]]
      for (const shift of fit.shifts) p = shift(p)
      const x = Math.round((p[0] - x0) * 50),
        z = Math.round((p[1] - z0) * 50)
      const y = Math.round((vertices[i + 2] - (fitted ? ground : 0)) * 100)
      assert(
        Math.abs(x) < 32768 && Math.abs(z) < 32768 && y > 0 && y < 10000,
        'invalid roof coordinates for ' + id + ' ' + [x, z, y],
      )
      packed.push(x, z, y)
    }
    for (const index of faces) {
      assert(Number.isInteger(index) && index >= 0 && index < vertices.length / 3)
      packed.push(index)
    }
  }
  writeFileSync('public/data/roofs.bin', gzipSync(new Uint16Array(packed), { level: 9 }))
  const details = ['lidar', 'roof-shapes', 'roof-colors', 'canopy']
  for (const name of details)
    copyFileSync('data/' + name + '-manifest.json', 'public/data/' + name + '.manifest.json')
  return {
    details: details.map((n) => n + '.manifest.json'),
    file: 'roofs.bin',
    format:
      'Gzip little-endian 16-bit words. Each roof or fallback offset in lots.json points to a perimeter vertex count, total vertex count and triangle count. Vertex triples are signed east and south offsets from the first footprint corner in 2 cm units, then height above local base in cm. Zero-based index triples follow.',
    method:
      'Heights use the 99th percentile of 2020 building points minus local ground. At least 35% coverage and 15 interior returns required. Roof planes use the measured shapes where available. Colors use inset 2022 NAIP samples scoring at least 0.35. Other surfaces use procedural estimates.',
    credit:
      'Santa Clara County 2020 lidar via NOAA Digital Coast. USDA NAIP 2022 via California Department of Fish and Wildlife. Footprints © OpenStreetMap contributors.',
    total: buildings.length,
    modeled: buildings.filter((b) => !b.omitted).length,
    adjusted: buildings.filter((b) => b.plan).length,
    measuredHeights: buildings.filter((b) => b.survey).length,
    fittedRoofs: buildings.filter((b) => b.roof !== undefined).length,
    measuredColors: buildings.filter((b) => b.rgb !== undefined && !b.omitted).length,
  }
}

// The scan records crown maxima, not trunk coordinates. Drop samples
// above buildings and keep trunks outside the pavement and its verge.
export function canopy(buildings, streets, grid) {
  const map = new Terrain(streets, grid)
  const trees = read('src/generated/canopy.json').trees
  const cells = new Map()
  for (const lot of buildings) {
    const ring = lot.plan ?? lot.ring
    const xs = ring.map((p) => p[0]),
      zs = ring.map((p) => p[1])
    const x1 = Math.floor(Math.min(...xs) / 32),
      x2 = Math.floor(Math.max(...xs) / 32)
    const z1 = Math.floor(Math.min(...zs) / 32),
      z2 = Math.floor(Math.max(...zs) / 32)
    for (let i = x1; i <= x2; i++)
      for (let j = z1; j <= z2; j++) {
        const k = i + 1000 * j
        if (!cells.has(k)) cells.set(k, [])
        cells.get(k).push(ring)
      }
  }
  function inside(ring, x, z) {
    let odd = false
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [a, b] = ring[i],
        [u, v] = ring[j]
      if (b > z != v > z && x < a + ((u - a) * (z - b)) / (v - b)) odd = !odd
    }
    return odd
  }
  return trees.filter(([x, z, h]) => {
    if (h < 3 || h > 30 || map.closest(x, z).margin < 2.15) return false
    const local = cells.get(Math.floor(x / 32) + 1000 * Math.floor(z / 32))
    return !local?.some((ring) => inside(ring, x, z))
  })
}
