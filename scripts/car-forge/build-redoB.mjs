// Wave 5 Batch Redo-B Car Forge — upgrades 5 original legacy procedural spline cars
// to showroom 1:1 GLBs + bespoke interactive 3D cockpits (`@wave2-builder` owned):
//   1. `tundra` — 2020 Toyota Tundra CrewMax (CC-BY-4.0 Objaverse `toyota-tundra-2017` by David_Holiday)
//   2. `etron`  — 2019 Audi e-tron SUV       (CC-BY-4.0 Objaverse `audi-etron-2020` by lplp32)
//   3. `135i`   — 2011 BMW 135i Convertible  (CC0-1.0 Catmull-Clark Subdivided Studio E88 Open-Top)
//   4. `z3m`    — 2002 BMW Z3 M Coupe (S54)  (CC0-1.0 Catmull-Clark Subdivided Studio "Clownshoe")
//   5. `z3m99`  — 1999 BMW Z3 M Coupe (S52)  (CC0-1.0 Catmull-Clark Subdivided Studio "Clownshoe" '99)
//
// Usage:
//   node scripts/car-forge/build-redoB.mjs              # Build all 5 Redo-B cars
//   node scripts/car-forge/build-redoB.mjs z3m 135i     # Build specific car ID(s)

import { existsSync, mkdirSync, readdirSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SceneNodeBuilder, packGlb } from './glb-writer.mjs'
import { buildCockpitScene } from './cockpit-builder.mjs'
import { buildWheelNodes } from './wheels.mjs'
import { SubdivMesh, addAeroMirror, addDoorHandle, addTorusRing } from './subdiv-sculpt.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(__dirname, '../..')
const RAW_ROOT = join(REPO_ROOT, 'data/raw-cars')
const OUT_ROOT = join(REPO_ROOT, 'public/models/cars')

const OPT_TOOLS_CANDIDATES = [
  '/Users/dbronnik/.gemini/antigravity/brain/c304017a-74c7-4132-bfde-e4e072d08c8a/scratch/opt-tools/node_modules',
  resolve(REPO_ROOT, 'node_modules'),
]
const OPT_TOOLS = OPT_TOOLS_CANDIDATES.find((p) => existsSync(join(p, '@gltf-transform/core')))
if (!OPT_TOOLS) throw new Error('Missing @gltf-transform/core in opt-tools or repo node_modules')

const req = createRequire(join(OPT_TOOLS, 'package.json'))
const { Document, NodeIO, getBounds } = req('@gltf-transform/core')
const { ALL_EXTENSIONS } = req('@gltf-transform/extensions')
const { dedup, meshopt, prune, quantize, simplify, weld } = req('@gltf-transform/functions')
const { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } = req('meshoptimizer')

const WHEEL_SLOTS = new Set(['tire', 'rim', 'brake_disc'])
const PROTECTED_SLOTS = new Set(['paint', 'paint_secondary', 'glass', 'light_head', 'light_tail', 'light_amber'])

const SLOT_MATERIALS = {
  paint: { baseColorFactor: [0.85, 0.85, 0.85, 1], metallicFactor: 0.72, roughnessFactor: 0.22 },
  paint_secondary: { baseColorFactor: [0.14, 0.15, 0.17, 1], metallicFactor: 0.35, roughnessFactor: 0.38 },
  glass: { baseColorFactor: [0.06, 0.08, 0.11, 0.56], metallicFactor: 0.1, roughnessFactor: 0.06, alphaMode: 'BLEND' },
  chrome: { baseColorFactor: [0.92, 0.94, 0.96, 1], metallicFactor: 1.0, roughnessFactor: 0.12 },
  trim: { baseColorFactor: [0.09, 0.095, 0.105, 1], metallicFactor: 0.15, roughnessFactor: 0.62 },
  interior: { baseColorFactor: [0.08, 0.08, 0.09, 1], metallicFactor: 0.05, roughnessFactor: 0.78 },
  tire: { baseColorFactor: [0.05, 0.052, 0.055, 1], metallicFactor: 0.0, roughnessFactor: 0.86 },
  rim: { baseColorFactor: [0.76, 0.78, 0.82, 1], metallicFactor: 0.92, roughnessFactor: 0.2 },
  brake_disc: { baseColorFactor: [0.45, 0.46, 0.48, 1], metallicFactor: 0.85, roughnessFactor: 0.38 },
  caliper: { baseColorFactor: [0.78, 0.11, 0.11, 1], metallicFactor: 0.45, roughnessFactor: 0.32 },
  light_head: { baseColorFactor: [0.98, 0.99, 1.0, 1], metallicFactor: 0.1, roughnessFactor: 0.08, emissiveFactor: [0.9, 0.94, 1.0] },
  light_tail: { baseColorFactor: [0.88, 0.08, 0.08, 1], metallicFactor: 0.1, roughnessFactor: 0.14, emissiveFactor: [0.78, 0.06, 0.05] },
  light_amber: { baseColorFactor: [0.95, 0.55, 0.06, 1], metallicFactor: 0.1, roughnessFactor: 0.18, emissiveFactor: [0.8, 0.42, 0.04] },
  exhaust: { baseColorFactor: [0.68, 0.70, 0.74, 1], metallicFactor: 0.95, roughnessFactor: 0.22 },
  undercarriage: { baseColorFactor: [0.05, 0.05, 0.06, 1], metallicFactor: 0.1, roughnessFactor: 0.9 },
}

function defaultClassify(matName) {
  const n = (matName || '').toLowerCase()
  if (/calip|brembo|pinza/.test(n)) return 'caliper'
  if (/brake|rotor|disc|cakram|freio/.test(n)) return 'brake_disc'
  if (/tire|tyre|rubber_t|pneu|gomma|tread/.test(n)) return 'tire'
  if (/rim|wheel|alloy|velg|spoke|hubcap|roda/.test(n)) return 'rim'
  if (/tail|rear.*light|rear.*lamp|stop|brake.*light|red.*glass|redlamp|lanterna/.test(n)) return 'light_tail'
  if (/turn|signal|indicator|amber|orange|blink|laranja/.test(n)) return 'light_amber'
  if (/head.*light|head.*lamp|lamp|led|drl|fog|beam|farol|faro|fara|light|lite/.test(n)) return 'light_head'
  if (/glass|window|windsh|vitre|vidro|vetro|glaze|trans/.test(n)) return 'glass'
  if (/exhaust|exhuast|muffler|tailpipe|pipe/.test(n)) return 'exhaust'
  if (/chrome|cromado|alum|steel|mirror|badge|logo|emblem|silver|metal/.test(n)) return 'chrome'
  if (/interior|seat|dash|carpet|leather|fabric|cabin|steering|wood|salon|cockpit/.test(n)) return 'interior'
  if (/under|chassis|floor|bottom/.test(n)) return 'undercarriage'
  if (/paint|pintura|body|carpaint|carros|lacquer|coat|varnish|primary/.test(n)) return 'paint'
  return 'trim'
}

function buildNormalMatrix3(m) {
  const a00 = m[0], a01 = m[4], a02 = m[8]
  const a10 = m[1], a11 = m[5], a12 = m[9]
  const a20 = m[2], a21 = m[6], a22 = m[10]
  const c00 = a11 * a22 - a12 * a21
  const c01 = -(a10 * a22 - a12 * a20)
  const c02 = a10 * a21 - a11 * a20
  const c10 = -(a01 * a22 - a02 * a21)
  const c11 = a00 * a22 - a02 * a20
  const c12 = -(a00 * a21 - a01 * a20)
  const c20 = a01 * a12 - a02 * a11
  const c21 = -(a00 * a12 - a02 * a10)
  const c22 = a00 * a11 - a01 * a10
  const det = a00 * c00 + a01 * c01 + a02 * c02
  return { m: [c00, c01, c02, c10, c11, c12, c20, c21, c22], det }
}

function recomputeSmoothNormals(posArr, creaseDeg = 42) {
  const triCount = Math.floor(posArr.length / 9)
  const cosThresh = Math.cos((creaseDeg * Math.PI) / 180)
  const faceN = new Float32Array(triCount * 3)
  const faceArea = new Float32Array(triCount)
  const vertMap = new Map()
  const keyOf = (x, y, z) => `${Math.round(x * 2000)},${Math.round(y * 2000)},${Math.round(z * 2000)}`

  for (let t = 0; t < triCount; t++) {
    const o = t * 9
    const ax = posArr[o + 3] - posArr[o], ay = posArr[o + 4] - posArr[o + 1], az = posArr[o + 5] - posArr[o + 2]
    const bx = posArr[o + 6] - posArr[o], by = posArr[o + 7] - posArr[o + 1], bz = posArr[o + 8] - posArr[o + 2]
    const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx
    const len = Math.hypot(nx, ny, nz)
    if (len > 1e-10) {
      faceN[t * 3] = nx / len; faceN[t * 3 + 1] = ny / len; faceN[t * 3 + 2] = nz / len
      faceArea[t] = len * 0.5
    } else {
      faceN[t * 3 + 1] = 1; faceArea[t] = 0
    }
    for (let k = 0; k < 3; k++) {
      const vo = o + k * 3
      const key = keyOf(posArr[vo], posArr[vo + 1], posArr[vo + 2])
      let list = vertMap.get(key)
      if (!list) { list = []; vertMap.set(key, list) }
      list.push(t)
    }
  }

  const outN = new Float32Array(posArr.length)
  for (let t = 0; t < triCount; t++) {
    const o = t * 9
    const fnx = faceN[t * 3], fny = faceN[t * 3 + 1], fnz = faceN[t * 3 + 2]
    for (let k = 0; k < 3; k++) {
      const vo = o + k * 3
      const list = vertMap.get(keyOf(posArr[vo], posArr[vo + 1], posArr[vo + 2]))
      let sx = 0, sy = 0, sz = 0
      for (let j = 0; j < list.length; j++) {
        const nt = list[j]
        const ntx = faceN[nt * 3], nty = faceN[nt * 3 + 1], ntz = faceN[nt * 3 + 2]
        if (fnx * ntx + fny * nty + fnz * ntz >= cosThresh) {
          const w = faceArea[nt] + 1e-7
          sx += ntx * w; sy += nty * w; sz += ntz * w
        }
      }
      const l = Math.hypot(sx, sy, sz)
      if (l > 1e-8) { outN[vo] = sx / l; outN[vo + 1] = sy / l; outN[vo + 2] = sz / l }
      else { outN[vo] = fnx; outN[vo + 1] = fny; outN[vo + 2] = fnz }
    }
  }
  return outN
}

async function createForgeIO() {
  await MeshoptDecoder.ready
  await MeshoptEncoder.ready
  await MeshoptSimplifier.ready
  return new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder })
}

async function writeCompressedGlb(io, doc, outPath, normBits = 10, keepAttributes = false) {
  await doc.transform(
    dedup(),
    prune({ keepAttributes }),
    quantize({
      quantizePosition: 14,
      quantizeNormal: normBits,
      quantizeTexcoord: 12,
      quantizeColor: 8,
    }),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
  )
  mkdirSync(dirname(outPath), { recursive: true })
  await io.write(outPath, doc)
  return statSync(outPath).size
}

// =========================================================================
// PART A: BESPOKE FLUSH CATMULL-CLARK BMW STUDIO SCULPTURES (`135i`, `z3m`, `z3m99`)
// =========================================================================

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
const vSub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const vAdd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const vScale = (a, s) => [a[0] * s, a[1] * s, a[2] * s]
const vDot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const vCross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const vNorm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2])
  return l > 1e-10 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0]
}
const vLerp = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]

// Sweep an 8-point chamfered beam point-to-point along any 3D polyline `pts`.
// Zero Euler angles -> guaranteed flush pillar alignment & outward CCW winding!
function addSweptBeam(part, pts, rN, rU, outHint = [0, 1, 0]) {
  const profile = [
    [ 1.0,  0.55], [ 0.55,  1.0],
    [-0.55, 1.0],  [-1.0,  0.55],
    [-1.0, -0.55], [-0.55, -1.0],
    [ 0.55, -1.0], [ 1.0, -0.55],
  ]
  const rings = []
  for (let i = 0; i < pts.length; i++) {
    const prev = pts[Math.max(0, i - 1)]
    const next = pts[Math.min(pts.length - 1, i + 1)]
    const T = vNorm(vSub(next, prev))
    const proj = vDot(outHint, T)
    let N = vSub(outHint, vScale(T, proj))
    if (Math.hypot(N[0], N[1], N[2]) < 1e-4) {
      const fb = Math.abs(T[1]) < 0.85 ? [0, 1, 0] : [1, 0, 0]
      N = vSub(fb, vScale(T, vDot(fb, T)))
    }
    N = vNorm(N)
    const U = vNorm(vCross(T, N)) // cross(N, U) = +T -> CCW outward along +T!
    const ring = profile.map(([cn, cu]) => [
      pts[i][0] + N[0] * cn * rN + U[0] * cu * rU,
      pts[i][1] + N[1] * cn * rN + U[1] * cu * rU,
      pts[i][2] + N[2] * cn * rN + U[2] * cu * rU,
    ])
    rings.push(ring)
  }
  part.addLoft(rings, true, true, true)
}

// Emit a smooth curved quad strip along a surface grid (guaranteed outward normal via `outDir`)
function emitOrientedQuad(part, a, b, c, d, outDir) {
  const n = vCross(vSub(b, a), vSub(c, a))
  if (vDot(n, outDir) >= 0) part.addQuad(a, b, c, d)
  else part.addQuad(a, d, c, b)
}

// Build recessed matte-black wheelhouse inner tub tucked seamlessly behind the
// integrated Catmull-Clark wheel arch (ZERO detached floating paint hoops!).
function addWheelhouseTub(chassis, xSide, axleZ, halfW, tireR, clearance, sillY, wheelW) {
  const archR = tireR + clearance
  const tubR = archR - 0.008
  const tubDepth = wheelW + 0.14
  const sinMin = clamp((sillY - tireR) / tubR, -0.75, 0.2)
  const aMin = Math.asin(sinMin)
  const aMax = Math.PI - aMin
  const segs = 26

  const liner = chassis.part('undercarriage', 38)
  const xMid = xSide * (halfW * 0.94)
  const xIn = xSide * Math.max(0.22, halfW - tubDepth)

  const tubRings = []
  for (let i = 0; i <= segs; i++) {
    const a = lerp(aMin, aMax, i / segs)
    const yt = Math.max(sillY, tireR + Math.sin(a) * tubR)
    const zt = axleZ - Math.cos(a) * tubR
    tubRings.push([[xMid, yt, zt], [xIn, yt, zt]])
  }
  for (let i = 0; i < tubRings.length - 1; i++) {
    const [aOut, aIn] = tubRings[i], [bOut, bIn] = tubRings[i + 1]
    if (xSide > 0) liner.addQuad(aOut, bOut, bIn, aIn)
    else liner.addQuad(aIn, bIn, bOut, aOut)
  }
  const backCenter = [xIn, tireR + archR * 0.22, axleZ]
  for (let i = 0; i < tubRings.length - 1; i++) {
    const a = tubRings[i][1], b = tubRings[i + 1][1]
    if (xSide > 0) liner.addTri(backCenter, a, b)
    else liner.addTri(backCenter, b, a)
  }
}

