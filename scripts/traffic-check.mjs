// Headless verification for dynamic freeway + arterial + two-way canyon traffic
// and Bay Area realistic vehicle rarity & hyper-local spatial hotspots.
// Uses the real corridor + freeway Terrain map and a real THREE.Scene.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as T from 'three'
import { Car } from '../src/drive.ts'
import { vehicles } from '../src/vehicles.ts'
import { traffic } from '../src/traffic.ts'
import { models, vehicle } from '../src/parkingProps.ts'
import {
  BAY_AREA_FLEET,
  BAY_AREA_HOTSPOTS,
  estimateFleetShares,
  pickFleetVehicle,
} from '../src/bayAreaFleet.ts'
import { loadRaceMap } from './race-map.mjs'

const map = loadRaceMap()
const scene = new T.Scene()
const flow = traffic(scene, map)
const car = new Car(vehicles[0], 'arcade')

// Find a freeway mainline segment near the middle of a carriageway.
const mainSegs = map.segments.filter((s) => s.road.freeway === 'main' && s.road.station != null && s.road.station > 400)
assert.ok(mainSegs.length > 0, 'Expected mainline freeway segments')
const fwSeg = mainSegs[Math.floor(mainSegs.length / 2)]
car.reset({
  x: fwSeg.a[0] + fwSeg.dx * 0.5,
  z: fwSeg.a[1] + fwSeg.dz * 0.5,
  yaw: fwSeg.heading,
})
car.speed = 0
car.course = fwSeg.heading

// 1. Density scaling (off === 0 < light < normal < heavy) for freeway, arterial, and canyon.
const byDensity = {}
for (const density of ['off', 'light', 'normal', 'heavy']) {
  flow.update(0, car, fwSeg.road, { density })
  byDensity[density] = flow.stats()
  assert.equal(byDensity[density].density, density)
}
assert.equal(byDensity.off.freewayActive, 0)
assert.equal(byDensity.off.arterialActive, 0)
assert.equal(byDensity.off.canyonActive, 0)
assert.ok(
  byDensity.light.freewayActive > 0 &&
    byDensity.light.freewayActive < byDensity.normal.freewayActive &&
    byDensity.normal.freewayActive < byDensity.heavy.freewayActive,
  `Expected freeway density scaling, got ${JSON.stringify(byDensity)}`,
)
assert.ok(
  byDensity.light.arterialActive > 0 &&
    byDensity.light.arterialActive < byDensity.normal.arterialActive &&
    byDensity.normal.arterialActive < byDensity.heavy.arterialActive,
  `Expected arterial density scaling, got ${JSON.stringify(byDensity)}`,
)
assert.ok(
  byDensity.light.canyonActive > 0 &&
    byDensity.light.canyonActive < byDensity.normal.canyonActive &&
    byDensity.normal.canyonActive < byDensity.heavy.canyonActive,
  `Expected canyon density scaling, got ${JSON.stringify(byDensity)}`,
)

// Confirm instanced meshes were pre-allocated for heavy capacity and never reallocated.
const meshes = scene.children.filter((o) => o instanceof T.InstancedMesh)
const vehicleMeshCount = models.length
assert.equal(
  meshes.length,
  vehicleMeshCount + 1,
  `Expected ${vehicleMeshCount} vehicle meshes + 1 lamp mesh, got ${meshes.length}`,
)
const maxCapacity = meshes[0].instanceMatrix.count
assert.ok(
  maxCapacity >= byDensity.heavy.freewayActive + byDensity.heavy.arterialActive + byDensity.heavy.canyonActive,
  'InstancedMesh capacity must cover heavy freeway + arterial + canyon combined',
)

// 2. suppressCanyon: true hides all canyon cars immediately.
flow.update(0.05, car, fwSeg.road, { density: 'heavy', suppressCanyon: true })
const suppressed = flow.stats()
assert.equal(suppressed.canyonActive, 0, 'Expected canyonActive === 0 when suppressed')
assert.equal(suppressed.freewayActive, byDensity.heavy.freewayActive)
assert.equal(suppressed.arterialActive, byDensity.heavy.arterialActive)
assert.equal(meshes[0].instanceMatrix.count, maxCapacity, 'Buffer must not reallocate')

