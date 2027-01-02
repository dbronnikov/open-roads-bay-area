import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { gunzipSync } from 'node:zlib'
import * as T from 'three'
import { Batches } from '../src/batch.ts'
import { STRIDE, Terrain, bucket, segDist } from '../src/map.ts'
import { decodeRoof } from '../src/roof.ts'
import { survey } from '../src/survey.ts'
import {
  KIT_PARTS,
  computeBuildingMetrics,
  hash32,
  isOfficeSuiteKind,
} from '../src/arch/contract.ts'
import { EXTRA_KIT_PARTS, placeCurb, placeSignCabinet, registerMicroPropKit } from '../src/arch/microProps.ts'
import { SignAtlasBatcher, formatSignLabel, getSignPalette } from '../src/arch/signAtlas.ts'
import {
  emitParapet,
  emitRecessedGarage,
  emitRecessedWindow,
  roofEdgeMatchesWall,
  sampleRoofPads,
} from '../src/arch/grammar.ts'
import { californiaRanchArchetype } from '../src/arch/archetypes/californiaRanch.ts'
import { civicCampusArchetype } from '../src/arch/archetypes/civicCampus.ts'
import { gardenApartmentsArchetype } from '../src/arch/archetypes/gardenApartments.ts'
import { mobileHomeArchetype } from '../src/arch/archetypes/mobileHome.ts'
import { stripRetailArchetype } from '../src/arch/archetypes/stripRetail.ts'
import { tiltUpIndustrialArchetype } from '../src/arch/archetypes/tiltUpIndustrial.ts'
import { classifyBuilding, getArchetype, listRegisteredArchetypes } from '../src/arch/registry.ts'
import { decorateStreetCell, placeParkingWheelStop } from '../src/arch/streetClutter.ts'

// Resolve extensionless relative TS imports used by src/parkingScene.ts under Node native TS stripping
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      !/\.[a-z0-9]+$/i.test(specifier) &&
      context.parentURL?.startsWith('file:')
    ) {
      const base = resolve(dirname(fileURLToPath(context.parentURL)), specifier)
      if (existsSync(base + '.ts')) {
        return { url: pathToFileURL(base + '.ts').href, shortCircuit: true }
      }
    }
    return nextResolve(specifier, context)
  },
})

const { populate: populateParkingRow } = await import('../src/parkingScene.ts')
const { specimen: floraSpecimen } = await import('../src/sierraFlora.ts')

const read = (p) => JSON.parse(readFileSync(p, 'utf8'))

// 1. Verify all 19 frozen KIT_PARTS + all 5 Step 2b EXTRA_KIT_PARTS geometries, normals, winding, and LOD specs
const testBatch = new Batches()
registerMicroPropKit(testBatch)
const partKeys = Object.values(KIT_PARTS)
assert.equal(partKeys.length, 19, 'expected 19 registered frozen kit parts')
const extraPartKeys = Object.values(EXTRA_KIT_PARTS)
assert.equal(extraPartKeys.length, 10, 'expected 10 registered Step 2b+4+5 extra kit parts')
for (const expectedKey of [
  'kitBench',
  'kitBikeRack',
  'kitNewsRack',
  'kitCartCorral',
  'kitDumpsterEnclosure',
  'kitUtilityPole',
  'kitPoleTransformer',
  'kitDrainGrate',
  'kitManholeCover',
  'kitRoadMarker',
]) {
  assert(extraPartKeys.includes(expectedKey), `missing expected EXTRA_KIT_PARTS entry: ${expectedKey}`)
}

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
const extraBudgets = {
  [EXTRA_KIT_PARTS.utilityPole]: 120,
  [EXTRA_KIT_PARTS.poleTransformer]: 68,
  [EXTRA_KIT_PARTS.drainGrate]: 48,
  [EXTRA_KIT_PARTS.manholeCover]: 40,
  [EXTRA_KIT_PARTS.roadMarker]: 20,
}
const extraTriCounts = {}
for (const key of extraPartKeys) {
  const spec = testBatch.parts.get(key)
  assert(spec, `missing extra part spec: ${key}`)
  assert(spec.mat, `missing material on ${key}`)
  extraTriCounts[key] = checkGeometry(spec.geo, key)
  const budget = extraBudgets[key] ?? 140
  assert(extraTriCounts[key] <= budget, `${key} exceeded ${budget}-tri budget: ${extraTriCounts[key]}`)
  if (
    key === EXTRA_KIT_PARTS.cartCorral ||
    key === EXTRA_KIT_PARTS.dumpsterEnclosure ||
    key === EXTRA_KIT_PARTS.utilityPole
  ) {
    assert(spec.lowGeo, `${key}: expected lowGeo LOD mesh`)
  }
  if (spec.lowGeo) {
    const lowBudget = key === EXTRA_KIT_PARTS.utilityPole ? 44 : 140
    const lowTris = checkGeometry(spec.lowGeo, `${key}:lowGeo`)
    assert(lowTris < extraTriCounts[key] && lowTris <= lowBudget, `${key}: invalid lowGeo tris (${lowTris} > ${lowBudget})`)
    assert(spec.lodDistance && spec.lodDistance > 40, `${key}: missing lodDistance`)
    extraTriCounts[`${key}:lowGeo`] = lowTris
  }
  assert(spec.cullDistance && spec.cullDistance >= 100 && spec.cullDistance <= 400, `${key}: invalid cullDistance`)
  assert(spec.mobileCullDistance && spec.mobileCullDistance < spec.cullDistance, `${key}: invalid mobileCullDistance`)
}
{
  const rmSpec = testBatch.parts.get(EXTRA_KIT_PARTS.roadMarker)
  assert.equal(rmSpec.cullDistance, 135, 'kitRoadMarker cullDistance should be 135')
  assert.equal(rmSpec.mobileCullDistance, 85, 'kitRoadMarker mobileCullDistance should be 85')
  assert.equal(rmSpec.castShadow, false, 'kitRoadMarker should not castShadow')
  assert.equal(rmSpec.receiveShadow, false, 'kitRoadMarker should not receiveShadow')
  assert.equal(rmSpec.tier, 'micro', 'kitRoadMarker tier should be micro')
}
console.log('Kit geometry audit PASSED (19 frozen + 10 Step 2b/4/5 extra parts outward-wound, indexed, within tri budget):', {
  frozen: triCounts,
  extra: extraTriCounts,
})