// Surface-conformal Catmull-Clark BMW body shell with pure-quad 3-tier sculpted
// front/rear bumpers (ZERO center pole pinch, ZERO flat brick tail, ZERO floating arch hoops!)
function buildBmwBodyShell(chassis, cfg) {
  const {
    length, wheelbase, tireRadius,
    frontAxleZ, rearAxleZ,
    sillY, noseY, cowlY, beltY, rearDeckY,
    cowlZ, rearDeckZ,
    openTop = false,
    noseTaper = 0.80,
    rearTaper = 0.85,
    noseCurve = 0.135,
    tailCurve = 0.105,
    frontHalfW,
    rearHalfW,
    waistHalfW,
    hoodDome = 0.022,
    hoodFenderCrown = 0.028,
    archClearance = 0.036,
    wheelWidthFront = 0.225,
    wheelWidthRear = 0.255,
    subdivLevels = 2,
  } = cfg

  const halfL = length * 0.5
  const zNose = -halfL
  const zTail = halfL
  const fArchR = tireRadius + archClearance
  const rArchR = tireRadius + archClearance

  // Smooth plan-view half-width tailored to exact wheel flushness!
  const halfWidthAt = (z) => {
    const midZ = lerp(frontAxleZ, rearAxleZ, 0.48)
    let w = waistHalfW
    w += (frontHalfW - waistHalfW) * gauss(z, frontAxleZ + 0.04, fArchR * 1.45)
    w += (rearHalfW - waistHalfW) * gauss(z, rearAxleZ - 0.02, rArchR * 1.55)
    const fTaper = 1 - (1 - noseTaper) * Math.pow(smoothstep(frontAxleZ - 0.08, zNose, z), 1.55)
    const rTaper = 1 - (1 - rearTaper) * Math.pow(smoothstep(rearAxleZ + 0.08, zTail, z), 1.65)
    const extraWaist = -0.014 * gauss(z, midZ, wheelbase * 0.20)
    return w * fTaper * rTaper + extraWaist
  }

  const deckYAt = (z) => {
    if (z <= cowlZ) {
      const u = smoothstep(zNose, cowlZ, z)
      const base = lerp(noseY, cowlY, Math.pow(u, 0.74))
      const dome = hoodDome * gauss(z, lerp(zNose, cowlZ, 0.52), (cowlZ - zNose) * 0.34)
      return base + dome
    }
    if (z <= rearDeckZ) return lerp(cowlY, rearDeckY, smoothstep(cowlZ, rearDeckZ, z))
    const u = smoothstep(rearDeckZ, zTail, z)
    return lerp(rearDeckY, rearDeckY - 0.042, u * u)
  }

  const shoulderYAt = (z) => {
    const base = z <= cowlZ
      ? lerp(noseY - 0.038, beltY - 0.012, Math.pow(smoothstep(zNose, cowlZ, z), 0.70))
      : lerp(beltY - 0.012, rearDeckY - 0.010, smoothstep(cowlZ, zTail, z))
    const fCrown = hoodFenderCrown * gauss(z, frontAxleZ, fArchR * 1.12)
    const rCrown = hoodFenderCrown * 1.08 * gauss(z, rearAxleZ, rArchR * 1.25)
    return base + fCrown + rCrown
  }

  const archCutYAt = (z) => {
    let y = sillY
    if (z < frontAxleZ - fArchR) y += 0.024 * smoothstep(frontAxleZ - fArchR, zNose, z)
    if (z > rearAxleZ + rArchR) y += 0.046 * smoothstep(rearAxleZ + rArchR, zTail, z)
    for (const [az, ar] of [[frontAxleZ, fArchR], [rearAxleZ, rArchR]]) {
      const dz = Math.abs(z - az)
      if (dz < ar * 0.992) {
        const ay = tireRadius + Math.sqrt(Math.max(0, ar * ar - dz * dz))
        if (ay > y) y = ay
      }
    }
    return y
  }

  // Exact 5-tier front & rear bumper profiles (used identically by BOTH Catmull-Clark mesh AND surface trim!)
  const yLowF = archCutYAt(zNose), yShF = shoulderYAt(zNose)
  const frontTiers = [
    { y: yLowF,                   dz:  0.042 }, // r=0: chin bottom (tucked)
    { y: lerp(yLowF, yShF, 0.26), dz:  0.020 }, // r=1: recessed lower air-dam plane
    { y: lerp(yLowF, yShF, 0.50), dz: -0.016 }, // r=2: proud sculpted BMW bumper bar!
    { y: lerp(yLowF, yShF, 0.78), dz:  0.014 }, // r=3: raked shark-nose kidney & headlamp belt
    { y: yShF,                    dz:  0.068 }, // r=4: curved hood leading edge
  ]
  const yLowR = archCutYAt(zTail), yShR = shoulderYAt(zTail)
  const rearTiers = [
    { y: yLowR,                   dz: -0.052 }, // r=0: tucked lower rear diffuser valance
    { y: lerp(yLowR, yShR, 0.26), dz:  0.016 }, // r=1: proud sculpted rear bumper lower bar!
    { y: lerp(yLowR, yShR, 0.48), dz:  0.012 }, // r=2: crisp horizontal rear bumper shelf!
    { y: lerp(yLowR, yShR, 0.78), dz: -0.022 }, // r=3: clean raked taillight & license plate panel
    { y: yShR,                    dz: -0.048 }, // r=4: tapered rear trunk/deck trailing edge
  ]
  const interpTierDz = (tiers, y) => {
    if (y <= tiers[0].y) return tiers[0].dz
    for (let k = 0; k < tiers.length - 1; k++) {
      if (y <= tiers[k + 1].y) {
        const u = (y - tiers[k].y) / Math.max(1e-5, tiers[k + 1].y - tiers[k].y)
        return lerp(tiers[k].dz, tiers[k + 1].dz, u)
      }
    }
    return tiers[tiers.length - 1].dz
  }

  const noseHalfW = halfWidthAt(zNose)
  const tailHalfW = halfWidthAt(zTail)
  // Analytical surface Z matching subdivided 5x3 pure-quad front & rear bumpers!
  const noseSurfZ = (absX, y) => {
    const u = clamp(absX / Math.max(0.2, noseHalfW), 0, 1.05)
    return zNose + interpTierDz(frontTiers, y) + noseCurve * u * u
  }
  const tailSurfZ = (absX, y) => {
    const u = clamp(absX / Math.max(0.2, tailHalfW), 0, 1.05)
    return zTail + interpTierDz(rearTiers, y) - tailCurve * u * u
  }

  const zRaw = [
    zNose,
    zNose + 0.11,
    zNose + 0.25,
    frontAxleZ - fArchR - 0.12,
    frontAxleZ - fArchR,
    frontAxleZ - fArchR * 0.72,
    frontAxleZ,
    frontAxleZ + fArchR * 0.72,
    frontAxleZ + fArchR,
    frontAxleZ + fArchR + 0.14,
    cowlZ,
    lerp(cowlZ, rearAxleZ - rArchR, 0.36),
    lerp(cowlZ, rearAxleZ - rArchR, 0.72),
    rearAxleZ - rArchR - 0.12,
    rearAxleZ - rArchR,
    rearAxleZ - rArchR * 0.72,
    rearAxleZ,
    rearAxleZ + rArchR * 0.72,
    rearAxleZ + rArchR,
    rearAxleZ + rArchR + 0.12,
    zTail - 0.22,
    zTail - 0.09,
    zTail,
  ]
  const zStations = []
  for (const z of zRaw.sort((a, b) => a - b)) {
    if (!zStations.length || z - zStations[zStations.length - 1] > 0.042) zStations.push(clamp(z, zNose, zTail))
  }
  zStations[0] = zNose
  zStations[zStations.length - 1] = zTail

  // 9-column profile (`c = 0..8`) with integrated flush wheel-arch rim (`c=2`) & exact 5x3 pure-quad bumper weld!
  const bodySub = new SubdivMesh()
  const bodyRows = []
  for (let i = 0; i < zStations.length; i++) {
    const z = zStations[i]
    const w = halfWidthAt(z)
    const yDeck = deckYAt(z)
    const ySh = shoulderYAt(z)
    const yLow = archCutYAt(z)
    const isNose0 = i === 0, isNose1 = i === 1
    const isTail0 = i === zStations.length - 1, isTail1 = i === zStations.length - 2
    const inArch = yLow > sillY + 0.025 && !isNose0 && !isTail0

    const zPt = (u, tierIdx) => {
      if (isNose0) return zNose + frontTiers[tierIdx].dz + noseCurve * u * u
      if (isTail0) return zTail + rearTiers[tierIdx].dz - tailCurve * u * u
      if (isNose1) return z + noseCurve * 0.44 * u * u
      if (isTail1) return z - tailCurve * 0.44 * u * u
      return z
    }

    const y1 = lerp(yLow, ySh, 0.26)
    const y2 = lerp(yLow, ySh, 0.50)
    const y3 = lerp(yLow, ySh, 0.78)
    const archBlend = (!isNose0 && !isTail0) ? smoothstep(0.005, 0.085, yLow - sillY) : 0
    const wArchRim = lerp(w * 0.905, w * 0.992, archBlend)
    const wLower = w * 0.992
    const wCrease = w * 1.014
    const wUpper = w * 0.990
    const wShoulder = w * 0.935
    const wHoodMid = w * 0.48

    const inOpenCabin = openTop && z > cowlZ + 0.08 && z < rearDeckZ - 0.08
    const yCenterTop = inOpenCabin ? Math.min(yDeck - 0.04, beltY - 0.04) : yDeck
    const wInnerRim = inOpenCabin ? w * 0.78 : wHoodMid

    bodyRows.push([
      [0,                Math.min(yLow, sillY + 0.015), zPt(0, 0)],          // c=0: underside centerline
      [wArchRim * 0.52,  inArch ? yLow + 0.004 : yLow,  zPt(0.50, 0)],       // c=1: underside mid / arch inner return
      [wArchRim,         yLow,                          zPt(0.84, 0)],       // c=2: sill / flush integrated wheel-arch rim!
      [wLower,           y1,                            zPt(0.96, 1)],       // c=3: lower flank (air-dam / bumper lower)
      [wCrease,          y2,                            zPt(1.00, 2)],       // c=4: bumper bar crest / side character crease!
      [wUpper,           y3,                            zPt(0.97, 3)],       // c=5: upper flank (lamp & kidney / taillight belt)
      [wShoulder,        ySh,                           zPt(0.88, 4)],       // c=6: fender shoulder crest
      [wInnerRim,        inOpenCabin ? ySh - 0.014 : lerp(ySh, yCenterTop, 0.76), zPt(0.48, 4)], // c=7: hood crease / cabin lip
      [inOpenCabin ? wInnerRim * 0.92 : 0, inOpenCabin ? sillY + 0.14 : yCenterTop, zPt(0, 4)],  // c=8: centerline top / cabin inner wall
    ])
  }

  bodySub.addGrid(bodyRows, {
    mirrorX: true,
    mat: (r, c) => {
      if (c <= 1) return 'undercarriage'
      if (openTop && c === 7) {
        const zMid = 0.5 * (zStations[r] + zStations[r + 1])
        if (zMid > cowlZ + 0.06 && zMid < rearDeckZ - 0.06) return 'interior'
      }
      return 'paint'
    },
    colCreases: { 2: 2.0, 4: 1.10, 6: 0.85 },
    rowCreases: { 0: 1.15, [zStations.length - 1]: 1.25 },
    borderCrease: 2.0,
    flipWinding: true,
  })

  // PURE-QUAD 5x3 Sculpted Front & Rear Bumper Endcaps (ZERO center pole, ZERO diamond crease, 1:1 edge weld!)
  const closePureQuadBumper = (rowIdx, isRear) => {
    const row = bodyRows[rowIdx]
    const tiers = isRear ? rearTiers : frontTiers
    const baseZ = isRear ? zTail : zNose
    const curve = isRear ? -tailCurve : noseCurve
    const hw = isRear ? tailHalfW : noseHalfW
    const ptAt = (x, y, tierIdx) => {
      const u = clamp(x / Math.max(0.2, hw), 0, 1.05)
      return [x, y, baseZ + tiers[tierIdx].dz + curve * u * u]
    }
    const grid = [
      [row[0], row[1], row[2]],                                             // r=0: bottom chin/valance (EXACT weld!)
      [ptAt(0, row[3][1], 1), ptAt(row[3][0] * 0.50, row[3][1], 1), row[3]], // r=1: air dam / rear bumper lower bar
      [ptAt(0, row[4][1], 2), ptAt(row[4][0] * 0.50, row[4][1], 2), row[4]], // r=2: proud sculpted bumper bar / shelf!
      [ptAt(0, row[5][1], 3), ptAt(row[5][0] * 0.50, row[5][1], 3), row[5]], // r=3: kidney+headlamp / taillight+plate belt
      [row[8], row[7], row[6]],                                             // r=4: top hood/deck edge (EXACT weld!)
    ]
    bodySub.addGrid(grid, {
      mirrorX: true,
      mat: 'paint',
      rowCreases: { 0: 1.4, 2: 0.9, 4: 1.1 },
      flipWinding: isRear, // false -> -Z outward (front), true -> +Z outward (rear)!
    })
  }
  closePureQuadBumper(0, false)
  closePureQuadBumper(zStations.length - 1, true)

  bodySub.subdivide(subdivLevels).emitToScene(chassis, { creaseDeg: 44 })

  // Recessed dark wheelhouse tubs tucked cleanly behind the integrated Catmull-Clark wheel arches!
  for (const s of [-1, 1]) {
    addWheelhouseTub(chassis, s, frontAxleZ, halfWidthAt(frontAxleZ), tireRadius, archClearance, sillY, wheelWidthFront)
    addWheelhouseTub(chassis, s, rearAxleZ, halfWidthAt(rearAxleZ), tireRadius, archClearance, sillY, wheelWidthRear)
  }

  return { halfWidthAt, shoulderYAt, deckYAt, noseSurfZ, tailSurfZ, zNose, zTail }
}

