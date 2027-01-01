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
      // Long contact shadow with a soft outer edge, aligned to the chassis.
      ctx.save()
      ctx.translate(u, v)
      ctx.rotate(yaw)
      ctx.fillStyle = 'rgba(13,12,34,.28)'
      for (const pad of [0.36, 0.13, -0.08]) {
        const w = halfWidth + pad,
          d = r - 0.22 + pad
        ctx.beginPath()
        ctx.roundRect(-w, -d, w * 2, d * 2, 0.5)
        ctx.fill()
      }
      ctx.restore()
      continue
    }
    ctx.fillStyle = 'rgba(18,18,43,.35)'
    ctx.beginPath()
    ctx.ellipse(u, v, r, 0.7 * r, 0, 0, 2 * Math.PI)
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
  const tiles = new Map<number, { mesh: T.Mesh<T.BufferGeometry, T.ShaderMaterial>; res: number }>()
  const fogColor = scene.fog?.color.clone() ?? new T.Color(fog)
  const night = new URLSearchParams(location.search).has('night') && !location.search.includes('daylight')
  const updateLaguna = lagunaWalk(scene, map, flats, roadLights, grain, night)
  const updateMilmont = milmontChannel(scene, map, grain, roadLights, night, location.search.includes('daylight'), mobile)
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
    const material = new T.ShaderMaterial({
      uniforms: {
        detail,
        origin,
        surface: { value: surface(x, z, res) },
        grain: { value: grain },
        ...roadLights,
        ...habitat.uniforms,
        fogCol: { value: fogColor },
        strength: hills?.strength ?? { value: 0 },
      },
      vertexShader: `
    attribute vec3 opening, distant;
    varying vec3 ridge;
    uniform float strength;
    varying vec3 railCut;
    varying vec3 wp,N;
    varying vec2 page;
    void main(){
      wp=(modelMatrix*vec4(position,1.)).xyz;
      float t=smoothstep(330.,480.,distance(wp.xz,cameraPosition.xz))*smoothstep(0.,.04,strength);
      wp.y=mix(wp.y,distant.x,t);
      ridge=vec3(distant.y,0.,distant.z);
      railCut=opening;
      N=normal; page=uv;
      gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
    }`,
      fragmentShader: `
    varying vec3 railCut;
    varying vec3 wp,N;
    varying vec2 page;
    uniform sampler2D surface,grain,detail;
    uniform vec2 origin;
    ${vehicleLight}
    uniform vec3 fogCol;
    uniform float strength;
    varying vec3 ridge;
    ${ridgeShader}
    ${vergeShader}
    void main(){
      float d=distance(cameraPosition,wp);
      if(railCut.x<0. && wp.y<railCut.y) discard;
      vec3 col=texture2D(surface,page).rgb;
      vec2 nearUV=(wp.xz-origin)/40.+.5;
      col=mix(texture2D(detail,nearUV).rgb,col,smoothstep(9.,13.,distance(vehicle.xy,wp.xz)));
      vec3 baseColor=col;
      float rough=texture2D(grain,wp.xz*.135).r-.5;
      float variation=texture2D(grain,wp.xz*.0025).r-.5;
      col*=1.+rough*.31+variation*.16+N.x*.42+N.z*.14;
      // Break up the warm foothill ground only. Preserve paint and asphalt.
      if (wp.x>3100. && col.r>col.b*1.25 && col.r<.29 && col.g<col.r) {
        float dry=texture2D(grain,wp.xz*.00021).r;
        float clump=texture2D(grain,wp.xz*.0011).r;
        float slope=1.-clamp(N.y,0.,1.);
        col*=mix(vec3(.63,.78,.76),vec3(1.42,1.17,.85),smoothstep(.18,.8,dry*.64+clump*.36+slope));
      }
      if(wp.x>1130. && d<480.) col=sierraMaterial(col,baseColor,wp,N,d,rough,variation);
      ${night ? 'col*=vec3(.31,.39,.53) + vec3(.51,.33,.05)*smoothstep(.025,.16,col.r-col.b);' : ''}
      col=vehicleLight(col*railCut.z,wp);
      vec3 look=normalize(wp-cameraPosition);
      col+=${night ? '0.' : '1.'}*vec3(.079,.033,.018)*pow(max(0.,dot(look,normalize(vec3(.95,-.12,-.25)))),28.)*(.5+rough);
      float f=1.-exp(-d*d*.000007);
      vec3 localColor=mix(col,fogCol,f);
      if(strength>0.) {
        vec3 farColor=hillside(wp,ridge,d,fogCol);
        vec3 foothill=mix(col,farColor,smoothstep(60.,460.,d));
        localColor=mix(localColor,foothill,strength);
      }
      gl_FragColor=vec4(localColor,1.);
      #include <colorspace_fragment>
    }`,
    })
    const mesh = new T.Mesh(geometry, material)
    mesh.position.set(x + size / 2, 0, z + size / 2)
    scene.add(mesh)
    return { mesh, res }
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
      const t = old.mesh.material.uniforms.surface
      release(t.value)
      t.value = surface(tx, tz, res)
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
      for (const [key, { mesh }] of tiles) {
        if (Math.hypot(mesh.position.x - x, mesh.position.z - z) <= 860) continue
        scene.remove(mesh)
        mesh.geometry.dispose()
        release(mesh.material.uniforms.surface.value)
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
    for (const { mesh } of oldEntries) {
      scene.remove(mesh)
      mesh.geometry.dispose()
      release(mesh.material.uniforms.surface.value)
      mesh.material.dispose()
    }
    tiles.clear()
    pending = []
    lastX = lastZ = 1e5
  }
  return update
}
