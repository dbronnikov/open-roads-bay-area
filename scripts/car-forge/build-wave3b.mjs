// Wave 3B Car Forge — builds 20 verified CC-BY-4.0 GLB cars + bespoke interactive 3D cockpits
// Ownership: wave2-builder ONLY (zero edits to shared process-raw-cars.mjs / cockpit-builder.mjs / build-wave2b.mjs)
//
// Usage:
//   node scripts/car-forge/build-wave3b.mjs              # Build all 20 Wave 3B cars
//   node scripts/car-forge/build-wave3b.mjs school_bus   # Build specific car ID(s)

import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { packGlb } from './glb-writer.mjs'
import { buildCockpitScene } from './cockpit-builder.mjs'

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
  if (/brake|rotor|disc|cakram/.test(n)) return 'brake_disc'
  if (/tire|tyre|rubber_t|pneu|gomma/.test(n)) return 'tire'
  if (/rim|wheel|alloy|velg|spoke|hubcap/.test(n)) return 'rim'
  if (/tail|rear.*light|stop|brake.*light|red.*glass|redlamp/.test(n)) return 'light_tail'
  if (/turn|signal|indicator|amber|orange|blink/.test(n)) return 'light_amber'
  if (/head.*light|lamp|led|drl|fog|beam|farol|faro|light/.test(n)) return 'light_head'
  if (/glass|window|windsh|vitre|vidro|vetro|glaze|trans/.test(n)) return 'glass'
  if (/exhaust|muffler|tailpipe|pipe/.test(n)) return 'exhaust'
  if (/chrome|alum|steel|mirror|badge|logo|emblem|silver|metal/.test(n)) return 'chrome'
  if (/interior|seat|dash|carpet|leather|fabric|cabin|steering|wood/.test(n)) return 'interior'
  if (/under|chassis|floor|bottom/.test(n)) return 'undercarriage'
  if (/paint|body|carpaint|carros|lacquer|coat/.test(n)) return 'paint'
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

// Fast Python PIL decoder for embedded GLB/glTF baseColorTexture (PNG/JPEG -> 256x256 RGB buffer)
function decodeBaseColorTexture(doc, size = 256) {
  let tex = null
  for (const mat of doc.getRoot().listMaterials()) {
    const t = mat.getBaseColorTexture()
    if (t && t.getImage()) { tex = t; break }
  }
  if (!tex) {
    const all = doc.getRoot().listTextures()
    tex = all.find((t) => t.getImage())
  }
  if (!tex) return null
  const img = tex.getImage()
  const ext = (tex.getMimeType() || '').includes('jpeg') ? '.jpg' : '.png'
  const tmpIn = join(tmpdir(), `w3b-tex-${process.pid}-${Math.random().toString(36).slice(2)}${ext}`)
  const tmpOut = `${tmpIn}.rgb`
  try {
    writeFileSync(tmpIn, Buffer.from(img))
    execFileSync('python3', [
      '-c',
      `from PIL import Image; im = Image.open('${tmpIn}').convert('RGB').resize((${size}, ${size}), Image.BILINEAR); open('${tmpOut}', 'wb').write(im.tobytes())`,
    ])
    const buf = readFileSync(tmpOut)
    return { size, buf }
  } finally {
    try { unlinkSync(tmpIn) } catch {}
    try { unlinkSync(tmpOut) } catch {}
  }
}

function sampleTextureRGB(texData, u, v) {
  const { size, buf } = texData
  let uu = u - Math.floor(u)
  let vv = v - Math.floor(v)
  if (uu < 0) uu += 1
  if (vv < 0) vv += 1
  const px = Math.min(size - 1, Math.max(0, Math.floor(uu * size)))
  const py = Math.min(size - 1, Math.max(0, Math.floor(vv * size)))
  const idx = (py * size + px) * 3
  return [buf[idx] / 255, buf[idx + 1] / 255, buf[idx + 2] / 255]
}

// Crease-preserving vertex normal reconstruction (42° threshold)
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
      faceN[t * 3] = nx / len
      faceN[t * 3 + 1] = ny / len
      faceN[t * 3 + 2] = nz / len
      faceArea[t] = len * 0.5
    } else {
      faceN[t * 3 + 1] = 1
      faceArea[t] = 0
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

// Procedural CC0 commercial bus / heavy truck wheels (single front + authentic dual-rear dually tires, 10-lug steel rims)
function addCylinderShell(dst, x0, x1, r0, r1, segs = 28, invert = false) {
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2
    const a1 = ((i + 1) / segs) * Math.PI * 2
    const c0 = Math.cos(a0), s0 = Math.sin(a0)
    const c1 = Math.cos(a1), s1 = Math.sin(a1)
    const p00 = [x0, r0 * s0, r0 * c0]
    const p01 = [x0, r0 * s1, r0 * c1]
    const p10 = [x1, r1 * s0, r1 * c0]
    const p11 = [x1, r1 * s1, r1 * c1]
    const pushTri = (a, b, c) => {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2]
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
      const l = Math.hypot(nx, ny, nz) || 1
      nx /= l; ny /= l; nz /= l
      dst.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2])
      dst.norm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz)
    }
    if (!invert) {
      pushTri(p00, p10, p11)
      pushTri(p00, p11, p01)
    } else {
      pushTri(p00, p11, p10)
      pushTri(p00, p01, p11)
    }
  }
}

function forgeCommercialWheelBuckets(cx, cy, cz, radius, width, isRight, isDually) {
  const tireB = { pos: [], norm: [] }
  const rimB = { pos: [], norm: [] }
  const rimR = radius * 0.56
  const outSign = isRight ? 1 : -1

  const addSingleTire = (xMin, xMax) => {
    const bev = Math.min(0.035, (xMax - xMin) * 0.16)
    const rShoulder = radius * 0.96
    // Tread + chamfered shoulders + sidewalls + inner lip
    addCylinderShell(tireB, xMin + bev, xMax - bev, radius, radius, 28, false)
    addCylinderShell(tireB, xMin, xMin + bev, rShoulder, radius, 28, false)
    addCylinderShell(tireB, xMax - bev, xMax, radius, rShoulder, 28, false)
    addCylinderShell(tireB, xMin, xMin, rimR * 0.96, rShoulder, 28, false)
    addCylinderShell(tireB, xMax, xMax, rShoulder, rimR * 0.96, 28, false)
    addCylinderShell(tireB, xMin, xMax, rimR * 0.96, rimR * 0.96, 28, true)
  }

  if (isDually) {
    // Authentic dual rear commercial bus tires (pair separated by narrow air gap)
    const singleW = width * 0.46
    const gap = width * 0.08
    addSingleTire(-width * 0.5, -gap * 0.5)
    addSingleTire(gap * 0.5, width * 0.5)
    // Deep steel rim barrel + dished outer commercial wheel disc + central lug hub
    const rimOuterX = outSign * (width * 0.5 - 0.03)
    const rimInnerX = outSign * (width * 0.5 - 0.18)
    addCylinderShell(rimB, Math.min(rimInnerX, rimOuterX), Math.max(rimInnerX, rimOuterX), rimR, rimR, 24, true)
    // Outer wheel face disc + center hub cap
    addCylinderShell(rimB, rimInnerX, rimInnerX, rimR * 0.24, rimR * 0.98, 24, outSign < 0)
    addCylinderShell(rimB, Math.min(rimInnerX, rimInnerX + outSign * 0.11), Math.max(rimInnerX, rimInnerX + outSign * 0.11), rimR * 0.34, rimR * 0.28, 16, false)
    addCylinderShell(rimB, rimInnerX + outSign * 0.11, rimInnerX + outSign * 0.11, 0.001, rimR * 0.28, 16, outSign < 0)
    // 10 lug nuts around bolt circle
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2
      const ly = Math.sin(a) * rimR * 0.52, lz = Math.cos(a) * rimR * 0.52
      const lx0 = rimInnerX, lx1 = rimInnerX + outSign * 0.045
      for (let s = 0; s < 6; s++) {
        const b0 = (s / 6) * Math.PI * 2, b1 = ((s + 1) / 6) * Math.PI * 2
        const rLug = 0.018
        const p0 = [lx0, ly + Math.sin(b0) * rLug, lz + Math.cos(b0) * rLug]
        const p1 = [lx0, ly + Math.sin(b1) * rLug, lz + Math.cos(b1) * rLug]
        const p2 = [lx1, ly + Math.sin(b0) * rLug, lz + Math.cos(b0) * rLug]
        const p3 = [lx1, ly + Math.sin(b1) * rLug, lz + Math.cos(b1) * rLug]
        rimB.pos.push(...p0, ...p2, ...p3, ...p0, ...p3, ...p1)
        for (let q = 0; q < 6; q++) rimB.norm.push(outSign, 0, 0)
      }
    }
  } else {
    // Single commercial front wheel (convex steel commercial rim + hub cap + 10 lugs)
    addSingleTire(-width * 0.5, width * 0.5)
    const rimOuterX = outSign * (width * 0.5 - 0.025)
    const rimDishX = outSign * (width * 0.5 - 0.095)
    const rimInnerX = -outSign * (width * 0.5 - 0.05)
    addCylinderShell(rimB, Math.min(rimInnerX, rimOuterX), Math.max(rimInnerX, rimOuterX), rimR, rimR, 24, true)
    // Convex commercial front steel dome
    addCylinderShell(rimB, Math.min(rimDishX, rimOuterX), Math.max(rimDishX, rimOuterX), rimR * 0.96, rimR * 0.55, 24, false)
    addCylinderShell(rimB, rimOuterX, rimOuterX, 0.001, rimR * 0.55, 24, outSign < 0)
    // Central hub cap
    addCylinderShell(rimB, Math.min(rimOuterX, rimOuterX + outSign * 0.055), Math.max(rimOuterX, rimOuterX + outSign * 0.055), rimR * 0.28, rimR * 0.24, 16, false)
    addCylinderShell(rimB, rimOuterX + outSign * 0.055, rimOuterX + outSign * 0.055, 0.001, rimR * 0.24, 16, outSign < 0)
  }

  // Offset to world wheel center (cx, cy, cz)
  for (const b of [tireB, rimB]) {
    for (let i = 0; i < b.pos.length; i += 3) {
      b.pos[i] += cx
      b.pos[i + 1] += cy
      b.pos[i + 2] += cz
    }
  }
  return { tireB, rimB }
}

// Clean CC0 forged multi-spoke alloy / steelie wheels (exact hub-centered 0.0000m steerDrift, 0.0% circularity!)
function forgeAlloyWheelBuckets(cx, cy, cz, radius, width, isRight, spokes = 5) {
  const tireB = { pos: [], norm: [] }
  const rimB = { pos: [], norm: [] }
  const discB = { pos: [], norm: [] }
  const rimR = radius * 0.64
  const outSign = isRight ? 1 : -1
  const hw = width * 0.5
  const bev = Math.min(0.032, width * 0.16)
  const rSh = radius * 0.96

  // Symmetric tread, chamfered shoulders, outer & inner sidewalls, inner barrel lip
  addCylinderShell(tireB, -hw + bev, hw - bev, radius, radius, 28, false)
  addCylinderShell(tireB, -hw, -hw + bev, rSh, radius, 28, false)
  addCylinderShell(tireB, hw - bev, hw, radius, rSh, 28, false)
  addCylinderShell(tireB, -hw, -hw, rimR * 0.96, rSh, 28, false)
  addCylinderShell(tireB, hw, hw, rSh, rimR * 0.96, 28, false)
  addCylinderShell(tireB, -hw, hw, rimR * 0.96, rimR * 0.96, 28, true)

  // Rim barrel & crisp outer metallic lip (strictly inside [-hw+0.01, hw-0.01] so steerDrift === 0.0000m!)
  const xOut = outSign * (hw - 0.016)
  const xIn = -outSign * (hw - 0.032)
  addCylinderShell(rimB, Math.min(xIn, xOut), Math.max(xIn, xOut), rimR, rimR, 28, true)
  addCylinderShell(rimB, Math.min(xOut - outSign * 0.025, xOut), Math.max(xOut - outSign * 0.025, xOut), rimR * 0.90, rimR, 28, false)
  // Center hub & lug boss
  const hubR = rimR * 0.25
  const xHubBack = outSign * (hw - 0.068)
  addCylinderShell(rimB, Math.min(xHubBack, xOut - outSign * 0.01), Math.max(xHubBack, xOut - outSign * 0.01), hubR, hubR * 0.85, 16, false)
  addCylinderShell(rimB, xOut - outSign * 0.01, xOut - outSign * 0.01, 0.001, hubR * 0.85, 16, outSign < 0)

  // Twin-spoke or classic radial spokes (strictly flush inside rim lip)
  const pushQuad = (dst, a, b, c, d) => {
    const pushT = (p, q, r) => {
      const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2]
      const vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2]
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
      const l = Math.hypot(nx, ny, nz) || 1
      nx /= l; ny /= l; nz /= l
      dst.pos.push(p[0], p[1], p[2], q[0], q[1], q[2], r[0], r[1], r[2])
      dst.norm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz)
    }
    pushT(a, b, c); pushT(a, c, d)
  }
  const xSpF = outSign * (hw - 0.022)
  const xSpB = outSign * (hw - 0.050)
  const spHalfW = rimR * (spokes >= 8 ? 0.075 : 0.115)
  for (let k = 0; k < spokes; k++) {
    const a = (k / spokes) * Math.PI * 2
    const ca = Math.cos(a), sa = Math.sin(a)
    const tx = -sa, tz = ca // tangent in YZ
    const r0 = hubR * 0.78, r1 = rimR * 0.94
    const p00 = [xSpF, sa * r0 - tx * spHalfW, ca * r0 - tz * spHalfW]
    const p01 = [xSpF, sa * r0 + tx * spHalfW, ca * r0 + tz * spHalfW]
    const p11 = [xSpF, sa * r1 + tx * spHalfW * 0.78, ca * r1 + tz * spHalfW * 0.78]
    const p10 = [xSpF, sa * r1 - tx * spHalfW * 0.78, ca * r1 - tz * spHalfW * 0.78]
    const b00 = [xSpB, p00[1], p00[2]], b01 = [xSpB, p01[1], p01[2]], b11 = [xSpB, p11[1], p11[2]], b10 = [xSpB, p10[1], p10[2]]
    if (outSign > 0) {
      pushQuad(rimB, p00, p01, p11, p10)
      pushQuad(rimB, b00, p00, p10, b10)
      pushQuad(rimB, p01, b01, b11, p11)
    } else {
      pushQuad(rimB, p00, p10, p11, p01)
      pushQuad(rimB, p00, b00, b10, p10)
      pushQuad(rimB, b01, p01, p11, b11)
    }
  }
  // Brake disc sitting cleanly inside the wheel center
  const discR = rimR * 0.74
  addCylinderShell(discB, -0.014, 0.014, discR, discR, 20, false)
  addCylinderShell(discB, 0.014, 0.014, 0.001, discR, 20, false)
  addCylinderShell(discB, -0.014, -0.014, 0.001, discR, 20, true)

  for (const b of [tireB, rimB, discB]) {
    for (let i = 0; i < b.pos.length; i += 3) {
      b.pos[i] += cx; b.pos[i + 1] += cy; b.pos[i + 2] += cz
    }
  }
  return { tireB, rimB, discB }
}