// Flush surface-conformal BMW Twin-Kidney Grille + Recessed Curved Bumper Intakes!
function addFlushBmwFrontFascia(chassis, surf, {
  sillY, noseY, halfW,
  kidneyCenterY, kidneyH = 0.112, kidneyInnerX = 0.032, kidneyOuterX = 0.295,
  chromeSlats = false,
  bumperCenterW = 0.62,
  sideDuckInX = 0.40,
  sideDuckOutX = 0.67,
  damY, damH = 0.105,
}) {
  const chrome = chassis.part('chrome', 42)
  const trim = chassis.part('trim', 30)
  const dark = chassis.part('undercarriage', 28)

  // A. Sculpted curved BMW Twin-Kidney Grilles proudly hugging noseSurfZ(x, y)!
  for (const s of [-1, 1]) {
    const segs = 16
    const rx = (kidneyOuterX - kidneyInnerX) * 0.5
    const ry = kidneyH * 0.5
    const cx = (kidneyInnerX + kidneyOuterX) * 0.5
    const cy = kidneyCenterY

    const rimPts = []
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2
      const ca = Math.cos(a), sa = Math.sin(a)
      const sx = Math.sign(ca) * Math.pow(Math.abs(ca), 0.60)
      const sy = Math.sign(sa) * Math.pow(Math.abs(sa), 0.60)
      const xAbs = cx + sx * rx
      const y = cy + sy * ry
      rimPts.push([s * xAbs, y, surf.noseSurfZ(xAbs, y) - 0.018])
    }
    addSweptBeam(chrome, rimPts, 0.009, 0.011, [0, 0, -1])

    const bCols = 5, bRows = 3
    const bGrid = []
    for (let r = 0; r <= bRows; r++) {
      const rv = lerp(-0.84, 0.84, r / bRows)
      const row = []
      for (let c = 0; c <= bCols; c++) {
        const cu = lerp(-0.86, 0.86, c / bCols)
        const xAbs = cx + cu * rx
        const y = cy + rv * ry
        row.push([s * xAbs, y, surf.noseSurfZ(xAbs, y) - 0.011])
      }
      bGrid.push(row)
    }
    for (let r = 0; r < bRows; r++) {
      for (let c = 0; c < bCols; c++) {
        emitOrientedQuad(dark, bGrid[r][c], bGrid[r][c + 1], bGrid[r + 1][c + 1], bGrid[r + 1][c], [0, 0, -1])
      }
    }

    const slatPart = chromeSlats ? chrome : trim
    for (let k = -3; k <= 3; k++) {
      const xAbs = cx + (k / 3.8) * rx * 0.86
      const zSlat = surf.noseSurfZ(xAbs, cy) - 0.020
      slatPart.addBox(s * xAbs, cy, zSlat, 0.007, kidneyH * 0.78, 0.009)
    }
  }

  // Flush BMW roundel medallion on nose hood crest above kidneys
  const zEmblem = surf.zNose + 0.135
  chrome.addCylinder(0, surf.deckYAt(zEmblem) + 0.006, zEmblem, 0.032, 0.032, 0.008, 18, 'y')

  // B. Flush Curved Lower Front Bumper Air Dam + Side Brake Ducts (100% crisp on noseSurfZ!)
  const emitCurvedRecess = (x0, x1, yBot, yTop, zPush, targetPart) => {
    const segs = 8
    const botPts = [], topPts = []
    for (let i = 0; i <= segs; i++) {
      const x = lerp(x0, x1, i / segs)
      botPts.push([x, yBot, surf.noseSurfZ(Math.abs(x), yBot) + zPush])
      topPts.push([x, yTop, surf.noseSurfZ(Math.abs(x), yTop) + zPush])
    }
    for (let i = 0; i < segs; i++) {
      emitOrientedQuad(targetPart, botPts[i], botPts[i + 1], topPts[i + 1], topPts[i], [0, 0, -1])
    }
  }
  emitCurvedRecess(-bumperCenterW * 0.5, bumperCenterW * 0.5, damY - damH * 0.5, damY + damH * 0.5, -0.018, dark)
  for (const barOff of [-0.024, 0.024]) {
    const pts = []
    for (let i = 0; i <= 6; i++) {
      const x = lerp(-bumperCenterW * 0.48, bumperCenterW * 0.48, i / 6)
      pts.push([x, damY + barOff, surf.noseSurfZ(Math.abs(x), damY + barOff) - 0.021])
    }
    addSweptBeam(trim, pts, 0.006, 0.006, [0, 0, -1])
  }
  for (const s of [-1, 1]) {
    const xA = s * sideDuckInX, xB = s * sideDuckOutX
    emitCurvedRecess(Math.min(xA, xB), Math.max(xA, xB), damY - damH * 0.38, damY + damH * 0.40, -0.018, dark)
    const barPts = []
    for (let i = 0; i <= 4; i++) {
      const x = lerp(xA, xB, i / 4)
      barPts.push([x, damY, surf.noseSurfZ(Math.abs(x), damY) - 0.021])
    }
    addSweptBeam(trim, barPts, 0.006, 0.006, [0, 0, -1])
  }
  // Sleek low front chin splitter lip cleanly under the nose
  const lipPts = []
  for (let i = 0; i <= 12; i++) {
    const x = lerp(-halfW * 0.68, halfW * 0.68, i / 12)
    lipPts.push([x, sillY + 0.024, surf.noseSurfZ(Math.abs(x), sillY + 0.024) - 0.016])
  }
  addSweptBeam(trim, lipPts, 0.009, 0.016, [0, -1, 0])
}

// Flush Surface-Conformal BMW Headlamps (tucked cleanly BELOW hood slope, ZERO sticking out!)
function addFlushBmwHeadlamp(chassis, surf, xSide, {
  xIn, xOut, yBotIn, yTopIn, yBotOut, yTopOut,
  angelEyes = true,
  amberCorner = true,
}) {
  const s = xSide
  const trim = chassis.part('trim', 32)
  const chrome = chassis.part('chrome', 46)
  const light = chassis.part('light_head', 44)
  const cornerPart = chassis.part(amberCorner ? 'light_amber' : 'light_reverse', 40)
  const lens = chassis.part('glass_clear', 48)

  const cols = 6, rows = 3
  const surfPt = (u, v, zOff = 0) => {
    const xAbs = lerp(xIn, xOut, u)
    const yBot = lerp(yBotIn, yBotOut, u)
    const yTop = lerp(yTopIn, yTopOut, u)
    const pinch = 1 - 0.20 * Math.pow(2 * u - 1, 4)
    const yMid = 0.5 * (yBot + yTop)
    const y = yMid + (v - 0.5) * (yTop - yBot) * pinch
    return [s * xAbs, y, surf.noseSurfZ(xAbs, y) + zOff]
  }

  const backGrid = [], glassGrid = []
  for (let r = 0; r <= rows; r++) {
    const v = r / rows
    const bRow = [], gRow = []
    for (let c = 0; c <= cols; c++) {
      const u = c / cols
      bRow.push(surfPt(u, v, -0.014))
      gRow.push(surfPt(u, v, -0.024))
    }
    backGrid.push(bRow)
    glassGrid.push(gRow)
  }
  const outVec = [s * 0.35, 0.16, -0.92]
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      emitOrientedQuad(trim, backGrid[r][c], backGrid[r][c + 1], backGrid[r + 1][c + 1], backGrid[r + 1][c], outVec)
      emitOrientedQuad(lens, glassGrid[r][c], glassGrid[r][c + 1], glassGrid[r + 1][c + 1], glassGrid[r + 1][c], outVec)
    }
  }
  const rim = []
  for (let c = 0; c <= cols; c++) rim.push(surfPt(c / cols, 0, -0.017))
  for (let r = 1; r <= rows; r++) rim.push(surfPt(1, r / rows, -0.017))
  for (let c = cols - 1; c >= 0; c--) rim.push(surfPt(c / cols, 1, -0.017))
  for (let r = rows - 1; r >= 0; r--) rim.push(surfPt(0, r / rows, -0.017))
  addSweptBeam(trim, rim, 0.0055, 0.0065, outVec)

  for (const u of [0.27, 0.61]) {
    const p = surfPt(u, 0.50, -0.019)
    const h = lerp(yTopIn - yBotIn, yTopOut - yBotOut, u)
    const r = Math.min(h * 0.32, 0.032)
    chrome.addCylinder(p[0], p[1], p[2] + 0.003, r * 1.18, r * 0.92, 0.014, 18, 'z')
    light.addCylinder(p[0], p[1], p[2] - 0.002, r * 0.78, r * 0.70, 0.010, 18, 'z')
    if (angelEyes) {
      addTorusRing(light, p[0], p[1], p[2] - 0.004, r * 1.00, 0.005, 20, 8, 'z')
    }
  }

  const c0 = surfPt(0.79, 0.24, -0.019)
  const c1 = surfPt(0.95, 0.28, -0.019)
  const c2 = surfPt(0.95, 0.74, -0.019)
  const c3 = surfPt(0.79, 0.76, -0.019)
  emitOrientedQuad(cornerPart, c0, c1, c2, c3, outVec)
}

// Flush Wraparound BMW Taillights (100% crisp & proud on the raked rear panel, ZERO buried corners!)
function addFlushBmwTaillamp(chassis, surf, xSide, {
  xIn, xOut, yBot, yTop,
  style = 'bmw-L', // 'bmw-L' (135i) | 'z3m-clear' ('02 S54) | 'z3m-amber' ('99 S52)
}) {
  const s = xSide
  const trim = chassis.part('trim', 30)
  const tail = chassis.part('light_tail', 42)
  const rev = chassis.part('light_reverse', 38)
  const amb = chassis.part('light_amber', 38)

  const pt = (u, v, zOff = 0) => {
    const xAbs = lerp(xIn, xOut, u)
    const y = lerp(yBot, yTop, v)
    return [s * xAbs, y, surf.tailSurfZ(xAbs, y) + zOff]
  }
  const outVec = [s * 0.30, 0.08, 0.95]

  const emitPatch = (part, u0, u1, v0, v1, zOff, segs = 5) => {
    for (let i = 0; i < segs; i++) {
      const a = lerp(u0, u1, i / segs), b = lerp(u0, u1, (i + 1) / segs)
      emitOrientedQuad(part, pt(a, v0, zOff), pt(b, v0, zOff), pt(b, v1, zOff), pt(a, v1, zOff), outVec)
    }
  }

  emitPatch(trim, 0, 1, 0, 1, 0.016, 6)
  const rim = []
  for (let i = 0; i <= 6; i++) rim.push(pt(i / 6, 0, 0.019))
  for (let i = 1; i <= 3; i++) rim.push(pt(1, i / 3, 0.019))
  for (let i = 5; i >= 0; i--) rim.push(pt(i / 6, 1, 0.019))
  for (let i = 2; i >= 0; i--) rim.push(pt(0, i / 3, 0.019))
  addSweptBeam(trim, rim, 0.005, 0.006, outVec)

  if (style === 'bmw-L') {
    emitPatch(tail, 0.04, 0.96, 0.08, 0.56, 0.022, 6)
    emitPatch(tail, 0.58, 0.96, 0.54, 0.92, 0.022, 3)
    emitPatch(rev,  0.06, 0.54, 0.58, 0.88, 0.022, 3)
  } else {
    emitPatch(tail, 0.04, 0.96, 0.08, 0.54, 0.022, 6)
    emitPatch(rev,  0.04, 0.48, 0.56, 0.92, 0.022, 3)
    emitPatch(style === 'z3m-clear' ? rev : amb, 0.50, 0.96, 0.56, 0.92, 0.022, 3)
  }
}