// Helper to get rendered vehicle world positions from all vehicle instanced meshes.
const tmpMat = new T.Matrix4()
const tmpPos = new T.Vector3()
function meshPositions(list) {
  const out = []
  for (let m = 0; m < vehicleMeshCount; m++) {
    const mesh = list[m]
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, tmpMat)
      tmpPos.setFromMatrixPosition(tmpMat)
      assert.ok(Number.isFinite(tmpPos.x) && Number.isFinite(tmpPos.y) && Number.isFinite(tmpPos.z), 'NaN vehicle pose')
      out.push({ x: tmpPos.x, y: tmpPos.y, z: tmpPos.z, modelIndex: m })
    }
  }
  return out
}

// 3. Slow/stopped player in freeway lane triggers avoidance or lane change.
const testSceneAvoid = new T.Scene()
const avoidFlow = traffic(testSceneAvoid, map)
const avoidMeshes = testSceneAvoid.children.filter((o) => o instanceof T.InstancedMesh)
const sameRoadSegs = map.segments
  .filter((s) => s.road.freeway === 'main' && s.road.ref === fwSeg.road.ref && s.road.station != null)
  .sort((a, b) => a.road.station + a.at - (b.road.station + b.at))
const anchor = sameRoadSegs[Math.floor(sameRoadSegs.length * 0.65)]
car.reset({
  x: anchor.a[0] + anchor.dx * 0.5,
  z: anchor.a[1] + anchor.dz * 0.5,
  yaw: anchor.heading,
})
car.speed = 0
car.course = anchor.heading
avoidFlow.update(0, car, anchor.road, { density: 'heavy' })
let t = 0
for (let i = 1; i <= 120; i++) {
  t = i * 0.1
  avoidFlow.update(t, car, anchor.road, { density: 'heavy' })
}
const avoidStats = avoidFlow.stats()
assert.ok(
  avoidStats.laneChanges > 0 || avoidStats.avoiding > 0,
  `Expected freeway avoidance/lane change around stopped player, got ${JSON.stringify(avoidStats)}`,
)
assert.ok(meshPositions(avoidMeshes).length > 0)

// 4. Fast-approaching player triggers freeway yield (yields > 0).
const yieldScene = new T.Scene()
const yieldFlow = traffic(yieldScene, map)
const yieldMeshes = yieldScene.children.filter((o) => o instanceof T.InstancedMesh)
yieldFlow.update(0, car, anchor.road, { density: 'heavy' })
const fwInitial = meshPositions(yieldMeshes)
let chased = false
for (const p of fwInitial) {
  const hit = map.driveHit(p.x, p.z, anchor.road)
  if (hit.seg.road.freeway !== 'main' || hit.margin > -0.5) continue
  const h = hit.seg.heading
  car.reset({ x: p.x - Math.sin(h) * 28, z: p.z + Math.cos(h) * 28, yaw: h })
  car.speed = 42
  car.course = h
  const chaseRoad = hit.seg.road
  let ty = 0
  for (let i = 1; i <= 40; i++) {
    ty = i * 0.1
    const move = car.speed * 0.1
    car.x += Math.sin(h) * move
    car.z -= Math.cos(h) * move
    const nh = map.driveHit(car.x, car.z, chaseRoad)
    yieldFlow.update(ty, car, nh.seg.road, { density: 'heavy' })
    if (yieldFlow.stats().yields > 0) {
      chased = true
      break
    }
  }
  if (chased) break
  yieldFlow.update(0, car, anchor.road, { density: 'heavy' })
}
const yieldStats = yieldFlow.stats()
assert.ok(chased && yieldStats.yields > 0, `Expected freeway yield for fast-approaching player, got ${JSON.stringify(yieldStats)}`)

