// Flagship Starter-Car Studio Sculpture: 2007 Honda S2000 (AP2 Roadster) — CC0-1.0
// Pure dense analytical C² parametric surface builder (ZERO detached hoops, ZERO
// floating headlamp/taillight bricks, ZERO flat slab rear walls):
//  - Integrated rolled wheel-arch cutouts & muscular flared fenders folded directly
//    into dark recessed wheelhouse tubs (0.0mm gaps!).
//  - Surface-conformed flush AP2 swept clear-lens tri-element headlamps (recessed
//    dark bucket + chrome projectors + amber corner strip behind flush curved glass!).
//  - Surface-conformed recessed AP2 trapezoidal lower intake grille + flanking brake ducts.
//  - Gracefully rounded wraparound AP2 rear fascia with flush curved wide twin-oval
//    LED taillights, recessed license pocket, integrated 3rd brake light, sculpted
//    lower valance, and twin wide-spaced oval beveled chrome exhaust tips.
//  - Smoothly rounded-corner continuous U-loop raked windshield frame + curved glass
//    + black frit border + twin wipers + full open-top AP2 cockpit (bolstered charcoal
//    leather seats, twin roll hoops, clear wind deflector, dash, 3-spoke wheel, shifter).
//  - Crisp surface-conformed hood/door/trunk panel shutlines & forged AP2 V2 10-spoke alloys.
import { SceneNodeBuilder, packGlb } from './glb-writer.mjs'
import { buildWheelNodes } from './wheels.mjs'

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
const lerp = (a, b, t) => a + (b - a) * t
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1)
  return t * t * (3 - 2 * t)
}
const gauss = (x, c, s) => {
  const d = (x - c) / Math.max(1e-5, s)
  return Math.exp(-0.5 * d * d)
}

function vSub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]] }
function vCross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}
function vLen(a) { return Math.hypot(a[0], a[1], a[2]) }
function vNorm(a) {
  const l = vLen(a)
  return l > 1e-10 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0]
}

// =========================================================================
// 1. EXACT 2007 HONDA S2000 (AP2) ANALYTICAL SURFACE DEFINITION
//    Real dimensions: 4.12m L x 1.75m W x 1.27m H, WB 2.40m, Track 1.50m
//    Front axle: z = -1.24m | Rear axle: z = +1.16m | Tire R = 0.318m
// =========================================================================
const SPEC = {
  length: 4.12,
  width: 1.75,
  height: 1.27,
  wheelbase: 2.40,
  track: 1.50,
  tireRadius: 0.318,
  frontAxleZ: -1.24,
  rearAxleZ: 1.16,
  halfL: 2.06,
  halfW: 0.875,
  sillY: 0.148,
  archR: 0.354, // tireRadius (0.318) + 0.036m tight sports clearance
  cowlZ: -0.42,
  cabinRearZ: 0.90,
}

// Plan-view half-width along longitudinal z in [-2.06, +2.06]
function halfWidthAt(z) {
  const { halfW, halfL, frontAxleZ, rearAxleZ, archR } = SPEC
  // Smooth tapering AP2 arrow nose & rounded tail
  const noseRound = smoothstep(frontAxleZ - 0.12, -halfL, z)
  const tailRound = smoothstep(rearAxleZ + 0.18, halfL, z)
  const fTaper = 1 - 0.24 * Math.pow(noseRound, 1.85)
  const rTaper = 1 - 0.17 * Math.pow(tailRound, 1.95)
  // Muscular integrated fender flares centered directly over front & rear axles
  const fFlare = 0.034 * gauss(z, frontAxleZ, archR * 0.92)
  const rFlare = 0.048 * gauss(z, rearAxleZ, archR * 1.02)
  // Subtle Coke-bottle door tuck between axles
  const waist = -0.024 * gauss(z, -0.05, 0.52)
  return halfW * fTaper * rTaper + fFlare + rFlare + waist
}

// Centerline hood / rear deck height along z
function deckYAt(z) {
  const { halfL, cowlZ, cabinRearZ } = SPEC
  if (z <= cowlZ) {
    // Low pointed AP2 nose sweeping gracefully up to cowl
    const u = smoothstep(-halfL, cowlZ, z)
    const base = lerp(0.455, 0.835, Math.pow(u, 0.68))
    // Subtle AP2 hood center crown
    const crown = 0.018 * Math.sin(u * Math.PI)
    return base + crown
  }
  if (z <= cabinRearZ) {
    return lerp(0.835, 0.875, smoothstep(cowlZ, cabinRearZ, z))
  }
  // Crisp flat-ish AP2 trunk deck gently sloping toward rear edge with tiny integrated lip
  const u = smoothstep(cabinRearZ, halfL, z)
  const base = lerp(0.875, 0.855, u * u)
  const lip = 0.014 * gauss(z, halfL - 0.09, 0.08)
  return base + lip
}

// Outer beltline / fender shoulder height along z
function shoulderYAt(z) {
  const { halfL, cowlZ, frontAxleZ, rearAxleZ, archR } = SPEC
  let base
  if (z <= cowlZ) {
    const u = smoothstep(-halfL, cowlZ, z)
    base = lerp(0.42, 0.815, Math.pow(u, 0.64))
  } else {
    const u = smoothstep(cowlZ, halfL, z)
    base = lerp(0.815, 0.835, Math.pow(u, 0.78))
  }
  // Authentic AP2 front & rear fender arch crests
  const fCrest = 0.036 * gauss(z, frontAxleZ, archR * 0.95)
  const rCrest = 0.032 * gauss(z, rearAxleZ, archR * 1.05)
  return base + fCrest + rCrest
}

// Exact sill / wheel-arch cutout bottom Y at z
function lowerEdgeYAt(z) {
  const { sillY, halfL, frontAxleZ, rearAxleZ, tireRadius, archR } = SPEC
  let y = sillY
  // Front chin slight upward bevel at very nose tip
  if (z < frontAxleZ - archR) {
    y += 0.022 * Math.pow(smoothstep(frontAxleZ - archR, -halfL, z), 1.6)
  }
  // Rear valance upward taper behind rear wheels
  if (z > rearAxleZ + archR) {
    y += 0.048 * Math.pow(smoothstep(rearAxleZ + archR, halfL, z), 1.4)
  }
  for (const az of [frontAxleZ, rearAxleZ]) {
    const dz = Math.abs(z - az)
    if (dz < archR * 0.996) {
      const ay = tireRadius + Math.sqrt(Math.max(0, archR * archR - dz * dz))
      if (ay > y) y = ay
    }
  }
  return y
}

