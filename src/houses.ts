import { mountOlive, oliveId } from './mountOlive.ts'
import { serraSite } from './serraFronts.ts'
import { apronDepth } from './driveways.ts'
import { fieldsFace, fieldsFront } from './fieldsFront.ts'
import { jacklinFacade } from './jacklinBuildings.ts'
import { bellewHotel } from './bellew.ts'
import { yardIndustry, yardIndustryIds } from './yardIndustry.ts'
import { dempseyHouse } from './streetscape/dempseyHouse'
import { housingWall, paint, residence } from './multifamily.ts'
import * as T from 'three'
import { milpitasOffice } from './milpitasOffice.ts'
import type { Batches, Plant } from './batch'
import { isMilmontWorks, milmontWall } from './milmontWorks.ts'
import type { Terrain, Lot } from './map'
import type { Flat } from './ground'
import { communityCenters } from './communityCenters.ts'
import { tasmanOffice } from './tasmanOffice.ts'
import { decodeRoof, type Vertex } from './roof.ts'
import { higuera } from './higuera.ts'
import { mattosFront } from './mattos.ts'
import { cadillacWall } from './cadillac.ts'
import { createArchitecturalMaterial, createWindowGlassMaterial } from './lookdev'

// Each streamed cell gets a single opaque PBR architectural shell mesh and one
// reflective/emissive glazing mesh. Preserve the hard ridges, gables and vertical steps.
const stucco = createArchitecturalMaterial({ side: T.DoubleSide, vertexColors: true })
const glass = createWindowGlassMaterial()
class Surface {
  xyz: number[] = []
  rgb: number[] = []
  tri(a: Vertex, b: Vertex, c: Vertex, color: T.Color, last = color) {
    this.xyz.push(...a, ...b, ...c)
    this.rgb.push(color.r, color.g, color.b, color.r, color.g, color.b, last.r, last.g, last.b)
  }
  quad(a: Vertex, b: Vertex, c: Vertex, d: Vertex, color: T.Color, top = color) {
    this.tri(a, b, c, color, top)
    this.tri(c, d, a, top, color)
  }
  finish(batch: Batches, material: T.Material) {
    if (!this.xyz.length) return
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(this.xyz, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(this.rgb, 3))
    geo.computeVertexNormals()
    geo.computeBoundingBox()
    const m = new T.Mesh(geo, material)
    if (material === stucco) {
      m.castShadow = true
      m.receiveShadow = true
    } else {
      m.castShadow = false
      m.receiveShadow = false
      m.userData.noShadow = true
    }
    geo.boundingBox!.getCenter(m.position)
    geo.translate(-m.position.x, -m.position.y, -m.position.z)
    batch.attach(m)
  }
}

const finishes = [
  ['#d9bba5', '#936961', '#ffe0c0', '#386071', '#bda69b'],
  ['#aac2b7', '#658b89', '#f2dec6', '#99483f', '#93a3a0'],
  ['#a2a8c8', '#6c779b', '#dedfe6', '#a6583b', '#9499b7'],
  ['#d9aa9c', '#b77665', '#f5cfad', '#425163', '#b98a80'],
  ['#d4c3af', '#98857a', '#fff1cc', '#366166', '#cdbb9e'],
  ['#c4b2be', '#897095', '#ecd7c6', '#4a6672', '#9a879c'],
  ['#a1b3c4', '#516a81', '#f5e6d3', '#954242', '#8da7ad'],
  ['#dbba8d', '#b48b70', '#f9dab0', '#644459', '#b38c74'],
]
const commercial = ['#b49790', '#9288a1', '#b5a49e', '#b39a97', '#c6b9a8']
const warm = ['#ffc487', '#ffd89c', '#efad7c', '#ffce93', '#f6b075']
const cool = ['#52648c', '#3c4d71', '#576181', '#445c74']
const ink = '#393249'
type Point2 = [number, number]
type Block = (x: number, z: number, w: number, d: number, yaw: number) => void
type Grow = (x: number, z: number, h: number, kind: Plant) => void
const C = T.Color
const palette = new Map<string, T.Color>()
function tone(s: string) {
  if (!palette.has(s)) palette.set(s, new C(s))
  return palette.get(s)!
}