// 5. Canyon turnout yield when player overtakes on Calaveras or Sierra.
const canyonScene = new T.Scene()
const canyonFlow = traffic(canyonScene, map)
const canyonMeshes = canyonScene.children.filter((o) => o instanceof T.InstancedMesh)
const calaverasSeg = map.segments.find((s) => s.road.name === 'Calaveras Road' && !s.road.dir && !s.road.parking)
assert.ok(calaverasSeg, 'Expected Calaveras Road segment')
car.reset({ x: calaverasSeg.a[0], z: calaverasSeg.a[1], yaw: calaverasSeg.heading })
car.speed = 0
car.course = calaverasSeg.heading
canyonFlow.update(0, car, calaverasSeg.road, { density: 'heavy' })
const cPositions = meshPositions(canyonMeshes)
let canyonYielded = false
for (const p of cPositions) {
  const hit = map.driveHit(p.x, p.z)
  if (!['Calaveras Road', 'Sierra Road', 'Felter Road', 'Piedmont Road'].includes(hit.seg.road.name)) continue
  if (hit.seg.road.dir) continue
  for (const dirSign of [1, -1]) {
    const h = dirSign === 1 ? hit.seg.heading : hit.seg.heading + Math.PI
    const lat = hit.seg.road.width * 0.24
    const rx = Math.cos(h),
      rz = Math.sin(h)
    car.reset({
      x: p.x - Math.sin(h) * 20 + rx * Math.min(lat, 1.5),
      z: p.z + Math.cos(h) * 20 + rz * Math.min(lat, 1.5),
      yaw: h,
    })
    car.speed = 24
    car.course = h
    canyonFlow.update(-1, car, hit.seg.road, { density: 'heavy' })
    canyonFlow.update(0, car, hit.seg.road, { density: 'heavy' })
    for (let i = 1; i <= 25; i++) {
      const move = 18 * 0.1
      car.x += Math.sin(h) * move
      car.z -= Math.cos(h) * move
      const nh = map.driveHit(car.x, car.z, hit.seg.road)
      canyonFlow.update(i * 0.1, car, nh.seg.road, { density: 'heavy' })
      if (canyonFlow.stats().yields > 0) {
        canyonYielded = true
        break
      }
    }
    if (canyonYielded) break
  }
  if (canyonYielded) break
}
assert.ok(canyonYielded, `Expected canyon turnout yield during overtake, got ${JSON.stringify(canyonFlow.stats())}`)

// 6. Safely no-op canyon routes when corridor is absent, then lazily build once mounted.
const bareMap = Object.create(map)
bareMap.data = { ...map.data, corridor: undefined }
const bareScene = new T.Scene()
const bareFlow = traffic(bareScene, bareMap)
const bareMeshes = bareScene.children.filter((o) => o instanceof T.InstancedMesh)
const bareCapacity = bareMeshes[0].instanceMatrix.count
bareFlow.update(0, car, fwSeg.road, { density: 'heavy' })
assert.equal(bareFlow.stats().canyonActive, 0)
assert.ok(bareFlow.stats().freewayActive > 0)
assert.ok(bareFlow.stats().arterialActive > 0)
bareMap.data = { ...map.data }
bareFlow.update(0.05, car, fwSeg.road, { density: 'heavy' })
assert.equal(bareFlow.stats().canyonActive, byDensity.heavy.canyonActive, 'Expected lazy canyon mount')
assert.equal(bareMeshes[0].instanceMatrix.count, bareCapacity, 'Lazy mount must not reallocate buffers')

// 7. Sanity check rendered matrices on main flow.
flow.update(0, car, fwSeg.road, { density: 'heavy' })
const allPos = meshPositions(meshes)
assert.ok(allPos.length > 0)