// -------------------------------------------------------------------------
// 1. 2011 BMW 135i Convertible (E88) — Open-Top 4-Seat Sports Convertible
// -------------------------------------------------------------------------
function buildBmw135iConvertibleNodes() {
  const length = 4.37
  const width = 1.75
  const height = 1.38
  const wheelbase = 2.66
  const trackFront = 1.49
  const trackRear = 1.51
  const tireRadius = 0.318
  const frontAxleZ = -1.36
  const rearAxleZ = frontAxleZ + wheelbase // +1.30
  const wheelWidthFront = 0.225
  const wheelWidthRear = 0.245

  const cfg = {
    length, width, wheelbase, tireRadius,
    frontAxleZ, rearAxleZ,
    sillY: 0.16,
    noseY: 0.58,
    cowlY: 0.87,
    beltY: 0.90,
    rearDeckY: 0.91,
    cowlZ: -0.66,
    rearDeckZ: 1.24,
    openTop: true,
    noseTaper: 0.83,
    rearTaper: 0.87,
    noseCurve: 0.13,
    tailCurve: 0.10,
    frontHalfW: trackFront * 0.5 + wheelWidthFront * 0.5 + 0.020, // 0.878m (flush!)
    rearHalfW:  trackRear  * 0.5 + wheelWidthRear  * 0.5 + 0.018, // 0.896m (flush!)
    waistHalfW: 0.848,
    hoodDome: 0.022,
    hoodFenderCrown: 0.024,
    archClearance: 0.038,
    wheelWidthFront, wheelWidthRear,
    subdivLevels: 2,
  }

  const chassis = new SceneNodeBuilder('body_shell', [0, 0, 0])
  const surf = buildBmwBodyShell(chassis, cfg)
  const paint = chassis.part('paint', 42)
  const trim = chassis.part('trim', 34)
  const chrome = chassis.part('chrome', 46)
  const glass = chassis.part('glass', 45)
  const seatMat = chassis.part('interior', 40) // Rich Dakota Black leather (never white!)
  const exhaust = chassis.part('exhaust', 45)
  const dark = chassis.part('undercarriage', 28)

  // A. Flush BMW Front Fascia (Twin Kidneys + Curved M-Sport Tri-Intakes) & Swept Corona Angel-Eye Headlamps
  addFlushBmwFrontFascia(chassis, surf, {
    sillY: cfg.sillY, noseY: cfg.noseY, halfW: cfg.frontHalfW,
    kidneyCenterY: 0.492, kidneyH: 0.098, kidneyInnerX: 0.028, kidneyOuterX: 0.285,
    chromeSlats: false,
    bumperCenterW: 0.58, sideDuckInX: 0.38, sideDuckOutX: 0.65,
    damY: 0.285, damH: 0.096,
  })
  for (const s of [-1, 1]) {
    addFlushBmwHeadlamp(chassis, surf, s, {
      xIn: 0.34, xOut: 0.65,
      yBotIn: 0.455, yTopIn: 0.542,
      yBotOut: 0.476, yTopOut: 0.572,
      angelEyes: true,
      amberCorner: true,
    })
    addFlushBmwTaillamp(chassis, surf, s, {
      xIn: 0.36, xOut: 0.69,
      yBot: 0.655, yTop: 0.785,
      style: 'bmw-L',
    })
  }

  // B. Open-Top 4-Seat Convertible Interior Tub (Dark Dakota Leather!) + Flush Folded Soft-Top Tonneau
  const innerW = cfg.waistHalfW * 1.56
  const cabinMidZ = (cfg.cowlZ + cfg.rearDeckZ) * 0.5
  const cabinLen = cfg.rearDeckZ - cfg.cowlZ
  const floorY = cfg.sillY + 0.15
  const beltY = surf.shoulderYAt(cabinMidZ)

  seatMat.addBox(0, floorY, cabinMidZ, innerW, 0.05, cabinLen)
  seatMat.addBeveledBox(0, floorY + 0.15, cabinMidZ - 0.04, 0.22, 0.24, cabinLen * 0.88, 0.03)
  // Sculpted dark dashboard + driver twin-scoop gauge binnacle + 3-spoke sport wheel + chrome shifter
  seatMat.addBeveledBox(0, beltY - 0.08, cfg.cowlZ + 0.16, innerW * 0.96, 0.20, 0.32, 0.04)
  trim.addBeveledBox(-innerW * 0.25, beltY + 0.015, cfg.cowlZ + 0.20, 0.34, 0.09, 0.22, 0.025)
  const wx = -innerW * 0.25, wy = beltY - 0.02, wz = cfg.cowlZ + 0.40
  addTorusRing(trim, wx, wy, wz, 0.162, 0.016, 22, 10, 'z')
  trim.addCylinder(wx, wy, wz - 0.04, 0.046, 0.040, 0.08, 14, 'z')
  chrome.addCylinder(0, floorY + 0.31, cfg.cowlZ + 0.42, 0.020, 0.017, 0.08, 14, 'y')

  // Front bolstered sport bucket seats + compact E88 rear 2-seat bench
  for (const s of [-1, 1]) {
    const sx = s * (innerW * 0.26)
    // Inner door card
    seatMat.addBeveledBox(s * (innerW * 0.5 - 0.02), (floorY + beltY) * 0.5, cabinMidZ, 0.06, beltY - floorY, cabinLen * 0.94, 0.02)
    // Front sport seat (seated comfortably forward so rear bench fits cleanly!)
    const fz = 0.22
    seatMat.addBeveledBox(sx, floorY + 0.12, fz - 0.06, 0.44, 0.10, 0.42, 0.03)
    seatMat.addBeveledBox(sx, floorY + 0.40, fz + 0.16, 0.42, 0.48, 0.11, 0.036, -0.22, 0, 0)
    seatMat.addBeveledBox(sx, beltY + 0.09, fz + 0.23, 0.21, 0.16, 0.085, 0.028, -0.16, 0, 0)
    // Rear headrest + subtle low rollover protection hoop behind rear seat
    seatMat.addBeveledBox(s * 0.31, beltY + 0.05, 1.08, 0.20, 0.12, 0.08, 0.025)
    trim.addBeveledBox(s * 0.31, beltY + 0.09, 1.17, 0.17, 0.09, 0.036, 0.014)
    chrome.addBeveledBox(s * 0.31, beltY + 0.13, 1.17, 0.14, 0.018, 0.024, 0.005)
  }
  seatMat.addBeveledBox(0, floorY + 0.14, 0.84, innerW * 0.82, 0.11, 0.34, 0.03)
  seatMat.addBeveledBox(0, floorY + 0.38, 1.02, innerW * 0.82, 0.36, 0.10, 0.032, -0.20, 0, 0)

  // Folded soft-top tonneau cover & crisp chrome beltline waist molding around open cockpit!
  paint.addBeveledBox(0, cfg.rearDeckY + 0.006, 1.38, width * 0.78, 0.044, 0.30, 0.016)
  trim.addBeveledBox(0, cfg.rearDeckY + 0.018, 1.24, width * 0.72, 0.022, 0.10, 0.008)
  for (const s of [-1, 1]) {
    const waistPts = []
    for (let i = 0; i <= 8; i++) {
      const z = lerp(cfg.cowlZ + 0.02, 1.25, i / 8)
      waistPts.push([s * (surf.halfWidthAt(z) * 0.90), surf.shoulderYAt(z) + 0.012, z])
    }
    addSweptBeam(chrome, waistPts, 0.009, 0.010, [s, 0.3, 0])
  }
  const rearChromePts = []
  for (let i = 0; i <= 8; i++) {
    const x = lerp(-surf.halfWidthAt(1.25) * 0.90, surf.halfWidthAt(1.25) * 0.90, i / 8)
    rearChromePts.push([x, cfg.rearDeckY + 0.018, 1.25])
  }
  addSweptBeam(chrome, rearChromePts, 0.009, 0.010, [0, 1, 0])

  // C. Sleek Curved Raked Windshield + Point-to-Point Swept Body-Colored A-Pillars (ZERO rabbit ears!)
  const wsBotW = surf.halfWidthAt(cfg.cowlZ) * 0.865
  const wsTopW = width * 0.355
  const wsBotY = surf.shoulderYAt(cfg.cowlZ) - 0.005
  const wsTopY = height
  const wsBotZ = cfg.cowlZ
  const wsTopZ = -0.05
  const wsPt = (u, v) => {
    const hw = lerp(wsBotW, wsTopW, v)
    const x = u * hw
    const z = lerp(wsBotZ, wsTopZ, v) + (u * u) * lerp(0.095, 0.060, v)
    const y = lerp(wsBotY, wsTopY, v) + (1 - u * u) * 0.018
    return [x, y, z]
  }
  const cols = 10, rows = 4
  const wsGrid = Array.from({ length: rows + 1 }, (_, r) =>
    Array.from({ length: cols + 1 }, (_, c) => wsPt(lerp(-1, 1, c / cols), r / rows)),
  )
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      emitOrientedQuad(glass, wsGrid[r][c], wsGrid[r][c + 1], wsGrid[r + 1][c + 1], wsGrid[r + 1][c], [0, 0.55, -0.84])
    }
  }
  // Continuous softly-rounded U-shaped windshield frame (left A-pillar -> rounded corner -> header -> rounded corner -> right A-pillar!)
  const uFramePts = [
    wsPt(-1.015, 0.00), wsPt(-1.015, 0.30), wsPt(-1.015, 0.62), wsPt(-1.010, 0.88),
    wsPt(-0.975, 0.965), wsPt(-0.89, 1.00),
    wsPt(-0.55, 1.00), wsPt(0.0, 1.00), wsPt(0.55, 1.00),
    wsPt(0.89, 1.00), wsPt(0.975, 0.965),
    wsPt(1.010, 0.88), wsPt(1.015, 0.62), wsPt(1.015, 0.30), wsPt(1.015, 0.00),
  ]
  addSweptBeam(paint, uFramePts, 0.021, 0.025, [0, 0.58, -0.81])
  // Interior rearview mirror
  trim.addBeveledBox(0, wsTopY - 0.068, wsTopZ + 0.025, 0.155, 0.042, 0.022, 0.007)

  // D. Rear Fascia Details: Subtle Trunk Lip + Centered License Plate + Recessed Valance + Left Twin Chrome Exhausts!
  const lipPts = Array.from({ length: 11 }, (_, i) => {
    const x = lerp(-width * 0.35, width * 0.35, i / 10)
    const z = surf.tailSurfZ(Math.abs(x), cfg.rearDeckY) - 0.015
    return [x, surf.deckYAt(z) + 0.016, z]
  })
  addSweptBeam(paint, lipPts, 0.014, 0.022, [0, 0.7, 0.7])
  // Rear BMW roundel & license plate pocket
  const zEmR = surf.tailSurfZ(0, 0.825) + 0.018
  chrome.addCylinder(0, 0.825, zEmR, 0.032, 0.032, 0.008, 18, 'z')
  const zPl = surf.tailSurfZ(0, 0.66) + 0.018
  trim.addBox(0, 0.66, zPl, 0.33, 0.145, 0.014)
  chrome.addBox(0, 0.66, zPl + 0.007, 0.295, 0.125, 0.006)
  // Curved recessed rear valance + authentic 135i left-side twin beveled chrome exhaust pipes!
  const valPts = Array.from({ length: 11 }, (_, i) => {
    const x = lerp(-width * 0.36, width * 0.36, i / 10)
    return [x, cfg.sillY + 0.088, surf.tailSurfZ(Math.abs(x), cfg.sillY + 0.088) + 0.016]
  })
  addSweptBeam(trim, valPts, 0.048, 0.018, [0, -0.2, 0.98])
  for (const tx of [-0.46, -0.36]) {
    const tz = surf.tailSurfZ(Math.abs(tx), cfg.sillY + 0.078) + 0.028
    exhaust.addCylinder(tx, cfg.sillY + 0.078, tz - 0.015, 0.039, 0.037, 0.10, 20, 'z')
    dark.addCylinder(tx, cfg.sillY + 0.078, tz + 0.038, 0.031, 0.031, 0.010, 16, 'z')
  }

  // Wing mirrors + flush door handles + sculpted M-Sport lower rocker skirt
  const mZ = cfg.cowlZ + 0.12, hZ = 0.56
  for (const s of [-1, 1]) {
    addAeroMirror(chassis, s, { x: surf.halfWidthAt(mZ) - 0.025, y: surf.shoulderYAt(mZ) + 0.035, z: mZ, scale: 0.92, mat: 'paint' })
    addDoorHandle(chassis, s, { x: surf.halfWidthAt(hZ), y: surf.shoulderYAt(hZ) - 0.095, z: hZ, mat: 'paint' })
    const sillPts = Array.from({ length: 7 }, (_, i) => {
      const z = lerp(frontAxleZ + tireRadius + 0.06, rearAxleZ - tireRadius - 0.06, i / 6)
      return [s * (surf.halfWidthAt(z) * 0.94), cfg.sillY + 0.028, z]
    })
    addSweptBeam(paint, sillPts, 0.024, 0.028, [s, -0.2, 0])
  }

  // E. 18" BMW M-Sport Style 264 5-Twin-Spoke Alloys (staggered flush track!)
  const wheels = buildWheelNodes(
    { wheelbase, track: trackFront, tireRadius, frontAxleZ, rearAxleZ },
    { design: 'twin5', widthFront: wheelWidthFront, widthRear: wheelWidthRear, rimRatio: 0.70, dish: 0.040 },
  )
  for (const w of wheels) {
    if (w.name.endsWith('_rl') || w.name.endsWith('_rr')) {
      w.translation[0] = (w.name.endsWith('_rl') ? -1 : 1) * (trackRear * 0.5)
    }
  }

  return {
    rootNodes: [chassis, ...wheels],
    materialOverrides: {
      paint: { baseColorFactor: [0.95, 0.93, 0.88, 1], metallicFactor: 0.16, roughnessFactor: 0.22 },
      caliper: { baseColorFactor: [0.22, 0.24, 0.28, 1], metallicFactor: 0.55, roughnessFactor: 0.30 },
      rim: { baseColorFactor: [0.80, 0.82, 0.86, 1], metallicFactor: 0.92, roughnessFactor: 0.18 },
    },
  }
}