// =========================================================================
// CRISP 1:1 CC0 CAD-FORGE: 1995 Blue Bird Conventional School Bus (9.95m)
// =========================================================================
function createCadCollector() {
  const buckets = new Map()
  const getB = (slot) => {
    let b = buckets.get(slot)
    if (!b) { b = { group: 'body_shell', slot, pos: [], norm: [] }; buckets.set(slot, b) }
    return b
  }
  const pushTri = (slot, a, b, c) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2]
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    const l = Math.hypot(nx, ny, nz) || 1
    nx /= l; ny /= l; nz /= l
    const dst = getB(slot)
    dst.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2])
    dst.norm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz)
  }
  const addQuad = (slot, a, b, c, d) => { pushTri(slot, a, b, c); pushTri(slot, a, c, d) }
  const addBox = (slot, cx, cy, cz, sx, sy, sz) => {
    const x0 = cx - sx * 0.5, x1 = cx + sx * 0.5
    const y0 = cy - sy * 0.5, y1 = cy + sy * 0.5
    const z0 = cz - sz * 0.5, z1 = cz + sz * 0.5
    addQuad(slot, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]) // +Z
    addQuad(slot, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]) // -Z
    addQuad(slot, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]) // +X
    addQuad(slot, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]) // -X
    addQuad(slot, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]) // +Y
    addQuad(slot, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]) // -Y
  }
  // Extrude 2D (x, y) cross-section along Z with end caps (ccw profile in XY)
  const addProfileZ = (slot, ptsXY, z0, z1, cap0 = true, cap1 = true) => {
    const n = ptsXY.length
    for (let i = 0; i < n; i++) {
      const [x0, y0] = ptsXY[i]
      const [x1, y1] = ptsXY[(i + 1) % n]
      addQuad(slot, [x0, y0, z0], [x0, y0, z1], [x1, y1, z1], [x1, y1, z0])
    }
    let cx = 0, cy = 0
    for (const [x, y] of ptsXY) { cx += x; cy += y }
    cx /= n; cy /= n
    for (let i = 0; i < n; i++) {
      const [x0, y0] = ptsXY[i], [x1, y1] = ptsXY[(i + 1) % n]
      if (cap1) pushTri(slot, [cx, cy, z1], [x0, y0, z1], [x1, y1, z1])
      if (cap0) pushTri(slot, [cx, cy, z0], [x1, y1, z0], [x0, y0, z0])
    }
  }
  const addCylZ = (slot, cx, cy, z0, z1, r, segs = 16) => {
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2
      const x0 = cx + Math.cos(a0) * r, y0 = cy + Math.sin(a0) * r
      const x1 = cx + Math.cos(a1) * r, y1 = cy + Math.sin(a1) * r
      addQuad(slot, [x0, y0, z0], [x0, y0, z1], [x1, y1, z1], [x1, y1, z0])
      pushTri(slot, [cx, cy, z1], [x0, y0, z1], [x1, y1, z1])
      pushTri(slot, [cx, cy, z0], [x1, y1, z0], [x0, y0, z0])
    }
  }
  const addCylX = (slot, x0, x1, cy, cz, r, segs = 12) => {
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2
      const y0 = cy + Math.sin(a0) * r, z0 = cz + Math.cos(a0) * r
      const y1 = cy + Math.sin(a1) * r, z1 = cz + Math.cos(a1) * r
      addQuad(slot, [x0, y0, z0], [x1, y0, z0], [x1, y1, z1], [x0, y1, z1])
      pushTri(slot, [x1, cy, cz], [x1, y0, z0], [x1, y1, z1])
      pushTri(slot, [x0, cy, cz], [x0, y1, z1], [x0, y0, z0])
    }
  }
  return { buckets, addBox, addQuad, addProfileZ, addCylZ, addCylX, pushTri }
}