// 1b. Verify Step 4 sign formatter, deterministic palettes, Node fallback, and omitGlow
assert.equal(formatSignLabel('Sunright Tea Studio - Milpitas'), 'Sunright Tea Studio')
assert.equal(formatSignLabel('USCIS Clinic - Milpitas'), 'USCIS Clinic')
assert.equal(formatSignLabel('i-Tea Milpitas'), 'i-Tea Milpitas') // <= 18 chars keeps name intact
assert.equal(formatSignLabel('  Yoshi   Sushi  '), 'Yoshi Sushi')
const longLabel = formatSignLabel('Milpitas Super Amazing Community Chiropractic Center and Spa')
assert(longLabel.length <= 30 && longLabel.endsWith('…'), `expected clean word-boundary truncation, got "${longLabel}"`)
const palA = getSignPalette('node/123', 'restaurant')
const palB = getSignPalette('node/123', 'restaurant')
assert.deepEqual(palA, palB, 'sign palette must be deterministic')
{
  const signBatch = new Batches(testBatch)
  const atlas = new SignAtlasBatcher(signBatch)
  assert.equal(
    atlas.add({ id: 'n1', name: 'Yoshi Sushi', kind: 'restaurant', x: 0, y: 4, z: 0, yaw: 0, width: 4, height: 0.6, depth: 0.24 }),
    false,
    'SignAtlasBatcher.add must return false cleanly in Node without DOM canvas',
  )
  placeSignCabinet(signBatch, 0, 4, 0, 0, 4, 0.6, 0.24, '#343446', '#ffd48f', true)
  const cell = [...signBatch.cells.values()][0]
  assert.equal(cell.pieces.get(KIT_PARTS.signBox)?.length ?? 0, 1, 'expected 1 signBox when omitGlow=true')
  assert.equal(cell.pieces.get(KIT_PARTS.signGlow)?.length ?? 0, 0, 'expected 0 signGlow when omitGlow=true')
}
console.log('Step 4 signAtlas formatter, palette, Node fallback & omitGlow PASSED.')

