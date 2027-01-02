import { paintDixon } from './dixonSurface'
import { paintPiedmont } from './piedmontSurface'
import { paintPinard } from './pinardSurface'
import { paintLevin } from './levin'
import { bayPoint, paintBay } from './playerBay'
import { yosemiteSurface } from './streetscape/yosemiteSurface'
import { paintAshland } from './streetscape/ashlandGround'
import { paintStarlite } from './starliteSite'
import { paintCardoza } from './cardozaSite'
import { yardBed, yardMasts } from './yardSurface'
import { lowerSurface } from './lowerSierraPlan'
import { paintFields } from './sierraFields'
import { paintHollow } from './calaverasHollow'
import { paintSierraLandmarks } from './sierraLandmarks'
import { habitat, paintVerge } from './sierraData'
import { vergeShader } from './sierraSurface'
import { landessCorners } from './landessWalk'
import { curvePaint, lowerSierraEdge } from './corridorPaint'
import { paintMilmontWalk } from './milmontWorks'
import { vista, ridgeShader } from './vista'
import { milmontCut, milmontTile } from './milmontPlan'
import { lagunaWalk } from './streetscape/lagunaWalk'
import { milmontChannel } from './milmontChannel'
import { creekOpening, intersectsCreek } from './berryessaPlan'
import { paintPines } from './streetscape/pines'
import { paintStreetMarkings, parkVictoriaWalks } from './streetMarkings'
import { paintYosemiteLight } from './streetscape/yosemiteLights'
import { paintControl } from './controls'
import { bridgePoint, calaverasDeck, calaverasStreet, halfSpan } from './calaveras'
import type { BarrierGrid } from './barrier'
import { sunnyhillsMedian } from './streetscape/sunnyhills'
import { decks } from './decks'
import { felterBanks } from './felterMesh'
import { montagueShoulders } from './montagueCreek'
import { vehicleLight } from './roadLighting'
import { freewayPaint } from './pavement'
import { paintDempsey } from './streetscape/dempseyPlan'
import { paintJacklin } from './jacklinStreet'
import { paintShell } from './calaverasShellSite'
import { paintParking } from './parkingScene'
import { drivewayFlare } from './parking'
import { montagueDecks, montagueShade } from './montague880'
import { lookdevUniforms, patchDirectionalShadowFade } from './lookdev'
import * as T from 'three'
import type { Vehicle } from './vehicles'
import { Terrain, local, type Point, type Road, type Lot } from './map'
export type Plot = { driveway?: boolean; grass?: boolean; x: number; z: number; yaw: number; w: number; d: number; color: string }
export type Flat = { lawns: Lot[]; paving: Plot[]; lights: number[][]; shadows: number[][] }
const fog = '#bc95b2'
function tileTexture(
  map: Terrain,
  decor: Flat,
  x: number,
  z: number,
  n: number,
  size = map.data.bounds.size,
  reuse?: T.CanvasTexture,
) {
  const { points, pad, padRadius } = map.data
  const profiles = map.roadsNear(x + size / 2, z + size / 2, size / 2 + 30)
  const c = (reuse?.image as HTMLCanvasElement | undefined) ?? document.createElement('canvas')
  if (!reuse) c.width = c.height = n
  const ctx = c.getContext('2d', { alpha: false })!
  const s = n / size
  ctx.setTransform(s, 0, 0, s, -x * s, -z * s)
  function near(a: number, b: number, r = 25) {
    return a > x - r && a < x + size + r && b > z - r && b < z + size + r
  }
  ctx.fillStyle = '#405458'
  ctx.fillRect(x, z, size, size)
  if (x + size > 1100) {
    const hills = ctx.createLinearGradient(1100, 0, 1380, 0)
    hills.addColorStop(0, '#405458')
    hills.addColorStop(1, '#706052')
    ctx.fillStyle = hills
    ctx.fillRect(x, z, size, size)
  }
  for (const lot of decor.lawns) {
    if (lot.type === 'parking' && map.parking) continue
    if (!lot.ring.some(([u, v]) => near(u, v, 130))) continue
    ctx.fillStyle = lot.type === 'parking' ? '#555769' : lot.type === 'pitch' ? '#4f7b6c' : '#395c55'
    ctx.beginPath()
    for (const p of lot.ring) ctx.lineTo(...p)
    ctx.closePath()
    ctx.fill()
    if (lot.type === 'pitch') {
      ctx.strokeStyle = '#a2a58b'
      ctx.lineWidth = 0.18
      ctx.stroke()
    }
  }
  paintCardoza(ctx, x, z, size)
  paintStarlite(ctx, x, z, size)
  yardBed(ctx, x, z, size)
  // Ballast extends between the parallel sorting tracks and narrows
  // along the industrial leads. Overpaint with paved street crossings.
  if (map.rail?.nearby(x + size / 2, z + size / 2)) {
    ctx.save()
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    for (const [k, rows] of map.rail.rows.entries()) {
      const line = map.rail.data.lines[k]
      if (line.kind !== 'freight') continue
      ctx.beginPath()
      let drawing = false
      for (const p of rows) {
        if (p.bridge || !near(p.x, p.z, 24)) {
          drawing = false
          continue
        }
        if (!drawing) ctx.moveTo(p.x, p.z)
        else ctx.lineTo(p.x, p.z)
        drawing = true
      }
      ctx.strokeStyle = line.role === 'yard' ? '#605957' : '#605753'
      ctx.lineWidth = line.role === 'yard' ? 11 : 5.6
      ctx.stroke()
    }
    ctx.restore()
  }
  const paving = decor.paving.filter((p) => near(p.x, p.z, 60))
  for (const p of paving.sort((a, b) => Number(!!b.grass) - Number(!!a.grass))) {
    if (p.driveway) continue
    ctx.save()
    ctx.translate(p.x, p.z)
    ctx.rotate(p.yaw)
    ctx.fillStyle = p.color
    ctx.fillRect(-p.w / 2, -p.d / 2, p.w, p.d)
    ctx.restore()
  }
  if (map.data.corridor?.id === 'sierra-loop') {
    paintVerge(ctx,x,z,size,n)
    paintFields(ctx,x,z,size)
    paintLevin(ctx, x, z, size)
    paintSierraLandmarks(ctx,x,z,size)
  }
  paintParking(ctx, map, profiles, x, z, size, n)
  paintShell(ctx, x, z, size)
  for (const [u, v, r, yaw, halfWidth] of decor.shadows) {
    if (!near(u, v, r)) continue
    if (halfWidth) {
      // Tight chassis undercarriage contact AO aligned to parked vehicles.
      ctx.save()
      ctx.translate(u, v)
      ctx.rotate(yaw)
      ctx.fillStyle = 'rgba(13,12,34,.22)'
      for (const pad of [0.28, 0.08, -0.1]) {
        const w = halfWidth + pad,
          d = r - 0.22 + pad
        ctx.beginPath()
        ctx.roundRect(-w, -d, w * 2, d * 2, 0.5)
        ctx.fill()
      }
      ctx.restore()
      continue
    }
    // Soft ground-contact AO smudge under trees & foundations; crisp directional
    // shadows come from the live 3D shadow map.
    ctx.fillStyle = 'rgba(18,18,43,.15)'
    ctx.beginPath()
    ctx.ellipse(u, v, r * 0.78, 0.58 * r, 0, 0, 2 * Math.PI)
    ctx.fill()
  }
  const groundRoads = profiles.filter(
    (r) => !r.parking && !r.deck && r.chain.some((i) => near(points[i][0], points[i][1])),
  )
  const parts = groundRoads.filter((r) => !r.freeway)
  const junctions = local(map.junctionTiles, x + size / 2, z + size / 2, size / 2 + 30).filter(
    (j) => near(j.p[0], j.p[1]) && j.arms.some((s) => !s.road.freeway && !s.road.deck),
  )
  const asphalt = '#474961',
    white = '#b4b5c6',
    yellow = '#edb15f'
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  function street(r: Road, offset = 0) {
    ctx.beginPath()
    if (map.data.corridor && (r.rural || r.name === 'Calaveras Road') && curvePaint(ctx, map, r, offset)) return
    const first = points[r.chain[0]],
      last = points[r.chain.at(-1)!]
    const yaw = Math.atan2(last[0] - first[0], first[1] - last[1])
    for (const i of r.chain) {
      const p = points[i]
      ctx.lineTo(p[0] + offset * Math.cos(yaw), p[1] + offset * Math.sin(yaw))
    }
  }
  function dot(p: Point, r: number, col: string) {
    ctx.fillStyle = col
    ctx.beginPath()
    ctx.arc(p[0], p[1], r, 0, Math.PI * 2)
    ctx.fill()
  }
  function stroke(w: number, col: string) {
    ctx.lineWidth = w
    ctx.strokeStyle = col
    ctx.stroke()
  }
  const strip = (ext: number, col: string) => {
    for (const road of parts) {
      street(road)
      if (ext>0 && (road.rural || road.name==='Calaveras Road' && points[road.chain[0]][0]>1300)) {
        if (ext===.12) stroke(road.width+.23,'#514a46')
        continue
      }
      stroke(road.width + ext * (road.rural || road.name === 'Calaveras Road' ? 0.36 : 1), col)
    }
    if (padRadius && near(pad[0], pad[1])) dot(pad, padRadius + ext * 0.22, col)
  }
  strip(4.25, '#343649')
  strip(4, '#838092')
  for (const road of parts) {
    if (!map.hasCalaveras || !calaverasStreet(road.way)) continue
    // A planted median with a thin curb return rather than a sidewalk
    // wrapping the entire boulevard. The outside sidewalk stays in place.
    street(road, -road.width * 0.5 - 1.3)
    stroke(2.06, '#545952')
    street(road, -road.width * 0.5 - 0.21)
    stroke(0.28, '#b7ab9f')
  }
  strip(0.92, '#585568')
  strip(0.75, '#aaa3a6')
  strip(0.12, '#292b3f')
  if (near(1321, 1906, 95)) landessCorners(ctx, asphalt)
  // Break only the curb and walk under an attached residential apron.
  // Draw the slab here so the sidewalk cannot cover the driveway mouth.
  for (const p of paving) {
    if (!p.driveway) continue
    ctx.save()
    ctx.translate(p.x, p.z)
    ctx.rotate(p.yaw)
    ctx.fillStyle = p.color
    ctx.fillRect(-p.w / 2, -p.d / 2, p.w, p.d)
    ctx.fillStyle = '#696374'
    const seams = Math.ceil(p.d / 3)
    for (let i = 1; i < seams; i++)
      ctx.fillRect(-p.w / 2, p.d * (i / seams - 0.5), p.w, 0.055)
    ctx.restore()
  }
  paintAshland(ctx, map, paving, x, z, size)
  paintPines(ctx, x, z, size)
  // Cut the sidewalk at each real driveway without erasing lane paint.
  for (const r of profiles) {
    if (!r.mouth) continue
    for (const i of [0, 1]) {
      if (!(r.mouth & (1 << i))) continue
      const a = points[r.chain[i]],
        b = points[r.chain[1 - i]]
      const dx = b[0] - a[0],
        dz = b[1] - a[1],
        length = Math.min(12, Math.hypot(dx, dz))
      const start = r.width / 2 + drivewayFlare(0),
        end = r.width / 2 + drivewayFlare(length)
      ctx.save()
      ctx.translate(a[0], a[1])
      ctx.rotate(Math.atan2(dx, -dz))
      ctx.beginPath()
      ctx.moveTo(-start, 0)
      ctx.lineTo(-end, -length)
      ctx.lineTo(end, -length)
      ctx.lineTo(start, 0)
      ctx.fillStyle = '#494a5d'
      ctx.fill()
      ctx.restore()
    }
  }
  paintDempsey(ctx, x, z, size)
  paintJacklin(ctx, x, z, size)
  if (map.data.corridor?.id === 'sierra-loop') paintHollow(ctx, x, z, size)
  const hasBridge = map.hasCalaveras && near(-369, 92, 60) && map.decks.has(51383539)
  // The four OSM centrelines meet the skewed slab at slightly different
  // stations. Pave straight to both full-width joints, including the median.
  if (hasBridge) {
    ctx.fillStyle = '#46495d'
    for (const side of [-1, 1]) {
      ctx.beginPath()
      for (const [u, k] of [
        [-36.75, -4],
        [36.75, -4],
        [36.75, 3],
        [-36.75, 3],
      ]) {
        const a = bridgePoint(u, side * (halfSpan + k))
        ctx.lineTo(a.x, a.z)
      }
      ctx.fill()
    }
  }
  if (near(-2357, -2176, 130)) sunnyhillsMedian(ctx, asphalt)
  freewayPaint(ctx, map, groundRoads, s)
  montagueShoulders(ctx, x, z, size)
  strip(0, asphalt)
  paintMilmontWalk(ctx, x, z, size)
  for (const j of junctions) dot(j.p, j.radius + 1, asphalt)
  paintVerge(ctx,x,z,size,n,true)
  // Road paint follows the digitized centreline. Stop bars are set back at junctions.
  ctx.lineCap = 'butt'
  for (const r of parts) {
    const h = r.width / 2
    for (const k of [-1, 1]) {
      street(r, k * (h - 0.24))
      stroke(0.19, '#69697d')
      const rural = r.rural || r.name === 'Calaveras Road'
      if (h > 5.3 || rural) {
        const offset = k * (h - (rural ? 0.64 : 1.55))
        if (r.way !== 776123737 || !lowerSierraEdge(ctx, map, parts, r, offset)) street(r, offset)
        stroke(0.14, white)
      }
      if (!r.dir && r.lanes > 1 && (rural || h > 5.3 || r.name === 'Ayer Street')) {
        street(r, k * 0.15)
        stroke(0.115, yellow)
      }
    }
    if (r.dir) {
      street(r, -h + 0.3)
      stroke(0.15, yellow)
    }
    if (r.dir || r.lanes === 4) {
      ctx.setLineDash([3, 5.5])
      for (let i = 1; i < r.lanes; i++) {
        if (!r.dir && i === 2) continue
        street(r, ((2 * i) / r.lanes - 1) * h)
        stroke(0.16, white)
      }
      ctx.setLineDash([])
    }
  }
  for (const j of junctions) {
    if (j.names.length === 1 && j.arms.length < 4) continue
    dot(j.p, j.radius + 1, asphalt)
  }
  paintPinard(ctx, x, z, size)
  if (padRadius && near(pad[0], pad[1])) {
    dot(pad, padRadius - 0.25, asphalt)
    ctx.beginPath()
    ctx.arc(pad[0], pad[1], padRadius - 1, map.data.padHeading - 3.92, map.data.padHeading + 0.78)
    ctx.setLineDash([2, 1])
    stroke(0.35, yellow)
    ctx.setLineDash([])
  }
  if (map.data.corridor?.id === 'sierra-loop') paintPiedmont(ctx, x, z, size)
  if (map.data.corridor?.id === 'sierra-loop') lowerSurface(ctx, x, z, size)
  // Treat the four actual nodes at the divided boulevard as one paved
  // junction for paint purposes. Keep the four distinct graph vertices.
  if (near(5, -8, 41)) {
    ctx.save()
    ctx.translate(4.8, -8.25)
    ctx.rotate(-0.265)
    ctx.fillStyle = asphalt
    ctx.fillRect(-14, -15, 28, 30)
    ctx.fillRect(-12, -18.5, 24, 37)
    ctx.fillRect(-18, -12.8, 36, 25.6)
    ctx.restore()
  }
  if (near(-2403, -2383, 72)) paintDixon(ctx, asphalt)
  const walks = near(0, 0, 64) ? parkVictoriaWalks(map) : []
  if (walks.length) paintStreetMarkings(ctx, walks, asphalt)
  // Paint from the same placement as the hardware. Include poles in
  // neighbouring cells when their stop lines lie across the tile boundary.
  // The pole can be 74 m from its stop bar. A divided crosswalk can
  // extend another 40 m into the adjacent tile.
  for (const c of local(map.controlTiles, x + size / 2, z + size / 2, size / 2 + 115)) {
    if (c.kind === 'signal' && c.group === 3707882184 && walks.some((w) => w.leg.from === c.from)) continue
    if (c.bar && near(c.bar[0], c.bar[1], 40)) paintControl(ctx, c)
  }
  yosemiteSurface(ctx, x, z, size)
  if (x < -1170 && x + size > -1790 && z < 1210 && z + size > 480 && !location.search.includes('daylight')) {
    for (const [u, v] of yardMasts(map)) {
      if (!near(u, v, 24)) continue
      const pool = ctx.createRadialGradient(u, v, 1, u, v, 23)
      pool.addColorStop(0,'rgba(254,202,133,.36)')
      pool.addColorStop(1,'rgba(239,177,114,0)')
      ctx.fillStyle = pool
      ctx.fillRect(u - 24, v - 24, 48, 48)
    }
  }
  if (near(...bayPoint(0, 0), 21)) paintBay(ctx)
  // The optional fourth field carries the yaw of a directional LED.
  for (const [u, v, r, yaw] of decor.lights) {
    if (!near(u, v)) continue
    if (yaw !== undefined) {
      paintYosemiteLight(ctx, u, v, r, yaw)
      continue
    }
    const grad = ctx.createRadialGradient(u, v, 0, u, v, r)
    grad.addColorStop(0, 'rgba(255,172,94,.29)')
    grad.addColorStop(0.45, 'rgba(248,144,86,.15)')
    grad.addColorStop(1, 'rgba(246,125,89,0)')
    ctx.fillStyle = grad
    ctx.fillRect(u - r, v - r, 2 * r, 2 * r)
  }
  // Cast continuous, feathered shadows from the structural deck onto the
  // lower surface in texture space. No overlapping transparent mesh seams.
  if (near(-2178, 3775, 90) && map.decks.has(157782105)) montagueShade(ctx)
  const spans = profiles.filter(
    (r) => r.deck && !montagueDecks.has(r.way) && !(map.hasCalaveras && calaverasDeck(r.way)),
  )
  if (spans.length || hasBridge) {
    ctx.save()
    ctx.lineCap = 'butt'
    for (const [spread, alpha] of [
      [6, 0.1],
      [2, 0.18],
      [-1, 0.25],
    ]) {
      ctx.translate(-0.65, 0.18)
      if (hasBridge) {
        ctx.beginPath()
        for (const [u, k] of [
          [-37, -22],
          [37, -22],
          [37, 22],
          [-37, 22],
        ]) {
          const a = bridgePoint(u + Math.sign(u) * spread * 0.5, k)
          ctx.lineTo(a.x, a.z)
        }
        ctx.closePath()
        ctx.fillStyle = 'rgba(17,16,36,' + alpha + ')'
        ctx.fill()
      }
      for (const r of spans) {
        street(r)
        stroke(r.width + spread, 'rgba(17,16,36,' + alpha + ')')
      }
    }
    ctx.restore()
  }
  if (reuse) {
    reuse.needsUpdate = true
    return reuse
  }
  const t = new T.CanvasTexture(c)
  t.colorSpace = T.SRGBColorSpace
  t.flipY = false
  t.anisotropy = 8
  return t
}

