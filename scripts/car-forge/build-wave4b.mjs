// Wave 4B Car Forge — builds 20 verified CC-BY-4.0 GLB cars + bespoke interactive 3D cockpits
// Ownership: wave2-builder ONLY (zero edits to shared scripts or other wave builders)
//
// Usage:
//   node scripts/car-forge/build-wave4b.mjs                 # Build all 20 Wave 4B cars
//   node scripts/car-forge/build-wave4b.mjs koenigsegg_ccx  # Build specific car ID(s)

import { existsSync, mkdirSync, readdirSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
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
    if (!invert) { pushTri(p00, p10, p11); pushTri(p00, p11, p01) }
    else { pushTri(p00, p11, p10); pushTri(p00, p01, p11) }
  }
}

// Clean CC0 forged multi-spoke alloy wheels (0.0000m hub/steerDrift/rollOrbit)
function forgeAlloyWheelBuckets(cx, cy, cz, radius, width, isRight, spokes = 5) {
  const tireB = { pos: [], norm: [] }
  const rimB = { pos: [], norm: [] }
  const discB = { pos: [], norm: [] }
  const rimR = radius * 0.64
  const outSign = isRight ? 1 : -1
  const hw = width * 0.5
  const bev = Math.min(0.032, width * 0.16)
  const rSh = radius * 0.96

  addCylinderShell(tireB, -hw + bev, hw - bev, radius, radius, 28, false)
  addCylinderShell(tireB, -hw, -hw + bev, rSh, radius, 28, false)
  addCylinderShell(tireB, hw - bev, hw, radius, rSh, 28, false)
  addCylinderShell(tireB, -hw, -hw, rimR * 0.96, rSh, 28, false)
  addCylinderShell(tireB, hw, hw, rSh, rimR * 0.96, 28, false)
  addCylinderShell(tireB, -hw, hw, rimR * 0.96, rimR * 0.96, 28, true)

  const xOut = outSign * (hw - 0.016)
  const xIn = -outSign * (hw - 0.032)
  addCylinderShell(rimB, Math.min(xIn, xOut), Math.max(xIn, xOut), rimR, rimR, 28, true)
  addCylinderShell(rimB, Math.min(xOut - outSign * 0.025, xOut), Math.max(xOut - outSign * 0.025, xOut), rimR * 0.90, rimR, 28, false)
  const hubR = rimR * 0.25
  const xHubBack = outSign * (hw - 0.068)
  addCylinderShell(rimB, Math.min(xHubBack, xOut - outSign * 0.01), Math.max(xHubBack, xOut - outSign * 0.01), hubR, hubR * 0.85, 16, false)
  addCylinderShell(rimB, xOut - outSign * 0.01, xOut - outSign * 0.01, 0.001, hubR * 0.85, 16, outSign < 0)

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
    const tx = -sa, tz = ca
    const r0 = hubR * 0.78, r1 = rimR * 0.94
    const p00 = [xSpF, sa * r0 - tx * spHalfW, ca * r0 - tz * spHalfW]
    const p01 = [xSpF, sa * r0 + tx * spHalfW, ca * r0 + tz * spHalfW]
    const p11 = [xSpF, sa * r1 + tx * spHalfW * 0.78, ca * r1 + tz * spHalfW * 0.78]
    const p10 = [xSpF, sa * r1 - tx * spHalfW * 0.78, ca * r1 - tz * spHalfW * 0.78]
    const b00 = [xSpB, p00[1], p00[2]], b01 = [xSpB, p01[1], p01[2]], b11 = [xSpB, p11[1], p11[2]], b10 = [xSpB, p10[1], p10[2]]
    if (outSign > 0) {
      pushQuad(rimB, p00, p01, p11, p10); pushQuad(rimB, b00, p00, p10, b10); pushQuad(rimB, p01, b01, b11, p11)
    } else {
      pushQuad(rimB, p00, p10, p11, p01); pushQuad(rimB, p00, b00, b10, p10); pushQuad(rimB, b01, p01, p11, b11)
    }
  }
  const discR = rimR * 0.74
  addCylinderShell(discB, -0.014, 0.014, discR, discR, 20, false)
  addCylinderShell(discB, 0.014, 0.014, 0.001, discR, 20, false)
  addCylinderShell(discB, -0.014, -0.014, 0.001, discR, 20, true)

  for (const b of [tireB, rimB, discB]) {
    for (let i = 0; i < b.pos.length; i += 3) { b.pos[i] += cx; b.pos[i + 1] += cy; b.pos[i + 2] += cz }
  }
  return { tireB, rimB, discB }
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