// 8. Bay Area Fleet Geometry sanity: all 25 Wave 2 vehicle silhouettes build finite grounded meshes.
assert.ok(BAY_AREA_FLEET.length >= 25, `Expected 25+ Bay Area vehicle models, got ${BAY_AREA_FLEET.length}`)
for (const spec of BAY_AREA_FLEET) {
  const geo = vehicle(spec)
  geo.computeBoundingBox()
  const bb = geo.boundingBox
  assert.ok(bb && Number.isFinite(bb.min.x) && Number.isFinite(bb.max.y), `Invalid bounding box for ${spec.id}`)
  assert.ok(bb.min.y >= -0.02 && bb.min.y <= 0.05, `Vehicle ${spec.id} must sit grounded at y=0, got ${bb.min.y}`)
}

// 9. Bay Area Statistical & Spatial Hotspot Verification!
const hub = BAY_AREA_HOTSPOTS.rivianServiceCenter
const snapshot = flow.fleetSnapshot('heavy')
assert.ok(snapshot.length >= 250, `Expected >= 250 spawned heavy Bay Area vehicles, got ${snapshot.length}`)

// 9a. Verify every arterial car sits on/along pavement (no stray off-road cars).
const arterialCars = snapshot.filter((v) => v.corridor === 'arterial')
assert.ok(arterialCars.length >= 80, `Expected substantial arterial traffic, got ${arterialCars.length}`)
let arterialOnRoad = 0
for (const v of arterialCars) {
  const hit = map.driveHit(v.x, v.z)
  if (hit.margin < 2.2) arterialOnRoad++
}
const arterialPavedPct = arterialOnRoad / arterialCars.length
assert.ok(
  arterialPavedPct >= 0.94,
  `Expected >= 94% arterial vehicles cleanly on pavement, got ${(arterialPavedPct * 100).toFixed(1)}%`,
)

// Helper to compute brand fraction in a sample list.
const shareOf = (list, pred) => (list.length === 0 ? 0 : list.filter(pred).length / list.length)

// 9b. Tesla dominance on Bay Area freeways & non-hub city arterials (~15-25%+!).
const freewayCars = snapshot.filter((v) => v.corridor === 'freeway')
const nonHubArterials = arterialCars.filter((v) => !v.nearRivianHub && !/yosemite/i.test(v.roadName))
const bayAreaCommuterPool = [...freewayCars, ...nonHubArterials]
const teslaShareTraffic = shareOf(bayAreaCommuterPool, (v) => v.brand === 'tesla')
assert.ok(
  teslaShareTraffic >= 0.14 && teslaShareTraffic <= 0.34,
  `Expected Bay Area Tesla share in 14%-34% on freeways/arterials, got ${(teslaShareTraffic * 100).toFixed(1)}% (n=${bayAreaCommuterPool.length})`,
)

// 9c. Rivian Milpitas Service + Demo Center (755 Yosemite Dr) 5x+ surge!
// Check both moving Yosemite Dr / Rivian-hub traffic AND real public/data/parking.json lots!
const yosemiteTraffic = arterialCars.filter((v) => /yosemite/i.test(v.roadName))
assert.ok(yosemiteTraffic.length >= 20, `Expected >= 20 moving cars on Yosemite Drive, got ${yosemiteTraffic.length}`)
const rivianBaselineTraffic = shareOf(bayAreaCommuterPool, (v) => v.brand === 'rivian')
const rivianYosemiteTraffic = shareOf(yosemiteTraffic, (v) => v.brand === 'rivian')
const rivianTrafficBoost = rivianYosemiteTraffic / Math.max(0.01, rivianBaselineTraffic)
assert.ok(
  rivianYosemiteTraffic >= 0.30 && rivianTrafficBoost >= 5.0,
  `Expected Rivian 5x+ surge on Yosemite Dr moving traffic: yosemite=${(rivianYosemiteTraffic * 100).toFixed(1)}% vs baseline=${(rivianBaselineTraffic * 100).toFixed(1)}% (${rivianTrafficBoost.toFixed(1)}x)`,
)