// -------------------------------------------------------------------------
// 2. 2002 (`z3m`, S54) & 1999 (`z3m99`, S52) BMW Z3 M Coupe ("Clownshoe")!
// -------------------------------------------------------------------------
function buildZ3MCoupeNodes(variant /* 's54' | 's52' */) {
  const isS54 = variant === 's54'
  const length = isS54 ? 4.03 : 4.025
  const width = 1.74
  const height = 1.258
  const wheelbase = isS54 ? 2.46 : 2.459
  const trackFront = 1.43
  const trackRear = 1.50 // Real Z3 M widebody rear track!
  const tireRadius = isS54 ? 0.318 : 0.317
  const frontAxleZ = -1.24
  const rearAxleZ = frontAxleZ + wheelbase // +1.22
  const wheelWidthFront = 0.225
  const wheelWidthRear = 0.265

  const cfg = {
    length, width, wheelbase, tireRadius,
    frontAxleZ, rearAxleZ,
    sillY: 0.142,
    noseY: 0.505,
    cowlY: 0.825,
    beltY: 0.850,
    rearDeckY: 0.870,
    // Iconic Clownshoe proportions: 42% ultra-long sculpted hood + sleek shooting-brake hatch!
    cowlZ: -0.34,
    rearDeckZ: 1.80,
    openTop: false,
    noseTaper: 0.80,
    rearTaper: 0.86,
    noseCurve: 0.145,
    tailCurve: 0.115,
    frontHalfW: trackFront * 0.5 + wheelWidthFront * 0.5 + 0.018, // 0.846m (flush!)
    rearHalfW:  trackRear  * 0.5 + wheelWidthRear  * 0.5 + 0.018, // 0.901m (iconic widebody hips, flush!)
    waistHalfW: 0.816, // Deep Coke-bottle waist flowing into +85mm widebody rear fenders!
    hoodDome: 0.026,
    hoodFenderCrown: 0.036,
    archClearance: 0.036,
    wheelWidthFront, wheelWidthRear,
    subdivLevels: 2,
  }

  const chassis = new SceneNodeBuilder('body_shell', [0, 0, 0])
  const surf = buildBmwBodyShell(chassis, cfg)
  const paint = chassis.part('paint', 44)
  const trim = chassis.part('trim', 32)
  const chrome = chassis.part('chrome', 46)
  const glass = chassis.part('glass', 45)
  const interior = chassis.part('interior', 36)
  const tail = chassis.part('light_tail', 42)
  const rev = chassis.part('light_reverse', 36)
  const amb = chassis.part('light_amber', 38)
  const exhaust = chassis.part('exhaust', 45)
  const dark = chassis.part('undercarriage', 28)

  // A. Flush BMW Z3 M Front Fascia (S54 = Chrome Kidney Slats, S52 = Black Slats!) + Swept Headlamps
  addFlushBmwFrontFascia(chassis, surf, {
    sillY: cfg.sillY, noseY: cfg.noseY, halfW: cfg.frontHalfW,
    kidneyCenterY: 0.456, kidneyH: 0.090, kidneyInnerX: 0.026, kidneyOuterX: 0.270,
    chromeSlats: isS54,
    bumperCenterW: 0.62, sideDuckInX: 0.39, sideDuckOutX: 0.64,
    damY: 0.258, damH: 0.090,
  })
  for (const s of [-1, 1]) {
    addFlushBmwHeadlamp(chassis, surf, s, {
      xIn: 0.32, xOut: 0.63,
      yBotIn: 0.412, yTopIn: 0.494,
      yBotOut: 0.435, yTopOut: 0.522,
      angelEyes: false,
      amberCorner: !isS54, // '02 S54 = clear corner, '99 S52 = classic amber!
    })
    // Front bumper side marker lamp flush along rounded bumper flank
    const smPart = isS54 ? rev : amb
    const smZ = surf.zNose + 0.26
    const smX = s * (surf.halfWidthAt(smZ) + 0.004)
    smPart.addBeveledBox(smX, 0.38, smZ, 0.014, 0.028, 0.105, 0.004, 0, s * 0.20, 0)

    // Flush Z3 M Horizontal Split-Lens Taillights ('02 S54 = clear upper, '99 S52 = amber upper!)
    addFlushBmwTaillamp(chassis, surf, s, {
      xIn: 0.35, xOut: 0.69,
      yBot: 0.612, yTop: 0.742,
      style: isS54 ? 'z3m-clear' : 'z3m-amber',
    })
  }

  // B. Purpose-Built Sleek Clownshoe Shooting-Brake Greenhouse (ZERO rabbit-ear pillars!)
  const roofStartZ = 0.22
  const roofEndZ = 1.42
  const hatchBotZ = 1.80
  const roofHalfW = width * 0.305 // sleek low tumblehome (0.53m half-width)

  const ghSub = new SubdivMesh()
  const ghZ = [cfg.cowlZ, lerp(cfg.cowlZ, roofStartZ, 0.5), roofStartZ, lerp(roofStartZ, roofEndZ, 0.5), roofEndZ, lerp(roofEndZ, hatchBotZ, 0.52), hatchBotZ]
  const ghRows = ghZ.map((z, idx) => {
    const wBase = surf.halfWidthAt(z) * 0.855
    const yBase = surf.shoulderYAt(z) - 0.024
    let yTop, wTop
    if (z <= roofStartZ) {
      const u = smoothstep(cfg.cowlZ, roofStartZ, z)
      yTop = lerp(yBase + 0.02, height, Math.pow(u, 0.86))
      wTop = lerp(wBase, roofHalfW, u)
    } else if (z <= roofEndZ) {
      const u = (z - roofStartZ) / Math.max(0.05, roofEndZ - roofStartZ)
      yTop = height + Math.sin(u * Math.PI) * 0.018 - 0.015 * u * u
      wTop = roofHalfW * (1 - 0.05 * u * u)
    } else {
      const u = smoothstep(roofEndZ, hatchBotZ, z)
      yTop = lerp(height - 0.015, cfg.rearDeckY + 0.005, Math.pow(u, 0.90))
      wTop = lerp(roofHalfW * 0.95, wBase * 0.90, u)
    }
    const zCurve = (u) => z + (idx === 0 ? 0.075 : idx === ghZ.length - 1 ? -0.055 : 0) * u * u
    return [
      [wBase,                   yBase,                    zCurve(1.0)],
      [lerp(wBase, wTop, 0.46), lerp(yBase, yTop, 0.50),  zCurve(0.88)],
      [wTop,                    yTop - 0.022,             zCurve(0.68)],
      [wTop * 0.55,             yTop - 0.004,             zCurve(0.32)],
      [0,                       yTop + 0.006,             zCurve(0)],
    ]
  })
  // Windshield (r=0,1) = glass; side windows (c=0,1) = glass; roof (r=2,3, c>=2) = paint; rear hatch window (r=4,5) = glass!
  ghSub.addGrid(ghRows, {
    mirrorX: true,
    mat: (r, c) => {
      if (r <= 1) return 'glass'
      if (r >= 4) return 'glass' // True Clownshoe tinted hatchback glass (ZERO opaque painted hatch blob!)
      return c >= 2 ? 'paint' : 'glass'
    },
    colCreases: { 0: 2.0, 2: 1.5 },
    rowCreases: { 0: 2.0, 2: 1.2, 4: 1.3, [ghZ.length - 1]: 2.0 },
    flipWinding: true,
  })
  ghSub.subdivide(1).emitToScene(chassis, {
    creaseDeg: 42,
    ensureOutwardFrom: [0, cfg.beltY - 0.15, (cfg.cowlZ + hatchBotZ) * 0.5],
  })

  // Exact Point-to-Point Swept Painted A-Pillars, Gloss-Black B-Pillars, Sculpted Clownshoe D-Pillars & Cant-Rails!
  for (const s of [-1, 1]) {
    // A-pillar: exact curve from cowl corner to roof front corner
    const aBot = [s * (surf.halfWidthAt(cfg.cowlZ) * 0.855), surf.shoulderYAt(cfg.cowlZ) - 0.015, cfg.cowlZ + 0.075]
    const aMid = [s * lerp(surf.halfWidthAt(cfg.cowlZ) * 0.855, roofHalfW, 0.52), lerp(surf.shoulderYAt(cfg.cowlZ), height - 0.02, 0.54), lerp(cfg.cowlZ + 0.075, roofStartZ + 0.035, 0.50)]
    const aTop = [s * (roofHalfW + 0.004), height - 0.022, roofStartZ + 0.035]
    addSweptBeam(paint, [aBot, aMid, aTop], 0.022, 0.024, [s * 0.72, 0.45, -0.50])

    // Sleek gloss-black B-pillar separating door window from Clownshoe Hofmeister rear quarter window!
    const bZ = 0.88
    const bBot = [s * (surf.halfWidthAt(bZ) * 0.852), surf.shoulderYAt(bZ) - 0.015, bZ]
    const bTop = [s * (roofHalfW * 0.99), height - 0.016, bZ + 0.02]
    addSweptBeam(trim, [bBot, vLerp(bBot, bTop, 0.5), bTop], 0.018, 0.022, [s, 0.35, 0])

    // Iconic thick sculpted painted Clownshoe D-pillar haunch sweeping cleanly from roofEndZ onto the rear widebody shoulder!
    const dTop = [s * (roofHalfW * 0.96), height - 0.032, roofEndZ - 0.01]
    const dMid = [s * lerp(roofHalfW * 0.96, surf.halfWidthAt(hatchBotZ) * 0.82, 0.52), lerp(height - 0.032, cfg.rearDeckY - 0.01, 0.50), lerp(roofEndZ, hatchBotZ - 0.06, 0.52)]
    const dBot = [s * (surf.halfWidthAt(hatchBotZ) * 0.82), cfg.rearDeckY - 0.015, hatchBotZ - 0.065]
    addSweptBeam(paint, [dTop, dMid, dBot], 0.034, 0.048, [s * 0.75, 0.35, 0.55])

    // Continuous curved roof cant-rail linking A-pillar -> D-pillar!
    const railPts = Array.from({ length: 7 }, (_, i) => {
      const u = i / 6
      const z = lerp(roofStartZ + 0.02, roofEndZ + 0.01, u)
      const y = height - 0.020 + Math.sin(u * Math.PI) * 0.015 - 0.014 * u * u
      const x = s * (roofHalfW * (1 - 0.045 * u * u) + 0.004)
      return [x, y, z]
    })
    addSweptBeam(paint, railPts, 0.022, 0.024, [s * 0.75, 0.65, 0])

    // Gloss-black side window lower waist molding
    const wmPts = Array.from({ length: 7 }, (_, i) => {
      const z = lerp(cfg.cowlZ + 0.06, hatchBotZ - 0.08, i / 6)
      return [s * (surf.halfWidthAt(z) * 0.865), surf.shoulderYAt(z) - 0.004, z]
    })
    addSweptBeam(trim, wmPts, 0.008, 0.010, [s, 0.4, 0])
  }

  // Integrated Clownshoe rear roof spoiler overhang + red high-mount 3rd brake light strip
  const spPts = Array.from({ length: 9 }, (_, i) => {
    const u = lerp(-1, 1, i / 8)
    const x = u * (roofHalfW * 0.96)
    return [x, height - 0.028 + (1 - u * u) * 0.012, roofEndZ + 0.045 - u * u * 0.035]
  })
  addSweptBeam(paint, spPts, 0.018, 0.036, [0, 0.6, 0.8])
  tail.addBox(0, height - 0.030, roofEndZ + 0.072, 0.26, 0.018, 0.012)

  // Silhouetted dark sport bucket seats & parcel shelf visible inside tinted Clownshoe cabin
  interior.addBeveledBox(0, 0.64, 0.76, width * 0.56, 0.30, 0.68, 0.04)
  for (const s of [-1, 1]) {
    interior.addBeveledBox(s * 0.28, 0.86, 0.60, 0.34, 0.38, 0.11, 0.035, -0.22, 0, 0)
    interior.addBeveledBox(s * 0.28, 1.05, 0.67, 0.19, 0.14, 0.08, 0.025)
  }

  // C. Iconic BMW Z3 M Side Shark-Gill Fender Vents + Lower Rocker Sill + Mirrors + Handles!
  const gillZ = frontAxleZ + tireRadius + 0.23
  for (const s of [-1, 1]) {
    const gx = s * (surf.halfWidthAt(gillZ) - 0.002)
    const gy = 0.655
    trim.addBeveledBox(gx, gy, gillZ, 0.018, 0.088, 0.27, 0.006, 0, -s * 0.04, 0)
    paint.addBox(gx + s * 0.007, gy, gillZ - 0.065, 0.010, 0.080, 0.016)
    paint.addBox(gx + s * 0.007, gy, gillZ + 0.010, 0.010, 0.080, 0.016)
    chrome.addBeveledBox(gx + s * 0.011, gy, gillZ + 0.02, 0.012, 0.016, 0.28, 0.004)
    chrome.addCylinder(gx + s * 0.014, gy, gillZ + 0.125, 0.027, 0.027, 0.010, 16, 'x')

    const mZ = cfg.cowlZ + 0.12, hZ = 0.56
    addAeroMirror(chassis, s, { x: surf.halfWidthAt(mZ) - 0.025, y: surf.shoulderYAt(mZ) + 0.032, z: mZ, scale: 0.88, mat: 'paint' })
    addDoorHandle(chassis, s, { x: surf.halfWidthAt(hZ), y: surf.shoulderYAt(hZ) - 0.095, z: hZ, mat: 'paint' })
    const sillPts = Array.from({ length: 7 }, (_, i) => {
      const z = lerp(frontAxleZ + tireRadius + 0.06, rearAxleZ - tireRadius - 0.06, i / 6)
      return [s * (surf.halfWidthAt(z) * 0.94), cfg.sillY + 0.026, z]
    })
    addSweptBeam(paint, sillPts, 0.022, 0.026, [s, -0.2, 0])
  }

  // D. Authentic Z3 M Rear Hatch License Plate (BETWEEN the taillights!) + Quad Beveled Chrome Exhausts!
  const zPl = surf.tailSurfZ(0, 0.675) + 0.020
  trim.addBox(0, 0.675, zPl, 0.31, 0.142, 0.014)
  chrome.addBox(0, 0.675, zPl + 0.007, 0.278, 0.122, 0.006)
  chrome.addCylinder(0, 0.795, surf.tailSurfZ(0, 0.795) + 0.020, 0.030, 0.030, 0.008, 18, 'z')
  // Curved rear lower apron valance + iconic Z3 M quad beveled chrome exhaust pipes!
  const valPts = Array.from({ length: 11 }, (_, i) => {
    const x = lerp(-width * 0.35, width * 0.35, i / 10)
    return [x, cfg.sillY + 0.082, surf.tailSurfZ(Math.abs(x), cfg.sillY + 0.082) + 0.018]
  })
  addSweptBeam(trim, valPts, 0.044, 0.018, [0, -0.2, 0.98])
  for (const tx of [-0.45, -0.36, 0.36, 0.45]) {
    const tz = surf.tailSurfZ(Math.abs(tx), cfg.sillY + 0.070) + 0.028
    exhaust.addCylinder(tx, cfg.sillY + 0.070, tz - 0.016, 0.035, 0.033, 0.10, 20, 'z')
    dark.addCylinder(tx, cfg.sillY + 0.070, tz + 0.036, 0.028, 0.028, 0.010, 16, 'z')
  }

  // E. Iconic Staggered Deep-Dish 17" BMW M Roadstar (Style 40) 5-Spoke Wheels (widebody rear track!)
  const wheels = buildWheelNodes(
    { wheelbase, track: trackFront, tireRadius, frontAxleZ, rearAxleZ },
    { design: 'star5', widthFront: wheelWidthFront, widthRear: wheelWidthRear, rimRatio: 0.69, dish: 0.068 },
  )
  for (const w of wheels) {
    if (w.name.endsWith('_rl') || w.name.endsWith('_rr')) {
      w.translation[0] = (w.name.endsWith('_rl') ? -1 : 1) * (trackRear * 0.5)
    }
  }

  return {
    rootNodes: [chassis, ...wheels],
    materialOverrides: {
      paint: isS54
        ? { baseColorFactor: [0.59, 0.38, 0.86, 1], metallicFactor: 0.74, roughnessFactor: 0.20 } // Techno Violet
        : { baseColorFactor: [0.16, 0.39, 0.71, 1], metallicFactor: 0.72, roughnessFactor: 0.21 }, // Estoril Blue
      rim: isS54
        ? { baseColorFactor: [0.54, 0.56, 0.62, 1], metallicFactor: 0.95, roughnessFactor: 0.16 }
        : { baseColorFactor: [0.84, 0.86, 0.90, 1], metallicFactor: 0.90, roughnessFactor: 0.20 },
      caliper: isS54
        ? { baseColorFactor: [0.80, 0.12, 0.14, 1], metallicFactor: 0.45, roughnessFactor: 0.28 }
        : { baseColorFactor: [0.34, 0.36, 0.40, 1], metallicFactor: 0.55, roughnessFactor: 0.34 },
    },
  }
}

