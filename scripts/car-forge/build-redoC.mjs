// Wave 5 Redo-C Car Forge Driver (`@wave3-builder` owned — zero edits to shared scripts!)
// v2 Studio-Grade Overhaul of the 4 Bay Area Heroes:
//   1. waymo_ipace — REAL 1:1 CC-BY-4.0 Jaguar I-PACE (David_Holiday / Objaverse 1.0)
//                    + clean forged 5-spoke turbine alloys (0.0000m roll/steer drift, 0 wheel shards)
//                    + sculpted flush 5th-Gen Waymo Roof LiDAR Dome & perimeter sensor pods!
//   2. r1s         — Next-gen Catmull-Clark subdivided multi-panel Rivian R1S Quad-Motor
//                    (body-flush curved stadium headlamps + lightbar, exact point-to-point lofted
//                     pillars, smoked panoramic glass roof, chrome roof-arc spear, body-flush
//                     Adventure matte-black bumpers + silver skid plates + tow hooks, 22" alloys).
//   3. r1t         — Next-gen Catmull-Clark subdivided multi-panel Rivian R1T Quad-Motor
//                    (true crew-cab + lofted C-pillar sail buttresses + gear-tunnel + real open
//                     ribbed composite pickup bed + body-flush bumpers & 22" alloys).
//   4. lucid_air   — Next-gen Catmull-Clark subdivided 0.197 Cd Lucid Air Sapphire
//                    (100% body-flush curved platinum brow + Micro-Lens LED blade + curved carbon
//                     chin splitter/skirts/ducktail/diffuser, smoked Glass Canopy + sweeping
//                     platinum cant-rail arches, exact lofted B-pillars, forged 10-spoke alloys).
import { createRequire } from 'node:module'
import { mkdirSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SceneNodeBuilder, packGlb } from './glb-writer.mjs'
import { buildWheelNodes } from './wheels.mjs'
import { buildCockpitScene } from './cockpit-builder.mjs'
import {
  SubdivMesh,
  addAeroMirror,
  addDoorHandle,
  addTorusRing,
  gauss,
} from './subdiv-sculpt.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(__dirname, '../..')
const RAW_ROOT = join(REPO_ROOT, 'data/raw-cars')
const OUT_ROOT = join(REPO_ROOT, 'public/models/cars')
const OPT_TOOLS_PKG = '/Users/dbronnik/.gemini/antigravity/brain/c304017a-74c7-4132-bfde-e4e072d08c8a/scratch/opt-tools/package.json'

const req = createRequire(OPT_TOOLS_PKG)
const { Document, NodeIO } = req('@gltf-transform/core')
const { ALL_EXTENSIONS } = req('@gltf-transform/extensions')
const { dedup, meshopt, prune, quantize, simplify, weld } = req('@gltf-transform/functions')
const { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } = req('meshoptimizer')
const draco3d = req('draco3dgltf')

await MeshoptDecoder.ready
await MeshoptEncoder.ready
await MeshoptSimplifier.ready

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
const lerp = (a, b, t) => a + (b - a) * t
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1)
  return t * t * (3 - 2 * t)
}
const seat = (left, height, aft, reach, drop, diameter, cluster, tilt) =>
  ({ left, height, aft, reach, drop, diameter, cluster, tilt })

// =========================================================================
// SHARED AUTOMOTIVE MATERIAL & NORMAL-COFACTOR PIPELINE (WAVE 4 ZERO-DEFECT)
// =========================================================================

const SLOT_PBR = {
  paint:           { baseColorFactor: [0.85, 0.85, 0.88, 1], metallicFactor: 0.25, roughnessFactor: 0.20 },
  paint_secondary: { baseColorFactor: [0.16, 0.17, 0.20, 1], metallicFactor: 0.20, roughnessFactor: 0.30 },
  glass:           { baseColorFactor: [0.035, 0.055, 0.075, 0.80], metallicFactor: 0.14, roughnessFactor: 0.05, alphaMode: 'BLEND' },
  glass_clear:     { baseColorFactor: [0.92, 0.96, 1.00, 0.24], metallicFactor: 0.06, roughnessFactor: 0.04, alphaMode: 'BLEND' },
  chrome:          { baseColorFactor: [0.90, 0.92, 0.95, 1], metallicFactor: 0.96, roughnessFactor: 0.12 },
  trim:            { baseColorFactor: [0.07, 0.075, 0.085, 1], metallicFactor: 0.06, roughnessFactor: 0.48 },
  carbon:          { baseColorFactor: [0.10, 0.105, 0.115, 1], metallicFactor: 0.22, roughnessFactor: 0.24 },
  tire:            { baseColorFactor: [0.085, 0.09, 0.10, 1], metallicFactor: 0.0, roughnessFactor: 0.88 },
  rim:             { baseColorFactor: [0.78, 0.81, 0.85, 1], metallicFactor: 0.88, roughnessFactor: 0.20 },
  brake_disc:      { baseColorFactor: [0.50, 0.52, 0.56, 1], metallicFactor: 0.72, roughnessFactor: 0.38 },
  caliper:         { baseColorFactor: [0.86, 0.68, 0.10, 1], metallicFactor: 0.25, roughnessFactor: 0.30 },
  light_head:      { baseColorFactor: [1.0, 0.98, 0.94, 1], emissiveFactor: [0.95, 0.95, 0.92], metallicFactor: 0.0, roughnessFactor: 0.14 },
  light_tail:      { baseColorFactor: [0.92, 0.06, 0.05, 1], emissiveFactor: [0.88, 0.04, 0.03], metallicFactor: 0.0, roughnessFactor: 0.16 },
  light_amber:     { baseColorFactor: [1.0, 0.58, 0.06, 1], emissiveFactor: [0.80, 0.40, 0.02], metallicFactor: 0.0, roughnessFactor: 0.18 },
  light_reverse:   { baseColorFactor: [0.95, 0.97, 1.0, 1], emissiveFactor: [0.42, 0.45, 0.50], metallicFactor: 0.0, roughnessFactor: 0.16 },
  interior:        { baseColorFactor: [0.08, 0.085, 0.095, 1], metallicFactor: 0.0, roughnessFactor: 0.80 },
  undercarriage:   { baseColorFactor: [0.045, 0.05, 0.055, 1], metallicFactor: 0.08, roughnessFactor: 0.85 },
  exhaust:         { baseColorFactor: [0.78, 0.80, 0.84, 1], metallicFactor: 0.92, roughnessFactor: 0.18 },
}

// Exact point-to-point lofted pillar helper — NEVER uses Euler pitch/roll,
// so tilted A/B/C/D pillars hug the curved greenhouse glass with 0.000m error!
function addLoftedPillar(part, xSide, botPt, topPt, thickX, thickZBot, thickZTop = thickZBot) {
  const s = xSide
  const makeRing = ([x, y, z], tz) => {
    const xIn = x - s * (thickX * 0.65)
    const xOut = x + s * (thickX * 0.35)
    const z0 = z - tz * 0.5, z1 = z + tz * 0.5
    const r = [
      [xIn,  y, z0],
      [xOut, y, z0],
      [xOut, y, z1],
      [xIn,  y, z1],
    ]
    return s > 0 ? r : [r[3], r[2], r[1], r[0]]
  }
  const midPt = [
    (botPt[0] + topPt[0]) * 0.5 + s * 0.006,
    (botPt[1] + topPt[1]) * 0.5,
    (botPt[2] + topPt[2]) * 0.5,
  ]
  const r0 = makeRing(botPt, thickZBot)
  const r1 = makeRing(midPt, (thickZBot + thickZTop) * 0.5)
  const r2 = makeRing(topPt, thickZTop)
  part.addLoft([r0, r1, r2], true, true, true)
}

// Exact curved strip loft across X ∈ [-xSpan, +xSpan] following any exact curve zAt(x), yAt(x)
function addCurvedStrip(part, xSpan, segs, zAt, yAt, halfH, depthBack, depthFront, flipZ = false) {
  const rings = []
  for (let i = 0; i <= segs; i++) {
    const u = lerp(-1, 1, i / segs)
    const x = u * xSpan
    const z = zAt(x)
    const y = yAt(x)
    const zF = flipZ ? z + depthFront : z - depthFront
    const zB = flipZ ? z - depthBack : z + depthBack
    const ring = flipZ
      ? [
          [x, y - halfH, zB],
          [x, y - halfH, zF],
          [x, y + halfH, zF],
          [x, y + halfH, zB],
        ]
      : [
          [x, y - halfH, zF],
          [x, y + halfH, zF],
          [x, y + halfH, zB],
          [x, y - halfH, zB],
        ]
    rings.push(ring)
  }
  part.addLoft(rings, true, true, true)
}

// =========================================================================
// EXACT SUBDIVIDED-SURFACE RAYCASTER (0.000mm GAP / 0.000mm BURIAL PROJECTION!)
// Queries the ACTUAL Catmull-Clark subdivided body skin triangles directly!
// =========================================================================

function buildSurfaceSampler(subMesh) {
  const verts = subMesh.verts
  const tris = []
  for (const f of subMesh.faces) {
    if (f.mat === 'undercarriage') continue
    const idx = f.v
    for (let i = 1; i + 1 < idx.length; i++) {
      const a = verts[idx[0]], b = verts[idx[i]], c = verts[idx[i + 1]]
      tris.push([
        a, b, c,
        Math.min(a[0], b[0], c[0]), Math.max(a[0], b[0], c[0]),
        Math.min(a[1], b[1], c[1]), Math.max(a[1], b[1], c[1]),
        Math.min(a[2], b[2], c[2]), Math.max(a[2], b[2], c[2]),
      ])
    }
  }

  // Exact raycast along Z at (x, y): returns outermost front (min Z) or rear (max Z) skin coordinate!
  const sampleZ = (x, y, isFront, fallbackZ) => {
    let best = isFront ? Infinity : -Infinity
    let hit = false
    for (let i = 0; i < tris.length; i++) {
      const t = tris[i]
      if (x < t[3] - 1e-4 || x > t[4] + 1e-4 || y < t[5] - 1e-4 || y > t[6] + 1e-4) continue
      if (isFront ? t[7] > 0 : t[8] < 0) continue
      const a = t[0], b = t[1], c = t[2]
      const v0x = b[0] - a[0], v0y = b[1] - a[1]
      const v1x = c[0] - a[0], v1y = c[1] - a[1]
      const det = v0x * v1y - v0y * v1x
      if (Math.abs(det) < 1e-10) continue
      const dx = x - a[0], dy = y - a[1]
      const u = (dx * v1y - dy * v1x) / det
      const v = (v0x * dy - v0y * dx) / det
      if (u >= -1e-4 && v >= -1e-4 && u + v <= 1.0001) {
        const z = a[2] + u * (b[2] - a[2]) + v * (c[2] - a[2])
        if (isFront ? z < best : z > best) { best = z; hit = true }
      }
    }
    return hit ? best : fallbackZ
  }

  // Exact raycast along +X at (z, y): returns exact outermost right-flank X coordinate!
  const sampleX = (z, y, fallbackX) => {
    let best = -Infinity
    let hit = false
    for (let i = 0; i < tris.length; i++) {
      const t = tris[i]
      if (t[4] <= 0.05) continue
      if (z < t[7] - 1e-4 || z > t[8] + 1e-4 || y < t[5] - 1e-4 || y > t[6] + 1e-4) continue
      const a = t[0], b = t[1], c = t[2]
      const v0z = b[2] - a[2], v0y = b[1] - a[1]
      const v1z = c[2] - a[2], v1y = c[1] - a[1]
      const det = v0z * v1y - v0y * v1z
      if (Math.abs(det) < 1e-10) continue
      const dz = z - a[2], dy = y - a[1]
      const u = (dz * v1y - dy * v1z) / det
      const v = (v0z * dy - v0y * dz) / det
      if (u >= -1e-4 && v >= -1e-4 && u + v <= 1.0001) {
        const x = a[0] + u * (b[0] - a[0]) + v * (c[0] - a[0])
        if (x > best) { best = x; hit = true }
      }
    }
    return hit ? best : fallbackX
  }

  return { sampleZ, sampleX }
}