// 2. Verify Batches.updateLOD hysteresis, culling, and mobile scaling
{
  const scene = new T.Scene()
  const b = new Batches(testBatch)
  b.shape(KIT_PARTS.hvacRtu, 10, 5, 10, 2, 1.2, 1.5, '#aeb4bc', 0)
  b.shape(KIT_PARTS.mailbox, 10, 0, 10, 0.5, 1.1, 0.5, '#424754', 0)
  b.shape(EXTRA_KIT_PARTS.cartCorral, 12, 0, 10, 1.92, 2.42, 3.92, '#b83c48', 0)
  b.shape(EXTRA_KIT_PARTS.dumpsterEnclosure, 15, 0, 10, 2.34, 1.98, 3.55, '#b5a896', 0)
  b.shape(EXTRA_KIT_PARTS.bench, 18, 0, 10, 1.78, 0.84, 0.62, '#9c6c4a', 0)
  b.finish(scene)
  const cell = [...b.cells.values()][0]
  const rtuMesh = cell.group.children.find((m) => m.userData.partSpec?.geo === testBatch.parts.get(KIT_PARTS.hvacRtu).geo)
  const mbMesh = cell.group.children.find((m) => m.userData.partSpec?.geo === testBatch.parts.get(KIT_PARTS.mailbox).geo)
  const corralMesh = cell.group.children.find((m) => m.userData.partSpec?.geo === testBatch.parts.get(EXTRA_KIT_PARTS.cartCorral).geo)
  const dumpMesh = cell.group.children.find((m) => m.userData.partSpec?.geo === testBatch.parts.get(EXTRA_KIT_PARTS.dumpsterEnclosure).geo)
  const benchMesh = cell.group.children.find((m) => m.userData.partSpec?.geo === testBatch.parts.get(EXTRA_KIT_PARTS.bench).geo)
  assert(rtuMesh && mbMesh && corralMesh && dumpMesh && benchMesh, 'expected InstancedMesh for RTU, mailbox, corral, dumpster & bench')

  // Near player: all visible at full geo
  b.update(10, 10)
  b.updateLOD(10, 10, false)
  assert.equal(rtuMesh.visible, true)
  assert.equal(mbMesh.visible, true)
  assert.equal(corralMesh.visible, true)
  assert.equal(dumpMesh.visible, true)
  assert.equal(benchMesh.visible, true)
  assert.equal(rtuMesh.geometry, testBatch.parts.get(KIT_PARTS.hvacRtu).geo)
  assert.equal(corralMesh.geometry, testBatch.parts.get(EXTRA_KIT_PARTS.cartCorral).geo)
  assert.equal(dumpMesh.geometry, testBatch.parts.get(EXTRA_KIT_PARTS.dumpsterEnclosure).geo)

  // Mid distance (185m from x=10, 177m from bench at x=18): mailbox & bench culled (>155+16),
  // corral (>125+20) & dumpster (>135+20) swap to lowGeo while staying visible (<215+16)
  b.update(195, 10)
  b.updateLOD(195, 10, false)
  assert.equal(mbMesh.visible, false, 'mailbox should cull at 185m')
  assert.equal(benchMesh.visible, false, 'bench should cull at 177m')
  assert.equal(corralMesh.visible, true, 'cartCorral should remain visible at 183m')
  assert.equal(corralMesh.geometry, testBatch.parts.get(EXTRA_KIT_PARTS.cartCorral).lowGeo, 'cartCorral should swap to lowGeo at 183m')
  assert.equal(dumpMesh.geometry, testBatch.parts.get(EXTRA_KIT_PARTS.dumpsterEnclosure).lowGeo, 'dumpsterEnclosure should swap to lowGeo at 180m')

  // Mid-far distance (200m): RTU swapped to lowGeo (>150+20)
  b.update(210, 10)
  b.updateLOD(210, 10, false)
  assert.equal(rtuMesh.visible, true, 'RTU should still be visible at 200m')
  assert.equal(rtuMesh.geometry, testBatch.parts.get(KIT_PARTS.hvacRtu).lowGeo, 'RTU should swap to lowGeo at 200m')

  // Far distance (400m): all culled
  b.update(410, 10)
  b.updateLOD(410, 10, false)
  assert.equal(rtuMesh.visible, false, 'RTU should cull at 400m')
  assert.equal(corralMesh.visible, false, 'cartCorral should cull at 400m')
  assert.equal(dumpMesh.visible, false, 'dumpsterEnclosure should cull at 400m')

  // Return to near (10m): all restore cleanly to visible & full geo
  b.update(10, 10)
  b.updateLOD(10, 10, false)
  assert.equal(rtuMesh.visible, true)
  assert.equal(mbMesh.visible, true)
  assert.equal(corralMesh.visible, true)
  assert.equal(dumpMesh.visible, true)
  assert.equal(benchMesh.visible, true)
  assert.equal(rtuMesh.geometry, testBatch.parts.get(KIT_PARTS.hvacRtu).geo)
  assert.equal(corralMesh.geometry, testBatch.parts.get(EXTRA_KIT_PARTS.cartCorral).geo)
  assert.equal(dumpMesh.geometry, testBatch.parts.get(EXTRA_KIT_PARTS.dumpsterEnclosure).geo)

  // Mobile tighter cull (130m from x=10, 122m from bench at x=18): mailbox (mobileCull=80+16) & bench (mobileCull=100+16) culled on mobile
  b.update(140, 10)
  b.updateLOD(140, 10, true)
  assert.equal(mbMesh.visible, false, 'mailbox should cull earlier on mobile')
  assert.equal(benchMesh.visible, false, 'bench should cull earlier on mobile')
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

const expectedArchetypes = new Map([
  ['california-ranch', californiaRanchArchetype],
  ['strip-retail', stripRetailArchetype],
  ['tilt-up-industrial', tiltUpIndustrialArchetype],
  ['garden-apartments', gardenApartmentsArchetype],
  ['civic-campus', civicCampusArchetype],
  ['mobile-home', mobileHomeArchetype],
])
const registered = listRegisteredArchetypes()
assert.equal(registered.length, 6, `expected exactly 6 registered archetypes, got ${registered.length}`)
for (const [id, impl] of expectedArchetypes) {
  assert(registered.includes(id), `archetype missing from registry: ${id}`)
  assert.equal(getArchetype(id), impl, `archetype slot '${id}' is not bound to its specialized Step 2a/2b module (fallback detected!)`)
}
console.log('Specialized archetype registry audit PASSED (all 6 slots bound, zero baseFallback usage).')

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
assert(counts['tilt-up-industrial'] >= 300, `expected >=300 tilt-up-industrial buildings, got ${counts['tilt-up-industrial']}`)
assert(counts['garden-apartments'] >= 100, `expected >=100 garden-apartments buildings, got ${counts['garden-apartments']}`)
assert(counts['civic-campus'] >= 100, `expected >=100 civic-campus buildings, got ${counts['civic-campus']}`)
assert(counts['mobile-home'] >= 200, `expected >=200 mobile-home buildings, got ${counts['mobile-home']}`)
assert(pedimentLots > 300 && pedimentMatched / pedimentLots > 0.96, `expected >96% geometric front pediment matches, got ${pedimentMatched}/${pedimentLots}`)
console.log(`Geometric pediment matching PASSED (${pedimentMatched}/${pedimentLots} strip-retail fronts matched accurately).`)
console.log(`Roof pad sampling PASSED (${flatSampled} flat roofs -> ${totalRtuPads} RTU pads; ${pitchedSampled} pitched homes -> ${totalVentPads} vent pads).`)

// 3b. Representative lot checks across all 4 new Step 2b archetypes (geometry integrity,
//     hasParapetCrown parity, downspout dedup, and ground-prop clearance)
{
  const lotById = new Map(lots.buildings.map((b) => [b.osmId, b]))
  const repCases = [
    // tilt-up-industrial: office-flex street fronts + rear loading-dock elevations
    { osmId: 39041359, expected: 'tilt-up-industrial' },
    { osmId: 39041553, expected: 'tilt-up-industrial' },
    { osmId: 39041662, expected: 'tilt-up-industrial' },
    { osmId: 39041910, expected: 'tilt-up-industrial' },
    // garden-apartments: flat & pitched multi-story balconies + courtyard entries
    { osmId: 461482867, expected: 'garden-apartments' },
    { osmId: 1041577151, expected: 'garden-apartments' },
    { osmId: 461461486, expected: 'garden-apartments' },
    { osmId: 324586780, expected: 'garden-apartments' },
    // civic-campus: low-eave schools + church/temple fronts
    { osmId: 642009803, expected: 'civic-campus' },
    { osmId: 39041742, expected: 'civic-campus' },
    { osmId: 1137119602, expected: 'civic-campus' },
    { osmId: 39041009, expected: 'civic-campus' },
    // mobile-home: flat & pitched low-eave manufactured homes
    { osmId: 1536410970, expected: 'mobile-home' },
    { osmId: 1546912099, expected: 'mobile-home' },
    { osmId: 1545308964, expected: 'mobile-home' },
    { osmId: 1546641745, expected: 'mobile-home' },
  ]

  const archSummary = {}
  for (const { osmId, expected } of repCases) {
    const b = lotById.get(osmId)
    assert(b, `missing representative lot ${osmId}`)
    const { points, indices, perimeter: n } = decodeRoof(b, roofs)
    const metrics = computeBuildingMetrics(b, points, indices, n, map)
    const archId = classifyBuilding(b, metrics)
    assert.equal(archId, expected, `lot ${osmId} classified as ${archId}, expected ${expected}`)
    const archetype = getArchetype(archId)
    const palette = archetype.resolvePalette(b, metrics)

    const shellTris = []
    const litTris = []
    const mkWriter = (arr) => ({
      tri(a, p, q) {
        for (const v of [a, p, q]) {
          assert(Number.isFinite(v[0]) && Number.isFinite(v[1]) && Number.isFinite(v[2]), `lot ${osmId}: non-finite vertex`)
        }
        arr.push([a, p, q])
      },
      quad(a, p, q, r) {
        this.tri(a, p, q)
        this.tri(q, r, a)
      },
    })
    const shell = mkWriter(shellTris)
    const lit = mkWriter(litTris)
    const lotBatch = new Batches(testBatch)
    const decor = { lawns: [], paving: [], shadows: [], lights: [] }

    const plan = b.plan ?? b.ring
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
    const fronts = edges.filter((e) => e.score > 0.48 && e.width > 3.5).sort((a, k) => a.projection - k.projection)
    const front = fronts.find((e) => e.width >= 5.2) ?? fronts[0]
    const porch = front && front.width >= 9 ? front : (fronts.find((e) => e !== front) ?? front)

    const ctx = {
      lot: b,
      metrics,
      palette,
      archetypeId: archId,
      points,
      indices,
      perimeter: n,
      edges,
      frontEdge: front,
      porchEdge: porch,
      batch: lotBatch,
      map,
      shell,
      lit,
      decor,
      block: () => {},
      frontageBlock: () => {},
      plant: () => {},
      hasFrontageSurvey: () => false,
      canOwnRoofEdge: () => true,
      state: {
        hasAcUnit: false,
        hasMailbox: false,
        hasUtilityBox: false,
        downspoutCount: 0,
        downspouts: [],
      },
    }

    archetype.decorateRoof(ctx)
    const roofParapetTris = shellTris.length
    const housesEmitsParapet =
      archId !== 'mobile-home' && (metrics.isFlatRoof || metrics.flatRoofRatio > 0.55)
    assert.equal(
      roofParapetTris > 0,
      housesEmitsParapet,
      `lot ${osmId} (${archId}): hasParapetCrown parity mismatch (roofTris=${roofParapetTris}, housesEmitsParapet=${housesEmitsParapet})`,
    )

    const y = metrics.baseY
    let seed = b.osmId
    const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
    for (let edgeIdx = 0; edgeIdx < edges.length; edgeIdx++) {
      const e = edges[edgeIdx]
      const { mx, mz, width: w, c, s, yaw } = e
      const half = w * 0.5
      const loc = (u, t) => [mx + u * c + t * s, mz - u * s + t * c]
      const pos = (u, h, t) => [mx + u * c + t * s, y + h, mz - u * s + t * c]
      const yard = map.closest(mx, mz, 0).margin
      const runs = []
      for (let i = 0; i < n; i++) {
        const a = points[i], k = points[(i + 1) % n]
        if (Math.abs((a[0] - mx) * s + (a[2] - mz) * c) > 0.075 || Math.abs((k[0] - mx) * s + (k[2] - mz) * c) > 0.075) continue
        const u = (a[0] - mx) * c - (a[2] - mz) * s
        const v = (k[0] - mx) * c - (k[2] - mz) * s
        if (Math.abs(u - v) < 0.01) continue
        runs.push(u < v ? [u, v, a[1] - y, k[1] - y] : [v, u, k[1] - y, a[1] - y])
      }
      const headroom = (u, span) => {
        let low = Infinity
        for (const [a, k, h, m] of runs) {
          const min = Math.max(a, u - span * 0.5)
          const max = Math.min(k, u + span * 0.5)
          if (min < max) low = Math.min(low, h + ((m - h) * ((m > h ? min : max) - a)) / (k - a))
        }
        return low === Infinity ? 0 : low
      }
      const wallCtx = {
        edge: e,
        edgeIndex: edgeIdx,
        w,
        half,
        s,
        c,
        yaw,
        yard,
        isFront: e === front,
        isPorch: e === porch,
        isStreetFacing: e.score > 0.42 && yard < 31,
        hasSuiteFrontage: false,
        replaced: false,
        parkway: false,
        refaced: false,
        onDempsey: false,
        add: () => {},
        loc,
        pos,
        panel: () => {},
        runs,
        headroom,
        pave: (u, pw, col) => {
          const [px, pz] = loc(u, 2.0)
          decor.paving.push({ x: px, z: pz, w: pw, d: 4.0, yaw: -yaw, color: col })
        },
        rnd,
      }
      archetype.decorateWall(ctx, wallCtx)
    }
    archetype.decorateLot(ctx)

    assert(shellTris.length > 0 && litTris.length > 0, `lot ${osmId} (${archId}) produced empty geometry`)
    // Verify downspout dedup (>= 2.8m apart)
    for (let i = 0; i < ctx.state.downspouts.length; i++) {
      for (let j = i + 1; j < ctx.state.downspouts.length; j++) {
        const d = Math.hypot(
          ctx.state.downspouts[i][0] - ctx.state.downspouts[j][0],
          ctx.state.downspouts[i][1] - ctx.state.downspouts[j][1],
        )
        assert(d >= 2.8, `lot ${osmId} (${archId}): duplicate close downspouts (${d.toFixed(2)}m)`)
      }
    }
    // Verify instanced micro-props stay clear of public road asphalt & canopies stay <= 5.4m
    const posVec = new T.Vector3()
    const scaleVec = new T.Vector3()
    const quat = new T.Quaternion()
    let propCount = 0
    for (const cell of lotBatch.cells.values()) {
      for (const [part, list] of cell.pieces) {
        for (const inst of list) {
          propCount++
          inst.model.decompose(posVec, quat, scaleVec)
          if (part === KIT_PARTS.canopyBlade) {
            assert(scaleVec.x <= 5.45, `lot ${osmId} (${archId}): oversized canopy blade width ${scaleVec.x.toFixed(2)}m`)
          }
          if (
            part === KIT_PARTS.mailbox ||
            part === KIT_PARTS.planterBox ||
            part === KIT_PARTS.bollard ||
            part === KIT_PARTS.trashBin ||
            part === KIT_PARTS.acCondenser
          ) {
            const hit = map.closest(posVec.x, posVec.z, 0)
            assert(hit.margin >= 0.5, `lot ${osmId} (${archId}): ${part} encroached road asphalt (margin=${hit.margin.toFixed(2)})`)
          }
        }
      }
    }
    if (!archSummary[archId]) archSummary[archId] = { lots: 0, shellTris: 0, litTris: 0, props: 0 }
    archSummary[archId].lots++
    archSummary[archId].shellTris += shellTris.length
    archSummary[archId].litTris += litTris.length
    archSummary[archId].props += propCount
  }
  console.log('Representative Step 2b archetype lot checks PASSED:', archSummary)
}

// 4. Verify curved cul-de-sac curbs, sloped foothill curbs, sidewalk-clear street furniture,
//    and commercial parking-lot cart corrals & dumpster enclosures clearances
const streetAssets = survey(map)
const samplePoints = [
  [-150, -90, 'ayer'],        // Ayer St spawn
  [-1226, 332, 'city-hall'],  // City Hall / Calaveras
  [-2110, 716, 'abel'],       // Abel Plaza
  [-1131, 95, 'town-center'], // Milpitas Town Center
  [49, 38, 'park-victoria'],  // Park Victoria / Ocean Supermarket
  [1854, 818, 'seacliff'],    // Seacliff Dr (9.3% foothill slope!)
  [-2474, -3057, 'yampa'],    // Yampa Ct curved cul-de-sac bulb
  [-1997, -3202, 'rosegarden'], // Rosegarden Ct curved cul-de-sac bulb
  [-1619, 2900, 'south-main'], // South Main St arterial bench + bike rack
  [-1735, -563, 'milpitas-blvd'], // N Milpitas Blvd arterial furniture
  [-2544, -2394, 'dixon-landing'], // Dixon Landing Rd arterial bench + news rack
  [2131.8, -1027.76, 'calaveras-west'], // Calaveras Rd canyon centerline Botts' dots
  [3677.28, -1047.61, 'calaveras-east'], // Sierra canyon eastern Calaveras Rd
]
let curbCount = 0
let hillCurbCount = 0
let hillSlopedCurbs = 0
let yampaBulbCurbs = 0
let rosegardenBulbCurbs = 0
let hydrantCount = 0
let redCurbCount = 0
let utilityCount = 0
let benchCount = 0
let bikeRackCount = 0
let newsRackCount = 0
let poleCount = 0
let transformerCount = 0
let wireSpanCount = 0
let minPrimaryWireClear = Infinity
let minTelecomWireClear = Infinity
let drainGrateCount = 0
let manholeCount = 0
let amberMarkerCount = 0
let whiteMarkerCount = 0
let calaverasAmberCount = 0
let wheelStopCount = 0

const redCurbHex = new T.Color('#a8322c')
const amberMarkerHex = new T.Color('#f0a42c')
const whiteMarkerHex = new T.Color('#e8edf2')
const tmpColor = new T.Color()

for (const [sx, sz, tag] of samplePoints) {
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
  const pPlus = new T.Vector3()
  const pMinus = new T.Vector3()
  const pFwd = new T.Vector3()
  const cellHydrants = []
  const cellRedCurbs = []
  for (const cell of cellBatch.cells.values()) {
    for (const inst of cell.pieces.get(KIT_PARTS.hydrant) ?? []) {
      const hp = new T.Vector3().setFromMatrixPosition(inst.model)
      cellHydrants.push(hp)
    }
  }
  for (const cell of cellBatch.cells.values()) {
    for (const [part, list] of cell.pieces) {
      for (const inst of list) {
        posVec.setFromMatrixPosition(inst.model)
        const hit = map.closest(posVec.x, posVec.z, 0)
        if (part === KIT_PARTS.curbSegment) {
          curbCount++
          assert(hit.margin >= 0.08, `curb encroached road asphalt: margin=${hit.margin} at (${posVec.x},${posVec.z})`)
          if (inst.col) {
            tmpColor.copy(inst.col)
            if (Math.abs(tmpColor.r - redCurbHex.r) < 0.02 && Math.abs(tmpColor.g - redCurbHex.g) < 0.02 && Math.abs(tmpColor.b - redCurbHex.b) < 0.02) {
              redCurbCount++
              cellRedCurbs.push(posVec.clone())
              const minHydrantDist = Math.min(...cellHydrants.map((hp) => Math.hypot(hp.x - posVec.x, hp.z - posVec.z)))
              assert(minHydrantDist <= 4.61, `red hydrant curb #a8322c too far from hydrant: ${minHydrantDist.toFixed(2)}m`)
            }
          }
          if (tag === 'seacliff') {
            hillCurbCount++
            pPlus.set(0.5, 0, 0).applyMatrix4(inst.model)
            pMinus.set(-0.5, 0, 0).applyMatrix4(inst.model)
            if (Math.abs(pPlus.y - pMinus.y) > 0.04) hillSlopedCurbs++
          } else if (tag === 'yampa' && Math.hypot(posVec.x - -2473.6, posVec.z - -3056.8) < 10.5) {
            yampaBulbCurbs++
            // Verify local +Z faces inward toward cul-de-sac bulb center
            pFwd.set(0, 0, 1).applyMatrix4(inst.model).sub(posVec)
            const toCenterX = -2473.6 - posVec.x
            const toCenterZ = -3056.8 - posVec.z
            assert(pFwd.x * toCenterX + pFwd.z * toCenterZ > 0, `Yampa Ct bulb curb not facing inward at (${posVec.x},${posVec.z})`)
          } else if (tag === 'rosegarden' && Math.hypot(posVec.x - -1996.9, posVec.z - -3202.2) < 10.5) {
            rosegardenBulbCurbs++
            pFwd.set(0, 0, 1).applyMatrix4(inst.model).sub(posVec)
            const toCenterX = -1996.9 - posVec.x
            const toCenterZ = -3202.2 - posVec.z
            assert(pFwd.x * toCenterX + pFwd.z * toCenterZ > 0, `Rosegarden Ct bulb curb not facing inward at (${posVec.x},${posVec.z})`)
          }
        } else if (part === KIT_PARTS.hydrant) {
          hydrantCount++
          assert(hit.margin >= 0.45, `hydrant too close to asphalt: margin=${hit.margin}`)
        } else if (part === KIT_PARTS.utilityBox) {
          utilityCount++
          assert(hit.margin >= 2.1, `utility box encroached pedestrian sidewalk: margin=${hit.margin}`)
        } else if (
          part === EXTRA_KIT_PARTS.bench ||
          part === EXTRA_KIT_PARTS.bikeRack ||
          part === EXTRA_KIT_PARTS.newsRack
        ) {
          if (part === EXTRA_KIT_PARTS.bench) benchCount++
          else if (part === EXTRA_KIT_PARTS.bikeRack) bikeRackCount++
          else newsRackCount++
          assert(
            hit.margin >= 2.15,
            `${part} encroached pedestrian sidewalk envelope: margin=${hit.margin.toFixed(2)} at (${posVec.x.toFixed(1)},${posVec.z.toFixed(1)})`,
          )
          assert(!map.driveways.contains(posVec.x, posVec.z), `${part} placed inside driveway`)
          assert(!map.parking?.contains(posVec.x, posVec.z), `${part} placed inside parking lot`)
        } else if (part === EXTRA_KIT_PARTS.utilityPole) {
          poleCount++
          assert(hit.margin >= 2.02, `utility pole encroached sidewalk: margin=${hit.margin.toFixed(2)} at (${posVec.x.toFixed(1)},${posVec.z.toFixed(1)})`)
          assert(!map.driveways.contains(posVec.x, posVec.z), 'utility pole placed inside driveway')
          assert(!map.parking?.contains(posVec.x, posVec.z), 'utility pole placed inside parking lot')
        } else if (part === EXTRA_KIT_PARTS.poleTransformer) {
          transformerCount++
          const gy = map.height(posVec.x, posVec.z)
          assert(posVec.y - gy >= 6.8 && posVec.y - gy <= 7.1, `pole transformer height unexpected: ${(posVec.y - gy).toFixed(2)}m`)
        } else if (part === EXTRA_KIT_PARTS.drainGrate) {
          drainGrateCount++
          assert(hit.margin < 0.05, `drain grate outside asphalt gutter: margin=${hit.margin.toFixed(2)}`)
          const gy = map.height(posVec.x, posVec.z)
          assert(Math.abs(posVec.y - (gy + 0.008)) < 0.05, `drain grate not flush with road: dy=${(posVec.y - gy).toFixed(3)}`)
        } else if (part === EXTRA_KIT_PARTS.manholeCover) {
          manholeCount++
          assert(hit.margin < -0.5, `manhole cover outside travel lane: margin=${hit.margin.toFixed(2)}`)
          const gy = map.height(posVec.x, posVec.z)
          assert(Math.abs(posVec.y - (gy + 0.008)) < 0.05, `manhole cover not flush with road: dy=${(posVec.y - gy).toFixed(3)}`)
        } else if (part === EXTRA_KIT_PARTS.roadMarker) {
          const gy = map.height(posVec.x, posVec.z)
          assert(Math.abs(posVec.y - (gy + 0.008)) < 0.05, `roadMarker not flush with road: dy=${(posVec.y - gy).toFixed(3)}`)
          assert(hit.margin < 0.05, `roadMarker outside road pavement: margin=${hit.margin.toFixed(2)} at (${posVec.x.toFixed(1)},${posVec.z.toFixed(1)})`)
          // Check clear of junctions (>= 5.0m beyond junction radius)
          const jb = bucket(posVec.x, posVec.z)
          for (let dj = -1; dj <= 1; dj++) {
            for (let di = -1; di <= 1; di++) {
              const jlist = map.junctionTiles.get(jb + di + dj * STRIDE)
              if (!jlist) continue
              for (const j of jlist) {
                const d = Math.hypot(j.p[0] - posVec.x, j.p[1] - posVec.z)
                assert(d >= j.radius + 4.95, `roadMarker too close to junction: d=${d.toFixed(2)} < ${j.radius + 5.0}`)
              }
            }
          }
          tmpColor.copy(inst.col)
          const isAmber =
            Math.abs(tmpColor.r - amberMarkerHex.r) < 0.02 &&
            Math.abs(tmpColor.g - amberMarkerHex.g) < 0.02 &&
            Math.abs(tmpColor.b - amberMarkerHex.b) < 0.02
          const isWhite =
            Math.abs(tmpColor.r - whiteMarkerHex.r) < 0.02 &&
            Math.abs(tmpColor.g - whiteMarkerHex.g) < 0.02 &&
            Math.abs(tmpColor.b - whiteMarkerHex.b) < 0.02
          assert(isAmber || isWhite, `unexpected roadMarker color: #${inst.col.getHexString()}`)
          if (isAmber) {
            amberMarkerCount++
            if (tag.startsWith('calaveras-')) calaverasAmberCount++
          } else {
            whiteMarkerCount++
          }
        }
      }
    }
    for (const child of cell.group.children) {
      if (child.userData?.step4WireStats) {
        const ws = child.userData.step4WireStats
        wireSpanCount += ws.spans
        minPrimaryWireClear = Math.min(minPrimaryWireClear, ws.minPrimaryClearance)
        minTelecomWireClear = Math.min(minTelecomWireClear, ws.minTelecomClearance)
      }
    }
  }
}

assert(curbCount > 20, `expected curbs across sample cells, got ${curbCount}`)
assert(hillCurbCount > 20 && hillSlopedCurbs > 10, `expected sloped curbs on Seacliff Dr foothill cell, got ${hillCurbCount} (${hillSlopedCurbs} pitched)`)
assert(yampaBulbCurbs >= 8, `expected >=8 curved cul-de-sac curbs on Yampa Ct bulb, got ${yampaBulbCurbs}`)
assert(rosegardenBulbCurbs >= 8, `expected >=8 curved cul-de-sac curbs on Rosegarden Ct bulb, got ${rosegardenBulbCurbs}`)
assert(
  benchCount > 0 && bikeRackCount > 0 && newsRackCount > 0,
  `expected arterial street furniture across sample cells, got bench=${benchCount}, bikeRack=${bikeRackCount}, newsRack=${newsRackCount}`,
)
assert(poleCount >= 4, `expected >=4 utility poles across sample cells, got ${poleCount}`)
assert(
  wireSpanCount >= Math.ceil(poleCount * 0.5) && minPrimaryWireClear >= 7.0 && minTelecomWireClear >= 5.0,
  `invalid catenary wires (orphan pole detected?): spans=${wireSpanCount}, poles=${poleCount}, primary=${minPrimaryWireClear}, telecom=${minTelecomWireClear}`,
)
assert(drainGrateCount >= 4 && manholeCount >= 4, `expected drain grates & manholes, got drains=${drainGrateCount}, manholes=${manholeCount}`)
assert(redCurbCount > 0, `expected CVC 22514 red hydrant curbs (#a8322c) near sampled hydrants (hydrants=${hydrantCount})`)
assert(amberMarkerCount >= 10 && whiteMarkerCount >= 10, `expected amber & white Botts' dots across sampled arterials, got amber=${amberMarkerCount}, white=${whiteMarkerCount}`)
assert(calaverasAmberCount >= 2, `expected amber centerline Botts' dots on Calaveras Road, got ${calaverasAmberCount}`)

// Check parking wheel stops, cart corrals, dumpster enclosures & protective bollards across ALL parking rows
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
assert(wheelStopCount > 40, `expected parking wheel stops, got ${wheelStopCount}`)

const parkingBatch = new Batches(testBatch)
const parkingDecor = { lawns: [], paving: [], shadows: [], lights: [] }
for (const row of map.parking?.allRows ?? []) {
  populateParkingRow(row, map, parkingBatch, parkingDecor, () => {}, () => false)
}
let cartCorralCount = 0
let dumpsterCount = 0
let dumpsterBollardCount = 0
let minCorralAisle = Infinity
let minDumpsterAisle = Infinity
const pkPos = new T.Vector3()
for (const cell of parkingBatch.cells.values()) {
  for (const inst of cell.pieces.get(EXTRA_KIT_PARTS.cartCorral) ?? []) {
    cartCorralCount++
    pkPos.setFromMatrixPosition(inst.model)
    for (const seg of map.near(pkPos.x, pkPos.z)) {
      if (seg.road.deck || !seg.road.parking) continue
      const clear = segDist(seg, pkPos.x, pkPos.z) - seg.road.width * 0.5
      if (clear < minCorralAisle) minCorralAisle = clear
      assert(clear >= 2.2, `cart corral too close to parking aisle: ${clear.toFixed(2)}m at (${pkPos.x.toFixed(1)},${pkPos.z.toFixed(1)})`)
    }
  }
  for (const inst of cell.pieces.get(EXTRA_KIT_PARTS.dumpsterEnclosure) ?? []) {
    dumpsterCount++
    pkPos.setFromMatrixPosition(inst.model)
    for (const seg of map.near(pkPos.x, pkPos.z)) {
      if (seg.road.deck || !seg.road.parking) continue
      const clear = segDist(seg, pkPos.x, pkPos.z) - seg.road.width * 0.5
      if (clear < minDumpsterAisle) minDumpsterAisle = clear
      assert(clear >= 2.2, `dumpster enclosure too close to parking aisle: ${clear.toFixed(2)}m at (${pkPos.x.toFixed(1)},${pkPos.z.toFixed(1)})`)
    }
  }
  dumpsterBollardCount += cell.pieces.get(KIT_PARTS.bollard)?.length ?? 0
}
assert(cartCorralCount >= 300, `expected >=300 parking cart corrals, got ${cartCorralCount}`)
assert(dumpsterCount >= 80, `expected >=80 parking dumpster enclosures, got ${dumpsterCount}`)
assert(dumpsterBollardCount === dumpsterCount * 2, `expected 2 flanking bollards per dumpster enclosure, got ${dumpsterBollardCount} vs ${dumpsterCount}`)
console.log('Street clutter, cul-de-sac curbs, furniture & parking-lot clutter safety PASSED:', {
  curbCount,
  hillCurbCount,
  hillSlopedCurbs,
  yampaBulbCurbs,
  rosegardenBulbCurbs,
  hydrantCount,
  utilityCount,
  benchCount,
  bikeRackCount,
  newsRackCount,
  poleCount,
  transformerCount,
  wireSpanCount,
  minPrimaryWireClear: Number.isFinite(minPrimaryWireClear) ? +minPrimaryWireClear.toFixed(2) : null,
  minTelecomWireClear: Number.isFinite(minTelecomWireClear) ? +minTelecomWireClear.toFixed(2) : null,
  drainGrateCount,
  manholeCount,
  redCurbCount,
  amberMarkerCount,
  whiteMarkerCount,
  calaverasAmberCount,
  wheelStopCount,
  cartCorralCount,
  minCorralAisle: +minCorralAisle.toFixed(2),
  dumpsterCount,
  minDumpsterAisle: +minDumpsterAisle.toFixed(2),
  dumpsterBollardCount,
})

// 5. Step 5 botanical flora geometry audit (src/sierraFlora.ts)
{
  const kinds = ['oak0', 'oak1', 'leaf0', 'leaf1', 'bendOak', 'sage', 'grass', 'heads', 'rock', 'chip']
  const floraSummary = {}
  for (const kind of kinds) {
    const geo = floraSpecimen(kind)
    const pos = geo.getAttribute('position')
    const norm = geo.getAttribute('normal')
    const tint = geo.getAttribute('tint')
    const uv = geo.getAttribute('uv')
    const idx = geo.getIndex()
    assert(pos && pos.count > 0, `flora ${kind}: missing position`)
    assert(norm && norm.count === pos.count, `flora ${kind}: missing/mismatched normal`)
    assert(tint && tint.count === pos.count, `flora ${kind}: missing/mismatched tint`)
    assert(uv && uv.count === pos.count, `flora ${kind}: missing/mismatched uv`)
    assert(idx && idx.count > 0 && idx.count % 3 === 0, `flora ${kind}: missing/invalid index`)
    let minY = Infinity
    let maxY = -Infinity
    let topIdx = 0
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i)
      assert(Number.isFinite(px) && Number.isFinite(py) && Number.isFinite(pz), `flora ${kind}: non-finite pos at ${i}`)
      const nx = norm.getX(i), ny = norm.getY(i), nz = norm.getZ(i)
      const nLen = Math.hypot(nx, ny, nz)
      assert(Number.isFinite(nLen) && nLen > 0.85 && nLen < 1.15, `flora ${kind}: non-unit normal ${nLen} at ${i}`)
      const u = uv.getX(i), v = uv.getY(i)
      assert(Number.isFinite(u) && Number.isFinite(v), `flora ${kind}: non-finite UV (${u},${v})`)
      if (kind !== 'rock' && kind !== 'chip') {
        assert(u >= -0.01 && u <= 1.01 && v >= -0.01 && v <= 1.01, `flora ${kind}: atlas UV out of [0,1] (${u},${v})`)
      }
      if (py < minY) minY = py
      if (py > maxY) {
        maxY = py
        topIdx = i
      }
    }
    for (let i = 0; i < idx.count; i++) {
      const vi = idx.getX(i)
      assert(vi >= 0 && vi < pos.count, `flora ${kind}: OOB index ${vi}`)
    }
    if (kind === 'bendOak') {
      assert(maxY >= 0.99 && maxY <= 1.01, `flora bendOak top Y pin out of bounds: ${maxY}`)
      assert(minY >= -0.15 && minY <= 0.05, `flora bendOak root Y out of bounds: ${minY}`)
      const tx = pos.getX(topIdx), tz = pos.getZ(topIdx)
      assert(Math.abs(tx - 4.79 / 16) < 0.01 && Math.abs(tz - 2.32 / 16) < 0.01, `flora bendOak top XZ pin mismatch: (${tx.toFixed(4)}, ${tz.toFixed(4)})`)
    }
    floraSummary[kind] = { tris: idx.count / 3, verts: pos.count }
  }
  console.log('Step 5 sierraFlora specimen audit PASSED (UVs, finite pos/norms, bendOak pin):', floraSummary)
}
