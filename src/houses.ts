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
import {
  computeBuildingMetrics,
  isOfficeSuiteKind,
  type BuildingContext,
  type WallContext,
} from './arch/contract'
import { registerMicroPropKit } from './arch/microProps'
import { classifyBuilding, getArchetype } from './arch/registry'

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
  registerMicroPropKit(batch)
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
    const metrics = computeBuildingMetrics(b, points, bakedIndices, n, map)
    const archetypeId = classifyBuilding(b, metrics)
    const archetype = getArchetype(archetypeId)
    const archPalette = archetype.resolvePalette(b, metrics)
    // Consume the same initial finish/commercial pick draw so legacy faces keep RNG parity
    const [, accent, trim] = pick(finishes)
    if (!home) pick(commercial)
    const wall = tone(site ? paint(site).wall : archPalette.wall)
    const soot = wall.clone().multiplyScalar(0.54)
    const eaveAO = wall.clone().multiplyScalar(0.73)
    const cap = tone(site ? paint(site).trim : archPalette.trim)
    const roof = new C(b.rgb ?? (rnd() < 0.33 ? 0x864e4a : 0x635d68))
    const y = b.base!
    const x = metrics.centroidX
    const z = metrics.centroidZ
    const foot = metrics.footY
    const fields = b.osmId === 978665113 ? fieldsFront(b, batch, map, shell, lit, points, foot) : undefined
    const indices = fields ?? bakedIndices
    const area = metrics.area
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
    const serra = serraSite(b)
    const works = isMilmontWorks(b)
    const bespokeMcCarthy = b.osmId === 39042000 && Boolean(b.suites?.length)
    const allowRoofArch =
      !site &&
      !serra &&
      !works &&
      !bespokeMcCarthy &&
      b.osmId !== 129081203 &&
      b.osmId !== 129081204 &&
      b.osmId !== 157809662 &&
      b.osmId !== 297377647 &&
      b.osmId !== 297377648
    const emitsParapet =
      archetypeId === 'california-ranch'
        ? metrics.isFlatRoof && metrics.absArea > 60 && b.type !== 'static_caravan'
        : archetypeId === 'strip-retail'
          ? metrics.isFlatRoof || metrics.flatRoofRatio > 0.52
          : archetypeId !== 'mobile-home' && (metrics.isFlatRoof || metrics.flatRoofRatio > 0.55)
    const hasParapetCrown = allowRoofArch && genericShell && !centerWall?.complete && emitsParapet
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
        shell.quad([p[0], hiP, p[2]], [a[0], hiA, a[2]], a, p, wall, hasParapetCrown ? wall : eaveAO)
      }
      if (!hasParapetCrown) {
        const u = eave[i],
          v = eave[j]
        shell.quad(a, p, v, u, roof)
        shell.quad(lower(v, 0.15), lower(u, 0.15), u, v, cap)
        shell.quad(lower(a, 0.24), lower(p, 0.24), lower(v, 0.15), lower(u, 0.15), tone(ink))
      }
    }
    decor.shadows.push([x - 0.65, z, Math.min(22, Math.sqrt(Math.abs(area)) * 0.76)])
    // Work on whole OSM walls for placement. A gable apex should not
    // split a garage door or offset its driveway from the opening.
    const toward = map.closest(x, z, 0)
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
    const jacklin = jacklinFacade(batch, b, y, shell)
    const mattos = b.osmId === 1217462013 || b.osmId === 1217462014
      ? mattosFront(b, batch, map, shell, lit) : undefined
    if (bespokeMcCarthy) continue

    const canOwnRoofEdge = (edgeIdx: number) => {
      if (centerWall?.owns(edgeIdx)) return false
      const a = points[edgeIdx],
        p = points[(edgeIdx + 1) % n]
      if (fields && fieldsFace((a[0] + p[0]) / 2, (a[2] + p[2]) / 2)) return false
      return true
    }

    const archCtx: BuildingContext = {
      lot: b,
      metrics,
      palette: archPalette,
      archetypeId,
      points,
      indices,
      perimeter: n,
      edges,
      frontEdge: front,
      porchEdge: porch,
      batch,
      map,
      shell,
      lit,
      decor,
      block,
      frontageBlock,
      plant,
      hasFrontageSurvey,
      canOwnRoofEdge,
      state: {
        hasAcUnit: false,
        hasMailbox: false,
        hasUtilityBox: false,
        downspoutCount: 0,
        downspouts: [],
      },
    }

    // Apply shared archetype roofline & mechanicals (parapets, coping, HVAC RTUs, roof vents)
    if (allowRoofArch) {
      archetype.decorateRoof(archCtx)
    }

    for (let edgeIdx = 0; edgeIdx < edges.length; edgeIdx++) {
      const e = edges[edgeIdx]
      const { mx, mz, width: w, c, s, yaw } = e
      if (jacklin && c < -.92) continue
      if (porchFace(s, c) || (serra === 'store' && s > .94)) continue
      const half = w * 0.5
      const loc = (u: number, t: number): Point2 => [mx + u * c + t * s, mz - u * s + t * c]
      const pos = (u: number, h: number, t: number): Vertex => [mx + u * c + t * s, y + h, mz - u * s + t * c]
      // Keep consuming the same seeded window choices on replaced faces,
      // so the existing rear elevation at the City Hall garden is unchanged.
      const replaced = Boolean(centerWall?.owns(e.i) || mattos?.(e.i, w, pos, yaw))
      const add = replaced ? () => {} : batch.frame(mx, y, mz, yaw)
      const yard = map.closest(mx, mz, 0).margin
      if (b.osmId === 157809662 && milpitasOffice(e, y, map, batch, shell, lit)) continue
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
      const parkway = Boolean(fields && fieldsFace(mx, mz))
      const refaced = Boolean(works && milmontWall(b, batch, map, shell, { mx, mz, w, add, pos, panel }))
      const face = e.score > 0.42 && yard < 31

      // Detect whether shopfronts.ts (or modeled retail overlays) actually owns ground-level
      // retail infill along this wall edge; never blank walls for office-only suites!
      const canHaveRetailSuites =
        !works &&
        b.osmId !== 174702114 &&
        b.osmId !== 129081203 &&
        b.osmId !== 129081204
      const hasSuiteFrontage = Boolean(
        canHaveRetailSuites &&
          b.suites?.some((m) => {
            if (!m.front || isOfficeSuiteKind(m.kind)) return false
            const [fx, fz, fyaw] = m.front
            const align = Math.sin(fyaw) * s + Math.cos(fyaw) * c
            if (align < 0.62) return false
            const perp = Math.abs((fx - mx) * s + (fz - mz) * c)
            const along = Math.abs((fx - mx) * c - (fz - mz) * s)
            return perp < 2.6 && along < half + 2.0
          }),
      )

      const wallCtx: WallContext = {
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
        isStreetFacing: face,
        hasSuiteFrontage,
        replaced,
        parkway,
        refaced,
        onDempsey,
        add,
        loc,
        pos,
        panel,
        runs,
        headroom,
        pave,
        rnd,
      }
      archetype.decorateWall(archCtx, wallCtx)
    }

    if (!site) archetype.decorateLot(archCtx)
  }
  shell.finish(batch, stucco)
  lit.finish(batch, glass)
}