// Also verify parked lots from real public/data/parking.json near 755 Yosemite Dr,
// subtle dusk "car meet" pockets at Great Mall & Milpitas Square / 99 Ranch, vs general city lots!
const parkingPlan = JSON.parse(readFileSync('public/data/parking.json', 'utf8'))
const gmMeet = BAY_AREA_HOTSPOTS.greatMallCarMeet
const msMeet = BAY_AREA_HOTSPOTS.milpitasSquareCarMeet
let yosParkedTotal = 0,
  yosParkedRivian = 0
let otherParkedTotal = 0,
  otherParkedRivian = 0,
  otherParkedTesla = 0,
  otherParkedEnth = 0,
  parkedVtaBuses = 0
let meetParkedTotal = 0,
  meetParkedEnth = 0
for (let rIdx = 0; rIdx < parkingPlan.rows.length; rIdx++) {
  const [u, v, yaw, n] = parkingPlan.rows[rIdx]
  const c = Math.cos(yaw),
    s = Math.sin(yaw)
  for (let i = 0; i < n; i += 2) {
    const x = u + i * parkingPlan.pitch * c
    const z = v + i * parkingPlan.pitch * s
    const seed = Math.imul(rIdx * 131 + i * 17 + 7, 0x45d9f3b) >>> 0
    const h1 = Math.imul(seed ^ (seed >>> 16), 0x45d9f3b) >>> 0
    const h2 = Math.imul((h1 ^ 0x9e3779b9) >>> 0, 0x27d4eb2d) >>> 0
    const picked = pickFleetVehicle(h1 / 4294967296, h2 / 4294967296, { x, z, roadType: 'parked' })
    if (picked.spec.id === 'vta_bus') parkedVtaBuses++
    const dHub = Math.hypot(x - hub.x, z - hub.z)
    const inMeet =
      Math.hypot(x - gmMeet.x, z - gmMeet.z) <= gmMeet.coreRadius ||
      Math.hypot(x - msMeet.x, z - msMeet.z) <= msMeet.coreRadius
    if (inMeet) {
      meetParkedTotal++
      if (picked.spec.brand === 'enthusiast') meetParkedEnth++
    } else if (dHub <= hub.coreRadius) {
      yosParkedTotal++
      if (picked.spec.brand === 'rivian') yosParkedRivian++
    } else if (dHub > 1400 && x < 900) {
      otherParkedTotal++
      if (picked.spec.brand === 'rivian') otherParkedRivian++
      if (picked.spec.brand === 'tesla') otherParkedTesla++
      if (picked.spec.brand === 'enthusiast') otherParkedEnth++
    }
  }
}
assert.equal(parkedVtaBuses, 0, 'VTA 40-ft buses must never spawn in passenger parking stalls')
assert.ok(yosParkedTotal >= 150, `Expected >= 150 sampled stalls near 755 Yosemite Dr, got ${yosParkedTotal}`)
assert.ok(meetParkedTotal >= 80, `Expected >= 80 sampled stalls inside Great Mall / 99 Ranch car-meet pockets, got ${meetParkedTotal}`)
const yosParkedRivianShare = yosParkedRivian / yosParkedTotal
const otherParkedRivianShare = otherParkedRivian / Math.max(1, otherParkedTotal)
const otherParkedTeslaShare = otherParkedTesla / Math.max(1, otherParkedTotal)
const otherParkedEnthShare = otherParkedEnth / Math.max(1, otherParkedTotal)
const meetParkedEnthShare = meetParkedEnth / meetParkedTotal
const rivianParkedBoost = yosParkedRivianShare / Math.max(0.005, otherParkedRivianShare)
const carMeetBoost = meetParkedEnthShare / Math.max(0.01, otherParkedEnthShare)
assert.ok(
  yosParkedRivianShare >= 0.40 && rivianParkedBoost >= 8.0,
  `Expected Rivian 8x+ surge in 755 Yosemite Dr parking lots: hub=${(yosParkedRivianShare * 100).toFixed(1)}% vs city=${(otherParkedRivianShare * 100).toFixed(1)}% (${rivianParkedBoost.toFixed(1)}x)`,
)
assert.ok(
  otherParkedTeslaShare >= 0.16 && otherParkedTeslaShare <= 0.30,
  `Expected 16%-30% parked Tesla share across Milpitas lots, got ${(otherParkedTeslaShare * 100).toFixed(1)}%`,
)
assert.ok(
  meetParkedEnthShare >= 0.30 && carMeetBoost >= 5.0,
  `Expected subtle dusk car-meet 5x+ enthusiast boost at Great Mall / 99 Ranch: meet=${(meetParkedEnthShare * 100).toFixed(1)}% vs city=${(otherParkedEnthShare * 100).toFixed(1)}% (${carMeetBoost.toFixed(1)}x)`,
)