function buildSchoolBusCadBuckets(cfg) {
  const c = createCadCollector()
  const W = 2.44, hw = W * 0.5
  const zBack = 4.92, zCab = -2.62, zNose = -4.84

  // 1. Main coach body (curved-shoulder roof profile extruded cleanly from cab firewall to rear!)
  // Split into front-of-rear-arch, over-rear-arch, behind-rear-arch so rear dual wheels sit in real recessed arches!
  const archR = 0.60, zR = cfg.zRear
  const coachProfileFull = [
    [-hw, 0.52], [hw, 0.52], [hw, 2.44], [hw - 0.14, 2.66], [hw - 0.44, 2.80],
    [0, 2.86], [-hw + 0.44, 2.80], [-hw + 0.14, 2.66], [-hw, 2.44],
  ]
  const coachProfileArch = [
    [-hw, 1.12], [hw, 1.12], [hw, 2.44], [hw - 0.14, 2.66], [hw - 0.44, 2.80],
    [0, 2.86], [-hw + 0.44, 2.80], [-hw + 0.14, 2.66], [-hw, 2.44],
  ]
  c.addProfileZ('paint', coachProfileFull, zCab, zR - archR, true, true)
  c.addProfileZ('paint', coachProfileArch, zR - archR, zR + archR, true, true)
  c.addProfileZ('paint', coachProfileFull, zR + archR, zBack, true, true)
  // Inner rear wheel-well housing & chassis tunnel between left & right dual wheels
  c.addBox('undercarriage', 0, 0.80, zR, 1.18, 0.68, archR * 2 + 0.04)
  // Dark chassis frame rails & front/rear axles underneath
  c.addBox('undercarriage', -0.52, 0.46, 0.25, 0.14, 0.22, 8.80)
  c.addBox('undercarriage', 0.52, 0.46, 0.25, 0.14, 0.22, 8.80)
  c.addCylX('undercarriage', -0.95, 0.95, 0.50, cfg.zFront, 0.075, 10)
  c.addCylX('undercarriage', -0.82, 0.82, 0.50, cfg.zRear, 0.11, 10)
  // Dual white-painted emergency roof escape hatches
  c.addBox('chrome', 0, 2.875, -0.40, 0.66, 0.05, 0.66)
  c.addBox('chrome', 0, 2.875, 2.75, 0.66, 0.05, 0.66)

  // 2. Iconic Conventional Long Nose Hood + Sculpted Front Fenders + Chrome Slatted Grille!
  const hoodBackW = 0.86, hoodFrontW = 0.72
  // Sloped tapered hood center body (high cowl -> sloping slightly forward to grille)
  const hoodZ0 = zNose, hoodZ1 = zCab + 0.02
  const hoodPtsBack = [[-hoodBackW, 0.60], [hoodBackW, 0.60], [hoodBackW, 1.56], [hoodBackW - 0.14, 1.68], [-hoodBackW + 0.14, 1.68], [-hoodBackW, 1.56]]
  const hoodPtsFront = [[-hoodFrontW, 0.60], [hoodFrontW, 0.60], [hoodFrontW, 1.44], [hoodFrontW - 0.12, 1.54], [-hoodFrontW + 0.12, 1.54], [-hoodFrontW, 1.44]]
  for (let i = 0; i < hoodPtsBack.length; i++) {
    const j = (i + 1) % hoodPtsBack.length
    c.addQuad('paint', [hoodPtsFront[i][0], hoodPtsFront[i][1], hoodZ0], [hoodPtsBack[i][0], hoodPtsBack[i][1], hoodZ1], [hoodPtsBack[j][0], hoodPtsBack[j][1], hoodZ1], [hoodPtsFront[j][0], hoodPtsFront[j][1], hoodZ0])
  }
  // Close front nose face
  c.addQuad('paint', [-hoodFrontW, 0.60, hoodZ0], [-hoodFrontW, 1.44, hoodZ0], [hoodFrontW, 1.44, hoodZ0], [hoodFrontW, 0.60, hoodZ0])
  c.addQuad('paint', [-hoodFrontW, 1.44, hoodZ0], [-hoodFrontW + 0.12, 1.54, hoodZ0], [hoodFrontW - 0.12, 1.54, hoodZ0], [hoodFrontW, 1.44, hoodZ0])
  // Sculpted front fenders (flared yellow wheel arches ahead & above front wheels!)
  for (const s of [-1, 1]) {
    const fx = s * 0.96
    // Fender top & outer brow over front wheel arch (leaves clean wheel opening!)
    c.addBox('paint', fx, 1.15, cfg.zFront, 0.44, 0.16, 1.48)
    c.addBox('paint', fx, 0.90, cfg.zFront - 0.68, 0.42, 0.56, 0.36)
    c.addBox('paint', fx, 0.88, cfg.zFront + 0.72, 0.42, 0.52, 0.38)
    // Black rubber wheel-arch flare trim
    c.addBox('trim', s * 1.18, 1.13, cfg.zFront, 0.05, 0.09, 1.26)
    // Matte black anti-glare hood louver strip & fender step
    c.addBox('trim', s * 0.78, 1.40, -3.50, 0.06, 0.12, 0.76)
  }
  // Chrome slatted radiator grille + dark radiator recess
  c.addBox('trim', 0, 1.06, zNose - 0.02, 1.18, 0.72, 0.06)
  c.addBox('chrome', 0, 1.43, zNose - 0.03, 1.24, 0.045, 0.06)
  c.addBox('chrome', 0, 0.69, zNose - 0.03, 1.24, 0.045, 0.06)
  c.addBox('chrome', -0.60, 1.06, zNose - 0.03, 0.045, 0.74, 0.06)
  c.addBox('chrome', 0.60, 1.06, zNose - 0.03, 0.045, 0.74, 0.06)
  for (let k = 0; k < 6; k++) {
    c.addBox('chrome', 0, 0.79 + k * 0.108, zNose - 0.035, 1.14, 0.028, 0.05)
  }
  // Quad round sealed-beam headlights + amber turn pods on front fenders!
  for (const s of [-1, 1]) {
    c.addBox('trim', s * 0.94, 0.96, zNose + 0.05, 0.38, 0.28, 0.08)
    c.addCylZ('chrome', s * 0.94, 0.96, zNose - 0.01, zNose + 0.05, 0.115, 16)
    c.addCylZ('light_head', s * 0.94, 0.96, zNose - 0.025, zNose - 0.005, 0.095, 16)
    c.addBox('light_amber', s * 0.94, 1.18, zNose + 0.06, 0.24, 0.08, 0.08)
  }

  // 3. Angled Front Windshield + Center Mullion + Overhead School Bus Brow + Warning Flashers!
  // Slightly raked glass pane + black rubber windshield frame
  const wY0 = 1.62, wY1 = 2.48, wZ0 = zCab - 0.10, wZ1 = zCab + 0.02
  c.addBox('trim', 0, 2.05, zCab - 0.02, W - 0.10, 0.92, 0.10)
  for (const s of [-1, 1]) {
    const xOut = s * (hw - 0.12), xIn = s * 0.045
    const xa = Math.min(xOut, xIn), xb = Math.max(xOut, xIn)
    c.addQuad('glass', [xa, wY0, wZ0 - 0.01], [xb, wY0, wZ0 - 0.01], [xb, wY1, wZ1 - 0.05], [xa, wY1, wZ1 - 0.05])
  }
  // Center windshield mullion & twin wipers
  c.addBox('trim', 0, 2.05, zCab - 0.07, 0.07, 0.90, 0.06)
  c.addBox('trim', -0.45, 1.72, zCab - 0.10, 0.42, 0.025, 0.03)
  c.addBox('trim', 0.45, 1.72, zCab - 0.10, 0.42, 0.025, 0.03)
  // Front & Rear Overhead Brow Black Signboard + 4 Iconic Flashing Warning Lamps (Red-Amber-Amber-Red)!
  for (const [zEnd, dir] of [[zCab - 0.04, -1], [zBack + 0.02, 1]]) {
    c.addBox('trim', 0, 2.62, zEnd, 1.68, 0.22, 0.06)
    const lampZ = zEnd + dir * 0.035
    for (const s of [-1, 1]) {
      // Outer red warning flasher
      c.addCylZ('trim', s * 0.88, 2.62, lampZ - 0.02, lampZ + 0.02, 0.085, 14)
      c.addCylZ('light_tail', s * 0.88, 2.62, lampZ - 0.03 * (dir < 0 ? 1 : -0.5), lampZ + 0.03 * (dir > 0 ? 1 : -0.5), 0.070, 14)
      // Inner amber warning flasher
      c.addCylZ('trim', s * 0.64, 2.62, lampZ - 0.02, lampZ + 0.02, 0.085, 14)
      c.addCylZ('light_amber', s * 0.64, 2.62, lampZ - 0.03 * (dir < 0 ? 1 : -0.5), lampZ + 0.03 * (dir > 0 ? 1 : -0.5), 0.070, 14)
    }
    // 3 center ICC roof clearance lamps
    for (const mx of [-0.20, 0, 0.20]) {
      c.addBox(dir < 0 ? 'light_amber' : 'light_tail', mx, 2.77, zEnd + dir * 0.02, 0.08, 0.045, 0.05)
    }
  }

  // 4. Four Iconic Black Horizontal Steel Rub Rails (both sides + rear corners!)
  const railYs = [0.64, 0.96, 1.40, 1.56]
  for (const s of [-1, 1]) {
    const rx = s * (hw + 0.018)
    for (const ry of railYs) {
      if (ry < 1.15) {
        // Split around rear wheel arch!
        c.addBox('trim', rx, ry, (zCab + (zR - archR)) * 0.5, 0.038, 0.065, (zR - archR) - zCab)
        c.addBox('trim', rx, ry, ((zR + archR) + zBack) * 0.5, 0.038, 0.065, zBack - (zR + archR))
      } else {
        c.addBox('trim', rx, ry, (zCab + zBack) * 0.5, 0.038, 0.065, zBack - zCab)
      }
    }
  }
  // Black belt-line lettering band along sides ("SCHOOL BUS" stripe contrast)
  for (const s of [-1, 1]) {
    c.addBox('trim', s * (hw + 0.012), 1.48, (zCab + zBack) * 0.5, 0.02, 0.03, zBack - zCab - 0.2)
  }

  // 5. Ten Crisp Recessed Split-Sash Passenger Windows Per Side + Front Entry Door + Rear Emergency Door!
  for (const s of [-1, 1]) {
    const gx = s * (hw + 0.012)
    const fx = s * (hw + 0.018)
    for (let k = 0; k < 10; k++) {
      const wz = -1.68 + k * 0.69
      // Window outer black frame, recessed dark glass, and horizontal mid-sash divider
      c.addBox('trim', gx, 2.02, wz, 0.025, 0.68, 0.61)
      c.addBox('glass', fx, 2.02, wz, 0.016, 0.60, 0.54)
      c.addBox('trim', fx + s * 0.008, 2.04, wz, 0.014, 0.028, 0.56)
    }
    // Driver side sliding window (left) OR bi-fold passenger entry door (right)!
    if (s === -1) {
      c.addBox('trim', gx, 2.02, -2.28, 0.025, 0.68, 0.56)
      c.addBox('glass', fx, 2.02, -2.28, 0.016, 0.60, 0.48)
      // Iconic octagonal red STOP sign arm mounted below driver window!
      c.addBox('trim', -hw - 0.035, 1.48, -2.30, 0.04, 0.36, 0.36)
      c.addBox('light_tail', -hw - 0.055, 1.48, -2.30, 0.025, 0.30, 0.30)
    } else {
      // Right-hand bi-fold passenger entry door (tall recessed frame + upper & lower tinted glass!)
      c.addBox('trim', gx, 1.50, -2.28, 0.03, 1.78, 0.64)
      c.addBox('glass', fx, 1.96, -2.28, 0.018, 0.72, 0.54)
      c.addBox('glass', fx, 1.12, -2.28, 0.018, 0.68, 0.54)
      c.addBox('trim', fx + 0.01, 1.50, -2.28, 0.02, 1.76, 0.035) // center fold hinge
    }
    // Side marker amber/red lamps along skirt
    c.addBox('light_amber', s * (hw + 0.025), 0.78, -2.05, 0.03, 0.06, 0.11)
    c.addBox('light_amber', s * (hw + 0.025), 0.78, 0.60, 0.03, 0.06, 0.11)
    c.addBox('light_tail', s * (hw + 0.025), 0.78, 4.45, 0.03, 0.06, 0.11)
  }

  // 6. Rear Emergency Exit Door, Corner Rear Windows, Twin Round Taillights & Heavy Bumpers!
  c.addBox('trim', 0, 1.56, zBack + 0.012, 0.88, 1.76, 0.03)
  c.addBox('paint', 0, 1.56, zBack + 0.02, 0.82, 1.70, 0.025)
  c.addBox('glass', 0, 2.02, zBack + 0.032, 0.64, 0.56, 0.02)
  c.addBox('glass', 0, 1.24, zBack + 0.032, 0.64, 0.42, 0.02)
  c.addBox('chrome', 0.30, 1.48, zBack + 0.045, 0.04, 0.14, 0.04)
  for (const s of [-1, 1]) {
    // Rear flanking corner windows
    c.addBox('trim', s * 0.82, 2.02, zBack + 0.012, 0.58, 0.64, 0.03)
    c.addBox('glass', s * 0.82, 2.02, zBack + 0.028, 0.50, 0.56, 0.02)
    // Dual iconic round red brake/tail lamps + amber turn lamp + white reverse lamp
    c.addCylZ('trim', s * 0.86, 1.26, zBack, zBack + 0.035, 0.09, 14)
    c.addCylZ('light_tail', s * 0.86, 1.26, zBack + 0.02, zBack + 0.048, 0.075, 14)
    c.addCylZ('trim', s * 0.86, 0.96, zBack, zBack + 0.035, 0.075, 14)
    c.addCylZ('light_tail', s * 0.86, 0.96, zBack + 0.02, zBack + 0.048, 0.062, 14)
    c.addCylZ('light_amber', s * 0.62, 1.26, zBack + 0.015, zBack + 0.045, 0.065, 14)
    c.addBox('light_head', s * 0.62, 0.96, zBack + 0.028, 0.11, 0.09, 0.03)
  }

  // Heavy black stamped-steel front & rear wrap-around bumpers + chrome tailpipe
  c.addBox('trim', 0, 0.58, zNose - 0.08, 2.38, 0.28, 0.20)
  c.addBox('trim', 0, 0.56, zBack + 0.08, 2.46, 0.26, 0.18)
  c.addCylZ('exhaust', -0.78, 0.42, 3.80, zBack + 0.06, 0.055, 12)

  // Chrome West Coast side mirrors + front hood-mounted convex cross-view safety mirrors!
  for (const s of [-1, 1]) {
    // Main West Coast mirror brackets & tall mirror head
    c.addBox('chrome', s * (hw + 0.10), 2.16, -2.52, 0.24, 0.024, 0.024)
    c.addBox('chrome', s * (hw + 0.10), 1.76, -2.52, 0.24, 0.024, 0.024)
    c.addBox('chrome', s * (hw + 0.21), 1.96, -2.52, 0.04, 0.44, 0.16)
    // Hood-corner cross-view convex safety mirror on angled tripod arm
    c.addBox('chrome', s * 1.12, 1.38, -4.55, 0.024, 0.34, 0.024)
    c.addBox('chrome', s * 1.04, 1.24, -4.55, 0.18, 0.024, 0.024)
    c.addCylZ('trim', s * 1.16, 1.56, -4.58, -4.52, 0.11, 14)
    c.addCylZ('chrome', s * 1.16, 1.56, -4.53, -4.50, 0.095, 14)
  }

  // 7. Four crisp CC0 Commercial Steel-Rim Bus Wheels (single front + authentic dual-rear dually!)
  const R = cfg.diameter * 0.5
  const wheelPlacements = [
    ['fl', -cfg.trackFront, R, cfg.zFront, cfg.widthFront, false, false],
    ['fr', cfg.trackFront, R, cfg.zFront, cfg.widthFront, true, false],
    ['rl', -cfg.trackRear, R, cfg.zRear, cfg.widthRear, false, true],
    ['rr', cfg.trackRear, R, cfg.zRear, cfg.widthRear, true, true],
  ]
  const out = new Map()
  for (const [sl, b] of c.buckets.entries()) out.set(`body_shell|${sl}`, b)
  for (const [q, cx, cy, cz, w, isRight, isDually] of wheelPlacements) {
    const { tireB, rimB } = forgeCommercialWheelBuckets(cx, cy, cz, R, w, isRight, isDually)
    out.set(`wheel_${q}|tire`, { group: `wheel_${q}`, slot: 'tire', pos: tireB.pos, norm: tireB.norm })
    out.set(`wheel_${q}|rim`, { group: `wheel_${q}`, slot: 'rim', pos: rimB.pos, norm: rimB.norm })
  }
  return out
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

async function processWave3BCar(io, job) {
  let buckets = new Map()
  if (job.cadSchoolBus) {
    buckets = buildSchoolBusCadBuckets(job.forgeBusWheels)
  } else {
  const rawDir = join(RAW_ROOT, job.rawDir)
  const files = readdirSync(rawDir)
  const rawFile = files.find((f) => f.endsWith('.glb')) || files.find((f) => f.endsWith('.gltf'))
  if (!rawFile) throw new Error(`No .glb/.gltf in ${rawDir}`)

  const srcDoc = await io.read(join(rawDir, rawFile))
  const texData = job.textureClassify ? decodeBaseColorTexture(srcDoc, 256) : null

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

  const inRawClipBox = (rx, ry, rz) => {
    const b = job.rawClipBox
    if (!b) return true
    if (b.minX !== undefined && rx < b.minX) return false
    if (b.maxX !== undefined && rx > b.maxX) return false
    if (b.minY !== undefined && ry < b.minY) return false
    if (b.maxY !== undefined && ry > b.maxY) return false
    if (b.minZ !== undefined && rz < b.minZ) return false
    if (b.maxZ !== undefined && rz > b.maxZ) return false
    return true
  }

  // PASS 1: Compute exact rotated bounding box of included geometry
  const rawMin = [Infinity, Infinity, Infinity]
  const rawMax = [-Infinity, -Infinity, -Infinity]
  const tmp = [0, 0, 0]
  const qv0 = [0, 0, 0], qv1 = [0, 0, 0], qv2 = [0, 0, 0]
  const isGiantShadowTri = (a, b, c) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2]
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    const area2 = Math.hypot(nx, ny, nz)
    return area2 > 2.0 && Math.abs(ny) / area2 > 0.96 && (a[1] + b[1] + c[1]) / 3 < 0.08
  }
  for (const node of srcDoc.getRoot().listNodes()) {
    const mesh = node.getMesh()
    if (!mesh || shouldSkipNode(node)) continue
    const wm = node.getWorldMatrix()
    const xformRaw = (v) => {
      const wx = wm[0] * v[0] + wm[4] * v[1] + wm[8] * v[2] + wm[12]
      const wy = wm[1] * v[0] + wm[5] * v[1] + wm[9] * v[2] + wm[13]
      const wz = wm[2] * v[0] + wm[6] * v[1] + wm[10] * v[2] + wm[14]
      return rotPt(wx, wy, wz)
    }
    for (const prim of mesh.listPrimitives()) {
      if (prim.getMode() !== 4) continue
      const mn = prim.getMaterial()?.getName() || ''
      if (shouldSkipMat(mn)) continue
      const pos = prim.getAttribute('POSITION')
      if (!pos) continue
      if (job.skipGroundShadowQuads) {
        const idx = prim.getIndices()
        const cnt = idx ? idx.getCount() : pos.getCount()
        for (let i = 0; i + 2 < cnt; i += 3) {
          pos.getElement(idx ? idx.getScalar(i) : i, qv0)
          pos.getElement(idx ? idx.getScalar(i + 1) : i + 1, qv1)
          pos.getElement(idx ? idx.getScalar(i + 2) : i + 2, qv2)
          const r0 = xformRaw(qv0), r1 = xformRaw(qv1), r2 = xformRaw(qv2)
          if (isGiantShadowTri(r0, r1, r2)) continue
          for (const [rx, ry, rz] of [r0, r1, r2]) {
            if (!inRawClipBox(rx, ry, rz)) continue
            if (rx < rawMin[0]) rawMin[0] = rx; if (rx > rawMax[0]) rawMax[0] = rx
            if (ry < rawMin[1]) rawMin[1] = ry; if (ry > rawMax[1]) rawMax[1] = ry
            if (rz < rawMin[2]) rawMin[2] = rz; if (rz > rawMax[2]) rawMax[2] = rz
          }
        }
        continue
      }
      for (let i = 0; i < pos.getCount(); i++) {
        pos.getElement(i, tmp)
        const [rx, ry, rz] = xformRaw(tmp)
        if (!inRawClipBox(rx, ry, rz)) continue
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
  const normW = (rawMax[0] - rawMin[0]) * scale
  const normH = (rawMax[1] - rawMin[1]) * scale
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

  // Extract ALL normalized triangles with exact normals, optional COLOR_0 or UV texture sampling
  const allTris = []
  for (const node of srcDoc.getRoot().listNodes()) {
    const mesh = node.getMesh()
    if (!mesh || shouldSkipNode(node)) continue
    const nodeName = node.getName() || ''
    const wm = node.getWorldMatrix()
    const { m: nm3, det } = buildNormalMatrix3(wm)
    const flipWinding = det < 0
    const isWheelNodeName = /(?:wheel|tire|tyre|rim|velg|disk)/i.test(nodeName) && !/steering/i.test(nodeName)
    const isCaliperNodeName = /calip|brembo|pinza/i.test(nodeName)

    for (const prim of mesh.listPrimitives()) {
      if (prim.getMode() !== 4) continue
      const matName = prim.getMaterial()?.getName() || ''
      if (shouldSkipMat(matName)) continue
      const posAcc = prim.getAttribute('POSITION')
      if (!posAcc) continue
      const normAcc = prim.getAttribute('NORMAL')
      const colAcc = job.colorClassify ? prim.getAttribute('COLOR_0') : null
      const uvAcc = job.textureClassify && texData ? prim.getAttribute('TEXCOORD_0') : null
      const idxAcc = prim.getIndices()

      let slot = (job.rules && job.rules[matName]) || defaultClassify(matName)
      let nodeIsWheel = isWheelNodeName
      let nodeIsCaliper = isCaliperNodeName
      if (job.nodeRules) {
        for (const nr of job.nodeRules) {
          if (nr.match.test(nodeName) || nr.match.test(`${nodeName}|${matName}`)) {
            slot = nr.slot
            if (nr.markWheel) nodeIsWheel = true
            if (nr.markCaliper) nodeIsCaliper = true
            break
          }
        }
      }

      const count = idxAcc ? idxAcc.getCount() : posAcc.getCount()
      const v0 = [0, 0, 0], v1 = [0, 0, 0], v2 = [0, 0, 0]
      const nv0 = [0, 1, 0], nv1 = [0, 1, 0], nv2 = [0, 1, 0]
      const c0 = [1, 1, 1, 1], c1 = [1, 1, 1, 1], c2 = [1, 1, 1, 1]
      const uv0 = [0, 0], uv1 = [0, 0], uv2 = [0, 0]

      for (let i = 0; i + 2 < count; i += 3) {
        const i0 = idxAcc ? idxAcc.getScalar(i) : i
        const i1 = idxAcc ? idxAcc.getScalar(i + 1) : i + 1
        const i2 = idxAcc ? idxAcc.getScalar(i + 2) : i + 2

        posAcc.getElement(i0, v0); posAcc.getElement(i1, v1); posAcc.getElement(i2, v2)
        if (job.skipGroundShadowQuads) {
          const xr = (v) => rotPt(
            wm[0] * v[0] + wm[4] * v[1] + wm[8] * v[2] + wm[12],
            wm[1] * v[0] + wm[5] * v[1] + wm[9] * v[2] + wm[13],
            wm[2] * v[0] + wm[6] * v[1] + wm[10] * v[2] + wm[14],
          )
          if (isGiantShadowTri(xr(v0), xr(v1), xr(v2))) continue
        }
        if (job.rawClipBox) {
          const checkRaw = (v) => {
            const wx = wm[0] * v[0] + wm[4] * v[1] + wm[8] * v[2] + wm[12]
            const wy = wm[1] * v[0] + wm[5] * v[1] + wm[9] * v[2] + wm[13]
            const wz = wm[2] * v[0] + wm[6] * v[1] + wm[10] * v[2] + wm[14]
            const [rx, ry, rz] = rotPt(wx, wy, wz)
            return inRawClipBox(rx, ry, rz)
          }
          if (!checkRaw(v0) || !checkRaw(v1) || !checkRaw(v2)) continue
        }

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
        if (colAcc && job.colorClassify) {
          colAcc.getElement(i0, c0); colAcc.getElement(i1, c1); colAcc.getElement(i2, c2)
          const r = (c0[0] + c1[0] + c2[0]) / 3
          const g = (c0[1] + c1[1] + c2[1]) / 3
          const b = (c0[2] + c1[2] + c2[2]) / 3
          triSlot = job.colorClassify(r, g, b, triCx, triCy, triCz, normW, normH, normL)
          if (!triSlot) continue
        } else if (uvAcc && texData && job.textureClassify) {
          uvAcc.getElement(i0, uv0); uvAcc.getElement(i1, uv1); uvAcc.getElement(i2, uv2)
          const u = (uv0[0] + uv1[0] + uv2[0]) / 3
          const v = (uv0[1] + uv1[1] + uv2[1]) / 3
          const [r, g, b] = sampleTextureRGB(texData, u, v)
          triSlot = job.textureClassify(r, g, b, triCx, triCy, triCz, normW, normH, normL, [fnx / fl, fny / fl, fnz / fl])
          if (!triSlot) continue
        }

        if (job.splitLightsByZ && job.splitLightsByZ.includes(triSlot)) {
          triSlot = triCz > 0 ? 'light_tail' : 'light_head'
        }
        if (job.dropGlassBelowY !== undefined && triSlot === 'glass' && triCy < job.dropGlassBelowY) {
          triSlot = 'trim'
        }
        if (job.promoteLowOuterTrimToTire && triSlot === 'trim') {
          const cfg = job.promoteLowOuterTrimToTire
          if (triCy < cfg.maxY && Math.abs(triCx) > cfg.minAbsX && triCz >= cfg.minZ && triCz <= cfg.maxZ) {
            triSlot = 'tire'
          }
        }

        allTris.push({ p0, p1, p2, n0, n1, n2, cx: triCx, cy: triCy, cz: triCz, slot: triSlot, matName, nodeIsWheel, nodeIsCaliper })
      }
    }
  }

  // PASS 2: Discover exact 4 ground-contact tire hubs (fl, fr, rl, rr)
  const QUADS = ['fl', 'fr', 'rl', 'rr']
  const quadOf = (x, z) => `${z < 0 ? 'f' : 'r'}${x < 0 ? 'l' : 'r'}`
  const median = (arr) => {
    if (!arr.length) return 0
    const s = [...arr].sort((a, b) => a - b)
    return s[Math.floor(s.length / 2)]
  }

  const hubs = {}
  if (job.forgeBusWheels) {
    // Explicit commercial wheel hubs (for photogrammetry school bus where ground-fused wheel blobs are replaced)
    const cfg = job.forgeBusWheels
    const R = cfg.diameter * 0.5
    hubs.fl = { cx: -cfg.trackFront, cy: R, cz: cfg.zFront, minX: -cfg.trackFront - cfg.widthFront * 0.5, maxX: -cfg.trackFront + cfg.widthFront * 0.5, minY: 0, D: cfg.diameter, R }
    hubs.fr = { cx: cfg.trackFront, cy: R, cz: cfg.zFront, minX: cfg.trackFront - cfg.widthFront * 0.5, maxX: cfg.trackFront + cfg.widthFront * 0.5, minY: 0, D: cfg.diameter, R }
    hubs.rl = { cx: -cfg.trackRear, cy: R, cz: cfg.zRear, minX: -cfg.trackRear - cfg.widthRear * 0.5, maxX: -cfg.trackRear + cfg.widthRear * 0.5, minY: 0, D: cfg.diameter, R }
    hubs.rr = { cx: cfg.trackRear, cy: R, cz: cfg.zRear, minX: cfg.trackRear - cfg.widthRear * 0.5, maxX: cfg.trackRear + cfg.widthRear * 0.5, minY: 0, D: cfg.diameter, R }
  } else {
    const quadTireTris = { fl: [], fr: [], rl: [], rr: [] }
    const quadFallbackTris = { fl: [], fr: [], rl: [], rr: [] }
    const maxHubY = job.maxHubY ?? 1.08
    const minAbsX = job.wheelMinAbsX ?? 0.24
    const hubExclude = new Set(job.hubExcludeMaterials || [])
    for (const t of allTris) {
      if (hubExclude.has(t.matName)) continue
      if (Math.abs(t.cx) < minAbsX || Math.abs(t.cz) < halfLen * 0.18 || t.cy > maxHubY) continue
      const q = quadOf(t.cx, t.cz)
      if (job.splitTireFromRimRatio) {
        if (t.slot === 'rim' || t.slot === 'tire') quadTireTris[q].push(t)
      } else {
        if (t.slot === 'tire') quadTireTris[q].push(t)
        else if (t.nodeIsWheel && t.slot === 'rim') quadFallbackTris[q].push(t)
      }
    }

    for (const q of QUADS) {
      const src = quadTireTris[q].length >= 16 ? quadTireTris[q] : quadFallbackTris[q]
      if (src.length < 6) continue
      let yFloor = Infinity
      for (const t of src) {
        const m = Math.min(t.p0[1], t.p1[1], t.p2[1])
        if (m < yFloor) yFloor = m
      }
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
      const D = Math.min(1.16, Math.max(0.40, mxY - mnY))
      hubs[q] = { cx: (mnX + mxX) * 0.5, cy: mnY + D * 0.5, cz: (mnZ + mxZ) * 0.5, minX: mnX, maxX: mxX, minY: mnY, D, R: D * 0.5, src }
    }

    // Cross-check tire diameters across all 4 corners to clamp stray outliers
    const validDs = QUADS.map((q) => hubs[q]?.D).filter((d) => d && d >= 0.40 && d <= 1.16)
    if (validDs.length >= 2) {
      const refD = Math.min(...validDs)
      for (const q of QUADS) {
        const h = hubs[q]
        if (!h || h.D <= refD * 1.16) continue
        const capped = h.src.filter((t) => Math.hypot(t.cx - h.cx, t.cz - h.cz) <= refD * 0.62 && t.cy <= h.minY + refD * 1.12)
        if (capped.length >= 6) {
          let mnX = Infinity, mxX = -Infinity, mnY = Infinity, mxY = -Infinity, mnZ = Infinity, mxZ = -Infinity
          for (const t of capped) {
            for (const p of [t.p0, t.p1, t.p2]) {
              if (p[0] < mnX) mnX = p[0]; if (p[0] > mxX) mxX = p[0]
              if (p[1] < mnY) mnY = p[1]; if (p[1] > mxY) mxY = p[1]
              if (p[2] < mnZ) mnZ = p[2]; if (p[2] > mxZ) mxZ = p[2]
            }
          }
          const D = Math.min(refD * 1.14, Math.max(0.40, mxY - mnY))
          hubs[q] = { cx: (mnX + mxX) * 0.5, cy: mnY + D * 0.5, cz: (mnZ + mxZ) * 0.5, minX: mnX, maxX: mxX, minY: mnY, D, R: D * 0.5, src: h.src }
        }
      }
    }
  }

  // PASS 3: Strict tight-sphere routing into body_shell, wheel_fl..rr, caliper_fl..rr
  const addTriToBucket = (group, slot, p0, p1, p2, n0, n1, n2) => {
    const key = `${group}|${slot}`
    let b = buckets.get(key)
    if (!b) {
      b = { group, slot, pos: [], norm: [] }
      buckets.set(key, b)
    }
    b.pos.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2])
    b.norm.push(n0[0], n0[1], n0[2], n1[0], n1[1], n1[2], n2[0], n2[1], n2[2])
  }

  for (const t of allTris) {
    if (job.forgeBusWheels) {
      // Cut out photogrammetry wheel blobs inside the 4 wheel wells (and raise bus chassis floor cleanly above ground!)
      let insideCut = false
      for (const q of QUADS) {
        const h = hubs[q]
        const dy = t.cy - h.cy, dz = t.cz - h.cz
        const r2d = Math.hypot(dy, dz)
        const inSide = q.endsWith('l') ? t.cx < -0.52 : t.cx > 0.52
        if (inSide && r2d <= h.R * 1.07 && t.cy <= h.D + 0.04) { insideCut = true; break }
      }
      if (insideCut) continue
      // Drop any stray ground-contact flaps below lower bumper skirt (`y < 0.24`)
      if (t.cy < (job.forgeBusWheels.bodyFloorY ?? 0.24)) continue
      addTriToBucket('body_shell', t.slot, t.p0, t.p1, t.p2, t.n0, t.n1, t.n2)
      continue
    }

    let group = 'body_shell'
    const q = quadOf(t.cx, t.cz)
    const hub = hubs[q]
    if (hub) {
      const dC = Math.hypot(t.cx - hub.cx, t.cy - hub.cy, t.cz - hub.cz)
      const maxVertD = Math.max(
        Math.hypot(t.p0[0] - hub.cx, t.p0[1] - hub.cy, t.p0[2] - hub.cz),
        Math.hypot(t.p1[0] - hub.cx, t.p1[1] - hub.cy, t.p1[2] - hub.cz),
        Math.hypot(t.p2[0] - hub.cx, t.p2[1] - hub.cy, t.p2[2] - hub.cz),
      )
      const maxVertY = Math.max(t.p0[1], t.p1[1], t.p2[1])
      const minVertX = Math.min(t.p0[0], t.p1[0], t.p2[0])
      const maxVertX = Math.max(t.p0[0], t.p1[0], t.p2[0])
      const xPad = job.clipWheelXPad ?? 0.025
      const minAbsXCut = job.wheelMinAbsX ?? 0
      const passMinAbsX = !minAbsXCut || (q.endsWith('l') ? maxVertX <= -minAbsXCut : minVertX >= minAbsXCut)
      const inTireX = passMinAbsX && (!job.clipWheelXToTire || (minVertX >= hub.minX - xPad && maxVertX <= hub.maxX + xPad))
      const radMul = job.wheelSphereMul ?? 1.12
      const maxVertR2D = Math.max(
        Math.hypot(t.p0[1] - hub.cy, t.p0[2] - hub.cz),
        Math.hypot(t.p1[1] - hub.cy, t.p1[2] - hub.cz),
        Math.hypot(t.p2[1] - hub.cy, t.p2[2] - hub.cz),
      )
      const trimR2DCap = t.slot === 'trim' && job.wheelMaxTrimR2D !== undefined ? job.wheelMaxTrimR2D : null
      const inWheelSphere = job.wheelMaxR2D !== undefined
        ? maxVertR2D <= (trimR2DCap ?? job.wheelMaxR2D) && inTireX
        : (dC <= hub.R * radMul && maxVertD <= hub.R * (radMul + 0.10) && maxVertY <= hub.minY + hub.D + 0.035 && inTireX && (trimR2DCap === null || maxVertR2D <= trimR2DCap))

      if ((t.nodeIsCaliper || t.slot === 'caliper') && dC <= hub.R * 0.88 && maxVertD <= hub.R * 0.96 && inTireX) {
        group = `caliper_${q}`
      } else if (
        inWheelSphere &&
        ((t.nodeIsWheel && (WHEEL_SLOTS.has(t.slot) || t.slot === 'trim' || t.slot === 'chrome')) ||
          (job.splitWheelsBySlot !== false && (
            WHEEL_SLOTS.has(t.slot) ||
            (job.includeWheelChrome && t.slot === 'chrome') ||
            (job.includeWheelTrim && t.slot === 'trim')
          )))
      ) {
        group = `wheel_${q}`
      }
    }
    let finalSlot = t.slot
    if (group === 'body_shell') {
      if (finalSlot === 'tire') finalSlot = 'trim'
      else if (finalSlot === 'rim' && job.bodyRimToTrim && !job.cloneRearWheelsToFront) finalSlot = 'trim'
    } else if (group.startsWith('wheel_')) {
      if (finalSlot === 'chrome' && job.includeWheelChrome) finalSlot = 'rim'
      else if (finalSlot === 'trim' && job.includeWheelTrim) {
        const hub = hubs[group.slice(6)]
        const r2 = hub ? Math.hypot(t.cy - hub.cy, t.cz - hub.cz) : 0
        const rimCut = job.wheelTrimRimMaxR2D ?? (hub ? hub.R * 0.66 : 0)
        finalSlot = hub && r2 > rimCut ? 'tire' : 'rim'
      }
    }
    addTriToBucket(group, finalSlot, t.p0, t.p1, t.p2, t.n0, t.n1, t.n2)
  }

  // Forge explicit CC0 commercial wheels (school_bus)
  if (job.forgeBusWheels) {
    const cfg = job.forgeBusWheels
    for (const q of QUADS) {
      const h = hubs[q]
      const isFront = q.startsWith('f')
      const isRight = q.endsWith('r')
      const w = isFront ? cfg.widthFront : cfg.widthRear
      const { tireB, rimB } = forgeCommercialWheelBuckets(h.cx, h.cy, h.cz, h.R, w, isRight, !isFront && !!cfg.duallyRear)
      buckets.set(`wheel_${q}|tire`, { group: `wheel_${q}`, slot: 'tire', pos: tireB.pos, norm: tireB.norm })
      buckets.set(`wheel_${q}|rim`, { group: `wheel_${q}`, slot: 'rim', pos: rimB.pos, norm: rimB.norm })
    }
  }

  // Optional geometric tire/rim separation for single-material wheel models
  if (job.splitTireFromRimRatio) {
    const ratio = job.splitTireFromRimRatio
    for (const corner of ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr']) {
      const srcSlots = ['rim', 'tire']
      const combinedPos = [], combinedNorm = []
      for (const sl of srcSlots) {
        const b = buckets.get(`${corner}|${sl}`)
        if (!b || b.pos.length < 9) continue
        for (let i = 0; i < b.pos.length; i++) { combinedPos.push(b.pos[i]); combinedNorm.push(b.norm[i]) }
        buckets.delete(`${corner}|${sl}`)
      }
      if (combinedPos.length < 9) continue
      let minY = 1e9, maxY = -1e9, minZ = 1e9, maxZ = -1e9
      for (let i = 0; i < combinedPos.length; i += 3) {
        const y = combinedPos[i + 1], z = combinedPos[i + 2]
        if (y < minY) minY = y; if (y > maxY) maxY = y
        if (z < minZ) minZ = z; if (z > maxZ) maxZ = z
      }
      const cy = (minY + maxY) * 0.5, cz = (minZ + maxZ) * 0.5
      const rad = Math.max(maxY - minY, maxZ - minZ) * 0.5
      const rThresh = rad * ratio
      const tireB = { group: corner, slot: 'tire', pos: [], norm: [] }
      const rimB = { group: corner, slot: 'rim', pos: [], norm: [] }
      for (let i = 0; i < combinedPos.length; i += 9) {
        const ty = (combinedPos[i + 1] + combinedPos[i + 4] + combinedPos[i + 7]) / 3
        const tz = (combinedPos[i + 2] + combinedPos[i + 5] + combinedPos[i + 8]) / 3
        const dst = Math.hypot(ty - cy, tz - cz) > rThresh ? tireB : rimB
        for (let k = 0; k < 9; k++) { dst.pos.push(combinedPos[i + k]); dst.norm.push(combinedNorm[i + k]) }
      }
      if (tireB.pos.length) buckets.set(`${corner}|tire`, tireB)
      if (rimB.pos.length) buckets.set(`${corner}|rim`, rimB)
    }
  }

  // Optional clean mirror helpers (mirrorRlToRr / mirrorFrToFl / mirrorLeftWheelsToRight)
  const mirrorWheelPair = (srcQ, dstQ) => {
    for (const [k, b] of [...buckets.entries()]) {
      if (b.group === `wheel_${dstQ}` || b.group === `caliper_${dstQ}`) buckets.delete(k)
    }
    for (const prefix of ['wheel', 'caliper']) {
      const srcG = `${prefix}_${srcQ}`, dstG = `${prefix}_${dstQ}`
      for (const b of [...buckets.values()]) {
        if (b.group !== srcG) continue
        const cPos = new Array(b.pos.length)
        const cNorm = new Array(b.norm.length)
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
  if (job.mirrorLeftWheelsToRight) { mirrorWheelPair('fl', 'fr'); mirrorWheelPair('rl', 'rr') }

  // PASS 3B: Optional clean clone of dead-straight rear wheels onto front hubs (purging BOTH rim & chrome residue!)
  if (job.cloneRearWheelsToFront && hubs.fl && hubs.fr && hubs.rl && hubs.rr) {
    for (const [k, b] of [...buckets.entries()]) {
      if (b.group === 'wheel_fl' || b.group === 'wheel_fr' || b.group === 'caliper_fl' || b.group === 'caliper_fr') {
        buckets.delete(k)
      } else if (b.group === 'body_shell' && (b.slot === 'rim' || b.slot === 'tire' || b.slot === 'caliper' || b.slot === 'brake_disc' || b.slot === 'trim' || (job.includeWheelChrome && b.slot === 'chrome'))) {
        if (b.slot === 'trim' && !job.purgeFrontTrimResidue) continue
        const nPos = [], nNorm = []
        for (let i = 0; i < b.pos.length; i += 9) {
          const cx = (b.pos[i] + b.pos[i + 3] + b.pos[i + 6]) / 3
          const cy = (b.pos[i + 1] + b.pos[i + 4] + b.pos[i + 7]) / 3
          const cz = (b.pos[i + 2] + b.pos[i + 5] + b.pos[i + 8]) / 3
          const dFL = Math.hypot(cx - hubs.fl.cx, cy - hubs.fl.cy, cz - hubs.fl.cz)
          const dFR = Math.hypot(cx - hubs.fr.cx, cy - hubs.fr.cy, cz - hubs.fr.cz)
          const purgeR = b.slot === 'chrome' ? 1.50 : 1.38
          if (dFL <= hubs.fl.R * purgeR || dFR <= hubs.fr.R * purgeR) continue
          for (let j = 0; j < 9; j++) { nPos.push(b.pos[i + j]); nNorm.push(b.norm[i + j]) }
        }
        b.pos = nPos; b.norm = nNorm
      }
    }
    const frontX = (Math.abs(hubs.fl.cx) + Math.abs(hubs.fr.cx)) * 0.5
    const frontZ = (hubs.fl.cz + hubs.fr.cz) * 0.5
    for (const [srcQ, dstQ] of [['rl', 'fl'], ['rr', 'fr']]) {
      const sh = hubs[srcQ], dh = hubs[dstQ]
      const dx = (dstQ === 'fl' ? -frontX : frontX) - sh.cx
      const dy = dh.minY - sh.minY
      const dz = frontZ - sh.cz
      for (const prefix of ['wheel', 'caliper']) {
        const srcGroup = `${prefix}_${srcQ}`, dstGroup = `${prefix}_${dstQ}`
        for (const b of [...buckets.values()]) {
          if (b.group !== srcGroup) continue
          const cPos = new Array(b.pos.length)
          for (let i = 0; i < b.pos.length; i += 3) {
            cPos[i] = b.pos[i] + dx; cPos[i + 1] = b.pos[i + 1] + dy; cPos[i + 2] = b.pos[i + 2] + dz
          }
          buckets.set(`${dstGroup}|${b.slot}`, { group: dstGroup, slot: b.slot, pos: cPos, norm: [...b.norm] })
        }
      }
    }
    if (job.bodyRimToTrim) {
      const remRim = buckets.get('body_shell|rim')
      if (remRim && remRim.pos.length) {
        let trimB = buckets.get('body_shell|trim')
        if (!trimB) { trimB = { group: 'body_shell', slot: 'trim', pos: [], norm: [] }; buckets.set('body_shell|trim', trimB) }
        for (let i = 0; i < remRim.pos.length; i++) { trimB.pos.push(remRim.pos[i]); trimB.norm.push(remRim.norm[i]) }
        buckets.delete('body_shell|rim')
      }
    }
  }

  // Optional replacement of noisy/single-mat/one-sided raw wheels with exact hub-centered CC0 forged wheels!
  if (job.replaceWithForgedWheels && (hubs.fl || job.replaceWithForgedWheels.zFront !== undefined)) {
    const cfg = job.replaceWithForgedWheels
    if (!hubs.rr && hubs.rl) hubs.rr = { ...hubs.rl, cx: -hubs.rl.cx }
    if (!hubs.rl && hubs.rr) hubs.rl = { ...hubs.rr, cx: -hubs.rr.cx }
    if (!hubs.fr && hubs.fl) hubs.fr = { ...hubs.fl, cx: -hubs.fl.cx }
    if (!hubs.fl && hubs.fr) hubs.fl = { ...hubs.fr, cx: -hubs.fr.cx }
    const frontX = cfg.trackFront ?? (Math.abs(hubs.fl.cx) + Math.abs(hubs.fr.cx)) * 0.5
    const rearX = cfg.trackRear ?? (Math.abs(hubs.rl.cx) + Math.abs(hubs.rr.cx)) * 0.5
    const frontZ = cfg.zFront ?? (hubs.fl.cz + hubs.fr.cz) * 0.5
    const rearZ = cfg.zRear ?? (hubs.rl.cz + hubs.rr.cz) * 0.5
    const D = cfg.diameter ?? Math.min(hubs.fl.D, hubs.fr.D, hubs.rl.D, hubs.rr.D)
    const R = D * 0.5
    const wF = cfg.widthFront ?? 0.24
    const wR = cfg.widthRear ?? wF
    // Delete raw wheel/caliper buckets AND purge any raw tire/rim triangles left on body_shell inside wheel cylinders!
    for (const [k, b] of [...buckets.entries()]) {
      if (b.group.startsWith('wheel_') || b.group.startsWith('caliper_')) buckets.delete(k)
      else if (b.group === 'body_shell' && cfg.purgeBodySlots && cfg.purgeBodySlots.includes(b.slot)) {
        const nPos = [], nNorm = []
        const centers = [[-frontX, R, frontZ, wF], [frontX, R, frontZ, wF], [-rearX, R, rearZ, wR], [rearX, R, rearZ, wR]]
        for (let i = 0; i < b.pos.length; i += 9) {
          const cx = (b.pos[i] + b.pos[i + 3] + b.pos[i + 6]) / 3
          const cy = (b.pos[i + 1] + b.pos[i + 4] + b.pos[i + 7]) / 3
          const cz = (b.pos[i + 2] + b.pos[i + 5] + b.pos[i + 8]) / 3
          let kill = false
          const rMul = cfg.purgeRMul ?? 1.05
          const xMul = cfg.purgeXMul ?? 0.65
          for (const [hx, hy, hz, hw] of centers) {
            if (Math.hypot(cy - hy, cz - hz) <= R * rMul && Math.abs(cx - hx) <= hw * xMul) { kill = true; break }
          }
          if (kill) continue
          for (let j = 0; j < 9; j++) { nPos.push(b.pos[i + j]); nNorm.push(b.norm[i + j]) }
        }
        b.pos = nPos; b.norm = nNorm
      }
    }
    const specs = [
      ['fl', -frontX, R, frontZ, wF, false, false],
      ['fr', frontX, R, frontZ, wF, true, false],
      ['rl', -rearX, R, rearZ, wR, false, !!cfg.duallyRear],
      ['rr', rearX, R, rearZ, wR, true, !!cfg.duallyRear],
    ]
    for (const [q, cx, cy, cz, w, isRight, isDually] of specs) {
      if (cfg.style === 'commercial') {
        const { tireB, rimB } = forgeCommercialWheelBuckets(cx, cy, cz, R, w, isRight, isDually)
        buckets.set(`wheel_${q}|tire`, { group: `wheel_${q}`, slot: 'tire', pos: tireB.pos, norm: tireB.norm })
        buckets.set(`wheel_${q}|rim`, { group: `wheel_${q}`, slot: 'rim', pos: rimB.pos, norm: rimB.norm })
      } else {
        const { tireB, rimB, discB } = forgeAlloyWheelBuckets(cx, cy, cz, R, w, isRight, cfg.spokes ?? 5)
        buckets.set(`wheel_${q}|tire`, { group: `wheel_${q}`, slot: 'tire', pos: tireB.pos, norm: tireB.norm })
        buckets.set(`wheel_${q}|rim`, { group: `wheel_${q}`, slot: 'rim', pos: rimB.pos, norm: rimB.norm })
        buckets.set(`wheel_${q}|brake_disc`, { group: `wheel_${q}`, slot: 'brake_disc', pos: discB.pos, norm: discB.norm })
      }
    }
  }

  // PASS 4: Auto-straighten any pre-steered FRONT wheels ONLY (`fl`, `fr`) to exact 0.0° straight-ahead!
  for (const q of ['fl', 'fr']) {
    const wGroup = `wheel_${q}`
    const hub = hubs[q]
    if (!hub) continue
    const tireB = buckets.get(`${wGroup}|tire`)
    const sampleBuckets = tireB && tireB.pos.length >= 60 ? [tireB] : [...buckets.values()].filter((b) => b.group === wGroup)
    if (!sampleBuckets.length) continue
    const pts = []
    for (const sb of sampleBuckets) {
      const step = Math.max(3, Math.floor(sb.pos.length / 1800) * 3)
      for (let i = 0; i < sb.pos.length; i += step) pts.push([sb.pos[i] - hub.cx, sb.pos[i + 2] - hub.cz])
    }
    if (pts.length < 12) continue
    const widthAt = (deg) => {
      const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r)
      let mnX = Infinity, mxX = -Infinity
      for (let i = 0; i < pts.length; i++) {
        const rx = pts[i][0] * c + pts[i][1] * s
        if (rx < mnX) mnX = rx; if (rx > mxX) mxX = rx
      }
      return mxX - mnX
    }
    const origW = widthAt(0)
    let bestDeg = 0, bestW = origW
    for (let deg = -35; deg <= 35; deg += 1) {
      const w = widthAt(deg)
      if (w < bestW) { bestW = w; bestDeg = deg }
    }
    if (Math.abs(bestDeg) >= 3 && bestW < origW * 0.96) {
      for (let deg = bestDeg - 1.5; deg <= bestDeg + 1.5; deg += 0.25) {
        const w = widthAt(deg)
        if (w < bestW) { bestW = w; bestDeg = deg }
      }
      const r = (bestDeg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r)
      for (const b of buckets.values()) {
        if (b.group !== wGroup && b.group !== `caliper_${q}`) continue
        for (let i = 0; i < b.pos.length; i += 3) {
          const dx = b.pos[i] - hub.cx, dz = b.pos[i + 2] - hub.cz
          b.pos[i] = hub.cx + dx * c + dz * s
          b.pos[i + 2] = hub.cz - dx * s + dz * c
          const nx = b.norm[i], nz = b.norm[i + 2]
          b.norm[i] = nx * c + nz * s
          b.norm[i + 2] = -nx * s + nz * c
        }
      }
    }
  }

  } // end else (!job.cadSchoolBus)

  // PASS 5 & 6: Build clean normalized Document + simplifyProtected (guaranteed <= 600 KB, NEVER re-reads quantized GLB!)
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
        // Center wheel hub strictly on TIRE geometry (when present) so protruding hubcaps/domes never shift steerPivot!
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

    // Simplify a single primitive cleanly (strip NORMAL -> weld -> MeshoptSimplifier -> rebuild 42° normals)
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
        if (PROTECTED_SLOTS.has(sl) || (isWheel && sl === 'rim' && !job.simplifyWheelRims && !forceWheelSimp && t <= 3500)) {
          protectedTris += t
        } else {
          restTris += t
        }
      }
    }

    const restBudget = Math.max(4500, passTargetTris - Math.min(protectedTris, passMaxPaint + passMaxGlass))
    const restRatio = restTris > restBudget ? Math.max(0.05, restBudget / restTris) : 1
    for (const m of outDoc.getRoot().listMeshes()) {
      const isWheel = m.getName().startsWith('wheel_')
      for (const p of m.listPrimitives()) {
        const sl = p.getMaterial()?.getName() || 'trim'
        const t = Math.round(p.getAttribute('POSITION').getCount() / 3)
        if (t < 150) continue
        if (sl === 'paint' || sl === 'paint_secondary') {
          if (t > passMaxPaint) await simplifyPrim(p, Math.max(0.18, passMaxPaint / t), job.paintSimpError ?? 0.015, false)
        } else if (sl === 'glass') {
          if (t > passMaxGlass) await simplifyPrim(p, Math.max(0.16, passMaxGlass / t), 0.018, false)
        } else if (sl === 'light_head' || sl === 'light_tail' || sl === 'light_amber') {
          const lCap = job.maxLightPrimTris ?? 4500
          if (t > lCap) await simplifyPrim(p, Math.max(0.25, (lCap * 0.78) / t), 0.022, false)
        } else if (isWheel) {
          const cap = forceWheelSimp ? 1200 : (job.maxWheelPrimTris || 1800)
          if ((job.simplifyWheelRims || forceWheelSimp || t > 3500) && t > cap) {
            await simplifyPrim(p, Math.max(0.08, cap / t), 0.025, false)
          }
        } else if (restRatio < 0.96) {
          const r = Math.max(0.05, restRatio * (sl === 'interior' ? 0.55 : 0.95))
          await simplifyPrim(p, r, 0.032, false)
        }
      }
    }

    await outDoc.transform(weld({ tolerance: 0.00025 }))
    return outDoc
  }

  const outDir = join(OUT_ROOT, job.id)
  const extPath = join(outDir, 'exterior.glb')

  // Build bespoke 3D cockpit GLB first so we know exact remaining budget out of 600 KB
  const { rootNodes, materialOverrides } = buildCockpitScene({
    id: job.id,
    length: job.targetLength,
    ...job.cockpit,
  })
  const packed = packGlb(rootNodes, materialOverrides)
  const cpDoc = await io.readBinary(new Uint8Array(packed.glb))
  const cpPath = join(outDir, 'cockpit.glb')
  const cpBytes = await writeCompressedGlb(io, cpDoc, cpPath, 8, true)

  // Progressive clean passes (NEVER touches quantized coords!) until ext + cp <= 594 KB
  let tBudget = job.targetTris || 28000
  let pBudget = job.maxPaintTris || 16000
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

  const wheels = {}
  let paintTris = 0, flipped = 0, sharp = 0
  for (const node of doc.getRoot().listNodes()) {
    const nm = node.getName()
    const mesh = node.getMesh()
    if (!mesh) continue
    const wm = node.getWorldMatrix()
    if (/^wheel_(fl|fr|rl|rr)$/.test(nm)) {
      const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]
      const tmp = [0, 0, 0]
      for (const p of mesh.listPrimitives()) {
        const pos = p.getAttribute('POSITION')
        for (let i = 0; i < pos.getCount(); i++) {
          pos.getElement(i, tmp)
          const w = xf(wm, tmp)
          for (let k = 0; k < 3; k++) { if (w[k] < mn[k]) mn[k] = w[k]; if (w[k] > mx[k]) mx[k] = w[k] }
        }
      }
      wheels[nm] = { sz: mx.map((v, i) => +(v - mn[i]).toFixed(3)), cen: mx.map((v, i) => +((v + mn[i]) / 2).toFixed(3)), minY: +mn[1].toFixed(3) }
    }
    for (const p of mesh.listPrimitives()) {
      if (p.getMaterial()?.getName() !== 'paint') continue
      const pos = p.getAttribute('POSITION'), norm = p.getAttribute('NORMAL'), idx = p.getIndices()
      const cnt = idx ? idx.getCount() : pos.getCount()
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
        if (Math.min(n0[0] * n1[0] + n0[1] * n1[1] + n0[2] * n1[2], n1[0] * n2[0] + n1[1] * n2[1] + n1[2] * n2[2], n2[0] * n0[0] + n2[1] * n0[1] + n2[2] * n0[2]) < 0.7) sharp++
      }
    }
  }
  const issues = []
  if (totKB > 600) issues.push(`OVER_600KB(${totKB})`)
  if (paintTris < 50) issues.push(`LOW_PAINT(${paintTris})`)
  const flipPct = paintTris ? +(flipped * 100 / paintTris).toFixed(1) : 0
  const sharpPct = paintTris ? +(sharp * 100 / paintTris).toFixed(1) : 0
  if (flipPct > 1.5) issues.push(`FLIP(${flipPct}%)`)
  const maxW = job.maxWheelW ?? 0.50
  for (const k of ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr']) {
    const w = wheels[k]
    if (!w) { issues.push(`MISS:${k}`); continue }
    const limW = k.startsWith('wheel_r') && job.maxRearWheelW ? job.maxRearWheelW : maxW
    if (w.sz[0] > limW) issues.push(`WIDE(${w.sz[0]}):${k}`)
    const asp = Math.max(w.sz[1], w.sz[2]) / Math.max(0.01, Math.min(w.sz[1], w.sz[2]))
    if (asp > 1.13) issues.push(`OVAL(${w.sz[1]}x${w.sz[2]}):${k}`)
  }
  if (wheels.wheel_fl && wheels.wheel_fr) {
    if (Math.abs(wheels.wheel_fl.cen[1] - wheels.wheel_fr.cen[1]) > 0.035) issues.push('ASYM_FY')
    if (Math.abs(wheels.wheel_fl.cen[2] - wheels.wheel_fr.cen[2]) > 0.055) issues.push('ASYM_FZ')
  }
  if (wheels.wheel_rl && wheels.wheel_rr) {
    if (Math.abs(wheels.wheel_rl.cen[1] - wheels.wheel_rr.cen[1]) > 0.035) issues.push('ASYM_RY')
    if (Math.abs(wheels.wheel_rl.cen[2] - wheels.wheel_rr.cen[2]) > 0.055) issues.push('ASYM_RZ')
  }
  const b = getBounds(doc.getRoot().listScenes()[0])
  const dims = b.max.map((v, i) => +(v - b.min[i]).toFixed(2))
  return { id, extKB, cpKB, totKB, dims, yMin: +b.min[1].toFixed(3), paintTris, flipPct, sharpPct, issues }
}