// Evaluate a single point [x, y, z] on the +X half of the S2000 outer body skin!
// Parameter v in [0, 1]:
//   0.00 = bottom sill / wheel-arch lip
//   0.35 = lower tumblehome flank bulge
//   0.65 = taut AP2 upper shoulder character crease
//   0.78 = fender crest turning onto hood / deck
//   1.00 = top centerline (or open-top cabin inner rim for z in (cowlZ, cabinRearZ))
function evalHalfSkin(z, v, forDeck = false) {
  const { halfL, cowlZ, cabinRearZ, frontAxleZ, rearAxleZ, archR } = SPEC
  const w = halfWidthAt(z)
  const yLow = lowerEdgeYAt(z)
  const ySh = shoulderYAt(z)
  const yDeck = deckYAt(z)

  // Nose & tail plan-view wraparound curvature (graceful rounded front & rear corners!)
  const noseW = Math.pow(smoothstep(-halfL + 0.65, -halfL, z), 1.65)
  const tailW = Math.pow(smoothstep(halfL - 0.55, halfL, z), 1.75)

  // Local arch-flare prominence right around the wheel arch rim
  const inArchF = gauss(z, frontAxleZ, archR * 0.95)
  const inArchR = gauss(z, rearAxleZ, archR * 0.98)
  const archLipBoost = (inArchF + inArchR) * 0.022 * Math.exp(-Math.pow(v / 0.22, 2))

  // Compute (xFrac, y, zOff) smoothly across profile v in [0, 1]
  let x, y, dz = 0
  if (v <= 0.72) {
    // Side flank from sill/arch (v=0) up to fender shoulder crest (v=0.72)
    const u = v / 0.72
    // Sculpted S-curve cross-section: slight lower rocker tuck -> plump mid-flank -> crisp beltline crease -> inward shoulder roll
    const rockerTuck = -0.055 * Math.pow(1 - u, 2.2) * (1 - 0.75 * clamp(inArchF + inArchR, 0, 1))
    const midBulge = 0.022 * Math.sin(u * Math.PI)
    const upperTumble = -0.048 * Math.pow(smoothstep(0.58, 1.0, u), 1.5)
    // Sharp horizontal character crease accent at u ~ 0.78
    const creaseRidge = 0.011 * gauss(u, 0.78, 0.12)
    x = w * (1 + rockerTuck + midBulge + upperTumble + creaseRidge) + archLipBoost
    y = lerp(yLow, ySh, Math.pow(u, 0.92))
    // Plan-view corner wrap at nose and tail
    const xf = clamp(x / Math.max(0.1, w), 0, 1)
    dz = noseW * 0.16 * xf * xf - tailW * 0.12 * xf * xf
  } else {
    // Top surface turning cleanly from fender crest (v=0.72) to centerline (v=1.0)
    const u = (v - 0.72) / 0.28 // 0 at outer shoulder, 1 at x=0 centerline
    const xShoulder = w * (1 - 0.048)
    // Open-top cabin cutout cleanly leaves the centerline open between cowlZ and cabinRearZ!
    const cabinOpen = (!forDeck) && smoothstep(cowlZ, cowlZ + 0.12, z) * smoothstep(cabinRearZ, cabinRearZ - 0.12, z)
    const minX = cabinOpen * (w * 0.72)
    x = lerp(xShoulder, minX, u)
    const xf = clamp(x / Math.max(0.1, w), 0, 1)

    // Authentic AP2 hood twin character creases sweeping from A-pillars down to headlamps!
    let hoodCrease = 0
    if (z < cowlZ) {
      const hz = smoothstep(-halfL, cowlZ, z)
      const creasePos = lerp(0.46, 0.76, hz)
      // Gentle raised center hood + subtle crisp creases flanking it
      hoodCrease = 0.012 * gauss(xf, 0, creasePos * 0.85) - 0.006 * gauss(xf, creasePos, 0.08)
    }

    const archRise = Math.sin(u * Math.PI * 0.5)
    const yOuter = ySh
    const yInner = cabinOpen > 0.5 ? ySh - 0.012 : yDeck
    y = lerp(yOuter, yInner, Math.pow(archRise, 0.85)) + hoodCrease
    dz = noseW * 0.16 * xf * xf - tailW * 0.12 * xf * xf
  }

  return [x, y, z + dz]
}

// Compute exact outward unit normal on the +X half skin via central differences
function evalHalfNormal(z, v) {
  const epsZ = 0.008, epsV = 0.006
  const pZm = evalHalfSkin(Math.max(-SPEC.halfL, z - epsZ), v)
  const pZp = evalHalfSkin(Math.min(SPEC.halfL, z + epsZ), v)
  const pVm = evalHalfSkin(z, Math.max(0, v - epsV))
  const pVp = evalHalfSkin(z, Math.min(1, v + epsV))
  // d/dv cross d/dz points outward (+X on flank, +Y on hood)
  return vNorm(vCross(vSub(pVp, pVm), vSub(pZp, pZm)))
}

// Helper: emit a surface-conformed patch on the +X (s=+1) or -X (s=-1) skin!
// Builds a curved grid directly on evalHalfSkin(z, v) offset by `offset` along the
// true outward surface normal — IMPOSSIBLE to float or poke out of curved bodywork!
function emitConformedPatch(part, xSide, zGrid, vGrid, offsetFn) {
  const R = zGrid.length, C = vGrid.length
  const pts = []
  for (let r = 0; r < R; r++) {
    const row = []
    for (let c = 0; c < C; c++) {
      const z = zGrid[r], v = vGrid[c]
      const p = evalHalfSkin(z, v)
      const n = evalHalfNormal(z, v)
      const off = typeof offsetFn === 'function' ? offsetFn(r / (R - 1), c / (C - 1), z, v) : offsetFn
      row.push([xSide * (p[0] + n[0] * off), p[1] + n[1] * off, p[2] + n[2] * off])
    }
    pts.push(row)
  }
  for (let r = 0; r < R - 1; r++) {
    for (let c = 0; c < C - 1; c++) {
      const a = pts[r][c], b = pts[r][c + 1], d = pts[r + 1][c + 1], e = pts[r + 1][c]
      if (xSide > 0) part.addQuad(a, b, d, e)
      else part.addQuad(a, e, d, b)
    }
  }
  return pts
}