async function processWave4BCar(io, job) {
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

  // PASS 1: Exact rotated bounding box of included geometry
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

  // Extract ALL normalized triangles with exact 3x3 cofactor normals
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

      for (let i = 0; i + 2 < count; i += 3) {
        const i0 = idxAcc ? idxAcc.getScalar(i) : i
        const i1 = idxAcc ? idxAcc.getScalar(i + 1) : i + 1
        const i2 = idxAcc ? idxAcc.getScalar(i + 2) : i + 2

        posAcc.getElement(i0, v0); posAcc.getElement(i1, v1); posAcc.getElement(i2, v2)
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
  const quadTireTris = { fl: [], fr: [], rl: [], rr: [] }
  const quadFallbackTris = { fl: [], fr: [], rl: [], rr: [] }
  const maxHubY = job.maxHubY ?? 1.02
  const minAbsX = job.wheelMinAbsX ?? 0.24
  const hubExclude = new Set(job.hubExcludeMaterials || [])
  const hubOnly = job.hubOnlyMaterials ? new Set(job.hubOnlyMaterials) : null

  for (const t of allTris) {
    if (hubExclude.has(t.matName)) continue
    if (hubOnly && !hubOnly.has(t.matName)) continue
    if (Math.abs(t.cx) < minAbsX || Math.abs(t.cz) < halfLen * 0.16 || t.cy > maxHubY) continue
    const q = quadOf(t.cx, t.cz)
    if (hubOnly) {
      quadTireTris[q].push(t)
    } else if (job.splitTireFromRimRatio) {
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

    const clusterR = job.hubClusterR ?? 0.56
    const cluster = src.filter((t) => Math.hypot(t.cx - hx0, t.cz - hz0) <= clusterR && t.cy <= yFloor + maxHubY)
    let mnX = Infinity, mxX = -Infinity, mnY = Infinity, mxY = -Infinity, mnZ = Infinity, mxZ = -Infinity
    for (const t of cluster) {
      for (const p of [t.p0, t.p1, t.p2]) {
        if (p[0] < mnX) mnX = p[0]; if (p[0] > mxX) mxX = p[0]
        if (p[1] < mnY) mnY = p[1]; if (p[1] > mxY) mxY = p[1]
        if (p[2] < mnZ) mnZ = p[2]; if (p[2] > mxZ) mxZ = p[2]
      }
    }
    const D = Math.min(1.12, Math.max(0.38, mxY - mnY))
    hubs[q] = { cx: (mnX + mxX) * 0.5, cy: mnY + D * 0.5, cz: (mnZ + mxZ) * 0.5, minX: mnX, maxX: mxX, minY: mnY, D, R: D * 0.5, src }
  }

  // Cross-check tire diameters across all 4 corners to clamp stray outliers
  const validDs = QUADS.map((q) => hubs[q]?.D).filter((d) => d && d >= 0.38 && d <= 1.12)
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
        const D = Math.min(refD * 1.14, Math.max(0.38, mxY - mnY))
        hubs[q] = { cx: (mnX + mxX) * 0.5, cy: mnY + D * 0.5, cz: (mnZ + mxZ) * 0.5, minX: mnX, maxX: mxX, minY: mnY, D, R: D * 0.5, src: h.src }
      }
    }
  }

  // PASS 3: Strict 2D cylindrical YZ radial + tire-X containment (zero fender-well liners inside wheel_*!)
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
      const dC = Math.hypot(t.cx - hub.cx, t.cy - hub.cy, t.cz - hub.cz)
      const maxVertD = Math.max(
        Math.hypot(t.p0[0] - hub.cx, t.p0[1] - hub.cy, t.p0[2] - hub.cz),
        Math.hypot(t.p1[0] - hub.cx, t.p1[1] - hub.cy, t.p1[2] - hub.cz),
        Math.hypot(t.p2[0] - hub.cx, t.p2[1] - hub.cy, t.p2[2] - hub.cz),
      )
      const maxVertR2D = Math.max(
        Math.hypot(t.p0[1] - hub.cy, t.p0[2] - hub.cz),
        Math.hypot(t.p1[1] - hub.cy, t.p1[2] - hub.cz),
        Math.hypot(t.p2[1] - hub.cy, t.p2[2] - hub.cz),
      )
      const maxVertY = Math.max(t.p0[1], t.p1[1], t.p2[1])
      const minVertX = Math.min(t.p0[0], t.p1[0], t.p2[0])
      const maxVertX = Math.max(t.p0[0], t.p1[0], t.p2[0])
      const xPad = job.clipWheelXPad ?? 0.025
      const minAbsXCut = job.wheelMinAbsX ?? 0
      const passMinAbsX = !minAbsXCut || (q.endsWith('l') ? maxVertX <= -minAbsXCut : minVertX >= minAbsXCut)
      const inTireX = passMinAbsX && (!job.clipWheelXToTire || (minVertX >= hub.minX - xPad && maxVertX <= hub.maxX + xPad))
      const radMul = job.wheelSphereMul ?? 1.08
      const trimR2DCap = t.slot === 'trim' && job.wheelMaxTrimR2D !== undefined ? job.wheelMaxTrimR2D : null
      const inWheelCyl = job.wheelMaxR2D !== undefined
        ? maxVertR2D <= (trimR2DCap ?? job.wheelMaxR2D) && inTireX
        : (maxVertR2D <= hub.R * radMul && dC <= hub.R * (radMul + 0.06) && maxVertD <= hub.R * (radMul + 0.14) && maxVertY <= hub.minY + hub.D + 0.03 && inTireX && (trimR2DCap === null || maxVertR2D <= trimR2DCap))

      if ((t.nodeIsCaliper || t.slot === 'caliper') && maxVertR2D <= hub.R * 0.85 && maxVertD <= hub.R * 0.96 && inTireX) {
        group = `caliper_${q}`
      } else if (
        inWheelCyl &&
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

  // Optional geometric tire/rim separation for single-material wheel models
  if (job.splitTireFromRimRatio) {
    const ratio = job.splitTireFromRimRatio
    for (const corner of ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr']) {
      const combinedPos = [], combinedNorm = []
      for (const sl of ['rim', 'tire']) {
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

  // Optional clean mirror helpers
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
  if (job.mirrorFlToFr) mirrorWheelPair('fl', 'fr')
  if (job.mirrorRrToRl) mirrorWheelPair('rr', 'rl')

  // Optional clean clone of dead-straight rear wheels onto front hubs
  if (job.cloneRearWheelsToFront && hubs.fl && hubs.fr && hubs.rl && hubs.rr) {
    for (const [k, b] of [...buckets.entries()]) {
      if (b.group === 'wheel_fl' || b.group === 'wheel_fr' || b.group === 'caliper_fl' || b.group === 'caliper_fr') buckets.delete(k)
      else if (b.group === 'body_shell' && (b.slot === 'rim' || b.slot === 'tire' || b.slot === 'caliper' || b.slot === 'brake_disc' || (job.includeWheelChrome && b.slot === 'chrome'))) {
        const nPos = [], nNorm = []
        for (let i = 0; i < b.pos.length; i += 9) {
          const cx = (b.pos[i] + b.pos[i + 3] + b.pos[i + 6]) / 3
          const cy = (b.pos[i + 1] + b.pos[i + 4] + b.pos[i + 7]) / 3
          const cz = (b.pos[i + 2] + b.pos[i + 5] + b.pos[i + 8]) / 3
          const dFL = Math.hypot(cx - hubs.fl.cx, cy - hubs.fl.cy, cz - hubs.fl.cz)
          const dFR = Math.hypot(cx - hubs.fr.cx, cy - hubs.fr.cy, cz - hubs.fr.cz)
          const purgeR = b.slot === 'chrome' ? 1.42 : 1.32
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
          for (let i = 0; i < b.pos.length; i += 3) { cPos[i] = b.pos[i] + dx; cPos[i + 1] = b.pos[i + 1] + dy; cPos[i + 2] = b.pos[i + 2] + dz }
          buckets.set(`${dstGroup}|${b.slot}`, { group: dstGroup, slot: b.slot, pos: cPos, norm: [...b.norm] })
        }
      }
    }
  }

  // Optional forged multi-spoke alloy wheel replacement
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
      ['fl', -frontX, R, frontZ, wF, false],
      ['fr', frontX, R, frontZ, wF, true],
      ['rl', -rearX, R, rearZ, wR, false],
      ['rr', rearX, R, rearZ, wR, true],
    ]
    for (const [q, cx, cy, cz, w, isRight] of specs) {
      const { tireB, rimB, discB } = forgeAlloyWheelBuckets(cx, cy, cz, R, w, isRight, cfg.spokes ?? 5)
      buckets.set(`wheel_${q}|tire`, { group: `wheel_${q}`, slot: 'tire', pos: tireB.pos, norm: tireB.norm })
      buckets.set(`wheel_${q}|rim`, { group: `wheel_${q}`, slot: 'rim', pos: rimB.pos, norm: rimB.norm })
      buckets.set(`wheel_${q}|brake_disc`, { group: `wheel_${q}`, slot: 'brake_disc', pos: discB.pos, norm: discB.norm })
    }
  }

  // PASS 4: Auto-straighten pre-steered FRONT wheels (`fl`, `fr`) to exact 0.0° straight-ahead!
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

  // PASS 5 & 6: Build clean normalized Document + simplifyProtected (strict <= 594 KB, never re-reads quantized GLB!)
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
        // Optional gentle un-squashing for artist flat-spotted resting tires (restores exact circular roll!)
        if (isWheel && job.roundWheelYToZ && mxY - mnY > 0.2 && mxZ - mnZ > mxY - mnY) {
          const yScale = (mxZ - mnZ) / (mxY - mnY)
          if (yScale > 1.005 && yScale < 1.12) {
            const dyLift = (mxZ - mnZ - (mxY - mnY)) * 0.5
            for (const b of bs) {
              for (let i = 1; i < b.pos.length; i += 3) {
                b.pos[i] = oy - yShift + (b.pos[i] + yShift - oy) * yScale + dyLift
              }
            }
            oy += dyLift
          }
        }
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

  // Build bespoke 3D cockpit GLB first
  const { rootNodes, materialOverrides } = buildCockpitScene({
    id: job.id,
    length: job.targetLength,
    ...job.cockpit,
  })
  const packed = packGlb(rootNodes, materialOverrides)
  const cpDoc = await io.readBinary(new Uint8Array(packed.glb))
  const cpPath = join(outDir, 'cockpit.glb')
  const cpBytes = await writeCompressedGlb(io, cpDoc, cpPath, 8, true)

  // Progressive clean passes until ext + cp <= 594 KB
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

  let paintTris = 0, flipped = 0, sharp = 0
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh(); if (!mesh) continue
    const wm = node.getWorldMatrix()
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

  const wheels = {}
  let maxDrift = 0, maxOrbit = 0, maxBounce = 0
  const maxW = job.maxWheelW ?? 0.48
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
    if (wb.size[0] > maxW) issues.push(`WIDE(${tag}:${wb.size[0].toFixed(2)})`)
    if (hubErr > 0.015) issues.push(`HUB(${tag}:${hubErr.toFixed(3)})`)
    if (circErr > 0.09) issues.push(`CIRC(${tag}:${(circErr * 100).toFixed(1)}%)`)
    if (steerDrift > 0.025) issues.push(`DRIFT(${tag}:${steerDrift.toFixed(3)})`)
    if (rollOrbit > 0.018) issues.push(`ROLL_ORBIT(${tag}:${rollOrbit.toFixed(3)})`)
    if (rollBounce > 0.018) issues.push(`ROLL_BOUNCE(${tag}:${rollBounce.toFixed(3)})`)
    if (Math.abs(wb.lo[1]) > 0.06) issues.push(`Y0(${tag}:${wb.lo[1].toFixed(3)})`)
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
  return { id, extKB, cpKB, totKB, dims, yMin: +b.min[1].toFixed(3), paintTris, flipPct, sharpPct, maxDrift: +maxDrift.toFixed(4), maxOrbit: +maxOrbit.toFixed(4), maxBounce: +maxBounce.toFixed(4), issues }
}

const seat = (left, height, aft, reach, drop, diameter, cluster, tilt) =>
  ({ left, height, aft, reach, drop, diameter, cluster, tilt })

// =========================================================================
// WAVE 4B CAR BUILD BLUEPRINTS — 20 VERIFIED CC-BY-4.0 ICONS (13 MAKES!)
// =========================================================================
export const WAVE4B_CARS = [
  // ---- HYPERCARS (2) ----
  {
    id: 'koenigsegg_ccx',
    rawDir: 'koenigsegg-ccx',
    yawDeg: -82.6, // Straightens raw +7.4° yawed Blend export cleanly to 0.0°!
    targetLength: 4.29,
    targetTris: 28000,
    maxPaintTris: 16000,
    dropDeepInteriorOnHeavy: true,
    skipMaterials: ['Material.001', 'Material.002', 'Material.003'],
    clipWheelXToTire: true,
    mirrorFrToFl: true,
    splitLightsByZ: ['light_head'],
    rules: {
      body_color: 'paint',
      carbon_fibre: 'paint_secondary',
      black_metallic: 'trim',
      tyre: 'tire',
      rims: 'rim',
      glass: 'glass',
      exhuast: 'exhaust',
      silver: 'chrome',
      mirror: 'chrome',
      logo: 'chrome',
      badges: 'chrome',
      Mesh: 'trim',
      rubber: 'trim',
      engine: 'undercarriage',
      interior: 'interior',
      logos_interior: 'interior',
    },
    cockpit: {
      width: 1.99, height: 1.12, cowlZ: -0.60, headerZ: -0.08, cowlY: 0.78,
      seat: seat(0.40, 0.94, 0.24, 0.42, 0.21, 0.34, 0.64, 0.34),
      cockpitArchetype: 'hypercar-analog', drivetrainKind: 'ice', defaultHex: '#d85c18', paintFinish: 'metallic',
    },
  },
  {
    id: 'lambo_veneno',
    rawDir: 'lamborghini-veneno',
    yawDeg: 178.05, // Straightens raw -1.95° yawed model cleanly to 0.0°!
    targetLength: 5.02,
    targetTris: 22000,
    maxPaintTris: 14000,
    simplifyWheelRims: true,
    maxWheelPrimTris: 1400,
    dropDeepInteriorOnHeavy: true,
    splitTireFromRimRatio: 0.68,
    splitLightsByZ: ['light_head'],
    clipWheelXToTire: true,
    rules: {
      material_9: 'paint',
      material_20: 'paint',
      material_5: 'paint_secondary',
      material_3: 'trim',
      material_15: 'trim',
      wheel: 'rim',
      glass: 'glass',
      lamp: 'light_head',
      material_14: 'caliper',
      material_19: 'light_tail',
      Vt_Liu: 'chrome',
      logo: 'chrome',
      material_11: 'chrome',
      engine: 'undercarriage',
      material: 'interior',
      material_12: 'interior',
      material_17: 'trim',
      material_18: 'trim',
    },
    cockpit: {
      width: 2.08, height: 1.16, cowlZ: -0.66, headerZ: -0.10, cowlY: 0.80,
      seat: seat(0.42, 0.95, 0.26, 0.42, 0.21, 0.34, 0.64, 0.34),
      cockpitArchetype: 'lambo-wedge-cockpit', drivetrainKind: 'ice', defaultHex: '#9da4ad', paintFinish: 'metallic',
    },
  },

  // ---- GERMAN PERFORMANCE, LUXURY & SUVS (7) ----
  {
    id: 'bmw_x3',
    rawDir: 'bmw-x3',
    forward: '+z',
    targetLength: 4.71,
    targetTris: 28000,
    maxPaintTris: 18000,
    simplifyWheelRims: true,
    dropDeepInteriorOnHeavy: true,
    clipWheelXToTire: true,
    rules: {
      Carro_Pintura: 'paint',
      Carro_Pneu: 'tire',
      Carro_Roda: 'rim',
      Carro_Roda_1: 'trim',
      Carro_Freio: 'brake_disc',
      Carro_Metal_Preto: 'rim',
      Carro_Metal_Preto_1: 'trim',
      Carro_Plastico: 'trim',
      Carro_Plastico_1: 'trim',
      Carro_Cromado: 'chrome',
      Carro_Vidros: 'glass',
      Carro_Vidros_1: 'glass',
      Carro_Vidros_Vermelhos: 'light_tail',
      Carro_lanterna: 'light_tail',
      Carro_Metal_Vermelho: 'light_tail',
      Carro_Vidro_Laranja: 'light_amber',
      Carro_Metal_Farol: 'light_head',
      Carro_Metal_Farol_1: 'light_head',
      Carro_Refletor_Farol: 'light_head',
      Carro_Refletor_Farol_1: 'light_head',
      Carro_Interno: 'interior',
    },
    cockpit: {
      width: 1.89, height: 1.68, cowlZ: -0.64, headerZ: -0.12, cowlY: 1.14,
      seat: seat(0.43, 1.36, 0.18, 0.43, 0.22, 0.36, 0.65, 0.28),
      cockpitArchetype: 'luxury-suv-wide', drivetrainKind: 'ice', defaultHex: '#1f4f8f', paintFinish: 'metallic',
    },
  },
  {
    id: 'bmw_750i',
    rawDir: 'bmw-7series-f01',
    forward: '-x',
    targetLength: 5.07,
    targetTris: 28000,
    maxPaintTris: 18000,
    simplifyWheelRims: true,
    dropDeepInteriorOnHeavy: true,
    clipWheelXToTire: true,
    includeWheelChrome: true,
    rules: {
      Body_Color: 'paint',
      'Mold-Tech-11160': 'tire',
      M_0131_Silver: 'rim',
      M_0132_LightGray: 'trim',
      M_0134_DimGray: 'trim',
      M_0133_Gray: 'trim',
      M_0136_Charcoal: 'trim',
      M_0130_Gainsboro: 'chrome',
      Chrome_02: 'chrome',
      Translucent_Glass_Gray: 'glass',
      Taillight_Glass: 'light_tail',
      Headlights_1: 'light_head',
      Leather_1: 'interior',
      Leather_2: 'interior',
      Leather_3: 'interior',
      Interior_1: 'interior',
      Interior_2: 'interior',
      Wood_Trim: 'interior',
      Carpet: 'interior',
    },
    cockpit: {
      width: 1.90, height: 1.48, cowlZ: -0.60, headerZ: -0.06, cowlY: 0.98,
      seat: seat(0.43, 1.15, 0.22, 0.43, 0.22, 0.37, 0.65, 0.28),
      cockpitArchetype: 'rolls-luxury-wood', drivetrainKind: 'ice', defaultHex: '#192230', paintFinish: 'metallic',
    },
  },
  {
    id: 'hyundai_creta',
    rawDir: 'hyundai-creta',
    forward: '-x',
    targetLength: 4.30,
    targetTris: 26000,
    maxPaintTris: 16000,
    simplifyWheelRims: true,
    dropDeepInteriorOnHeavy: true,
    clipWheelXToTire: true,
    includeWheelChrome: true,
    splitLightsByZ: ['light_head'],
    rules: {
      carpaint: 'paint',
      TireBlack: 'tire',
      wheel_Emblem: 'rim',
      Chrome: 'chrome',
      D_Metal: 'chrome',
      GrilleChrome: 'chrome',
      Windows: 'glass',
      Redglass: 'light_tail',
      orange_glass: 'light_amber',
      light: 'light_head',
      light_chrome: 'light_head',
      black: 'trim',
      plastic: 'trim',
      glass_surr: 'trim',
      LicensePlate: 'trim',
      material: 'trim',
      blackinterior: 'interior',
      lether: 'interior',
      lether_perf: 'interior',
      seatbelt: 'interior',
      speaker: 'interior',
      Brown: 'interior',
      display: 'interior',
      floor: 'interior',
      costura: 'interior',
      int_plastic_2: 'interior',
      roof: 'interior',
      icons: 'interior',
      SW_costura: 'interior',
      pedal: 'interior',
      int1: 'interior',
    },
    cockpit: {
      width: 1.79, height: 1.63, cowlZ: -0.68, headerZ: -0.16, cowlY: 1.12,
      seat: seat(0.41, 1.32, 0.14, 0.42, 0.22, 0.36, 0.65, 0.27),
      cockpitArchetype: 'commuter-practical', drivetrainKind: 'ice', defaultHex: '#1b3e7c', paintFinish: 'metallic',
    },
  },
  {
    id: 'audi_a1_clubsport',
    rawDir: 'audi-a1-clubsport',
    forward: '+z',
    targetLength: 3.99,
    targetTris: 26000,
    maxPaintTris: 16000,
    simplifyWheelRims: true,
    dropDeepInteriorOnHeavy: true,
    clipWheelXToTire: true,
    rules: {
      bodyh: 'paint',
      body1: 'paint_secondary',
      tires: 'tire',
      wheel1: 'rim',
      wheel2: 'rim',
      wheel3: 'caliper',
      Color_A04: 'caliper',
      window: 'glass',
      head_lamp_main: 'light_head',
      head_lamp_o: 'light_head',
      'head_lamp_0-1': 'light_head',
      'head_lamp_0-2': 'light_head',
      'head_lamp_0-3': 'light_head',
      bhead_lamp_main2: 'light_head',
      head_lamp_0: 'glass',
      head_lamp_red: 'light_tail',
      rear_lamp_0: 'light_tail',
      carbon__spec_1: 'paint_secondary',
      silver: 'chrome',
      material: 'chrome',
      black1: 'trim',
      black2: 'trim',
      under: 'undercarriage',
      interior: 'interior',
    },
    cockpit: {
      width: 1.79, height: 1.42, cowlZ: -0.68, headerZ: -0.14, cowlY: 0.96,
      seat: seat(0.40, 1.12, 0.14, 0.42, 0.22, 0.35, 0.64, 0.29),
      cockpitArchetype: 'euro-driver-cockpit', drivetrainKind: 'ice', defaultHex: '#eef1f4', paintFinish: 'pearl',
    },
  },
  {
    id: 'audi_q7',
    rawDir: 'audi-q7',
    forward: '+z',
    targetLength: 5.05,
    targetTris: 26000,
    maxPaintTris: 16000,
    dropDeepInteriorOnHeavy: true,
    clipWheelXToTire: true,
    includeWheelChrome: true,
    rules: {
      varnish: 'paint',
      wheel_rubber: 'tire',
      metal: 'chrome',
      metal_dark: 'rim',
      brakes: 'caliper',
      glass: 'glass',
      front_lamps: 'light_head',
      brakelights_red: 'light_tail',
      blinker_lamps: 'light_amber',
      back_blinkers: 'light_amber',
      rearlights_white: 'light_head',
      chrome: 'chrome',
      mirror_left: 'chrome',
      mirror_right: 'chrome',
      black_plastic: 'trim',
      sits_leather: 'interior',
      interior: 'interior',
      panel: 'interior',
    },
    cockpit: {
      width: 1.97, height: 1.74, cowlZ: -0.66, headerZ: -0.14, cowlY: 1.18,
      seat: seat(0.45, 1.40, 0.18, 0.43, 0.22, 0.36, 0.66, 0.27),
      cockpitArchetype: 'luxury-suv-wide', drivetrainKind: 'ice', defaultHex: '#2c343e', paintFinish: 'metallic',
    },
  },
  {
    id: 'audi_a3',
    rawDir: 'audi-a3-quattro',
    forward: '+z',
    targetLength: 4.29,
    targetTris: 24000,
    clipWheelXToTire: true,
    rules: {
      paint: 'paint',
      Material__393: 'tire',
      Material__392: 'rim',
      Material__391: 'rim',
      Material__394: 'brake_disc',
      Material__338: 'glass',
      Material__301: 'interior',
      Material__290: 'trim',
      Material__335: 'light_head',
      Material__343: 'light_head',
      Material__283: 'light_amber',
      Material__282: 'light_tail',
      Material__284: 'light_tail',
      Material__297: 'light_tail',
      Material__279: 'light_tail',
      Material__285: 'light_tail',
      Material__289: 'trim',
      Material__291: 'chrome',
      Material__295: 'exhaust',
    },
    cockpit: {
      width: 1.78, height: 1.42, cowlZ: -0.66, headerZ: -0.14, cowlY: 0.96,
      seat: seat(0.40, 1.14, 0.16, 0.42, 0.22, 0.36, 0.64, 0.29),
      cockpitArchetype: 'euro-driver-cockpit', drivetrainKind: 'ice', defaultHex: '#1c2432', paintFinish: 'metallic',
    },
  },
  {
    id: 'merc_e63_w212',
    rawDir: 'mercedes-e-class-w212',
    forward: '-x',
    targetLength: 4.88,
    targetTris: 28000,
    maxPaintTris: 18000,
    simplifyWheelRims: true,
    maxWheelPrimTris: 1600,
    dropDeepInteriorOnHeavy: true,
    clipWheelXToTire: true,
    rules: {
      Body_Color: 'paint',
      'gum.006': 'tire',
      'M_0131_Silver.006': 'rim',
      M_0133_Gray: 'rim',
      M_0134_DimGray: 'brake_disc',
      M_0136_Charcoal: 'trim',
      M_0135_DarkGray: 'trim',
      M_0137_Black: 'trim',
      Chrome_02: 'chrome',
      M_0131_Silver: 'chrome',
      M_0132_LightGray: 'chrome',
      Color_A06: 'light_head',
      Projector_Lights: 'light_head',
      'Material.005': 'glass',
      Translucent_Glass_Gray: 'glass',
      'Translucent_Glass_Gray.001': 'glass',
      Taillight_Glass: 'light_tail',
      M_0021_DarkRed: 'light_tail',
      Interior_1: 'interior',
      Leather_1: 'interior',
    },
    cockpit: {
      width: 1.87, height: 1.47, cowlZ: -0.60, headerZ: -0.06, cowlY: 0.98,
      seat: seat(0.42, 1.15, 0.22, 0.42, 0.22, 0.36, 0.65, 0.28),
      cockpitArchetype: 'euro-driver-cockpit', drivetrainKind: 'ice', defaultHex: '#8d949c', paintFinish: 'metallic',
    },
  },

  // ---- BRITISH LUXURY, RALLY & ITALIAN CLASSICS (7) ----
  {
    id: 'rr_phantom',
    rawDir: 'rolls-royce-phantom',
    forward: '+z',
    targetLength: 5.76,
    targetTris: 28000,
    maxPaintTris: 16000,
    simplifyWheelRims: true,
    dropDeepInteriorOnHeavy: true,
    clipWheelXToTire: true,
    includeWheelChrome: true,
    splitLightsByZ: ['light_head'],
    rules: {
      car_body_in: 'paint',
      tire: 'tire',
      mettal_in_w: 'chrome',
      front_and_back_rr_screw: 'chrome',
      logo: 'chrome',
      car_glass: 'glass',
      front_glass_rim: 'chrome',
      back_glass_rim: 'chrome',
      front_lite_bulb: 'light_head',
      front_light_bulb: 'light_head',
      light: 'light_head',
      frond_light_back: 'trim',
      front_light_stand: 'trim',
      car_bottom: 'undercarriage',
      seat_white: 'interior',
      interior_back_box: 'interior',
      inside_button: 'interior',
      car_stearning_lite_black: 'interior',
      back_speaker_interior: 'interior',
      car_button_inside: 'interior',
      interior_mirror: 'interior',
    },
    cockpit: {
      width: 2.02, height: 1.65, cowlZ: -0.62, headerZ: -0.08, cowlY: 1.12,
      seat: seat(0.46, 1.32, 0.22, 0.44, 0.23, 0.38, 0.66, 0.27),
      cockpitArchetype: 'rolls-luxury-wood', drivetrainKind: 'ice', defaultHex: '#181c26', paintFinish: 'metallic',
    },
  },
  {
    id: 'capri_groupb',
    rawDir: 'ford-capri-groupb',
    forward: '+z',
    targetLength: 4.55,
    targetTris: 28000,
    maxPaintTris: 16000,
    simplifyWheelRims: true,
    maxWheelPrimTris: 1600,
    dropDeepInteriorOnHeavy: true,
    rawClipBox: { minY: -0.02 },
    clipWheelXToTire: true,
    splitLightsByZ: ['light_head'],
    rules: {
      PAINT: 'paint',
      MISC_SKIN: 'paint_secondary',
      MISC: 'trim',
      TIRE: 'tire',
      TREAD: 'tire',
      WHEEL: 'rim',
      DISC: 'brake_disc',
      GLASS: 'glass',
      LIGHTSGLASS: 'glass',
      LIGHTS: 'light_head',
      BADGES: 'chrome',
      METAL: 'chrome',
      COCKPIT: 'interior',
      COCKPIT_METAL: 'interior',
      COCKPIT_GLOW: 'interior',
      PAINT_FLAT1_CPIT: 'interior',
      'PAINT_FLAT1_CPIT.001': 'interior',
      LEATHER_SKIN: 'interior',
      CLOTH: 'interior',
    },
    cockpit: {
      width: 1.98, height: 1.30, cowlZ: -0.52, headerZ: 0.04, cowlY: 0.88,
      seat: seat(0.40, 1.03, 0.30, 0.41, 0.21, 0.35, 0.64, 0.31),
      cockpitArchetype: 'jdm-80s-analog', drivetrainKind: 'ice', defaultHex: '#d8e0e8', paintFinish: 'solid',
    },
  },
  {
    id: 'fiat_punto_gt',
    rawDir: 'fiat-punto-gt',
    forward: '+z',
    targetLength: 3.76,
    targetTris: 22000,
    skipMaterials: ['gt_shadow'],
    clipWheelXToTire: true,
    roundWheelYToZ: true,
    rules: {
      gt_body: 'paint',
      gt_tire: 'tire',
      gt_rim: 'rim',
      gt_windows: 'glass',
      gt_black: 'trim',
      gt_details: 'trim',
      'Hemi.001': 'trim',
      gt_license: 'chrome',
    },
    cockpit: {
      width: 1.63, height: 1.45, cowlZ: -0.72, headerZ: -0.18, cowlY: 0.96,
      seat: seat(0.37, 1.14, 0.10, 0.41, 0.22, 0.35, 0.63, 0.28),
      cockpitArchetype: 'jdm-80s-analog', drivetrainKind: 'ice', defaultHex: '#d8b41c', paintFinish: 'solid',
    },
  },
  {
    id: 'fiat_850_spider',
    rawDir: 'fiat-850-spider',
    forward: '-z',
    targetLength: 3.78,
    targetTris: 28000,
    maxPaintTris: 16000,
    simplifyWheelRims: true,
    dropDeepInteriorOnHeavy: true,
    clipWheelXToTire: true,
    includeWheelChrome: true,
    rules: {
      paint: 'paint',
      tire_side: 'tire',
      tire_tread: 'tire',
      'metal.002': 'rim',
      Chrome: 'chrome',
      metal: 'chrome',
      'Material.002': 'chrome',
      'Material.007': 'chrome',
      Exhaust: 'exhaust',
      'Material.001': 'glass',
      'Material.003': 'light_head',
      Rubber: 'trim',
      'Rubber.001': 'trim',
      'Rubber.003': 'trim',
      'matte-black': 'trim',
      Seats: 'interior',
      Wood: 'interior',
      'Material.010': 'interior',
    },
    cockpit: {
      width: 1.50, height: 1.22, cowlZ: -0.42, headerZ: 0.04, cowlY: 0.84,
      seat: seat(0.34, 0.98, 0.28, 0.40, 0.20, 0.36, 0.62, 0.28),
      cockpitArchetype: 'classic-gt-wood', drivetrainKind: 'ice', defaultHex: '#b81d24', paintFinish: 'solid',
    },
  },
  {
    id: 'jaguar_xf',
    rawDir: 'jaguar-xf',
    forward: '-z',
    targetLength: 4.96,
    targetTris: 24000,
    clipWheelXToTire: true,
    rules: {
      Meshpart20Mtl: 'paint',
      Meshpart4Mtl: 'tire',
      Meshpart1Mtl: 'rim',
      Meshpart21Mtl: 'glass',
      Meshpart18Mtl: 'chrome',
      Meshpart17Mtl: 'trim',
    },
    cockpit: {
      width: 1.88, height: 1.46, cowlZ: -0.60, headerZ: -0.06, cowlY: 0.96,
      seat: seat(0.42, 1.13, 0.22, 0.42, 0.22, 0.36, 0.65, 0.29),
      cockpitArchetype: 'rolls-luxury-wood', drivetrainKind: 'ice', defaultHex: '#134028', paintFinish: 'metallic',
    },
  },
  {
    id: 'rr_supercharged',
    rawDir: 'range-rover-supercharged',
    forward: '-z',
    targetLength: 4.97,
    targetTris: 28000,
    maxPaintTris: 16000,
    simplifyWheelRims: true,
    dropDeepInteriorOnHeavy: true,
    skipMaterials: ['CoatFl1Mtl'],
    clipWheelXToTire: true,
    splitLightsByZ: ['light_head'],
    maxHubY: 1.04,
    rules: {
      PaintFl1Mtl: 'paint',
      Wheel0031Mtl: 'tire',
      Wheel1Mtl: 'rim',
      Faraglass1Mtl: 'glass',
      Detailglass1Mtl: 'glass',
      Glass2Mtl: 'glass',
      Interiorglass1Mtl: 'glass',
      Lights0021Mtl: 'light_head',
      Lights0041Mtl: 'light_head',
      Lights0011Mtl: 'trim',
      Black2Mtl: 'trim',
      Black1Mtl: 'trim',
      Engine1Mtl: 'undercarriage',
      Interior0111Mtl: 'interior',
      InteriorAndStuff1Mtl: 'interior',
      Doorlfok0061Mtl: 'interior',
      Doorlfok0091Mtl: 'interior',
      TkInt1Mtl: 'interior',
      Interior0101Mtl: 'interior',
    },
    cockpit: {
      width: 2.03, height: 1.86, cowlZ: -0.66, headerZ: -0.14, cowlY: 1.28,
      seat: seat(0.46, 1.50, 0.18, 0.44, 0.23, 0.37, 0.66, 0.26),
      cockpitArchetype: 'rolls-luxury-wood', drivetrainKind: 'ice', defaultHex: '#1f362d', paintFinish: 'metallic',
    },
  },
  {
    id: 'rr_velar',
    rawDir: 'range-rover-velar',
    forward: '-z',
    targetLength: 4.80,
    targetTris: 26000,
    splitTireFromRimRatio: 0.67,
    clipWheelXToTire: true,
    maxHubY: 1.00,
    rules: {
      MeshesrangeRoverVelarobject0021Mtl: 'paint',
      MeshesrangeRoverVelarobject0001Mtl: 'paint_secondary',
      MeshesrangeRoverVelarwheel0021Mtl: 'rim',
      MeshesrangeRoverVelarobject0031Mtl: 'glass',
      MeshesrangeRoverVelarobject0041Mtl: 'light_head',
      MeshesrangeRoverVelarobject0071Mtl: 'light_tail',
      MeshesrangeRoverVelarobject0081Mtl: 'trim',
      MeshesrangeRoverVelarobject0101Mtl: 'chrome',
      Plates1Mtl: 'trim',
      Plates2Mtl: 'trim',
    },
    cockpit: {
      width: 2.04, height: 1.67, cowlZ: -0.64, headerZ: -0.12, cowlY: 1.16,
      seat: seat(0.45, 1.38, 0.18, 0.43, 0.22, 0.36, 0.66, 0.27),
      cockpitArchetype: 'luxury-suv-wide', drivetrainKind: 'ice', defaultHex: '#7d838a', paintFinish: 'metallic',
    },
  },

  // ---- SWEDISH CLASSIC, VW & NEW MAKE ŠKODA (4) ----
  {
    id: 'volvo_pv654',
    rawDir: 'volvo-pv654',
    forward: '+z',
    targetLength: 4.72,
    targetTris: 26000,
    skipMaterials: ['real_dark', 'flag'],
    clipWheelXToTire: true,
    includeWheelChrome: true,
    cloneRearWheelsToFront: true,
    maxHubY: 1.05,
    rules: {
      paint_main: 'paint',
      paint_2: 'paint_secondary',
      tyre_texture_bake: 'tire',
      metal: 'chrome',
      black: 'trim',
      glass: 'glass',
      lite: 'light_head',
      light: 'light_head',
      material: 'light_tail',
      grille: 'chrome',
      leather_wood: 'interior',
      blue: 'chrome',
      white_wall: 'chrome',
    },
    cockpit: {
      width: 1.72, height: 1.76, cowlZ: -0.46, headerZ: 0.04, cowlY: 1.18,
      seat: seat(0.38, 1.40, 0.30, 0.43, 0.23, 0.41, 0.65, 0.24),
      cockpitArchetype: 'classic-gt-wood', drivetrainKind: 'ice', defaultHex: '#203148', paintFinish: 'solid',
    },
  },
  {
    id: 'vw_touareg_r50',
    rawDir: 'vw-touareg-r50',
    forward: '+z',
    targetLength: 4.75,
    targetTris: 28000,
    maxPaintTris: 16000,
    simplifyWheelRims: true,
    dropDeepInteriorOnHeavy: true,
    skipMaterials: ['material_0', 'body2'],
    replaceWithForgedWheels: {
      style: 'alloy', spokes: 10, diameter: 0.78, widthFront: 0.27, widthRear: 0.27,
      trackFront: 0.83, trackRear: 0.83, zFront: -1.42, zRear: 1.38,
      purgeBodySlots: ['trim'], purgeRMul: 1.08, purgeXMul: 0.90,
    },
    maxHubY: 1.02,
    rules: {
      body1: 'paint',
      body2: 'rim',
      black: 'trim',
      'chassis.1': 'trim',
      'chassis.2': 'tire',
      'chassis.3': 'rim',
      chrome: 'chrome',
      window: 'glass',
      MaterialBrake: 'light_tail',
      MaterialMarker: 'light_amber',
      MaterialLowAndHighBeam: 'light_head',
      'fara_pered.2': 'light_head',
      right: 'trim',
      'salon.2': 'interior',
      'salon.001': 'interior',
      'seats.2': 'interior',
      'seats.001': 'interior',
    },
    cockpit: {
      width: 1.93, height: 1.73, cowlZ: -0.64, headerZ: -0.12, cowlY: 1.18,
      seat: seat(0.44, 1.40, 0.18, 0.43, 0.22, 0.36, 0.65, 0.27),
      cockpitArchetype: 'luxury-suv-wide', drivetrainKind: 'ice', defaultHex: '#1854b4', paintFinish: 'metallic',
    },
  },
  {
    id: 'vw_polo',
    rawDir: 'vw-polo-2016',
    forward: '-z',
    targetLength: 3.97,
    targetTris: 26000,
    maxPaintTris: 16000,
    simplifyWheelRims: true,
    dropDeepInteriorOnHeavy: true,
    clipWheelXToTire: true,
    rules: {
      primary: 'paint',
      'wheel.4': 'tire',
      'wheel.3': 'rim',
      glass: 'glass',
      'chassis.13': 'light_tail',
      left_front_light: 'light_head',
      right_front_light: 'light_head',
      'Imvlm_lighting.3': 'light_tail',
      'Imvlm_lighting.4': 'light_tail',
      'Imvlm_lighting.5': 'light_tail',
      'Imvlm_lighting.9': 'light_amber',
      'Imvlm_lighting.10': 'light_tail',
      'chassis.10': 'chrome',
      'chassis.1': 'trim',
      'chassis.6': 'trim',
      'chassis.7': 'trim',
      'chassis.8': 'trim',
      'chassis.9': 'trim',
      'chassis.15': 'trim',
      'chassis.16': 'trim',
      'chassis.17': 'trim',
      'chassis.23': 'trim',
      'interior_And_engine.18': 'interior',
      'interior_And_engine.19': 'interior',
      'interior_And_engine.21': 'interior',
    },
    cockpit: {
      width: 1.68, height: 1.45, cowlZ: -0.72, headerZ: -0.18, cowlY: 0.96,
      seat: seat(0.38, 1.14, 0.12, 0.42, 0.22, 0.35, 0.64, 0.28),
      cockpitArchetype: 'commuter-practical', drivetrainKind: 'ice', defaultHex: '#1c428a', paintFinish: 'metallic',
    },
  },
  {
    id: 'skoda_superb',
    rawDir: 'skoda-superb',
    forward: '-z',
    targetLength: 4.86,
    targetTris: 28000,
    maxPaintTris: 16000,
    simplifyWheelRims: true,
    dropDeepInteriorOnHeavy: true,
    clipWheelXToTire: true,
    rules: {
      primary: 'paint',
      'wheel.2': 'tire',
      'wheel.3': 'rim',
      'wheel.4': 'brake_disc',
      'wheel.0': 'trim',
      'wheel.1': 'trim',
      glass: 'glass',
      'glass.002': 'glass',
      'glass.004': 'glass',
      'glass.001': 'light_tail',
      'lights.10': 'light_tail',
      right_rear_light: 'light_tail',
      right_front_light: 'light_head',
      'bump_front_ok.10': 'light_head',
      'chassis.4': 'chrome',
      'chassis.6': 'trim',
      'interior.2': 'interior',
      'enginebay.2': 'undercarriage',
      'enginebay.3': 'undercarriage',
      'enginebay.5': 'undercarriage',
    },
    cockpit: {
      width: 1.86, height: 1.47, cowlZ: -0.60, headerZ: -0.06, cowlY: 0.96,
      seat: seat(0.42, 1.13, 0.20, 0.42, 0.22, 0.36, 0.65, 0.29),
      cockpitArchetype: 'commuter-practical', drivetrainKind: 'ice', defaultHex: '#144242', paintFinish: 'metallic',
    },
  },
]

// =========================================================================
// CLI ENTRY
// =========================================================================
const args = process.argv.slice(2)
const io = await createForgeIO()
const jobs = args.length ? WAVE4B_CARS.filter((c) => args.includes(c.id)) : WAVE4B_CARS

const results = []
for (const job of jobs) {
  try {
    const r = await processWave4BCar(io, job)
    results.push(r)
    const status = r.issues.length ? `WARN(${r.issues.join(',')})` : 'PASS'
    console.log(
      `[${status}] ${r.id.padEnd(18)} ext:${String(r.extKB).padStart(5)} KB + cp:${String(r.cpKB).padStart(4)} KB = ${String(r.totKB).padStart(5)} KB | ` +
      `dim:${r.dims.join('x')} y0:${r.yMin} | paint:${r.paintTris} flip:${r.flipPct}% drift:${r.maxDrift} roll:${r.maxOrbit}/${r.maxBounce}`,
    )
  } catch (err) {
    console.error(`[FAIL] ${job.id}: ${err.message}`)
    results.push({ id: job.id, totKB: 0, issues: ['CRASH:' + err.message] })
  }
}

const bad = results.filter((r) => r.issues.length > 0)
const maxKB = Math.max(...results.map((r) => r.totKB || 0))
console.log(`\nWave 4B built ${results.length} cars. Max combined: ${maxKB.toFixed(1)} KB. Issues: ${bad.length}`)
if (bad.length) {
  for (const b of bad) console.log(`  ISSUE ${b.id}: ${b.issues.join(', ')}`)
  process.exitCode = 1
}
