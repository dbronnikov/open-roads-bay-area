// Wave 6B Car Forge — builds 20 verified CC-BY-4.0 Supercars, Exotics & Euro Legends + bespoke 3D cockpits
// Ownership: wave2-builder ONLY (zero edits to shared scripts or other wave builders)
//
// Usage:
//   node scripts/car-forge/build-wave6b.mjs                 # Build all 20 Wave 6B cars
//   node scripts/car-forge/build-wave6b.mjs bmw_130i_e81    # Build specific car ID(s)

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
  if (/rim|wheel|alloy|velg|spoke|hubcap|roda|jante/.test(n)) return 'rim'
  if (/tail|rear.*light|rear.*lamp|stop|brake.*light|red.*glass|redlamp|lanterna/.test(n)) return 'light_tail'
  if (/turn|signal|indicator|amber|orange|blink|laranja/.test(n)) return 'light_amber'
  if (/head.*light|head.*lamp|lamp|led|drl|fog|beam|farol|faro|fara|phare|light|lite/.test(n)) return 'light_head'
  if (/glass|window|windsh|vitre|vidro|vetro|glaze|trans/.test(n)) return 'glass'
  if (/exhaust|exhuast|muffler|tailpipe|pipe/.test(n)) return 'exhaust'
  if (/chrome|cromado|alum|steel|mirror|badge|logo|emblem|silver|metal/.test(n)) return 'chrome'
  if (/interior|interieur|interno|seat|dash|carpet|leather|fabric|cabin|steering|wood|salon|cockpit/.test(n)) return 'interior'
  if (/under|chassis|floor|bottom/.test(n)) return 'undercarriage'
  if (/paint|pintura|body|carpaint|carros|carosserie|lacquer|coat|varnish|primary/.test(n)) return 'paint'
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

