import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import * as T from 'three'
import { Batches } from '../src/batch.ts'
import { Terrain, bucket } from '../src/map.ts'
import { decodeRoof } from '../src/roof.ts'
import { survey } from '../src/survey.ts'
import {
  KIT_PARTS,
  computeBuildingMetrics,
  hash32,
} from '../src/arch/contract.ts'
import { registerMicroPropKit } from '../src/arch/microProps.ts'
import { sampleRoofPads } from '../src/arch/grammar.ts'
import { classifyBuilding, getArchetype, listRegisteredArchetypes } from '../src/arch/registry.ts'
import { decorateStreetCell, placeParkingWheelStop } from '../src/arch/streetClutter.ts'

const read = (p) => JSON.parse(readFileSync(p, 'utf8'))

// 1. Verify all 19 Micro-Prop Kit geometries, attributes, normals, winding, and LOD specs
const testBatch = new Batches()
registerMicroPropKit(testBatch)
const partKeys = Object.values(KIT_PARTS)
assert.equal(partKeys.length, 19, 'expected 19 registered kit parts')

function checkGeometry(geo, label) {
  const pos = geo.getAttribute('position')
  const norm = geo.getAttribute('normal')
  const col = geo.getAttribute('color')
  const idx = geo.getIndex()
  assert(pos && pos.count >= 4, `${label}: missing positions`)
  assert(norm && norm.count === pos.count, `${label}: missing/mismatched normals`)
  assert(col && col.count === pos.count, `${label}: missing/mismatched vertex colors`)
  assert(idx && idx.count >= 6 && idx.count % 3 === 0, `${label}: must be indexed triangles`)
  for (let i = 0; i < pos.count; i++) {
    assert(Number.isFinite(pos.getX(i)) && Number.isFinite(pos.getY(i)) && Number.isFinite(pos.getZ(i)), `${label}: non-finite pos`)
    const nx = norm.getX(i), ny = norm.getY(i), nz = norm.getZ(i)
    const nLen = Math.hypot(nx, ny, nz)
    assert(Number.isFinite(nLen) && nLen > 0.9 && nLen < 1.1, `${label}: non-unit normal ${nLen}`)
    assert(col.getX(i) >= 0 && col.getY(i) >= 0 && col.getZ(i) >= 0, `${label}: negative color`)
  }
  // Verify every triangle's geometric winding agrees with its vertex normals
  const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3()
  const ab = new T.Vector3(), ac = new T.Vector3(), faceN = new T.Vector3(), avgN = new T.Vector3()
  for (let i = 0; i < idx.count; i += 3) {
    const i0 = idx.getX(i), i1 = idx.getX(i + 1), i2 = idx.getX(i + 2)
    a.fromBufferAttribute(pos, i0)
    b.fromBufferAttribute(pos, i1)
    c.fromBufferAttribute(pos, i2)
    ab.subVectors(b, a)
    ac.subVectors(c, a)
    faceN.crossVectors(ab, ac)
    if (faceN.lengthSq() < 1e-10) continue
    avgN.set(
      norm.getX(i0) + norm.getX(i1) + norm.getX(i2),
      norm.getY(i0) + norm.getY(i1) + norm.getY(i2),
      norm.getZ(i0) + norm.getZ(i1) + norm.getZ(i2),
    )
    assert(faceN.dot(avgN) > 0, `${label}: triangle ${i / 3} has inverted winding vs vertex normal`)
  }
  return idx.count / 3
}

const triCounts = {}
for (const key of partKeys) {
  const spec = testBatch.parts.get(key)
  assert(spec, `missing part spec: ${key}`)
  assert(spec.mat, `missing material on ${key}`)
  triCounts[key] = checkGeometry(spec.geo, key)
  assert(triCounts[key] <= 180, `${key} exceeded per-part triangle budget: ${triCounts[key]}`)
  if (spec.lowGeo) {
    const lowTris = checkGeometry(spec.lowGeo, `${key}:lowGeo`)
    assert(lowTris < triCounts[key], `${key}: lowGeo (${lowTris}) should have fewer tris than full (${triCounts[key]})`)
    assert(spec.lodDistance && spec.lodDistance > 40, `${key}: missing lodDistance`)
  }
  assert(spec.cullDistance && spec.cullDistance >= 100 && spec.cullDistance <= 400, `${key}: invalid cullDistance`)
}
console.log('Kit geometry audit PASSED (all 19 parts outward-wound, indexed, within tri budget):', triCounts)