// Far tiles use a 4 m grid. Retain every 2 m boundary sample so adjacent
// near tiles can switch resolution independently without opening cracks.
function distantGrid(size: number, n: number) {
  const positions: number[] = [],
    uv: number[] = [],
    indices: number[] = []
  const ids = new Int32Array((n + 1) ** 2).fill(-1)
  function vertex(i: number, j: number) {
    const k = i + j * (n + 1)
    if (ids[k] < 0) {
      ids[k] = positions.length / 3
      positions.push((i / n - 0.5) * size, 0, (j / n - 0.5) * size)
      uv.push(i / n, j / n)
    }
    return ids[k]
  }
  for (let j = 0; j < n; j += 2)
    for (let i = 0; i < n; i += 2) {
      const a = vertex(i, j),
        b = vertex(i, j + 2),
        c = vertex(i + 2, j + 2),
        d = vertex(i + 2, j)
      if (i && j && i + 2 < n && j + 2 < n) {
        indices.push(a, b, d, b, c, d)
        continue
      }
      const center = vertex(i + 1, j + 1),
        edge = [a]
      if (i === 0) edge.push(vertex(i, j + 1))
      edge.push(b)
      if (j + 2 === n) edge.push(vertex(i + 1, j + 2))
      edge.push(c)
      if (i + 2 === n) edge.push(vertex(i + 2, j + 1))
      edge.push(d)
      if (j === 0) edge.push(vertex(i + 1, j))
      for (let k = 0; k < edge.length; k++) indices.push(center, edge[k], edge[(k + 1) % edge.length])
    }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setIndex(indices)
  return g
}
function noise() {
  let seed = 371
  const data = new Uint8Array(256 * 256)
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0
    data[i] = seed >>> 24
  }
  const tex = new T.DataTexture(data, 256, 256, T.RedFormat)
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipMapLinearFilter
  tex.generateMipmaps = true
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.needsUpdate = true
  return tex
}
export function ground(
  scene: T.Scene,
  map: Terrain,
  flats: (x: number, z: number, size: number) => Flat,
  rails: BarrierGrid,
  streamed = false,
) {
  const {
    bounds: { x: x0, z: z0, nx, nz, step, size },
  } = map.data
  const n = size / step
  const mobile = document.documentElement.classList.contains('touch-ui')
  const geo = new T.PlaneGeometry(size, size, n, n)
  geo.rotateX(-Math.PI / 2)
  const far = (mobile || streamed) && n % 2 === 0 ? distantGrid(size, n) : geo
  // PlaneGeometry has the SW–NE diagonal; UV v must increase southward.
  const uv = geo.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i))
  const car = new T.Vector4(),
    footprint = { value: new T.Vector2() },
    brake = { value: 0 },
    grain = noise()
  const roadLights = { vehicle: { value: car }, footprint, brake, carY: { value: 0 } }
  decks(scene, map, roadLights, rails)
  // A second, car-centered marking texture keeps paint edges sharp in the
  // foreground without retaining large textures for every visible tile.
  const detail = { value: null as T.CanvasTexture | null },
    origin = { value: new T.Vector2(-1e6, -1e6) }
  const tiles = new Map<
    number,
    { mesh: T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>; res: number; surfaceUniform: { value: T.CanvasTexture } }
  >()
  const fogColor = scene.fog instanceof T.FogExp2 ? scene.fog.color : new T.Color(fog)
  const daylight = location.search.includes('daylight')
  const night = new URLSearchParams(location.search).has('night') && !daylight
  const updateLaguna = lagunaWalk(scene, map, flats, roadLights, grain, night)
  const updateMilmont = milmontChannel(scene, map, grain, roadLights, night, daylight, mobile)
  let updateFelter = map.data.corridor ? felterBanks(scene, map, grain, roadLights, night) : undefined
  let hills = map.data.corridor ? vista(scene, map, fogColor) : undefined
  const release = (t: T.CanvasTexture) => {
    t.dispose()
    // Safari may retain a detached canvas backing store until a later GC.
    if (mobile) {
      const canvas = t.image as HTMLCanvasElement
      canvas.width = canvas.height = 1
    }
  }
  const surface = (x: number, z: number, res: number) => {
    const t = tileTexture(map, flats(x, z, size), x, z, res)
    if (mobile) t.anisotropy = res < 512 ? 2 : 4
    return t
  }
  const shape = (x: number, z: number, res: number) => {
    const geometry = (res === 128 ? far : geo).clone(),
      p = geometry.attributes.position
    const opening = new Float32Array(p.count * 3)
    const penTile = milmontTile(x, z, size)
    const creekTile = intersectsCreek(x, z, size)
    const distant = new Float32Array(p.count * 3)
    for (let i = 0; i < p.count; i++) {
      const u = x + size / 2 + p.getX(i),
        v = z + size / 2 + p.getZ(i),
        h = map.height(u, v)
      if (hills && x + size > 1300) hills.horizon(u, v, distant, 3 * i)
      else distant[3 * i] = h
      p.setY(i, map.rail?.terrain(u, v, h, opening, 3 * i) ?? h)
      if (!map.rail) opening[3 * i + 2] = 1
      if (penTile) milmontCut(u, v, p.getY(i), opening, 3 * i)
      if (creekTile) creekOpening(u, v, p.getY(i), opening, 3 * i)
    }
    geometry.setAttribute('distant', new T.BufferAttribute(distant, 3))
    geometry.setAttribute('opening', new T.BufferAttribute(opening, 3))
    geometry.computeVertexNormals()
    return geometry
  }
  const create = (x: number, z: number, res: number) => {
    const geometry = shape(x, z, res)
    const surfaceUniform = { value: surface(x, z, res) }
    const material = new T.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.82,
      metalness: 0.02,
      envMapIntensity: 0.72,
      fog: true,
    })
    material.customProgramCacheKey = () => `ld-ground-${night ? 'n' : daylight ? 'd' : 's'}`
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, {
        detail,
        origin,
        surface: surfaceUniform,
        grain: { value: grain },
        uSurfaceNoise: lookdevUniforms.uSurfaceNoise,
        uWetness: lookdevUniforms.uWetness,
        uOvercast: lookdevUniforms.uOvercast,
        uTime: lookdevUniforms.uTime,
        uShadowCenter: lookdevUniforms.uShadowCenter,
        uShadowRadius: lookdevUniforms.uShadowRadius,
        uDaylight: lookdevUniforms.uDaylight,
        uNight: lookdevUniforms.uNight,
        ...roadLights,
        ...habitat.uniforms,
        fogCol: { value: fogColor },
        strength: hills?.strength ?? { value: 0 },
        tileSize: { value: size },
      })

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          attribute vec3 opening, distant;
          uniform float strength;
          varying vec3 ridge;
          varying vec3 railCut;
          varying vec3 vLdWorldPos;
          varying vec3 vGroundN;
          varying vec2 page;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vec4 ldWp0 = modelMatrix * vec4( transformed, 1.0 );
          float ldFarT = smoothstep( 330.0, 480.0, distance( ldWp0.xz, cameraPosition.xz ) ) * smoothstep( 0.0, 0.04, strength );
          transformed.y = mix( transformed.y, distant.x - modelMatrix[3].y, ldFarT );
          ldWp0 = modelMatrix * vec4( transformed, 1.0 );
          vLdWorldPos = ldWp0.xyz;
          ridge = vec3( distant.y, 0.0, distant.z );
          railCut = opening;
          vGroundN = normal;
          page = uv;`,
        )

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 railCut;
          varying vec3 vLdWorldPos;
          varying vec3 vGroundN;
          varying vec2 page;
          varying vec3 ridge;
          uniform sampler2D surface, grain, detail, uSurfaceNoise;
          uniform vec2 origin;
          uniform float tileSize;
          uniform float uWetness, uOvercast, uTime, uShadowRadius, uDaylight, uNight;
          uniform vec3 uShadowCenter, fogCol;
          uniform float strength;
          ${vehicleLight}
          ${ridgeShader}
          ${vergeShader}
          vec3 sampleGroundColor( vec2 uvPage, vec2 xzPos, float detBlend ) {
            vec3 c = texture2D( surface, uvPage ).rgb;
            if ( detBlend > 0.002 ) {
              vec2 detUV = ( xzPos - origin ) / 40.0 + 0.5;
              c = mix( c, texture2D( detail, detUV ).rgb, detBlend );
            }
            return c;
          }
          float poolMaskAt( vec3 c ) {
            float l = dot( c, vec3( 0.299, 0.587, 0.114 ) );
            float pnt = clamp(
              smoothstep( 0.40, 0.49, l ) +
              smoothstep( 0.24, 0.44, c.r - c.b ) * smoothstep( 0.28, 0.45, c.r ),
              0.0, 1.0
            );
            return smoothstep( 0.022, 0.072, c.r - c.g ) * smoothstep( 0.095, 0.132, c.b ) * ( 1.0 - pnt );
          }
          float roadLikeAt( vec3 c ) {
            float l = dot( c, vec3( 0.299, 0.587, 0.114 ) );
            float notGreen = 1.0 - smoothstep( 0.008, 0.036, c.g - c.r );
            float notWalk = 1.0 - smoothstep( 0.145, 0.21, l );
            float aboveGutter = smoothstep( 0.026, 0.050, l );
            float warmPool = smoothstep( 0.022, 0.072, c.r - c.g ) * smoothstep( 0.095, 0.132, c.b );
            return clamp( notGreen * notWalk * aboveGutter + warmPool * 0.6, 0.0, 1.0 );
          }`,
        )
        .replace(
          '#include <map_fragment>',
          `#include <map_fragment>
          vec3 wp = vLdWorldPos;
          vec3 N = normalize( vGroundN );
          float gDist = distance( cameraPosition, wp );
          if ( railCut.x < 0.0 && wp.y < railCut.y ) discard;

          float detBlend = 1.0 - smoothstep( 9.0, 14.0, distance( vehicle.xy, wp.xz ) );
          vec3 col = sampleGroundColor( page, wp.xz, detBlend );
          vec3 baseColor = col;

          // Smooth surface classification from baked linear surface color
          float gLuma = dot( baseColor, vec3( 0.299, 0.587, 0.114 ) );
          float gMaxC = max( baseColor.r, max( baseColor.g, baseColor.b ) );
          float gMinC = min( baseColor.r, min( baseColor.g, baseColor.b ) );
          float gSat = ( gMaxC - gMinC ) / max( gMaxC, 0.001 );
          float isPaint = clamp(
            smoothstep( 0.40, 0.49, gLuma ) +
            smoothstep( 0.24, 0.44, baseColor.r - baseColor.b ) * smoothstep( 0.28, 0.45, baseColor.r ),
            0.0, 1.0
          );
          float isHillZone = smoothstep( 1100.0, 1220.0, wp.x );
          // Warm streetlight & yard-mast pools sit on cool urban asphalt/sidewalk/ballast (b >= 0.10)
          float streetPoolMask = smoothstep( 0.022, 0.072, baseColor.r - baseColor.g )
            * smoothstep( 0.095, 0.132, baseColor.b )
            * ( 1.0 - isPaint )
            * ( 1.0 - isHillZone );
          float isGreenGrass = smoothstep( 0.008, 0.036, baseColor.g - baseColor.r )
            * ( 1.0 - smoothstep( 0.035, 0.115, baseColor.b - baseColor.g ) );
          float isWarmDirt = smoothstep( 0.025, 0.085, baseColor.r - baseColor.b )
            * ( 1.0 - smoothstep( 0.088, 0.118, baseColor.b ) )
            * ( 1.0 - isPaint );
          float isGrass = clamp( isGreenGrass + isWarmDirt * ( 0.85 + 0.15 * isHillZone ), 0.0, 1.0 ) * ( 1.0 - streetPoolMask );
          float isSidewalk = smoothstep( 0.145, 0.235, gLuma ) * ( 1.0 - gSat * 1.45 ) * ( 1.0 - isPaint ) * ( 1.0 - isGrass );
          float isAsphalt = clamp( ( 1.0 - isGrass ) * ( 1.0 - isSidewalk ) * ( 1.0 - isPaint * 0.65 ), 0.0, 1.0 );

          // Multi-scale world-space procedural PBR surface noise
          vec4 nMacro = texture2D( uSurfaceNoise, wp.xz * 0.038 );
          vec4 nMed = texture2D( uSurfaceNoise, wp.xz * 0.32 );
          vec4 nFine = texture2D( uSurfaceNoise, wp.xz * 2.65 );
          float rough = texture2D( grain, wp.xz * 0.135 ).r - 0.5;
          float variation = texture2D( grain, wp.xz * 0.0025 ).r - 0.5;
          float microFade = 1.0 - smoothstep( 30.0, 125.0, gDist );

          // Sidewalk 1.5m concrete slab joints (fwidth-antialiased)
          vec2 slabGrid = abs( fract( wp.xz / 1.52 + 0.5 ) - 0.5 ) * 1.52;
          vec2 slabFw = max( vec2( 0.002 ), fwidth( wp.xz ) );
          float jointX = 1.0 - smoothstep( 0.004, 0.014 + slabFw.x * 0.55, slabGrid.x );
          float jointZ = 1.0 - smoothstep( 0.004, 0.014 + slabFw.y * 0.55, slabGrid.y );
          float slabJoint = max( jointX, jointZ ) * isSidewalk * microFade * ( 1.0 - smoothstep( 14.0, 42.0, gDist ) );
          float slabTone = ( texture2D( uSurfaceNoise, floor( wp.xz / 1.52 ) * 0.19 ).r - 0.5 ) * 0.075 * isSidewalk;

          // Neutralize dusk-violet pavement bias & lift twilight teal turf to sunlit California lawns in daylight
          vec3 dayAsphalt = vec3( gLuma ) * vec3( 0.96, 0.98, 1.02 );
          vec3 dayWalk = vec3( gLuma ) * vec3( 1.04, 1.01, 0.96 );
          col = mix( col, dayAsphalt, 0.62 * uDaylight * isAsphalt );
          col = mix( col, dayWalk, 0.45 * uDaylight * isSidewalk );
          col = mix( col, vec3( gLuma ) * vec3( 0.84, 0.90, 1.06 ), 0.36 * uNight * isAsphalt );
          float mowStripe = 0.94 + 0.12 * smoothstep( -0.32, 0.32, sin( ( wp.x * 0.72 + wp.z * 0.69 ) * 1.45 ) );
          float dryTurfPatch = smoothstep( 0.54, 0.84, nMacro.r * 0.62 + nMacro.b * 0.38 );
          vec3 caLawn = mix( vec3( 0.25, 0.41, 0.16 ), vec3( 0.44, 0.45, 0.21 ), dryTurfPatch * 0.58 );
          vec3 dayLawn = caLawn * clamp( gLuma * 3.8, 0.28, 1.28 ) * mowStripe;
          col = mix( col, dayLawn, 0.78 * uDaylight * isGreenGrass * ( 1.0 - isHillZone ) );
          // Soft warm dusk grass desaturation so residential lawns never read flat cyan-blue
          vec3 duskLawn = mix( col, caLawn * clamp( gLuma * 2.8, 0.20, 0.95 ), 0.36 );
          col = mix( col, duskLawn, ( 1.0 - uDaylight ) * ( 1.0 - uNight ) * isGreenGrass * ( 1.0 - isHillZone ) );

          // Asphalt aggregate & weathered bitumen contrast + subtle quartz sparkle + tar-sealant cracks
          float asphaltDetail = ( ( nFine.g - 0.5 ) * 0.25 + ( nMed.g - 0.5 ) * 0.16 + ( nMacro.r - 0.5 ) * 0.18 ) * isAsphalt;
          float crackFade = 1.0 - smoothstep( 22.0, 52.0, gDist );
          vec2 crackWarp = ( nMed.rb - 0.5 ) * 0.16;
          float nCrack = texture2D( uSurfaceNoise, wp.xz * 0.19 + crackWarp ).b;
          float crackFw = max( 0.008, length( fwidth( wp.xz ) ) * 0.18 );
          float crackPatch = smoothstep( 0.60, 0.78, nMacro.b );
          float tarCrack = ( 1.0 - smoothstep( 0.0, 0.020 + crackFw, abs( nCrack - 0.5 ) ) ) * crackPatch * isAsphalt * crackFade;
          float sparkle = smoothstep( 0.82, 0.97, nFine.a ) * isAsphalt * microFade * ( 1.0 - tarCrack ) * 0.045;
          float sidewalkDetail = ( ( nFine.g - 0.5 ) * 0.11 + ( nMed.r - 0.5 ) * 0.08 + slabTone ) * isSidewalk;
          float grassDetail = ( ( nFine.g - 0.5 ) * 0.20 + ( nMed.r - 0.5 ) * 0.22 + ( nMacro.b - 0.5 ) * 0.14 ) * isGrass;

          // Subtle dual wheel-path wear & intersection tire/oil tonal variation on asphalt
          float gWheelRut = 0.0;
          float gOilWear = 0.0;
          if ( isAsphalt > 0.05 && gDist < 140.0 ) {
            float axisOff = 6.2 / tileSize;
            float openE = roadLikeAt( texture2D( surface, clamp( page + vec2( axisOff, 0.0 ), 0.002, 0.998 ) ).rgb );
            float openW = roadLikeAt( texture2D( surface, clamp( page - vec2( axisOff, 0.0 ), 0.002, 0.998 ) ).rgb );
            float openN = roadLikeAt( texture2D( surface, clamp( page + vec2( 0.0, axisOff ), 0.002, 0.998 ) ).rgb );
            float openS = roadLikeAt( texture2D( surface, clamp( page - vec2( 0.0, axisOff ), 0.002, 0.998 ) ).rgb );
            float openX = openE + openW;
            float openZ = openN + openS;
            float axisConf = smoothstep( 0.28, 0.85, abs( openX - openZ ) );
            float isXRoad = smoothstep( -0.15, 0.15, openX - openZ );
            float isJunc = smoothstep( 1.25, 1.85, min( openX, openZ ) ) * ( 1.0 - isHillZone );
            float crossCoord = mix( wp.x, wp.z, isXRoad );
            float lanePos = abs( mod( crossCoord + 1.775, 3.55 ) - 1.775 );
            float uRut = ( lanePos - 0.86 ) / 0.34;
            float uCtr = lanePos / 0.48;
            float rutBand = exp( -uRut * uRut );
            float centerStrip = exp( -uCtr * uCtr );
            float wearFade = ( 1.0 - smoothstep( 42.0, 140.0, gDist ) ) * isAsphalt * ( 1.0 - tarCrack ) * ( 1.0 - isHillZone * 0.72 );
            float macroWear = 0.45 + 0.55 * nMacro.r;
            gWheelRut = rutBand * axisConf * macroWear * wearFade;
            float patchOil = smoothstep( 0.42, 0.78, nMacro.b * 0.58 + nMed.r * 0.42 );
            float juncRubber = isJunc * smoothstep( 0.30, 0.76, nMacro.r * 0.52 + nMed.b * 0.48 );
            gOilWear = clamp( centerStrip * axisConf * patchOil * 0.55 + juncRubber * 0.85, 0.0, 1.0 ) * wearFade;
          }

          col *= 1.0 + asphaltDetail + sidewalkDetail + grassDetail + variation * 0.10;
          col = mix( col, col * vec3( 1.055, 1.05, 1.07 ), gWheelRut * 0.78 );
          col *= 1.0 - gOilWear * 0.11;
          col *= 1.0 - tarCrack * 0.24;
          col += sparkle;
          col *= 1.0 - slabJoint * 0.18;

          // Wet weather puddle mask (slight wheel-rut pooling, slope-gated, matte tar cracks excluded)
          float puddleNoise = nMacro.b * 0.62 + nMed.r * 0.38 + gWheelRut * 0.085;
          float flatGate = smoothstep( 0.76, 0.96, N.y );
          float gPuddle = smoothstep( 0.42, 0.72, puddleNoise ) * uWetness * ( isAsphalt + isSidewalk * 0.40 ) * flatGate * ( 1.0 - tarCrack * 0.88 );
          float wetDarken = uWetness * ( isAsphalt * 0.36 + isSidewalk * 0.22 + isGrass * 0.14 );
          col *= 1.0 - wetDarken * ( 0.55 + 0.45 * gPuddle );

          // Preserve warm foothill ground & Sierra Loop corridor detail
          if ( wp.x > 3100.0 && col.r > col.b * 1.25 && col.r < 0.29 && col.g < col.r ) {
            float dry = texture2D( grain, wp.xz * 0.00021 ).r;
            float clump = texture2D( grain, wp.xz * 0.0011 ).r;
            float slope = 1.0 - clamp( N.y, 0.0, 1.0 );
            col *= mix( vec3( 0.63, 0.78, 0.76 ), vec3( 1.42, 1.17, 0.85 ), smoothstep( 0.18, 0.8, dry * 0.64 + clump * 0.36 + slope ) );
          }
          if ( wp.x > 1130.0 && gDist < 480.0 ) {
            col = sierraMaterial( col, baseColor, wp, N, gDist, rough, variation );
          }

          // Curb & gutter contact AO via 4-tap neighborhood luminance contrast
          float gContactAO = 1.0;
          if ( gDist < 72.0 ) {
            float tapOff = 0.26;
            vec2 du = vec2( tapOff / tileSize, 0.0 );
            vec2 dv = vec2( 0.0, tapOff / tileSize );
            vec3 cE = sampleGroundColor( page + du, wp.xz + vec2( tapOff, 0.0 ), detBlend );
            vec3 cW = sampleGroundColor( page - du, wp.xz - vec2( tapOff, 0.0 ), detBlend );
            vec3 cN = sampleGroundColor( page + dv, wp.xz + vec2( 0.0, tapOff ), detBlend );
            vec3 cS = sampleGroundColor( page - dv, wp.xz - vec2( 0.0, tapOff ), detBlend );
            float lE = dot( cE, vec3( 0.299, 0.587, 0.114 ) );
            float lW = dot( cW, vec3( 0.299, 0.587, 0.114 ) );
            float lN = dot( cN, vec3( 0.299, 0.587, 0.114 ) );
            float lS = dot( cS, vec3( 0.299, 0.587, 0.114 ) );
            float minNbr = min( min( lE, lW ), min( lN, lS ) );
            float maxNbr = max( max( lE, lW ), max( lN, lS ) );
            // Dark curb/gutter strip (#292b3f / #343649) sits at luma < 0.048
            float nearGutter = smoothstep( 0.056, 0.020, minNbr ) * smoothstep( 0.032, 0.095, maxNbr );
            float curbEdge = smoothstep( 0.08, 0.24, maxNbr - minNbr ) * ( 1.0 - isPaint );
            float aoFade = 1.0 - smoothstep( 38.0, 72.0, gDist );
            gContactAO = 1.0 - ( nearGutter * 0.38 + curbEdge * 0.16 + slabJoint * 0.24 ) * aoFade;
          }
          gContactAO *= railCut.z;

          // Calibrated reflectance gain for lit PBR ground across dusk / daylight / night
          float albedoGain = mix( 1.22, 1.08, uDaylight ) * mix( 1.0, 1.24, uNight );
          diffuseColor.rgb = min( col * albedoGain, vec3( 0.94 ) );
          // Warm streetlight pools painted onto the night/dusk canvas stay softly emissive
          float poolCore = streetPoolMask * pow( max( streetPoolMask, 1e-4 ), 0.15 );
          float poolGain = mix( 0.22, 0.88, uNight ) * ( 1.0 - uDaylight );
          totalEmissiveRadiance += baseColor * vec3( 1.50, 0.86, 0.35 ) * poolCore * poolGain;

          // Specular wet-road sodium-amber streak reflection aligned along camera view ray
          if ( uWetness > 0.02 && uDaylight < 0.95 && isHillZone < 0.95 && gDist < 220.0 ) {
            float streakSurf = isAsphalt + isSidewalk * 0.22;
            if ( streakSurf > 0.04 ) {
              vec3 toCam = cameraPosition - wp;
              float camLen = max( length( toCam ), 0.001 );
              vec2 vDirXZ = -toCam.xz / max( length( toCam.xz ), 0.001 );
              float nv = clamp( dot( N, toCam / camLen ), 0.0, 1.0 );
              float streakFres = pow( max( 1.0 - nv, 1e-4 ), 1.8 );
              float s1 = poolMaskAt( texture2D( surface, clamp( page + vDirXZ * ( 3.0 / tileSize ), 0.002, 0.998 ) ).rgb );
              float s2 = poolMaskAt( texture2D( surface, clamp( page + vDirXZ * ( 6.8 / tileSize ), 0.002, 0.998 ) ).rgb );
              float s3 = poolMaskAt( texture2D( surface, clamp( page + vDirXZ * ( 11.2 / tileSize ), 0.002, 0.998 ) ).rgb );
              float streakTap = s1 * 0.48 + s2 * 0.34 + s3 * 0.22;
              float rainShimmer = 1.0;
              if ( uWetness > 0.6 ) {
                rainShimmer = 0.86 + 0.14 * sin( wp.x * 5.2 + wp.z * 3.7 + uTime * 5.5 );
              }
              float breakup = 0.50 + 0.50 * smoothstep( 0.26, 0.78, nMed.g * 0.55 + nFine.g * 0.45 );
              float streakFade = 1.0 - smoothstep( 90.0, 220.0, gDist );
              float streakStr = streakTap * uWetness * streakSurf * mix( 0.24, 1.0, gPuddle ) * streakFres * breakup * rainShimmer * streakFade * ( 1.0 - tarCrack * 0.90 ) * mix( 0.42, 0.92, uNight ) * ( 1.0 - uDaylight );
              vec3 streakCol = vec3( 1.48, 0.82, 0.30 ) * streakStr * 0.48;
              totalEmissiveRadiance += streakCol / ( 1.0 + streakCol * 0.55 );
            }
          }`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          // Physically differentiated surface roughness: asphalt vs concrete vs paint vs grass
          float dryAsphaltR = clamp( 0.78 + ( nMacro.r - 0.5 ) * 0.18 + ( nMed.r - 0.5 ) * 0.14 + ( nFine.g - 0.5 ) * 0.12 - gWheelRut * 0.09 + tarCrack * 0.06, 0.64, 0.95 );
          float drySidewalkR = clamp( 0.87 + ( nMed.r - 0.5 ) * 0.10 + ( nFine.g - 0.5 ) * 0.08, 0.78, 0.96 );
          float dryPaintR = 0.58;
          float dryGrassR = 0.96;
          float baseRough = dryAsphaltR * isAsphalt + drySidewalkR * isSidewalk + dryGrassR * isGrass;
          float wSum = max( 0.001, isAsphalt + isSidewalk + isGrass );
          baseRough = mix( baseRough / wSum, dryPaintR, isPaint * 0.75 );
          // Damp asphalt sits ~0.36-0.50; deep standing puddles drop cleanly to ~0.082-0.13
          float dampRough = max( 0.34, baseRough * mix( 0.64, 0.50, uWetness ) - gOilWear * 0.04 );
          float puddleTargetR = mix( 0.13, 0.082, smoothstep( 0.45, 0.90, gPuddle ) );
          float wetRough = mix( dampRough, puddleTargetR, smoothstep( 0.08, 0.82, gPuddle ) );
          // Keep tar-sealant cracks matte even in rain (no bright white crack glare)
          wetRough = mix( wetRough, max( baseRough, 0.78 ), tarCrack * 0.90 );
          roughnessFactor = mix( baseRough, wetRough, uWetness * ( 1.0 - isGrass * 0.74 ) );`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          vec3 gRippleWorld = vec3( 0.0 );
          float gRainGate = smoothstep( 0.6, 0.88, uWetness ) * smoothstep( 0.05, 0.45, gPuddle ) * ( 1.0 - smoothstep( 18.0, 58.0, gDist ) ) * ( 1.0 - tarCrack * 0.90 );
          if ( gRainGate > 0.004 ) {
            vec2 rpGrad = vec2( 0.0 );
            for ( int rl = 0; rl < 2; rl++ ) {
              float rScale = rl == 0 ? 1.35 : 1.92;
              vec2 rq = wp.xz * rScale + vec2( float( rl ) * 17.3, float( rl ) * 9.7 );
              vec2 rCell = floor( rq );
              vec2 rLocal = fract( rq ) - 0.5;
              float rh1 = fract( sin( dot( rCell, vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
              float rh2 = fract( sin( dot( rCell, vec2( 269.5, 183.3 ) ) ) * 43758.5453 );
              vec2 rCenter = ( vec2( rh1, rh2 ) - 0.5 ) * 0.36;
              vec2 rVec = rLocal - rCenter;
              float rDist = length( rVec );
              float rPhase = fract( uTime * ( 0.95 + rh1 * 0.45 ) + rh2 * 6.283 );
              float rRad = rPhase * 0.30;
              float rRing = rDist - rRad;
              float rEnv = smoothstep( 0.0, 0.08, rPhase ) * ( 1.0 - rPhase );
              float rWave = exp( -rRing * rRing * 190.0 ) * sin( rRing * 52.0 ) * rEnv;
              rpGrad += ( rVec / max( rDist, 0.005 ) ) * rWave * ( rl == 0 ? 1.0 : 0.72 );
            }
            gRippleWorld = vec3( rpGrad.x, 0.0, rpGrad.y ) * 0.095 * gRainGate;
          }
          if ( microFade > 0.005 || gRainGate > 0.004 ) {
            vec3 gWorldPerturb = vec3( 0.0 );
            if ( microFade > 0.005 ) {
              // World-space finite-difference procedural micro-normals -> view space
              float gEps = 0.065;
              float h0 = nFine.g * 0.65 + nMed.g * 0.35;
              float hx = texture2D( uSurfaceNoise, ( wp.xz + vec2( gEps, 0.0 ) ) * 2.65 ).g * 0.65
                       + texture2D( uSurfaceNoise, ( wp.xz + vec2( gEps, 0.0 ) ) * 0.32 ).g * 0.35;
              float hz = texture2D( uSurfaceNoise, ( wp.xz + vec2( 0.0, gEps ) ) * 2.65 ).g * 0.65
                       + texture2D( uSurfaceNoise, ( wp.xz + vec2( 0.0, gEps ) ) * 0.32 ).g * 0.35;
              float bumpAmp = ( isAsphalt * 0.78 + isSidewalk * 0.42 + isGrass * 0.55 ) * ( 1.0 - gPuddle * 0.88 );
              gWorldPerturb = vec3( -( hx - h0 ) * bumpAmp, 0.0, -( hz - h0 ) * bumpAmp ) * microFade;
            }
            normal = normalize( normal + ( viewMatrix * vec4( gWorldPerturb + gRippleWorld, 0.0 ) ).xyz );
          }`,
        )
        .replace(
          '#include <lights_fragment_begin>',
          patchDirectionalShadowFade(T.ShaderChunk.lights_fragment_begin),
        )
        .replace(
          '#include <aomap_fragment>',
          `#include <aomap_fragment>
          reflectedLight.indirectDiffuse *= gContactAO;
          #if defined( USE_ENVMAP ) && defined( STANDARD )
            float gDotNV = saturate( dot( geometryNormal, geometryViewDir ) );
            reflectedLight.indirectSpecular *= computeSpecularOcclusion( gDotNV, gContactAO, material.roughness );
          #endif`,
        )
        .replace(
          '#include <opaque_fragment>',
          `// Fresnel dusk/sky horizon mirror reflection inside standing rain puddles
          float gPuddleReflMask = smoothstep( 0.06, 0.75, gPuddle ) * smoothstep( 0.05, 0.85, uWetness ) * ( 1.0 - tarCrack * 0.92 ) * ( 1.0 - isGrass );
          if ( gPuddleReflMask > 0.005 && gDist < 320.0 ) {
            vec3 gWorldN = normalize( N + gRippleWorld * 1.4 );
            vec3 gViewDir = normalize( cameraPosition - wp );
            vec3 gReflDir = reflect( -gViewDir, gWorldN );
            float gNdotV = clamp( dot( gWorldN, gViewDir ), 0.0, 1.0 );
            float gFresnel = 0.04 + 0.96 * pow( max( 1.0 - gNdotV, 1e-4 ), 4.2 );
            float gHoriz = 1.0 - smoothstep( 0.0, 0.48, max( 0.0, gReflDir.y ) );
            vec3 gSkyZenith = mix( mix( vec3( 0.24, 0.22, 0.40 ), vec3( 0.26, 0.46, 0.78 ), uDaylight ), vec3( 0.05, 0.075, 0.15 ), uNight );
            vec3 gSkyHoriz = mix( mix( vec3( 0.74, 0.44, 0.35 ), vec3( 0.62, 0.74, 0.88 ), uDaylight ), vec3( 0.16, 0.22, 0.36 ), uNight );
            vec3 gSkyRefl = mix( gSkyZenith, gSkyHoriz, gHoriz );
            vec3 gOvercastRefl = mix( mix( vec3( 0.28, 0.31, 0.36 ), vec3( 0.48, 0.52, 0.57 ), uDaylight ), vec3( 0.09, 0.11, 0.16 ), uNight );
            gSkyRefl = mix( gSkyRefl, gOvercastRefl, uOvercast * 0.78 );
            float gReflFade = 1.0 - smoothstep( 120.0, 320.0, gDist );
            float gReflW = gPuddleReflMask * gFresnel * mix( mix( 0.32, 0.24, uDaylight ), 0.38, uNight ) * mix( 1.0, 0.70, uOvercast ) * gContactAO * gReflFade;
            outgoingLight += gSkyRefl * gReflW;
          }
          // Player car undercarriage contact shadow + asymmetric dual-beam headlights & brake glow
          if ( abs( wp.y - carY ) <= 3.0 ) {
            vec2 gRel = wp.xz - vehicle.xy;
            float gAlong = dot( gRel, vehicle.zw );
            float gSignedSide = dot( gRel, vec2( -vehicle.w, vehicle.z ) );
            float gSide = abs( gSignedSide );
            float gFwd = max( 0.0, gAlong );
            float gLampOff = footprint.x * 0.78;
            float gFront = smoothstep( footprint.y - 0.35, footprint.y + 1.35, gAlong );
            // Asymmetric right-hand-traffic projector cones: crisp ~42m long-throw core + curb/verge spill
            float gWL = 0.46 + gFwd * 0.076;
            float gWR = 0.50 + gFwd * 0.094;
            float gUL = ( gSignedSide + gLampOff + gFwd * 0.030 ) / gWL;
            float gUR = ( gSignedSide - gLampOff - gFwd * 0.052 ) / gWR;
            float gCoreL = exp( -gUL * gUL ) * ( 1.0 - smoothstep( 12.0, 38.0, gAlong ) );
            float gCoreR = exp( -gUR * gUR ) * ( 1.0 - smoothstep( 15.0, 44.0, gAlong ) );
            float gCoreAtten = 1.0 / ( 1.0 + 0.0020 * gFwd * gFwd );
            float gCore = ( gCoreL * 0.92 + gCoreR * 1.04 ) * gFront * gCoreAtten;
            float gSpillW = 1.95 + gFwd * 0.27;
            float gUSp = ( gSignedSide - gFwd * 0.035 ) / gSpillW;
            float gSpillEnv = smoothstep( footprint.y - 0.45, footprint.y + 1.0, gAlong ) * ( 1.0 - smoothstep( 5.0, 26.0, gAlong ) ) / ( 1.0 + 0.0075 * gFwd * gFwd );
            float gSpill = exp( -gUSp * gUSp ) * gSpillEnv;
            float gUK = ( gSignedSide - ( 1.7 + gFwd * 0.15 ) ) / ( 1.8 + gFwd * 0.19 );
            float gCurbKick = smoothstep( -0.2, 2.1, gSignedSide ) * exp( -gUK * gUK ) * smoothstep( footprint.y, footprint.y + 2.4, gAlong ) * ( 1.0 - smoothstep( 10.0, 34.0, gAlong ) );
            float gHeadGain = mix( 0.46, 0.04, uDaylight ) * mix( 1.0, 2.55, uNight );
            float gWetBoost = 1.0 + uWetness * ( 0.34 + 0.42 * gPuddle );
            float gPaintLift = 1.0 + isPaint * 0.28;
            vec3 gBeamRad = ( vec3( 0.25, 0.236, 0.198 ) * gCore + vec3( 0.105, 0.096, 0.082 ) * ( gSpill * 0.58 + gCurbKick * 0.42 ) ) * gHeadGain * gWetBoost * gPaintLift;
            outgoingLight += gBeamRad / ( 1.0 + gBeamRad * 0.42 );
            float gTailGain = mix( 0.95, 0.48, uDaylight ) * mix( 1.0, 1.45, uNight );
            outgoingLight += vec3( 0.28, 0.022, 0.015 ) * ( 0.42 + brake ) * exp( -4.0 * abs( gSide - footprint.x * 0.76 ) - abs( gAlong + footprint.y + 0.1 ) * 2.0 ) * gTailGain * gWetBoost;
            vec2 gCarShad = vec2( gSide, abs( gAlong ) ) / footprint;
            outgoingLight *= mix( 0.30, 1.0, smoothstep( 0.78, 1.30, length( gCarShad ) ) );
            outgoingLight *= mix( 0.48, 1.0, smoothstep( 0.70, 1.06, max( gCarShad.x, gCarShad.y ) ) );
          }
          #include <opaque_fragment>`,
        )
        .replace(
          '#include <fog_fragment>',
          `#ifdef USE_FOG
            #ifdef FOG_EXP2
              float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
            #else
              float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
            #endif
            // At Sierra high elevation (strength -> 1), suppress close city fog and
            // blend directly into the tone-mapped ridge vista shader to match vista.ts seamlessly.
            gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor * ( 1.0 - strength ) );
            if ( strength > 0.0 ) {
              vec3 farLin = hillsideTerrain( wp, ridge, gDist, uDaylight, uNight );
              #if defined( TONE_MAPPING )
                farLin = toneMapping( farLin );
              #endif
              vec3 farSrgb = linearToOutputTexel( vec4( farLin, 1.0 ) ).rgb;
              farSrgb = mix( farSrgb, fogColor, hillsideHaze( wp, gDist ) );
              gl_FragColor.rgb = mix( gl_FragColor.rgb, farSrgb, smoothstep( 60.0, 460.0, gDist ) * strength );
            }
          #endif`,
        )
    }
    const mesh = new T.Mesh(geometry, material)
    mesh.position.set(x + size / 2, 0, z + size / 2)
    mesh.receiveShadow = true
    mesh.castShadow = false
    scene.add(mesh)
    return { mesh, res, surfaceUniform }
  }
  let lastX = 1e5,
    lastZ = 1e5
  type PendingTile = { tx: number; tz: number; key: number; res: number; d: number }
  let pending: PendingTile[] = []
  const applyTile = (item: PendingTile) => {
    const { tx, tz, key, res } = item
    const old = tiles.get(key)
    if (!old) {
      tiles.set(key, create(tx, tz, res))
      return true
    }
    if (old.res !== res && (mobile || old.res < res || item.d > 310)) {
      release(old.surfaceUniform.value)
      old.surfaceUniform.value = surface(tx, tz, res)
      if ((mobile || streamed) && (old.res === 128) !== (res === 128)) {
        old.mesh.geometry.dispose()
        old.mesh.geometry = shape(tx, tz, res)
      }
      old.res = res
      return true
    }
    return false
  }
  const update = (
    x: number,
    z: number,
    heading: number,
    braking: boolean,
    spec: Vehicle,
    y: number,
    focus?: T.Vector3,
    flush = false,
  ) => {
    roadLights.carY.value = y
    hills?.update(y)
    updateFelter?.(x, z)
    footprint.value.set(spec.width * 0.54, spec.length * 0.5)
    car.set(x, z, Math.sin(heading), -Math.cos(heading))
    brake.value = +braking
    let detailUpdated = false
    if (Math.hypot(x - origin.value.x, z - origin.value.y) > 6.5) {
      detailUpdated = true
      const res = mobile ? 1024 : 1280
      const snap = mobile ? res / 40 : 16
      const cx = Math.round(x * snap) / snap,
        cz = Math.round(z * snap) / snap
      origin.value.set(cx, cz)
      if (!mobile) detail.value?.dispose()
      const previous = mobile ? (detail.value ?? undefined) : undefined
      detail.value = tileTexture(map, flats(cx - 20, cz - 20, 40), cx - 20, cz - 20, res, 40, previous)
      if (mobile) detail.value.anisotropy = 4
    }
    if (focus) {
      x = focus.x
      z = focus.z
    }
    const moved = Math.hypot(lastX - x, lastZ - z)
    const isJump = flush || lastX > 1e4 || moved >= 120
    if (isJump || moved >= 20) {
      lastX = x
      lastZ = z
      updateLaguna(x, z)
      updateMilmont(x, z)
      // Evict first, especially on map jumps where there may be no overlap.
      for (const [key, { mesh, surfaceUniform }] of tiles) {
        if (Math.hypot(mesh.position.x - x, mesh.position.z - z) <= 860) continue
        scene.remove(mesh)
        mesh.geometry.dispose()
        release(surfaceUniform.value)
        mesh.material.dispose()
        tiles.delete(key)
      }
      const col = Math.floor((x - x0) / size),
        row = Math.floor((z - z0) / size)
      const radius = Math.ceil(790 / size)
      const region = map.data.corridor
      const lastCol = region ? (region.east - x0) / size : nx
      pending = []
      for (let j = Math.max(0, row - radius); j <= Math.min(nz - 1, row + radius); j++)
        for (let i = Math.max(0, col - radius); i <= Math.min(lastCol - 1, col + radius); i++) {
          const tx = x0 + i * size,
            tz = z0 + j * size,
            d = Math.hypot(tx + size / 2 - x, tz + size / 2 - z)
          if (i >= nx && (!region || tz < region.top || tz >= region.bottom)) continue
          const key = i + j * lastCol,
            old = tiles.get(key)
          if (d >= 790) continue
          // Hysteresis stops a turn at a grid boundary repeatedly reallocating
          // the largest canvases. Mobile still keeps the 40 m paint overlay.
          const close = old?.res === 1024 ? 234 : 198
          const middle = (old?.res ?? 0) > 128 ? 408 : 360
          const res = mobile
            ? d < close
              ? 1024
              : d < middle
                ? 384
                : 128
            : d < 200
              ? 1536
              : d < 360
                ? 512
                : 128
          if (!old || (old.res !== res && (mobile || old.res < res || d > 310))) {
            pending.push({ tx, tz, key, res, d })
          }
        }
      // Build closest tiles first so the driving corridor is always ready immediately.
      pending.sort((a, b) => a.d - b.d)
    }
    if (!pending.length) return
    if (isJump) {
      for (const item of pending) applyTile(item)
      pending = []
      return
    }
    // During continuous driving, build near tiles (d <= 250 m) immediately and
    // time-slice outer-ring builds/resizes (<= 6 ms, max 2 tiles/frame).
    // Defer outer builds by one frame when the 40 m detail canvas also redrew.
    const t0 = performance.now()
    let outerBuilt = 0
    const remaining: PendingTile[] = []
    for (let i = 0; i < pending.length; i++) {
      const item = pending[i]
      if (item.d <= 250) {
        applyTile(item)
        continue
      }
      if (detailUpdated || outerBuilt >= 2 || (outerBuilt > 0 && performance.now() - t0 >= 6)) {
        for (let k = i; k < pending.length; k++) remaining.push(pending[k])
        break
      }
      if (applyTile(item)) outerBuilt++
    }
    pending = remaining
  }
  update.enableCorridor = () => {
    if (!map.data.corridor) return
    updateFelter ??= felterBanks(scene, map, grain, roadLights, night)
    hills ??= vista(scene, map, fogColor)
    // Rebuild existing tile keys under the expanded east stride & re-attach vista strength.
    const oldEntries = [...tiles.values()]
    for (const { mesh, surfaceUniform } of oldEntries) {
      scene.remove(mesh)
      mesh.geometry.dispose()
      release(surfaceUniform.value)
      mesh.material.dispose()
    }
    tiles.clear()
    pending = []
    lastX = lastZ = 1e5
  }
  return update
}