async function processWave6BCar(io, job) {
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

  const allTris = []
  for (const node of srcDoc.getRoot().listNodes()) {
    const mesh = node.getMesh()
    if (!mesh || shouldSkipNode(node)) continue
    const nodeName = node.getName() || ''
    const wm = node.getWorldMatrix()
    const { m: nm3, det } = buildNormalMatrix3(wm)
    const flipWinding = det < 0
    const isWheelNodeName = /(?:wheel|tire|tyre|rim|velg|disk|roda|pneu|jante)/i.test(nodeName) && !/steering/i.test(nodeName)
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

  // PASS 5 & 6: Build clean normalized Document + simplifyProtected (strict <= 594 KB)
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
        const rawTriCount = posArr.length / 9
        const normArr = rawTriCount > 15000 ? new Float32Array(b.norm) : recomputeSmoothNormals(posArr, 42)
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

    const restBudget = Math.max(4000, passTargetTris - Math.min(protectedTris, passMaxPaint + passMaxGlass))
    const restRatio = restTris > restBudget ? Math.max(0.006, restBudget / restTris) : 1
    const errBoost = forceWheelSimp ? 1.8 : 1.0
    for (const m of outDoc.getRoot().listMeshes()) {
      const isWheel = m.getName().startsWith('wheel_')
      for (const p of m.listPrimitives()) {
        const sl = p.getMaterial()?.getName() || 'trim'
        const t = Math.round(p.getAttribute('POSITION').getCount() / 3)
        if (t < 150) continue
        if (sl === 'paint') {
          if (t > passMaxPaint) await simplifyPrim(p, Math.max(0.012, passMaxPaint / t), (job.paintSimpError ?? 0.018) * errBoost, false)
        } else if (sl === 'paint_secondary') {
          const secCap = Math.round(passMaxPaint * 0.62)
          if (t > secCap) await simplifyPrim(p, Math.max(0.010, secCap / t), (job.paintSimpError ?? 0.022) * errBoost, false)
        } else if (sl === 'glass') {
          if (t > passMaxGlass) await simplifyPrim(p, Math.max(0.015, passMaxGlass / t), 0.024 * errBoost, false)
        } else if (sl === 'light_head' || sl === 'light_tail' || sl === 'light_amber') {
          const lCap = forceWheelSimp ? Math.min(job.maxLightPrimTris ?? 2200, 1800) : (job.maxLightPrimTris ?? 3600)
          if (t > lCap) await simplifyPrim(p, Math.max(0.015, (lCap * 0.78) / t), 0.028 * errBoost, false)
        } else if (isWheel) {
          const cap = forceWheelSimp ? 900 : (job.maxWheelPrimTris || 1600)
          if ((job.simplifyWheelRims || forceWheelSimp || t > 3000) && t > cap) {
            await simplifyPrim(p, Math.max(0.008, cap / t), 0.032 * errBoost, false)
          }
        } else if (restRatio < 0.96 || t > 10000) {
          const targetR = Math.min(restRatio, 9000 / t)
          const r = Math.max(0.006, targetR * (sl === 'interior' ? 0.45 : 0.92))
          await simplifyPrim(p, r, 0.038 * errBoost, false)
        }
      }
    }

    await outDoc.transform(weld({ tolerance: 0.00025 }))
    return outDoc
  }

  const outDir = join(OUT_ROOT, job.id)
  const extPath = join(outDir, 'exterior.glb')

  const { rootNodes, materialOverrides } = buildCockpitScene({
    id: job.id,
    length: job.targetLength,
    ...job.cockpit,
  })
  const packed = packGlb(rootNodes, materialOverrides)
  const cpDoc = await io.readBinary(new Uint8Array(packed.glb))
  const cpPath = join(outDir, 'cockpit.glb')
  const cpBytes = await writeCompressedGlb(io, cpDoc, cpPath, 8, true)

  let tBudget = job.targetTris || 28000
  let pBudget = job.maxPaintTris || 16000
  let gBudget = job.maxGlassTris || 8000
  let extBytes = 0
  for (let attempt = 0; attempt < 5; attempt++) {
    const doc = await buildCleanDoc(tBudget, pBudget, gBudget, attempt >= 1)
    extBytes = await writeCompressedGlb(io, doc, extPath, 10, false)
    if ((extBytes + cpBytes) / 1024 <= 594) break
    const scaleDown = Math.max(0.35, ((535 * 1024 - cpBytes) / Math.max(1, extBytes)) * 0.88)
    tBudget = Math.max(6000, Math.round(tBudget * scaleDown))
    pBudget = Math.max(3800, Math.round(pBudget * Math.min(0.80, scaleDown + 0.08)))
    gBudget = Math.max(1800, Math.round(gBudget * scaleDown))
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

  let paintTris = 0, flipped = 0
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
  return { id, extKB, cpKB, totKB, dims, yMin: +b.min[1].toFixed(3), paintTris, flipPct, maxDrift: +maxDrift.toFixed(4), maxOrbit: +maxOrbit.toFixed(4), maxBounce: +maxBounce.toFixed(4), issues }
}

const seat = (left, height, aft, reach, drop, diameter, cluster, tilt) =>
  ({ left, height, aft, reach, drop, diameter, cluster, tilt })

// =========================================================================
// WAVE 6B CAR BUILD BLUEPRINTS — 20 VERIFIED CC-BY-4.0 SUPERCARS & EURO LEGENDS
// =========================================================================
export const WAVE6B_CARS = [
  // ---- STAGED EURO GEMS (#1–#3) ----
  {
    id: 'bmw_130i_e81',
    rawDir: 'bmw-1series-2010',
    forward: '+z',
    targetLength: 4.24,
    targetTris: 26000,
    maxPaintTris: 14000,
    clipWheelXToTire: true,
    rules: {
      Carosserie: 'paint',
      Vitre: 'glass',
      Pneu: 'tire',
      Jante: 'rim',
      Phare_0: 'light_head',
      Phare: 'light_tail',
      Interieur: 'interior',
      Carrosserie_interieur: 'interior',
      Autre: 'trim',
      essuis_glace: 'trim',
      essuis_glace_arrire: 'trim',
      Portire__0: 'chrome',
    },
    cockpit: {
      width: 1.75, height: 1.42, cowlZ: -0.68, headerZ: -0.06, cowlY: 0.90,
      seat: seat(0.37, 1.18, 0.14, 0.45, 0.25, 0.36, 0.72, 0.26),
      cockpitArchetype: 'euro-driver-cockpit', drivetrainKind: 'ice', defaultHex: '#183a74', paintFinish: 'metallic',
    },
  },
  {
    id: 'fiat_bravo',
    rawDir: 'fiat-bravo',
    forward: '+z',
    targetLength: 4.34,
    targetTris: 25000,
    maxPaintTris: 14000,
    dropDeepInteriorOnHeavy: true,
    clipWheelXToTire: true,
    splitLightsByZ: ['light_head'],
    nodeRules: [
      { match: /^Object_21\|/, slot: 'caliper', markCaliper: true },
      { match: /^Object_23\|/, slot: 'light_tail' },
      { match: /^Object_24\|/, slot: 'light_tail' },
    ],
    rules: {
      Carro_Pintura: 'paint',
      Carro_Vidros: 'glass',
      Carro_Vidros_1: 'glass',
      Carro_Pneu: 'tire',
      Carro_Roda: 'rim',
      Carro_Freio: 'brake_disc',
      Carro_Cromado: 'chrome',
      Carro_Refletor_Farol: 'light_head',
      Carro_Metal_Vermelho: 'light_tail',
      Carro_Metal_Vermelho_1: 'light_tail',
      Carro_Metal_Preto: 'trim',
      Carro_Plastico: 'trim',
      Carro_Interno: 'interior',
    },
    cockpit: {
      width: 1.79, height: 1.49, cowlZ: -0.78, headerZ: -0.06, cowlY: 0.95,
      seat: seat(0.38, 1.24, 0.12, 0.46, 0.26, 0.37, 0.74, 0.26),
      cockpitArchetype: 'euro-driver-cockpit', drivetrainKind: 'ice', defaultHex: '#9e1922', paintFinish: 'metallic',
    },
  },
  {
    id: 'vw_tcross',
    rawDir: 'vw-tcross',
    forward: '+z',
    targetLength: 4.11,
    targetTris: 24000,
    maxPaintTris: 14000,
    dropDeepInteriorOnHeavy: true,
    clipWheelXToTire: true,
    includeWheelChrome: true,
    nodeRules: [
      { match: /^Object_(374|377)\|/, slot: 'light_tail' },
      { match: /^Object_(143|152)\|/, slot: 'light_head' },
      { match: /^Object_(344|347|350|353|362|365)\|/, slot: 'rim', markWheel: true },
    ],
    rules: {
      carpaint: 'paint',
      glass: 'glass',
      black_glass: 'glass',
      tyre: 'tire',
      breaks: 'brake_disc',
      B_metal: 'rim',
      chrome: 'chrome',
      mirror: 'chrome',
      BADG: 'chrome',
      r_plastic: 'light_tail',
      W_plastic: 'trim',
      y_Plastic: 'interior',
      plastic: 'trim',
      N2_Plastic: 'trim',
      inner_map: 'interior',
      inner_chair: 'interior',
      inner_door: 'interior',
      Lchairmap: 'interior',
      carpet: 'interior',
      trunk: 'interior',
    },
    cockpit: {
      width: 1.78, height: 1.56, cowlZ: -0.74, headerZ: -0.05, cowlY: 1.02,
      seat: seat(0.38, 1.32, 0.10, 0.48, 0.28, 0.37, 0.76, 0.28),
      cockpitArchetype: 'suv-luxury', drivetrainKind: 'ice', defaultHex: '#1f6e8c', paintFinish: 'metallic',
    },
  },

  // ---- ITALIAN & BRITISH SUPERCARS / HYPERCARS (#4–#11) ----
  {
    id: 'lambo_miura',
    rawDir: 'lamborghini-miura-1966',
    forward: '+z',
    targetLength: 4.37,
    targetTris: 26000,
    maxPaintTris: 14000,
    clipWheelXToTire: true,
    rules: {
      Car_paint: 'paint',
      Car_paint_2: 'paint_secondary',
      Tire: 'tire',
      Tread: 'tire',
      material: 'rim',
      Chrome: 'chrome',
      Exhaust: 'exhaust',
      Glass: 'glass',
      Lights: 'light_head',
      Fog_lights: 'light_head',
      Taillights: 'light_tail',
      Blinker_lights: 'light_amber',
      Revese_lights: 'chrome',
      Air_intake: 'trim',
      Grill: 'trim',
      Misc: 'trim',
      Lamborghini: 'chrome',
      Miura: 'chrome',
      Lamborghini_logo: 'chrome',
    },
    cockpit: {
      width: 1.76, height: 1.06, cowlZ: -0.62, headerZ: -0.08, cowlY: 0.72,
      seat: seat(0.36, 0.88, 0.24, 0.42, 0.20, 0.34, 0.60, 0.32),
      cockpitArchetype: 'classic-gt-wood', drivetrainKind: 'ice', defaultHex: '#f2a418', paintFinish: 'solid',
    },
  },
  {
    id: 'lambo_aventador_svj',
    rawDir: 'lamborghini-aventador-svj',
    forward: '+z',
    targetLength: 4.94,
    targetTris: 24000,
    maxPaintTris: 14000,
    dropDeepInteriorOnHeavy: true,
    simplifyWheelRims: true,
    maxWheelPrimTris: 1300,
    clipWheelXToTire: true,
    rules: {
      CARROSSERIE: 'paint',
      CARBONE: 'paint_secondary',
      WheelTireBump: 'tire',
      WheelMetalBlack: 'rim',
      Material_005: 'brake_disc',
      'Material.005': 'brake_disc',
      'Material.004': 'caliper',
      GLASS: 'glass',
      GlassLights: 'glass',
      HdLightsLens: 'light_head',
      LightEmissiveWhite: 'light_head',
      GlassRedLights: 'light_tail',
      GlassWhite: 'light_tail',
      GlassOrangeLights: 'light_amber',
      Chrome: 'chrome',
      Aluminum: 'chrome',
      MetalGoldenLogo: 'chrome',
      MetalExhaustTextured: 'exhaust',
      MetalDark: 'trim',
      Undercarriage: 'undercarriage',
      intPlasticDkPlain: 'interior',
      intAlcantara: 'interior',
      intTexButtonsGlossy: 'interior',
      MetalRedEngine: 'trim',
      material_0: 'trim',
      'Material.006': 'trim',
    },
    cockpit: {
      width: 2.09, height: 1.14, cowlZ: -0.64, headerZ: -0.10, cowlY: 0.76,
      seat: seat(0.41, 0.94, 0.26, 0.43, 0.21, 0.34, 0.64, 0.36),
      cockpitArchetype: 'supercar-f1', drivetrainKind: 'ice', defaultHex: '#6ab82e', paintFinish: 'metallic',
    },
  },
  {
    id: 'lambo_gallardo_spyder',
    rawDir: 'lamborghini-gallardo-spyder',
    forward: '-x',
    targetLength: 4.35,
    targetTris: 22000,
    maxPaintTris: 13000,
    dropDeepInteriorOnHeavy: true,
    simplifyWheelRims: true,
    maxWheelPrimTris: 1100,
    clipWheelXToTire: true,
    rules: {
      lack1: 'paint',
      Body: 'paint',
      carbon_fibre: 'paint_secondary',
      Carbon: 'paint_secondary',
      'Body.black': 'trim',
      'rubber.001': 'trim',
      mesh: 'trim',
      roughpot: 'trim',
      pipe1: 'exhaust',
      copper: 'exhaust',
      'copper.001': 'trim',
      undercarriage: 'undercarriage',
      tyre: 'tire',
      wheel: 'rim',
      'wheel.001': 'rim',
      'chrome.002': 'rim',
      lugnuts: 'rim',
      BrakeDisk: 'brake_disc',
      Calibers: 'caliper',
      Glass: 'glass',
      'Glass.001': 'glass',
      frontlight_refl: 'light_head',
      emission: 'light_head',
      whitelgt_glass: 'light_head',
      RedlightGlass: 'light_tail',
      red_refl: 'light_tail',
      red_lgt: 'light_tail',
      red_glow: 'light_tail',
      white: 'light_tail',
      chrome: 'chrome',
      metalframe: 'chrome',
      seats: 'interior',
      interior_base: 'interior',
    },
    cockpit: {
      width: 1.90, height: 1.18, cowlZ: -0.58, headerZ: -0.06, cowlY: 0.78,
      seat: seat(0.39, 0.96, 0.22, 0.42, 0.21, 0.35, 0.66, 0.32),
      cockpitArchetype: 'supercar-f1', drivetrainKind: 'ice', defaultHex: '#e6b818', paintFinish: 'pearl',
    },
  },
  {
    id: 'aston_db5',
    rawDir: 'aston-martin-db5',
    forward: '+z',
    targetLength: 4.57,
    targetTris: 26000,
    maxPaintTris: 14000,
    skipMaterials: ['Material'],
    skipNodePatterns: [/^Object_21$/],
    clipWheelXToTire: true,
    includeWheelChrome: true,
    rules: {
      Car_paint_coated: 'paint',
      'Material.005': 'tire',
      chrome: 'rim',
      Chrome2: 'chrome',
      Aston_Martin: 'chrome',
      'Material.006': 'glass',
      Transparent_Glass: 'glass',
      Headlight: 'light_head',
      backlight: 'light_tail',
      Wood: 'interior',
      'Material.008': 'trim',
      'Material.009': 'trim',
      'Material.010': 'chrome',
      'Material.002': 'exhaust',
      'Material.012': 'trim',
    },
    cockpit: {
      width: 1.68, height: 1.34, cowlZ: -0.60, headerZ: -0.05, cowlY: 0.86,
      seat: seat(-0.35, 1.08, 0.22, 0.44, 0.24, 0.38, 0.70, 0.26), // Classic RHD Silver Birch DB5!
      cockpitArchetype: 'classic-gt-wood', drivetrainKind: 'ice', defaultHex: '#b2b8be', paintFinish: 'metallic',
    },
  },
  {
    id: 'aston_vulcan',
    rawDir: 'aston-martin-vulcan',
    forward: '+z',
    targetLength: 4.80,
    targetTris: 22000,
    maxPaintTris: 14000,
    simplifyWheelRims: true,
    maxWheelPrimTris: 1100,
    dropDeepInteriorOnHeavy: true,
    clipWheelXToTire: true,
    splitTireFromRimRatio: 0.65,
    rules: {
      Paint: 'paint',
      BlackGloss: 'paint_secondary',
      BlackMatt: 'trim',
      'Tire.001': 'tire',
      Brake_Disc: 'brake_disc',
      BrakeCaliper: 'caliper',
      Windows: 'glass',
      HeadlightGlass: 'glass',
      Headlight: 'light_head',
      material: 'light_head',
      Taillight: 'light_tail',
      Chrome: 'chrome',
      Grill__Badge: 'trim',
      WhiteMatt: 'trim',
      Rust: 'undercarriage',
      Interior: 'interior',
      NumberPlate: 'trim',
    },
    cockpit: {
      width: 2.02, height: 1.18, cowlZ: -0.58, headerZ: -0.06, cowlY: 0.78,
      seat: seat(0.40, 0.94, 0.28, 0.42, 0.20, 0.33, 0.64, 0.34),
      cockpitArchetype: 'supercar-f1', drivetrainKind: 'ice', defaultHex: '#18543a', paintFinish: 'metallic',
    },
  },
  {
    id: 'lotus_evora_s',
    rawDir: 'lotus-evora-s-2011',
    forward: '+z',
    targetLength: 4.36,
    targetTris: 23000,
    maxPaintTris: 13000,
    simplifyWheelRims: true,
    maxWheelPrimTris: 1200,
    dropDeepInteriorOnHeavy: true,
    clipWheelXToTire: true,
    rules: {
      carpaint: 'paint',
      black: 'trim',
      tire: 'tire',
      material: 'rim',
      brakedisk: 'brake_disc',
      windowglass: 'glass',
      clearglass: 'glass',
      redglass: 'light_tail',
      orangeglass: 'light_amber',
      white: 'light_head',
      chrome: 'chrome',
      mirror: 'chrome',
      mattemetal: 'exhaust',
      interior: 'interior',
      green: 'trim',
      yellow: 'caliper',
    },
    cockpit: {
      width: 1.85, height: 1.23, cowlZ: -0.64, headerZ: -0.06, cowlY: 0.80,
      seat: seat(0.38, 1.00, 0.22, 0.43, 0.21, 0.34, 0.66, 0.30),
      cockpitArchetype: 'euro-driver-cockpit', drivetrainKind: 'ice', defaultHex: '#c8341c', paintFinish: 'metallic',
    },
  },
  {
    id: 'maserati_granturismo',
    rawDir: 'maserati-granturismo-mc',
    forward: '+z',
    targetLength: 4.93,
    targetTris: 24000,
    maxPaintTris: 14000,
    dropDeepInteriorOnHeavy: true,
    simplifyWheelRims: true,
    maxWheelPrimTris: 1300,
    clipWheelXToTire: true,
    splitTireFromRimRatio: 0.68,
    splitLightsByZ: ['light_head'],
    rules: {
      Paint: 'paint',
      Coloured: 'paint',
      Carbon1: 'paint_secondary',
      Wheel1A: 'tire',
      Wheel2A: 'rim',
      Wheel3A: 'rim',
      CaliperColor: 'caliper',
      CaliperTextured: 'caliper',
      CalliperBadgeA: 'caliper',
      Window: 'glass',
      WindowDark: 'glass',
      GlassClear: 'glass',
      GlassRed: 'light_tail',
      GlassAmber: 'light_amber',
      Lights: 'light_head',
      BadgeA: 'chrome',
      Base: 'trim',
      Engine: 'undercarriage',
      EngineOpacity: 'undercarriage',
      InteriorBase: 'interior',
      InteriorBaseOpacity: 'interior',
      InteriorColor1: 'interior',
      InteriorColor1Opacity: 'interior',
      InteriorColor2: 'interior',
      InteriorColor2Opacity: 'interior',
      InteriorTilling: 'interior',
      InteriorTillingColourZoneA: 'interior',
    },
    cockpit: {
      width: 1.92, height: 1.35, cowlZ: -0.58, headerZ: -0.04, cowlY: 0.86,
      seat: seat(0.39, 1.12, 0.26, 0.45, 0.24, 0.36, 0.72, 0.28),
      cockpitArchetype: 'euro-driver-cockpit', drivetrainKind: 'ice', defaultHex: '#183668', paintFinish: 'metallic',
    },
  },
  {
    id: 'bugatti_veyron_ss',
    rawDir: 'bugatti-veyron-ss',
    forward: '+z',
    targetLength: 4.46,
    targetTris: 26000,
    maxPaintTris: 15000,
    clipWheelXToTire: true,
    nodeRules: [
      { match: /^Object_(12|17|22|27)\|/, slot: 'caliper', markCaliper: true },
      { match: /^Object_(13|18|23|28)\|/, slot: 'rim', markWheel: true },
      { match: /^Object_(14|19|24|29)\|/, slot: 'brake_disc', markWheel: true },
    ],
    rules: {
      M_Metalic_Orange: 'paint',
      M_Black_Metallic: 'paint_secondary',
      M_Glossy_White: 'chrome',
      M_Tires: 'tire',
      M_Grey_Chrome: 'brake_disc',
      M_Glass_Hitam: 'glass',
      M_Cermin: 'chrome',
      M_Bugatti: 'chrome',
      M_Doff_Black: 'trim',
    },
    cockpit: {
      width: 2.00, height: 1.19, cowlZ: -0.60, headerZ: -0.08, cowlY: 0.80,
      seat: seat(0.41, 0.98, 0.22, 0.43, 0.22, 0.35, 0.66, 0.30),
      cockpitArchetype: 'hypercar-analog', drivetrainKind: 'ice', defaultHex: '#e85d12', paintFinish: 'metallic',
    },
  },

  // ---- GERMAN ICONS & GRAND TOURERS (#12–#16) ----
  {
    id: 'bentley_cont_gt',
    rawDir: 'bentley-continental-gt',
    forward: '+z',
    targetLength: 4.85,
    targetTris: 22000,
    maxPaintTris: 13000,
    dropDeepInteriorOnHeavy: true,
    simplifyWheelRims: true,
    maxWheelPrimTris: 1100,
    clipWheelXToTire: true,
    rules: {
      carpaint: 'paint',
      tire: 'tire',
      rimBright: 'rim',
      rimDark: 'rim',
      chrome_brushed_brakedisc: 'brake_disc',
      brakecaliper: 'caliper',
      glass_dark: 'glass',
      glass_clear: 'glass',
      glass_lens: 'glass',
      glass_bumpB: 'glass',
      glass_red: 'light_tail',
      glass_red_bumpC: 'light_tail',
      reflectBumpA: 'light_head',
      reflect: 'chrome',
      chrome: 'chrome',
      silver: 'chrome',
      logo: 'chrome',
      plasticblack: 'trim',
      plasticGlossy: 'trim',
      plasticBB: 'trim',
      black: 'trim',
      metal_dark: 'undercarriage',
      grey: 'trim',
      interiorA: 'interior',
      interiorB: 'interior',
      interiorC: 'interior',
      plastic_int: 'interior',
      wood: 'interior',
      material: 'interior',
    },
    cockpit: {
      width: 1.97, height: 1.40, cowlZ: -0.60, headerZ: -0.05, cowlY: 0.90,
      seat: seat(0.41, 1.16, 0.22, 0.45, 0.25, 0.37, 0.74, 0.26),
      cockpitArchetype: 'suv-luxury', drivetrainKind: 'ice', defaultHex: '#183e56', paintFinish: 'metallic',
    },
  },
  {
    id: 'merc_slr_mclaren',
    rawDir: 'mercedes-slr-mclaren',
    forward: '+z',
    targetLength: 4.66,
    targetTris: 23000,
    maxPaintTris: 14000,
    simplifyWheelRims: true,
    maxWheelPrimTris: 1200,
    dropDeepInteriorOnHeavy: true,
    skipNodePatterns: [/^(FRONT_NET_0|mb_logo_net_0)$/],
    clipWheelXToTire: true,
    nodeRules: [
      { match: /^BREAK_DISCS/, slot: 'brake_disc', markWheel: true },
      { match: /^RIMS_0/, slot: 'rim', markWheel: true },
      { match: /^TYRES_0/, slot: 'tire', markWheel: true },
      { match: /^FRONT_LIGHTS/, slot: 'light_head' },
      { match: /^BACK_LIGHTS|^back_center_light|^BACK_BOTTOM_RED_LIGHTS/, slot: 'light_tail' },
    ],
    rules: {
      mb_test: 'paint',
      TYRE: 'tire',
      tyre_rin: 'rim',
      tyre_rin_bolts: 'brake_disc',
      glass: 'glass',
      'glass_lights.001': 'glass',
      'glass_lights.002': 'light_head',
      back_lights: 'light_tail',
      back_lights_mb: 'light_tail',
      'back_lights_mb.001': 'light_head',
      'back_lights.002': 'light_amber',
      backlight: 'light_tail',
      'backlight.001': 'light_tail',
      'backlight.002': 'light_head',
      'backlight.003': 'light_head',
      metal: 'chrome',
      mirror: 'chrome',
      'mirror.001': 'chrome',
      DIFFUSE: 'trim',
      rubber: 'trim',
      black_gloss: 'trim',
      material: 'trim',
      license_plate: 'chrome',
    },
    cockpit: {
      width: 1.91, height: 1.26, cowlZ: -0.44, headerZ: 0.06, cowlY: 0.84,
      seat: seat(0.39, 1.04, 0.34, 0.44, 0.22, 0.35, 0.68, 0.30),
      cockpitArchetype: 'hypercar-analog', drivetrainKind: 'ice', defaultHex: '#b8bec6', paintFinish: 'metallic',
    },
  },
  {
    id: 'merc_w124',
    rawDir: 'mercedes-e-class-w124',
    forward: '+z',
    targetLength: 4.75,
    targetTris: 26000,
    maxPaintTris: 14000,
    clipWheelXToTire: true,
    rules: {
      CarPaint: 'paint',
      Bumpers: 'paint_secondary',
      Tire: 'tire',
      Rim_Outter: 'rim',
      Rims: 'rim',
      Bolts: 'rim',
      Logo: 'rim',
      Brake_Rotor: 'brake_disc',
      Caliper: 'caliper',
      Windshield: 'glass',
      Headlight_Glass: 'glass',
      'Headlight.001': 'light_head',
      Lamps: 'light_head',
      'Material.002': 'light_tail',
      Grill: 'chrome',
      Emblems: 'chrome',
      Mirrors: 'chrome',
      Exhaust: 'exhaust',
      Suspension: 'undercarriage',
      Undeneath: 'undercarriage',
    },
    cockpit: {
      width: 1.80, height: 1.41, cowlZ: -0.68, headerZ: -0.06, cowlY: 0.90,
      seat: seat(0.39, 1.18, 0.14, 0.46, 0.25, 0.38, 0.74, 0.24),
      cockpitArchetype: 'euro-driver-cockpit', drivetrainKind: 'ice', defaultHex: '#1f242c', paintFinish: 'metallic',
    },
  },
  {
    id: 'bmw_m1',
    rawDir: 'bmw-m1-1979',
    forward: '+z',
    targetLength: 4.36,
    targetTris: 24000,
    maxPaintTris: 14000,
    rawClipBox: { minY: 0.06 },
    dropDeepInteriorOnHeavy: true,
    splitLightsByZ: ['light_head'],
    replaceWithForgedWheels: {
      diameter: 0.65,
      widthFront: 0.215,
      widthRear: 0.255,
      trackFront: 0.77,
      trackRear: 0.79,
      zFront: -1.21,
      zRear: 1.36,
      spokes: 10, // Iconic BMW M1 Campagnolo multi-spoke look!
    },
    rules: {
      BMWM1_paint: 'paint',
      BMWM1_glass: 'glass',
      BMWM1_chrom: 'chrome',
      BMWM1_lights: 'light_head',
      BMWM1_nodem: 'trim',
      EnvironmentAmbientLight: 'trim',
      BMWM1_unerbody: 'undercarriage',
      BMWM1_inter: 'interior',
      super_interior: 'interior',
      super: 'undercarriage',
      oilcooler: 'undercarriage',
    },
    cockpit: {
      width: 1.82, height: 1.14, cowlZ: -0.60, headerZ: -0.08, cowlY: 0.76,
      seat: seat(0.37, 0.94, 0.22, 0.43, 0.21, 0.35, 0.64, 0.30),
      cockpitArchetype: 'euro-driver-cockpit', drivetrainKind: 'ice', defaultHex: '#d4221a', paintFinish: 'solid',
    },
  },
  {
    id: 'audi_ur_quattro',
    rawDir: 'audi-ur-quattro-1980',
    forward: '+z',
    targetLength: 4.40,
    targetTris: 24000,
    maxPaintTris: 14000,
    dropDeepInteriorOnHeavy: true,
    clipWheelXToTire: true,
    rules: {
      Metal: 'paint',
      Plastic: 'paint_secondary',
      Rubber: 'tire',
      Rims: 'rim',
      Glass: 'glass',
      Exhaust: 'exhaust',
      AudiLogo: 'chrome',
      SilverPaint: 'light_head',
      RedPaint: 'trim',
      BlackPaint: 'trim',
      material: 'light_tail',
      lambert5: 'light_tail',
      Orange: 'light_amber',
      lambert4: 'trim',
      lambert1: 'trim',
      Under: 'undercarriage',
      Inside_Metal: 'interior',
      Chair: 'interior',
    },
    cockpit: {
      width: 1.72, height: 1.34, cowlZ: -0.66, headerZ: -0.06, cowlY: 0.86,
      seat: seat(0.37, 1.12, 0.16, 0.45, 0.24, 0.36, 0.70, 0.26),
      cockpitArchetype: 'jdm-retro', drivetrainKind: 'ice', defaultHex: '#eae6dc', paintFinish: 'solid',
    },
  },

  // ---- EURO RALLY & CLASSIC LEGENDS (#17–#20) ----
  {
    id: 'lancia_stratos',
    rawDir: 'lancia-stratos-alitalia',
    forward: '-x',
    targetLength: 3.71,
    targetTris: 25000,
    maxPaintTris: 15000,
    clipWheelXToTire: true,
    includeWheelTrim: true,
    wheelTrimRimMaxR2D: 0.24,
    rules: {
      bodywork: 'paint',
      tyre: 'tire',
      glass: 'glass',
      mechanical: 'trim',
    },
    cockpit: {
      width: 1.75, height: 1.11, cowlZ: -0.58, headerZ: -0.08, cowlY: 0.74,
      seat: seat(0.36, 0.92, 0.20, 0.42, 0.20, 0.34, 0.62, 0.32),
      cockpitArchetype: 'classic-gt-wood', drivetrainKind: 'ice', defaultHex: '#f0ece2', paintFinish: 'solid',
    },
  },
  {
    id: 'citroen_ds19',
    rawDir: 'citroen-ds-19',
    forward: '-x',
    targetLength: 4.80,
    targetTris: 24000,
    maxPaintTris: 14000,
    skipMaterials: ['STUDIO'],
    dropDeepInteriorOnHeavy: true,
    simplifyWheelRims: true,
    maxWheelPrimTris: 1300,
    clipWheelXToTire: true,
    mirrorFrToFl: true,
    includeWheelChrome: true,
    rules: {
      door: 'paint',
      hood__trunk: 'paint',
      base_color: 'paint',
      base_color_0: 'paint',
      base_color_1: 'paint',
      whitee: 'paint_secondary',
      white: 'paint_secondary',
      Rubber_tyres: 'tire',
      tyre_front: 'tire',
      tyre_back: 'tire',
      Chrome: 'chrome',
      rim_light: 'chrome',
      windows: 'glass',
      headlight: 'light_head',
      front_light_small: 'light_amber',
      back_lights: 'light_tail',
      back_lights_small: 'light_amber',
      rubber_smooth: 'trim',
      bottom: 'undercarriage',
      insie_nose__0: 'undercarriage',
      seats: 'interior',
      Material_28: 'interior',
      Material_22: 'interior',
      Material_2: 'trim',
      license_plate_front: 'chrome',
      license_plate_back: 'chrome',
    },
    cockpit: {
      width: 1.79, height: 1.47, cowlZ: -0.66, headerZ: -0.04, cowlY: 0.94,
      seat: seat(0.39, 1.22, 0.16, 0.46, 0.26, 0.39, 0.74, 0.24),
      cockpitArchetype: 'classic-gt-wood', drivetrainKind: 'ice', defaultHex: '#203854', paintFinish: 'solid',
    },
  },
  {
    id: 'jaguar_etype',
    rawDir: 'jaguar-e-type',
    forward: '-x',
    targetLength: 4.46,
    targetTris: 25000,
    maxPaintTris: 14000,
    clipWheelXToTire: true,
    includeWheelChrome: true,
    rules: {
      body: 'paint',
      glass: 'glass',
      flame: 'chrome',
      black: 'tire',
      yellow: 'light_amber',
      material: 'light_tail',
      logo: 'chrome',
    },
    cockpit: {
      width: 1.66, height: 1.22, cowlZ: -0.34, headerZ: 0.14, cowlY: 0.80,
      seat: seat(-0.34, 1.00, 0.38, 0.43, 0.22, 0.38, 0.66, 0.28), // Classic RHD E-Type!
      cockpitArchetype: 'classic-gt-wood', drivetrainKind: 'ice', defaultHex: '#18442a', paintFinish: 'solid',
    },
  },
  {
    id: 'mini_cooper_68',
    rawDir: 'austin-mini-cooper-1968',
    forward: '+z',
    targetLength: 3.06,
    targetTris: 22000,
    maxPaintTris: 13000,
    dropDeepInteriorOnHeavy: true,
    simplifyWheelRims: true,
    maxWheelPrimTris: 1100,
    clipWheelXToTire: true,
    includeWheelChrome: true,
    rules: {
      'Car_Paint_-_All_Colors': 'paint',
      'roof-paint': 'paint_secondary',
      'tire-low-texture': 'tire',
      Brake_Disc: 'brake_disc',
      'brake-caliper-paint': 'caliper',
      Glass_ext: 'glass',
      'Glass_-_Clear_-_Ridged_-_Auxiliar_light': 'light_head',
      'Glass_-_Clear_-_Ridged_-_UV': 'light_head',
      'Glass_-_Orange_-_Bump': 'light_amber',
      'Glass_-_Red_-_Ridged': 'light_tail',
      'Glass_-_Red_-_Rough_0.4': 'light_tail',
      MetalStainlessSteelBrushedElongated005_2K: 'chrome',
      'MetalStainlessSteelBrushedElongated005_2K.001': 'chrome',
      'MetalStainlessSteelBrushedElongated005_2K.002': 'chrome',
      'Metal_-_Chrome': 'chrome',
      'Metal_-_Chrome_-_Rough_0.2': 'chrome',
      'Metal_-_Chrome_-_Dark': 'trim',
      Alu_ext: 'chrome',
      Mirror: 'chrome',
      Wiper_metal: 'chrome',
      Wiper_rubber: 'trim',
      Plastic_ext_gloss: 'trim',
      Plastic_ext_matt: 'trim',
      'black-diffuse': 'trim',
      Internals: 'undercarriage',
      Leather_BK_glossy: 'interior',
      'Leather_BK_glossy-black': 'interior',
      WoodFineDark004_2K: 'interior',
      Alu_int: 'interior',
      Headlining: 'interior',
      Plastic_gauge_bck: 'interior',
    },
    cockpit: {
      width: 1.41, height: 1.35, cowlZ: -0.58, headerZ: -0.06, cowlY: 0.86,
      seat: seat(-0.31, 1.12, 0.14, 0.42, 0.24, 0.36, 0.68, 0.22), // Classic RHD 1968 Mini Cooper S!
      cockpitArchetype: 'classic-gt-wood', drivetrainKind: 'ice', defaultHex: '#b81d22', paintFinish: 'solid',
    },
  },
]

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  const io = await createForgeIO()
  const filter = process.argv.slice(2)
  const list = filter.length ? WAVE6B_CARS.filter((c) => filter.includes(c.id)) : WAVE6B_CARS
  let issuesTotal = 0, maxKB = 0
  for (const job of list) {
    try {
      const r = await processWave6BCar(io, job)
      maxKB = Math.max(maxKB, r.totKB)
      if (r.issues.length) issuesTotal += r.issues.length
      console.log(
        `[${r.issues.length ? 'WARN' : 'PASS'}] ${r.id.padEnd(22)} ext:${String(r.extKB).padStart(5)} + cp:${String(r.cpKB).padStart(4)} = ${String(r.totKB).padStart(5)} KB | ` +
        `dim:${r.dims.join('x')} y0:${r.yMin} paint:${r.paintTris} flip:${r.flipPct}% drift:${r.maxDrift} roll:${r.maxOrbit}/${r.maxBounce}` +
        (r.issues.length ? ' -> ' + r.issues.join(', ') : ''),
      )
    } catch (e) {
      issuesTotal++
      console.error(`[FAIL] ${job.id}: ${e.message}`)
    }
  }
  console.log(`\nWave 6B built ${list.length} cars. Max combined: ${maxKB.toFixed(1)} KB. Issues: ${issuesTotal}`)
  if (issuesTotal) process.exitCode = 1
}