// 9d. Calaveras / Felter / Sierra Rd Canyon Enthusiast Surge + VTA Transit Bus Corridor Check!
const canyonCars = snapshot.filter((v) => v.corridor === 'canyon')
assert.ok(canyonCars.length >= 80, `Expected >= 80 heavy canyon cars, got ${canyonCars.length}`)
const enthBaseline = shareOf(bayAreaCommuterPool, (v) => v.brand === 'enthusiast')
const enthCanyon = shareOf(canyonCars, (v) => v.brand === 'enthusiast')
const canyonEnthBoost = enthCanyon / Math.max(0.01, enthBaseline)
const canyonBoxTrucks = canyonCars.filter((v) => v.modelId === 'box_truck').length
const canyonVtaBuses = canyonCars.filter((v) => v.modelId === 'vta_bus').length
const vtaArterialBuses = arterialCars.filter((v) => v.modelId === 'vta_bus')
assert.ok(
  enthCanyon >= 0.40 && canyonEnthBoost >= 5.0,
  `Expected Canyon enthusiast 5x+ surge on Calaveras/Felter/Sierra: canyon=${(enthCanyon * 100).toFixed(1)}% vs city=${(enthBaseline * 100).toFixed(1)}% (${canyonEnthBoost.toFixed(1)}x)`,
)
assert.equal(canyonBoxTrucks, 0, 'Commercial box trucks should not spawn on mountain canyon twisties')
assert.equal(canyonVtaBuses, 0, 'VTA transit buses should not spawn on mountain canyon twisties')
assert.ok(vtaArterialBuses.length >= 6, `Expected >= 6 VTA transit buses on major Milpitas corridors, got ${vtaArterialBuses.length}`)
for (const bus of vtaArterialBuses) {
  assert.ok(
    /montague expressway|great mall parkway|milpitas boulevard|calaveras boulevard/i.test(bus.roadName),
    `VTA bus spawned outside transit corridors on '${bus.roadName}'`,
  )
}

// 9e. Analytical verification of Silicon Valley specialty sightings (Waymo, Lucid, I-880 Tesla, Sierra Summit parked).
const i880Analytical = estimateFleetShares({ x: -3100, z: -800, roadType: 'freeway', roadRef: 'I 880', laneIndex: 1 })
const techAnalytical = estimateFleetShares({ x: -3034, z: 2078, roadType: 'arterial' })
const summitAnalytical = estimateFleetShares({
  x: BAY_AREA_HOTSPOTS.canyonGateway.sierraPreserveLot[0],
  z: BAY_AREA_HOTSPOTS.canyonGateway.sierraPreserveLot[1],
  roadType: 'parked',
})
assert.ok(i880Analytical.byBrand.tesla >= 0.20, 'Expected >= 20% Tesla share on I-880 North toward Fremont')
assert.ok(i880Analytical.byBrand.lucid >= 0.02, 'Expected elevated Lucid Air share on I-880 toward Newark HQ')
assert.ok(techAnalytical.byBrand.waymo >= 0.04, 'Expected elevated Waymo I-PACE share in Silicon Valley tech corridor')
assert.ok(summitAnalytical.byBrand.enthusiast >= 0.48, 'Expected >= 48% enthusiast cars at Sierra Vista Summit lot')