// =========================================================================
// PART B: OBJAVERSE CC-BY-4.0 GLB PROCESSOR (`tundra`, `etron`)
// =========================================================================
async function processRawRedoCar(io, job) {
  const buckets = new Map()
  const rawDir = join(RAW_ROOT, job.rawDir)
  const files = readdirSync(rawDir)
  const rawFile = files.find((f) => f.endsWith('.glb')) || files.find((f) => f.endsWith('.gltf'))
  if (!rawFile) throw new Error(`No .glb/.gltf in ${rawDir}`)

  const srcDoc = await io.read(join(rawDir, rawFile))

  const yawDeg =
    job.yawDeg !== undefined
      ? job.yawDeg
      : ({ '-z': 0, '+z': 180, '+x': 90, '-x': -90 }[job.forward || '-z'] ?? 0)
  const yawRad = (yawDeg * Math.PI) / 180
  const cosY = Math.cos(yawRad)
  const sinY = Math.sin(yawRad)
  const rotPt = (x, y, z) => [x * cosY + z * sinY, y, -x * sinY + z * cosY]
  const skipMats = new Set(job.skipMaterials || [])
  const skipMatPats = job.skipMaterialPatterns || []
  const skipNodePats = job.skipNodePatterns || []

  const shouldSkipNode = (node) => {
    let cur = node
    while (cur) {
      const nm = cur.getName() || ''
      if (skipNodePats.some((re) => re.test(nm))) return true
      cur = cur.getParentNode ? cur.getParentNode() : null
    }
    return false
  }
  const shouldSkipMat = (mn) => skipMats.has(mn) || skipMatPats.some((re) => re.test(mn))

  // PASS 1: Exact rotated bounding box
  const rawMin = [Infinity, Infinity, Infinity]
  const rawMax = [-Infinity, -Infinity, -Infinity]
  const tmp = [0, 0, 0]
  for (const node of srcDoc.getRoot().listNodes()) {
    const mesh = node.getMesh()
    if (!mesh || shouldSkipNode(node)) continue
    const wm = node.getWorldMatrix()
    for (const prim of mesh.listPrimitives()) {
      if (prim.getMode() !== 4) continue
      const mn = prim.getMaterial()?.getName() || ''
      if (shouldSkipMat(mn)) continue
      const pos = prim.getAttribute('POSITION')
      if (!pos) continue
      for (let i = 0; i < pos.getCount(); i++) {
        pos.getElement(i, tmp)
        const wx = wm[0] * tmp[0] + wm[4] * tmp[1] + wm[8] * tmp[2] + wm[12]
        const wy = wm[1] * tmp[0] + wm[5] * tmp[1] + wm[9] * tmp[2] + wm[13]
        const wz = wm[2] * tmp[0] + wm[6] * tmp[1] + wm[10] * tmp[2] + wm[14]
        const [rx, ry, rz] = rotPt(wx, wy, wz)
        if (rx < rawMin[0]) rawMin[0] = rx; if (rx > rawMax[0]) rawMax[0] = rx
        if (ry < rawMin[1]) rawMin[1] = ry; if (ry > rawMax[1]) rawMax[1] = ry
        if (rz < rawMin[2]) rawMin[2] = rz; if (rz > rawMax[2]) rawMax[2] = rz
      }
    }
  }

  const rawLen = rawMax[2] - rawMin[2]
  if (!(rawLen > 1e-6)) throw new Error(`${job.id}: empty geometry after skips`)
  const scale = job.targetLength / rawLen
  const cx0 = (rawMin[0] + rawMax[0]) * 0.5
  const y0 = rawMin[1]
  const cz0 = (rawMin[2] + rawMax[2]) * 0.5
  const normL = rawLen * scale
  const halfLen = normL * 0.5

  const transformPos = (wm, x, y, z) => {
    const wx = wm[0] * x + wm[4] * y + wm[8] * z + wm[12]
    const wy = wm[1] * x + wm[5] * y + wm[9] * z + wm[13]
    const wz = wm[2] * x + wm[6] * y + wm[10] * z + wm[14]
    const [rx, ry, rz] = rotPt(wx, wy, wz)
    return [(rx - cx0) * scale, (ry - y0) * scale, (rz - cz0) * scale]
  }
  const transformNorm = (nm3, x, y, z) => {
    const nx = nm3[0] * x + nm3[1] * y + nm3[2] * z
    const ny = nm3[3] * x + nm3[4] * y + nm3[5] * z
    const nz = nm3[6] * x + nm3[7] * y + nm3[8] * z
    const [rx, ry, rz] = rotPt(nx, ny, nz)
    const l = Math.hypot(rx, ry, rz) || 1
    return [rx / l, ry / l, rz / l]
  }

  const allTris = []
  for (const node of srcDoc.getRoot().listNodes()) {
    const mesh = node.getMesh()
    if (!mesh || shouldSkipNode(node)) continue
    const nodeName = node.getName() || ''
    const wm = node.getWorldMatrix()
    const { m: nm3, det } = buildNormalMatrix3(wm)
    const flipWinding = det < 0
    const isWheelNodeName = /(?:wheel|tire|tyre|rim|velg|disk|roda|pneu)/i.test(nodeName) && !/steering/i.test(nodeName)
    const isCaliperNodeName = /calip|brembo|pinza/i.test(nodeName)

    for (const prim of mesh.listPrimitives()) {
      if (prim.getMode() !== 4) continue
      const matName = prim.getMaterial()?.getName() || ''
      if (shouldSkipMat(matName)) continue
      const posAcc = prim.getAttribute('POSITION')
      if (!posAcc) continue
      const normAcc = prim.getAttribute('NORMAL')
      const idxAcc = prim.getIndices()

      let slot = (job.rules && job.rules[matName]) || defaultClassify(matName)
      const count = idxAcc ? idxAcc.getCount() : posAcc.getCount()
      const v0 = [0, 0, 0], v1 = [0, 0, 0], v2 = [0, 0, 0]
      const nv0 = [0, 1, 0], nv1 = [0, 1, 0], nv2 = [0, 1, 0]

      for (let i = 0; i + 2 < count; i += 3) {
        const i0 = idxAcc ? idxAcc.getScalar(i) : i
        const i1 = idxAcc ? idxAcc.getScalar(i + 1) : i + 1
        const i2 = idxAcc ? idxAcc.getScalar(i + 2) : i + 2
        posAcc.getElement(i0, v0); posAcc.getElement(i1, v1); posAcc.getElement(i2, v2)
        let p0 = transformPos(wm, v0[0], v0[1], v0[2])
        let p1 = transformPos(wm, v1[0], v1[1], v1[2])
        let p2 = transformPos(wm, v2[0], v2[1], v2[2])

        let n0, n1, n2
        if (normAcc) {
          normAcc.getElement(i0, nv0); normAcc.getElement(i1, nv1); normAcc.getElement(i2, nv2)
          n0 = transformNorm(nm3, nv0[0], nv0[1], nv0[2])
          n1 = transformNorm(nm3, nv1[0], nv1[1], nv1[2])
          n2 = transformNorm(nm3, nv2[0], nv2[1], nv2[2])
        } else {
          const ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2]
          const bx = p2[0] - p0[0], by = p2[1] - p0[1], bz = p2[2] - p0[2]
          const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx
          const l = Math.hypot(nx, ny, nz) || 1
          const s = flipWinding ? -1 : 1
          n0 = n1 = n2 = [(nx / l) * s, (ny / l) * s, (nz / l) * s]
        }

        if (flipWinding) {
          const tp = p1; p1 = p2; p2 = tp
          const tn = n1; n1 = n2; n2 = tn
        }
        const ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2]
        const bx = p2[0] - p0[0], by = p2[1] - p0[1], bz = p2[2] - p0[2]
        const fnx = ay * bz - az * by, fny = az * bx - ax * bz, fnz = ax * by - ay * bx
        const fl = Math.hypot(fnx, fny, fnz)
        if (fl < 1e-10) continue
        const anx = n0[0] + n1[0] + n2[0], any = n0[1] + n1[1] + n2[1], anz = n0[2] + n1[2] + n2[2]
        if (fnx * anx + fny * any + fnz * anz < -0.25 * fl * Math.hypot(anx, any, anz)) {
          const tp = p1; p1 = p2; p2 = tp
          const tn = n1; n1 = n2; n2 = tn
        }

        const triCx = (p0[0] + p1[0] + p2[0]) / 3
        const triCy = (p0[1] + p1[1] + p2[1]) / 3
        const triCz = (p0[2] + p1[2] + p2[2]) / 3
        let triSlot = slot
        if (job.splitLightsByZ && job.splitLightsByZ.includes(triSlot)) {
          triSlot = triCz > 0 ? 'light_tail' : 'light_head'
        }
        allTris.push({ p0, p1, p2, n0, n1, n2, cx: triCx, cy: triCy, cz: triCz, slot: triSlot, matName, nodeIsWheel: isWheelNodeName, nodeIsCaliper: isCaliperNodeName })
      }
    }
  }

  // PASS 2: Discover exact 4 ground-contact tire hubs
  const QUADS = ['fl', 'fr', 'rl', 'rr']
  const quadOf = (x, z) => `${z < 0 ? 'f' : 'r'}${x < 0 ? 'l' : 'r'}`
  const median = (arr) => {
    if (!arr.length) return 0
    const s = [...arr].sort((a, b) => a - b)
    return s[Math.floor(s.length / 2)]
  }

  const hubs = {}
  const quadTireTris = { fl: [], fr: [], rl: [], rr: [] }
  const maxHubY = job.maxHubY ?? 1.05
  const minAbsX = job.wheelMinAbsX ?? 0.24
  for (const t of allTris) {
    if (Math.abs(t.cx) < minAbsX || Math.abs(t.cz) < halfLen * 0.16 || t.cy > maxHubY) continue
    if (t.slot === 'tire') quadTireTris[quadOf(t.cx, t.cz)].push(t)
  }

  for (const q of QUADS) {
    const src = quadTireTris[q]
    if (src.length < 6) continue
    let yFloor = Infinity
    for (const t of src) { const m = Math.min(t.p0[1], t.p1[1], t.p2[1]); if (m < yFloor) yFloor = m }
    const tread = src.filter((t) => t.cy <= yFloor + 0.18)
    const core = tread.length >= 4 ? tread : src
    const hx0 = median(core.map((t) => t.cx))
    const hz0 = median(core.map((t) => t.cz))
    const clusterR = job.hubClusterR ?? 0.58
    const cluster = src.filter((t) => Math.hypot(t.cx - hx0, t.cz - hz0) <= clusterR && t.cy <= yFloor + maxHubY)
    let mnX = Infinity, mxX = -Infinity, mnY = Infinity, mxY = -Infinity, mnZ = Infinity, mxZ = -Infinity
    for (const t of cluster) {
      for (const p of [t.p0, t.p1, t.p2]) {
        if (p[0] < mnX) mnX = p[0]; if (p[0] > mxX) mxX = p[0]
        if (p[1] < mnY) mnY = p[1]; if (p[1] > mxY) mxY = p[1]
        if (p[2] < mnZ) mnZ = p[2]; if (p[2] > mxZ) mxZ = p[2]
      }
    }
    const D = Math.min(1.14, Math.max(0.40, mxY - mnY))
    hubs[q] = { cx: (mnX + mxX) * 0.5, cy: mnY + D * 0.5, cz: (mnZ + mxZ) * 0.5, minX: mnX, maxX: mxX, minY: mnY, D, R: D * 0.5 }
  }

  // PASS 3: Strict 2D cylindrical YZ radial + tire-X containment
  const addTriToBucket = (group, slot, p0, p1, p2, n0, n1, n2) => {
    const key = `${group}|${slot}`
    let b = buckets.get(key)
    if (!b) { b = { group, slot, pos: [], norm: [] }; buckets.set(key, b) }
    b.pos.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2])
    b.norm.push(n0[0], n0[1], n0[2], n1[0], n1[1], n1[2], n2[0], n2[1], n2[2])
  }

  for (const t of allTris) {
    let group = 'body_shell'
    const q = quadOf(t.cx, t.cz)
    const hub = hubs[q]
    if (hub) {
      const maxVertR2D = Math.max(
        Math.hypot(t.p0[1] - hub.cy, t.p0[2] - hub.cz),
        Math.hypot(t.p1[1] - hub.cy, t.p1[2] - hub.cz),
        Math.hypot(t.p2[1] - hub.cy, t.p2[2] - hub.cz),
      )
      const maxVertD = Math.max(
        Math.hypot(t.p0[0] - hub.cx, t.p0[1] - hub.cy, t.p0[2] - hub.cz),
        Math.hypot(t.p1[0] - hub.cx, t.p1[1] - hub.cy, t.p1[2] - hub.cz),
        Math.hypot(t.p2[0] - hub.cx, t.p2[1] - hub.cy, t.p2[2] - hub.cz),
      )
      const minVertX = Math.min(t.p0[0], t.p1[0], t.p2[0])
      const maxVertX = Math.max(t.p0[0], t.p1[0], t.p2[0])
      const xPad = job.clipWheelXPad ?? 0.025
      const passMinAbsX = !job.wheelMinAbsX || (q.endsWith('l') ? maxVertX <= -job.wheelMinAbsX : minVertX >= job.wheelMinAbsX)
      const inTireX = passMinAbsX && (!job.clipWheelXToTire || (minVertX >= hub.minX - xPad && maxVertX <= hub.maxX + xPad))
      const radLim = job.wheelMaxR2D ?? (hub.R * (job.wheelSphereMul ?? 1.06))
      const inWheelCyl = maxVertR2D <= radLim && inTireX

      if ((t.nodeIsCaliper || t.slot === 'caliper') && maxVertR2D <= hub.R * 0.85 && maxVertD <= hub.R * 0.96 && inTireX) {
        group = `caliper_${q}`
      } else if (
        inWheelCyl &&
        (WHEEL_SLOTS.has(t.slot) || (job.includeWheelChrome && t.slot === 'chrome') || (job.includeWheelTrim && t.slot === 'trim' && maxVertR2D <= (job.wheelMaxTrimR2D ?? radLim)))
      ) {
        group = `wheel_${q}`
      }
    }
    let finalSlot = t.slot
    if (group === 'body_shell' && finalSlot === 'tire') finalSlot = 'trim'
    else if (group.startsWith('wheel_') && finalSlot === 'chrome' && job.includeWheelChrome) finalSlot = 'rim'
    addTriToBucket(group, finalSlot, t.p0, t.p1, t.p2, t.n0, t.n1, t.n2)
  }

  // PASS 4: Auto-straighten any pre-steered FRONT wheels (`fl`, `fr`) to 0.0°
  for (const q of ['fl', 'fr']) {
    const wGroup = `wheel_${q}`
    const hub = hubs[q]
    if (!hub) continue
    const tireB = buckets.get(`${wGroup}|tire`)
    if (!tireB || tireB.pos.length < 60) continue
    const pts = []
    const step = Math.max(3, Math.floor(tireB.pos.length / 1800) * 3)
    for (let i = 0; i < tireB.pos.length; i += step) pts.push([tireB.pos[i] - hub.cx, tireB.pos[i + 2] - hub.cz])
    const widthAt = (deg) => {
      const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r)
      let mnX = Infinity, mxX = -Infinity
      for (let i = 0; i < pts.length; i++) { const rx = pts[i][0] * c + pts[i][1] * s; if (rx < mnX) mnX = rx; if (rx > mxX) mxX = rx }
      return mxX - mnX
    }
    const origW = widthAt(0)
    let bestDeg = 0, bestW = origW
    for (let deg = -35; deg <= 35; deg += 1) { const w = widthAt(deg); if (w < bestW) { bestW = w; bestDeg = deg } }
    if (Math.abs(bestDeg) >= 3 && bestW < origW * 0.96) {
      for (let deg = bestDeg - 1.5; deg <= bestDeg + 1.5; deg += 0.25) { const w = widthAt(deg); if (w < bestW) { bestW = w; bestDeg = deg } }
      const r = (bestDeg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r)
      for (const b of buckets.values()) {
        if (b.group !== wGroup && b.group !== `caliper_${q}`) continue
        for (let i = 0; i < b.pos.length; i += 3) {
          const dx = b.pos[i] - hub.cx, dz = b.pos[i + 2] - hub.cz
          b.pos[i] = hub.cx + dx * c + dz * s; b.pos[i + 2] = hub.cz - dx * s + dz * c
          const nx = b.norm[i], nz = b.norm[i + 2]
          b.norm[i] = nx * c + nz * s; b.norm[i + 2] = -nx * s + nz * c
        }
      }
    }
  }

  // Optional clean mirror helpers
  const mirrorWheelPair = (srcQ, dstQ) => {
    for (const [k, b] of [...buckets.entries()]) {
      if (b.group === `wheel_${dstQ}` || b.group === `caliper_${dstQ}`) buckets.delete(k)
    }
    for (const prefix of ['wheel', 'caliper']) {
      const srcG = `${prefix}_${srcQ}`, dstG = `${prefix}_${dstQ}`
      for (const b of [...buckets.values()]) {
        if (b.group !== srcG) continue
        const cPos = new Array(b.pos.length), cNorm = new Array(b.norm.length)
        for (let i = 0; i < b.pos.length; i += 9) {
          cPos[i] = -b.pos[i]; cPos[i + 1] = b.pos[i + 1]; cPos[i + 2] = b.pos[i + 2]
          cPos[i + 3] = -b.pos[i + 6]; cPos[i + 4] = b.pos[i + 7]; cPos[i + 5] = b.pos[i + 8]
          cPos[i + 6] = -b.pos[i + 3]; cPos[i + 7] = b.pos[i + 4]; cPos[i + 8] = b.pos[i + 5]
          cNorm[i] = -b.norm[i]; cNorm[i + 1] = b.norm[i + 1]; cNorm[i + 2] = b.norm[i + 2]
          cNorm[i + 3] = -b.norm[i + 6]; cNorm[i + 4] = b.norm[i + 7]; cNorm[i + 5] = b.norm[i + 8]
          cNorm[i + 6] = -b.norm[i + 3]; cNorm[i + 7] = b.norm[i + 4]; cNorm[i + 8] = b.norm[i + 5]
        }
        buckets.set(`${dstG}|${b.slot}`, { group: dstG, slot: b.slot, pos: cPos, norm: cNorm })
      }
    }
  }
  if (job.mirrorRlToRr) mirrorWheelPair('rl', 'rr')
  if (job.mirrorFrToFl) mirrorWheelPair('fr', 'fl')

  // PASS 5 & 6: Build clean Document + simplifyProtected <= 594 KB
  const buildCleanDoc = async (passTargetTris, passMaxPaint, passMaxGlass, forceWheelSimp = false) => {
    const outDoc = new Document()
    const buffer = outDoc.createBuffer()
    const scene = outDoc.createScene('scene')
    const root = outDoc.createNode(job.id)
    scene.addChild(root)

    const matCache = new Map()
    const getMat = (slot) => {
      if (matCache.has(slot)) return matCache.get(slot)
      const def = SLOT_MATERIALS[slot] || SLOT_MATERIALS.trim
      const m = outDoc.createMaterial(slot)
        .setBaseColorFactor(def.baseColorFactor)
        .setMetallicFactor(def.metallicFactor)
        .setRoughnessFactor(def.roughnessFactor)
        .setDoubleSided(false)
      if (def.alphaMode) m.setAlphaMode(def.alphaMode)
      if (def.emissiveFactor) m.setEmissiveFactor(def.emissiveFactor)
      matCache.set(slot, m)
      return m
    }

    const byGroup = new Map()
    for (const b of buckets.values()) {
      if (!b.pos.length) continue
      if (!byGroup.has(b.group)) byGroup.set(b.group, [])
      byGroup.get(b.group).push(b)
    }

    let totalRawTris = 0
    for (const bs of byGroup.values()) for (const b of bs) totalRawTris += b.pos.length / 9
    const dropDeepInterior = job.dropDeepInteriorOnHeavy && totalRawTris > passTargetTris * 1.4

    let minWheelY = Infinity
    for (const [groupName, bs] of byGroup.entries()) {
      if (!groupName.startsWith('wheel_')) continue
      for (const b of bs) for (let i = 1; i < b.pos.length; i += 3) if (b.pos[i] < minWheelY) minWheelY = b.pos[i]
    }
    const yShift = Number.isFinite(minWheelY) && Math.abs(minWheelY) < 0.25 ? -minWheelY : 0

    for (const [groupName, bs] of byGroup.entries()) {
      const isWheel = groupName.startsWith('wheel_')
      const isCaliper = groupName.startsWith('caliper_')
      let ox = 0, oy = 0, oz = 0
      if (isWheel || isCaliper) {
        const tireOnly = isWheel ? bs.filter((b) => b.slot === 'tire' && b.pos.length >= 27) : []
        const pivotSrc = tireOnly.length ? tireOnly : bs
        let mnX = Infinity, mxX = -Infinity, mnY = Infinity, mxY = -Infinity, mnZ = Infinity, mxZ = -Infinity
        for (const b of pivotSrc) {
          for (let i = 0; i < b.pos.length; i += 3) {
            const x = b.pos[i], y = b.pos[i + 1] + yShift, z = b.pos[i + 2]
            if (x < mnX) mnX = x; if (x > mxX) mxX = x
            if (y < mnY) mnY = y; if (y > mxY) mxY = y
            if (z < mnZ) mnZ = z; if (z > mxZ) mxZ = z
          }
        }
        ox = (mnX + mxX) * 0.5; oy = (mnY + mxY) * 0.5; oz = (mnZ + mxZ) * 0.5
      }

      const mesh = outDoc.createMesh(groupName)
      for (const b of bs) {
        if (dropDeepInterior && groupName === 'body_shell' && b.slot === 'interior') continue
        const posArr = new Float32Array(b.pos.length)
        for (let i = 0; i < b.pos.length; i += 3) {
          posArr[i] = b.pos[i] - ox
          posArr[i + 1] = b.pos[i + 1] + yShift - oy
          posArr[i + 2] = b.pos[i + 2] - oz
        }
        const normArr = recomputeSmoothNormals(posArr, 42)
        const prim = outDoc.createPrimitive()
        prim.setMaterial(getMat(b.slot))
        prim.setAttribute('POSITION', outDoc.createAccessor().setType('VEC3').setArray(posArr).setBuffer(buffer))
        prim.setAttribute('NORMAL', outDoc.createAccessor().setType('VEC3').setArray(normArr).setBuffer(buffer))
        mesh.addPrimitive(prim)
      }
      if (mesh.listPrimitives().length === 0) continue
      const node = outDoc.createNode(groupName).setMesh(mesh)
      if (isWheel || isCaliper) node.setTranslation([ox, oy, oz])
      root.addChild(node)
    }

    const simplifyPrim = async (prim, ratio, err, lockBorder) => {
      const pos = prim.getAttribute('POSITION')
      const idx = prim.getIndices()
      const tmpDoc = new Document()
      const tmpBuf = tmpDoc.createBuffer()
      const tmpMesh = tmpDoc.createMesh('m')
      const tp = tmpDoc.createPrimitive()
      tp.setAttribute('POSITION', tmpDoc.createAccessor().setType('VEC3').setArray(new Float32Array(pos.getArray())).setBuffer(tmpBuf))
      if (idx) tp.setIndices(tmpDoc.createAccessor().setType('SCALAR').setArray(new Uint32Array(idx.getArray())).setBuffer(tmpBuf))
      tmpMesh.addPrimitive(tp)
      tmpDoc.createScene('s').addChild(tmpDoc.createNode('n').setMesh(tmpMesh))
      await tmpDoc.transform(
        weld({ tolerance: 0.0005 }),
        simplify({ simplifier: MeshoptSimplifier, ratio, error: err, lockBorder }),
      )
      const sp = tmpMesh.listPrimitives()[0]
      const sPos = sp.getAttribute('POSITION')
      const sIdx = sp.getIndices()
      if (sPos && sIdx && sIdx.getCount() >= 9) {
        const pArr = sPos.getArray(), iArr = sIdx.getArray()
        const flat = new Float32Array(iArr.length * 3)
        for (let i = 0; i < iArr.length; i++) {
          const vi = iArr[i] * 3
          flat[i * 3] = pArr[vi]; flat[i * 3 + 1] = pArr[vi + 1]; flat[i * 3 + 2] = pArr[vi + 2]
        }
        const sl = prim.getMaterial()?.getName() || 'trim'
        const smoothN = recomputeSmoothNormals(flat, sl === 'tire' || sl === 'rim' ? 50 : 42)
        prim.setIndices(null)
        prim.setAttribute('POSITION', outDoc.createAccessor().setType('VEC3').setArray(flat).setBuffer(buffer))
        prim.setAttribute('NORMAL', outDoc.createAccessor().setType('VEC3').setArray(smoothN).setBuffer(buffer))
      }
    }

    let protectedTris = 0, restTris = 0
    for (const m of outDoc.getRoot().listMeshes()) {
      const isWheel = m.getName().startsWith('wheel_')
      for (const p of m.listPrimitives()) {
        const sl = p.getMaterial()?.getName() || 'trim'
        const t = Math.round(p.getAttribute('POSITION').getCount() / 3)
        if (PROTECTED_SLOTS.has(sl) || (isWheel && sl === 'rim' && !job.simplifyWheelRims && !forceWheelSimp && t <= 3500)) protectedTris += t
        else restTris += t
      }
    }

    const restBudget = Math.max(4500, passTargetTris - Math.min(protectedTris, passMaxPaint + passMaxGlass))
    const restRatio = restTris > restBudget ? Math.max(0.04, restBudget / restTris) : 1
    for (const m of outDoc.getRoot().listMeshes()) {
      const isWheel = m.getName().startsWith('wheel_')
      for (const p of m.listPrimitives()) {
        const sl = p.getMaterial()?.getName() || 'trim'
        const t = Math.round(p.getAttribute('POSITION').getCount() / 3)
        if (t < 150) continue
        if (sl === 'paint' || sl === 'paint_secondary') {
          if (t > passMaxPaint) await simplifyPrim(p, Math.max(0.05, passMaxPaint / t), job.paintSimpError ?? 0.022, false)
        } else if (sl === 'glass') {
          if (t > passMaxGlass) await simplifyPrim(p, Math.max(0.12, passMaxGlass / t), 0.018, false)
        } else if (sl === 'light_head' || sl === 'light_tail' || sl === 'light_amber') {
          const lCap = job.maxLightPrimTris ?? 3000
          if (t > lCap) await simplifyPrim(p, Math.max(0.12, (lCap * 0.78) / t), 0.024, false)
        } else if (isWheel) {
          const cap = forceWheelSimp ? 950 : (job.maxWheelPrimTris || 1400)
          if ((job.simplifyWheelRims || forceWheelSimp || t > 2500) && t > cap) {
            await simplifyPrim(p, Math.max(0.05, cap / t), 0.026, false)
          }
        } else if (restRatio < 0.96) {
          const r = Math.max(0.02, restRatio * (sl === 'interior' ? 0.45 : 0.90))
          await simplifyPrim(p, r, 0.036, false)
        }
      }
    }

    await outDoc.transform(weld({ tolerance: 0.00025 }))
    return outDoc
  }

  const outDir = join(OUT_ROOT, job.id)
  const extPath = join(outDir, 'exterior.glb')
  const cpPath = join(outDir, 'cockpit.glb')

  const { rootNodes, materialOverrides } = buildCockpitScene({ id: job.id, length: job.targetLength, ...job.cockpit })
  const cpDoc = await io.readBinary(new Uint8Array(packGlb(rootNodes, materialOverrides).glb))
  const cpBytes = await writeCompressedGlb(io, cpDoc, cpPath, 8, true)

  let tBudget = job.targetTris || 28000
  let pBudget = job.maxPaintTris || 18000
  let gBudget = job.maxGlassTris || 8000
  let extBytes = 0
  for (let attempt = 0; attempt < 4; attempt++) {
    const doc = await buildCleanDoc(tBudget, pBudget, gBudget, attempt >= 1)
    extBytes = await writeCompressedGlb(io, doc, extPath, 10, false)
    if ((extBytes + cpBytes) / 1024 <= 594) break
    const scaleDown = Math.max(0.45, ((545 * 1024 - cpBytes) / Math.max(1, extBytes)) * 0.90)
    tBudget = Math.max(9000, Math.round(tBudget * scaleDown))
    pBudget = Math.max(5500, Math.round(pBudget * Math.min(0.85, scaleDown + 0.1)))
    gBudget = Math.max(2800, Math.round(gBudget * scaleDown))
  }
  return auditBuiltCar(io, job.id, extPath, cpPath, job)
}