const seat = (left, height, aft, reach, drop, diameter, cluster, tilt) =>
  ({ left, height, aft, reach, drop, diameter, cluster, tilt })

// =========================================================================
// WAVE 3B CAR BUILD BLUEPRINTS — 20 VERIFIED CC-BY-4.0 ICONS
// =========================================================================
export const WAVE3B_CARS = [
  // ---- AMERICAN MUSCLE, CLASSICS, TRUCKS & SUVS (9) ----
  {
    id: 'mustang_roush',
    rawDir: 'ford-mustang-roush',
    forward: '+z',
    targetLength: 4.78,
    targetTris: 30000,
    maxPaintTris: 18000,
    dropDeepInteriorOnHeavy: true,
    splitTireFromRimRatio: 0.67,
    splitLightsByZ: ['light_head'],
    rules: {
      Paint: 'paint', Coloured: 'trim', Base: 'trim',
      Wheel1A: 'rim', Wheel2A: 'rim',
      GlassMtl: 'glass', GlassDarkMtl: 'glass',
      GlassRedMtl: 'light_tail', Lights: 'light_head',
      BadgeA: 'chrome', TexturedA: 'trim',
      Grille2A: 'trim', Grille1A: 'trim', Grille4A: 'trim',
      paint1Mtl: 'caliper', ColouredMtl: 'caliper', CalliperBadgeBMtl: 'caliper',
      interior: 'interior', interior_o: 'interior', color2_o: 'interior',
    },
    cockpit: {
      width: 1.92, height: 1.38, cowlZ: -0.52, headerZ: 0.04, cowlY: 0.94,
      seat: seat(0.42, 1.09, 0.34, 0.42, 0.22, 0.36, 0.64, 0.31),
      cockpitArchetype: 'mustang-dual-screen', drivetrainKind: 'ice', defaultHex: '#1849a8', paintFinish: 'metallic',
    },
  },
  {
    id: 'corvette_c1',
    rawDir: 'chevy-corvette-c1',
    forward: '+z',
    targetLength: 4.50,
    targetTris: 26000,
    splitLightsByZ: ['light_head'],
    rules: {
      nodamage: 'paint', chrome: 'chrome', wheel: 'rim', tire: 'tire',
      glass: 'glass', lights: 'light_head', undercarriage: 'undercarriage',
      interior: 'interior', mirror: 'chrome',
    },
    cockpit: {
      width: 1.79, height: 1.26, cowlZ: -0.34, headerZ: 0.08, cowlY: 0.86,
      seat: seat(0.38, 1.03, 0.38, 0.41, 0.21, 0.39, 0.64, 0.28),
      cockpitArchetype: 'muscle-retro-chrome', drivetrainKind: 'ice', defaultHex: '#181a1f', paintFinish: 'solid',
    },
  },
  {
    id: 'impala_67',
    rawDir: 'chevy-impala-1967',
    forward: '-x',
    targetLength: 5.42,
    targetTris: 26000,
    skipGroundShadowQuads: true,
    // Replace pre-steered open-backed raw wheels with classic 5-spoke Cragar SS muscle alloys + zero fender clipping!
    replaceWithForgedWheels: {
      style: 'alloy', spokes: 5, diameter: 0.72, widthFront: 0.23, widthRear: 0.24,
      purgeBodySlots: ['trim', 'chrome'],
    },
    // Sample 1024x1024 PNG texture per triangle (black Supernatural body + gleaming chrome bumpers/trim)
    textureClassify: (r, g, b, x, y, z, W, H, L) => {
      const lum = 0.299 * r + 0.587 * g + 0.114 * b
      const sat = Math.max(r, g, b) - Math.min(r, g, b)
      // Red taillights at rear
      if (z > L * 0.42 && r > 0.36 && r > g * 1.65 && r > b * 1.65) return 'light_tail'
      // Headlights at front nose
      if (z < -L * 0.44 && lum > 0.45 && y > 0.42 && y < 0.85 && Math.abs(x) > 0.35) return 'light_head'
      // Raw wheels strictly below arch lip (discovered for exact axle centers, then replaced cleanly by 5-spoke alloys!)
      const nearFrontZ = Math.abs(z + 1.82) < 0.38
      const nearRearZ = Math.abs(z - 1.24) < 0.38
      if ((nearFrontZ || nearRearZ) && Math.abs(x) > 0.72 && y < 0.66) return 'tire'
      // Windshield & side/rear greenhouse glass
      if (y > 0.76 && y < 1.24 && z > -0.85 && z < 1.65 && Math.abs(x) < 0.86 && lum > 0.16 && lum < 0.50 && sat < 0.12) {
        return 'glass'
      }
      // Chrome bumpers, grille & side trim strips
      if (lum > 0.44 && sat < 0.14) return 'chrome'
      if (y < 0.28) return 'undercarriage'
      return 'paint'
    },
    cockpit: {
      width: 2.02, height: 1.41, cowlZ: -0.58, headerZ: -0.02, cowlY: 0.96,
      seat: seat(0.45, 1.12, 0.26, 0.43, 0.22, 0.39, 0.65, 0.28),
      cockpitArchetype: 'muscle-retro-chrome', drivetrainKind: 'ice', defaultHex: '#121318', paintFinish: 'solid',
    },
  },
  {
    id: 'skylark_53',
    rawDir: 'buick-skylark-1953',
    forward: '+z',
    targetLength: 5.27,
    targetTris: 28000,
    maxPaintTris: 18000,
    simplifyWheelRims: true,
    maxWheelPrimTris: 1800,
    dropDeepInteriorOnHeavy: true,
    includeWheelChrome: true,
    rules: {
      material_0: 'paint', material_1: 'chrome', material_10: 'tire', material_9: 'rim',
      material_7: 'light_tail', material_2: 'glass', material_3: 'interior',
      material_5: 'trim', material_6: 'interior', material_8: 'chrome', material_11: 'chrome', material_4: 'light_head',
    },
    cockpit: {
      width: 2.03, height: 1.44, cowlZ: -0.50, headerZ: 0.04, cowlY: 0.95,
      seat: seat(0.44, 1.12, 0.28, 0.43, 0.22, 0.40, 0.65, 0.28),
      cockpitArchetype: 'classic-gt-wood', drivetrainKind: 'ice', defaultHex: '#183668', paintFinish: 'metallic',
    },
  },
  {
    id: 'ford_bronco',
    rawDir: 'ford-bronco',
    forward: '+z',
    targetLength: 4.81,
    targetTris: 18000,
    maxPaintTris: 10000,
    maxGlassTris: 2800,
    maxLightPrimTris: 2200,
    paintSimpError: 0.022,
    simplifyWheelRims: true,
    maxWheelPrimTris: 1000,
    dropDeepInteriorOnHeavy: true,
    clipWheelXToTire: true,
    wheelMinAbsX: 0.68,
    wheelSphereMul: 1.05,
    includeWheelTrim: true,
    splitLightsByZ: ['light_head'],
    promoteLowOuterTrimToTire: { maxY: 0.90, minAbsX: 0.68, minZ: -2.18, maxZ: 1.88 },
    maxHubY: 0.94,
    rules: {
      Carbonized_Grey: 'paint',
      '021_Ford_Bronco_Wildtrak_black': 'trim',
      '021_Ford_Bronco_Wildtrak_vehicle_generic_tyrewallblack': 'rim',
      '021_Ford_Bronco_Wildtrak_Brake_disk_380_272': 'brake_disc',
      '021_Ford_Bronco_Wildtrak_vitres_exterieur': 'glass',
      '021_Ford_Bronco_Wildtrak_vehicle_generic_glasswindows2': 'glass',
      '021_Ford_Bronco_Wildtrak_lights_red': 'light_tail',
      '021_Ford_Bronco_Wildtrak_red2': 'light_tail',
      '021_Ford_Bronco_Wildtrak_dinghyblack': 'light_tail',
      Signals: 'light_amber',
      '021_Ford_Bronco_Wildtrak_vehicle_generic_smallspecmap': 'light_head',
      '021_Ford_Bronco_Wildtrak_seats_paint': 'interior',
      '021_Ford_Bronco_Wildtrak_ceinture2': 'interior',
      '021_Ford_Bronco_Wildtrak_ford_bronco_4door_2021_wildtrak_logo': 'trim',
      Color_M03: 'chrome', material: 'trim',
    },
    cockpit: {
      width: 1.98, height: 1.88, cowlZ: -0.62, headerZ: -0.14, cowlY: 1.24,
      seat: seat(0.45, 1.46, 0.22, 0.44, 0.23, 0.37, 0.66, 0.26),
      cockpitArchetype: 'luxury-suv-wide', drivetrainKind: 'ice', defaultHex: '#2f6f78', paintFinish: 'metallic',
    },
  },
  {
    id: 'ford_f250',
    rawDir: 'ford-f250',
    forward: '+z',
    targetLength: 6.10,
    targetTris: 28000,
    maxPaintTris: 18000,
    simplifyWheelRims: true,
    maxWheelPrimTris: 1800,
    dropDeepInteriorOnHeavy: true,
    replaceWithForgedWheels: { style: 'alloy', spokes: 6, diameter: 0.86, widthFront: 0.29, widthRear: 0.29 },
    maxHubY: 1.15,
    rules: {
      paint: 'paint', material: 'tire', disk: 'rim', Material: 'glass',
      glass_headlight: 'light_head', reflector: 'light_head',
      gloss_1: 'chrome', bumper: 'chrome', logo_1: 'chrome',
      plastic_black: 'trim', '.006__0': 'trim',
    },
    nodeRules: [
      // Main cab, exterior pickup bed, tailgate & roof panels in Ford F-250 share `.006__0`
      { match: /\.(?:008|020|023|000)__0$/i, slot: 'paint' },
    ],
    cockpit: {
      width: 2.08, height: 2.02, cowlZ: -0.78, headerZ: -0.26, cowlY: 1.38,
      seat: seat(0.48, 1.62, 0.08, 0.44, 0.23, 0.38, 0.66, 0.26),
      cockpitArchetype: 'luxury-suv-wide', drivetrainKind: 'ice', defaultHex: '#1c3e6b', paintFinish: 'metallic',
    },
  },
  {
    id: 'ram_3500',
    rawDir: 'dodge-ram-3500',
    forward: '+z',
    targetLength: 6.20,
    targetTris: 26000,
    maxWheelW: 0.36,
    maxRearWheelW: 0.56, // Authentic Ram 3500 Dually dual-rear wheels!
    maxHubY: 1.15,
    replaceWithForgedWheels: { style: 'commercial', diameter: 0.82, widthFront: 0.27, widthRear: 0.50, duallyRear: true },
    includeWheelTrim: false,
    rules: {
      '1___Default': 'paint', '2___Default': 'paint',
      e3964ed5_dds01: 'trim', '6___Default': 'chrome',
      tire01: 'tire', tire010: 'tire', tire011: 'tire',
      '1___Default1': 'rim', '1___Default2': 'rim',
      '5___Default': 'glass', '1___Default0': 'trim', '8___Default': 'trim', '9___Default': 'chrome',
      '7490932d_dds01': 'interior',
    },
    cockpit: {
      width: 2.12, height: 2.01, cowlZ: -0.76, headerZ: -0.22, cowlY: 1.38,
      seat: seat(0.49, 1.62, 0.12, 0.44, 0.23, 0.38, 0.66, 0.26),
      cockpitArchetype: 'luxury-suv-wide', drivetrainKind: 'ice', defaultHex: '#8c1b22', paintFinish: 'metallic',
    },
  },
  {
    id: 'durango_srt',
    rawDir: 'dodge-durango-srt',
    forward: '+z',
    targetLength: 5.10,
    targetTris: 28000,
    maxPaintTris: 18000,
    simplifyWheelRims: true,
    dropDeepInteriorOnHeavy: true,
    clipWheelXToTire: true,
    wheelMinAbsX: 0.54,
    // Strict 2D cylindrical radial gates: Brake1Mtl 5-spoke SRT rims end cleanly at r2 <= 0.34m while
    // black plastic wheel-well fender arches begin at r2 >= 0.42m (8cm zero-vertex gap!), and SRT tires end at r2 <= 0.44m.
    wheelMaxR2D: 0.442,
    wheelMaxTrimR2D: 0.350,
    wheelTrimRimMaxR2D: 0.350,
    hubExcludeMaterials: ['Meshpart2Mtl'],
    includeWheelTrim: true,
    hubClusterR: 0.46,
    mirrorFrToFl: true,
    mirrorRlToRr: true,
    maxHubY: 0.88,
    rules: {
      Meshpart12Mtl: 'paint',
      Meshpart5Mtl: 'tire', Meshpart3Mtl: 'tire', Meshpart2Mtl: 'tire',
      Brake1Mtl: 'trim', Caliper1Mtl: 'undercarriage',
      Meshpart19Mtl: 'glass', '01Mtl': 'glass', '05Mtl': 'glass', Meshpart60Mtl: 'glass',
      Hb1Mtl: 'light_head', Rleft1Mtl: 'light_tail',
      Union1Mtl: 'exhaust', Union2Mtl: 'exhaust',
      SteeringWheel1Mtl: 'interior', Meshpart71Mtl: 'interior', Meshpart84Mtl: 'interior', Meshpart103Mtl: 'interior',
    },
    cockpit: {
      width: 1.96, height: 1.82, cowlZ: -0.66, headerZ: -0.14, cowlY: 1.24,
      seat: seat(0.45, 1.46, 0.20, 0.43, 0.23, 0.36, 0.66, 0.28),
      cockpitArchetype: 'luxury-suv-wide', drivetrainKind: 'ice', defaultHex: '#a8141c', paintFinish: 'metallic',
    },
  },
  {
    id: 'escalade',
    rawDir: 'cadillac-escalade',
    forward: '+z',
    targetLength: 5.38,
    targetTris: 28000,
    maxPaintTris: 18000,
    simplifyWheelRims: true,
    dropDeepInteriorOnHeavy: true,
    includeWheelChrome: true,
    splitLightsByZ: ['light_head'],
    maxHubY: 1.08,
    rules: {
      car_body: 'paint', tire: 'tire',
      WheelsPaint_Black_Gloss_008: 'rim', Wheelspolish_cast_aluminum_inner1: 'rim',
      EMetal_Rotor_Txt_004: 'brake_disc',
      window: 'glass', chrome: 'chrome', mirror: 'chrome', metal_002: 'chrome',
      EGlass_Red_Tint_002: 'light_tail', EGlass_Amber_004: 'light_amber', ELED_Light_Pipe_002: 'light_head',
      BLACK_GLL: 'trim', ERubber_Black_002: 'trim', chassis: 'undercarriage', Glass_surr: 'trim',
      Ealpha: 'trim', Ecombined_texture_maps_004: 'trim',
      interior: 'interior', wood_trime: 'interior', EFabric_Black_Speaker_Mesh1: 'interior',
      EFRONT_OLED_SCREEN1: 'interior', EBACK_SCREEN_MAIN_MENU1: 'interior', EScreens1: 'interior',
      Efront_hvac1: 'interior', EREAR_HVAC1: 'interior',
    },
    cockpit: {
      width: 2.06, height: 1.94, cowlZ: -0.70, headerZ: -0.18, cowlY: 1.32,
      seat: seat(0.47, 1.56, 0.16, 0.44, 0.23, 0.37, 0.66, 0.26),
      cockpitArchetype: 'rolls-luxury-wood', drivetrainKind: 'ice', defaultHex: '#15171d', paintFinish: 'metallic',
    },
  },

  // ---- BAY AREA EVERYDAY, EVS, OFF-ROADERS, VANS & SCHOOL BUS (11) ----
  {
    id: 'land_cruiser',
    rawDir: 'toyota-land-cruiser',
    forward: '+z',
    targetLength: 4.95,
    targetTris: 28000,
    maxPaintTris: 18000,
    maxGlassTris: 10000,
    simplifyWheelRims: true,
    dropDeepInteriorOnHeavy: true,
    clipWheelXToTire: true,
    clipWheelXPad: 0.02,
    wheelMinAbsX: 0.65,
    // Material__1390 discovers the exact 4-corner axle center (sub-mm identical 0.593m inner wheel barrel!),
    // while strict wheelMaxR2D: 0.420 captures 100% of Material__1388 rubber tires (r2 <= 0.415m) and leaves
    // 100% of the curved black wheel-well fender arches (r2 >= 0.435m) stationary on body_shell|trim!
    wheelMaxR2D: 0.420,
    wheelTrimRimMaxR2D: 0.240,
    includeWheelTrim: true,
    includeWheelChrome: true,
    mirrorRlToRr: true,
    mirrorFrToFl: true,
    // Skip SketchUp dark backface mesh `tinted_window` (58k tris poking through white doors!) — keep real `windows`!
    skipMaterials: ['material_0', 'tinted_window'],
    maxHubY: 0.84,
    rules: {
      body: 'paint', Material__1390: 'tire', Material__1388: 'trim', Material__1389: 'chrome',
      windows: 'glass', Material__1498: 'glass', Material__1572: 'glass',
      Material__1410: 'light_tail', Material__1567: 'light_tail', Material__1409: 'light_tail', Material__1400: 'light_tail', Material__1460: 'light_tail',
      Material__1437: 'light_head', Material__1412: 'light_amber', Material__1393: 'light_head', Material__1411: 'light_head',
      Color_001: 'chrome', Material__1402: 'chrome', Material__1408: 'chrome', Material__1399: 'chrome',
      Material__1415: 'interior', Material__1398: 'trim', Material__1434: 'trim',
    },
    cockpit: {
      width: 1.98, height: 1.91, cowlZ: -0.66, headerZ: -0.14, cowlY: 1.28,
      seat: seat(0.45, 1.52, 0.18, 0.43, 0.23, 0.37, 0.66, 0.26),
      cockpitArchetype: 'luxury-suv-wide', drivetrainKind: 'ice', defaultHex: '#e9ecee', paintFinish: 'pearl',
    },
  },
  {
    id: 'pajero',
    rawDir: 'mitsubishi-pajero',
    forward: '+z',
    targetLength: 4.65,
    targetTris: 28000,
    simplifyWheelRims: true,
    maxWheelPrimTris: 1800,
    clipWheelXToTire: true,
    bodyRimToTrim: true,
    skipMaterials: ['Material.009'],
    maxHubY: 1.05,
    rules: {
      Material: 'paint', 'Material.001': 'paint_secondary',
      'Material.013': 'tire', 'Material.002': 'rim', 'Material.011': 'rim', 'Material.010': 'rim', 'Material.012': 'rim',
      Basic_Glass: 'glass', 'Basic_Glass.001': 'glass',
      'Material.016': 'light_head', 'Material.015': 'light_head', 'Material.014': 'light_tail',
      'Material.004': 'trim', 'Material.005': 'trim', 'Material.007': 'trim', 'Material.008': 'trim',
      'Material.003': 'trim', 'Material.006': 'chrome', material_0: 'trim',
    },
    cockpit: {
      width: 1.84, height: 1.86, cowlZ: -0.62, headerZ: -0.16, cowlY: 1.24,
      seat: seat(0.42, 1.48, 0.18, 0.43, 0.23, 0.37, 0.65, 0.26),
      cockpitArchetype: 'jdm-80s-analog', drivetrainKind: 'ice', defaultHex: '#254a36', paintFinish: 'metallic',
    },
  },
  {
    id: 'frontier',
    rawDir: 'nissan-frontier',
    forward: '+z',
    targetLength: 5.25,
    targetTris: 28000,
    maxPaintTris: 18000,
    dropDeepInteriorOnHeavy: true,
    maxHubY: 1.05,
    rules: {
      Navara: 'paint',
      mat97: 'tire', mat101: 'tire', mat105: 'tire', mat109: 'tire',
      mat43: 'rim', mat44: 'rim', mat45: 'rim', mat46: 'rim',
      mat47: 'rim', mat48: 'rim', mat49: 'rim', mat50: 'rim',
      Glass3: 'light_amber', '9___Default': 'light_head',
      material: 'chrome', mat42: 'chrome',
      Black: 'trim', mat29: 'trim', mat56: 'trim', mat77: 'trim', mat78: 'trim', mat67: 'trim',
      Interior: 'interior', mat57: 'interior', mat58: 'interior', mat59: 'interior', mat36: 'interior', mat61: 'interior',
    },
    cockpit: {
      width: 1.88, height: 1.81, cowlZ: -0.68, headerZ: -0.18, cowlY: 1.22,
      seat: seat(0.44, 1.44, 0.16, 0.43, 0.22, 0.37, 0.65, 0.26),
      cockpitArchetype: 'commuter-practical', drivetrainKind: 'ice', defaultHex: '#7d848b', paintFinish: 'metallic',
    },
  },
  {
    id: 'honda_fit',
    rawDir: 'honda-fit',
    forward: '+z',
    targetLength: 4.06,
    targetTris: 28000,
    maxPaintTris: 18000,
    simplifyWheelRims: true,
    dropDeepInteriorOnHeavy: true,
    splitLightsByZ: ['light_head'],
    rules: {
      Color_L02: 'paint', tire1: 'tire',
      Color_003: 'rim', Material22: 'rim', Color_001_1: 'rim', material_36: 'rim', Color_008: 'brake_disc',
      FIT_Glass: 'glass', Matte__81353: 'glass', plt2: 'glass', Translucent_Glass_Gray: 'glass',
      plt4: 'light_tail', M_0024_OrangeRed: 'light_amber',
      M_0128_White: 'light_head', '0128_White_1': 'light_head',
      Chrome: 'chrome', chrome_1: 'chrome', chrome_2: 'chrome', Metal_Corrogated_Shiny: 'chrome',
      Paint1: 'trim', Grey_Plastic1: 'trim', Fit_Glass_surr: 'trim', Black_Plastic3: 'trim',
      preto__spec: 'trim', internal: 'trim', M_0136_Charcoal: 'trim', M_0136_Csharcoals: 'trim',
      M_0131_Silver: 'trim', Matte__FFB4B: 'trim', M_0041_Chocolate: 'interior',
    },
    cockpit: {
      width: 1.70, height: 1.52, cowlZ: -0.78, headerZ: -0.22, cowlY: 1.00,
      seat: seat(0.38, 1.18, 0.08, 0.42, 0.22, 0.35, 0.64, 0.28),
      cockpitArchetype: 'commuter-practical', drivetrainKind: 'ice', defaultHex: '#2566b8', paintFinish: 'metallic',
    },
  },
  {
    id: 'honda_hrv',
    rawDir: 'honda-hrv',
    forward: '+z',
    targetLength: 4.56,
    targetTris: 28000,
    maxPaintTris: 18000,
    simplifyWheelRims: true,
    dropDeepInteriorOnHeavy: true,
    // Strip floating color-swatch balls at X=+7.5, shadow quad, and duplicate .E/.S/.SE/TypeS trim variants (keep RS!)
    skipNodePatterns: [
      /^(?:BlackPaint|GrayPaint|redPaint|SandPearlPaint|SilverPaint|WhitePaint|loading|shadowCar)/i,
      /^(?:spoiler\.(?:E|S|SE)|tyre\.(?:E|S)|grille\.(?:TypeS|E|S|SE)|PlateS\.E\.SE|brakeLight\.S\.E\.SE)/i,
    ],
    rules: {
      White_paint: 'paint', 'White_paint.001': 'paint', 'White_paint.Grille': 'paint',
      'tyre.RS': 'tire', 'velg1.RS': 'rim', 'chrome02.RS': 'rim', 'blackDoff.Velg.RS': 'rim', 'blackDoff.RS.001': 'rim',
      'cakram.RS': 'brake_disc',
      window: 'glass', trans: 'glass',
      redLamp: 'light_tail', material: 'light_head',
      chrome: 'chrome', 'chrome.001': 'chrome', chromeLamp: 'chrome', 'chromeLamp.001': 'chrome', chromeSmoke: 'chrome',
      exhaust: 'exhaust', Red_paint: 'caliper',
      blackPaint: 'trim', blackDoff01: 'trim', blackDoff02: 'trim', 'blackDoff.002': 'trim',
      'blackDoff.RS': 'trim', 'blackDoff.001': 'trim', blackBlinn: 'trim', list: 'trim', plateRS: 'trim',
    },
    cockpit: {
      width: 1.84, height: 1.62, cowlZ: -0.68, headerZ: -0.14, cowlY: 1.08,
      seat: seat(0.41, 1.28, 0.14, 0.42, 0.22, 0.36, 0.65, 0.28),
      cockpitArchetype: 'commuter-practical', drivetrainKind: 'ice', defaultHex: '#d5dde3', paintFinish: 'pearl',
    },
  },
  {
    id: 'lexus_es300h',
    rawDir: 'lexus-es-hybrid',
    forward: '+z',
    targetLength: 4.97,
    targetTris: 28000,
    maxPaintTris: 18000,
    simplifyWheelRims: true,
    dropDeepInteriorOnHeavy: true,
    clipWheelXToTire: true,
    includeWheelChrome: false,
    // Replace raw missing-RR-tire wheels with 4 crisp CC0 10-spoke luxury alloys & purge baked RR paint-tire residue!
    replaceWithForgedWheels: {
      style: 'alloy', spokes: 10, diameter: 0.67, widthFront: 0.23, widthRear: 0.23,
      purgeBodySlots: ['paint', 'trim', 'chrome'], purgeRMul: 1.08, purgeXMul: 0.85,
    },
    rules: {
      Part1Mtl: 'paint', Meshpart1Mtl: 'paint',
      Steelie1Mtl: 'rim', ChromeRl1Mtl: 'chrome', Meshpart3Mtl: 'chrome', Mesh1Mtl: 'chrome', R1Mtl: 'chrome',
      Window3Mtl: 'glass', GlassRl1Mtl: 'glass', Glass21Mtl: 'glass', Lightglass1Mtl: 'glass', Glass11Mtl: 'glass',
      Rb1Mtl: 'light_tail', Rb2Mtl: 'light_tail', Rb31Mtl: 'light_tail', Rb41Mtl: 'light_tail', Reflectors1Mtl: 'light_tail',
      Fb1Mtl: 'light_head', Leftin1Mtl: 'light_amber', YellowThing1Mtl: 'light_amber',
      Seats1Mtl: 'interior', InteriorRl1Mtl: 'interior', InteriorRl2Mtl: 'interior', Interior2Mtl: 'interior', '1Mtl': 'interior',
      Nummernschild1Mtl: 'trim', Nummernschild2Mtl: 'trim', Nummernschild3Mtl: 'trim',
    },
    nodeRules: [
      { match: /^Object_20$/i, slot: 'tire', markWheel: true },
    ],
    promoteLowOuterTrimToTire: undefined,
    cockpit: {
      width: 1.87, height: 1.45, cowlZ: -0.60, headerZ: -0.06, cowlY: 0.96,
      seat: seat(0.42, 1.13, 0.22, 0.42, 0.22, 0.36, 0.65, 0.29),
      cockpitArchetype: 'luxury-suv-wide', drivetrainKind: 'ice', defaultHex: '#636c77', paintFinish: 'metallic',
    },
  },
  {
    id: 'byd_seal',
    rawDir: 'byd-seal',
    forward: '+z',
    targetLength: 4.80,
    targetTris: 28000,
    maxPaintTris: 16000,
    simplifyWheelRims: true,
    dropDeepInteriorOnHeavy: true,
    clipWheelXToTire: true,
    wheelSphereMul: 1.03,
    bodyRimToTrim: true,
    replaceWithForgedWheels: { style: 'alloy', spokes: 5, diameter: 0.72, widthFront: 0.24, widthRear: 0.25, purgeBodySlots: ['trim', 'interior'] },
    // Exact COLOR_0 vertex-color classification (5 exact colors in Nazh Design sculpt!)
    colorClassify: (r, g, b, x, y, z, W, H, L) => {
      if (b > 0.35 && b > r * 1.2) return 'paint'
      if (r > 0.92 && g > 0.92 && b > 0.92) return z > 0 ? 'light_tail' : 'light_head'
      if (r > 0.35 && g < 0.15) return 'light_tail'
      const inWheelZ = Math.abs(z + 1.43) < 0.37 || Math.abs(z - 1.44) < 0.37
      if (r < 0.08 && g < 0.08 && b < 0.08) {
        if (y < 0.72 && Math.abs(x) > 0.62 && inWheelZ) return 'tire'
        if (y > 0.80 && Math.abs(x) < 0.88 && z > -1.35 && z < 1.85) return 'glass'
        return 'trim'
      }
      if (y < 0.68 && Math.abs(x) > 0.62 && inWheelZ) return 'rim'
      if (y > 0.84 && Math.abs(x) < 0.80 && z > -1.25 && z < 1.70) return 'glass'
      return 'interior'
    },
    cockpit: {
      width: 1.88, height: 1.46, cowlZ: -0.62, headerZ: -0.06, cowlY: 0.96,
      seat: seat(0.42, 1.13, 0.20, 0.42, 0.22, 0.36, 0.65, 0.29),
      cockpitArchetype: 'lucid-glass-cockpit', drivetrainKind: 'ev', defaultHex: '#3f5f8c', paintFinish: 'metallic',
    },
  },
  {
    id: 'byd_dolphin',
    rawDir: 'byd-dolphin',
    forward: '+z',
    targetLength: 4.29,
    targetTris: 28000,
    maxPaintTris: 16000,
    simplifyWheelRims: true,
    dropDeepInteriorOnHeavy: true,
    clipWheelXToTire: true,
    wheelSphereMul: 1.03,
    bodyRimToTrim: true,
    replaceWithForgedWheels: { style: 'alloy', spokes: 5, diameter: 0.71, widthFront: 0.23, widthRear: 0.23, purgeBodySlots: ['paint', 'trim', 'interior'], purgeRMul: 0.94, purgeXMul: 0.85 },
    // Exact COLOR_0 vertex-color classification (7 exact colors in Nazh Design sculpt!)
    colorClassify: (r, g, b, x, y, z, W, H, L) => {
      if (b > 0.45 && b > r * 1.4) return 'paint'
      if (r > 0.92 && g > 0.92 && b > 0.92) return z > 0 ? 'light_tail' : 'light_head'
      if (r > 0.40 && g < 0.22 && b < 0.25) return 'light_tail'
      const inWheelZ = Math.abs(z + 1.32) < 0.42 || Math.abs(z - 1.33) < 0.42
      if (r < 0.08 && g < 0.08 && b < 0.08) {
        if (y < 0.74 && Math.abs(x) > 0.62 && inWheelZ) return 'tire'
        if (y > 0.85 && Math.abs(x) < 0.86 && z > -1.25 && z < 1.80) return 'glass'
        return 'trim'
      }
      if (r > 0.35 && r < 0.62 && Math.abs(r - b) < 0.1) return 'trim'
      if (y < 0.70 && Math.abs(x) > 0.62 && inWheelZ) return 'rim'
      if (y > 0.88 && Math.abs(x) < 0.78 && z > -1.15 && z < 1.65) return 'glass'
      return 'interior'
    },
    cockpit: {
      width: 1.77, height: 1.57, cowlZ: -0.74, headerZ: -0.18, cowlY: 1.04,
      seat: seat(0.40, 1.24, 0.10, 0.42, 0.22, 0.35, 0.64, 0.28),
      cockpitArchetype: 'tesla-minimalist', drivetrainKind: 'ev', defaultHex: '#3588c8', paintFinish: 'metallic',
    },
  },
  {
    id: 'sprinter_van',
    rawDir: 'mercedes-sprinter',
    forward: '+z',
    targetLength: 5.93,
    targetTris: 28000,
    maxPaintTris: 18000,
    simplifyWheelRims: true,
    dropDeepInteriorOnHeavy: true,
    rules: {
      Color_A01_1: 'paint', Color_A10: 'trim', FrontColor: 'paint',
      Color_B02: 'tire', Color_A25: 'rim',
      Translucent_Glass_Gray: 'glass', Translucent_Glass_Gray_1: 'glass', Translucent_Glass_Gray_2: 'glass',
      Material: 'glass', 'Material.001': 'glass', 'Material.002': 'glass', 'Material.003': 'glass', 'Material.004': 'glass',
      Color_C12: 'light_tail', Color_F19: 'light_tail', Color_007: 'light_head', Color_000: 'light_head',
      Color_A11: 'chrome', Color_A07: 'chrome', Color_B04: 'chrome',
      Color_A18: 'interior', Color_A13: 'interior',
      Color_B01: 'trim', Color_A23: 'trim', Color_004: 'trim', Color_A01: 'trim', Color_002: 'trim', material: 'trim',
    },
    cockpit: {
      width: 2.02, height: 2.58, cowlZ: -1.78, headerZ: -1.22, cowlY: 1.48,
      seat: seat(0.48, 1.72, -1.04, 0.44, 0.265, 0.40, 0.66, 0.24),
      cockpitArchetype: 'bus-commercial', drivetrainKind: 'ice', defaultHex: '#eef1f4', paintFinish: 'solid',
    },
  },
  {
    id: 'minicab_kei',
    rawDir: 'mitsubishi-minicab-kei',
    forward: '-x',
    targetLength: 3.39,
    targetTris: 16000,
    replaceWithForgedWheels: { style: 'alloy', spokes: 6, diameter: 0.54, widthFront: 0.16, widthRear: 0.16, purgeBodySlots: ['trim', 'paint'], purgeRMul: 1.12, purgeXMul: 1.05 },
    // Sample 1024x1024 PNG texture per triangle (3,372 tris, 4 clean separate wheel components!)
    textureClassify: (r, g, b, x, y, z, W, H, L) => {
      const lum = 0.299 * r + 0.587 * g + 0.114 * b
      const sat = Math.max(r, g, b) - Math.min(r, g, b)
      // 4 wheels cleanly located at exact front z~-1.26 & rear z~+1.03, |x|>0.50 (excluding under-bed spare & front bumper!)
      const inWheelZ = Math.abs(z + 1.26) < 0.29 || Math.abs(z - 1.03) < 0.29
      if (inWheelZ && Math.abs(x) > 0.50 && y < 0.60) {
        return lum > 0.36 ? 'rim' : 'tire'
      }
      // Taillights at rear
      if (z > L * 0.44 && r > 0.42 && r > g * 1.5) return 'light_tail'
      // Amber turn signals at front
      if (z < -L * 0.43 && r > 0.55 && g > 0.25 && b < 0.25) return 'light_amber'
      // Headlights at front
      if (z < -L * 0.44 && lum > 0.55 && y > 0.52 && y < 0.90 && Math.abs(x) > 0.34) return 'light_head'
      // Dark windshield & side cab windows (strictly z < -0.50 so rear cab bulkhead stays spotless white paint!)
      if (y > 1.05 && y < 1.66 && z < -0.50 && lum < 0.38) return 'glass'
      // Rear cab bulkhead & rack stay crisp white paint (no diagonal dark window texture seam!)
      if (y > 0.90 && z >= -0.55 && z <= -0.10) return 'paint'
      // White / silver cab & bed body paint
      if (lum > 0.44 && sat < 0.18) return 'paint'
      return 'trim'
    },
    cockpit: {
      width: 1.48, height: 1.79, cowlZ: -1.48, headerZ: -1.04, cowlY: 1.16,
      seat: seat(-0.34, 1.38, -0.88, 0.38, 0.20, 0.35, 0.62, 0.24), // Authentic JDM RHD Kei Truck!
      cockpitArchetype: 'kei-pickup-util', drivetrainKind: 'ice', defaultHex: '#f1f3f5', paintFinish: 'solid',
    },
  },
  {
    id: 'school_bus',
    cadSchoolBus: true, // Crisp 1:1 CC0 CAD-Forge Blue Bird Conventional School Bus (replaces lumpy photogrammetry scan!)
    targetLength: 9.95,
    targetTris: 24000,
    forgeBusWheels: {
      diameter: 1.00,
      zFront: -3.72,
      zRear: 1.68,
      trackFront: 1.02,
      trackRear: 0.94,
      widthFront: 0.28,
      widthRear: 0.54,
      duallyRear: true,
    },
    maxWheelW: 0.34,
    maxRearWheelW: 0.60,
    cockpit: {
      width: 2.38, height: 2.86, cowlZ: -3.28, headerZ: -2.74, cowlY: 1.68,
      seat: seat(0.62, 1.94, -2.52, 0.46, 0.25, 0.44, 0.68, 0.22),
      cockpitArchetype: 'bus-commercial', drivetrainKind: 'ice', defaultHex: '#f2b705', paintFinish: 'solid',
    },
  },
]