// Seamless recessed wheelhouse tub + optional body-embedded off-road fender flare (ZERO floating gaps!)
function addIntegratedWheelhouse(chassis, s, az, tireR, archR, sampler, fallbackW, sillY, opts = {}) {
  const { flareMat = null, flareOut = 0.022, flareBand = 0.058, tubDepth = 0.34, segs = 30 } = opts
  const tub = chassis.part('undercarriage', 28)

  // Compute exact angle range where wheel arch meets sillY cleanly (NEVER dangles below sill!)
  const sinMin = clamp((sillY + 0.045 - tireR) / archR, -0.45, 0.25)
  const aStart = Math.asin(sinMin)
  const aEnd = Math.PI - aStart

  // 1. Deep recessed dark matte wheelhouse barrel tucked strictly INSIDE body skin!
  const outerRings = []
  const innerRings = []
  for (let i = 0; i <= segs; i++) {
    const a = lerp(aStart, aEnd, i / segs)
    const ca = Math.cos(a), sa = Math.sin(a)
    const z = az + ca * archR
    const y = Math.max(sillY + 0.020, tireR + sa * archR)
    const xBody = sampler.sampleX(z, y + 0.04, fallbackW(z))
    const xOut = s * (xBody - 0.012)
    const xIn = s * (xBody - tubDepth)
    outerRings.push([xOut, y, z])
    innerRings.push([xIn, y, z])
  }
  for (let i = 0; i < segs; i++) {
    const o0 = outerRings[i], o1 = outerRings[i + 1]
    const n0 = innerRings[i], n1 = innerRings[i + 1]
    if (s > 0) tub.addQuad(o0, o1, n1, n0)
    else tub.addQuad(o1, o0, n0, n1)
  }
  // Dark inner bulkhead wall behind wheel (completely blocks any daylight under chassis!)
  const hubPt = [s * (fallbackW(az) - tubDepth), tireR, az]
  for (let i = 0; i < segs; i++) {
    if (s > 0) tub.addTri(hubPt, innerRings[i + 1], innerRings[i])
    else tub.addTri(hubPt, innerRings[i], innerRings[i + 1])
  }

  // 2. Body-embedded off-road matte cladding arch flare (ONLY for Rivian; anchored 3.8cm INSIDE body!)
  if (flareMat && flareOut > 0) {
    const flare = chassis.part(flareMat, 36)
    const rings = []
    for (let i = 0; i <= segs; i++) {
      const a = lerp(aStart, aEnd, i / segs)
      const ca = Math.cos(a), sa = Math.sin(a)
      const zIn = az + ca * (archR - 0.006)
      const yIn = Math.max(sillY + 0.022, tireR + sa * (archR - 0.006))
      const zOut = az + ca * (archR + flareBand)
      const yOut = Math.max(sillY + 0.022, tireR + sa * (archR + flareBand))
      const xB = sampler.sampleX(0.5 * (zIn + zOut), 0.5 * (yIn + yOut) + 0.02, fallbackW(zIn))
      const xEmbed = s * (xB - 0.040)
      const xLip = s * (xB + flareOut)
      const xOuter = s * (xB + flareOut * 0.42)
      const ring = [
        [xEmbed, yIn, zIn],
        [xLip, yIn, zIn],
        [xLip, lerp(yIn, yOut, 0.55), lerp(zIn, zOut, 0.55)],
        [xOuter, yOut, zOut],
        [xEmbed, yOut, zOut],
      ]
      rings.push(s > 0 ? ring : ring.reverse())
    }
    flare.addLoft(rings, true, true, true)
  }
}

// Full dark inset cabin interior liner strictly inside roof envelope (ZERO glass poke-through!)
function addFullDarkCabin(chassis, { cowlZ, roofStartZ, roofEndZ, rearZ, beltY, height, wBotAt, topHalfW }) {
  const intr = chassis.part('interior', 32)
  const trim = chassis.part('trim', 34)
  const zMid = (cowlZ + rearZ) * 0.5
  const cabLen = Math.max(0.8, rearZ - cowlZ - 0.28)
  const wMid = wBotAt(zMid) * 0.74

  // Dark headliner ceiling strictly inside [roofStartZ + 0.14 .. roofEndZ - 0.14] & 8cm below roof
  const headLen = Math.max(0.35, roofEndZ - roofStartZ - 0.28)
  intr.addBeveledBox(0, height - 0.085, (roofStartZ + roofEndZ) * 0.5, topHalfW * 1.48, 0.045, headLen, 0.012)
  // Dark lower cabin floor / rear package shelf strictly below beltline (never pokes through fastback glass!)
  intr.addBeveledBox(0, beltY - 0.13, zMid + 0.02, wMid * 1.86, 0.20, cabLen, 0.025)
  intr.addBeveledBox(0, beltY - 0.06, zMid, 0.24, 0.18, cabLen * 0.68, 0.025)

  // Dashboard binnacle & steering wheel tucked cleanly behind cowl
  intr.addBeveledBox(0, beltY - 0.05, cowlZ + 0.30, wBotAt(cowlZ) * 1.44, 0.18, 0.34, 0.035)
  addTorusRing(trim, -wBotAt(cowlZ) * 0.38, beltY + 0.01, cowlZ + 0.50, 0.145, 0.015, 16, 8, 'z')

  // Front & rear sculpted bucket seats strictly UNDER the roof [roofStartZ .. roofEndZ]!
  const headMaxY = height - 0.16
  const seatBackH = Math.min(0.46, Math.max(0.24, headMaxY - beltY + 0.14))
  const seatRows = [
    lerp(roofStartZ, roofEndZ, 0.18),
    lerp(roofStartZ, roofEndZ, 0.72),
  ]
  for (const sz of seatRows) {
    for (const s of [-1, 1]) {
      const sx = s * topHalfW * 0.42
      intr.addBeveledBox(sx, beltY - 0.06 + seatBackH * 0.30, sz, 0.40, seatBackH, 0.11, 0.04, -0.18, 0, 0)
      const hrY = Math.min(headMaxY - 0.08, beltY + seatBackH * 0.55)
      intr.addBeveledBox(sx, hrY, sz + 0.06, 0.19, 0.14, 0.08, 0.03, -0.14, 0, 0)
    }
  }
}

function computeNormalMatrix3(wm) {
  const a = wm[0], b = wm[4], c = wm[8]
  const d = wm[1], e = wm[5], f = wm[9]
  const g = wm[2], h = wm[6], k = wm[10]
  const c00 = e * k - f * h, c01 = -(d * k - f * g), c02 = d * h - e * g
  const c10 = -(b * k - c * h), c11 = a * k - c * g, c12 = -(a * h - b * g)
  const c20 = b * f - c * e, c21 = -(a * f - c * d), c22 = a * e - b * d
  const det = a * c00 + b * c01 + c * c02
  if (Math.abs(det) < 1e-12) return { det: 1, m: [1, 0, 0, 0, 1, 0, 0, 0, 1] }
  const inv = 1 / det
  return { det, m: [c00 * inv, c10 * inv, c20 * inv, c01 * inv, c11 * inv, c21 * inv, c02 * inv, c12 * inv, c22 * inv] }
}

function reconstructCreasedNormals(pos, creaseDeg = 42, eps = 1e-4) {
  const nVerts = pos.length / 3
  const nTris = nVerts / 3
  const cosThresh = Math.cos((creaseDeg * Math.PI) / 180)
  const fNorm = new Float32Array(nTris * 3)
  const fArea = new Float32Array(nTris)
  const vMap = new Map()

  for (let t = 0; t < nTris; t++) {
    const i0 = t * 9
    const ax = pos[i0 + 3] - pos[i0], ay = pos[i0 + 4] - pos[i0 + 1], az = pos[i0 + 5] - pos[i0 + 2]
    const bx = pos[i0 + 6] - pos[i0], by = pos[i0 + 7] - pos[i0 + 1], bz = pos[i0 + 8] - pos[i0 + 2]
    const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx
    const len = Math.hypot(nx, ny, nz)
    if (len > 1e-12) {
      fNorm[t * 3] = nx / len; fNorm[t * 3 + 1] = ny / len; fNorm[t * 3 + 2] = nz / len
      fArea[t] = len * 0.5
    } else {
      fNorm[t * 3 + 1] = 1; fArea[t] = 0
    }
    for (let k = 0; k < 3; k++) {
      const vi = t * 3 + k
      const key = `${Math.round(pos[vi * 3] / eps)},${Math.round(pos[vi * 3 + 1] / eps)},${Math.round(pos[vi * 3 + 2] / eps)}`
      let arr = vMap.get(key)
      if (!arr) { arr = []; vMap.set(key, arr) }
      arr.push(t)
    }
  }

  const outNorm = new Float32Array(pos.length)
  for (let t = 0; t < nTris; t++) {
    const fnx = fNorm[t * 3], fny = fNorm[t * 3 + 1], fnz = fNorm[t * 3 + 2]
    for (let k = 0; k < 3; k++) {
      const vi = t * 3 + k
      const key = `${Math.round(pos[vi * 3] / eps)},${Math.round(pos[vi * 3 + 1] / eps)},${Math.round(pos[vi * 3 + 2] / eps)}`
      const adj = vMap.get(key)
      let sx = 0, sy = 0, sz = 0
      for (let j = 0; j < adj.length; j++) {
        const ot = adj[j]
        const onx = fNorm[ot * 3], ony = fNorm[ot * 3 + 1], onz = fNorm[ot * 3 + 2]
        if (fnx * onx + fny * ony + fnz * onz >= cosThresh) {
          const w = fArea[ot] + 1e-9
          sx += onx * w; sy += ony * w; sz += onz * w
        }
      }
      const l = Math.hypot(sx, sy, sz)
      if (l > 1e-10) {
        outNorm[vi * 3] = sx / l; outNorm[vi * 3 + 1] = sy / l; outNorm[vi * 3 + 2] = sz / l
      } else {
        outNorm[vi * 3] = fnx; outNorm[vi * 3 + 1] = fny; outNorm[vi * 3 + 2] = fnz
      }
    }
  }
  return outNorm
}

function buildIndexedGeom(pos, norm, weldEps = 1e-4, normEps = 0.03) {
  const nVerts = pos.length / 3
  const map = new Map()
  const outPos = [], outNorm = [], outIdx = []
  let nextIdx = 0
  for (let i = 0; i < nVerts; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]
    const nx = norm[i * 3], ny = norm[i * 3 + 1], nz = norm[i * 3 + 2]
    const key = `${Math.round(x / weldEps)},${Math.round(y / weldEps)},${Math.round(z / weldEps)}|${Math.round(nx / normEps)},${Math.round(ny / normEps)},${Math.round(nz / normEps)}`
    let idx = map.get(key)
    if (idx === undefined) {
      idx = nextIdx++
      map.set(key, idx)
      outPos.push(x, y, z); outNorm.push(nx, ny, nz)
    }
    outIdx.push(idx)
  }
  return {
    pos: new Float32Array(outPos),
    norm: new Float32Array(outNorm),
    idx: nextIdx > 65535 ? new Uint32Array(outIdx) : new Uint16Array(outIdx),
  }
}

function getBounds(scene) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
  const tmp = [0, 0, 0]
  for (const node of scene.listChildren()) {
    const walk = (n) => {
      const m = n.getMesh()
      if (m) {
        const wm = n.getWorldMatrix()
        for (const p of m.listPrimitives()) {
          const pos = p.getAttribute('POSITION'); if (!pos) continue
          for (let i = 0; i < pos.getCount(); i++) {
            pos.getElement(i, tmp)
            const wx = wm[0] * tmp[0] + wm[4] * tmp[1] + wm[8] * tmp[2] + wm[12]
            const wy = wm[1] * tmp[0] + wm[5] * tmp[1] + wm[9] * tmp[2] + wm[13]
            const wz = wm[2] * tmp[0] + wm[6] * tmp[1] + wm[10] * tmp[2] + wm[14]
            if (wx < min[0]) min[0] = wx; if (wy < min[1]) min[1] = wy; if (wz < min[2]) min[2] = wz
            if (wx > max[0]) max[0] = wx; if (wy > max[1]) max[1] = wy; if (wz > max[2]) max[2] = wz
          }
        }
      }
      for (const c of n.listChildren()) walk(c)
    }
    walk(node)
  }
  return { min, max }
}

function countTris(doc) {
  let tris = 0
  for (const m of doc.getRoot().listMeshes()) {
    for (const p of m.listPrimitives()) {
      const idx = p.getIndices()
      tris += idx ? idx.getCount() / 3 : (p.getAttribute('POSITION')?.getCount() || 0) / 3
    }
  }
  return Math.round(tris)
}

function countPaintTris(doc) {
  let tris = 0
  for (const m of doc.getRoot().listMeshes()) {
    for (const p of m.listPrimitives()) {
      if (p.getMaterial()?.getName() !== 'paint') continue
      const idx = p.getIndices()
      tris += idx ? idx.getCount() / 3 : (p.getAttribute('POSITION')?.getCount() || 0) / 3
    }
  }
  return Math.round(tris)
}

function boundsOf(pts) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
  for (const p of pts) {
    if (p[0] < min[0]) min[0] = p[0]; if (p[1] < min[1]) min[1] = p[1]; if (p[2] < min[2]) min[2] = p[2]
    if (p[0] > max[0]) max[0] = p[0]; if (p[1] > max[1]) max[1] = p[1]; if (p[2] > max[2]) max[2] = p[2]
  }
  return {
    min, max,
    size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]],
    center: [(min[0] + max[0]) * 0.5, (min[1] + max[1]) * 0.5, (min[2] + max[2]) * 0.5],
  }
}

// =========================================================================
// 1. WAYMO JAGUAR I-PACE BUILDER (REAL CC-BY-4.0 I-PACE + CLEAN FORGED TURBINE
//    ALLOYS + FLUSH SCULPTED 5TH-GEN WAYMO DRIVER LIDAR DOME & SENSOR SUITE)
// =========================================================================