// Helper: emit a surface-conformed nose/front-fascia point evaluated on the curved AP2 front bumper
// Blends seamlessly into evalHalfSkin(-halfL, ...) at |u| -> 1 for 0-seam wraparound corners!
function evalFrontFasciaPt(u, t) {
  const zBase = -SPEC.halfL
  const au = Math.abs(u)
  const su = u >= 0 ? 1 : -1
  // Exact boundary match to body skin at |u| = 1 (v = t * 0.72)
  const edge = evalHalfSkin(zBase, t * 0.72)
  const wMax = edge[0]
  const x = u * wMax
  const yCenter = lerp(lowerEdgeYAt(zBase), deckYAt(zBase), t)
  const y = lerp(yCenter, edge[1], Math.pow(au, 1.5))
  const zCenter = zBase + 0.045 * Math.pow(t - 0.36, 2) - 0.024 * Math.sin(t * Math.PI)
  const z = lerp(zCenter, edge[2], Math.pow(au, 1.8))
  return [x, y, z]
}

// Helper: evaluate curved AP2 rear fascia point (gracefully rounded wraparound bumper & trunk wall!)
// Blends seamlessly into evalHalfSkin(+halfL, ...) at |u| -> 1 for 0-seam wraparound corners!
function evalRearFasciaPt(u, t) {
  const zBase = SPEC.halfL
  const au = Math.abs(u)
  const edge = evalHalfSkin(zBase, t * 0.72)
  const wMax = edge[0]
  const x = u * wMax
  const yCenter = lerp(lowerEdgeYAt(zBase), deckYAt(zBase), t)
  const y = lerp(yCenter, edge[1], Math.pow(au, 1.5))
  const zCenter = zBase + 0.042 * Math.sin(Math.pow(t, 0.72) * Math.PI) - 0.014 * t
  const z = lerp(zCenter, edge[2], Math.pow(au, 1.85))
  return [x, y, z]
}

// Smooth closed torus tube ring helper
function addTorus(part, cx, cy, cz, majorR, minorR, majorSegs = 22, minorSegs = 10, axis = 'z') {
  const rings = []
  for (let i = 0; i < majorSegs; i++) {
    const a = (i / majorSegs) * Math.PI * 2
    const ca = Math.cos(a), sa = Math.sin(a)
    const ring = []
    for (let j = 0; j < minorSegs; j++) {
      const b = (j / minorSegs) * Math.PI * 2
      const cb = Math.cos(b), sb = Math.sin(b)
      const r = majorR + minorR * cb, w = minorR * sb
      if (axis === 'z') ring.push([cx + r * ca, cy + r * sa, cz + w])
      else if (axis === 'y') ring.push([cx + r * ca, cy + w, cz + r * sa])
      else ring.push([cx + w, cy + r * ca, cz + r * sa])
    }
    rings.push(ring)
  }
  part.addLoft(rings, true, false, false)
  const last = rings[rings.length - 1], first = rings[0]
  for (let j = 0; j < minorSegs; j++) {
    const jn = (j + 1) % minorSegs
    part.addQuad(last[j], first[j], first[jn], last[jn])
  }
}