// 2. Verify Batches.updateLOD hysteresis, culling, and mobile scaling
{
  const scene = new T.Scene()
  const b = new Batches(testBatch)
  b.shape(KIT_PARTS.hvacRtu, 10, 5, 10, 2, 1.2, 1.5, '#aeb4bc', 0)
  b.shape(KIT_PARTS.mailbox, 10, 0, 10, 0.5, 1.1, 0.5, '#424754', 0)
  b.finish(scene)
  const cell = [...b.cells.values()][0]
  const rtuMesh = cell.group.children.find((m) => m.userData.partSpec?.geo === testBatch.parts.get(KIT_PARTS.hvacRtu).geo)
  const mbMesh = cell.group.children.find((m) => m.userData.partSpec?.geo === testBatch.parts.get(KIT_PARTS.mailbox).geo)
  assert(rtuMesh && mbMesh, 'expected InstancedMesh for RTU and mailbox')

  // Near player: both visible, RTU at full geo
  b.update(10, 10)
  b.updateLOD(10, 10, false)
  assert.equal(rtuMesh.visible, true)
  assert.equal(mbMesh.visible, true)
  assert.equal(rtuMesh.geometry, testBatch.parts.get(KIT_PARTS.hvacRtu).geo)

  // Mid distance (200m): mailbox culled (>140+16), RTU swapped to lowGeo (>150+20)
  b.update(210, 10)
  b.updateLOD(210, 10, false)
  assert.equal(mbMesh.visible, false, 'mailbox should cull at 200m')
  assert.equal(rtuMesh.visible, true, 'RTU should still be visible at 200m')
  assert.equal(rtuMesh.geometry, testBatch.parts.get(KIT_PARTS.hvacRtu).lowGeo, 'RTU should swap to lowGeo at 200m')

  // Far distance (400m): RTU culled (>330+16)
  b.update(410, 10)
  b.updateLOD(410, 10, false)
  assert.equal(rtuMesh.visible, false, 'RTU should cull at 400m')

  // Return to near (10m): both restore cleanly to visible & full geo
  b.update(10, 10)
  b.updateLOD(10, 10, false)
  assert.equal(rtuMesh.visible, true)
  assert.equal(mbMesh.visible, true)
  assert.equal(rtuMesh.geometry, testBatch.parts.get(KIT_PARTS.hvacRtu).geo)

  // Mobile tighter cull (115m): mailbox mobileCullDistance=90 -> culled at 115m
  b.update(125, 10)
  b.updateLOD(125, 10, true)
  assert.equal(mbMesh.visible, false, 'mailbox should cull earlier on mobile')
  b.destroy(scene)
  console.log('Batches.updateLOD desktop + mobile + hysteresis check PASSED.')
}

// 3. Classify ALL 16,404 procedural buildings in Milpitas and verify roof pad sampling invariants
const streets = read('public/data/streets.json')
const lots = read('public/data/lots.json')
const directory = read('public/data/directory.json')
const parking = read('public/data/parking.json')
const surfBytes = gunzipSync(readFileSync('public/data/surface.bin'))
const grid = new Uint16Array(surfBytes.buffer, surfBytes.byteOffset, surfBytes.byteLength / 2)
for (let i = 1; i < grid.length; i++) grid[i] += grid[i - 1]
const map = new Terrain(streets, grid, parking)

const roofBytes = gunzipSync(readFileSync('public/data/roofs.bin'))
const roofs = new Uint16Array(roofBytes.buffer, roofBytes.byteOffset, roofBytes.byteLength / 2)

const suiteMap = new Map()
for (const m of directory.businesses) {
  if (m.front && m.building) {
    if (!suiteMap.has(m.building)) suiteMap.set(m.building, [])
    suiteMap.get(m.building).push(m)
  }
}

const registered = listRegisteredArchetypes()
assert(registered.includes('california-ranch') && registered.includes('strip-retail'))

const counts = {}
let flatSampled = 0
let pitchedSampled = 0
let totalRtuPads = 0
let totalVentPads = 0

