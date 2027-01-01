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
  isOfficeSuiteKind,
} from '../src/arch/contract.ts'
import { placeCurb, registerMicroPropKit } from '../src/arch/microProps.ts'
import {
  emitParapet,
  emitRecessedGarage,
  emitRecessedWindow,
  roofEdgeMatchesWall,
  sampleRoofPads,
} from '../src/arch/grammar.ts'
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

// 2b. Verify zero coplanar Z-fighting faces in emitRecessedWindow & emitRecessedGarage,
//     geometric front-edge pediment matching + closed end-caps, and exact sloped curb orientation
{
  function makeTriRecorder() {
    const tris = []
    const writer = {
      tri(a, b, c) {
        tris.push([a, b, c])
      },
      quad(a, b, c, d) {
        tris.push([a, b, c], [c, d, a])
      },
    }
    return { tris, writer }
  }

  function assertNoCoplanarOverlap(tris, label) {
    // Check pairs of triangles whose planes match within 1mm, normals are parallel/antiparallel,
    // and 2D bounding boxes overlap by >5mm in both in-plane axes (the exact signature of Z-fighting).
    const planes = tris
      .map(([a, b, c], idx) => {
        const abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2]
        const acx = c[0] - a[0], acy = c[1] - a[1], acz = c[2] - a[2]
        let nx = aby * acz - abz * acy
        let ny = abz * acx - abx * acz
        let nz = abx * acy - aby * acx
        const len = Math.hypot(nx, ny, nz)
        if (len < 1e-8) return null
        nx /= len; ny /= len; nz /= len
        // Canonical normal sign for coplanar grouping
        const flip = nx < -1e-5 || (Math.abs(nx) <= 1e-5 && (ny < -1e-5 || (Math.abs(ny) <= 1e-5 && nz < 0))) ? -1 : 1
        const cnx = nx * flip, cny = ny * flip, cnz = nz * flip
        const d = cnx * a[0] + cny * a[1] + cnz * a[2]
        const minX = Math.min(a[0], b[0], c[0]), maxX = Math.max(a[0], b[0], c[0])
        const minY = Math.min(a[1], b[1], c[1]), maxY = Math.max(a[1], b[1], c[1])
        const minZ = Math.min(a[2], b[2], c[2]), maxZ = Math.max(a[2], b[2], c[2])
        return { idx, cnx, cny, cnz, d, minX, maxX, minY, maxY, minZ, maxZ }
      })
      .filter(Boolean)

    for (let i = 0; i < planes.length; i++) {
      const p = planes[i]
      for (let j = i + 1; j < planes.length; j++) {
        const q = planes[j]
        if (Math.abs(p.cnx * q.cnx + p.cny * q.cny + p.cnz * q.cnz) < 0.999) continue
        if (Math.abs(p.d - q.d) > 0.002) continue
        // Skip the 2 triangles belonging to the exact same quad (consecutive even/odd pairs)
        if (Math.floor(p.idx / 2) === Math.floor(q.idx / 2)) continue
        const ox = Math.min(p.maxX, q.maxX) - Math.max(p.minX, q.minX)
        const oy = Math.min(p.maxY, q.maxY) - Math.max(p.minY, q.minY)
        const oz = Math.min(p.maxZ, q.maxZ) - Math.max(p.minZ, q.minZ)
        // Determine the two in-plane axes
        const ax = Math.abs(p.cnx), ay = Math.abs(p.cny), az = Math.abs(p.cnz)
        const overlaps = ax > ay && ax > az ? [oy, oz] : ay > az ? [ox, oz] : [ox, oy]
        assert(
          !(overlaps[0] > 0.005 && overlaps[1] > 0.005),
          `${label}: coplanar Z-fighting overlap between tri ${p.idx} and tri ${q.idx} (overlaps=${overlaps.map((v) => v.toFixed(4))})`,
        )
      }
    }
  }

  const fakeWall = {
    edge: { mx: 0, mz: 0, width: 10, s: 0, c: 1, yaw: 0, score: 1, projection: 5, i: 0 },
    edgeIndex: 0,
    w: 10,
    half: 5,
    s: 0,
    c: 1,
    yaw: 0,
    yard: 6,
    isFront: true,
    isPorch: false,
    isStreetFacing: true,
    hasSuiteFrontage: false,
    replaced: false,
    parkway: false,
    refaced: false,
    onDempsey: false,
    add: () => {},
    loc: (u, t) => [u, t],
    pos: (u, h, t) => [u, h, t],
    panel: () => {},
    runs: [[-5, 5, 4, 4]],
    headroom: () => 4,
    pave: () => {},
    rnd: () => 0.5,
  }

  for (const [label, opts] of [
    ['window-detailed-res', { u: 0, cy: 1.5, width: 2.0, height: 1.2, style: 'residential', frameColor: '#333333', trimColor: '#eeeeee', glassColor: '#556688', isBright: false, detailed: true, seed: 42 }],
    ['window-lean-res', { u: 0, cy: 1.5, width: 1.6, height: 1.0, style: 'residential', frameColor: '#333333', trimColor: '#eeeeee', glassColor: '#556688', isBright: false, detailed: false, seed: 43 }],
    ['window-storefront-kick', { u: 0, cy: 1.8, width: 3.2, height: 1.9, style: 'storefront', frameColor: '#333333', trimColor: '#eeeeee', glassColor: '#556688', isBright: false, detailed: true, seed: 44, kickplateColor: '#887766', kickplateHeight: 0.52 }],
  ]) {
    const sh = makeTriRecorder()
    const lt = makeTriRecorder()
    emitRecessedWindow(sh.writer, lt.writer, fakeWall, opts)
    assertNoCoplanarOverlap(sh.tris, label)
  }

  {
    const sh = makeTriRecorder()
    const lt = makeTriRecorder()
    const gb = new Batches(testBatch)
    emitRecessedGarage(sh.writer, lt.writer, gb, fakeWall, {
      gx: 0,
      gw: 4.8,
      bottom: 0,
      high: 2.3,
      trimColor: '#eeeeee',
      accentColor: '#888888',
      doorColor: '#aaaaaa',
      frameColor: '#333333',
      sconceColor: '#333333',
      doubleBayDivider: true,
    })
    assertNoCoplanarOverlap(sh.tris, 'garage-recessed')
  }

  // Test emitParapet closed pediment end-caps on a 10x10 positive-wound flat roof
  {
    const sh = makeTriRecorder()
    // Positive winding in XZ (area = +100): (0,0) -> (10,0) -> (10,10) -> (0,10)
    // Outward normals (dz/len, -dx/len): (0,-1), (+1,0), (0,+1), (-1,0)
    const pts = [
      [0, 5, 0],
      [10, 5, 0],
      [10, 5, 10],
      [0, 5, 10],
    ]
    const frontWall = { mx: 5, mz: 10, width: 10, s: 0, c: 1, yaw: 0, score: 1, projection: 5, i: 99 }
    assert.equal(roofEdgeMatchesWall(pts[2], pts[3], frontWall), true, 'front wall must match geometrically regardless of index')
    assert.equal(roofEdgeMatchesWall(pts[0], pts[1], frontWall), false, 'opposite wall must not match')
    emitParapet(sh.writer, pts, 4, () => true, {
      height: 0.9,
      thickness: 0.34,
      wallColor: '#cccccc',
      corniceColor: '#eeeeee',
      copingColor: '#666666',
      frontEdge: frontWall,
      pedimentBoost: 0.34,
    })
    // 4 edges * 9 quads (outer, inner, cornice*3, coping*4) + 2 end-caps for boosted front edge = 38 quads = 76 tris
    assert.equal(sh.tris.length, 76, `expected 76 parapet tris including 2 closed pediment end-caps, got ${sh.tris.length}`)
  }

  // Test sloped 3D curb endpoint accuracy on a 10% uphill East-bound road for both sign = +1 and sign = -1
  {
    const cb = new Batches(testBatch)
    const heading = Math.PI * 0.5 // East (+X), T = (+1, 0), R = (0, +1)
    const pieceLen = 10
    const y0 = 10.0, y1 = 11.0
    for (const sign of [1, -1]) {
      const curbYaw = -heading - sign * (Math.PI * 0.5)
      const dyLocalX = sign === 1 ? y0 - y1 : y1 - y0
      const roll = Math.atan2(dyLocalX, pieceLen)
      const len3D = Math.hypot(pieceLen, dyLocalX)
      const cz = 50 + sign * 6.0
      placeCurb(cb, 5, 0.5 * (y0 + y1), cz, curbYaw, len3D, 0.135, 0.24, '#aba59d', roll)
      const inst = [...cb.cells.values()][0].pieces.get(KIT_PARTS.curbSegment).at(-1)
      const pPlus = new T.Vector3(0.5, 0, 0).applyMatrix4(inst.model)
      const pMinus = new T.Vector3(-0.5, 0, 0).applyMatrix4(inst.model)
      const end0 = sign === 1 ? pPlus : pMinus
      const end1 = sign === 1 ? pMinus : pPlus
      assert(Math.abs(end0.x - 0) < 0.01 && Math.abs(end0.y - y0) < 0.01, `sloped curb sign=${sign} start mismatch: ${end0.toArray()}`)
      assert(Math.abs(end1.x - 10) < 0.01 && Math.abs(end1.y - y1) < 0.01, `sloped curb sign=${sign} end mismatch: ${end1.toArray()}`)
      // Verify local +Z points strictly toward road centerline (z = 50)
      const roadDir = new T.Vector3(0, 0, 1).applyMatrix4(inst.model).sub(new T.Vector3(5, 0.5 * (y0 + y1), cz))
      assert(roadDir.z * sign < -0.1, `sloped curb sign=${sign} +Z must face road centerline`)
    }
  }
  assert.equal(isOfficeSuiteKind('office'), true)
  assert.equal(isOfficeSuiteKind('it'), true)
  assert.equal(isOfficeSuiteKind('restaurant'), false)
  console.log('Grammar Z-fighting, geometric pediment matching, closed end-caps & sloped curb math PASSED.')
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
let pedimentLots = 0
let pedimentMatched = 0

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

  // Verify geometric front-edge pediment matching across all flat-roof strip-retail buildings
  if (id === 'strip-retail' && (metrics.isFlatRoof || metrics.flatRoofRatio > 0.52)) {
    const plan = lot.plan ?? lot.ring
    const toward = map.closest(metrics.centroidX, metrics.centroidZ, 0)
    const edges = plan
      .map(([a, p], i) => {
        const [q, r] = plan[(i + 1) % plan.length]
        const width = Math.hypot(q - a, r - p)
        const d = Math.max(width, 0.01) * Math.sign(metrics.area)
        const s = (r - p) / d
        const c = (a - q) / d
        const mx = (q + a) * 0.5
        const mz = (p + r) * 0.5
        const projection = (toward.x - mx) * s + (toward.z - mz) * c
        const score = projection / Math.max(0.01, Math.hypot(toward.x - mx, toward.z - mz))
        return { mx, mz, width, s, c, yaw: Math.atan2(s, c), score, projection, i }
      })
      .filter((e) => e.width >= 1.9)
    const fronts = edges.filter((e) => e.score > 0.48 && e.width > 3.5).sort((a, b) => a.projection - b.projection)
    const front = fronts.find((e) => e.width >= 5.2) ?? fronts[0]
    if (front && front.width > 8) {
      pedimentLots++
      let hits = 0
      for (let i = 0; i < perimeter; i++) {
        if (roofEdgeMatchesWall(points[i], points[(i + 1) % perimeter], front)) hits++
      }
      if (hits > 0) pedimentMatched++
    }
  }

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
assert(pedimentLots > 300 && pedimentMatched / pedimentLots > 0.96, `expected >96% geometric front pediment matches, got ${pedimentMatched}/${pedimentLots}`)
console.log(`Geometric pediment matching PASSED (${pedimentMatched}/${pedimentLots} strip-retail fronts matched accurately).`)
console.log(`Roof pad sampling PASSED (${flatSampled} flat roofs -> ${totalRtuPads} RTU pads; ${pitchedSampled} pitched homes -> ${totalVentPads} vent pads).`)