// =========================================================================
// 2. BUILD COMPLETE MUSEUM-GRADE 2007 HONDA S2000 (AP2) GLB SCENE
// =========================================================================
export function buildS2000Ap2Scene() {
  // CRITICAL: Root node named 'body_shell' (never 'chassis'!)
  const body = new SceneNodeBuilder('body_shell')

  const paint = body.part('paint', 50)
  const trim = body.part('trim', 36)
  const under = body.part('undercarriage', 36)
  const interior = body.part('interior', 42)
  const glass = body.part('glass', 52)
  const glassClear = body.part('glass_clear', 52)
  const lightHead = body.part('light_head', 48)
  const lightTail = body.part('light_tail', 48)
  const lightAmber = body.part('light_amber', 42)
  const lightRev = body.part('light_reverse', 40)
  const chrome = body.part('chrome', 48)
  const exhaust = body.part('exhaust', 48)

  // -----------------------------------------------------------------------
  // A. MAIN COMPOUND-CURVED BODY SKIN (DENSE 78x24 ANALYTICAL GRID — ZERO GAPS!)
  //    Directly integrates circular wheel-arch cutouts & rolled inner lip flanges!
  // -----------------------------------------------------------------------
  const { halfL, frontAxleZ, rearAxleZ, archR, tireRadius, sillY, cowlZ, cabinRearZ } = SPEC

  // Dense Z stations with extra concentration around nose, both wheel arches, cowl, and tail
  const zList = []
  const addSpan = (a, b, n) => {
    for (let i = 0; i <= n; i++) zList.push(lerp(a, b, i / n))
  }
  addSpan(-halfL, frontAxleZ - archR, 8)
  // 18 angular stations around front wheel arch for buttery-smooth circular cutout!
  for (let i = 0; i <= 18; i++) {
    const ang = lerp(Math.PI, 0, i / 18)
    zList.push(frontAxleZ + Math.cos(ang) * archR)
  }
  addSpan(frontAxleZ + archR, cowlZ, 6)
  addSpan(cowlZ, cabinRearZ, 12)
  addSpan(cabinRearZ, rearAxleZ - archR, 3)
  // 18 angular stations around rear wheel arch!
  for (let i = 0; i <= 18; i++) {
    const ang = lerp(Math.PI, 0, i / 18)
    zList.push(rearAxleZ + Math.cos(ang) * archR)
  }
  addSpan(rearAxleZ + archR, halfL, 8)

  const zStations = []
  for (const z of zList.sort((a, b) => a - b)) {
    if (!zStations.length || z - zStations[zStations.length - 1] > 0.008) {
      zStations.push(clamp(z, -halfL, halfL))
    }
  }
  if (zStations[0] > -halfL) zStations[0] = -halfL
  if (zStations[zStations.length - 1] < halfL) zStations[zStations.length - 1] = halfL

  const vSamples = []
  for (let i = 0; i <= 22; i++) vSamples.push(i / 22)

  // Pre-evaluate grid on +X half and mirror cleanly to -X!
  const gridPos = zStations.map((z) => vSamples.map((v) => evalHalfSkin(z, v)))

  for (let r = 0; r < zStations.length - 1; r++) {
    for (let c = 0; c < vSamples.length - 1; c++) {
      const a = gridPos[r][c]
      const b = gridPos[r][c + 1]
      const d = gridPos[r + 1][c + 1]
      const e = gridPos[r + 1][c]
      // +X side: (a -> b -> d -> e) is CCW outward!
      paint.addQuad(a, b, d, e)
      // -X mirrored side
      const mx = (p) => [-p[0], p[1], p[2]]
      paint.addQuad(mx(a), mx(e), mx(d), mx(b))
    }
  }

  // Folded inward rolled wheel-arch & rocker lip flange + solid dark inner wheelhouse tubs!
  // Connects seamlessly to v = 0 of the body skin (ZERO floating rings, ZERO gaps!).
  for (const s of [-1, 1]) {
    for (let r = 0; r < zStations.length - 1; r++) {
      const p0 = gridPos[r][0], p1 = gridPos[r + 1][0]
      const a = [s * p0[0], p0[1], p0[2]]
      const b = [s * p1[0], p1[1], p1[2]]
      // Rolled 3.8cm inward paint lip return
      const aIn = [s * (p0[0] - 0.042), Math.max(sillY - 0.005, p0[1] - 0.008), p0[2]]
      const bIn = [s * (p1[0] - 0.042), Math.max(sillY - 0.005, p1[1] - 0.008), p1[2]]
      if (s > 0) paint.addQuad(a, b, bIn, aIn)
      else paint.addQuad(a, aIn, bIn, b)

      // Dark inner undercarriage floor / wheelwell closure extending deeply inward
      const zMid = 0.5 * (p0[2] + p1[2])
      const inWheel = Math.abs(zMid - frontAxleZ) < archR * 1.05 || Math.abs(zMid - rearAxleZ) < archR * 1.05
      const innerX = inWheel ? s * 0.42 : 0
      const aDeep = [innerX, inWheel ? p0[1] - 0.015 : sillY + 0.01, p0[2]]
      const bDeep = [innerX, inWheel ? p1[1] - 0.015 : sillY + 0.01, p1[2]]
      if (s > 0) under.addQuad(aIn, bIn, bDeep, aDeep)
      else under.addQuad(aIn, aDeep, bDeep, bIn)
    }

    // Flat dark vertical inner backing wall closing both wheelhouses behind the brakes
    for (const az of [frontAxleZ, rearAxleZ]) {
      const wallX = s * 0.44
      const segs = 18
      const center = [wallX, tireRadius + 0.08, az]
      for (let i = 0; i < segs; i++) {
        const a0 = lerp(Math.PI, 0, i / segs)
        const a1 = lerp(Math.PI, 0, (i + 1) / segs)
        const q0 = [wallX, Math.max(sillY, tireRadius + Math.sin(a0) * (archR + 0.02)), az + Math.cos(a0) * (archR + 0.02)]
        const q1 = [wallX, Math.max(sillY, tireRadius + Math.sin(a1) * (archR + 0.02)), az + Math.cos(a1) * (archR + 0.02)]
        if (s > 0) under.addTri(center, q0, q1)
        else under.addTri(center, q1, q0)
      }
    }
  }

  // -----------------------------------------------------------------------
  // B. GRACEFULLY SCULPTED WRAPAROUND FRONT BUMPER & RECESSED AP2 GRILLE
  //    (Conformed 1:1 to front nose curve — ZERO flat walls or poking bricks!)
  // -----------------------------------------------------------------------
  const fU = 24, fT = 12
  const frontPts = []
  for (let i = 0; i <= fU; i++) {
    const u = lerp(-1, 1, i / fU)
    const row = []
    for (let j = 0; j <= fT; j++) {
      const t = j / fT
      const p = evalFrontFasciaPt(u, t)
      // Sculpt the authentic AP2 recessed trapezoidal lower intake mouth right INTO the bumper mesh!
      const au = Math.abs(u)
      const inMainMouth = au < 0.46 && t > 0.14 && t < 0.56
      const inSideVent = au > 0.56 && au < 0.80 && t > 0.18 && t < 0.48
      let zRecess = 0
      if (inMainMouth) {
        const edge = Math.min(smoothstep(0.46, 0.40, au), smoothstep(0.14, 0.22, t), smoothstep(0.56, 0.48, t))
        zRecess = 0.068 * edge
      } else if (inSideVent) {
        const edge = Math.min(smoothstep(0.56, 0.60, au), smoothstep(0.80, 0.74, au), smoothstep(0.18, 0.24, t), smoothstep(0.48, 0.42, t))
        zRecess = 0.048 * edge
      }
      row.push([p[0], p[1], p[2] + zRecess])
    }
    frontPts.push(row)
  }
  for (let i = 0; i < fU; i++) {
    const uMid = Math.abs(lerp(-1, 1, (i + 0.5) / fU))
    for (let j = 0; j < fT; j++) {
      const tMid = (j + 0.5) / fT
      const isMouth = uMid < 0.43 && tMid > 0.17 && tMid < 0.53
      const isSide = uMid > 0.59 && uMid < 0.77 && tMid > 0.21 && tMid < 0.45
      const target = (isMouth || isSide) ? trim : paint
      // Outward normal faces -Z (forward): u increases (+X), t increases (+Y) -> cross(+Y, +X) = -Z!
      target.addQuad(frontPts[i][j], frontPts[i][j + 1], frontPts[i + 1][j + 1], frontPts[i + 1][j])
    }
  }
  // Stitch front fascia cleanly to row 0 of the body shell (zero seam!)
  const noseRow = gridPos[0]
  for (let j = 0; j < fT; j++) {
    const t0 = j / fT, t1 = (j + 1) / fT
    const c0 = Math.round(t0 * 16), c1 = Math.round(t1 * 16)
    const pA = frontPts[fU][j], pB = frontPts[fU][j + 1]
    const sA = noseRow[clamp(c0, 0, 22)], sB = noseRow[clamp(c1, 0, 22)]
    paint.addQuad(pA, pB, sB, sA)
    const mx = (p) => [-p[0], p[1], p[2]]
    paint.addQuad(mx(pA), mx(sA), mx(sB), mx(pB))
  }
  // Subtle crisp horizontal grille mesh slat bar inside the AP2 intake mouth
  const mL = evalFrontFasciaPt(-0.38, 0.35), mR = evalFrontFasciaPt(0.38, 0.35)
  trim.addBeveledBox(0, mL[1], mL[2] + 0.045, mR[0] - mL[0], 0.016, 0.025, 0.004)
  // Crisp flush chrome Honda 'H' emblem nestled on upper nose
  const hPos = evalHalfSkin(-halfL + 0.14, 0.99)
  chrome.addBeveledBox(0, hPos[1] + 0.004, hPos[2], 0.068, 0.01, 0.056, 0.003, 0.32, 0, 0)

  // -----------------------------------------------------------------------
  // C. GRACEFULLY CURVED WRAPAROUND AP2 REAR FASCIA, RECESSED LICENSE POCKET,
  //    SCULPTED LOWER VALANCE & TWIN OVAL BEVELED EXHAUSTS!
  // -----------------------------------------------------------------------
  const rU = 26, rT = 14
  const rearPts = []
  for (let i = 0; i <= rU; i++) {
    const u = lerp(-1, 1, i / rU)
    const au = Math.abs(u)
    const row = []
    for (let j = 0; j <= rT; j++) {
      const t = j / rT
      const p = evalRearFasciaPt(u, t)
      // Sculpt recessed trapezoidal AP2 license plate pocket in center!
      const inPlate = au < 0.24 && t > 0.30 && t < 0.62
      // Sculpt authentic AP2 recessed lower black bumper valance cutout (t < 0.24)!
      const inValance = au < 0.72 && t < 0.24
      let zRecess = 0
      if (inPlate) {
        const edge = Math.min(smoothstep(0.24, 0.19, au), smoothstep(0.30, 0.36, t), smoothstep(0.62, 0.56, t))
        zRecess = -0.048 * edge
      } else if (inValance) {
        const edge = Math.min(smoothstep(0.72, 0.65, au), smoothstep(0.24, 0.17, t))
        zRecess = -0.036 * edge
      }
      row.push([p[0], p[1], p[2] + zRecess])
    }
    rearPts.push(row)
  }
  for (let i = 0; i < rU; i++) {
    const uMid = Math.abs(lerp(-1, 1, (i + 0.5) / rU))
    for (let j = 0; j < rT; j++) {
      const tMid = (j + 0.5) / rT
      const isValance = uMid < 0.69 && tMid < 0.21
      const target = isValance ? trim : paint
      // Outward normal faces +Z (rearward): cross(+X, +Y) = +Z!
      target.addQuad(rearPts[i][j], rearPts[i + 1][j], rearPts[i + 1][j + 1], rearPts[i][j + 1])
    }
  }
  // Stitch rear fascia cleanly to last row of the body shell!
  const tailRow = gridPos[zStations.length - 1]
  for (let j = 0; j < rT; j++) {
    const t0 = j / rT, t1 = (j + 1) / rT
    const c0 = Math.round(t0 * 16), c1 = Math.round(t1 * 16)
    const pA = rearPts[rU][j], pB = rearPts[rU][j + 1]
    const sA = tailRow[clamp(c0, 0, 22)], sB = tailRow[clamp(c1, 0, 22)]
    paint.addQuad(pA, sA, sB, pB)
    const mx = (p) => [-p[0], p[1], p[2]]
    paint.addQuad(mx(pA), mx(pB), mx(sB), mx(sA))
  }
  // Flush license plate seated cleanly inside the sculpted pocket + flush 3rd brake light & 'H' badge!
  const lpCenter = evalRearFasciaPt(0, 0.46)
  chrome.addBox(0, lpCenter[1], lpCenter[2] - 0.036, 0.30, 0.145, 0.012)
  const b3 = evalRearFasciaPt(0, 0.93)
  lightTail.addBeveledBox(0, b3[1], b3[2] + 0.004, 0.28, 0.022, 0.014, 0.004)
  const rh = evalRearFasciaPt(0, 0.78)
  chrome.addBeveledBox(0, rh[1], rh[2] + 0.006, 0.064, 0.056, 0.01, 0.003)

  // Authentic AP2 wide-spaced twin oval beveled chrome exhaust tips emerging cleanly from valance cutouts!
  for (const s of [-1, 1]) {
    const ex = evalRearFasciaPt(s * 0.56, 0.10)
    // Oval tip sculpted via stretched cylinder rings
    const segs = 22
    const rx = 0.056, ry = 0.042
    const rBack = [], rFront = [], rIn = []
    for (let k = 0; k < segs; k++) {
      const a = (k / segs) * Math.PI * 2
      const ox = Math.cos(a) * rx, oy = Math.sin(a) * ry
      rBack.push([ex[0] + ox, ex[1] + oy, ex[2] - 0.09])
      rFront.push([ex[0] + ox, ex[1] + oy, ex[2] + 0.018])
      rIn.push([ex[0] + ox * 0.80, ex[1] + oy * 0.80, ex[2] + 0.014])
    }
    exhaust.addLoft([rBack, rFront, rIn], true, false, false)
    // Dark pipe bore inside tip
    const boreCenter = [ex[0], ex[1], ex[2] - 0.02]
    for (let k = 0; k < segs; k++) {
      under.addTri(boreCenter, rIn[k], rIn[(k + 1) % segs])
    }
  }

  // -----------------------------------------------------------------------
  // D. FLUSH SURFACE-CONFORMED AP2 SWEPT CLEAR-LENS HEADLAMPS!
  //    Conforms 1:1 to curved hood/fender surface — 0.0mm poking or gaps!
  // -----------------------------------------------------------------------
  for (const s of [-1, 1]) {
    // Slept triangular/trapezoidal AP2 headlamp window in (z, v) surface space:
    // z sweeps from -1.96 (inner nose corner) back to -1.52 (outer fender sweep)
    const hzN = 8, hvN = 5
    const bezelPts = [], innerPts = [], lensPts = []
    for (let r = 0; r <= hzN; r++) {
      const u = r / hzN // 0 = front inner corner, 1 = rear outer fender tip
      const z = lerp(-1.95, -1.54, u)
      // Authentic S2000 tapered triangular headlamp width along fender slope
      const vBot = lerp(0.60, 0.64, u)
      const vTop = lerp(0.84, 0.72, Math.pow(u, 0.85))
      const rowB = [], rowI = [], rowL = []
      for (let c = 0; c <= hvN; c++) {
        const w = c / hvN
        const v = lerp(vBot, vTop, w)
        const p = evalHalfSkin(z, v)
        const n = evalHalfNormal(z, v)
        // Outer gasket border sits flush (+0.002m), dark interior recessed slightly (+0.001m),
        // curved clear glass lens glides smoothly +0.007m over the reflectors!
        const edgeFade = Math.sin(u * Math.PI) * Math.sin(w * Math.PI)
        rowB.push([s * (p[0] + n[0] * 0.0025), p[1] + n[1] * 0.0025, p[2] + n[2] * 0.0025])
        rowI.push([s * (p[0] + n[0] * 0.0035), p[1] + n[1] * 0.0035, p[2] + n[2] * 0.0035])
        rowL.push([s * (p[0] + n[0] * (0.004 + 0.011 * edgeFade)), p[1] + n[1] * (0.004 + 0.011 * edgeFade), p[2] + n[2] * (0.004 + 0.011 * edgeFade)])
      }
      bezelPts.push(rowB); innerPts.push(rowI); lensPts.push(rowL)
    }

    for (let r = 0; r < hzN; r++) {
      for (let c = 0; c < hvN; c++) {
        const emitQ = (part, pts) => {
          const a = pts[r][c], b = pts[r][c + 1], d = pts[r + 1][c + 1], e = pts[r + 1][c]
          if (s > 0) part.addQuad(a, b, d, e)
          else part.addQuad(a, e, d, b)
        }
        // Dark housing base everywhere inside the headlamp outline
        emitQ(trim, bezelPts)
        // Glowing HID low-beam projector + inner high-beam + outer amber turn signal conformed cleanly inside!
        const isAmber = r >= hzN - 2 && c >= 1 && c <= hvN - 2
        const isHighBeam = r >= 1 && r <= 2 && c >= 1 && c <= hvN - 2
        const isProjector = r >= 4 && r <= 5 && c >= 1 && c <= hvN - 2
        if (isAmber) emitQ(lightAmber, innerPts)
        else if (isHighBeam || isProjector) emitQ(lightHead, innerPts)
        // Flush smooth clear glass outer lens cover across entire headlamp!
        emitQ(glassClear, lensPts)
      }
    }
    // Chrome twin-projector surround bezels conformed cleanly on the headlamp reflector plane!
    for (const uProj of [0.26, 0.56]) {
      const zp = lerp(-1.95, -1.54, uProj)
      const vp = lerp(lerp(0.60, 0.64, uProj), lerp(0.84, 0.72, Math.pow(uProj, 0.85)), 0.5)
      const pp = evalHalfSkin(zp, vp)
      const pn = evalHalfNormal(zp, vp)
      const cx = s * (pp[0] + pn[0] * 0.006), cy = pp[1] + pn[1] * 0.006, cz = pp[2] + pn[2] * 0.006
      // Surface-aligned chrome projector ring (tangential to the curved headlamp surface!)
      const b1 = vNorm(vCross(pn, [0, 1, 0]))
      const b2 = vNorm(vCross(pn, b1))
      const segs = 16, rIn = 0.022, rOut = 0.032
      for (let k = 0; k < segs; k++) {
        const a0 = (k / segs) * Math.PI * 2, a1 = ((k + 1) / segs) * Math.PI * 2
        const ptAt = (a, r) => [
          cx + s * (b1[0] * Math.cos(a) + b2[0] * Math.sin(a)) * r,
          cy + (b1[1] * Math.cos(a) + b2[1] * Math.sin(a)) * r,
          cz + (b1[2] * Math.cos(a) + b2[2] * Math.sin(a)) * r,
        ]
        const q0 = ptAt(a0, rIn), q1 = ptAt(a0, rOut), q2 = ptAt(a1, rOut), q3 = ptAt(a1, rIn)
        if (s > 0) chrome.addQuad(q0, q1, q2, q3)
        else chrome.addQuad(q0, q3, q2, q1)
      }
    }
  }

  // -----------------------------------------------------------------------
  // E. FLUSH SURFACE-CONFORMED WIDE AP2 TWIN-OVAL LED TAILLIGHT CLUSTERS!
  //    Follows the curved wraparound rear fascia 1:1 (ZERO stuck-on boxes!)
  // -----------------------------------------------------------------------
  for (const s of [-1, 1]) {
    const tuN = 10, ttN = 5
    const basePts = [], lensPts = []
    for (let i = 0; i <= tuN; i++) {
      const a = i / tuN // 0 = inner edge toward plate, 1 = outer corner wrap!
      const u = s * lerp(0.32, 0.90, a)
      const rowB = [], rowL = []
      for (let j = 0; j <= ttN; j++) {
        const b = j / ttN
        // Tapered sporty AP2 taillight height (slightly narrower at inner edge)
        const t = lerp(lerp(0.64, 0.62, a), lerp(0.84, 0.85, a), b)
        const p = evalRearFasciaPt(u, t)
        const bulge = Math.sin(a * Math.PI) * Math.sin(b * Math.PI)
        rowB.push([p[0] + s * 0.002 * a, p[1], p[2] + 0.004])
        rowL.push([p[0] + s * 0.005 * a, p[1], p[2] + 0.011 + 0.008 * bulge])
      }
      basePts.push(rowB); lensPts.push(rowL)
    }

    for (let i = 0; i < tuN; i++) {
      for (let j = 0; j < ttN; j++) {
        const emitR = (part, pts) => {
          const p0 = pts[i][j], p1 = pts[i + 1][j], p2 = pts[i + 1][j + 1], p3 = pts[i][j + 1]
          if (s > 0) part.addQuad(p0, p1, p2, p3)
          else part.addQuad(p0, p3, p2, p1)
        }
        // Smoked dark housing frame around perimeter
        emitR(trim, basePts)
        // Outer glowing ruby-red AP2 LED housing + crisp inner white reverse inset + outer amber bar!
        const isRev = i >= 1 && i <= 2 && j >= 1 && j <= 2
        const isAmb = i >= tuN - 2 && j >= 1 && j <= ttN - 2
        const isRed = i >= 1 && i <= tuN - 2 && j >= 1 && j <= ttN - 2
        if (isRev) emitR(lightRev, lensPts)
        else if (isAmb) emitR(lightAmber, lensPts)
        else if (isRed) emitR(lightTail, lensPts)
        else emitR(glassClear, lensPts)
      }
    }
    // Signature AP2 twin chrome bezel accent rings gleaming inside each taillight cluster!
    for (const aPos of [0.34, 0.64]) {
      const u = s * lerp(0.32, 0.90, aPos)
      const p = evalRearFasciaPt(u, 0.735)
      addTorus(chrome, p[0], p[1], p[2] + 0.016, 0.044, 0.0055, 20, 8, 'z')
    }
  }

  // -----------------------------------------------------------------------
  // F. FLUSH SIDE BADGES, SIDEMARKERS, DOOR HANDLES & TEARDROP AERO MIRRORS
  //    (Clean studio clearcoat bodywork — zero heavy black ink door outlines!)
  // -----------------------------------------------------------------------
  for (const s of [-1, 1]) {
    // Sleek flush S2000 front fender chrome badge + amber sidemarker conformed directly to flank!
    emitConformedPatch(chrome, s, [-0.84, -0.68], [0.555, 0.585], 0.004)
    emitConformedPatch(lightAmber, s, [-0.94, -0.87], [0.475, 0.505], 0.004)

    // Sculpted flush door handle recessed cleanly on door flank
    const hp = evalHalfSkin(0.42, 0.61)
    trim.addBox(s * (hp[0] - 0.001), hp[1], hp[2], 0.012, 0.032, 0.145)
    paint.addBeveledBox(s * (hp[0] + 0.012), hp[1] + 0.001, hp[2], 0.018, 0.022, 0.14, 0.006)

    // Sculpted teardrop AP2 aero side mirrors mounted cleanly on door shoulder
    const mp = evalHalfSkin(-0.34, 0.70)
    trim.addBeveledBox(s * (mp[0] + 0.03), mp[1] + 0.012, mp[2] + 0.01, 0.08, 0.024, 0.048, 0.005, 0, s * 0.2, s * 0.28)
    paint.addBeveledBox(s * (mp[0] + 0.10), mp[1] + 0.036, mp[2] + 0.028, 0.145, 0.082, 0.08, 0.024, 0, -s * 0.18, 0)
    chrome.addBox(s * (mp[0] + 0.102), mp[1] + 0.035, mp[2] + 0.068, 0.115, 0.06, 0.006, 0, -s * 0.18, 0)
  }

  // -----------------------------------------------------------------------
  // G. SOFTLY ROUNDED CONTINUOUS U-LOOP WINDSHIELD + OPEN-TOP AP2 COCKPIT TUB!
  // -----------------------------------------------------------------------
  const wsBotW = 0.72, wsTopW = 0.61
  const wsBotY = 0.83, wsTopY = 1.265
  const wsBotZ = cowlZ + 0.02, wsTopZ = 0.05

  // Build curved windshield glass with softly rounded top corners!
  const wCols = 16, wRows = 6
  const wsGrid = []
  for (let r = 0; r <= wRows; r++) {
    const v = r / wRows
    // Soft corner rounding along top 20% of windshield width
    const cornerTuck = Math.pow(smoothstep(0.75, 1.0, v), 1.8) * 0.045
    const hw = lerp(wsBotW, wsTopW, v) - cornerTuck
    const row = []
    for (let c = 0; c <= wCols; c++) {
      const u = lerp(-1, 1, c / wCols)
      const x = u * hw
      const zCurve = u * u * lerp(0.085, 0.052, v)
      const yCurve = (1 - u * u) * 0.022
      row.push([x, lerp(wsBotY, wsTopY, v) + yCurve, lerp(wsBotZ, wsTopZ, v) + zCurve])
    }
    wsGrid.push(row)
  }
  for (let r = 0; r < wRows; r++) {
    for (let c = 0; c < wCols; c++) {
      // Inner black frit border on outermost ring, sleek tinted glass inside
      const isFrit = r === 0 || r === wRows - 1 || c === 0 || c === wCols - 1
      const target = isFrit ? trim : glass
      target.addQuad(wsGrid[r][c], wsGrid[r][c + 1], wsGrid[r + 1][c + 1], wsGrid[r + 1][c])
    }
  }

  // Single continuous smoothly-rounded U-arch perimeter frame sweeping:
  // left A-pillar -> smooth rounded top-left corner -> arched header -> smooth top-right corner -> right A-pillar!
  const uPath = []
  // Left A-pillar bottom -> near top
  for (let i = 0; i <= 6; i++) {
    const t = i / 6 * 0.88
    const hw = lerp(wsBotW, wsTopW, t) + 0.018
    uPath.push([-hw, lerp(wsBotY, wsTopY, t), lerp(wsBotZ, wsTopZ, t) + lerp(0.085, 0.052, t)])
  }
  // Smooth top-left rounded corner -> arched header -> smooth top-right rounded corner
  const topSteps = 18
  for (let i = 0; i <= topSteps; i++) {
    const a = i / topSteps // 0 = left corner, 0.5 = center, 1 = right corner
    const u = lerp(-1, 1, a)
    const au = Math.abs(u)
    // Rounded shoulder drop at outer 18% of header so corners are softly curved, NEVER sharp 90°!
    const roundDrop = Math.pow(smoothstep(0.76, 1.0, au), 2.0) * 0.058
    const hw = wsTopW + 0.018
    const x = u * hw
    const y = wsTopY + (1 - u * u) * 0.024 - roundDrop
    const z = wsTopZ + u * u * 0.055 - roundDrop * 0.85
    uPath.push([x, y, z])
  }
  // Right A-pillar near top -> bottom
  for (let i = 6; i >= 0; i--) {
    const t = i / 6 * 0.88
    const hw = lerp(wsBotW, wsTopW, t) + 0.018
    uPath.push([hw, lerp(wsBotY, wsTopY, t), lerp(wsBotZ, wsTopZ, t) + lerp(0.085, 0.052, t)])
  }

  // Sweep smooth 8-sided elliptical automotive A-pillar tube along uPath!
  const frameRings = []
  for (let i = 0; i < uPath.length; i++) {
    const prev = uPath[Math.max(0, i - 1)]
    const next = uPath[Math.min(uPath.length - 1, i + 1)]
    const tang = vNorm(vSub(next, prev))
    const refUp = Math.abs(tang[2]) < 0.85 ? [0, 0, 1] : [0, 1, 0]
    const b1 = vNorm(vCross(tang, refUp))
    const b2 = vNorm(vCross(tang, b1))
    const ring = []
    for (let k = 0; k < 8; k++) {
      const ang = (k / 8) * Math.PI * 2
      const r1 = 0.023 * Math.cos(ang), r2 = 0.025 * Math.sin(ang)
      ring.push([
        uPath[i][0] + b1[0] * r1 + b2[0] * r2,
        uPath[i][1] + b1[1] * r1 + b2[1] * r2,
        uPath[i][2] + b1[2] * r1 + b2[2] * r2,
      ])
    }
    frameRings.push(ring)
  }
  paint.addLoft(frameRings, true, true, true)

  // Black cowl grille panel & realistic dual wipers at base of windshield + rear-view mirror
  trim.addBeveledBox(0, wsBotY + 0.005, cowlZ + 0.01, 1.38, 0.028, 0.14, 0.008)
  trim.addBox(-0.24, wsBotY + 0.024, cowlZ + 0.01, 0.44, 0.012, 0.022, 0, 0.08, 0)
  trim.addBox( 0.22, wsBotY + 0.024, cowlZ + 0.02, 0.42, 0.012, 0.022, 0, 0.11, 0)
  trim.addBeveledBox(0, wsTopY - 0.068, wsTopZ + 0.02, 0.155, 0.042, 0.024, 0.008)

  // Open-top AP2 cabin tub (deep charcoal leather interior + center tunnel + seats + roll hoops!)
  const floorY = 0.28
  const midCabZ = (cowlZ + cabinRearZ) * 0.5
  const cabLen = cabinRearZ - cowlZ
  interior.addBox(0, floorY, midCabZ, 1.32, 0.06, cabLen + 0.08)
  interior.addBeveledBox(0, floorY + 0.19, midCabZ - 0.02, 0.25, 0.30, cabLen * 0.94, 0.032)
  // Inner door cards + dark bulkhead wall closing the cabin cleanly
  for (const s of [-1, 1]) {
    interior.addBeveledBox(s * 0.64, 0.56, midCabZ, 0.09, 0.54, cabLen, 0.02)
  }
  interior.addBox(0, 0.56, cabinRearZ + 0.02, 1.34, 0.56, 0.08)
  interior.addBox(0, 0.56, cowlZ - 0.02, 1.34, 0.56, 0.08)

  // Sculpted AP2 Dashboard + iconic driver digital gauge pod + 3-spoke leather steering wheel + aluminum shifter!
  interior.addBeveledBox(0, 0.74, cowlZ + 0.16, 1.30, 0.24, 0.36, 0.042)
  trim.addBeveledBox(-0.355, 0.84, cowlZ + 0.20, 0.34, 0.11, 0.24, 0.028)
  addTorus(trim, -0.355, 0.77, cowlZ + 0.42, 0.165, 0.017, 22, 10, 'z')
  trim.addCylinder(-0.355, 0.77, cowlZ + 0.37, 0.048, 0.042, 0.08, 14, 'z')
  chrome.addCylinder(0, floorY + 0.38, cowlZ + 0.44, 0.021, 0.017, 0.085, 14, 'y')

  // Twin bolstered charcoal leather S2000 sport bucket seats + twin tubular roll hoops + clear wind deflector!
  const seatZ = cabinRearZ - 0.34
  for (const s of [-1, 1]) {
    const sx = s * 0.34
    interior.addBeveledBox(sx, floorY + 0.12, seatZ - 0.14, 0.46, 0.11, 0.44, 0.036)
    for (const bs of [-1, 1]) {
      interior.addBeveledBox(sx + bs * 0.21, floorY + 0.18, seatZ - 0.14, 0.08, 0.12, 0.42, 0.028)
      interior.addBeveledBox(sx + bs * 0.20, floorY + 0.45, seatZ + 0.04, 0.082, 0.46, 0.14, 0.03, -0.24, 0, 0)
    }
    interior.addBeveledBox(sx, floorY + 0.46, seatZ + 0.09, 0.43, 0.56, 0.11, 0.04, -0.24, 0, 0)
    interior.addBeveledBox(sx, 0.96, seatZ + 0.17, 0.24, 0.23, 0.095, 0.038, -0.18, 0, 0)

    // Iconic S2000 twin tubular roll hoops directly behind the headrests!
    const hz = cabinRearZ - 0.02
    const hy = 0.87
    const hoopR = 0.155
    const hPts = []
    for (let i = 0; i <= 16; i++) {
      const a = lerp(0, Math.PI, i / 16)
      hPts.push([sx + Math.cos(a) * hoopR, hy + Math.sin(a) * (hoopR * 1.15), hz])
    }
    const hRings = []
    for (let i = 0; i < hPts.length; i++) {
      const prev = hPts[Math.max(0, i - 1)], next = hPts[Math.min(hPts.length - 1, i + 1)]
      const tang = vNorm(vSub(next, prev))
      const fwd = [0, 0, 1], nrm = vNorm(vCross(tang, fwd))
      const ring = []
      for (let k = 0; k < 10; k++) {
        const ang = (k / 10) * Math.PI * 2
        const ct = Math.cos(ang) * 0.022, st = Math.sin(ang) * 0.022
        ring.push([hPts[i][0] + nrm[0] * ct + fwd[0] * st, hPts[i][1] + nrm[1] * ct + fwd[1] * st, hPts[i][2] + nrm[2] * ct + fwd[2] * st])
      }
      hRings.push(ring)
    }
    trim.addLoft(hRings, true, true, true)
  }
  // Clear polycarbonate wind deflector nestled cleanly between the twin roll hoops!
  glassClear.addBeveledBox(0, 0.99, cabinRearZ - 0.02, 0.30, 0.135, 0.01, 0.004)
  trim.addBeveledBox(0, 0.91, cabinRearZ - 0.02, 0.34, 0.032, 0.032, 0.008)

  // -----------------------------------------------------------------------
  // H. FORGED AP2 V2 10-SPOKE ALLOYS + DRILLED ROTORS + RED HONDA CALIPERS!
  // -----------------------------------------------------------------------
  const wheelNodes = buildWheelNodes(SPEC, {
    design: 'multi10',
    rimRatio: 0.69,
    widthFront: 0.215,
    widthRear: 0.245,
    dish: 0.036,
  })

  const packed = packGlb([body, ...wheelNodes])
  let tris = 0
  for (const p of body.parts.values()) tris += p.tris.length
  return { glb: packed.glb, tris }
}