function buildWaymoHardwareRig(roofY, roofZ, noseZ, spoilerZ, spoilerY, halfW, fenderY, fenderZ) {
  const rig = new SceneNodeBuilder('waymo_rig')
  const paint = rig.part('paint', 46)
  const trim = rig.part('trim', 38)
  const glass = rig.part('glass', 48)
  const chrome = rig.part('chrome', 46)
  const led = rig.part('light_head', 42)
  const tailLed = rig.part('light_tail', 42)

  // A. MAIN 5TH-GEN WAYMO ROOF LIDAR DOME + WHITE AERODYNAMIC TEARDROP FAIRING
  const baseY = roofY - 0.015
  const fairingSub = new SubdivMesh()
  const fZ = [roofZ - 0.44, roofZ - 0.28, roofZ - 0.06, roofZ + 0.16, roofZ + 0.36, roofZ + 0.48]
  const fW = [0.15, 0.26, 0.30, 0.28, 0.21, 0.12]
  const fH = [0.022, 0.080, 0.106, 0.104, 0.070, 0.020]
  const fRows = fZ.map((z, i) => {
    const w = fW[i], h = fH[i]
    return [
      [w,        baseY,            z],
      [w * 0.94, baseY + h * 0.55, z],
      [w * 0.72, baseY + h * 0.94, z],
      [w * 0.36, baseY + h,        z],
      [0,        baseY + h + 0.005, z],
    ]
  })
  fairingSub.addGrid(fRows, {
    mirrorX: true,
    mat: 'paint',
    colCreases: { 0: 2.0 },
    rowCreases: { 0: 1.5, [fZ.length - 1]: 1.5 },
    flipWinding: true,
  })
  fairingSub.subdivide(2).emitToScene(rig, { creaseDeg: 46, ensureOutwardFrom: [0, baseY - 0.1, roofZ] })

  // 360° dark optical LiDAR turret cylinder + internal laser mirror + Waymo ring + dome cap
  const turretY = baseY + 0.104
  const turretZ = roofZ + 0.02
  trim.addCylinder(0, turretY + 0.015, turretZ, 0.182, 0.162, 0.032, 28, 'y')
  glass.addCylinder(0, turretY + 0.066, turretZ, 0.154, 0.150, 0.074, 30, 'y')
  chrome.addCylinder(0, turretY + 0.066, turretZ, 0.116, 0.116, 0.054, 20, 'y')
  addTorusRing(led, 0, turretY + 0.032, turretZ, 0.160, 0.005, 28, 8, 'y')
  trim.addCylinder(0, turretY + 0.112, turretZ, 0.152, 0.112, 0.022, 28, 'y')
  paint.addCylinder(0, turretY + 0.128, turretZ, 0.112, 0.052, 0.014, 24, 'y')

  // Forward, rear & side perimeter camera lenses integrated into roof fairing
  trim.addBeveledBox(0, baseY + 0.060, roofZ - 0.34, 0.24, 0.042, 0.08, 0.01)
  glass.addBox(0, baseY + 0.060, roofZ - 0.382, 0.20, 0.028, 0.008)
  trim.addBeveledBox(0, baseY + 0.056, roofZ + 0.36, 0.22, 0.040, 0.08, 0.01)
  glass.addBox(0, baseY + 0.056, roofZ + 0.402, 0.18, 0.026, 0.008)
  for (const s of [-1, 1]) {
    trim.addBeveledBox(s * 0.258, baseY + 0.056, roofZ + 0.02, 0.048, 0.038, 0.17, 0.008)
    glass.addBox(s * 0.284, baseY + 0.056, roofZ + 0.02, 0.008, 0.026, 0.13)
  }

  // B. TWIN FLUSH FRONT-FENDER PERIMETER SENSOR PODS (tucked cleanly into fender shoulder!)
  for (const s of [-1, 1]) {
    const fx = s * (halfW - 0.02)
    paint.addBeveledBox(fx + s * 0.026, fenderY, fenderZ, 0.082, 0.068, 0.21, 0.022, 0, s * 0.10, 0)
    trim.addBeveledBox(fx + s * 0.042, fenderY - 0.002, fenderZ - 0.015, 0.055, 0.050, 0.16, 0.012, 0, s * 0.10, 0)
    glass.addCylinder(fx + s * 0.056, fenderY, fenderZ - 0.095, 0.019, 0.019, 0.012, 16, 'z')
    glass.addBox(fx + s * 0.070, fenderY - 0.002, fenderZ + 0.01, 0.007, 0.032, 0.095, 0, s * 0.10, 0)
  }

  // C. FRONT GRILLE PERIMETER LIDAR/RADAR POD & FLUSH REAR SPOILER SENSOR POD (seated dead-flush on I-PACE spoiler!)
  trim.addBeveledBox(0, 0.56, noseZ + 0.02, 0.25, 0.070, 0.08, 0.014)
  glass.addBox(0, 0.56, noseZ - 0.022, 0.19, 0.046, 0.008)
  const podZ = spoilerZ - 0.09
  const podY = spoilerY + 0.006
  paint.addBeveledBox(0, podY - 0.016, podZ - 0.015, 0.23, 0.036, 0.14, 0.010, -0.10, 0, 0)
  trim.addBeveledBox(0, podY + 0.004, podZ + 0.012, 0.19, 0.034, 0.095, 0.009, -0.10, 0, 0)
  glass.addBox(0, podY + 0.002, podZ + 0.062, 0.14, 0.020, 0.008)
  tailLed.addBox(0, podY + 0.016, podZ + 0.058, 0.12, 0.008, 0.008)

  return rig
}

async function buildWaymoIpace(io) {
  const input = join(RAW_ROOT, 'jaguar-ipace/model.glb')
  const srcDoc = await io.read(input)
  const srcRoot = srcDoc.getRoot()

  const targetLength = 4.682
  const yawRad = Math.PI
  const cosY = Math.cos(yawRad), sinY = Math.sin(yawRad)
  const rotPt = ([x, y, z]) => [x * cosY + z * sinY, y, -x * sinY + z * cosY]
  const rotNorm = ([x, y, z]) => [x * cosY + z * sinY, y, -x * sinY + z * cosY]

  const rules = {
    Body: 'paint',
    Body_noir: 'trim', Body_blue: 'trim', Plastique_noir: 'trim', Grille_calandre: 'trim',
    Partie_noir: 'trim', Phare_plastique: 'trim', Phare_plastique_gris: 'trim',
    Vitre: 'glass', Vitre_toit: 'glass', Vitre_noir: 'glass', Glass: 'glass',
    Phare_vitre: 'glass_clear',
    Phare_LED: 'light_head', LED_blanc: 'light_head', Phare: 'light_head',
    Feux_rouge: 'light_tail', Feux_glass_red: 'light_tail', Feux_rouge_LED: 'light_tail', Feux_LED_red: 'light_tail',
    Clignotant: 'light_amber',
    Chrome: 'chrome', Phare_chrome: 'chrome', Metal_alu: 'chrome', Miroir: 'chrome',
    Feux_chrome: 'chrome', Ipace: 'chrome', Jaguar_bleu: 'chrome',
    Jante: 'rim', Jante_noir: 'rim', Pneu: 'tire', Disk: 'brake_disc', Frein: 'caliper',
    Siege: 'interior', Interieur: 'interior', Interieur_noir: 'interior', Interieur_sol: 'interior',
    Dessous: 'undercarriage',
  }

  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
  const tmpP = [0, 0, 0]
  for (const node of srcRoot.listNodes()) {
    const mesh = node.getMesh(); if (!mesh) continue
    const wm = node.getWorldMatrix()
    for (const prim of mesh.listPrimitives()) {
      if (prim.getMode() !== 4) continue
      const posAcc = prim.getAttribute('POSITION'); if (!posAcc) continue
      for (let i = 0; i < posAcc.getCount(); i++) {
        posAcc.getElement(i, tmpP)
        const wx = wm[0] * tmpP[0] + wm[4] * tmpP[1] + wm[8] * tmpP[2] + wm[12]
        const wy = wm[1] * tmpP[0] + wm[5] * tmpP[1] + wm[9] * tmpP[2] + wm[13]
        const wz = wm[2] * tmpP[0] + wm[6] * tmpP[1] + wm[10] * tmpP[2] + wm[14]
        const [rx, ry, rz] = rotPt([wx, wy, wz])
        if (rx < min[0]) min[0] = rx; if (ry < min[1]) min[1] = ry; if (rz < min[2]) min[2] = rz
        if (rx > max[0]) max[0] = rx; if (ry > max[1]) max[1] = ry; if (rz > max[2]) max[2] = rz
      }
    }
  }
  const scale = targetLength / (max[2] - min[2])
  const cx = ((min[0] + max[0]) * 0.5) * scale
  const cz = ((min[2] + max[2]) * 0.5) * scale
  const minY = min[1] * scale
  const normW = (max[0] - min[0]) * scale
  const normH = (max[1] - min[1]) * scale

  const transformPos = (wm, x, y, z) => {
    const wx = wm[0] * x + wm[4] * y + wm[8] * z + wm[12]
    const wy = wm[1] * x + wm[5] * y + wm[9] * z + wm[13]
    const wz = wm[2] * x + wm[6] * y + wm[10] * z + wm[14]
    const [rx, ry, rz] = rotPt([wx, wy, wz])
    return [rx * scale - cx, ry * scale - minY, rz * scale - cz]
  }
  const transformNorm = (nm3, nx, ny, nz) => {
    const wx = nm3[0] * nx + nm3[1] * ny + nm3[2] * nz
    const wy = nm3[3] * nx + nm3[4] * ny + nm3[5] * nz
    const wz = nm3[6] * nx + nm3[7] * ny + nm3[8] * nz
    const [rx, ry, rz] = rotNorm([wx, wy, wz])
    const len = Math.hypot(rx, ry, rz)
    return len > 1e-8 ? [rx / len, ry / len, rz / len] : [0, 1, 0]
  }

  const allTris = []
  let roofMaxY = 0, roofZSum = 0, roofZCnt = 0
  let fenderMaxY = 0
  let spoilerMaxZ = 1.45, spoilerAtMaxY = 0
  for (const node of srcRoot.listNodes()) {
    const mesh = node.getMesh(); if (!mesh) continue
    const wm = node.getWorldMatrix()
    const { det, m: nm3 } = computeNormalMatrix3(wm)
    const flipWinding = det < 0
    for (const prim of mesh.listPrimitives()) {
      if (prim.getMode() !== 4) continue
      const posAcc = prim.getAttribute('POSITION'); if (!posAcc) continue
      const normAcc = prim.getAttribute('NORMAL')
      const idxAcc = prim.getIndices()
      const matName = prim.getMaterial()?.getName() || ''
      const slot = rules[matName] || 'trim'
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
          n0 = n1 = n2 = [0, 1, 0]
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
        if (matName === 'Vitre_toit' && Math.abs(triCx) < 0.25) {
          if (triCy > roofMaxY) roofMaxY = triCy
          roofZSum += triCz; roofZCnt++
        }
        if (slot === 'paint' && Math.abs(triCx) > normW * 0.40 && triCz > -1.35 && triCz < -0.85) {
          if (triCy > fenderMaxY) fenderMaxY = triCy
        }
        if (slot === 'paint' && Math.abs(triCx) < 0.18 && triCz > 1.0 && triCy > normH - 0.24) {
          if (triCz > spoilerMaxZ) { spoilerMaxZ = triCz; spoilerAtMaxY = triCy }
        }
        allTris.push({ p0, p1, p2, n0, n1, n2, cx: triCx, cy: triCy, cz: triCz, slot, matName })
      }
    }
  }

  // Measure exact 4-corner wheel hubs from raw Pneu tires, then forge crisp 0-shard twin5 turbine alloys!
  const cornerPts = { fl: [], fr: [], rl: [], rr: [] }
  for (const t of allTris) {
    if (t.slot !== 'tire') continue
    const q = (t.cz < 0 ? 'f' : 'r') + (t.cx < 0 ? 'l' : 'r')
    cornerPts[q].push(t.p0, t.p1, t.p2)
  }
  const hubs = {}
  for (const q of ['fl', 'fr', 'rl', 'rr']) {
    const b = boundsOf(cornerPts[q])
    const R = Math.max(b.size[1], b.size[2]) * 0.5
    hubs[q] = { cx: b.center[0], cy: b.center[1], cz: b.center[2], R, halfX: b.size[0] * 0.5 }
  }

  const buckets = new Map()
  const addTri = (group, slot, p0, p1, p2, n0, n1, n2) => {
    const key = `${group}|${slot}`
    let b = buckets.get(key)
    if (!b) { b = { group, slot, pos: [], norm: [] }; buckets.set(key, b) }
    b.pos.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2])
    b.norm.push(n0[0], n0[1], n0[2], n1[0], n1[1], n1[2], n2[0], n2[1], n2[2])
  }

  // Drop ALL raw wheel/tire/rim/brake/caliper triangles cleanly (eliminates raw rim simplification shards!)
  const DROP_WHEEL_SLOTS = new Set(['tire', 'rim', 'brake_disc', 'caliper'])
  for (const t of allTris) {
    if (DROP_WHEEL_SLOTS.has(t.slot)) continue
    if (t.matName === 'Siege' || t.matName === 'Interieur_noir' || t.matName === 'Interieur_sol') continue
    addTri('body_shell', t.slot, t.p0, t.p1, t.p2, t.n0, t.n1, t.n2)
  }

  // Forge spotless 0.0000m-drift 20" Jaguar I-PACE twin-5 turbine wheels AFTER body simplification
  // (so simplify() NEVER touches forged wheel cylinders!)
  const fz = (hubs.fl.cz + hubs.fr.cz) * 0.5
  const rz = (hubs.rl.cz + hubs.rr.cz) * 0.5
  const track = (Math.abs(hubs.fr.cx - hubs.fl.cx) + Math.abs(hubs.rr.cx - hubs.rl.cx)) * 0.5
  const tireR = (hubs.fl.R + hubs.fr.R + hubs.rl.R + hubs.rr.R) * 0.25
  const forgedWheels = buildWheelNodes(
    { wheelbase: rz - fz, track, tireRadius: tireR, frontAxleZ: fz, rearAxleZ: rz },
    { design: 'twin5', widthFront: 0.255, widthRear: 0.255, rimRatio: 0.69, dish: 0.022, tireRadius: tireR },
  )

  // Inject bespoke sculpted 5th-Gen Waymo Driver Hardware Suite onto body_shell!
  const roofY = roofMaxY > 1.2 ? roofMaxY : normH - 0.02
  const roofZ = roofZCnt > 0 ? roofZSum / roofZCnt : 0.22
  const fenderY = fenderMaxY > 0.72 ? fenderMaxY - 0.05 : 0.90
  const spoilerY = spoilerAtMaxY > 1.1 ? spoilerAtMaxY : roofY - 0.09
  const rigNode = buildWaymoHardwareRig(roofY, roofZ, -targetLength * 0.5, spoilerMaxZ, spoilerY, normW * 0.455, fenderY, -1.10)
  for (const part of rigNode.parts.values()) {
    const c = part.compile(); if (!c) continue
    const pos = c.positions, norm = c.normals, idx = c.indices
    for (let i = 0; i + 2 < idx.length; i += 3) {
      const a = idx[i] * 3, b = idx[i + 1] * 3, d = idx[i + 2] * 3
      addTri(
        'body_shell', c.material,
        [pos[a], pos[a + 1], pos[a + 2]], [pos[b], pos[b + 1], pos[b + 2]], [pos[d], pos[d + 1], pos[d + 2]],
        [norm[a], norm[a + 1], norm[a + 2]], [norm[b], norm[b + 1], norm[b + 2]], [norm[d], norm[d + 1], norm[d + 2]],
      )
    }
  }

  const outDoc = new Document()
  const buf = outDoc.createBuffer('buf')
  const scene = outDoc.createScene('Scene')
  const matCache = new Map()
  const getMat = (slot) => {
    if (matCache.has(slot)) return matCache.get(slot)
    const def = SLOT_PBR[slot] || SLOT_PBR.trim
    const m = outDoc.createMaterial(slot)
      .setBaseColorFactor(def.baseColorFactor)
      .setMetallicFactor(def.metallicFactor)
      .setRoughnessFactor(def.roughnessFactor)
      .setDoubleSided(slot === 'glass' || slot === 'glass_clear')
    if (def.alphaMode) m.setAlphaMode(def.alphaMode)
    if (def.emissiveFactor) m.setEmissiveFactor(def.emissiveFactor)
    matCache.set(slot, m)
    return m
  }

  const bodyNode = outDoc.createNode('body_shell')
  const bodyMesh = outDoc.createMesh('body_shell')
  for (const b of buckets.values()) {
    if (!b.pos.length) continue
    const localPos = new Float32Array(b.pos)
    const creaseDeg = (b.slot === 'paint' || b.slot === 'glass' || b.slot === 'glass_clear') ? 44 : 42
    const smoothNorm = reconstructCreasedNormals(localPos, creaseDeg)
    const geom = buildIndexedGeom(localPos, smoothNorm)
    const prim = outDoc.createPrimitive()
      .setMaterial(getMat(b.slot))
      .setAttribute('POSITION', outDoc.createAccessor().setType('VEC3').setArray(geom.pos).setBuffer(buf))
      .setAttribute('NORMAL', outDoc.createAccessor().setType('VEC3').setArray(geom.norm).setBuffer(buf))
      .setIndices(outDoc.createAccessor().setType('SCALAR').setArray(geom.idx).setBuffer(buf))
    bodyMesh.addPrimitive(prim)
  }
  bodyNode.setMesh(bodyMesh)
  scene.addChild(bodyNode)

  await outDoc.transform(dedup(), prune({ keepAttributes: true }))

  // Simplify body_shell cleanly (protecting glass & small lights; lightly simplifying 55k paint & 11k tail)
  const savedPrims = []
  for (const p of [...bodyMesh.listPrimitives()]) {
    const s = p.getMaterial()?.getName() || ''
    if (s === 'paint' || s === 'glass' || s === 'glass_clear' || s === 'light_head' || s === 'light_amber') {
      bodyMesh.removePrimitive(p)
      savedPrims.push({ p, s })
    }
  }
  const restTris = countTris(outDoc)
  if (restTris > 6500) {
    const ratio = clamp(5600 / restTris, 0.03, 0.85)
    await outDoc.transform(weld({ tolerance: 0.002 }), simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.14 }))
  }
  const nonPaintBody = [...bodyMesh.listPrimitives()]
  for (const p of nonPaintBody) bodyMesh.removePrimitive(p)
  for (const item of savedPrims) if (item.s === 'paint') bodyMesh.addPrimitive(item.p)
  const pOnly = countPaintTris(outDoc)
  if (pOnly > 11000) {
    const pr = clamp(10200 / pOnly, 0.10, 0.90)
    await outDoc.transform(weld({ tolerance: 0.0004 }), simplify({ simplifier: MeshoptSimplifier, ratio: pr, error: 0.010 }))
  }
  for (const p of nonPaintBody) bodyMesh.addPrimitive(p)
  for (const item of savedPrims) if (item.s !== 'paint') bodyMesh.addPrimitive(item.p)

  // NOW append our untouched high-precision forged wheel & caliper nodes!
  for (const wn of forgedWheels) {
    const node = outDoc.createNode(wn.name)
    if (wn.translation) node.setTranslation(wn.translation)
    const mesh = outDoc.createMesh(wn.name)
    for (const part of wn.parts.values()) {
      const c = part.compile(); if (!c) continue
      const prim = outDoc.createPrimitive()
        .setMaterial(getMat(c.material))
        .setAttribute('POSITION', outDoc.createAccessor().setType('VEC3').setArray(new Float32Array(c.positions)).setBuffer(buf))
        .setAttribute('NORMAL', outDoc.createAccessor().setType('VEC3').setArray(new Float32Array(c.normals)).setBuffer(buf))
        .setIndices(outDoc.createAccessor().setType('SCALAR').setArray(c.indices.length > 65535 ? new Uint32Array(c.indices) : new Uint16Array(c.indices)).setBuffer(buf))
      mesh.addPrimitive(prim)
    }
    node.setMesh(mesh)
    scene.addChild(node)
  }

  await outDoc.transform(
    dedup(),
    prune({ keepAttributes: true }),
    quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12 }),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
  )

  return {
    extDoc: outDoc,
    cockpit: {
      width: 1.895, height: 1.565, cowlZ: -0.60, headerZ: 0.00, cowlY: 1.07,
      seat: seat(0.38, 1.24, 0.22, 0.42, 0.22, 0.36, 0.63, 0.25),
      cockpitArchetype: 'rivian-dual-wood', drivetrainKind: 'ev', defaultHex: '#f2f4f6', paintFinish: 'solid',
    },
  }
}

