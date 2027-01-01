// Dedicated Wave 3C Car Forge & QA Driver (`@wave3-builder` owned).
// Processes verified CC-BY-4.0 / CC0 Batch 4 raw models from `data/raw-cars/<rawDir>/`
// into normalized, hub-centered, pre-steer-straightened, crease-normal-clean Meshopt GLBs
// under `public/models/cars/<id>/{exterior,cockpit}.glb` (strictly <= 600 KB combined!).
//
// Usage:
//   Inspect new Batch 4 raw models:
//     node scripts/car-forge/build-wave3c.mjs --inspect <rawDir1> [rawDir2...]
//   Build all (or selected) Wave 3C cars + run automated wheel/normal/steer/budget QA:
//     node scripts/car-forge/build-wave3c.mjs [carId...]

import { existsSync, mkdirSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { packGlb } from './glb-writer.mjs'
import { buildCockpitScene } from './cockpit-builder.mjs'
import { buildWheelNodes } from './wheels.mjs'

const OPT_NODE_MODULES =
  process.env.CAR_FORGE_OPT_MODULES ||
  '/Users/dbronnik/.gemini/antigravity/brain/c304017a-74c7-4132-bfde-e4e072d08c8a/scratch/opt-tools/node_modules'

const req = createRequire(import.meta.url)
const { Document, NodeIO, getBounds } = req(join(OPT_NODE_MODULES, '@gltf-transform/core'))
const { ALL_EXTENSIONS } = req(join(OPT_NODE_MODULES, '@gltf-transform/extensions'))
const { dedup, prune, weld, simplify, quantize, meshopt } = req(join(OPT_NODE_MODULES, '@gltf-transform/functions'))
const { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } = req(join(OPT_NODE_MODULES, 'meshoptimizer'))
const draco3d = req(join(OPT_NODE_MODULES, 'draco3dgltf'))

await MeshoptDecoder.ready
await MeshoptEncoder.ready
await MeshoptSimplifier.ready

const REPO_ROOT = resolve('/Users/dbronnik/projects/milpitas/MilpitasAfterHours')
const RAW_ROOT = join(REPO_ROOT, 'data/raw-cars')
const OUT_ROOT = join(REPO_ROOT, 'public/models/cars')

const SLOT_PBR = {
  paint:           { color: [0.82, 0.14, 0.16, 1], met: 0.45, rgh: 0.2 },
  paint_secondary: { color: [0.14, 0.15, 0.18, 1], met: 0.35, rgh: 0.24 },
  glass:           { color: [0.06, 0.09, 0.13, 0.78], met: 0.1, rgh: 0.05, alpha: 'BLEND' },
  glass_clear:     { color: [0.88, 0.94, 1.0, 0.32], met: 0.05, rgh: 0.04, alpha: 'BLEND' },
  chrome:          { color: [0.92, 0.94, 0.97, 1], met: 1.0, rgh: 0.08 },
  trim:            { color: [0.1, 0.11, 0.13, 1], met: 0.12, rgh: 0.56 },
  carbon:          { color: [0.13, 0.14, 0.16, 1], met: 0.22, rgh: 0.3 },
  tire:            { color: [0.08, 0.085, 0.095, 1], met: 0.02, rgh: 0.86 },
  rim:             { color: [0.78, 0.8, 0.84, 1], met: 0.88, rgh: 0.2 },
  brake_disc:      { color: [0.58, 0.6, 0.64, 1], met: 0.9, rgh: 0.34 },
  caliper:         { color: [0.84, 0.12, 0.12, 1], met: 0.35, rgh: 0.28 },
  light_head:      { color: [1.0, 0.98, 0.94, 1], met: 0.1, rgh: 0.1, emissive: [1.0, 0.96, 0.88] },
  light_tail:      { color: [0.86, 0.06, 0.05, 1], met: 0.1, rgh: 0.14, emissive: [0.95, 0.07, 0.04] },
  light_amber:     { color: [1.0, 0.58, 0.06, 1], met: 0.1, rgh: 0.15, emissive: [1.0, 0.55, 0.04] },
  light_reverse:   { color: [0.92, 0.95, 1.0, 1], met: 0.1, rgh: 0.14, emissive: [0.45, 0.48, 0.52] },
  interior:        { color: [0.1, 0.105, 0.12, 1], met: 0.05, rgh: 0.78 },
  undercarriage:   { color: [0.05, 0.055, 0.065, 1], met: 0.08, rgh: 0.9 },
  exhaust:         { color: [0.72, 0.74, 0.78, 1], met: 0.92, rgh: 0.24 },
}

function defaultClassify(name) {
  const k = name.toLowerCase()
  if (/paint|carpaint|car_paint|bodymetal|body_color|body_shell|body_mat|natural_clearcoat|^body$|^color\./.test(k)) {
    if (/caliper/.test(k)) return 'caliper'
    if (/trim.*carbon|carbon/.test(k)) return 'carbon'
    if (/trim.*plastic|black/.test(k)) return 'trim'
    return 'paint'
  }
  if (/caliper|calliper/.test(k)) return 'caliper'
  if (/brakedisc|brake_disc|rotor|brake_disk|disk_brake|disc/.test(k)) return 'brake_disc'
  if (/headlight.*glass|headlamp.*glass|projector_glass|light_glass|lightglass.*clear|glass.*clear|glass-clear|lens/.test(k))
    return 'glass_clear'
  if (/taillight|tail_light|brakelight|brake_lamp|red_glass|glass.*red|lightglass.*red|signallights|warninglights|stoplight|stop_light|tail_lamp/.test(k))
    return 'light_tail'
  if (/turn_signal|turnsignal|amber|orange_glass|blinker|indicator|lightglass.*orange|signal/.test(k)) return 'light_amber'
  if (/reverse|backup/.test(k)) return 'light_reverse'
  if (/headlight|headlamp|head_light|reflector|front_light|foglight|fog_light|^lights$|light1|lampu|phare|drl/.test(k))
    return 'light_head'
  if (/tire|tyre|rubber|neuma|pneu|sidewall|tread/.test(k)) return 'tire'
  if (/(?:^|[\s._-])rim(?:$|[\s._-]|s|mtl)|velg|jante|wheelmetal|wheel_metal|wheel_alloy|wheel_cap|alloy|hubcap/.test(k))
    return 'rim'
  if (/carbon/.test(k)) return 'carbon'
  if (/exhaust|muffler|tailpipe/.test(k)) return 'exhaust'
  if (/chrome|nickel|mirror|badge|logo|emblem|silver_trim|brightwork/.test(k)) return 'chrome'
  if (/glass|window|windshield|windscreen|vitre|vidrio|sunroof/.test(k)) return 'glass'
  if (/interior|cabin|seat|leather|steering|dash|carpet|fabric|gauge|siege|interieur/.test(k))
    return 'interior'
  if (/chassis|undermetal|undercarriage|underbody|bottom|dessous|floorpan/.test(k)) return 'undercarriage'
  return 'trim'
}

// Exact 3x3 cofactor / inverse-transpose normal matrix from column-major 4x4 world matrix `m`.
function computeNormalMatrix3(m) {
  const a00 = m[0], a01 = m[4], a02 = m[8]
  const a10 = m[1], a11 = m[5], a12 = m[9]
  const a20 = m[2], a21 = m[6], a22 = m[10]
  const c00 =  (a11 * a22 - a12 * a21)
  const c01 = -(a10 * a22 - a12 * a20)
  const c02 =  (a10 * a21 - a11 * a20)
  const c10 = -(a01 * a22 - a02 * a21)
  const c11 =  (a00 * a22 - a02 * a20)
  const c12 = -(a00 * a21 - a01 * a20)
  const c20 =  (a01 * a12 - a02 * a11)
  const c21 = -(a00 * a12 - a02 * a10)
  const c22 =  (a00 * a11 - a01 * a10)
  const det = a00 * c00 + a01 * c01 + a02 * c02
  const invDet = Math.abs(det) > 1e-12 ? 1 / det : 1
  return {
    det,
    m: [
      c00 * invDet, c01 * invDet, c02 * invDet,
      c10 * invDet, c11 * invDet, c12 * invDet,
      c20 * invDet, c21 * invDet, c22 * invDet,
    ],
  }
}

// Recompute clean area-weighted crease-angle-split vertex normals (42° default).
function recomputeCreaseNormals(pos, creaseDeg = 42) {
  const triCount = Math.floor(pos.length / 9)
  const outNorm = new Float32Array(pos.length)
  if (triCount === 0) return outNorm
  const creaseCos = Math.cos((creaseDeg * Math.PI) / 180)
  const faceNorm = new Float32Array(triCount * 3)
  const faceArea = new Float32Array(triCount)
  const posMap = new Map()
  const qKey = (x, y, z) => `${Math.round(x * 2000)},${Math.round(y * 2000)},${Math.round(z * 2000)}`

  for (let t = 0; t < triCount; t++) {
    const o = t * 9
    const ax = pos[o + 3] - pos[o], ay = pos[o + 4] - pos[o + 1], az = pos[o + 5] - pos[o + 2]
    const bx = pos[o + 6] - pos[o], by = pos[o + 7] - pos[o + 1], bz = pos[o + 8] - pos[o + 2]
    const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx
    const area2 = Math.hypot(nx, ny, nz)
    const inv = area2 > 1e-10 ? 1 / area2 : 0
    faceNorm[t * 3] = nx * inv
    faceNorm[t * 3 + 1] = ny * inv
    faceNorm[t * 3 + 2] = nz * inv
    faceArea[t] = area2
    for (let c = 0; c < 3; c++) {
      const vo = o + c * 3
      const key = qKey(pos[vo], pos[vo + 1], pos[vo + 2])
      let list = posMap.get(key)
      if (!list) { list = []; posMap.set(key, list) }
      list.push(t)
    }
  }

  for (let t = 0; t < triCount; t++) {
    const fnx = faceNorm[t * 3], fny = faceNorm[t * 3 + 1], fnz = faceNorm[t * 3 + 2]
    const o = t * 9
    for (let c = 0; c < 3; c++) {
      const vo = o + c * 3
      const neighbors = posMap.get(qKey(pos[vo], pos[vo + 1], pos[vo + 2]))
      let sx = 0, sy = 0, sz = 0
      for (let k = 0; k < neighbors.length; k++) {
        const nt = neighbors[k]
        const nfx = faceNorm[nt * 3], nfy = faceNorm[nt * 3 + 1], nfz = faceNorm[nt * 3 + 2]
        if (fnx * nfx + fny * nfy + fnz * nfz >= creaseCos) {
          const w = faceArea[nt] || 1e-6
          sx += nfx * w; sy += nfy * w; sz += nfz * w
        }
      }
      const l = Math.hypot(sx, sy, sz)
      if (l > 1e-10) {
        outNorm[vo] = sx / l; outNorm[vo + 1] = sy / l; outNorm[vo + 2] = sz / l
      } else {
        outNorm[vo] = fnx; outNorm[vo + 1] = fny; outNorm[vo + 2] = fnz
      }
    }
  }
  return outNorm
}

function indexByPosNorm(pos, norm, addBoxUv = false) {
  const vertCount = Math.floor(pos.length / 3)
  const outPos = []
  const outNorm = []
  const outUv = addBoxUv ? [] : null
  const indices = new Uint32Array(vertCount)
  const cache = new Map()
  const wrap = (v) => v - Math.floor(v)
  for (let i = 0; i < vertCount; i++) {
    const o = i * 3
    const x = pos[o], y = pos[o + 1], z = pos[o + 2]
    const nx = norm[o], ny = norm[o + 1], nz = norm[o + 2]
    const key = `${Math.round(x * 5000)},${Math.round(y * 5000)},${Math.round(z * 5000)}|${Math.round(nx * 250)},${Math.round(ny * 250)},${Math.round(nz * 250)}`
    let idx = cache.get(key)
    if (idx === undefined) {
      idx = outPos.length / 3
      cache.set(key, idx)
      outPos.push(x, y, z)
      outNorm.push(nx, ny, nz)
      if (outUv) {
        const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz)
        if (ay >= ax && ay >= az) outUv.push(wrap(x), wrap(z))
        else if (ax >= ay && ax >= az) outUv.push(wrap(z), wrap(y))
        else outUv.push(wrap(x), wrap(y))
      }
    }
    indices[i] = idx
  }
  const uniqueVerts = outPos.length / 3
  return {
    posArr: new Float32Array(outPos),
    normArr: new Float32Array(outNorm),
    uvArr: outUv ? new Float32Array(outUv) : null,
    idxArr: uniqueVerts < 65535 ? new Uint16Array(indices) : indices,
  }
}