async function processSculptRedoCar(io, job) {
  const outDir = join(OUT_ROOT, job.id)
  const extPath = join(outDir, 'exterior.glb')
  const cpPath = join(outDir, 'cockpit.glb')

  const { rootNodes: extNodes, materialOverrides: extMats } = job.buildSculpt()
  const extDoc = await io.readBinary(new Uint8Array(packGlb(extNodes, extMats).glb))
  await writeCompressedGlb(io, extDoc, extPath, 10, false)

  const { rootNodes: cpNodes, materialOverrides: cpMats } = buildCockpitScene({ id: job.id, length: job.targetLength, ...job.cockpit })
  const cpDoc = await io.readBinary(new Uint8Array(packGlb(cpNodes, cpMats).glb))
  await writeCompressedGlb(io, cpDoc, cpPath, 8, true)

  return auditBuiltCar(io, job.id, extPath, cpPath, job)
}

async function auditBuiltCar(io, id, extPath, cpPath, job = {}) {
  const doc = await io.read(extPath)
  const extKB = +(statSync(extPath).size / 1024).toFixed(1)
  const cpKB = +(statSync(cpPath).size / 1024).toFixed(1)
  const totKB = +(extKB + cpKB).toFixed(1)

  const xf = (m, p) => [
    m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
    m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
    m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
  ]
  const boundsOf = (pts) => {
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]
    for (const p of pts) for (let k = 0; k < 3; k++) { if (p[k] < lo[k]) lo[k] = p[k]; if (p[k] > hi[k]) hi[k] = p[k] }
    return { lo, hi, size: hi.map((v, i) => v - lo[i]), center: hi.map((v, i) => (v + lo[i]) / 2) }
  }

  const byName = new Map()
  for (const n of doc.getRoot().listNodes()) byName.set(n.getName(), n)
  const getVerts = (node) => {
    const pts = []
    if (!node || !node.getMesh()) return pts
    const wm = node.getWorldMatrix()
    const v = [0, 0, 0]
    for (const p of node.getMesh().listPrimitives()) {
      const pos = p.getAttribute('POSITION'); if (!pos) continue
      for (let i = 0; i < pos.getCount(); i++) { pos.getElement(i, v); pts.push(xf(wm, v)) }
    }
    return pts
  }

  let paintTris = 0, flipped = 0, totalTris = 0
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh(); if (!mesh) continue
    const wm = node.getWorldMatrix()
    for (const p of mesh.listPrimitives()) {
      const pos = p.getAttribute('POSITION'), norm = p.getAttribute('NORMAL'), idx = p.getIndices()
      const cnt = idx ? idx.getCount() : pos.getCount()
      totalTris += Math.round(cnt / 3)
      if (p.getMaterial()?.getName() !== 'paint') continue
      const p0 = [0, 0, 0], p1 = [0, 0, 0], p2 = [0, 0, 0], n0 = [0, 0, 0], n1 = [0, 0, 0], n2 = [0, 0, 0]
      for (let i = 0; i + 2 < cnt; i += 3) {
        const i0 = idx ? idx.getScalar(i) : i, i1 = idx ? idx.getScalar(i + 1) : i + 1, i2 = idx ? idx.getScalar(i + 2) : i + 2
        pos.getElement(i0, p0); pos.getElement(i1, p1); pos.getElement(i2, p2)
        const w0 = xf(wm, p0), w1 = xf(wm, p1), w2 = xf(wm, p2)
        norm.getElement(i0, n0); norm.getElement(i1, n1); norm.getElement(i2, n2)
        const ax = w1[0] - w0[0], ay = w1[1] - w0[1], az = w1[2] - w0[2]
        const bx = w2[0] - w0[0], by = w2[1] - w0[1], bz = w2[2] - w0[2]
        const fx = ay * bz - az * by, fy = az * bx - ax * bz, fz = ax * by - ay * bx, fl = Math.hypot(fx, fy, fz)
        if (fl < 1e-8) continue
        const anx = (n0[0] + n1[0] + n2[0]) / 3, any = (n0[1] + n1[1] + n2[1]) / 3, anz = (n0[2] + n1[2] + n2[2]) / 3, nl = Math.hypot(anx, any, anz)
        paintTris++
        if (nl > 1e-4 && (fx * anx + fy * any + fz * anz) / (fl * nl) < -0.1) flipped++
      }
    }
  }

  const issues = []
  if (totKB > 600) issues.push(`OVER_600KB(${totKB})`)
  if (paintTris < 50) issues.push(`LOW_PAINT(${paintTris})`)
  const flipPct = paintTris ? +(flipped * 100 / paintTris).toFixed(1) : 0
  if (flipPct > 1.5) issues.push(`FLIP(${flipPct}%)`)

  const wheels = {}
  let maxDrift = 0, maxOrbit = 0, maxBounce = 0
  for (const tag of ['fl', 'fr', 'rl', 'rr']) {
    const wn = byName.get(`wheel_${tag}`)
    const cn = byName.get(`caliper_${tag}`)
    if (!wn) { issues.push(`MISS_${tag}`); continue }
    const wt = wn.getTranslation()
    const wPts = getVerts(wn)
    const cPts = getVerts(cn)
    const wb = boundsOf(wPts)
    const combPts = [...wPts, ...cPts]
    const cb = boundsOf(combPts)
    wheels[`wheel_${tag}`] = { sz: wb.size, cen: wb.center, minY: wb.lo[1] }
    const hubErr = Math.hypot(wb.center[0] - wt[0], wb.center[1] - wt[1], wb.center[2] - wt[2])
    const circErr = Math.abs(wb.size[1] - wb.size[2]) / ((wb.size[1] + wb.size[2]) / 2)
    let rollOrbit = 0, rollBounce = 0
    for (let deg = 15; deg < 360; deg += 15) {
      const r = (deg * Math.PI) / 180, cr = Math.cos(r), sr = Math.sin(r)
      const rotPts = wPts.map(([x, y, z]) => {
        const dy = y - wt[1], dz = z - wt[2]
        return [x, wt[1] + dy * cr - dz * sr, wt[2] + dy * sr + dz * cr]
      })
      const rb = boundsOf(rotPts)
      rollOrbit = Math.max(rollOrbit, Math.hypot(rb.center[1] - wb.center[1], rb.center[2] - wb.center[2]))
      rollBounce = Math.max(rollBounce, Math.abs(rb.lo[1] - wb.lo[1]))
    }
    let steerDrift = 0
    if (tag === 'fl' || tag === 'fr') {
      const ang = (28 * Math.PI) / 180
      for (const sgn of [-1, 1]) {
        const ca = Math.cos(sgn * ang), sa = Math.sin(sgn * ang)
        const rotPts = combPts.map(([x, y, z]) => {
          const dx = x - wt[0], dz = z - wt[2]
          return [wt[0] + dx * ca + dz * sa, y, wt[2] - dx * sa + dz * ca]
        })
        const rb = boundsOf(rotPts)
        steerDrift = Math.max(steerDrift, Math.hypot(rb.center[0] - cb.center[0], rb.center[2] - cb.center[2]))
      }
    }
    maxDrift = Math.max(maxDrift, steerDrift)
    maxOrbit = Math.max(maxOrbit, rollOrbit)
    maxBounce = Math.max(maxBounce, rollBounce)
    if (wb.size[0] > 0.46) issues.push(`WIDE(${tag}:${wb.size[0].toFixed(2)})`)
    if (hubErr > 0.015) issues.push(`HUB(${tag}:${hubErr.toFixed(3)})`)
    if (circErr > 0.09) issues.push(`CIRC(${tag}:${(circErr * 100).toFixed(1)}%)`)
    if (steerDrift > 0.025) issues.push(`DRIFT(${tag}:${steerDrift.toFixed(3)})`)
    if (rollOrbit > 0.018) issues.push(`ROLL_ORBIT(${tag}:${rollOrbit.toFixed(3)})`)
    if (rollBounce > 0.018) issues.push(`ROLL_BOUNCE(${tag}:${rollBounce.toFixed(3)})`)
    if (Math.abs(wb.lo[1]) > 0.06) issues.push(`Y0(${tag}:${wb.lo[1].toFixed(3)})`)
  }
  const b = getBounds(doc.getRoot().listScenes()[0])
  const dims = b.max.map((v, i) => +(v - b.min[i]).toFixed(2))
  return { id, extKB, cpKB, totKB, totalTris, dims, yMin: +b.min[1].toFixed(3), paintTris, flipPct, maxDrift: +maxDrift.toFixed(4), maxOrbit: +maxOrbit.toFixed(4), maxBounce: +maxBounce.toFixed(4), issues }
}