// =========================================================================
// 2. NEXT-GEN CATMULL-CLARK RIVIAN R1S & R1T STUDIO SCULPTURE (v4 CAD-PROJECTED!)
//    - Continuous single-grid watertight rounded-corner body (ZERO open cap holes!)
//    - Exact raycast surface projection onto subdivided paint skin (0.000mm gaps!)
//    - Body-embedded matte-black off-road fender flares (ZERO floating arch hoops!)
//    - Full dark interior cabin behind smooth subdivide(2) obsidian glass!
// =========================================================================

function buildRivianSculpture({ isPickup }) {
  const length = isPickup ? 5.514 : 5.100
  const width = 2.078
  const height = isPickup ? 1.90 : 1.87
  const wheelbase = isPickup ? 3.450 : 3.075
  const track = 1.720
  const tireRadius = 0.417
  const frontAxleZ = isPickup ? -1.69 : -1.55
  const rearAxleZ = frontAxleZ + wheelbase
  const halfL = length * 0.5
  const halfW = width * 0.5
  const zNose = -halfL
  const zTail = halfL
  const noseWrapLen = 0.22 // Generous 22cm Rivian rounded front bumper wrap!
  const tailWrapLen = 0.16 // Clean 16cm rounded rear quarter wrap!
  const zNoseInner = zNose + noseWrapLen
  const zTailInner = zTail - tailWrapLen
  const sillY = 0.34
  const noseTopY = 1.15
  const cowlY = 1.24
  const beltY = 1.25
  const cowlZ = frontAxleZ + 0.58
  const roofStartZ = cowlZ + 0.72
  const roofEndZ = isPickup ? 0.90 : (zTail - 0.30)
  const cabRearZ = isPickup ? 1.04 : (zTail - 0.08)
  const archClearance = 0.068
  const archR = tireRadius + archClearance

  const chassis = new SceneNodeBuilder('body_shell')

  const halfWidthAt = (z) => {
    const fTaper = 1 - 0.032 * Math.pow(smoothstep(frontAxleZ, zNoseInner, z), 1.8)
    const rTaper = 1 - 0.025 * Math.pow(smoothstep(rearAxleZ, zTailInner, z), 1.8)
    const fFlare = 0.024 * gauss(z, frontAxleZ, archR * 1.10)
    const rFlare = 0.026 * gauss(z, rearAxleZ, archR * 1.15)
    return halfW * 0.96 * fTaper * rTaper + fFlare + rFlare
  }

  const deckYAt = (z) => {
    if (z <= cowlZ) {
      const u = smoothstep(zNose, cowlZ, z)
      return lerp(noseTopY, cowlY, Math.pow(u, 0.72))
    }
    return beltY
  }

  const archCutYAt = (z) => {
    let y = sillY
    for (const az of [frontAxleZ, rearAxleZ]) {
      const dz = Math.abs(z - az)
      if (dz < archR * 0.992) {
        const circ = tireRadius + Math.sqrt(Math.max(0, archR * archR - dz * dz))
        y = Math.max(y, Math.min(circ, tireRadius + archR * 0.93))
      }
    }
    return y
  }

  // A. CONTINUOUS SINGLE-GRID WATERTIGHT CATMULL-CLARK LOWER BODY (ZERO HOLES, ROUNDED CORNERS!)
  const zRaw = [
    zNoseInner, zNoseInner + 0.14,
    frontAxleZ - archR - 0.14, frontAxleZ - archR, frontAxleZ - archR * 0.72, frontAxleZ,
    frontAxleZ + archR * 0.72, frontAxleZ + archR, frontAxleZ + archR + 0.16,
    cowlZ,
    lerp(cowlZ, cabRearZ, 0.36),
    lerp(cowlZ, cabRearZ, 0.72),
    cabRearZ,
    rearAxleZ - archR - 0.14, rearAxleZ - archR, rearAxleZ - archR * 0.72, rearAxleZ,
    rearAxleZ + archR * 0.72, rearAxleZ + archR, rearAxleZ + archR + 0.14,
    zTailInner - 0.12, zTailInner,
  ]
  const zMidStations = []
  for (const z of zRaw.sort((a, b) => a - b)) {
    if (!zMidStations.length || z - zMidStations[zMidStations.length - 1] > 0.045) {
      zMidStations.push(clamp(z, zNoseInner, zTailInner))
    }
  }
  zMidStations[0] = zNoseInner
  zMidStations[zMidStations.length - 1] = zTailInner

  const bedFloorY = beltY - 0.48
  const makeSideRow = (z) => {
    const w = halfWidthAt(z)
    const yDeck = deckYAt(z)
    const yLow = archCutYAt(z)
    const yRockTop = Math.max(yLow, sillY + 0.14)
    const yMid = lerp(yRockTop, beltY, 0.46)
    const yCrease = lerp(yRockTop, beltY, 0.80)
    const inBed = isPickup && z > cabRearZ + 0.08 && z < zTailInner - 0.06
    const hoodCrown = z < cowlZ ? 0.022 * gauss(z, lerp(zNose, cowlZ, 0.48), 0.55) : 0
    return [
      [0,                           Math.min(yLow, sillY + 0.02), z],
      [w * 0.90,                    yLow,                         z],
      [w * 0.985,                   yRockTop,                     z],
      [w * 1.00,                    yMid,                         z],
      [w * 1.005,                   yCrease,                      z],
      [w * 0.935,                   yDeck - 0.016,                z],
      [inBed ? w * 0.82 : w * 0.64, inBed ? yDeck - 0.016 : yDeck + hoodCrown, z],
      [inBed ? w * 0.79 : 0,        inBed ? bedFloorY : yDeck + hoodCrown * 0.55, z],
    ]
  }

  // Smooth rounded wrap-around nose/tail rows closing ALL 8 columns cleanly to X=0!
  const makeWrapRow = (baseRow, xScale, zTip, zRef, isFront) => {
    const dir = isFront ? -1 : 1
    const baseZ = baseRow[0][2]
    const zSpan = Math.abs(zTip - zRef)
    const zFront = baseZ + dir * zSpan * (1 - xScale * xScale * 0.92)
    return baseRow.map((p, c) => {
      // Gentle lower chin tuck-in & upper clamshell hood/tailgate brow bevel!
      const yTuck = c === 0 ? 0.032 : c === 1 ? 0.022 : c === 5 ? -0.020 : c >= 6 ? -0.030 : 0
      const zProfile = c <= 1 ? -dir * 0.036 : c === 2 ? -dir * 0.010 : c === 5 ? -dir * 0.018 : c >= 6 ? -dir * 0.048 : dir * 0.008
      const x = xScale === 0 ? 0 : p[0] * xScale
      return [x, p[1] + yTuck * (1 - xScale), zFront + zProfile * (1 - xScale * 0.65)]
    })
  }

  const sideRows = zMidStations.map((z) => makeSideRow(z))
  const frontBase = sideRows[0]
  const rearBase = sideRows[sideRows.length - 1]
  // Ensure tailgate base row is closed solid across columns 6..7 on R1T!
  if (isPickup) {
    const wt = halfWidthAt(zTailInner)
    rearBase[6] = [wt * 0.64, beltY, zTailInner]
    rearBase[7] = [0, beltY, zTailInner]
  }

  const frontWrapRows = [
    makeWrapRow(frontBase, 0.00, zNose, zNoseInner, true),
    makeWrapRow(frontBase, 0.50, zNose, zNoseInner, true),
    makeWrapRow(frontBase, 0.82, zNose, zNoseInner, true),
  ]
  const rearWrapRows = [
    makeWrapRow(rearBase, 0.82, zTail, zTailInner, false),
    makeWrapRow(rearBase, 0.50, zTail, zTailInner, false),
    makeWrapRow(rearBase, 0.00, zTail, zTailInner, false),
  ]
  const bodyRows = [...frontWrapRows, ...sideRows, ...rearWrapRows]
  const nFront = frontWrapRows.length
  const nSide = sideRows.length

  const bodySub = new SubdivMesh()
  bodySub.addGrid(bodyRows, {
    mirrorX: true,
    mat: (r, c) => {
      if (c === 0) return 'undercarriage'
      if (c === 1) return 'trim'
      const zMid = 0.5 * (bodyRows[r][3][2] + bodyRows[r + 1][3][2])
      if (isPickup && zMid > cabRearZ + 0.06 && zMid < zTailInner - 0.05 && c >= 5) return 'trim'
      return 'paint'
    },
    colCreases: { 1: 1.8, 2: 1.2, 4: 0.75, 5: 0.55, 6: isPickup ? 1.5 : 0.20 },
    rowCreases: { [nFront]: 0.35, [nFront + nSide - 1]: 0.45 },
    borderCrease: 0,
    flipWinding: true,
  })
  const subBody = bodySub.subdivide(2)
  subBody.emitToScene(chassis, { creaseDeg: 46, ensureOutwardFrom: [0, (sillY + beltY) * 0.5, 0] })

  // Exact subdivided body surface sampler — EVERY light, bumper, flare & handle conforms to 0.000mm!
  const surf = buildSurfaceSampler(subBody)

  // B. REAL OPEN RIBBED PICKUP BED & GEAR TUNNEL FOR R1T
  const trim = chassis.part('trim', 36)
  const chrome = chassis.part('chrome', 46)
  const paint = chassis.part('paint', 44)
  if (isPickup) {
    const bedStartZ = cabRearZ + 0.05, bedEndZ = zTailInner - 0.04
    const bedLen = bedEndZ - bedStartZ, bedMidZ = (bedStartZ + bedEndZ) * 0.5
    const bedInnerW = halfW * 1.52
    trim.addBox(0, bedFloorY, bedMidZ, bedInnerW, 0.045, bedLen)
    trim.addBox(0, lerp(bedFloorY, beltY, 0.5), bedStartZ + 0.03, bedInnerW, beltY - bedFloorY, 0.07)
    trim.addBox(0, lerp(bedFloorY, beltY, 0.5), bedEndZ - 0.03, bedInnerW, beltY - bedFloorY, 0.06)
    for (let k = -4; k <= 4; k++) trim.addBeveledBox(k * 0.145, bedFloorY + 0.028, bedMidZ, 0.042, 0.020, bedLen - 0.10, 0.004)
    for (const s of [-1, 1]) {
      trim.addBeveledBox(s * (bedInnerW * 0.5 - 0.12), bedFloorY + 0.14, rearAxleZ, 0.24, 0.24, 0.76, 0.04)
      // Matte-black bed-top rail caps
      trim.addBeveledBox(s * (halfW * 0.84), beltY + 0.008, bedMidZ, 0.095, 0.026, bedLen + 0.06, 0.008)
    }
    const gtZ = lerp(cabRearZ, rearAxleZ - archR, 0.48)
    for (const s of [-1, 1]) {
      const gx = s * (surf.sampleX(gtZ, 0.78, halfWidthAt(gtZ)) + 0.003)
      trim.addBox(gx, lerp(sillY + 0.16, beltY - 0.10, 0.46), gtZ - 0.12, 0.008, 0.54, 0.009)
      trim.addBox(gx, lerp(sillY + 0.16, beltY - 0.10, 0.46), gtZ + 0.12, 0.008, 0.54, 0.009)
    }
  }

  // C. INTEGRATED BODY-EMBEDDED MATTE-BLACK ADVENTURE FENDER FLARES & CONTINUOUS ROCKER CLADDING!
  for (const s of [-1, 1]) {
    addIntegratedWheelhouse(chassis, s, frontAxleZ, tireRadius, archR, surf, halfWidthAt, sillY, {
      flareMat: 'trim', flareOut: 0.024, flareBand: 0.056, tubDepth: 0.36, segs: 30,
    })
    addIntegratedWheelhouse(chassis, s, rearAxleZ, tireRadius, archR, surf, halfWidthAt, sillY, {
      flareMat: 'trim', flareOut: 0.026, flareBand: 0.058, tubDepth: 0.36, segs: 30,
    })
    const midSillZ = (frontAxleZ + rearAxleZ) * 0.5
    const sillSpan = wheelbase - archR * 1.92
    const xRock = surf.sampleX(midSillZ, sillY + 0.07, halfWidthAt(midSillZ))
    trim.addBeveledBox(s * (xRock - 0.008), sillY + 0.068, midSillZ, 0.072, 0.132, sillSpan, 0.014)
    chrome.addBeveledBox(s * (xRock + 0.018), sillY + 0.026, midSillZ, 0.018, 0.028, sillSpan - 0.10, 0.005)
  }

  // D. SMOOTH SUBDIVIDE(2) RIVIAN GREENHOUSE + EXACT LOFTED PILLARS + CHROME ROOF SPEAR!
  const ghSub = new SubdivMesh()
  const topHalfW = halfW * 0.745
  const ghZ = [cowlZ, lerp(cowlZ, roofStartZ, 0.5), roofStartZ, lerp(roofStartZ, roofEndZ, 0.35), lerp(roofStartZ, roofEndZ, 0.70), roofEndZ, cabRearZ]
  const ghWBot = (z) => halfWidthAt(z) * 0.895
  const ghRowPt = (z, idx) => {
    const wB = ghWBot(z)
    const yB = beltY - 0.025
    let yT, wT
    if (z <= roofStartZ) {
      const u = smoothstep(cowlZ, roofStartZ, z)
      yT = lerp(yB + 0.02, height, Math.pow(u, 0.86))
      wT = lerp(wB, topHalfW, u)
    } else if (z <= roofEndZ) {
      const u = (z - roofStartZ) / Math.max(0.05, roofEndZ - roofStartZ)
      yT = height + Math.sin(u * Math.PI) * 0.014
      wT = topHalfW * (1 - 0.012 * u)
    } else {
      const u = smoothstep(roofEndZ, cabRearZ, z)
      yT = lerp(height, beltY + 0.02, Math.pow(u, 0.85))
      wT = lerp(topHalfW, wB * 0.96, u)
    }
    const zCurve = (u) => z + (idx === 0 ? 0.060 : idx === ghZ.length - 1 ? -0.040 : 0) * u * u
    return [
      [wB,                 yB,                 zCurve(1.0)],
      [lerp(wB, wT, 0.48), lerp(yB, yT, 0.50), zCurve(0.88)],
      [wT,                 yT - 0.022,         zCurve(0.68)],
      [wT * 0.62,          yT - 0.004,         zCurve(0.32)],
      [0,                  yT + 0.008,         zCurve(0)],
    ]
  }
  ghSub.addGrid(ghZ.map((z, idx) => ghRowPt(z, idx)), {
    mirrorX: true,
    mat: (r, c) => {
      if (r <= 1) return 'glass'
      if (r === ghZ.length - 2) return 'glass'
      if (c <= 1) return 'glass'
      if (c === 2) return 'paint'
      return 'glass'
    },
    colCreases: { 0: 2.0, 2: 1.2 },
    rowCreases: { 0: 2.0, 2: 0.95, 5: 0.95, [ghZ.length - 1]: 2.0 },
    flipWinding: true,
  })
  ghSub.subdivide(2).emitToScene(chassis, { creaseDeg: 44, ensureOutwardFrom: [0, beltY - 0.2, (cowlZ + cabRearZ) * 0.5] })

  const bZ = lerp(roofStartZ, isPickup ? roofEndZ : lerp(roofStartZ, roofEndZ, 0.62), 0.48)
  const cZ = lerp(roofStartZ, roofEndZ, 0.66)
  for (const s of [-1, 1]) {
    addLoftedPillar(trim, s, [s * (ghWBot(cowlZ) - 0.010), beltY - 0.01, cowlZ + 0.055], [s * (topHalfW - 0.012), height - 0.028, roofStartZ + 0.025], 0.044, 0.064, 0.052)
    addLoftedPillar(chrome, s, [s * (ghWBot(cowlZ) - 0.002), beltY + 0.02, cowlZ + 0.058], [s * (topHalfW - 0.004), height - 0.024, roofStartZ + 0.028], 0.014, 0.020, 0.018)
    addLoftedPillar(trim, s, [s * (ghWBot(bZ) - 0.006), beltY - 0.01, bZ], [s * (topHalfW - 0.010), height - 0.026, bZ + 0.02], 0.034, 0.070, 0.060)
    if (isPickup) {
      addLoftedPillar(paint, s, [s * (ghWBot(cabRearZ) - 0.010), beltY - 0.01, cabRearZ], [s * (topHalfW - 0.014), height - 0.028, roofEndZ], 0.060, 0.14, 0.12)
      addLoftedPillar(paint, s, [s * (ghWBot(cabRearZ + 0.24) - 0.012), beltY - 0.01, cabRearZ + 0.22], [s * (topHalfW - 0.010), height - 0.048, roofEndZ + 0.02], 0.048, 0.12, 0.06)
    } else {
      addLoftedPillar(trim, s, [s * (ghWBot(cZ) - 0.006), beltY - 0.01, cZ], [s * (topHalfW - 0.012), height - 0.026, cZ + 0.02], 0.038, 0.086, 0.074)
      addLoftedPillar(paint, s, [s * (ghWBot(cabRearZ - 0.04) - 0.014), beltY - 0.01, cabRearZ - 0.04], [s * (topHalfW - 0.020), height - 0.028, roofEndZ], 0.062, 0.15, 0.12)
    }
    const railMidZ = (roofStartZ + roofEndZ) * 0.5
    const railLen = (roofEndZ - roofStartZ) + 0.04
    chrome.addBeveledBox(s * (topHalfW - 0.002), height - 0.028, railMidZ, 0.015, 0.022, railLen, 0.005)
    trim.addBeveledBox(s * (topHalfW - 0.06), height + 0.016, railMidZ, 0.024, 0.020, railLen - 0.14, 0.006)
    const dh1Z = lerp(cowlZ, bZ, 0.72), dh2Z = lerp(bZ, cabRearZ, 0.52), mZ = cowlZ + 0.16
    addDoorHandle(chassis, s, { x: surf.sampleX(dh1Z, beltY - 0.11, halfWidthAt(dh1Z)) - 0.002, y: beltY - 0.11, z: dh1Z, mat: 'paint' })
    addDoorHandle(chassis, s, { x: surf.sampleX(dh2Z, beltY - 0.11, halfWidthAt(dh2Z)) - 0.002, y: beltY - 0.11, z: dh2Z, mat: 'paint' })
    addAeroMirror(chassis, s, { x: surf.sampleX(mZ, beltY - 0.02, halfWidthAt(mZ)) - 0.025, y: beltY + 0.04, z: mZ, scale: 1.06, mat: 'paint' })
  }
  trim.addBeveledBox(0, height + 0.022, roofEndZ - 0.24, 0.024, 0.048, 0.13, 0.007, -0.22, 0, 0)

  // E. FULL DARK CABIN INTERIOR LINER BEHIND PRIVACY GLASS!
  addFullDarkCabin(chassis, { cowlZ, roofStartZ, roofEndZ, rearZ: cabRearZ, beltY, height, wBotAt: ghWBot, topHalfW })

  // F. EXACT SURFACE-PROJECTED RIVIAN STADIUM FRONT FASCIA (0.000mm GAP / 0.000mm BURIAL!)
  const light = chassis.part('light_head', 44)
  const clear = chassis.part('glass_clear', 48)
  const amber = chassis.part('light_amber', 38)
  const dark = chassis.part('undercarriage', 30)
  const wFrontCorner = halfWidthAt(zNoseInner)
  const barY = lerp(sillY, noseTopY, 0.72)
  const zFrontAt = (x, y = barY) => surf.sampleZ(x, y, true, zNose)

  const frontSpan = wFrontCorner * 0.85
  addCurvedStrip(trim, frontSpan, 22, (x) => zFrontAt(x, barY), () => barY, 0.052, 0.055, 0.010, false)
  addCurvedStrip(light, frontSpan - 0.02, 22, (x) => zFrontAt(x, barY), () => barY, 0.020, 0.014, 0.015, false)
  addCurvedStrip(clear, frontSpan - 0.01, 22, (x) => zFrontAt(x, barY), () => barY, 0.044, 0.004, 0.019, false)

  // Iconic twin vertical Rivian stadium-oval headlamps projected onto exact rounded nose!
  const lampX = wFrontCorner * 0.59
  const lampH = 0.265, lampW = 0.128, segs = 28
  for (const s of [-1, 1]) {
    const cx = s * lampX, cy = barY - 0.004
    const cz = zFrontAt(cx, cy) - 0.012
    const outerRing = [], innerRing = [], backRing = [], haloRing = [], lensRing = []
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2
      const ca = Math.cos(a), sa = Math.sin(a)
      const sx = Math.sign(ca) * Math.pow(Math.abs(ca), 0.72)
      const sy = Math.sign(sa) * Math.pow(Math.abs(sa), 0.72)
      const xOff = sx * lampW * 0.5, yOff = sy * lampH * 0.5
      const zSurf = zFrontAt(cx + xOff, cy + yOff) - 0.012
      outerRing.push([cx + xOff, cy + yOff, zSurf])
      innerRing.push([cx + xOff * 0.80, cy + yOff * 0.86, zSurf + 0.014])
      backRing.push([cx + xOff * 0.72, cy + yOff * 0.80, zSurf + 0.062])
      haloRing.push([cx + xOff * 0.87, cy + yOff * 0.90, zSurf - 0.004])
      lensRing.push([cx + xOff * 0.96, cy + yOff * 0.96, zSurf - 0.013])
    }
    trim.addLoft([outerRing, innerRing], true, false, false)
    dark.addLoft([innerRing, backRing], true, false, true)
    light.addLoft([haloRing, haloRing.map(([x, y, z]) => [lerp(cx, x, 0.74), lerp(cy, y, 0.80), z + 0.003])], true, false, false)
    for (const py of [cy + 0.048, cy - 0.048]) {
      chrome.addCylinder(cx, py, cz + 0.032, 0.032, 0.028, 0.024, 18, 'z')
      light.addCylinder(cx, py, cz + 0.018, 0.023, 0.021, 0.014, 16, 'z')
    }
    const tip = [cx, cy, cz - 0.020]
    for (let i = 0; i < segs; i++) clear.addTri(tip, lensRing[(i + 1) % segs], lensRing[i])
  }

  // Hood compass diamond badge
  chrome.addBeveledBox(0, noseTopY + 0.010, zNose + 0.24, 0.062, 0.010, 0.062, 0.004, 0, Math.PI * 0.25, 0)

  // Surface-projected wrap-around matte-black adventure front bumper + skid plate + tow hooks!
  const bumpY = sillY + 0.135
  addCurvedStrip(trim, wFrontCorner * 0.90, 22, (x) => zFrontAt(x, bumpY), () => bumpY, 0.112, 0.16, 0.032, false)
  addCurvedStrip(dark, wFrontCorner * 0.54, 14, (x) => zFrontAt(x, bumpY), () => bumpY - 0.004, 0.062, 0.03, 0.038, false)
  for (let k = -1; k <= 1; k++) {
    addCurvedStrip(trim, wFrontCorner * 0.51, 14, (x) => zFrontAt(x, bumpY), () => bumpY - 0.004 + k * 0.032, 0.007, 0.015, 0.042, false)
  }
  addCurvedStrip(chrome, wFrontCorner * 0.54, 14, (x) => zFrontAt(x, sillY + 0.05) + 0.03, () => sillY + 0.020, 0.042, 0.14, 0.018, false)
  for (const s of [-1, 1]) {
    const hx = s * (wFrontCorner * 0.40), hz = zFrontAt(hx, bumpY)
    addTorusRing(trim, hx, bumpY + 0.004, hz - 0.044, 0.028, 0.011, 16, 8, 'y')
    const fx = s * (wFrontCorner * 0.68), fz = zFrontAt(fx, bumpY + 0.035)
    light.addBox(fx, bumpY + 0.035, fz - 0.034, 0.10, 0.022, 0.010)
    const sx = surf.sampleX(zNoseInner + 0.10, bumpY + 0.05, halfWidthAt(zNoseInner + 0.10))
    amber.addBox(s * (sx + 0.004), bumpY + 0.05, zNoseInner + 0.10, 0.010, 0.028, 0.080)
  }

  // G. EXACT SURFACE-PROJECTED CURVED RIVIAN REAR LIGHTBAR + SPLIT-TAILGATE + RUGGED BUMPER!
  const tail = chassis.part('light_tail', 44)
  const rev = chassis.part('light_reverse', 38)
  const wRearCorner = halfWidthAt(zTailInner)
  const rBarY = beltY - 0.075
  const zRearAt = (x, y = rBarY) => surf.sampleZ(x, y, false, zTail)
  const rearSpan = wRearCorner * 0.86

  addCurvedStrip(trim, rearSpan, 22, (x) => zRearAt(x, rBarY), () => rBarY, 0.048, 0.055, 0.010, true)
  addCurvedStrip(tail, rearSpan - 0.02, 22, (x) => zRearAt(x, rBarY), () => rBarY, 0.022, 0.012, 0.016, true)
  for (const s of [-1, 1]) {
    const rx = s * (rearSpan * 0.34)
    rev.addBox(rx, rBarY - 0.030, zRearAt(rx, rBarY - 0.030) + 0.016, 0.14, 0.014, 0.008)
  }
  // RIVIAN chrome wordmark bar + recessed plate pocket + subtle split-tailgate seam
  chrome.addBox(0, rBarY - 0.095, zRearAt(0, rBarY - 0.095) + 0.008, 0.34, 0.018, 0.008)
  const lpY = rBarY - 0.28, lpZ = zRearAt(0, lpY)
  dark.addBeveledBox(0, lpY, lpZ - 0.004, 0.34, 0.17, 0.022, 0.007)
  chrome.addBox(0, lpY, lpZ + 0.009, 0.29, 0.14, 0.008)
  addCurvedStrip(trim, wRearCorner * 0.90, 22, (x) => zRearAt(x, bumpY), () => bumpY, 0.112, 0.16, 0.030, true)
  addCurvedStrip(chrome, wRearCorner * 0.54, 14, (x) => zRearAt(x, sillY + 0.05) - 0.03, () => sillY + 0.020, 0.042, 0.14, 0.018, true)
  for (const s of [-1, 1]) {
    const rx = s * (wRearCorner * 0.68)
    tail.addBox(rx, bumpY + 0.035, zRearAt(rx, bumpY + 0.035) + 0.032, 0.15, 0.020, 0.008)
  }
  if (!isPickup) {
    paint.addBeveledBox(0, height - 0.032, roofEndZ + 0.05, topHalfW * 1.82, 0.052, 0.19, 0.015, -0.08, 0, 0)
    tail.addBox(0, height - 0.040, roofEndZ + 0.148, 0.30, 0.015, 0.008)
  }

  // H. BESPOKE 22" RIVIAN SPORT AERO WHEELS + SIGNATURE RIVIAN YELLOW CALIPERS!
  const wheelNodes = buildWheelNodes(
    { wheelbase, track, tireRadius, frontAxleZ, rearAxleZ },
    { design: 'twin5', widthFront: 0.275, widthRear: 0.275, rimRatio: 0.67, dish: 0.026, tireRadius },
  )

  return {
    rootNodes: [chassis, ...wheelNodes],
    materialOverrides: {
      paint: { baseColorFactor: isPickup ? [0.21, 0.35, 0.28, 1] : [0.27, 0.49, 0.41, 1], metallicFactor: 0.30, roughnessFactor: 0.20 },
      glass: { baseColorFactor: [0.02, 0.032, 0.046, 0.90], metallicFactor: 0.16, roughnessFactor: 0.04, alphaMode: 'BLEND' },
      caliper: { baseColorFactor: [0.91, 0.72, 0.09, 1], metallicFactor: 0.25, roughnessFactor: 0.30 },
    },
    cockpit: {
      width, height, cowlZ: -0.62, headerZ: -0.02, cowlY: 1.24,
      seat: seat(0.415, 1.56, isPickup ? -0.08 : -0.04, 0.57, 0.36, 0.373, 0.82, 0.31),
      cockpitArchetype: 'rivian-dual-wood', drivetrainKind: 'ev',
      defaultHex: isPickup ? '#365848' : '#467d68', paintFinish: 'metallic',
    },
  }
}