// Verify iconic Wave 1 + Wave 2 Bay Area vehicles actually spawn in heavy Bay Area traffic!
const seenModels = new Set(snapshot.map((v) => v.modelId))
for (const mustSee of [
  'tesla_model_y',
  'tesla_model_3',
  'tesla_model_sx',
  'rivian_r1s',
  'rivian_r1t',
  'rivian_edv',
  'waymo_ipace',
  'vta_bus',
  'subaru_wagon',
  'porsche_911',
  'touge_coupe',
  'classic_jdm_euro',
]) {
  assert.ok(seenModels.has(mustSee), `Expected Bay Area iconic model '${mustSee}' in active traffic`)
}

// 10. Anti-pileup & motion regression tests across all corridors (including E Calaveras & Piedmont).
const motionScene = new T.Scene()
const motionFlow = traffic(motionScene, map)
const motionMeshes = motionScene.children.filter((o) => o instanceof T.InstancedMesh)
car.reset({ x: -1000, z: 0, yaw: 0 })
car.speed = 0
car.course = 0
const parkRoad = map.closest(car.x, car.z).seg.road
motionFlow.update(0, car, parkRoad, { density: 'heavy' })
const snap0 = motionFlow.fleetSnapshot('heavy')
for (let i = 1; i <= 50; i++) {
  motionFlow.update(i * 0.1, car, parkRoad, { density: 'heavy' })
}
const snap5 = motionFlow.fleetSnapshot('heavy')

const motionSummary = {}
for (const corridor of ['freeway', 'arterial', 'canyon']) {
  const a = snap0.filter((v) => v.corridor === corridor)
  const b = snap5.filter((v) => v.corridor === corridor)
  assert.equal(a.length, b.length, `Corridor ${corridor} count drifted during step`)
  let stuck = 0
  let minMove = Infinity
  for (let i = 0; i < b.length; i++) {
    const move = Math.hypot(b[i].x - a[i].x, b[i].z - a[i].z)
    if (move < minMove) minMove = move
    if (move < 10) stuck++
  }
  assert.equal(
    stuck,
    0,
    `Expected 0 stuck (<10m in 5s) vehicles in ${corridor}, got ${stuck} (minMove=${minMove.toFixed(2)}m)`,
  )
  motionSummary[corridor] = { count: b.length, stuck, minMove: +minMove.toFixed(2) }
}

const canyonAt5 = snap5.filter((v) => v.corridor === 'canyon')
let maxCanyonCluster = 0
for (let i = 0; i < canyonAt5.length; i++) {
  let nearby = 0
  for (let j = 0; j < canyonAt5.length; j++) {
    if (Math.hypot(canyonAt5[i].x - canyonAt5[j].x, canyonAt5[i].z - canyonAt5[j].z) < 20) nearby++
  }
  if (nearby > maxCanyonCluster) maxCanyonCluster = nearby
}
assert.ok(
  maxCanyonCluster <= 3,
  `Expected no canyon pile-up (>3 vehicles within 20m), got maxCluster=${maxCanyonCluster}`,
)
const canyonNear712 = canyonAt5.filter((v) => Math.hypot(v.x - 1027.5, v.z - -295.9) < 25).length
assert.ok(
  canyonNear712 <= 3,
  `Expected <=3 canyon vehicles within 25m of E Calaveras & Piedmont (1027.5, -295.9), got ${canyonNear712}`,
)
const halfCanyon = Math.floor(canyonAt5.length / 2)
const firstHalfFoothills = canyonAt5.slice(0, halfCanyon).some((v) => v.x > 3000)
const secondHalfFoothills = canyonAt5.slice(halfCanyon).some((v) => v.x > 3000)
assert.ok(
  firstHalfFoothills && secondHalfFoothills,
  `Expected both canyon loop directions to span foothills (x > 3000): first=${firstHalfFoothills}, second=${secondHalfFoothills}`,
)
let canyonOnRoad = 0
for (const v of canyonAt5) {
  if (map.driveHit(v.x, v.z).margin < 2.2) canyonOnRoad++
}
const canyonPavedPct = canyonOnRoad / canyonAt5.length
assert.ok(
  canyonPavedPct >= 0.95,
  `Expected >=95% canyon vehicles on pavement, got ${(canyonPavedPct * 100).toFixed(1)}%`,
)