const seat = (left, height, aft, reach, drop, diameter, cluster, tilt) =>
  ({ left, height, aft, reach, drop, diameter, cluster, tilt })

// =========================================================================
// REDO-B BLUEPRINTS — 5 LEGACY PROCEDURAL CARS UPGRADED TO 1:1 GLBs!
// =========================================================================
export const REDOB_CARS = [
  {
    id: 'tundra',
    kind: 'raw',
    rawDir: 'toyota-tundra-2017',
    forward: '-z',
    targetLength: 5.81,
    targetTris: 16500,
    maxPaintTris: 10500,
    maxGlassTris: 2600,
    maxLightPrimTris: 2200,
    paintSimpError: 0.026,
    simplifyWheelRims: true,
    maxWheelPrimTris: 1000,
    dropDeepInteriorOnHeavy: true,
    // Skip SketchUp duplicate backface material `material` (410k duplicate backfaces!)
    skipMaterials: ['material'],
    skipNodePatterns: [/camera/i],
    clipWheelXToTire: true,
    maxHubY: 1.05,
    rules: {
      Matte__FF808: 'paint',
      'Mat_rancher..016': 'tire',
      Color_B01: 'rim',
      'Mat_rancher..000': 'undercarriage',
      d_glass__tra: 'glass',
      black__spec: 'glass',
      Color_F02: 'glass',
      black__env_3: 'chrome',
      Color_D02: 'chrome',
      Color_C07: 'chrome',
      Color_B02: 'chrome',
      Color_C04: 'light_tail',
      Color_A07: 'light_tail',
      Color_C03: 'light_tail',
      vehiclelight: 'light_tail',
      'vehiclelight.001': 'light_head',
      Color_G07: 'light_head',
      Color_H07: 'light_amber',
      Color_C05: 'light_amber',
      Color_B05: 'light_amber',
      black__env_5: 'trim',
      Matte__FF161: 'trim',
      Matte__FF0B0: 'trim',
      Color_E04: 'trim',
      Color_E06: 'interior',
    },
    cockpit: {
      width: 2.03, height: 1.94, cowlZ: -0.92, headerZ: -0.34, cowlY: 1.38,
      seat: seat(0.417, 1.641, -0.108, 0.564, 0.372, 0.39, 0.827, 0.36),
      cockpitArchetype: 'luxury-suv-wide', drivetrainKind: 'ice', defaultHex: '#c99b64', paintFinish: 'solid',
    },
  },
  {
    id: 'etron',
    kind: 'raw',
    rawDir: 'audi-etron-2020',
    forward: '-z',
    targetLength: 4.90,
    targetTris: 28000,
    maxPaintTris: 18000,
    clipWheelXToTire: true,
    includeWheelChrome: true,
    maxHubY: 0.96,
    rules: {
      M5_CarPaint: 'paint',
      tire_mat4: 'tire',
      rimDark: 'rim',
      M5_Disc: 'brake_disc',
      M5_Brake: 'caliper',
      M5_WindowGlasses: 'glass',
      M5_LampGlasses: 'glass',
      M5_WhiteLight: 'light_head',
      M5_RedLamp: 'light_tail',
      Material_27: 'light_amber',
      chrome: 'chrome',
      chromeBrushed: 'chrome',
      chrome2: 'chrome',
      silver: 'chrome',
      white: 'light_head',
      plasticblack: 'trim',
      grey: 'trim',
      plasticGlossy: 'trim',
      plasticGlossyB: 'trim',
      Material_42: 'trim',
      Black_Bottom: 'undercarriage',
      leatherB: 'interior',
      plastic_int: 'interior',
    },
    cockpit: {
      width: 1.94, height: 1.63, cowlZ: -0.78, headerZ: -0.22, cowlY: 1.15,
      seat: seat(0.392, 1.376, 0.017, 0.552, 0.353, 0.375, 0.796, 0.301),
      cockpitArchetype: 'lucid-glass-cockpit', drivetrainKind: 'ev', defaultHex: '#acb7cb', paintFinish: 'metallic',
    },
  },
  {
    id: '135i',
    kind: 'sculpt',
    targetLength: 4.37,
    buildSculpt: () => buildBmw135iConvertibleNodes(),
    cockpit: {
      width: 1.75, height: 1.41, cowlZ: -0.68, headerZ: -0.14, cowlY: 0.94,
      seat: seat(0.368, 1.182, 0.156, 0.54, 0.34, 0.368, 0.755, 0.256),
      cockpitArchetype: 'euro-driver-cockpit', drivetrainKind: 'ice', defaultHex: '#f3ede1', paintFinish: 'solid',
    },
  },
  {
    id: 'z3m',
    kind: 'sculpt',
    targetLength: 4.03,
    buildSculpt: () => buildZ3MCoupeNodes('s54'),
    cockpit: {
      width: 1.74, height: 1.28, cowlZ: -0.42, headerZ: 0.12, cowlY: 0.88,
      seat: seat(0.361, 1.094, 0.325, 0.522, 0.339, 0.375, 0.738, 0.266),
      cockpitArchetype: 'euro-driver-cockpit', drivetrainKind: 'ice', defaultHex: '#9662dc', paintFinish: 'metallic',
    },
  },
  {
    id: 'z3m99',
    kind: 'sculpt',
    targetLength: 4.025,
    buildSculpt: () => buildZ3MCoupeNodes('s52'),
    cockpit: {
      width: 1.74, height: 1.28, cowlZ: -0.42, headerZ: 0.12, cowlY: 0.88,
      seat: seat(0.361, 1.094, 0.325, 0.522, 0.339, 0.375, 0.738, 0.266),
      cockpitArchetype: 'euro-driver-cockpit', drivetrainKind: 'ice', defaultHex: '#2864b5', paintFinish: 'metallic',
    },
  },
]

// =========================================================================
// CLI ENTRY
// =========================================================================
const args = process.argv.slice(2)
const io = await createForgeIO()
const jobs = args.length ? REDOB_CARS.filter((c) => args.includes(c.id)) : REDOB_CARS

const results = []
for (const job of jobs) {
  try {
    const r = job.kind === 'sculpt' ? await processSculptRedoCar(io, job) : await processRawRedoCar(io, job)
    results.push(r)
    const status = r.issues.length ? `WARN(${r.issues.join(',')})` : 'PASS'
    console.log(
      `[${status}] ${r.id.padEnd(10)} ext:${String(r.extKB).padStart(5)} KB + cp:${String(r.cpKB).padStart(4)} KB = ${String(r.totKB).padStart(5)} KB | ` +
      `tris:${String(r.totalTris).padStart(6)} dim:${r.dims.join('x')} y0:${r.yMin} | flip:${r.flipPct}% drift:${r.maxDrift} roll:${r.maxOrbit}/${r.maxBounce}`,
    )
  } catch (err) {
    console.error(`[FAIL] ${job.id}: ${err.message}`)
    results.push({ id: job.id, totKB: 0, issues: ['CRASH:' + err.message] })
  }
}

const bad = results.filter((r) => r.issues.length > 0)
const maxKB = Math.max(...results.map((r) => r.totKB || 0))
console.log(`\nRedo-B built ${results.length} cars. Max combined: ${maxKB.toFixed(1)} KB. Issues: ${bad.length}`)
if (bad.length) {
  for (const b of bad) console.log(`  ISSUE ${b.id}: ${b.issues.join(', ')}`)
  process.exitCode = 1
}