// =========================================================================
// CLI ENTRY
// =========================================================================
const args = process.argv.slice(2)
const io = await createForgeIO()
const jobs = args.length ? WAVE3B_CARS.filter((c) => args.includes(c.id)) : WAVE3B_CARS

const results = []
for (const job of jobs) {
  try {
    const r = await processWave3BCar(io, job)
    results.push(r)
    const status = r.issues.length ? `WARN(${r.issues.join(',')})` : 'PASS'
    console.log(
      `[${status}] ${r.id.padEnd(18)} ext:${String(r.extKB).padStart(5)} KB + cp:${String(r.cpKB).padStart(4)} KB = ${String(r.totKB).padStart(5)} KB | ` +
      `dim:${r.dims.join('x')} y0:${r.yMin} | paint:${r.paintTris} flip:${r.flipPct}% sharp:${r.sharpPct}%`,
    )
  } catch (err) {
    console.error(`[FAIL] ${job.id}: ${err.message}`)
    results.push({ id: job.id, totKB: 0, issues: ['CRASH:' + err.message] })
  }
}

const bad = results.filter((r) => r.issues.length > 0)
const maxKB = Math.max(...results.map((r) => r.totKB || 0))
console.log(`\nWave 3B built ${results.length} cars. Max combined: ${maxKB.toFixed(1)} KB. Issues: ${bad.length}`)
if (bad.length) {
  for (const b of bad) console.log(`  ISSUE ${b.id}: ${b.issues.join(', ')}`)
  process.exitCode = 1
}