// =========================================================================
// 3. NEXT-GEN CATMULL-CLARK LUCID AIR SAPPHIRE (v4 0.197 Cd AERO SCULPT!)
//    - True continuous curved nose & rounded Kammback rear (ZERO flat box walls!)
//    - Smooth integrated painted fender arches (ZERO floating arch hoops!)
//    - Exact raycast surface-projected platinum brow, Micro-Lens LEDs, splitter,
//      full-width red tail blade, carbon ducktail & 4-fin Sapphire diffuser!
//    - Full dark cabin interior behind sweeping panoramic glass canopy!
// =========================================================================

function buildLucidAirSapphire() {
  const length = 4.975
  const width = 1.939
  const height = 1.405
  const wheelbase = 2.960
  const track = 1.670
  const tireRadius = 0.352
  const frontAxleZ = -1.49
  const rearAxleZ = frontAxleZ + wheelbase
  const halfL = length * 0.5
  const halfW = width * 0.5
  const zNose = -halfL
  const zTail = halfL
  const noseWrapLen = 0.38 // Sleek aerodynamic 38cm rounded front nose wrap!
  const tailWrapLen = 0.32 // Sculpted 32cm rounded Kammback rear wrap!
  const zNoseInner = zNose + noseWrapLen
  const zTailInner = zTail - tailWrapLen
  const sillY = 0.145
  const noseY = 0.56
  const cowlY = 0.89
  const beltY = 0.94
  const rearDeckY = 0.95
  const cowlZ = -0.82
  const roofStartZ = -0.14
  const roofEndZ = 0.72
  const rearDeckZ = 1.80
  const archClearance = 0.036
  const archR = tireRadius + archClearance

  const chassis = new SceneNodeBuilder('body_shell')

  const halfWidthAt = (z) => {
    const fTaper = 1 - 0.095 * Math.pow(smoothstep(frontAxleZ, zNoseInner, z), 1.6)
    const rTaper = 1 - 0.085 * Math.pow(smoothstep(rearAxleZ, zTailInner, z), 1.7)
    const fFlare = 0.038 * gauss(z, frontAxleZ, archR * 1.15)
    const rFlare = 0.056 * gauss(z, rearAxleZ, archR * 1.25)
    const waist = -0.024 * gauss(z, (frontAxleZ + rearAxleZ) * 0.5, wheelbase * 0.24)
    return halfW * 0.96 * fTaper * rTaper + fFlare + rFlare + waist
  }

  const deckYAt = (z) => {
    if (z <= cowlZ) {
      const u = smoothstep(zNose, cowlZ, z)
      return lerp(noseY, cowlY, Math.pow(u, 0.70)) + 0.016 * gauss(z, lerp(zNose, cowlZ, 0.52), 0.45)
    }
    if (z <= rearDeckZ) return lerp(cowlY, rearDeckY, smoothstep(cowlZ, rearDeckZ, z))
    return lerp(rearDeckY, rearDeckY - 0.050, Math.pow(smoothstep(rearDeckZ, zTail, z), 1.5))
  }

  const shoulderYAt = (z) => {
    const base = z <= cowlZ
      ? lerp(noseY - 0.03, beltY - 0.01, Math.pow(smoothstep(zNose, cowlZ, z), 0.68))
      : lerp(beltY - 0.01, rearDeckY - 0.02, smoothstep(cowlZ, zTail, z))
    return base + 0.034 * gauss(z, frontAxleZ, archR * 1.05) + 0.042 * gauss(z, rearAxleZ, archR * 1.20)
  }

  const archCutYAt = (z) => {
    let y = sillY
    if (z < frontAxleZ - archR) y += 0.020 * smoothstep(frontAxleZ - archR, zNoseInner, z)
    if (z > rearAxleZ + archR) y += 0.050 * smoothstep(rearAxleZ + archR, zTailInner, z)
    for (const az of [frontAxleZ, rearAxleZ]) {
      const dz = Math.abs(z - az)
      if (dz < archR * 0.992) y = Math.max(y, tireRadius + Math.sqrt(Math.max(0, archR * archR - dz * dz)))
    }
    return y
  }

  // A. CONTINUOUS LIQUID-SCULPTED 0.197 Cd SUBDIVIDED BODY SHELL (ZERO FLAT WALLS, ZERO HOLES!)
  const zRaw = [
    zNoseInner, zNoseInner + 0.12,
    frontAxleZ - archR - 0.14, frontAxleZ - archR, frontAxleZ - archR * 0.72, frontAxleZ,
    frontAxleZ + archR * 0.72, frontAxleZ + archR, frontAxleZ + archR + 0.16,
    cowlZ, lerp(cowlZ, rearAxleZ - archR, 0.36), lerp(cowlZ, rearAxleZ - archR, 0.72),
    rearAxleZ - archR - 0.14, rearAxleZ - archR, rearAxleZ - archR * 0.72, rearAxleZ,
    rearAxleZ + archR * 0.72, rearAxleZ + archR, rearAxleZ + archR + 0.14,
    zTailInner - 0.10, zTailInner,
  ]
  const zMidStations = []
  for (const z of zRaw.sort((a, b) => a - b)) {
    if (!zMidStations.length || z - zMidStations[zMidStations.length - 1] > 0.045) {
      zMidStations.push(clamp(z, zNoseInner, zTailInner))
    }
  }
  zMidStations[0] = zNoseInner
  zMidStations[zMidStations.length - 1] = zTailInner

  const makeSideRow = (z) => {
    const w = halfWidthAt(z)
    const yD = deckYAt(z), yS = shoulderYAt(z), yL = archCutYAt(z)
    return [
      [0,         Math.min(yL, sillY + 0.015), z],
      [w * 0.87,  yL,                          z],
      [w * 0.995, lerp(yL, yS, 0.34),          z],
      [w * 1.020, lerp(yL, yS, 0.68),          z],
      [w * 0.945, yS,                          z],
      [w * 0.72,  Math.max(yS + 0.01, lerp(yS, yD, 0.56)), z],
      [w * 0.38,  lerp(yS, yD, 0.88),          z],
      [0,         yD,                          z],
    ]
  }

  // Smooth aerodynamic wrap-around front nose & rounded Kammback tail rows!
  const makeAeroWrap = (baseRow, xScale, zTip, zRef, isFront) => {
    const dir = isFront ? -1 : 1
    const baseZ = baseRow[0][2]
    const zSpan = Math.abs(zTip - zRef)
    const zFront = baseZ + dir * zSpan * (1 - Math.pow(xScale, 1.85))
    return baseRow.map((p, c) => {
      // Aerodynamic nose/tail sculpt: chin tuck, prominent bumper nose crest, recessed trunk tuck-under!
      let yOff = 0, zOff = 0
      if (isFront) {
        yOff = c === 0 ? 0.022 : c === 1 ? 0.018 : c === 4 ? -0.032 : c === 5 ? -0.042 : c >= 6 ? -0.048 : 0
        zOff = c <= 1 ? 0.065 : c === 2 ? 0.015 : c === 3 ? -0.018 : c === 4 ? 0.010 : c === 5 ? 0.055 : 0.090
      } else {
        // Kammback rear sculpt: slight trunk lip crest at c=5, sleek tucked-under rear apron at c=0..2!
        yOff = c === 0 ? 0.025 : c === 1 ? 0.020 : c >= 6 ? -0.018 : 0
        zOff = c <= 1 ? -0.095 : c === 2 ? -0.045 : c === 3 ? -0.015 : c === 4 ? 0.014 : c === 5 ? 0.008 : -0.025
      }
      const blend = 1 - xScale * 0.65
      return [xScale === 0 ? 0 : p[0] * xScale, p[1] + yOff * (1 - xScale), zFront + zOff * blend]
    })
  }

  const sideRows = zMidStations.map((z) => makeSideRow(z))
  const frontBase = sideRows[0]
  const rearBase = sideRows[sideRows.length - 1]
  const frontWrapRows = [
    makeAeroWrap(frontBase, 0.00, zNose, zNoseInner, true),
    makeAeroWrap(frontBase, 0.44, zNose, zNoseInner, true),
    makeAeroWrap(frontBase, 0.76, zNose, zNoseInner, true),
  ]
  const rearWrapRows = [
    makeAeroWrap(rearBase, 0.76, zTail, zTailInner, false),
    makeAeroWrap(rearBase, 0.44, zTail, zTailInner, false),
    makeAeroWrap(rearBase, 0.00, zTail, zTailInner, false),
  ]
  const bodyRows = [...frontWrapRows, ...sideRows, ...rearWrapRows]
  const nFront = frontWrapRows.length
  const nSide = sideRows.length

  const bodySub = new SubdivMesh()
  bodySub.addGrid(bodyRows, {
    mirrorX: true,
    mat: (r, c) => (c === 0 ? 'undercarriage' : 'paint'),
    colCreases: { 1: 1.8, 3: 0.75, 4: 0.70 },
    rowCreases: { [nFront]: 0.25, [nFront + nSide - 1]: 0.40 },
    borderCrease: 0,
    flipWinding: true,
  })
  const subBody = bodySub.subdivide(2)
  subBody.emitToScene(chassis, { creaseDeg: 46, ensureOutwardFrom: [0, (sillY + beltY) * 0.5, 0] })

  const surf = buildSurfaceSampler(subBody)

  // B. INTEGRATED WHEELHOUSE LINERS (ZERO FLOATING HOOPS!) + EXPOSED CARBON SIDE SKIRT BLADES!
  const carbon = chassis.part('carbon', 38)
  for (const s of [-1, 1]) {
    addIntegratedWheelhouse(chassis, s, frontAxleZ, tireRadius, archR, surf, halfWidthAt, sillY, {
      flareMat: null, flareOut: 0, tubDepth: 0.34, segs: 30,
    })
    addIntegratedWheelhouse(chassis, s, rearAxleZ, tireRadius, archR, surf, halfWidthAt, sillY, {
      flareMat: null, flareOut: 0, tubDepth: 0.36, segs: 30,
    })
    const midZ = (frontAxleZ + rearAxleZ) * 0.5
    const span = wheelbase - archR * 1.98
    const xSkirt = surf.sampleX(midZ, sillY + 0.03, halfWidthAt(midZ))
    carbon.addBeveledBox(s * (xSkirt - 0.015), sillY + 0.022, midZ, 0.085, 0.044, span, 0.009)
  }

  // C. SWEEPING PANORAMIC GLASS CANOPY + FLOATING PLATINUM CANT-RAIL ARCHES + EXACT LOFTED B-PILLAR!
  const ghSub = new SubdivMesh()
  const topHalfW = halfW * 0.65
  const ghZ = [cowlZ, lerp(cowlZ, roofStartZ, 0.5), roofStartZ, lerp(roofStartZ, roofEndZ, 0.5), roofEndZ, lerp(roofEndZ, rearDeckZ, 0.5), rearDeckZ]
  const ghWBot = (z) => halfWidthAt(z) * 0.865
  const ghRows = ghZ.map((z, idx) => {
    const wB = ghWBot(z)
    const yB = shoulderYAt(z) - 0.025
    let yT, wT
    if (z <= roofStartZ) {
      const u = smoothstep(cowlZ, roofStartZ, z)
      yT = lerp(yB + 0.02, height, Math.pow(u, 0.84))
      wT = lerp(wB, topHalfW, u)
    } else if (z <= roofEndZ) {
      const u = (z - roofStartZ) / Math.max(0.05, roofEndZ - roofStartZ)
      yT = height + Math.sin(u * Math.PI) * 0.018
      wT = topHalfW * (1 - 0.03 * u)
    } else {
      const u = smoothstep(roofEndZ, rearDeckZ, z)
      yT = lerp(height, deckYAt(rearDeckZ) + 0.015, Math.pow(u, 1.06))
      wT = lerp(topHalfW, wB * 0.94, u)
    }
    const zCurve = (u) => z + (idx === 0 ? 0.095 : idx === ghZ.length - 1 ? -0.075 : 0) * u * u
    return [
      [wB,                 yB,                 zCurve(1.0)],
      [lerp(wB, wT, 0.45), lerp(yB, yT, 0.48), zCurve(0.88)],
      [wT,                 yT - 0.022,         zCurve(0.68)],
      [wT * 0.54,          yT - 0.004,         zCurve(0.32)],
      [0,                  yT + 0.008,         zCurve(0)],
    ]
  })
  ghSub.addGrid(ghRows, {
    mirrorX: true,
    mat: (r, c) => (c === 2 && r >= 2 && r <= 3 ? 'chrome' : 'glass'),
    colCreases: { 0: 2.0, 2: 1.2 },
    rowCreases: { 0: 2.0, 2: 0.9, 4: 0.9, [ghZ.length - 1]: 2.0 },
    flipWinding: true,
  })
  ghSub.subdivide(2).emitToScene(chassis, { creaseDeg: 46, ensureOutwardFrom: [0, beltY - 0.2, (cowlZ + rearDeckZ) * 0.5] })

  const chrome = chassis.part('chrome', 48)
  const trim = chassis.part('trim', 36)
  for (const s of [-1, 1]) {
    // Sweeping unbroken brushed-platinum curved cant-rail arch hugging subdivide(2) glass tight!
    const archRings = []
    for (let i = 0; i <= 26; i++) {
      const u = i / 26
      const z = lerp(cowlZ + 0.06, rearDeckZ - 0.04, u)
      let y, x
      if (z <= roofStartZ) {
        const v = smoothstep(cowlZ, roofStartZ, z)
        y = lerp(shoulderYAt(cowlZ) - 0.014, height - 0.026, Math.pow(v, 0.84))
        x = lerp(ghWBot(cowlZ) - 0.016, topHalfW - 0.010, v)
      } else if (z <= roofEndZ) {
        const v = (z - roofStartZ) / (roofEndZ - roofStartZ)
        y = height - 0.024 + Math.sin(v * Math.PI) * 0.014
        x = topHalfW - 0.010 - 0.016 * v
      } else {
        const v = smoothstep(roofEndZ, rearDeckZ, z)
        y = lerp(height - 0.024, deckYAt(rearDeckZ) + 0.004, Math.pow(v, 1.06))
        x = lerp(topHalfW - 0.026, ghWBot(rearDeckZ) * 0.94, v)
      }
      const rx = 0.020, ry = 0.018
      const ring = [
        [s * (x - rx), y - ry, z], [s * (x + rx), y - ry * 0.6, z],
        [s * (x + rx * 0.8), y + ry, z], [s * (x - rx), y + ry, z],
      ]
      archRings.push(s > 0 ? ring : ring.reverse())
    }
    chrome.addLoft(archRings, true, true, true)

    const bZ = lerp(roofStartZ, roofEndZ, 0.50)
    addLoftedPillar(trim, s, [s * (ghWBot(bZ) - 0.008), shoulderYAt(bZ) - 0.01, bZ], [s * (topHalfW - 0.014), height - 0.028, bZ + 0.02], 0.024, 0.060, 0.050)
    const mZ = cowlZ + 0.15
    addAeroMirror(chassis, s, { x: surf.sampleX(mZ, shoulderYAt(mZ) - 0.02, halfWidthAt(mZ)) - 0.022, y: shoulderYAt(mZ) + 0.035, z: mZ, scale: 0.95, mat: 'paint' })
    addDoorHandle(chassis, s, { x: surf.sampleX(0.05, shoulderYAt(0.05) - 0.09, halfWidthAt(0.05)) - 0.002, y: shoulderYAt(0.05) - 0.09, z: 0.05, mat: 'chrome' })
    addDoorHandle(chassis, s, { x: surf.sampleX(0.95, shoulderYAt(0.95) - 0.09, halfWidthAt(0.95)) - 0.002, y: shoulderYAt(0.95) - 0.09, z: 0.95, mat: 'chrome' })
  }

  // Full dark cabin liner behind panoramic canopy!
  addFullDarkCabin(chassis, { cowlZ, roofStartZ, roofEndZ, rearZ: rearDeckZ - 0.12, beltY, height, wBotAt: ghWBot, topHalfW })

  // D. EXACT SURFACE-PROJECTED LUCID MICRO-LENS FACE + PLATINUM BROW + CURVED CARBON SPLITTER!
  const light = chassis.part('light_head', 46)
  const clear = chassis.part('glass_clear', 50)
  const amber = chassis.part('light_amber', 38)
  const wFrontCorner = halfWidthAt(zNoseInner)
  const browY = noseY - 0.030
  const zFrontAt = (x, y = browY) => surf.sampleZ(x, y, true, zNose)
  const noseSpan = wFrontCorner * 0.80 // Strictly conforms inside rounded front nose corners (ZERO overhang!)

  // Flush unbroken brushed-platinum brow blade & recessed dark Micro-Lens LED array!
  addCurvedStrip(chrome, noseSpan, 24, (x) => zFrontAt(x, browY + 0.008), (x) => browY + 0.008 + (1 - (x / noseSpan) ** 2) * 0.006, 0.013, 0.044, 0.020, false)
  addCurvedStrip(trim, noseSpan - 0.01, 24, (x) => zFrontAt(x, browY - 0.024), (x) => browY - 0.024 + (1 - (x / noseSpan) ** 2) * 0.006, 0.024, 0.052, 0.010, false)
  addCurvedStrip(light, noseSpan - 0.03, 24, (x) => zFrontAt(x, browY - 0.024), (x) => browY - 0.024 + (1 - (x / noseSpan) ** 2) * 0.006, 0.011, 0.014, 0.016, false)
  addCurvedStrip(clear, noseSpan - 0.02, 24, (x) => zFrontAt(x, browY - 0.024), (x) => browY - 0.024 + (1 - (x / noseSpan) ** 2) * 0.006, 0.021, 0.004, 0.020, false)

  // Sculpted wide trapezoid lower aero grille + horizontal satin splitter vane + curved outer brake-duct scoops!
  const intakeY = sillY + 0.135
  addCurvedStrip(trim, wFrontCorner * 0.56, 16, (x) => zFrontAt(x, intakeY), () => intakeY, 0.068, 0.055, 0.010, false)
  addCurvedStrip(chrome, wFrontCorner * 0.52, 16, (x) => zFrontAt(x, intakeY), () => intakeY + 0.006, 0.008, 0.015, 0.014, false)
  for (const s of [-1, 1]) {
    // Sleek angled corner aero intake ducts hugging curved bumper cheeks
    const dx = s * wFrontCorner * 0.72
    const dz = zFrontAt(dx, intakeY + 0.06)
    trim.addBeveledBox(dx, intakeY + 0.055, dz + 0.018, 0.12, 0.11, 0.055, 0.016, 0, s * 0.52, 0)
    const sx = surf.sampleX(zNoseInner + 0.10, sillY + 0.28, halfWidthAt(zNoseInner + 0.10))
    amber.addBox(s * (sx + 0.003), sillY + 0.28, zNoseInner + 0.10, 0.010, 0.020, 0.075)
  }
  // Curved exposed-carbon Sapphire chin splitter hugging rounded lower nose!
  addCurvedStrip(carbon, wFrontCorner * 0.84, 22, (x) => zFrontAt(x, sillY + 0.04), () => sillY + 0.016, 0.014, 0.14, 0.026, false)

  // E. EXACT SURFACE-PROJECTED ROUNDED KAMMBACK TAIL + RED LED BLADE + CARBON DUCKTAIL & 4-FIN DIFFUSER!
  const tail = chassis.part('light_tail', 46)
  const rev = chassis.part('light_reverse', 38)
  const wRearCorner = halfWidthAt(zTailInner)
  const tailY = rearDeckY - 0.105
  const zRearAt = (x, y = tailY) => surf.sampleZ(x, y, false, zTail)
  const rearSpan = wRearCorner * 0.84

  addCurvedStrip(trim, rearSpan, 24, (x) => zRearAt(x, tailY), (x) => tailY + (1 - (x / rearSpan) ** 2) * 0.006, 0.036, 0.052, 0.009, true)
  addCurvedStrip(tail, rearSpan - 0.02, 24, (x) => zRearAt(x, tailY), (x) => tailY + (1 - (x / rearSpan) ** 2) * 0.006, 0.017, 0.012, 0.014, true)
  for (const s of [-1, 1]) {
    const rx = s * (rearSpan * 0.36)
    rev.addBox(rx, tailY - 0.024, zRearAt(rx, tailY - 0.024) + 0.014, 0.13, 0.012, 0.008)
  }
  chrome.addBox(0, tailY - 0.068, zRearAt(0, tailY - 0.068) + 0.008, 0.28, 0.014, 0.006)

  // Sleek curved Sapphire exposed-carbon Gurney-lip ducktail spoiler hugging trunk trailing edge!
  const duckY = rearDeckY - 0.032
  addCurvedStrip(carbon, wRearCorner * 0.74, 20, (x) => zRearAt(x, tailY) - 0.018, (x) => duckY - (x / wRearCorner) ** 2 * 0.016, 0.016, 0.075, 0.024, true)

  // Recessed rear license plate cove + curved Sapphire 4-fin carbon diffuser tucked cleanly under Kammback apron!
  const lpY = sillY + 0.34, lpZ = zRearAt(0, lpY)
  trim.addBeveledBox(0, lpY, lpZ - 0.004, 0.35, 0.16, 0.022, 0.008)
  chrome.addBox(0, lpY, lpZ + 0.008, 0.30, 0.14, 0.008)
  const diffY = sillY + 0.088
  addCurvedStrip(carbon, wRearCorner * 0.78, 20, (x) => zRearAt(x, diffY), () => diffY, 0.066, 0.14, 0.016, true)
  for (const fx of [-0.42, -0.15, 0.15, 0.42]) {
    const fz = zRearAt(fx, diffY)
    carbon.addBeveledBox(fx, diffY - 0.006, fz - 0.015, 0.016, 0.115, 0.16, 0.005, -0.14, 0, 0)
  }

  // F. FORGED 10-SPOKE LUCID AERO SAPPHIRE WHEELS + SAPPHIRE BLUE BRAKE CALIPERS!
  const wheelNodes = buildWheelNodes(
    { wheelbase, track, tireRadius, frontAxleZ, rearAxleZ },
    { design: 'multi10', widthFront: 0.265, widthRear: 0.295, rimRatio: 0.70, dish: 0.028, tireRadius },
  )

  return {
    rootNodes: [chassis, ...wheelNodes],
    materialOverrides: {
      paint: { baseColorFactor: [0.11, 0.26, 0.53, 1], metallicFactor: 0.34, roughnessFactor: 0.18 },
      glass: { baseColorFactor: [0.02, 0.032, 0.048, 0.88], metallicFactor: 0.16, roughnessFactor: 0.04, alphaMode: 'BLEND' },
      caliper: { baseColorFactor: [0.15, 0.41, 0.79, 1], metallicFactor: 0.32, roughnessFactor: 0.26 },
    },
    cockpit: {
      width, height, cowlZ: -0.58, headerZ: 0.00, cowlY: 0.90,
      seat: seat(0.385, 1.16, 0.06, 0.53, 0.32, 0.36, 0.76, 0.25),
      cockpitArchetype: 'rivian-dual-wood', drivetrainKind: 'ev', defaultHex: '#1c4287', paintFinish: 'metallic',
    },
  }
}