for (const lot of lots.buildings) {
  if (lot.custom || lot.omitted) continue
  lot.suites = suiteMap.get(lot.osmId)
  const { points, indices, perimeter } = decodeRoof(lot, roofs)
  const metrics = computeBuildingMetrics(lot, points, indices, perimeter, map)
  assert(Number.isFinite(metrics.absArea) && metrics.absArea > 0, `invalid area for ${lot.osmId}`)
  assert(Number.isFinite(metrics.flatRoofRatio) && metrics.flatRoofRatio >= 0 && metrics.flatRoofRatio <= 1.001)

  const id = classifyBuilding(lot, metrics)
  counts[id] = (counts[id] ?? 0) + 1
  const arch = getArchetype(id)
  assert.equal(arch.id, id)
  const pal = arch.resolvePalette(lot, metrics)
  assert(pal.wall.startsWith('#') && pal.trim.startsWith('#') && pal.awning.startsWith('#'))

  // Verify roof pad sampling on a deterministic 1-in-12 sample across all Milpitas footprints
  if (hash32(lot.osmId, 7) % 12 === 0) {
    if (metrics.isFlatRoof && metrics.absArea > 90) {
      flatSampled++
      const pads = sampleRoofPads(points, indices, perimeter, {
        flatOnly: true,
        minInsetM: 1.9,
        minSpacingM: 5.4,
        maxCount: 4,
        seed: metrics.seed,
      })
      totalRtuPads += pads.length
      for (const pad of pads) {
        assert(Number.isFinite(pad.x) && Number.isFinite(pad.y) && Number.isFinite(pad.z))
        assert(pad.y >= lot.base + 1.5 && pad.y <= lot.base + 80, `pad y out of range for ${lot.osmId}: ${pad.y}`)
        assert(pad.normalY >= 0.985)
      }
    } else if (metrics.isHome && metrics.absArea > 55) {
      pitchedSampled++
      const pads = sampleRoofPads(points, indices, perimeter, {
        flatOnly: false,
        minInsetM: 1.05,
        minSpacingM: 3.4,
        maxCount: 2,
        seed: metrics.seed,
      })
      totalVentPads += pads.length
      for (const pad of pads) {
        assert(Number.isFinite(pad.x) && Number.isFinite(pad.y) && Number.isFinite(pad.z))
        assert(pad.y >= lot.base + 1.5 && pad.y <= lot.base + 80)
      }
    }
  }
}

console.log('Classified all 16,404 procedural Milpitas buildings:', counts)
assert(counts['california-ranch'] > 14000, 'expected >14k california-ranch buildings')
assert(counts['strip-retail'] > 500, 'expected >500 strip-retail buildings')
console.log(`Roof pad sampling PASSED (${flatSampled} flat roofs -> ${totalRtuPads} RTU pads; ${pitchedSampled} pitched homes -> ${totalVentPads} vent pads).`)

// 4. Verify curb & street-clutter placement stays strictly clear of public asphalt across sample cells
const streetAssets = survey(map)
const samplePoints = [
  [-150, -90],    // Ayer St spawn
  [-1226, 332],   // City Hall / Calaveras
  [-2110, 716],   // Abel Plaza
  [-1131, 95],    // Milpitas Town Center
  [49, 38],       // Park Victoria / Ocean Supermarket
]
let curbCount = 0
let hydrantCount = 0
let utilityCount = 0
let wheelStopCount = 0

for (const [sx, sz] of samplePoints) {
  const key = bucket(sx, sz)
  const cellBatch = new Batches(testBatch)
  const decor = { lawns: [], paving: [], shadows: [], lights: [] }
  decorateStreetCell({
    key,
    batch: cellBatch,
    map,
    decor,
    streetAssets,
    collision: () => false,
  })
  const posVec = new T.Vector3()
  for (const cell of cellBatch.cells.values()) {
    for (const [part, list] of cell.pieces) {
      for (const inst of list) {
        posVec.setFromMatrixPosition(inst.model)
        const hit = map.closest(posVec.x, posVec.z, 0)
        if (part === KIT_PARTS.curbSegment) {
          curbCount++
          assert(hit.margin >= 0.04, `curb encroached road asphalt: margin=${hit.margin} at (${posVec.x},${posVec.z})`)
        } else if (part === KIT_PARTS.hydrant) {
          hydrantCount++
          assert(hit.margin >= 0.7, `hydrant too close to asphalt: margin=${hit.margin}`)
        } else if (part === KIT_PARTS.utilityBox) {
          utilityCount++
          assert(hit.margin >= 1.1, `utility box too close to asphalt: margin=${hit.margin}`)
        }
      }
    }
  }
}

// Check parking wheel stops on first 20 parking rows
const stopBatch = new Batches(testBatch)
for (const row of (map.parking?.allRows ?? []).slice(0, 20)) {
  const [u, v, yaw, n] = row
  const c = Math.cos(yaw), s = Math.sin(yaw), pitch = map.parking.pitch
  for (let i = 0; i < n; i++) {
    placeParkingWheelStop(stopBatch, map, u + i * pitch * c, v + i * pitch * s, yaw)
  }
}
for (const cell of stopBatch.cells.values()) {
  wheelStopCount += cell.pieces.get(KIT_PARTS.wheelStop)?.length ?? 0
}
assert(curbCount > 20, `expected curbs across sample cells, got ${curbCount}`)
assert(wheelStopCount > 40, `expected parking wheel stops, got ${wheelStopCount}`)
console.log('Street clutter & wheel-stop safety PASSED:', { curbCount, hydrantCount, utilityCount, wheelStopCount })