function recomputePrimitiveCreaseNormals(doc, prim, buf, creaseDeg = 42) {
  const posAcc = prim.getAttribute('POSITION')
  const idxAcc = prim.getIndices()
  if (!posAcc) return
  const cnt = idxAcc ? idxAcc.getCount() : posAcc.getCount()
  const rawPos = new Float32Array(cnt * 3)
  const tmp = [0, 0, 0]
  for (let i = 0; i < cnt; i++) {
    posAcc.getElement(idxAcc ? idxAcc.getScalar(i) : i, tmp)
    rawPos[i * 3] = tmp[0]; rawPos[i * 3 + 1] = tmp[1]; rawPos[i * 3 + 2] = tmp[2]
  }
  const rawNorm = recomputeCreaseNormals(rawPos, creaseDeg)
  const { posArr, normArr, idxArr } = indexByPosNorm(rawPos, rawNorm, false)
  prim.setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(posArr).setBuffer(buf))
  prim.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(normArr).setBuffer(buf))
  prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(idxArr).setBuffer(buf))
}

function buildCleanNormalizedDoc(srcDoc, job) {
  const srcRoot = srcDoc.getRoot()
  const skipSet = new Set(job.skipMaterials || [])
  const skipNodeSet = new Set(job.skipNodes || [])
  const skipNodePats = job.skipNodePatterns || []
  const skipMatPats = job.skipMaterialPatterns || []
  const shouldSkipNode = (nm) => skipNodeSet.has(nm) || skipNodePats.some((re) => re.test(nm))
  const shouldSkipMat = (mn) => skipSet.has(mn) || skipMatPats.some((re) => re.test(mn))

  const yawDeg =
    job.yawDeg !== undefined ? job.yawDeg :
    job.forward === '+z' ? 180 :
    job.forward === '+x' ? 90 :
    job.forward === '-x' ? -90 : 0
  const yawRad = (yawDeg * Math.PI) / 180
  const cosY = Math.cos(yawRad), sinY = Math.sin(yawRad)
  const rotPt = ([x, y, z]) => [x * cosY + z * sinY, y, -x * sinY + z * cosY]
  const rotNorm = ([x, y, z]) => [x * cosY + z * sinY, y, -x * sinY + z * cosY]

  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  const tmpP = [0, 0, 0]
  for (const node of srcRoot.listNodes()) {
    const mesh = node.getMesh()
    if (!mesh) continue
    if (shouldSkipNode(node.getName() || '')) continue
    const wm = node.getWorldMatrix()
    for (const prim of mesh.listPrimitives()) {
      if (prim.getMode() !== 4) continue
      const mn = prim.getMaterial()?.getName() || ''
      if (shouldSkipMat(mn)) continue
      const posAcc = prim.getAttribute('POSITION')
      if (!posAcc) continue
      for (let i = 0; i < posAcc.getCount(); i++) {
        posAcc.getElement(i, tmpP)
        const wx = wm[0] * tmpP[0] + wm[4] * tmpP[1] + wm[8] * tmpP[2] + wm[12]
        const wy = wm[1] * tmpP[0] + wm[5] * tmpP[1] + wm[9] * tmpP[2] + wm[13]
        const wz = wm[2] * tmpP[0] + wm[6] * tmpP[1] + wm[10] * tmpP[2] + wm[14]
        const [rx, ry, rz] = rotPt([wx, wy, wz])
        if (rx < min[0]) min[0] = rx
        if (ry < min[1]) min[1] = ry
        if (rz < min[2]) min[2] = rz
        if (rx > max[0]) max[0] = rx
        if (ry > max[1]) max[1] = ry
        if (rz > max[2]) max[2] = rz
      }
    }
  }
  const sizeZ = max[2] - min[2]
  const scale = sizeZ > 1e-6 ? job.targetLength / sizeZ : 1
  const cx = ((min[0] + max[0]) * 0.5) * scale
  const cz = ((min[2] + max[2]) * 0.5) * scale
  const minY = min[1] * scale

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

  const nodeTag = (node) => {
    let cur = node
    let isWheel = false
    let isCaliper = false
    while (cur) {
      const nm = cur.getName() || ''
      if (/caliper|calliper/i.test(nm)) isCaliper = true
      else if (/(?:wheel|tire|tyre|rim|steer|spin|roda|roue|rueda)/i.test(nm) && !/steering/i.test(nm)) isWheel = true
      cur = cur.getParentNode()
    }
    return { isWheel, isCaliper }
  }

  const WHEEL_SLOTS = new Set(['tire', 'rim', 'brake_disc'])
  const halfLen = job.targetLength * 0.5

  // PASS 1: Extract all normalized, winding-fixed triangles
  const allTris = []
  for (const node of srcRoot.listNodes()) {
    const mesh = node.getMesh()
    if (!mesh) continue
    const nodeName = node.getName() || ''
    if (shouldSkipNode(nodeName)) continue
    const wm = node.getWorldMatrix()
    const { det, m: nm3 } = computeNormalMatrix3(wm)
    const flipWinding = det < 0
    const { isWheel: baseNodeIsWheel, isCaliper: nodeIsCaliper } = nodeTag(node)

    for (const prim of mesh.listPrimitives()) {
      if (prim.getMode() !== 4) continue
      const posAcc = prim.getAttribute('POSITION')
      if (!posAcc) continue
      const normAcc = prim.getAttribute('NORMAL')
      const idxAcc = prim.getIndices()
      const matName = prim.getMaterial()?.getName() || ''
      if (shouldSkipMat(matName)) continue
      let slot = (job.rules && job.rules[matName]) || defaultClassify(matName)
      let nodeIsWheel = baseNodeIsWheel
      if (job.nodeRules) {
        for (const nr of job.nodeRules) {
          if (nr.match.test(nodeName) && (!nr.matMatch || nr.matMatch.test(matName))) {
            slot = nr.slot
            if (nr.markWheel) nodeIsWheel = true
            break
          }
        }
      }
      if (job.dropDeepInteriorOnHeavy && (slot === 'interior' || /Momo|Gauge|Plastic_int|Int_glossy|Leather_BK|Internals/i.test(matName))) {
        continue
      }

      const count = idxAcc ? idxAcc.getCount() : posAcc.getCount()
      const v0 = [0, 0, 0], v1 = [0, 0, 0], v2 = [0, 0, 0]
      const nv0 = [0, 1, 0], nv1 = [0, 1, 0], nv2 = [0, 1, 0]

      for (let i = 0; i + 2 < count; i += 3) {
        const i0 = idxAcc ? idxAcc.getScalar(i) : i
        const i1 = idxAcc ? idxAcc.getScalar(i + 1) : i + 1
        const i2 = idxAcc ? idxAcc.getScalar(i + 2) : i + 2

        posAcc.getElement(i0, v0)
        posAcc.getElement(i1, v1)
        posAcc.getElement(i2, v2)
        let p0 = transformPos(wm, v0[0], v0[1], v0[2])
        let p1 = transformPos(wm, v1[0], v1[1], v1[2])
        let p2 = transformPos(wm, v2[0], v2[1], v2[2])

        let n0, n1, n2
        if (normAcc) {
          normAcc.getElement(i0, nv0)
          normAcc.getElement(i1, nv1)
          normAcc.getElement(i2, nv2)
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
        if (job.splitLightsByZ && job.splitLightsByZ.includes(slot)) {
          triSlot = triCz > 0 ? 'light_tail' : 'light_head'
        }
        if (job.boxSlotRules) {
          for (const br of job.boxSlotRules) {
            if (
              (br.minX === undefined || triCx >= br.minX) &&
              (br.maxX === undefined || triCx <= br.maxX) &&
              (br.minY === undefined || triCy >= br.minY) &&
              (br.maxY === undefined || triCy <= br.maxY) &&
              (br.minZ === undefined || triCz >= br.minZ) &&
              (br.maxZ === undefined || triCz <= br.maxZ) &&
              (!br.fromSlots || br.fromSlots.includes(triSlot))
            ) {
              triSlot = br.slot
              break
            }
          }
        }
        if (triSlot === '__skip__') continue

        allTris.push({ p0, p1, p2, n0, n1, n2, cx: triCx, cy: triCy, cz: triCz, slot: triSlot, nodeIsWheel, nodeIsCaliper })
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

  const quadTireTris = { fl: [], fr: [], rl: [], rr: [] }
  const quadFallbackTris = { fl: [], fr: [], rl: [], rr: [] }
  const maxHubY = job.maxHubY ?? 1.15
  for (const t of allTris) {
    if (Math.abs(t.cx) < 0.24 || Math.abs(t.cz) < halfLen * 0.18 || t.cy > maxHubY) continue
    const q = quadOf(t.cx, t.cz)
    if (job.splitTireFromRimRatio) {
      if (t.slot === 'rim' || t.slot === 'tire') quadTireTris[q].push(t)
    } else {
      if (t.slot === 'tire') quadTireTris[q].push(t)
      else if (t.nodeIsWheel && t.slot === 'rim') quadFallbackTris[q].push(t)
    }
  }

  const hubs = {}
  for (const q of QUADS) {
    const src = quadTireTris[q].length >= 20 ? quadTireTris[q] : quadFallbackTris[q]
    if (src.length < 6) continue
    let yFloor = Infinity
    for (const t of src) {
      const m = Math.min(t.p0[1], t.p1[1], t.p2[1])
      if (m < yFloor) yFloor = m
    }
    const tread = src.filter((t) => t.cy <= yFloor + 0.16)
    const core = tread.length >= 4 ? tread : src
    const hx0 = median(core.map((t) => t.cx))
    const hz0 = median(core.map((t) => t.cz))

    const cluster = src.filter((t) => Math.hypot(t.cx - hx0, t.cz - hz0) <= 0.62 && t.cy <= yFloor + maxHubY)
    let mnX = Infinity, mxX = -Infinity, mnY = Infinity, mxY = -Infinity, mnZ = Infinity, mxZ = -Infinity
    for (const t of cluster) {
      for (const p of [t.p0, t.p1, t.p2]) {
        if (p[0] < mnX) mnX = p[0]; if (p[0] > mxX) mxX = p[0]
        if (p[1] < mnY) mnY = p[1]; if (p[1] > mxY) mxY = p[1]
        if (p[2] < mnZ) mnZ = p[2]; if (p[2] > mxZ) mxZ = p[2]
      }
    }
    const D = Math.min(1.12, Math.max(0.40, mxY - mnY))
    hubs[q] = { cx: (mnX + mxX) * 0.5, cy: mnY + D * 0.5, cz: (mnZ + mxZ) * 0.5, minX: mnX, maxX: mxX, minY: mnY, D, R: D * 0.5, src }
  }

  // Cross-check tire diameters across all 4 corners to clamp stray rubber/trim outliers
  const validDs = QUADS.map((q) => hubs[q]?.D).filter((d) => d && d >= 0.40 && d <= 1.12)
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

  // PASS 3: Strict tight-sphere + optional X-clipped routing into body_shell, wheel_fl..rr, caliper_fl..rr
  const buckets = new Map()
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
      const inTireX = !job.clipWheelXToTire || (minVertX >= hub.minX - 0.025 && maxVertX <= hub.maxX + 0.025)
      const inWheelSphere = dC <= hub.R * 1.12 && maxVertD <= hub.R * 1.22 && maxVertY <= hub.minY + hub.D + 0.035 && inTireX

      if ((t.nodeIsCaliper || t.slot === 'caliper') && dC <= hub.R * 0.88 && maxVertD <= hub.R * 0.96 && inTireX) {
        group = `caliper_${q}`
      } else if (
        inWheelSphere &&
        ((t.nodeIsWheel && (WHEEL_SLOTS.has(t.slot) || t.slot === 'trim' || t.slot === 'chrome')) ||
          (job.splitWheelsBySlot !== false && (WHEEL_SLOTS.has(t.slot) || (job.includeWheelChrome && t.slot === 'chrome'))))
      ) {
        group = `wheel_${q}`
      }
    }
    let finalSlot = t.slot
    if (group === 'body_shell') {
      if (job.forgeSpokedWheels && (t.slot === 'tire' || t.slot === 'brake_disc')) continue
      if (job.bodyShellRemap && job.bodyShellRemap[finalSlot]) {
        finalSlot = job.bodyShellRemap[finalSlot]
      } else if (finalSlot === 'tire') finalSlot = 'trim'
      else if (finalSlot === 'rim' && job.bodyRimToTrim && !job.cloneRearWheelsToFront) finalSlot = 'trim'
    } else if (group.startsWith('wheel_') && finalSlot === 'chrome' && job.includeWheelChrome) {
      finalSlot = 'rim'
    }
    addTriToBucket(group, finalSlot, t.p0, t.p1, t.p2, t.n0, t.n1, t.n2)
  }

  // Optional geometric tire/rim separation for single-material wheel models
  if (job.splitTireFromRimRatio) {
    const ratio = job.splitTireFromRimRatio
    for (const corner of ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr']) {
      const key = `${corner}|rim`
      const b = buckets.get(key)
      if (!b || b.pos.length < 9) continue
      let minY = 1e9, maxY = -1e9, minZ = 1e9, maxZ = -1e9
      for (let i = 0; i < b.pos.length; i += 3) {
        const y = b.pos[i + 1], z = b.pos[i + 2]
        if (y < minY) minY = y; if (y > maxY) maxY = y
        if (z < minZ) minZ = z; if (z > maxZ) maxZ = z
      }
      const cy = (minY + maxY) * 0.5, cz = (minZ + maxZ) * 0.5
      const rad = Math.max(maxY - minY, maxZ - minZ) * 0.5
      const rThresh = rad * ratio
      const tireB = { group: corner, slot: 'tire', pos: [], norm: [] }
      const rimB = { group: corner, slot: 'rim', pos: [], norm: [] }
      for (let i = 0; i < b.pos.length; i += 9) {
        const ty = (b.pos[i + 1] + b.pos[i + 4] + b.pos[i + 7]) / 3
        const tz = (b.pos[i + 2] + b.pos[i + 5] + b.pos[i + 8]) / 3
        const dst = Math.hypot(ty - cy, tz - cz) > rThresh ? tireB : rimB
        for (let k = 0; k < 9; k++) {
          dst.pos.push(b.pos[i + k])
          dst.norm.push(b.norm[i + k])
        }
      }
      buckets.delete(key)
      if (tireB.pos.length) buckets.set(`${corner}|tire`, tireB)
      if (rimB.pos.length) buckets.set(`${corner}|rim`, rimB)
    }
  }

  // PASS 3A: Optional replacement of flat/alpha-disc/low-poly raw wheels with crisp 3D spoked CC0 alloy wheels!
  if (job.forgeSpokedWheels && hubs.fl && hubs.fr && hubs.rl && hubs.rr) {
    for (const k of [...buckets.keys()]) {
      if (/^(wheel|caliper)_/.test(k)) buckets.delete(k)
    }
    const fz = (hubs.fl.cz + hubs.fr.cz) * 0.5
    const rz = (hubs.rl.cz + hubs.rr.cz) * 0.5
    const trackF = Math.abs(hubs.fr.cx - hubs.fl.cx)
    const trackR = Math.abs(hubs.rr.cx - hubs.rl.cx)
    const track = job.forgeSpokedWheels.track ?? ((trackF + trackR) * 0.5)
    const tireR = job.forgeSpokedWheels.tireRadius ?? ((hubs.fl.R + hubs.fr.R + hubs.rl.R + hubs.rr.R) * 0.25)
    const wNodes = buildWheelNodes(
      { wheelbase: rz - fz, track, tireRadius: tireR, frontAxleZ: fz, rearAxleZ: rz },
      job.forgeSpokedWheels,
    )
    for (const wn of wNodes) {
      const [ox, oy, oz] = wn.translation || [0, 0, 0]
      for (const part of wn.parts.values()) {
        const c = part.compile()
        if (!c) continue
        const pos = c.positions, norm = c.normals, idx = c.indices
        for (let i = 0; i + 2 < idx.length; i += 3) {
          const a = idx[i] * 3, b = idx[i + 1] * 3, d = idx[i + 2] * 3
          addTriToBucket(
            wn.name,
            c.material,
            [pos[a] + ox, pos[a + 1] + oy, pos[a + 2] + oz],
            [pos[b] + ox, pos[b + 1] + oy, pos[b + 2] + oz],
            [pos[d] + ox, pos[d + 1] + oy, pos[d + 2] + oz],
            [norm[a], norm[a + 1], norm[a + 2]],
            [norm[b], norm[b + 1], norm[b + 2]],
            [norm[d], norm[d + 1], norm[d + 2]],
          )
        }
      }
    }
  }

  // PASS 3B: Optional clean clone of dead-straight rear wheels onto front hubs
  // (Purges BOTH rim AND chrome pre-steered front wheel-well residue!)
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
    const pairs = [['rl', 'fl'], ['rr', 'fr']]
    const frontX = (Math.abs(hubs.fl.cx) + Math.abs(hubs.fr.cx)) * 0.5
    const frontZ = (hubs.fl.cz + hubs.fr.cz) * 0.5
    for (const [srcQ, dstQ] of pairs) {
      const sh = hubs[srcQ], dh = hubs[dstQ]
      const targetCx = dstQ === 'fl' ? -frontX : frontX
      const dx = targetCx - sh.cx
      const dy = dh.minY - sh.minY
      const dz = frontZ - sh.cz
      for (const prefix of ['wheel', 'caliper']) {
        const srcGroup = `${prefix}_${srcQ}`
        const dstGroup = `${prefix}_${dstQ}`
        for (const b of [...buckets.values()]) {
          if (b.group !== srcGroup) continue
          const cPos = new Array(b.pos.length)
          for (let i = 0; i < b.pos.length; i += 3) {
            cPos[i] = b.pos[i] + dx
            cPos[i + 1] = b.pos[i + 1] + dy
            cPos[i + 2] = b.pos[i + 2] + dz
          }
          buckets.set(`${dstGroup}|${b.slot}`, {
            group: dstGroup,
            slot: b.slot,
            pos: cPos,
            norm: [...b.norm],
          })
        }
      }
    }
    if (job.bodyRimToTrim) {
      const remRim = buckets.get('body_shell|rim')
      if (remRim && remRim.pos.length) {
        let trimB = buckets.get('body_shell|trim')
        if (!trimB) {
          trimB = { group: 'body_shell', slot: 'trim', pos: [], norm: [] }
          buckets.set('body_shell|trim', trimB)
        }
        for (let i = 0; i < remRim.pos.length; i++) {
          trimB.pos.push(remRim.pos[i])
          trimB.norm.push(remRim.norm[i])
        }
        buckets.delete('body_shell|rim')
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
      for (let i = 0; i < sb.pos.length; i += step) {
        pts.push([sb.pos[i] - hub.cx, sb.pos[i + 2] - hub.cz])
      }
    }
    if (pts.length < 12) continue
    const widthAt = (deg) => {
      const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r)
      let mnX = Infinity, mxX = -Infinity
      for (let i = 0; i < pts.length; i++) {
        const rx = pts[i][0] * c + pts[i][1] * s
        if (rx < mnX) mnX = rx
        if (rx > mxX) mxX = rx
      }
      return mxX - mnX
    }
    const origW = widthAt(0)
    let bestDeg = 0, bestW = origW
    for (let deg = -48; deg <= 48; deg += 0.5) {
      const w = widthAt(deg)
      if (w < bestW) { bestW = w; bestDeg = deg }
    }
    if (Math.abs(bestDeg) > 2.5 && bestW < origW * 0.92) {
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
      console.log(`  [STRAIGHTEN] ${job.id} ${wGroup}: un-steered ${bestDeg.toFixed(1)}° (w: ${origW.toFixed(2)}m -> ${bestW.toFixed(2)}m)`)
    }
  }

  // PASS 4B: Optional gentle wheel grounding (eliminates slight 2–5cm raw-model rake gap on front/rear tires)
  if (job.groundWheels) {
    for (const q of QUADS) {
      const wGroup = `wheel_${q}`
      let wMinY = Infinity
      for (const b of buckets.values()) {
        if (b.group !== wGroup) continue
        for (let i = 1; i < b.pos.length; i += 3) {
          if (b.pos[i] < wMinY) wMinY = b.pos[i]
        }
      }
      if (Number.isFinite(wMinY) && Math.abs(wMinY) > 0.005 && Math.abs(wMinY) < 0.08) {
        for (const b of buckets.values()) {
          if (b.group !== wGroup && b.group !== `caliper_${q}`) continue
          for (let i = 1; i < b.pos.length; i += 3) b.pos[i] -= wMinY
        }
      }
    }
  }

  // Construct clean normalized Document with canonical AutomotiveSlots & crease-clean normals
  const outDoc = new Document()
  const buf = outDoc.createBuffer()
  const outScene = outDoc.createScene('CarScene')
  const rootNode = outDoc.createNode('car_root')
  outScene.addChild(rootNode)

  const matCache = new Map()
  const getMat = (slot) => {
    if (matCache.has(slot)) return matCache.get(slot)
    const spec = SLOT_PBR[slot] || SLOT_PBR.trim
    const m = outDoc.createMaterial(slot)
      .setBaseColorFactor(spec.color)
      .setMetallicFactor(spec.met)
      .setRoughnessFactor(spec.rgh)
    if (spec.emissive) m.setEmissiveFactor(spec.emissive)
    if (spec.alpha) m.setAlphaMode(spec.alpha)
    matCache.set(slot, m)
    return m
  }

  const byGroup = new Map()
  for (const b of buckets.values()) {
    if (b.pos.length < 9) continue
    let list = byGroup.get(b.group)
    if (!list) { list = []; byGroup.set(b.group, list) }
    list.push(b)
  }

  for (const [groupName, list] of byGroup.entries()) {
    const mesh = outDoc.createMesh(groupName)
    for (const b of list) {
      let rawNorm = new Float32Array(b.norm)
      const rawPos = new Float32Array(b.pos)
      if (b.slot === 'paint' || b.slot === 'paint_secondary') {
        const triN = Math.floor(rawPos.length / 9)
        let sharp = 0
        for (let i = 0; i < rawNorm.length; i += 9) {
          const d01 = rawNorm[i] * rawNorm[i + 3] + rawNorm[i + 1] * rawNorm[i + 4] + rawNorm[i + 2] * rawNorm[i + 5]
          const d12 = rawNorm[i + 3] * rawNorm[i + 6] + rawNorm[i + 4] * rawNorm[i + 7] + rawNorm[i + 5] * rawNorm[i + 8]
          const d20 = rawNorm[i + 6] * rawNorm[i] + rawNorm[i + 7] * rawNorm[i + 1] + rawNorm[i + 8] * rawNorm[i + 2]
          if (Math.min(d01, d12, d20) < 0.72) sharp++
        }
        if (job.recomputePaintNormals || (triN > 0 && sharp / triN > 0.08)) {
          rawNorm = recomputeCreaseNormals(rawPos, job.paintCreaseDeg ?? 42)
        }
      }
      const addBoxUv = b.slot === 'carbon'
      const { posArr, normArr, uvArr, idxArr } = indexByPosNorm(rawPos, rawNorm, addBoxUv)
      const prim = outDoc.createPrimitive()
        .setAttribute('POSITION', outDoc.createAccessor().setType('VEC3').setArray(posArr).setBuffer(buf))
        .setAttribute('NORMAL', outDoc.createAccessor().setType('VEC3').setArray(normArr).setBuffer(buf))
        .setIndices(outDoc.createAccessor().setType('SCALAR').setArray(idxArr).setBuffer(buf))
        .setMaterial(getMat(b.slot))
      if (uvArr) {
        prim.setAttribute('TEXCOORD_0', outDoc.createAccessor().setType('VEC2').setArray(uvArr).setBuffer(buf))
      }
      mesh.addPrimitive(prim)
    }
    const n = outDoc.createNode(groupName).setMesh(mesh)
    rootNode.addChild(n)
  }

  return outDoc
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

async function simplifyProtected(doc, job, targetTris, err, maxPaintOverride = null) {
  const buf = doc.getRoot().listBuffers()[0]
  const saved = []
  let paintTris = 0
  let wheelRimTris = 0
  for (const m of doc.getRoot().listMeshes()) {
    if (!/^wheel_/.test(m.getName())) continue
    for (const p of m.listPrimitives()) {
      if (p.getMaterial()?.getName() === 'rim') wheelRimTris += (p.getIndices()?.getCount() || 0) / 3
    }
  }
  const protectWheelRim = job.protectWheelRimForce || Boolean(job.forgeSpokedWheels) || (!job.simplifyWheelRims && wheelRimTris <= 16000)
  const detachedWheelNodes = []
  if (job.forgeSpokedWheels) {
    for (const n of doc.getRoot().listNodes()) {
      if (n.getMesh() && /^wheel_/.test(n.getMesh().getName())) {
        detachedWheelNodes.push([n, n.getMesh()])
        n.setMesh(null)
      }
    }
  }
  const detachedMeshes = new Set(detachedWheelNodes.map(([, om]) => om))
  for (const m of doc.getRoot().listMeshes()) {
    if (detachedMeshes.has(m)) continue
    const isWheelMesh = /^wheel_/.test(m.getName())
    for (const p of [...m.listPrimitives()]) {
      const nm = p.getMaterial()?.getName() || ''
      const pTris = (p.getIndices()?.getCount() || 0) / 3
      const protectLight = (nm === 'light_tail' || nm === 'light_head') && pTris <= 8000
      if (
        nm === 'paint' ||
        nm === 'paint_secondary' ||
        nm === 'glass' ||
        protectLight ||
        (protectWheelRim && isWheelMesh && nm === 'rim')
      ) {
        m.removePrimitive(p)
        saved.push([m, p, nm])
        if (nm === 'paint') paintTris += pTris
      }
    }
  }

  const restTris = countTris(doc)
  const restBudget = Math.max(4500, targetTris - Math.min(paintTris, maxPaintOverride ?? job.maxPaintTris ?? 20000))
  if (restTris > restBudget) {
    const restPrims = []
    for (const m of doc.getRoot().listMeshes()) {
      if (detachedMeshes.has(m)) continue
      for (const p of m.listPrimitives()) {
        const nm = p.getMaterial()?.getName() || ''
        p.setAttribute('NORMAL', null)
        restPrims.push([p, nm])
      }
    }
    const ratio = Math.max(0.05, restBudget / restTris)
    await doc.transform(
      weld(),
      simplify({ simplifier: MeshoptSimplifier, ratio, error: Math.max(err, 0.025), lockBorder: false }),
    )
    for (const [p, nm] of restPrims) {
      recomputePrimitiveCreaseNormals(doc, p, buf, nm === 'tire' || nm === 'rim' ? 50 : 42)
      if (nm === 'carbon') {
        const pos = p.getAttribute('POSITION'), norm = p.getAttribute('NORMAL')
        if (pos && norm) {
          const uvArr = new Float32Array(pos.getCount() * 2)
          const tp = [0, 0, 0], tn = [0, 1, 0]
          const wrap = (v) => v - Math.floor(v)
          for (let i = 0; i < pos.getCount(); i++) {
            pos.getElement(i, tp); norm.getElement(i, tn)
            const ax = Math.abs(tn[0]), ay = Math.abs(tn[1]), az = Math.abs(tn[2])
            uvArr[i * 2] = wrap(ay >= ax && ay >= az ? tp[0] : ax >= ay && ax >= az ? tp[2] : tp[0])
            uvArr[i * 2 + 1] = wrap(ay >= ax && ay >= az ? tp[2] : tp[1])
          }
          p.setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(uvArr).setBuffer(buf))
        }
      }
    }
  }
  for (const [n, om] of detachedWheelNodes) n.setMesh(om)

  const maxPaint = maxPaintOverride ?? job.maxPaintTris ?? 24000
  for (const [m, p, nm] of saved) {
    m.addPrimitive(p)
    if (nm === 'paint' || nm === 'paint_secondary') {
      const pTris = (p.getIndices()?.getCount() || 0) / 3
      const cap = nm === 'paint_secondary' ? Math.min(12000, maxPaint) : maxPaint
      if (pTris > cap) {
        const others = m.listPrimitives().filter((x) => x !== p)
        for (const o of others) m.removePrimitive(o)
        const otherMeshes = doc.getRoot().listMeshes().filter((x) => x !== m)
        const otherNodes = []
        for (const n of doc.getRoot().listNodes()) {
          if (otherMeshes.includes(n.getMesh())) { otherNodes.push([n, n.getMesh()]); n.setMesh(null) }
        }
        p.setAttribute('NORMAL', null)
        const pRatio = Math.max(0.08, cap / pTris)
        await doc.transform(
          weld(),
          simplify({ simplifier: MeshoptSimplifier, ratio: pRatio, error: 0.008, lockBorder: false }),
        )
        recomputePrimitiveCreaseNormals(doc, p, buf, job.paintCreaseDeg ?? 42)
        for (const [n, om] of otherNodes) n.setMesh(om)
        for (const o of others) m.addPrimitive(o)
      }
    }
  }
  await doc.transform(prune({ keepAttributes: true }))
}

// Built-in ruthless post-build QA check (includes exact ±28° steer-pivot drift + wheel-well chrome bleed!)
async function auditBuiltCar(io, id) {
  const extPath = join(OUT_ROOT, id, 'exterior.glb')
  const cpPath = join(OUT_ROOT, id, 'cockpit.glb')
  const extKB = +(statSync(extPath).size / 1024).toFixed(1)
  const cpKB = +(statSync(cpPath).size / 1024).toFixed(1)
  const totKB = +(extKB + cpKB).toFixed(1)
  const doc = await io.read(extPath)
  const xf = (m, p) => [
    m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
    m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
    m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
  ]
  const byName = new Map()
  for (const n of doc.getRoot().listNodes()) byName.set(n.getName(), n)

  const getVerts = (node) => {
    const pts = []
    if (!node || !node.getMesh()) return pts
    const wm = node.getWorldMatrix()
    const tmp = [0, 0, 0]
    for (const p of node.getMesh().listPrimitives()) {
      const pos = p.getAttribute('POSITION')
      if (!pos) continue
      for (let i = 0; i < pos.getCount(); i++) {
        pos.getElement(i, tmp)
        pts.push(xf(wm, tmp))
      }
    }
    return pts
  }
  const boundsOf = (pts) => {
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]
    for (const p of pts) {
      for (let k = 0; k < 3; k++) {
        if (p[k] < lo[k]) lo[k] = p[k]
        if (p[k] > hi[k]) hi[k] = p[k]
      }
    }
    return {
      lo, hi,
      size: [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]],
      center: [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2],
    }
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
  let maxDrift = 0
  for (const tag of ['fl', 'fr', 'rl', 'rr']) {
    const k = `wheel_${tag}`
    const wn = byName.get(k)
    const cn = byName.get(`caliper_${tag}`)
    if (!wn) { issues.push(`MISS:${k}`); continue }
    const wt = wn.getTranslation()
    const wPts = getVerts(wn)
    const cPts = cn ? getVerts(cn) : []
    const wb = boundsOf(wPts)
    const combPts = [...wPts, ...cPts]
    const cb = boundsOf(combPts)
    const hubErr = Math.hypot(wb.center[0] - wt[0], wb.center[1] - wt[1], wb.center[2] - wt[2])
    const circErr = Math.abs(wb.size[1] - wb.size[2]) / Math.max(0.01, (wb.size[1] + wb.size[2]) / 2)
    wheels[k] = { sz: wb.size, cen: wb.center, minY: wb.lo[1] }
    if (wb.size[0] > 0.46) issues.push(`WIDE(${wb.size[0].toFixed(2)}):${tag}`)
    if (circErr > 0.06) issues.push(`OVAL(${(circErr * 100).toFixed(1)}%):${tag}`)
    if (hubErr > 0.015) issues.push(`HUB(${hubErr.toFixed(3)}):${tag}`)
    if (Math.abs(wb.lo[1]) > 0.025) issues.push(`MINY(${wb.lo[1].toFixed(3)}):${tag}`)
    if (tag === 'fl' || tag === 'fr') {
      const ang = 28 * Math.PI / 180
      let drift = 0
      for (const sgn of [-1, 1]) {
        const ca = Math.cos(sgn * ang), sa = Math.sin(sgn * ang)
        const rotPts = combPts.map(([x, y, z]) => {
          const dx = x - wt[0], dz = z - wt[2]
          return [wt[0] + dx * ca + dz * sa, y, wt[2] - dx * sa + dz * ca]
        })
        const rb = boundsOf(rotPts)
        const d = Math.hypot(rb.center[0] - cb.center[0], rb.center[2] - cb.center[2])
        if (d > drift) drift = d
      }
      if (drift > maxDrift) maxDrift = drift
      if (drift >= 0.025) issues.push(`DRIFT(${drift.toFixed(3)}m):${tag}`)
    }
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
  return { id, extKB, cpKB, totKB, dims, yMin: +b.min[1].toFixed(3), paintTris, flipPct, sharpPct, maxDrift: +maxDrift.toFixed(4), issues }
}

// Fast raw model inspector for newly dropped Batch 4 models (`--inspect slug1 slug2...`)
async function inspectRawModels(io, slugs) {
  for (const slug of slugs) {
    const dir = join(RAW_ROOT, slug)
    if (!existsSync(dir)) { console.log(`MISSING RAW DIR: ${slug}`); continue }
    const files = readdirSync(dir)
    const f = files.find((x) => x.endsWith('.glb')) || files.find((x) => x.endsWith('.gltf'))
    if (!f) { console.log(`NO GLB/GLTF IN: ${slug}`); continue }
    const doc = await io.read(join(dir, f))
    const b = getBounds(doc.getRoot().listScenes()[0])
    const sz = b.max.map((v, i) => +(v - b.min[i]).toFixed(2))
    const axis = sz[0] > sz[2] * 1.15 ? 'X-long (needs ±90°)' : 'Z-long'
    let totalTris = 0
    const matMap = new Map()
    const wheelNodes = new Set()
    const tmp = [0, 0, 0]
    for (const node of doc.getRoot().listNodes()) {
      const mesh = node.getMesh(); if (!mesh) continue
      const nm = node.getName() || ''
      if (/(?:wheel|tire|tyre|rim)/i.test(nm) && !/steering/i.test(nm)) wheelNodes.add(nm)
      const wm = node.getWorldMatrix()
      for (const p of mesh.listPrimitives()) {
        if (p.getMode() !== 4) continue
        const pos = p.getAttribute('POSITION'); if (!pos) continue
        const tris = Math.round((p.getIndices()?.getCount() || pos.getCount()) / 3)
        totalTris += tris
        const mn = p.getMaterial()?.getName() || '(null)'
        const cur = matMap.get(mn) || {
          tris: 0, slot: defaultClassify(mn),
          base: p.getMaterial()?.getBaseColorFactor().map((v) => +v.toFixed(2)),
          mn: [1e9, 1e9, 1e9], mx: [-1e9, -1e9, -1e9],
        }
        cur.tris += tris
        const step = Math.max(1, Math.floor(pos.getCount() / 120))
        for (let i = 0; i < pos.getCount(); i += step) {
          pos.getElement(i, tmp)
          const wx = wm[0] * tmp[0] + wm[4] * tmp[1] + wm[8] * tmp[2] + wm[12]
          const wy = wm[1] * tmp[0] + wm[5] * tmp[1] + wm[9] * tmp[2] + wm[13]
          const wz = wm[2] * tmp[0] + wm[6] * tmp[1] + wm[10] * tmp[2] + wm[14]
          if (wx < cur.mn[0]) cur.mn[0] = wx; if (wy < cur.mn[1]) cur.mn[1] = wy; if (wz < cur.mn[2]) cur.mn[2] = wz
          if (wx > cur.mx[0]) cur.mx[0] = wx; if (wy > cur.mx[1]) cur.mx[1] = wy; if (wz > cur.mx[2]) cur.mx[2] = wz
        }
        matMap.set(mn, cur)
      }
    }
    console.log(`\n=== ${slug} (${f}) | tris=${totalTris} | rawSz=${sz.join('x')} (${axis}) | wheelNodes=${wheelNodes.size} ===`)
    for (const [k, v] of [...matMap.entries()].sort((a, b) => b[1].tris - a[1].tris).slice(0, 20)) {
      const msz = v.mx.map((x, i) => +(x - v.mn[i]).toFixed(2))
      console.log(`  ${k.padEnd(28)} -> ${v.slot.padEnd(12)} tris=${String(v.tris).padStart(6)} base=${JSON.stringify(v.base)} sz=${msz.join('x')} z=[${v.mn[2].toFixed(1)},${v.mx[2].toFixed(1)}]`)
    }
  }
}

const seat = (left, height, aft, reach, drop, diameter, cluster, tilt) =>
  ({ left, height, aft, reach, drop, diameter, cluster, tilt })

// =========================================================================
// WAVE 3C CAR BUILD BLUEPRINTS — 20–25 VERIFIED CC-BY-4.0 / CC0 BATCH 4 ICONS
// =========================================================================
export const WAVE3C_CARS = [
  // ---- HYPERCARS & SUPERCARS (4) ----
  {
    id: 'mclaren_p1_gtr',
    rawDir: 'mclaren-p1-gtr',
    forward: '+z',
    targetLength: 4.59,
    targetTris: 32000,
    rules: {
      main_body: 'paint', side_mirrors: 'paint',
      Carbon: 'carbon', wing: 'carbon',
      tires: 'tire', tire_logo: 'tire', rims: 'rim',
      disk: 'brake_disc', disk_circles: 'brake_disc', brake: 'caliper',
      windshieldwindows: 'glass', headlight_glass: 'glass_clear', tail_light_glass: 'glass_clear',
      headlight_light: 'light_head', headlight_inside: 'light_head', headlight_inside_strips: 'light_head',
      tail_light_light1: 'light_tail', tail_light_light2: 'light_tail', tail_light_light13: 'light_tail',
      exhaust: 'exhaust', exhaust_box: 'exhaust', side_mirrors_glass: 'chrome',
      interior: 'interior',
      plastic: 'trim', Vents: 'trim', tail_light_black: 'trim', tail_light_inside: 'trim',
      headlight_inside_black: 'trim', headlight_inside_glass: 'trim',
      back_extra_1: 'trim', back_extra_2: 'trim', back_extra_3: 'trim', bck_extra_4: 'trim',
      back_extra_3_lights: 'trim', back_extra_5_nitro: 'trim', back_extra_6: 'trim', back_body_metal: 'trim',
    },
    cockpit: {
      width: 1.95, height: 1.19, cowlZ: -0.56, headerZ: -0.04, cowlY: 0.80,
      seat: seat(0.39, 0.94, 0.24, 0.40, 0.20, 0.33, 0.62, 0.28),
      cockpitArchetype: 'supercar-f1-tft', drivetrainKind: 'hybrid', defaultHex: '#f06218', paintFinish: 'metallic',
    },
  },
  {
    id: 'koenigsegg_one1',
    rawDir: 'koenigsegg-one-1',
    forward: '+z',
    targetLength: 4.50,
    targetTris: 26000,
    rules: {
      material_17: 'paint', Material_008: 'paint_secondary', 'Material.008': 'paint_secondary',
      material_5: 'carbon',
      'Material.014': 'tire', 'Material.013': 'brake_disc', 'Material.015': 'caliper',
      material: 'glass', glass: 'glass_clear',
      emit: 'light_head', 'Material.011': 'light_head', material_11: 'light_head',
      remit: 'light_tail', 'Material.003': 'light_tail', 'Material.007': 'light_tail',
      material_7: 'exhaust', material_8: 'chrome', refl: 'chrome',
      flack: 'trim', grills: 'trim',
    },
    nodeRules: [
      { match: /^wheel\./i, matMatch: /^material_5$/, slot: 'rim', markWheel: true },
      { match: /^cal\./i, slot: 'caliper' },
    ],
    cockpit: {
      width: 2.06, height: 1.15, cowlZ: -0.56, headerZ: -0.02, cowlY: 0.78,
      seat: seat(0.41, 0.92, 0.26, 0.40, 0.19, 0.33, 0.62, 0.28),
      cockpitArchetype: 'hypercar-analog', drivetrainKind: 'ice', defaultHex: '#d9dde2', paintFinish: 'metallic',
    },
  },
  {
    id: 'lambo_sian',
    rawDir: 'lamborghini-sian',
    forward: '+z',
    targetLength: 4.98,
    targetTris: 30000,
    maxPaintTris: 16000,
    dropDeepInteriorOnHeavy: true,
    splitTireFromRimRatio: 0.68,
    simplifyWheelRims: true,
    rules: {
      Body_Color: 'paint', Carbon_Fiber: 'carbon',
      Wheels: 'rim',
      Glass: 'glass', Dark_Glasses: 'glass',
      Headlights: 'light_head', Day_Lights: 'light_head',
      Left_Taillights: 'light_tail', Right_Taillights: 'light_tail', Brake_Lights: 'light_tail', Red_Glasses: 'light_tail',
      Right_Indicator: 'light_amber', Reverse_Lights_Glass_0_5_Alpha: 'light_reverse', 'Reverse_Lights_Glass_0.5_Alpha': 'light_reverse',
      Chrome: 'chrome', Badges: 'chrome', Mirror: 'chrome', Letterings: 'chrome',
      material: 'trim', Black: 'trim', Misc: 'trim', Engine: 'trim', Grey: 'trim',
      Grille_1: 'trim', Grille_2: 'trim', Grille_3: 'trim', Grille_4: 'trim', Grille_5: 'trim',
      Interior: 'interior', Interior_Color: 'interior', Interior_But_rough_and_with_alpha_texture: 'interior',
      Digital_Dials: 'interior', Buttons: 'interior', Caliper_Badge: 'caliper',
    },
    nodeRules: [
      { match: /Brake Calip/i, slot: 'caliper' },
      { match: /Wheel/i, matMatch: /^Wheels$/, slot: 'rim', markWheel: true },
    ],
    cockpit: {
      width: 2.10, height: 1.13, cowlZ: -0.62, headerZ: -0.06, cowlY: 0.77,
      seat: seat(0.42, 0.91, 0.28, 0.40, 0.19, 0.34, 0.62, 0.28),
      cockpitArchetype: 'supercar-f1-tft', drivetrainKind: 'hybrid', defaultHex: '#5e6b32', paintFinish: 'metallic',
    },
  },
  {
    id: 'ferrari_testarossa',
    rawDir: 'ferrari-testarossa',
    forward: '-z',
    targetLength: 4.485,
    targetTris: 30000,
    maxPaintTris: 16000,
    simplifyWheelRims: true,
    forgeSpokedWheels: { design: 'five5', widthFront: 0.245, widthRear: 0.275, rimRatio: 0.66, dish: 0.030, tireRadius: 0.325 },
    rules: {
      material: 'paint',
      blinn11: 'tire', material_11: 'rim',
      phongE1: 'glass',
      blinn3: 'light_amber', lambert10: 'light_head', blinn13: 'light_tail',
      blinn14: 'chrome', blinn16: 'chrome', Default_Material: 'exhaust',
      lambert1: 'trim', lambert8: 'trim', lambert9: 'trim',
    },
    cockpit: {
      width: 1.98, height: 1.13, cowlZ: -0.52, headerZ: 0.00, cowlY: 0.78,
      seat: seat(0.41, 0.91, 0.26, 0.40, 0.19, 0.35, 0.62, 0.28),
      cockpitArchetype: 'hypercar-analog', drivetrainKind: 'ice', defaultHex: '#d40000', paintFinish: 'solid',
    },
  },

  // ---- EURO SPORTS SEDANS, LUXURY, HOT HATCHES & SUVS (10) ----
  {
    id: 'bmw_e34_m5',
    rawDir: 'bmw-e34-5series',
    forward: '-z',
    targetLength: 4.72,
    targetTris: 28000,
    simplifyWheelRims: true,
    skipMaterials: ['tree', 'tree_rope', 'mirror_int._focus', 'mirror_int.', 'bbs_tex', 'bbs_tex.002', 'bbs_tex.003', 'bbs_tex.004'],
    rules: {
      body_paint: 'paint',
      tire: 'tire', 'tire.002': 'tire', 'tire.003': 'tire', 'tire.004': 'tire',
      disk: 'rim', 'disk.002': 'rim', 'disk.003': 'rim', 'disk.004': 'rim',
      disk_paint: 'rim', 'disk_paint.002': 'rim', 'disk_paint.003': 'rim', 'disk_paint.004': 'rim',
      blt: 'rim', 'blt.002': 'rim', 'blt.003': 'rim', 'blt.004': 'rim', material_35: 'rim',
      'disk_brake.004': 'brake_disc', 'disk_brake.005': 'brake_disc', 'disk_brake.006': 'brake_disc', 'disk_brake.007': 'brake_disc',
      'disk_brake_tr.004': 'caliper', 'disk_brake_tr.005': 'caliper', 'disk_brake_tr.006': 'caliper', 'disk_brake_tr.007': 'caliper',
      material: 'glass', 'Material.001': 'glass_clear',
      headlight: 'light_head', 'Material.013': 'light_head', headlight_signal_lights: 'light_amber',
      alum: 'chrome', body_chrome: 'chrome', bmw_logo: 'chrome', mirror: 'chrome',
      body_plastic: 'trim', body_focus: 'trim', win_frame: 'trim', body_print: 'trim', 'Material.003': 'trim',
    },
    splitLightsByZ: ['light_amber'],
    cockpit: {
      width: 1.75, height: 1.41, cowlZ: -0.58, headerZ: -0.06, cowlY: 0.94,
      seat: seat(0.38, 1.12, 0.24, 0.42, 0.22, 0.37, 0.65, 0.31),
      cockpitArchetype: 'euro-driver-cockpit', drivetrainKind: 'ice', defaultHex: '#183c72', paintFinish: 'metallic',
    },
  },
  {
    id: 'bmw_e39_m5',
    rawDir: 'bmw-e39-5series',
    forward: '-z',
    targetLength: 4.78,
    targetTris: 30000,
    maxPaintTris: 18000,
    dropDeepInteriorOnHeavy: true,
    simplifyWheelRims: true,
    bodyRimToTrim: true,
    rules: {
      body: 'paint',
      tire_protector: 'tire', tire_left_L: 'tire',
      'Scene_-_Root': 'rim',
      texture_2_brakedisc: 'brake_disc', texture_2_suports: 'caliper',
      window: 'glass', black_glass: 'glass', glass: 'glass_clear', detail_glass_clear: 'glass_clear',
      reflector: 'light_head',
      detail_glass_red: 'light_tail', tail_light_lod0: 'light_tail', lights_glass: 'light_tail',
      reverse_light_lod0: 'light_reverse',
      chrome: 'chrome', 'chrome.001': 'chrome', chrome_2: 'chrome', emblem: 'chrome', mirrorRight: 'chrome',
      bump_leather: 'interior', 'bump_leather.001': 'interior', 'bump_leather.002': 'interior', 'bump_leather.003': 'interior',
      bump_leather2: 'interior', bump_plastic2: 'interior', gauge_needle: 'interior', gauge_emissive: 'interior', digital_gauge: 'interior',
      plastic: 'trim', plastic2: 'trim', mottled: 'trim', weatherstrip: 'trim', bumper_frame: 'trim',
    },
    cockpit: {
      width: 1.80, height: 1.43, cowlZ: -0.60, headerZ: -0.08, cowlY: 0.95,
      seat: seat(0.39, 1.13, 0.24, 0.42, 0.22, 0.37, 0.65, 0.31),
      cockpitArchetype: 'euro-driver-cockpit', drivetrainKind: 'ice', defaultHex: '#1d4b8c', paintFinish: 'metallic',
    },
  },
  {
    id: 'merc_sl65',
    rawDir: 'mercedes-sl65-amg',
    forward: '+z',
    targetLength: 4.56,
    targetTris: 30000,
    simplifyWheelRims: true,
    skipMaterials: ['0136_Charcoal', 'Color_E01.001', 'Color_B01.001', 'stp_83_st60_1200pwide.003'],
    rules: {
      car_body_paint: 'paint', 'car_body_paint.001': 'paint', 'car_body_paint.002': 'paint',
      'Material.004': 'tire', 'Circle.006_Circle.030Mat': 'tire',
      'Circle.009_Circle.002Mat': 'rim', 'Circle.001_Circle.003Mat': 'rim', 'Circle.002_Circle.004Mat': 'brake_disc',
      'Circle.007_Circle.031Mat': 'caliper',
      Chocofur_Free_Car_02_Glass_01: 'glass',
      lights_glass: 'light_head',
      shiny_metal: 'chrome', 'cabin.001': 'interior',
      matt: 'trim', grills: 'trim', suspension: 'undercarriage',
      Material: 'trim', 'Material.029': 'exhaust', 'Material.030': 'trim',
    },
    splitLightsByZ: ['light_head'],
    cockpit: {
      width: 1.84, height: 1.29, cowlZ: -0.44, headerZ: 0.04, cowlY: 0.87,
      seat: seat(0.39, 1.02, 0.34, 0.42, 0.21, 0.36, 0.64, 0.30),
      cockpitArchetype: 'euro-driver-cockpit', drivetrainKind: 'ice', defaultHex: '#cfd4d8', paintFinish: 'metallic',
    },
  },
  {
    id: 'jaguar_xj8',
    rawDir: 'jaguar-xj-sport',
    forward: '+z',
    targetLength: 5.02,
    targetTris: 24000,
    rules: {
      Paint: 'paint',
      Tire: 'tire', material: 'rim', brakes: 'brake_disc',
      Window: 'glass', Lens: 'glass_clear',
      Lights: 'light_head',
      Chrome: 'chrome', Badging: 'chrome',
      PaintedBlack: 'trim', Plastic: 'trim', Rubber: 'trim', Pinstripe: 'trim', Metal: 'exhaust',
      Details: 'trim', Underside: 'undercarriage',
    },
    splitLightsByZ: ['light_head'],
    cockpit: {
      width: 1.80, height: 1.36, cowlZ: -0.56, headerZ: -0.04, cowlY: 0.92,
      seat: seat(0.39, 1.09, 0.28, 0.42, 0.22, 0.38, 0.65, 0.31),
      cockpitArchetype: 'rolls-luxury-wood', drivetrainKind: 'ice', defaultHex: '#153a2b', paintFinish: 'metallic',
    },
  },
  {
    id: 'audi_a7',
    rawDir: 'audi-a7-sportback',
    forward: '-z',
    targetLength: 4.97,
    targetTris: 18000,
    maxPaintTris: 11000,
    maxExteriorKB: 440,
    simplifyWheelRims: true,
    includeWheelChrome: true,
    forgeSpokedWheels: { design: 'twin5', widthFront: 0.255, widthRear: 0.255, rimRatio: 0.72, dish: 0.024, tireRadius: 0.355 },
    rules: {
      car_color: 'paint', car_color2z: 'paint_secondary',
      'Material.004': 'tire', 'chromeiam.001': 'rim',
      glassfront: 'glass', glassback: 'glass', glassside1: 'glass', glassside2: 'glass', glassside3: 'glass',
      Material: 'glass_clear', 'Material.002': 'light_head',
      'Material.001': 'light_tail', 'Material.003': 'light_tail',
      chromeiam: 'chrome', miror: 'chrome',
      darn: 'trim', dark: 'trim', darnwaw: 'trim', material: 'trim',
    },
    cockpit: {
      width: 1.91, height: 1.42, cowlZ: -0.60, headerZ: -0.08, cowlY: 0.95,
      seat: seat(0.41, 1.12, 0.24, 0.42, 0.22, 0.36, 0.65, 0.31),
      cockpitArchetype: 'luxury-suv-wide', drivetrainKind: 'ice', defaultHex: '#2c3645', paintFinish: 'metallic',
    },
  },
  {
    id: 'audi_a6',
    rawDir: 'audi-a6-quattro',
    forward: '-z',
    targetLength: 4.94,
    targetTris: 28000,
    dropDeepInteriorOnHeavy: true,
    splitTireFromRimRatio: 0.68,
    forgeSpokedWheels: { design: 'twin5', widthFront: 0.245, widthRear: 0.245, rimRatio: 0.72, dish: 0.022, tireRadius: 0.352 },
    rules: {
      Metallic: 'paint',
      material_2: 'rim',
      Translucent: 'glass',
      material_5: 'chrome', material_1: 'chrome', material_4: 'chrome',
      material_6: 'trim',
      material_0: 'interior', material_3: 'interior',
    },
    boxSlotRules: [
      { maxZ: -1.95, minY: 0.62, maxY: 0.94, fromSlots: ['chrome'], slot: 'light_head' },
      { minZ: 2.00, minY: 0.72, maxY: 1.06, fromSlots: ['chrome'], slot: 'light_tail' },
    ],
    cockpit: {
      width: 1.89, height: 1.46, cowlZ: -0.60, headerZ: -0.08, cowlY: 0.96,
      seat: seat(0.41, 1.14, 0.24, 0.42, 0.22, 0.36, 0.65, 0.31),
      cockpitArchetype: 'luxury-suv-wide', drivetrainKind: 'ice', defaultHex: '#4f5761', paintFinish: 'metallic',
    },
  },
  {
    id: 'alfa_stelvio',
    rawDir: 'alfa-romeo-stelvio',
    forward: '+z',
    targetLength: 4.70,
    targetTris: 30000,
    maxPaintTris: 16000,
    dropDeepInteriorOnHeavy: true,
    simplifyWheelRims: true,
    rules: {
      carPaint_int_0: 'paint', carPaint_int_1: 'paint', carPaint_int: 'paint',
      EXT_tyre: 'tire', EXT_rim: 'rim', disco: 'brake_disc',
      EXT_caliper: 'caliper', caliper: 'caliper', logo_caliper_6: 'caliper',
      Intglass: 'glass', dashplexi: 'glass', Taillights_cover_red_0: 'glass', gls_clear: 'glass_clear',
      material: 'light_head',
      farolim_tras: 'light_tail', Taillights_cover_red: 'light_tail', logo_caliper_9: 'light_tail',
      cromado_outside: 'chrome', cromado_outside_0: 'chrome', cromado_outside_1: 'chrome', cromado_outside_2: 'chrome',
      mirrorLeft: 'chrome', mirrorRight: 'chrome', chromegrille_a: 'chrome',
      carbono: 'carbon',
      plastico_headlights: 'trim', am_black: 'trim', am_black_0: 'trim', am_black_1: 'trim',
      mala_plastico: 'trim', wipers: 'trim', logo_caliper_0: 'trim',
      leather_int: 'interior', pele_bancos: 'interior', pele_bancos_2: 'interior', pele_bancos_2_0: 'interior',
      bancos_alcantara: 'interior', tejadilho: 'interior', volante_plastico: 'interior', volante_perfurado: 'interior',
    },
    cockpit: {
      width: 1.96, height: 1.68, cowlZ: -0.58, headerZ: -0.08, cowlY: 1.12,
      seat: seat(0.43, 1.34, 0.20, 0.43, 0.23, 0.36, 0.65, 0.32),
      cockpitArchetype: 'luxury-suv-wide', drivetrainKind: 'ice', defaultHex: '#b30c18', paintFinish: 'metallic',
    },
  },
  {
    id: 'maserati_levante',
    rawDir: 'maserati-levante',
    forward: '+z',
    targetLength: 5.00,
    targetTris: 26000,
    skipNodePatterns: [/^lights_position_front_and_back/i],
    rules: {
      'Material.001': 'paint',
      'Material.004': 'tire',
      'Material.002': 'trim',
      glasses_Glass__0: 'glass',
      'Material.003': 'light_tail',
      'Material.005': 'undercarriage',
      'Material.006': 'chrome',
    },
    nodeRules: [
      { match: /^bone_caliper_/i, slot: 'caliper' },
      { match: /^Wheel.*_Details_/i, slot: 'rim', markWheel: true },
      { match: /^Wheel.*_Tyres_/i, slot: 'tire', markWheel: true },
      { match: /^lights_reverse_/i, slot: 'light_reverse' },
    ],
    cockpit: {
      width: 1.97, height: 1.68, cowlZ: -0.58, headerZ: -0.08, cowlY: 1.12,
      seat: seat(0.43, 1.34, 0.20, 0.43, 0.23, 0.37, 0.65, 0.32),
      cockpitArchetype: 'luxury-suv-wide', drivetrainKind: 'ice', defaultHex: '#1c3264', paintFinish: 'metallic',
    },
  },
  {
    id: 'ford_escort_xr3',
    rawDir: 'ford-escort-xr3',
    forward: '+z',
    targetLength: 4.02,
    targetTris: 22000,
    rules: {
      material: 'paint',
      XR3_tire: 'tire', XR3_wheel: 'rim',
      GLASS_shader: 'glass', GLASS_shader_normals: 'glass',
      GLASS_shader_headlight: 'light_head', GLASS_red: 'light_tail', GLASS_orange: 'light_amber',
      XR3_chrome: 'chrome', XR3_lettering: 'chrome',
      XR3_metal: 'trim', XR3_plastic: 'trim', VOID: 'trim', Body_matteblack: 'trim', ezo_plate: 'trim',
    },
    cockpit: {
      width: 1.64, height: 1.38, cowlZ: -0.54, headerZ: -0.08, cowlY: 0.90,
      seat: seat(0.36, 1.09, 0.22, 0.41, 0.22, 0.36, 0.63, 0.32),
      cockpitArchetype: 'jdm-80s-analog', drivetrainKind: 'ice', defaultHex: '#e6e8eb', paintFinish: 'solid',
    },
  },
  {
    id: 'mini_cooper_06',
    rawDir: 'mini-cooper-s',
    forward: '-z',
    targetLength: 3.655,
    targetTris: 22000,
    boxSlotRules: [{ minY: 1.44, slot: '__skip__' }],
    rules: {
      material: 'paint',
      Tread: 'tire', material_2: 'rim', Disk_Brake: 'brake_disc',
      Interior: 'interior',
    },
    nodeRules: [
      { match: /window/i, slot: 'glass' },
      { match: /^Front_Glass_/i, slot: 'glass_clear' },
      { match: /^headlight_/i, slot: 'light_head' },
      { match: /^Object011_/i, slot: 'light_tail' },
      { match: /^spoiler_/i, slot: 'paint_secondary' },
      { match: /^Tyre_.*_Rim_/i, slot: 'rim', markWheel: true },
      { match: /^Tyre_.*_Tread_/i, slot: 'tire', markWheel: true },
      { match: /^Tyre_.*_Disk_Brake_/i, slot: 'brake_disc', markWheel: true },
    ],
    cockpit: {
      width: 1.69, height: 1.41, cowlZ: -0.52, headerZ: -0.10, cowlY: 0.92,
      seat: seat(0.37, 1.12, 0.22, 0.41, 0.22, 0.35, 0.63, 0.32),
      cockpitArchetype: 'euro-driver-cockpit', drivetrainKind: 'ice', defaultHex: '#c81c22', paintFinish: 'metallic',
    },
  },

  // ---- JDM LEGENDS & EVERYDAY BAY AREA COMMUTERS (5) ----
  {
    id: 'skyline_kenmeri',
    rawDir: 'nissan-skyline-kenmeri-73',
    forward: '-z',
    targetLength: 4.46,
    targetTris: 30000,
    maxPaintTris: 18000,
    simplifyWheelRims: true,
    skipMaterials: ['Shadow', 'Stickers'],
    rules: {
      Paint: 'paint',
      Tire: 'tire', Primary_Color: 'rim', Secondary_Color: 'rim', Brake: 'brake_disc',
      Windows: 'glass', LampCover: 'glass_clear',
      Lights: 'light_head',
      Chrome: 'chrome', Mirror1: 'chrome', 'GT-R_Logo': 'chrome', GasCap: 'chrome',
      Exhaust: 'exhaust',
      Plastic: 'trim', Wiper1: 'trim', Wiper2: 'trim', InsideMaterial: 'interior',
    },
    splitLightsByZ: ['light_head'],
    cockpit: {
      width: 1.69, height: 1.38, cowlZ: -0.46, headerZ: 0.00, cowlY: 0.90,
      seat: seat(-0.36, 1.07, 0.26, 0.41, 0.21, 0.37, 0.64, 0.30),
      cockpitArchetype: 'jdm-80s-analog', drivetrainKind: 'ice', defaultHex: '#cfd5dc', paintFinish: 'metallic',
    },
  },
  {
    id: 'cefiro_a31',
    rawDir: 'nissan-cefiro-a31',
    forward: '+z',
    targetLength: 4.69,
    targetTris: 30000,
    dropDeepInteriorOnHeavy: true,
    simplifyWheelRims: true,
    rules: {
      carpaint: 'paint',
      EXT_Tyre: 'tire', te37vsl: 'rim', supra_disc: 'brake_disc',
      Material_28: 'rim', Material_26: 'caliper', Material_25: 'caliper',
      windows_glass: 'glass', clearglass: 'glass_clear',
      Material_5: 'light_head', Material_8: 'light_tail',
      Material_30: 'chrome', carbon: 'carbon',
      Material_7: 'interior', black: 'trim', license_plate: 'trim',
    },
    cockpit: {
      width: 1.70, height: 1.37, cowlZ: -0.54, headerZ: -0.04, cowlY: 0.91,
      seat: seat(-0.37, 1.08, 0.24, 0.41, 0.21, 0.36, 0.64, 0.30),
      cockpitArchetype: 'jdm-80s-analog', drivetrainKind: 'ice', defaultHex: '#eaeef2', paintFinish: 'pearl',
    },
  },
  {
    id: 'lexus_lc500',
    rawDir: 'lexus-lc500',
    forward: '+z',
    targetLength: 4.77,
    targetTris: 22000,
    maxPaintTris: 14000,
    dropDeepInteriorOnHeavy: true,
    bodyRimToTrim: true,
    skipMaterials: ['material_38', 'material_39', 'ln_1', 'material_30', 'wheel_bl', 'rotor_face', 'caliper_1', 'caliper_2', 'material_33'],
    boxSlotRules: [
      { maxY: 0.68, minX: 0.65, fromSlots: ['chrome'], slot: '__skip__' },
      { maxY: 0.68, maxX: -0.65, fromSlots: ['chrome'], slot: '__skip__' },
    ],
    forgeSpokedWheels: { design: 'twin5', widthFront: 0.255, widthRear: 0.275, rimRatio: 0.72, dish: 0.024, tireRadius: 0.34 },
    rules: {
      body: 'paint', roof: 'carbon',
      generic_tyre3: 'tire', generic_tread2: 'tire',
      material_38: 'rim', material_39: 'rim', wheel_bl: 'rim', ln_1: 'rim', material_30: 'rim',
      rotor_face: 'brake_disc', caliper_1: 'caliper', caliper_2: 'caliper',
      material_0: 'glass', hlgl: 'glass_clear',
      material_12: 'light_head', hlmat: 'light_head',
      tlgl: 'light_tail', material_15: 'light_tail', material_17: 'light_tail',
      exh1: 'exhaust', material_24: 'chrome', material_9: 'chrome', material: 'chrome',
      material_8: 'carbon',
      black1: 'trim', Color_B03_2: 'trim', TRIMB: 'trim', FrontColor: 'trim',
      hw11111110: 'trim', auto_14: 'trim', frbmp: 'trim', material_33: 'trim',
    },
    cockpit: {
      width: 1.92, height: 1.35, cowlZ: -0.48, headerZ: 0.02, cowlY: 0.89,
      seat: seat(0.41, 1.05, 0.30, 0.42, 0.21, 0.35, 0.64, 0.30),
      cockpitArchetype: 'luxury-suv-wide', drivetrainKind: 'ice', defaultHex: '#b81322', paintFinish: 'metallic',
    },
  },
  {
    id: 'corolla_cross',
    rawDir: 'toyota-corolla-cross',
    forward: '+z',
    targetLength: 4.46,
    targetTris: 28000,
    maxPaintTris: 16000,
    simplifyWheelRims: true,
    rules: {
      '2020_Toyota_Corolla_Cross_Platinum_White_Pearl_Mica': 'paint',
      '2020_Toyota_Corolla_Cross_Tires': 'tire',
      '2020_Toyota_Corolla_Cross_Rims1': 'rim', '2020_Toyota_Corolla_Cross_Rims2': 'rim',
      '2020_Toyota_Corolla_Cross_Calipers': 'caliper',
      '2020_Toyota_Corolla_Cross_BrakeRotors': 'brake_disc', '2020_Toyota_Corolla_Cross_BrakeRotors2': 'brake_disc',
      '2020_Toyota_Corolla_Cross_Windows': 'glass', '2020_Toyota_Corolla_Cross_WindowsTrims': 'trim',
      '2020_Toyota_Corolla_Cross_HeadLightsGlass': 'glass_clear', '2020_Toyota_Corolla_Cross_HeadLightsBase': 'light_head',
      '2020_Toyota_Corolla_Cross_BrakeLights1': 'light_tail', '2020_Toyota_Corolla_Cross_BrakeLights2': 'light_tail',
      '2020_Toyota_Corolla_Cross_BrakeLightsGlass': 'light_tail', '2020_Toyota_Corolla_Cross_Reflector': 'light_tail',
      '2020_Toyota_Corolla_Cross_BrakeLightsBase': 'trim',
      '2020_Toyota_Corolla_Cross_SignalLights': 'light_amber',
      '2020_Toyota_Corolla_Cross_Chrome1': 'chrome', '2020_Toyota_Corolla_Cross_HybridBadge': 'chrome', '2020_Toyota_Corolla_Cross_Mirrors': 'chrome',
      '2020_Toyota_Corolla_Cross_Exhausts': 'exhaust', '2020_Toyota_Corolla_Cross_UnderCarrier': 'undercarriage',
      '2020_Toyota_Corolla_Cross_BlackTrims': 'trim', '2020_Toyota_Corolla_Cross_Grille1': 'trim', '2020_Toyota_Corolla_Cross_Grille2': 'trim',
      '2020_Toyota_Corolla_Cross_Default_Material': 'trim',
    },
    cockpit: {
      width: 1.83, height: 1.62, cowlZ: -0.58, headerZ: -0.10, cowlY: 1.09,
      seat: seat(0.40, 1.31, 0.18, 0.42, 0.26, 0.35, 0.68, 0.33),
      cockpitArchetype: 'commuter-practical', drivetrainKind: 'hybrid', defaultHex: '#eef1f5', paintFinish: 'pearl',
    },
  },
  {
    id: 'suzuki_swift',
    rawDir: 'suzuki-swift',
    forward: '+z',
    targetLength: 3.84,
    targetTris: 28000,
    maxPaintTris: 15000,
    dropDeepInteriorOnHeavy: true,
    simplifyWheelRims: true,
    forgeSpokedWheels: { design: 'twin5', widthFront: 0.205, widthRear: 0.205, rimRatio: 0.68, dish: 0.020, tireRadius: 0.312 },
    rules: {
      M_2022_Suzuki_Swift_Pearl_Ablaze_Red: 'paint',
      M_2022_Suzuki_Swift_Interior: 'interior',
      M_2022_Suzuki_Swift_SWIFT_ZP_EX_WHEEL_BLACK_MAT: 'tire',
      M_2022_Suzuki_Swift_SWIFT_ZP_EX_WHEEL_CHROME_PLATED_MAT: 'rim',
      M_2022_Suzuki_Swift_SWIFT_ZP_EX_WHEEL_CHROME_MAT: 'rim',
      M_2022_Suzuki_Swift_SWIFT_ZP_EX_WHEEL_BLACKPLASTIC_MAT: 'rim',
      M_2022_Suzuki_Swift_SWIFT_ZP_EX_WHEEL_BREAKS_DRUM_MAT: 'brake_disc',
      M_2022_Suzuki_Swift_SWIFT_ZP_EX_WHEEL_REAR_BREAKS_DRUM_MAT: 'brake_disc',
      M_2022_Suzuki_Swift_SWIFT_ZP_EX_WHEEL_BREAKS_MECH_MAT: 'caliper',
      M_2022_Suzuki_Swift_SWIFT_ZP_EX_PARTS_GLASS_MAT: 'glass',
      M_2022_Suzuki_Swift_SWIFT_Z_EX_LIGHTS_HEADLIGHT_GLASS_MAT: 'glass_clear',
      M_2022_Suzuki_Swift_SWIFT_ZP_EX_LIGHTS_HEADLIGHT_LED_MAT: 'light_head',
      M_2022_Suzuki_Swift_SWIFT_ZP_EX_LIGHTS_HEADLIGHT_HALOGEN_MAT: 'light_head',
      M_2022_Suzuki_Swift_SWIFT_ZP_EX_LILGHTS_HEADLIGHT_SHINEYCHROME_MAT: 'light_head',
      M_2022_Suzuki_Swift_SWIFT_ZP_EX_LIGHTS_HEADLIGHT_CHROME_MAT: 'chrome',
      M_2022_Suzuki_Swift_SWIFT_Z_EX_LIGHTS_HEADLIGHT_CHROME_MAT: 'chrome',
      M_2022_Suzuki_Swift_SWIFT_ZP_EX_LIGHTS_HEADLIGHT_BLACKPLASTIC_MAT: 'trim',
      M_2022_Suzuki_Swift_SWIFT_ZP_EX_LIGHTS_TAILLIGHT_RED_REFLECTORS_MAT: 'light_tail',
      M_2022_Suzuki_Swift_SWIFT_ZP_EX_LIGHTS_TAILLIGHT_READGLASS_MAT: 'light_tail',
      M_2022_Suzuki_Swift_SWIFT_ZP_EX_LIGHTS_TAILLIGHT_READ_GLASS_MAT: 'light_tail',
      M_2022_Suzuki_Swift_SWIFT_ZP_EX_PARTS_BREAKLIGHT_MAT: 'light_tail',
      M_2022_Suzuki_Swift_SWIFT_ZP_EX_LIGHTS_TAILLIGHT_CHROME_MAT: 'chrome',
      M_2022_Suzuki_Swift_SWIFT_ZP_EX_LIGHTS_TAILLIGHT_WHITE_REFLECTORS_MAT: 'light_reverse',
      M_2022_Suzuki_Swift_SWIFT_ZP_EX_LIGHTS_ORRANGE_BULB_MAT: 'light_amber',
      M_2022_Suzuki_Swift_SWIFT_ZP_EX_PARTS_CHROME_MAT: 'chrome',
      M_2022_Suzuki_Swift_SWIFT_ZP_EX_PARTS_REARCHROME_MAT: 'chrome',
      M_2022_Suzuki_Swift_SWIFT_ZP_EX_LIGHTS_ORVM_CHROME_MAT: 'chrome',
      M_2022_Suzuki_Swift_SWIFT_ZP_EX_LOCK_CHROME_MAT: 'chrome',
      M_2022_Suzuki_Swift_SWIFT_ZP_EX_PARTS_MIRROR_MAT: 'chrome',
    },
    cockpit: {
      width: 1.74, height: 1.50, cowlZ: -0.54, headerZ: -0.10, cowlY: 0.98,
      seat: seat(0.38, 1.19, 0.20, 0.41, 0.22, 0.35, 0.63, 0.33),
      cockpitArchetype: 'jdm-sport-analog', drivetrainKind: 'ice', defaultHex: '#e2c41e', paintFinish: 'metallic',
    },
  },

  // ---- AMERICAN CLASSICS, BRASS-ERA & QUIRKY CULT ICONS (3) ----
  {
    id: 'cadillac_deville',
    rawDir: 'cadillac-coupe-deville',
    forward: '+z',
    targetLength: 5.71,
    targetTris: 28000,
    simplifyWheelRims: true,
    forgeSpokedWheels: { design: 'mesh', widthFront: 0.235, widthRear: 0.235, rimRatio: 0.60, dish: 0.032, tireRadius: 0.365 },
    rules: {
      car_colour: 'paint',
      tyre: 'tire', TYRE_SDE: 'tire',
      silver: 'chrome', material_0: 'chrome', logo_c: 'chrome', 'logo_c.001': 'chrome', 'logo_c.002': 'chrome',
      glass: 'glass', trans_glass: 'glass_clear',
      head_light: 'light_head', TAILIGHT: 'light_tail',
      cloth: 'interior', plate: 'trim',
    },
    nodeRules: [
      { match: /-spin$/i, matMatch: /^silver$/, slot: 'rim', markWheel: true },
      { match: /-spin$/i, matMatch: /^(?:tyre|TYRE_SDE)$/, slot: 'tire', markWheel: true },
    ],
    cockpit: {
      width: 2.03, height: 1.38, cowlZ: -0.52, headerZ: 0.00, cowlY: 0.94,
      seat: seat(0.45, 1.11, 0.30, 0.42, 0.22, 0.40, 0.65, 0.32),
      cockpitArchetype: 'muscle-retro-chrome', drivetrainKind: 'ice', defaultHex: '#203b54', paintFinish: 'metallic',
    },
  },
  {
    id: 'ford_model_t',
    rawDir: 'ford-model-t',
    forward: '+z',
    targetLength: 3.40,
    targetTris: 22000,
    skipNodePatterns: [/^Text\.001/i, /^Cylinder\.002_/i],
    rules: {
      body_1: 'paint',
      wheel: 'tire',
      metal: 'chrome', black_metal: 'trim', Grille: 'chrome',
      glass: 'glass', Headlight_glass: 'light_head', tail_light: 'light_tail',
      interior: 'interior',
    },
    nodeRules: [
      { match: /^Torus_/i, slot: 'interior' },
      { match: /^Cylinder\.0(?:04|14|15|16)_metal_/i, slot: 'rim', markWheel: true },
      { match: /^Cylinder\.0(?:04|14|15|16)_wheel_/i, slot: 'tire', markWheel: true },
    ],
    cockpit: {
      width: 1.56, height: 1.84, cowlZ: -0.44, headerZ: -0.06, cowlY: 1.24,
      seat: seat(0.35, 1.50, 0.22, 0.40, 0.28, 0.36, 0.65, 0.36),
      cockpitArchetype: 'classic-gt-wood', drivetrainKind: 'ice', defaultHex: '#17191d', paintFinish: 'solid',
    },
  },
  {
    id: 'lada_2107',
    rawDir: 'lada-2107',
    forward: '-z',
    targetLength: 4.145,
    targetTris: 28000,
    simplifyWheelRims: true,
    splitTireFromRimRatio: 0.64,
    rules: {
      BaseColorCuzov: 'paint',
      rezina: 'trim', Wheel: 'rim',
      hrom: 'chrome', material_13: 'chrome',
      steclo: 'glass', material: 'glass_clear',
      Fari: 'light_head', svet: 'light_head',
      stopari: 'light_tail', material_14: 'light_tail',
      povorotniki: 'light_amber', indicator: 'light_amber',
      plastik: 'trim', obshivka: 'interior',
    },
    nodeRules: [
      { match: /^Wheel/i, matMatch: /^(?:Wheel|hrom|plastik|rezina)$/, slot: 'rim', markWheel: true },
    ],
    cockpit: {
      width: 1.62, height: 1.44, cowlZ: -0.50, headerZ: -0.04, cowlY: 0.94,
      seat: seat(0.36, 1.14, 0.24, 0.41, 0.22, 0.38, 0.64, 0.33),
      cockpitArchetype: 'kei-pickup-util', drivetrainKind: 'ice', defaultHex: '#c8d0d8', paintFinish: 'solid',
    },
  },
]

async function main() {
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({
      'meshopt.decoder': MeshoptDecoder,
      'meshopt.encoder': MeshoptEncoder,
      'draco3d.decoder': await draco3d.createDecoderModule(),
    })

  const args = process.argv.slice(2)
  if (args[0] === '--inspect') {
    await inspectRawModels(io, args.slice(1))
    return
  }

  const selected = args.length ? WAVE3C_CARS.filter((c) => args.includes(c.id)) : WAVE3C_CARS
  if (!selected.length) {
    console.log('No Wave 3C cars configured yet. Run with --inspect <rawDir...> once Batch 4 drops!')
    return
  }

  const results = []
  for (const job of selected) {
    const dir = join(RAW_ROOT, job.rawDir)
    const files = existsSync(dir) ? readdirSync(dir) : []
    const f = files.find((x) => x.endsWith('.glb')) || files.find((x) => x.endsWith('.gltf'))
    if (!f) {
      console.error(`MISSING RAW MODEL: ${dir}`)
      continue
    }
    const input = join(dir, f)
    const srcDoc = await io.read(input)
    const outDoc = buildCleanNormalizedDoc(srcDoc, job)
    await outDoc.transform(dedup(), prune({ keepAttributes: true }))

    let curTris = countTris(outDoc)
    const targetTris = job.targetTris ?? 32000
    if (curTris > targetTris || (job.maxPaintTris && curTris > job.maxPaintTris)) {
      await simplifyProtected(outDoc, job, targetTris, 0.015)
      curTris = countTris(outDoc)
    }

    await outDoc.transform(
      quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12 }),
      meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
    )

    const outDir = join(OUT_ROOT, job.id)
    mkdirSync(outDir, { recursive: true })
    const extPath = join(outDir, 'exterior.glb')
    await io.write(extPath, outDoc)
    let kb = +(statSync(extPath).size / 1024).toFixed(1)

    const maxKB = job.maxExteriorKB ?? 490
    if (kb > maxKB) {
      const retryDoc = buildCleanNormalizedDoc(srcDoc, job)
      await retryDoc.transform(dedup(), prune({ keepAttributes: true }))
      const tightTarget = Math.max(11000, Math.round(curTris * (340 / kb)))
      const tightPaint = Math.min(job.maxPaintTris ?? 16000, Math.max(8500, Math.round(14000 * (420 / kb))))
      await simplifyProtected(retryDoc, { ...job, simplifyWheelRims: true }, tightTarget, 0.045, tightPaint)
      await retryDoc.transform(
        quantize({ quantizePosition: 13, quantizeNormal: 10, quantizeTexcoord: 12 }),
        meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
      )
      await io.write(extPath, retryDoc)
      kb = +(statSync(extPath).size / 1024).toFixed(1)
    }

    // Forge matching bespoke 3D cockpit.glb (keepAttributes: true preserves live screen UVs!)
    const { rootNodes, materialOverrides } = buildCockpitScene(job.cockpit)
    const packed = packGlb(rootNodes, materialOverrides)
    const cpDoc = await io.readBinary(new Uint8Array(packed.glb))
    await cpDoc.transform(
      dedup(),
      prune({ keepAttributes: true }),
      quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 12 }),
      meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
    )
    await io.write(join(outDir, 'cockpit.glb'), cpDoc)

    // Run immediate automated QA gate!
    const qa = await auditBuiltCar(io, job.id)
    const status = qa.issues.length ? `WARN [${qa.issues.join(', ')}]` : 'PASS'
    console.log(
      `[${status}] ${job.id.padEnd(18)} ext:${String(qa.extKB).padStart(5)} KB + cp:${String(qa.cpKB).padStart(4)} KB = ${String(qa.totKB).padStart(5)} KB | dim:${qa.dims.join('x').padEnd(14)} y0:${qa.yMin} | drift:${qa.maxDrift}m paint:${qa.paintTris} flip:${qa.flipPct}%`,
    )
    results.push(qa)
  }

  const bad = results.filter((r) => r.issues.length)
  console.log(`\nWave 3C built ${results.length} cars. Max combined: ${Math.max(...results.map((r) => r.totKB), 0)} KB. Issues: ${bad.length}`)
  if (bad.length) process.exitCode = 1
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