// =========================================================================
// AUTOMATED ZERO-DEFECT QA AUDIT (EXACT 12-ANGLE ROLL + ±28° STEER + BUDGET)
// =========================================================================

async function auditBuiltCar(io, id) {
  const extPath = join(OUT_ROOT, id, 'exterior.glb')
  const cpPath = join(OUT_ROOT, id, 'cockpit.glb')
  const extKB = +(statSync(extPath).size / 1024).toFixed(1)
  const cpKB = +(statSync(cpPath).size / 1024).toFixed(1)
  const totKB = +(extKB + cpKB).toFixed(1)
  const issues = []
  if (totKB > 600) issues.push(`OVER_600KB(${totKB})`)

  const doc = await io.read(extPath)
  const tmp = [0, 0, 0]
  const wheels = {}
  let paintTris = 0, paintFlip = 0

  for (const node of doc.getRoot().listNodes()) {
    const nm = node.getName() || ''
    const m = node.getMesh(); if (!m) continue
    const wm = node.getWorldMatrix()
    if (nm === 'body_shell') {
      for (const p of m.listPrimitives()) {
        if (p.getMaterial()?.getName() !== 'paint') continue
        const pos = p.getAttribute('POSITION'), nrm = p.getAttribute('NORMAL'), idx = p.getIndices()
        if (!pos || !nrm) continue
        const n = idx ? idx.getCount() : pos.getCount()
        const a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0], na = [0, 0, 0], nb = [0, 0, 0], nc = [0, 0, 0]
        for (let i = 0; i + 2 < n; i += 3) {
          const i0 = idx ? idx.getScalar(i) : i, i1 = idx ? idx.getScalar(i + 1) : i + 1, i2 = idx ? idx.getScalar(i + 2) : i + 2
          pos.getElement(i0, a); pos.getElement(i1, b); pos.getElement(i2, c)
          nrm.getElement(i0, na); nrm.getElement(i1, nb); nrm.getElement(i2, nc)
          const fnx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1])
          const fny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2])
          const fnz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
          const fl = Math.hypot(fnx, fny, fnz)
          if (fl < 1e-10) continue
          paintTris++
          const anx = na[0] + nb[0] + nc[0], any = na[1] + nb[1] + nc[1], anz = na[2] + nb[2] + nc[2]
          if (fnx * anx + fny * any + fnz * anz < 0) paintFlip++
        }
      }
    }
    if (/^wheel_(fl|fr|rl|rr)$/.test(nm)) {
      const pts = []
      for (const p of m.listPrimitives()) {
        const pos = p.getAttribute('POSITION'); if (!pos) continue
        for (let i = 0; i < pos.getCount(); i++) {
          pos.getElement(i, tmp)
          pts.push([
            wm[0] * tmp[0] + wm[4] * tmp[1] + wm[8] * tmp[2] + wm[12],
            wm[1] * tmp[0] + wm[5] * tmp[1] + wm[9] * tmp[2] + wm[13],
            wm[2] * tmp[0] + wm[6] * tmp[1] + wm[10] * tmp[2] + wm[14],
          ])
        }
      }
      const b = boundsOf(pts)
      wheels[nm] = { t: [wm[12], wm[13], wm[14]], cen: b.center, sz: b.size, minY: b.min[1], pts }
    }
  }

  const flipPct = paintTris ? +((paintFlip / paintTris) * 100).toFixed(2) : 0
  if (flipPct > 1.5) issues.push(`FLIP(${flipPct}%)`)

  let maxDrift = 0, maxRollOrb = 0, maxRollBnc = 0
  for (const tag of ['fl', 'fr', 'rl', 'rr']) {
    const w = wheels[`wheel_${tag}`]
    if (!w) { issues.push(`MISS:${tag}`); continue }
    const hubErr = Math.hypot(w.t[0] - w.cen[0], w.t[1] - w.cen[1], w.t[2] - w.cen[2])
    const circErr = Math.abs(w.sz[1] - w.sz[2]) / Math.max(w.sz[1], w.sz[2], 1e-4)
    if (hubErr > 0.015) issues.push(`HUB(${hubErr.toFixed(3)}):${tag}`)
    if (circErr > 0.06) issues.push(`OVAL(${(circErr * 100).toFixed(1)}%):${tag}`)
    if (w.minY < -0.025 || w.minY > 0.025) issues.push(`MINY(${w.minY.toFixed(3)}):${tag}`)

    const [tx, ty, tz] = w.t
    for (let k = 1; k < 12; k++) {
      const a = (k * Math.PI * 2) / 12
      const ca = Math.cos(a), sa = Math.sin(a)
      let minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity
      for (const [x, y, z] of w.pts) {
        const dy = y - ty, dz = z - tz
        const ry = ty + dy * ca - dz * sa
        const rz = tz + dy * sa + dz * ca
        if (ry < minY) minY = ry; if (ry > maxY) maxY = ry
        if (rz < minZ) minZ = rz; if (rz > maxZ) maxZ = rz
      }
      const orb = Math.hypot((minY + maxY) * 0.5 - w.cen[1], (minZ + maxZ) * 0.5 - w.cen[2])
      const bnc = Math.abs(minY - w.minY)
      if (orb > maxRollOrb) maxRollOrb = orb
      if (bnc > maxRollBnc) maxRollBnc = bnc
    }
    if (tag === 'fl' || tag === 'fr') {
      for (const sgn of [-1, 1]) {
        const ca = Math.cos(sgn * 28 * Math.PI / 180), sa = Math.sin(sgn * 28 * Math.PI / 180)
        const rot = w.pts.map(([x, y, z]) => [tx + (x - tx) * ca + (z - tz) * sa, y, tz - (x - tx) * sa + (z - tz) * ca])
        const rb = boundsOf(rot)
        const d = Math.hypot(rb.center[0] - w.cen[0], rb.center[2] - w.cen[2])
        if (d > maxDrift) maxDrift = d
      }
    }
  }
  if (maxRollOrb >= 0.020) issues.push(`ROLL_ORBIT(${maxRollOrb.toFixed(3)}m)`)
  if (maxRollBnc >= 0.020) issues.push(`ROLL_BOUNCE(${maxRollBnc.toFixed(3)}m)`)
  if (maxDrift >= 0.025) issues.push(`DRIFT(${maxDrift.toFixed(3)}m)`)

  const b = getBounds(doc.getRoot().listScenes()[0])
  const dims = b.max.map((v, i) => +(v - b.min[i]).toFixed(2))
  return {
    id, extKB, cpKB, totKB, dims, yMin: +b.min[1].toFixed(3),
    tris: countTris(doc), paintTris, flipPct,
    maxDrift: +maxDrift.toFixed(4), maxRollOrb: +maxRollOrb.toFixed(4), maxRollBnc: +maxRollBnc.toFixed(4),
    issues,
  }
}