// Place player right at the reported E Calaveras Blvd & Piedmont Rd viewpoint and check rendered meshes.
car.reset({ x: 1053.7, z: -306.1, yaw: -1.847 })
car.speed = 0
car.course = -1.847
const viewRoad = map.closest(car.x, car.z).seg.road
for (const tCheck of [0, 5.0]) {
  motionFlow.update(tCheck, car, viewRoad, { density: 'heavy' })
  const rendered = meshPositions(motionMeshes)
  const nearInter = rendered.filter((p) => Math.hypot(p.x - 1032.7, p.z - -297.4) < 20).length
  assert.ok(
    nearInter <= 4,
    `Expected <=4 rendered vehicles within 20m of (1032.7, -297.4) at t=${tCheck}, got ${nearInter}`,
  )
  let stacked = 0
  for (let i = 0; i < rendered.length; i++) {
    for (let j = i + 1; j < rendered.length; j++) {
      if (
        Math.hypot(rendered[i].x - rendered[j].x, rendered[i].z - rendered[j].z) < 0.5 &&
        Math.abs(rendered[i].y - rendered[j].y) < 1.5
      ) {
        stacked++
      }
    }
  }
  assert.equal(stacked, 0, `Expected 0 stacked rendered vehicle pairs at t=${tCheck}, got ${stacked}`)
}

console.log(
  JSON.stringify(
    {
      ok: true,
      vehicleModels: BAY_AREA_FLEET.length,
      densities: byDensity,
      maxCapacity,
      avoidStats,
      yieldStats,
      canyonStats: canyonFlow.stats(),
      bareFreewayActive: bareFlow.stats().freewayActive,
      motionCheck: {
        ...motionSummary,
        maxCanyonCluster,
        canyonNear712,
        canyonPavedPct: +(canyonPavedPct * 100).toFixed(1),
      },
      bayAreaFleetStats: {
        totalHeavySpawned: snapshot.length,
        arterialPavedPct: +(arterialPavedPct * 100).toFixed(1),
        vtaArterialBusesActive: vtaArterialBuses.length,
        teslaShareFreewayArterialPct: +(teslaShareTraffic * 100).toFixed(1),
        teslaShareParkedCityPct: +(otherParkedTeslaShare * 100).toFixed(1),
        rivianBaselineTrafficPct: +(rivianBaselineTraffic * 100).toFixed(1),
        rivianYosemiteTrafficPct: +(rivianYosemiteTraffic * 100).toFixed(1),
        rivianYosemiteTrafficBoostX: +rivianTrafficBoost.toFixed(1),
        rivianParkedCityPct: +(otherParkedRivianShare * 100).toFixed(1),
        rivianParked755YosemitePct: +(yosParkedRivianShare * 100).toFixed(1),
        rivianParked755YosemiteBoostX: +rivianParkedBoost.toFixed(1),
        carMeetParkedEnthPct: +(meetParkedEnthShare * 100).toFixed(1),
        carMeetBoostX: +carMeetBoost.toFixed(1),
        enthusiastBaselineTrafficPct: +(enthBaseline * 100).toFixed(1),
        enthusiastCanyonTrafficPct: +(enthCanyon * 100).toFixed(1),
        enthusiastCanyonBoostX: +canyonEnthBoost.toFixed(1),
        distinctModelsSpawned: seenModels.size,
      },
    },
    null,
    2,
  ),
)