// 4. Verify curb & street-clutter placement stays strictly clear of public asphalt & sidewalks across flat + foothill cells
const streetAssets = survey(map)
const samplePoints = [
  [-150, -90],    // Ayer St spawn
  [-1226, 332],   // City Hall / Calaveras
  [-2110, 716],   // Abel Plaza
  [-1131, 95],    // Milpitas Town Center
  [49, 38],       // Park Victoria / Ocean Supermarket
  [1854, 818],    // Seacliff Dr (9.3% foothill slope!)
]
let curbCount = 0
let hillCurbCount = 0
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
          if (sx === 1854) hillCurbCount++
          assert(hit.margin >= 0.08, `curb encroached road asphalt: margin=${hit.margin} at (${posVec.x},${posVec.z})`)
        } else if (part === KIT_PARTS.hydrant) {
          hydrantCount++
          assert(hit.margin >= 0.45, `hydrant too close to asphalt: margin=${hit.margin}`)
        } else if (part === KIT_PARTS.utilityBox) {
          utilityCount++
          assert(hit.margin >= 2.1, `utility box encroached pedestrian sidewalk: margin=${hit.margin}`)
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
assert(hillCurbCount > 10, `expected sloped curbs on Seacliff Dr foothill cell, got ${hillCurbCount}`)
assert(wheelStopCount > 40, `expected parking wheel stops, got ${wheelStopCount}`)
console.log('Street clutter & wheel-stop safety PASSED:', { curbCount, hillCurbCount, hydrantCount, utilityCount, wheelStopCount })