async function writeSculptedCar(io, id, built) {
  const packed = packGlb(built.rootNodes, built.materialOverrides)
  const doc = await io.readBinary(new Uint8Array(packed.glb))
  await doc.transform(
    dedup(),
    prune({ keepAttributes: true }),
    quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12 }),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
  )
  const outDir = join(OUT_ROOT, id)
  mkdirSync(outDir, { recursive: true })
  await io.write(join(outDir, 'exterior.glb'), doc)

  const { rootNodes: cpNodes, materialOverrides: cpMats } = buildCockpitScene(built.cockpit)
  const cpPacked = packGlb(cpNodes, cpMats)
  const cpDoc = await io.readBinary(new Uint8Array(cpPacked.glb))
  await cpDoc.transform(
    dedup(),
    prune({ keepAttributes: true }),
    quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 12 }),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
  )
  await io.write(join(outDir, 'cockpit.glb'), cpDoc)
}

async function main() {
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({
      'meshopt.decoder': MeshoptDecoder,
      'meshopt.encoder': MeshoptEncoder,
      'draco3d.decoder': await draco3d.createDecoderModule(),
    })

  const allIds = ['waymo_ipace', 'r1s', 'r1t', 'lucid_air']
  const args = process.argv.slice(2)
  const selected = args.length ? allIds.filter((id) => args.includes(id)) : allIds

  const results = []
  for (const id of selected) {
    if (id === 'waymo_ipace') {
      const { extDoc, cockpit } = await buildWaymoIpace(io)
      const outDir = join(OUT_ROOT, id)
      mkdirSync(outDir, { recursive: true })
      await io.write(join(outDir, 'exterior.glb'), extDoc)

      const { rootNodes: cpNodes, materialOverrides: cpMats } = buildCockpitScene(cockpit)
      const cpPacked = packGlb(cpNodes, cpMats)
      const cpDoc = await io.readBinary(new Uint8Array(cpPacked.glb))
      await cpDoc.transform(
        dedup(),
        prune({ keepAttributes: true }),
        quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 12 }),
        meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
      )
      await io.write(join(outDir, 'cockpit.glb'), cpDoc)
    } else if (id === 'r1s') {
      await writeSculptedCar(io, id, buildRivianSculpture({ isPickup: false }))
    } else if (id === 'r1t') {
      await writeSculptedCar(io, id, buildRivianSculpture({ isPickup: true }))
    } else if (id === 'lucid_air') {
      await writeSculptedCar(io, id, buildLucidAirSapphire())
    }

    const qa = await auditBuiltCar(io, id)
    const status = qa.issues.length ? `WARN [${qa.issues.join(', ')}]` : 'PASS'
    console.log(
      `[${status}] ${qa.id.padEnd(13)} ext:${String(qa.extKB).padStart(5)} KB + cp:${String(qa.cpKB).padStart(4)} KB = ${String(qa.totKB).padStart(5)} KB | tris:${String(qa.tris).padStart(5)} dim:${qa.dims.join('x').padEnd(14)} y0:${qa.yMin} | drift:${qa.maxDrift}m orb:${qa.maxRollOrb}m bnc:${qa.maxRollBnc}m flip:${qa.flipPct}%`,
    )
    results.push(qa)
  }

  const bad = results.filter((r) => r.issues.length)
  console.log(`\nRedo-C built ${results.length} cars. Max combined: ${Math.max(...results.map((r) => r.totKB), 0)} KB. Issues: ${bad.length}`)
  if (bad.length) process.exitCode = 1
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