export function buildings(
  batch: Batches,
  map: Terrain,
  lots: Lot[],
  data: Uint16Array,
  decor: Flat,
  block: Block,
  plant: Grow,
  hasFrontageSurvey?: (map: Terrain, x: number, z: number) => boolean,
  southMain?: typeof import('./southMain').southMain,
  frontageBlock: Block = block,
) {
  const shell = new Surface(),
    lit = new Surface()
  for (const b of lots) {
    // Open solar carport beside the Sports Center pool, drawn by sportsSolar.
    if (b.custom || b.omitted || b.osmId === 1137135239) continue
    if (b.osmId === 557157950) {
      higuera(batch, map, b, shell, decor, block, plant)
      continue
    }
    const { points, indices: bakedIndices, perimeter: n } = decodeRoof(b, data)
    const plan = b.plan ?? b.ring
    // Neighboring OSM ways are often numbered consecutively. Mix the
    // bits before the first material draw to avoid blocks of identical paint.
    let seed = b.osmId
    seed = Math.imul(seed ^ (seed >>> 16), 0x7feb352d)
    seed = Math.imul(seed ^ (seed >>> 15), 0x846ca68b)
    seed ^= seed >>> 16
    const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
    const pick = <T>(items: T[]) => items[Math.floor(rnd() * items.length)]
    const site = residence(b)
    const home = !!b.home && !b.suites
    const [plaster, accent, trim, door, garage] = pick(finishes)
    const wall = tone(site ? paint(site).wall : home ? plaster : pick(commercial))
    const soot = wall.clone().multiplyScalar(0.54)
    const eaveAO = wall.clone().multiplyScalar(0.73)
    const cap = tone(site ? paint(site).trim : home ? trim : '#887787')
    const roof = new C(b.rgb ?? (rnd() < 0.33 ? 0x864e4a : 0x635d68))
    const y = b.base!
    const x = plan.reduce((a, p) => a + p[0], 0) / plan.length
    const z = plan.reduce((a, p) => a + p[1], 0) / plan.length
    const foot = Math.min(y, ...plan.map(([u, v]) => map.height(u, v))) - 1.5
    const fields = b.osmId === 978665113 ? fieldsFront(b, batch, map, shell, lit, points, foot) : undefined
    const indices = fields ?? bakedIndices
    const area =
      plan.reduce(
        (a, [u, v], i) => a + u * plan[(i + 1) % plan.length][1] - v * plan[(i + 1) % plan.length][0],
        0,
      ) / 2
    if (b.osmId === 41949312) {
      bellewHotel(batch, map, b, shell, lit, decor, foot)
      // Same contacts and shadow as the streamed single-plane building.
      decor.shadows.push([x - 0.65, z, Math.min(22, Math.sqrt(Math.abs(area)) * 0.76)])
      plan.forEach(([a, p], i) => {
        const [q, r] = plan[(i + 1) % plan.length]
        const width = Math.hypot(q - a, r - p)
        const d = width * Math.sign(area)
        if (width > 0.1) block((q + a) / 2, (p + r) / 2, width, 0.13, Math.atan2((r - p) / d, (a - q) / d))
      })
      continue
    }
    // Keep the surveyed perimeter contacts even where the public roof
    // has distinct heights that the single fallback plane obscures.
    const bhawan = b.osmId === 743777611 && southMain?.(batch, map, b, decor, frontageBlock)
    const centerWall = communityCenters(b, batch, shell, lit, frontageBlock, points, foot, roof)
    const industrial = yardIndustryIds.has(b.osmId)
    const tasman = tasmanOffice(b, shell, lit, foot)
    const genericShell = !industrial && !bhawan && b.osmId !== oliveId && !tasman
    // Plane intersections can include vertical faces for a stepped roof.
    if (genericShell && !centerWall) for (let i = 0; i < indices.length; i += 3) {
      const a = points[indices[i]],
        p = points[indices[i + 1]],
        q = points[indices[i + 2]]
      const nx = (p[1] - a[1]) * (q[2] - a[2]) - (p[2] - a[2]) * (q[1] - a[1])
      const ny = (p[2] - a[2]) * (q[0] - a[0]) - (p[0] - a[0]) * (q[2] - a[2])
      const nz = (p[0] - a[0]) * (q[1] - a[1]) - (p[1] - a[1]) * (q[0] - a[0])
      shell.tri(a, p, q, Math.abs(ny) < 0.55 * Math.hypot(nx, nz) ? wall : roof)
    }
    // Perimeter runs include measured peaks and duplicate horizontal
    // positions at height steps. Build fascia along the slope of each run.
    const serra = serraSite(b)
    // Open the two porch walls under the cross gables. Keep all four
    // OSM perimeter contacts and the fitted roof, including its steps.
    const porchFace = (s: number, c: number) => serra === 'corner' && (s > .94 || c < -.94)
    const wing = site || home ? 0.31 : 0.1
    const eave: Vertex[] = []
    for (let i = 0; i < n; i++) {
      const a = points[i]
      let prev = i,
        next = i
      do {
        prev = (prev + n - 1) % n
      } while (prev !== i && Math.hypot(points[prev][0] - a[0], points[prev][2] - a[2]) < 0.04)
      do {
        next = (next + 1) % n
      } while (next !== i && Math.hypot(points[next][0] - a[0], points[next][2] - a[2]) < 0.04)
      const p = points[prev],
        q = points[next],
        l = Math.max(0.04, Math.hypot(p[0] - a[0], p[2] - a[2])),
        r = Math.max(0.04, Math.hypot(q[0] - a[0], q[2] - a[2]))
      const dx = (a[2] - p[2]) / l + (q[2] - a[2]) / r,
        dz = (p[0] - a[0]) / l + (a[0] - q[0]) / r
      const k = (wing * 2) / Math.max(1.4, dx * dx + dz * dz)
      eave.push([a[0] + k * dx, a[1] - 0.065, a[2] + k * dz])
    }
    const lower = ([u, h, v]: Vertex, d: number): Vertex => [u, h - d, v]
    if (genericShell) for (let i = 0; i < n; i++) {
      if (centerWall?.owns(i)) continue
      const j = (i + 1) % n,
        a = points[i],
        p = points[j]
      if (Math.hypot(a[0] - p[0], a[2] - p[2]) < 0.01) continue
      if (fields && fieldsFace((a[0] + p[0]) / 2, (a[2] + p[2]) / 2)) continue
      let bottom = foot
      if (serra === 'corner') {
        const d = Math.hypot(p[0] - a[0], p[2] - a[2])
        if (porchFace((p[2] - a[2]) / d, (a[0] - p[0]) / d)) bottom = y + 3
      }
      // Architectural foundation contact AO + under-eave overhang AO bands
      const gradeA = Math.max(bottom, map.height(a[0], a[2]))
      const gradeP = Math.max(bottom, map.height(p[0], p[2]))
      const lowA = Math.min(a[1], gradeA + 0.62)
      const lowP = Math.min(p[1], gradeP + 0.62)
      const hiA = Math.max(lowA, a[1] - 0.44)
      const hiP = Math.max(lowP, p[1] - 0.44)
      if (lowA > bottom + 0.05 || lowP > bottom + 0.05) {
        if (gradeA > bottom + 0.05 || gradeP > bottom + 0.05) {
          shell.quad([p[0], bottom, p[2]], [a[0], bottom, a[2]], [a[0], gradeA, a[2]], [p[0], gradeP, p[2]], soot, soot)
        }
        shell.quad([p[0], gradeP, p[2]], [a[0], gradeA, a[2]], [a[0], lowA, a[2]], [p[0], lowP, p[2]], soot, wall)
      }
      if (hiA > lowA + 0.04 || hiP > lowP + 0.04) {
        shell.quad([p[0], lowP, p[2]], [a[0], lowA, a[2]], [a[0], hiA, a[2]], [p[0], hiP, p[2]], wall, wall)
      }
      if (a[1] > hiA + 0.02 || p[1] > hiP + 0.02) {
        shell.quad([p[0], hiP, p[2]], [a[0], hiA, a[2]], a, p, wall, eaveAO)
      }
      const u = eave[i],
        v = eave[j]
      shell.quad(a, p, v, u, roof)
      shell.quad(lower(v, 0.15), lower(u, 0.15), u, v, cap)
      shell.quad(lower(a, 0.24), lower(p, 0.24), lower(v, 0.15), lower(u, 0.15), tone(ink))
    }
    decor.shadows.push([x - 0.65, z, Math.min(22, Math.sqrt(Math.abs(area)) * 0.76)])
    // Work on whole OSM walls for placement. A gable apex should not
    // split a garage door or offset its driveway from the opening.
    const toward = map.closest(x, z, 0)
    const lawn = ['#395f53', '#536b53', '#636b53', '#476759', '#596552'][b.osmId % 5]
    const edges = plan
      .map(([a, p], i) => {
        const [q, r] = plan[(i + 1) % plan.length]
        const width = Math.hypot(q - a, r - p),
          d = Math.max(width, 0.01) * Math.sign(area)
        const s = (r - p) / d,
          c = (a - q) / d,
          mx = (q + a) * 0.5,
          mz = (p + r) * 0.5
        const projection = (toward.x - mx) * s + (toward.z - mz) * c
        const score = projection / Math.max(0.01, Math.hypot(toward.x - mx, toward.z - mz))
        const yaw = Math.atan2(s, c)
        if (width > 0.1) block(mx, mz, width, 0.13, yaw)
        return { mx, mz, width, s, c, yaw, score, projection, i }
      })
      .filter((e) => e.width >= 1.9)
    if (centerWall?.complete || tasman) continue
    if (industrial && yardIndustry(b, shell, points, indices, n, foot)) continue
    if (b.osmId === oliveId) {
      mountOlive(batch, map, decor, shell, lit, y, frontageBlock)
      continue
    }
    if (bhawan || southMain?.(batch, map, b, decor, block)) continue
    const fronts = edges
      .filter((e) => e.score > 0.48 && e.width > 3.5)
      .sort((a, b) => a.projection - b.projection)
    const front = fronts.find((e) => e.width >= 5.2) ?? fronts[0]
    const porch = front && front.width >= 9 ? front : (fronts.find((e) => e !== front) ?? front)
    const works = isMilmontWorks(b)
    const jacklin = jacklinFacade(batch, b, y, shell)
    const mattos = b.osmId === 1217462013 || b.osmId === 1217462014
      ? mattosFront(b, batch, map, shell, lit) : undefined
    for (const e of edges) {
      const { mx, mz, width: w, c, s, yaw } = e
      if (jacklin && c < -.92) continue
      if (porchFace(s, c) || (serra === 'store' && s > .94)) continue
      const half = w * 0.5
      const loc = (u: number, t: number): Point2 => [mx + u * c + t * s, mz - u * s + t * c]
      const pos = (u: number, h: number, t: number): Vertex => [mx + u * c + t * s, y + h, mz - u * s + t * c]
      // Keep consuming the same seeded window choices on replaced faces,
      // so the existing rear elevation at the City Hall garden is unchanged.
      const replaced = centerWall?.owns(e.i) || mattos?.(e.i, w, pos, yaw)
      const add = replaced ? () => {} : batch.frame(mx, y, mz, yaw)
      const yard = map.closest(mx, mz, 0).margin
      if (b.osmId === 157809662 && milpitasOffice(e, y, map, batch, shell, lit)) continue
      const main = home && e === front && yard > 1.5 && yard < 25
      const entry = home && e === porch && yard > 1.45 && yard < 27
      // Bound each detail by the lowest measured eave directly above
      // its span, including both heights on a split-level wall.
      const runs: number[][] = []
      for (let i = 0; i < n; i++) {
        const a = points[i],
          b = points[(i + 1) % n]
        if (
          Math.abs((a[0] - mx) * s + (a[2] - mz) * c) > 0.075 ||
          Math.abs((b[0] - mx) * s + (b[2] - mz) * c) > 0.075
        )
          continue
        const u = (a[0] - mx) * c - (a[2] - mz) * s,
          v = (b[0] - mx) * c - (b[2] - mz) * s
        if (Math.abs(u - v) < 0.01) continue
        runs.push(u < v ? [u, v, a[1] - y, b[1] - y] : [v, u, b[1] - y, a[1] - y])
      }
      const headroom = (u: number, span: number) => {
        let low = Infinity
        for (const [a, b, h, k] of runs) {
          const min = Math.max(a, u - span * 0.5),
            max = Math.min(b, u + span * 0.5)
          if (min < max) low = Math.min(low, h + ((k - h) * ((k > h ? min : max) - a)) / (b - a))
        }
        return low === Infinity ? 0 : low
      }
      const onDempsey = home && b.osmId >= 1201054574 && b.osmId <= 1201054581
      if (onDempsey) dempseyHouse(batch, add, pos, runs, w, trim, accent)
      const panel = (
        u: number,
        h: number,
        t: number,
        width: number,
        height: number,
        color: string,
        light = false,
        shade = 1,
      ) => {
        if (replaced) return
        const surface = light ? lit : shell,
          l = u - width / 2,
          r = u + width / 2,
          low = h - height / 2,
          hi = h + height / 2
        const col = tone(color)
        surface.quad(
          pos(l, low, t),
          pos(r, low, t),
          pos(r, hi, t),
          pos(l, hi, t),
          shade === 1 ? col : col.clone().multiplyScalar(shade),
          col,
        )
      }
      if (b.osmId === 297377647 || b.osmId === 297377648) {
        if (cadillacWall(b, { w, c, s, map, batch, decor, add, loc, panel })) continue
      }
      if (site) {
        housingWall(site, {
          w, c, s, y, yaw, yard, map, batch, decor, add, pos, loc, panel, headroom, runs, rnd, plant, block,
        })
        continue
      }
      const pave = (u: number, width: number, col: string, garage = false) => {
        const [a, b] = loc(u, 0),
          gap = map.closest(a, b, 0).margin
        if (gap < 0.35 || gap > 26.35) return
        const depth = garage ? apronDepth(map, a, b, s, c, width, gap) : undefined
        const span = depth ?? gap + 0.65
        const [x, z] = loc(u, span * 0.5)
        decor.paving.push({ x, z, w: width, d: span + 0.3, yaw: -yaw, color: col, driveway: !!depth })
      }
      let left = -half + 0.28,
        right = half - 0.28
      let side = 1
      if (main && w > 5.15 && Math.abs(area) > 70 && b.type !== 'static_caravan') {
        const gw = Math.min(5.42, w - (entry ? 3.2 : 0.98))
        // Prefer the low side of a split-level frontage for the garage.
        const edge = half - 0.46 - gw / 2
        side = headroom(-edge, gw) <= headroom(edge, gw) ? 1 : -1
        const gx = -side * edge
        const high = Math.min(2.36, headroom(gx, gw) - 0.26)
        if (high > 1.87) {
          const bottom = Math.min(-0.12, map.height(...loc(gx, 0)) - y - 0.13)
          panel(gx, (high + bottom) / 2, 0.035, gw + 0.24, high - bottom + 0.19, ink)
          panel(gx, (high + bottom) / 2 - 0.03, 0.065, gw, high - bottom - 0.05, garage, false, 0.63)
          for (let j = 1; j <= 3; j++) panel(gx, high - j * 0.56, 0.087, gw, 0.035, accent)
          const count = gw > 4.3 ? 8 : 4
          for (let j = 0; j < count; j++)
            panel(
              gx + ((j + 0.5) / count - 0.5) * (gw - 0.26),
              high - 0.3,
              0.1,
              (gw - 0.26) / count - 0.09,
              0.265,
              '#524e60',
              false,
              0.5,
            )
          if (gw > 4.2) {
            for (let i = 1; i <= 3; i++)
              panel(
                gx + (i / 4 - 0.5) * gw,
                (high + bottom - 0.52) / 2,
                0.095,
                0.029,
                high - bottom - 0.61,
                accent,
              )
            if ((b.osmId & 1) === 0)
              add('box', gx, (high + bottom) * 0.5, 0.136, 0.1, high - bottom, 0.15, trim)
          }
          add('box', gx, high + 0.105, 0.105, gw + 0.34, 0.15, 0.34, trim)
          for (const k of [-1, 1])
            add('box', gx + k * (gw / 2 + 0.18), high - 0.28, 0.14, 0.125, 0.28, 0.19, '#ffd09c', 0, true)
          pave(gx, gw + 0.42, '#8b8490', true)
          if (side === 1) left = -half + gw + 0.86
          else right = half - gw - 0.86
        }
      }
      if (entry && right - left > 1.8) {
        const pw = Math.min(2.8, right - left - 0.12),
          px = side === 1 ? left + pw * 0.5 : right - pw * 0.5
        const h = Math.min(2.64, headroom(px, pw) - 0.22)
        if (h > 2.15) {
          const span = Math.min(yard - 1.1, 1.26)
          frontageBlock(...loc(px, span / 2), pw, span + 0.09, yaw)
          add('box', px, -0.36, span / 2, pw, 0.99, span + 0.09, '#978493')
          panel(px, 1.2, 0.04, pw - 0.08, 2.52, '#695261', false, 0.48)
          panel(px, 1.18, 0.09, 1.19, 2.21, ink)
          panel(px, 1.16, 0.13, 1.02, 2.05, door)
          panel(px, 1.84, 0.155, 0.77, 0.39, '#ffc98d', true, 0.66)
          add('box', px + 0.34, 1.1, 0.18, 0.068, 0.29, 0.07, '#dfb980')
          for (const k of [-1, 1])
            add('box', px + k * (pw / 2 - 0.14), h * 0.5, span - 0.1, 0.145, h, 0.145, trim)
          add('box', px, h - 0.05, span * 0.5, pw + 0.14, 0.18, span + 0.35, trim)
          add('box', px, h - 0.21, span * 0.52, 0.26, 0.15, 0.25, '#ffe495', 0, true)
          pave(px, 1.06, '#857e89')
          if (side === 1) left += pw + 0.14
          else right -= pw + 0.14
        }
      }
      const parkway = fields && fieldsFace(mx, mz)
      const refaced = works && milmontWall(b, batch, map, shell, { mx, mz, w, add, pos, panel })
      const face = e.score > 0.42 && yard < 31
      const commercialFront = !home && face && w > 6
      const floors = home ? 3 : Math.min(12, Math.ceil((b.survey ?? b.height ?? (b.levels ?? 2) * 3.3) / 3))
      for (let floor = 0; floor < floors; floor++) {
        const l = floor === 0 ? left : -half + 0.33,
          r = floor === 0 ? right : half - 0.33
        const span = r - l
        if (span < 1.42) continue
        const count = Math.min(
          48,
          Math.max(1, Math.floor(span / (home ? (face ? 3.6 : 5.4) : commercialFront ? 3.2 : 5))),
        )
        const slot = span / count
        const tall = commercialFront && floor === 0
        const cy = (home ? 2.7 : 3.31) * floor + (tall ? 1.57 : 1.52)
        const h = tall ? 2.43 : home ? (face ? 1.23 : 1.01) : 1.69
        for (let i = 0; i < count; i++) {
          const u = l + slot * (i + 0.5)
          const width = Math.min(
            home ? (face ? 2.78 : 1.85) : 5.25,
            slot * (home ? 0.66 : commercialFront ? 0.89 : 0.73),
          )
          if (headroom(u, width + 0.15) < cy + h * 0.5 + 0.18) continue
          const bright = rnd() < (face ? 0.46 : 0.24)
          const tint = pick(bright ? warm : cool)
          if (parkway) continue // Consume the usual random choices for unchanged rear walls.
          // Consume the original draws so the rear wall keeps its window lights.
          if (refaced) continue
          panel(u, cy, 0.048, width + 0.18, h + 0.18, ink)
          panel(u, cy, 0.075, width, h, tint, true, bright ? 0.54 : 0.63)
          panel(u, cy, 0.096, 0.07, h + 0.05, bright ? ink : trim)
          if (onDempsey && !face && yard < 16) {
            add('box', u, cy - h / 2 - .08, .11, width + .32, .12, .23, trim)
            for (const sign of [-1, 1])
              add('box', u + sign * (width / 2 + .11), cy, .083, .105, h + .14, .12, trim)
          }
          if (face || commercialFront) {
            panel(u, cy + h * 0.22, 0.101, width, 0.052, ink)
            add('box', u, cy - h / 2 - 0.09, 0.12, width + 0.27, 0.112, 0.26, trim)
            if (home && width > 1.5 && slot - width > 0.8 && rnd() < 0.48) {
              for (const k of [-1, 1]) panel(u + k * (width / 2 + 0.25), cy, 0.124, 0.22, h + 0.21, door)
            }
          }
        }
        if (!parkway && !refaced && floor > 0 && span > 4 && headroom(0, span) > cy + 0.4) {
          if (home && face && (b.osmId & 2) === 0) {
            const lines = Math.min(12, Math.floor((headroom(0, span) - cy + 1.05) / 0.214))
            for (let i = 1; i < lines; i++) panel(0, cy - 1.29 + i * 0.214, 0.022, w, 0.016, accent)
          }
          panel(0, cy - 1.29, 0.074, w, 0.135, home ? trim : accent)
        }
      }
      if (!parkway && !b.suites && commercialFront && headroom(0, w) > 3.69 && yard > 1.85) {
        add('box', 0, 3.24, 0.54, w - 0.09, 0.36, 1.38, accent)
        add('box', 0, 3.23, 1.24, w - 0.09, 0.085, 0.06, '#f6bc88', 0, true)
        for (let i = 1; i < w - 0.5; i += 7.75) add('box', i - half, 1.15, 0.92, 0.23, 3.92, 0.25, trim)
      }
      if (!home || !face || yard < 2.25 || w < 3.6) continue
      if (yard < 25) {
        const [gx, gz] = loc(0, yard * 0.45)
        decor.paving.push({ x: gx, z: gz, w: w + 0.26, d: yard * 1.1, yaw: -yaw, color: lawn, grass: true })
      }
      if (right - left > 1.6)
        for (let u = left + 0.53; u < right - 0.15; u += 0.96)
          plant(...loc(u, 1.34), 0.82 + rnd() * 0.49, 'shrub')
      if (entry && yard > 4.5 && w > 5.4) {
        const off = side * (-half + 0.2)
        for (let j = 0; j < 3; j++) plant(...loc(off, 1.5 + j * 0.87), 0.95 + 0.12 * j, 'shrub')
      }
      if (!main || yard < 4) continue
      const fence = side * (half - 0.09)
      let length = Math.min(9.5, yard - 2.12)
      if (
        length > 1.1 &&
        rnd() < 0.72 &&
        map.closest(...loc(fence, length)).margin > 1.4 &&
        !hasFrontageSurvey?.(map, ...loc(fence, length))
      ) {
        // Keep the old random choices, but end these low dividers behind
        // the wider, separated walk on the east Yosemite frontage.
        const [fx, fz] = loc(fence, length)
        if (fx > 732 && fx < 1780 && Math.abs(fz + fx * .28 - 939) < 22) {
          const hit = map.closest(fx, fz)
          if (hit.seg.road.name === 'Yosemite Drive' && hit.d < 10.2)
            length = Math.max(.6, length - (10.35 - hit.d))
        }
        const [u, v] = loc(fence, length * 0.5)
        const h = map.height(u, v)
        frontageBlock(u, v, 0.12, length, yaw)
        batch.shape('box', u, h + 0.39, v, 0.12, 1.27, length, '#a17c74', yaw)
        batch.shape('box', u, h + 1.03, v, 0.17, 0.085, length + 0.1, '#dcbda5', yaw)
      }
      if (yard > 4.3 && right - left > 2.1 && rnd() < 0.27) {
        const q = loc(fence * 0.82, Math.min(yard * 0.67, 7))
        plant(...q, 3.6 + rnd() * 4.8, 'cypress')
      }
    }
  }
  shell.finish(batch, stucco)
  lit.finish(batch, glass)
}
