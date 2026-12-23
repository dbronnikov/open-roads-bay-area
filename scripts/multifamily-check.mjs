// Node 24+ with the game's existing dependencies. No downloads or file writes.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { buildings } from '../src/houses.ts'
import { Terrain } from '../src/map.ts'
import { classifyHousing, residence } from '../src/multifamily.ts'

const read = (path) => JSON.parse(readFileSync(path, 'utf8'))
const json = (name) => read('public/data/' + name + '.json')
const unpack = (name) => {
  const data = gunzipSync(readFileSync('public/data/' + name + '.bin'))
  return new Uint16Array(data.buffer, data.byteOffset, data.length / 2)
}
const { groups } = read('data/multifamily.manifest.json')
const lots = json('lots')
lots.directory = json('directory')
const original = json('lots').buildings
const expected = new Map(groups.flatMap((g) => g.buildings.map((b) => [b.osmId, { ...b, type: g.type }])))
const grid = unpack('surface'),
  roofs = unpack('roofs')
for (let i = 1; i < grid.length; i++) grid[i] += grid[i - 1]
const map = new Terrain(json('streets'), grid, json('parking'))
const base = original.find((b) => b.osmId === 1206321633)
assert.equal(expected.size, 17)
for (const overrides of [
  { suites: [] },
  { type: 'retail' },
  { omitted: true },
  { custom: true },
  { name: 'Other' },
  { plan: base.ring },
  { roof: undefined },
]) {
  const b = { ...base, ...overrides }
  classifyHousing({ buildings: [b] })
  assert(!residence(b))
}
const shop = { ...base }
classifyHousing({ buildings: [shop], directory: { businesses: [{ building: shop.osmId }] } })
assert.deepEqual(shop, base)
assert.equal(residence(shop), undefined)
classifyHousing(lots)
const selected = lots.buildings.filter(residence)
assert.equal(selected.length, expected.size)
for (const [i, b] of lots.buildings.entries()) {
  const target = expected.get(b.osmId)
  if (!target) {
    assert.deepEqual(b, original[i])
    continue
  }
  assert(residence(b))
  assert(b.roof != null && b.survey && b.rgb != null && !b.plan)
  assert(!lots.directory.businesses.some((m) => m.building === b.osmId))
  assert.equal(b.home, false)
  assert.equal(b.type, target.type)
  assert.match(b.name, /townhouses|apartments/)
  const { home, type, name, ...same } = b
  const { home: oldHome, type: oldType, name: oldName, ...geometry } = original[i]
  assert.deepEqual(same, geometry)
}
const inside = (ring, x, z) => {
  let hit = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[i],
      [p, q] = ring[j]
    if (b > z !== q > z && x < a + ((z - b) * (p - a)) / (q - b)) hit = !hit
  }
  return hit
}
let units = 0,
  clearance = Infinity,
  pieces = 0
for (const lot of selected) {
  const id = lot.osmId,
    target = expected.get(id)
  const entries = [0, 0]
  const near = original.filter(
    (b) =>
      b.osmId !== id &&
      !b.omitted &&
      b.ring.some(([x, z]) => lot.ring.some(([u, v]) => Math.hypot(x - u, z - v) < 65)),
  )
  // Exercise the real shell builder. Record each facade fixture's footprint
  // and each collision box in world coordinates, including the outer corners.
  function check(x, z, w, d, yaw) {
    assert([x, z, w, d, yaw].every(Number.isFinite) && w > 0 && d > 0, String(id))
    const c = Math.cos(yaw),
      s = Math.sin(yaw)
    for (const a of [-w / 2, 0, w / 2])
      for (const p of [-d / 2, 0, d / 2]) {
        const u = x + a * c + p * s,
          v = z - a * s + p * c
        clearance = Math.min(clearance, map.closest(u, v).margin)
        for (const b of near) assert(!inside(b.ring, u, v), id + ' intersects ' + b.osmId)
      }
  }
  const batch = {
    attach(mesh) {
      assert(mesh.geometry.attributes.position.array.every(Number.isFinite))
      assert(mesh.geometry.attributes.color.array.every(Number.isFinite))
      mesh.geometry.dispose()
    },
    beam(a, b, r) {
      assert([...a, ...b, r].every(Number.isFinite) && r > 0)
    },
    frame(x, y, z, yaw) {
      return (form, u, h, t, w, height, d, color, angle = 0, lit = false) => {
        assert(Number.isFinite(h) && height > 0 && Number.isFinite(height))
        // Each modeled door has one illuminated sconce, including upper galleries.
        if (lit) entries[Number(h > 3)]++
        const c = Math.cos(yaw),
          s = Math.sin(yaw)
        check(x + u * c + t * s, z - u * s + t * c, w, d, yaw + angle)
        pieces++
      }
    },
  }
  const decor = { paving: [], shadows: [] }
  buildings(batch, map, [lot], roofs, decor, check, () => {})
  assert.deepEqual(entries, target.entries, 'entry levels on ' + id)
  assert(decor.paving.every((p) => p.w > 0 && p.d > 0 && Number.isFinite(p.x + p.z)))
  units += entries[0] + entries[1]
}
assert.equal(units, 101)
assert(clearance > 1.5, 'geometry too close to road or parking aisle')
console.log(
  JSON.stringify(
    {
      groups: groups.length,
      selected: selected.length,
      otherLotsUnchanged: original.length - selected.length,
      units,
      pieces,
      minSampledRoadMarginMetres: clearance,
    },
    null,
    2,
  ),
)
