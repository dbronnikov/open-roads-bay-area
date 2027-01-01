// Dedicated Wave 2B Car Forge & QA Driver (`@wave2-builder` owned).
// Processes verified CC-BY-4.0 / CC0 Batch 3 raw models from `data/raw-cars/<rawDir>/`
// into normalized, hub-centered, pre-steer-straightened, crease-normal-clean Meshopt GLBs
// under `public/models/cars/<id>/{exterior,cockpit}.glb` (strictly <= 600 KB combined!).
//
// Usage:
//   Inspect new Batch 3 raw models:
//     node scripts/car-forge/build-wave2b.mjs --inspect <rawDir1> [rawDir2...]
//   Build all (or selected) Wave 2B cars + run automated wheel/normal/budget QA:
//     node scripts/car-forge/build-wave2b.mjs [carId...]

import { existsSync, mkdirSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { packGlb } from './glb-writer.mjs'
import { buildCockpitScene } from './cockpit-builder.mjs'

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
// Handles rotations, non-uniform scaling, AND negative-determinant mirrored panels cleanly!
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

  // rotPt rotates around Y: [x*c + z*s, y, -x*s + z*c]
  // Maps forward axis -> -Z:
  //   -z -> 0°, +z -> 180°, +x -> +90° (rz = -x), -x -> -90° (rz = +x)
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
  const maxHubY = job.maxHubY ?? 1.05
  for (const t of allTris) {
    if (Math.abs(t.cx) < 0.24 || Math.abs(t.cz) < halfLen * 0.20 || t.cy > maxHubY) continue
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

    const cluster = src.filter((t) => Math.hypot(t.cx - hx0, t.cz - hz0) <= 0.56 && t.cy <= yFloor + maxHubY)
    let mnX = Infinity, mxX = -Infinity, mnY = Infinity, mxY = -Infinity, mnZ = Infinity, mxZ = -Infinity
    for (const t of cluster) {
      for (const p of [t.p0, t.p1, t.p2]) {
        if (p[0] < mnX) mnX = p[0]; if (p[0] > mxX) mxX = p[0]
        if (p[1] < mnY) mnY = p[1]; if (p[1] > mxY) mxY = p[1]
        if (p[2] < mnZ) mnZ = p[2]; if (p[2] > mxZ) mxZ = p[2]
      }
    }
    const D = Math.min(1.06, Math.max(0.40, mxY - mnY))
    hubs[q] = { cx: (mnX + mxX) * 0.5, cy: mnY + D * 0.5, cz: (mnZ + mxZ) * 0.5, minX: mnX, maxX: mxX, minY: mnY, D, R: D * 0.5, src }
  }

  // Cross-check tire diameters across all 4 corners to clamp stray rubber/trim outliers
  const validDs = QUADS.map((q) => hubs[q]?.D).filter((d) => d && d >= 0.40 && d <= 1.06)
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

  // PASS 3: Strict tight-sphere routing into body_shell, wheel_fl..rr, caliper_fl..rr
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
      if (finalSlot === 'tire') finalSlot = 'trim'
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

  // PASS 3B: Optional clean clone of dead-straight rear wheels onto front hubs
  // (Eliminates any pre-steered front spoke/caliper asymmetry or stray spoke residue on body_shell!)
  if (job.cloneRearWheelsToFront && hubs.fl && hubs.fr && hubs.rl && hubs.rr) {
    // 1. Purge any stray rim/tire/brake_disc/caliper triangles left near front hubs on body_shell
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
    // 2. Clone wheel_rl -> wheel_fl & wheel_rr -> wheel_fr (plus calipers) centered cleanly on front hubs
    const pairs = [
      ['rl', 'fl'],
      ['rr', 'fr'],
    ]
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
    // Now demote any remaining non-wheel body_shell|rim triangles to trim (after purging front-hub rim residue!)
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
  const protectWheelRim = job.protectWheelRimForce || (!job.simplifyWheelRims && wheelRimTris <= 16000)
  for (const m of doc.getRoot().listMeshes()) {
    const isWheelMesh = /^wheel_/.test(m.getName())
    for (const p of [...m.listPrimitives()]) {
      const nm = p.getMaterial()?.getName() || ''
      if (nm === 'paint' || nm === 'paint_secondary' || nm === 'glass' || (protectWheelRim && isWheelMesh && nm === 'rim')) {
        m.removePrimitive(p)
        saved.push([m, p, nm])
        if (nm === 'paint') paintTris += (p.getIndices()?.getCount() || 0) / 3
      }
    }
  }

  const restTris = countTris(doc)
  const restBudget = Math.max(4500, targetTris - Math.min(paintTris, maxPaintOverride ?? job.maxPaintTris ?? 20000))
  if (restTris > restBudget) {
    const restPrims = []
    for (const m of doc.getRoot().listMeshes()) {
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
        const pRatio = Math.max(0.16, cap / pTris)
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

// Built-in ruthless post-build QA check for every forged Wave 2B car!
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
  const wheels = {}
  let paintTris = 0, flipped = 0, sharp = 0
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh(); if (!mesh) continue
    const nm = node.getName(), wm = node.getWorldMatrix()
    if (/^wheel_(fl|fr|rl|rr)$/.test(nm)) {
      let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9], tmp = [0, 0, 0]
      for (const p of mesh.listPrimitives()) {
        const pos = p.getAttribute('POSITION')
        for (let i = 0; i < pos.getCount(); i++) {
          pos.getElement(i, tmp); const [x, y, z] = xf(wm, tmp)
          if (x < mn[0]) mn[0] = x; if (y < mn[1]) mn[1] = y; if (z < mn[2]) mn[2] = z
          if (x > mx[0]) mx[0] = x; if (y > mx[1]) mx[1] = y; if (z > mx[2]) mx[2] = z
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
  for (const k of ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr']) {
    const w = wheels[k]
    if (!w) { issues.push(`MISS:${k}`); continue }
    if (w.sz[0] > 0.50) issues.push(`WIDE(${w.sz[0]}):${k}`)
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

// Fast raw model inspector for newly dropped Batch 3 models (`--inspect slug1 slug2...`)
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
    for (const [k, v] of [...matMap.entries()].sort((a, b) => b[1].tris - a[1].tris).slice(0, 18)) {
      const msz = v.mx.map((x, i) => +(x - v.mn[i]).toFixed(2))
      console.log(`  ${k.padEnd(28)} -> ${v.slot.padEnd(12)} tris=${String(v.tris).padStart(6)} base=${JSON.stringify(v.base)} sz=${msz.join('x')} z=[${v.mn[2].toFixed(1)},${v.mx[2].toFixed(1)}]`)
    }
  }
}

const seat = (left, height, aft, reach, drop, diameter, cluster, tilt) =>
  ({ left, height, aft, reach, drop, diameter, cluster, tilt })

// =========================================================================
// WAVE 2B CAR BUILD BLUEPRINTS — 30 VERIFIED CC-BY-4.0 BATCH 3 ICONS
// =========================================================================
export const WAVE2B_CARS = [
  // ---- EURO ICONS, SPORTS, WAGONS & RALLY (10) ----
  {
    id: 'e30_m3',
    rawDir: 'bmw-e30-m3',
    forward: '+z',
    targetLength: 4.35,
    targetTris: 28000,
    maxPaintTris: 18000,
    simplifyWheelRims: true,
    dropDeepInteriorOnHeavy: true,
    skipNodePatterns: [/^(?:bmx_|bag|mirror int\._tree|hamut)/i],
    skipMaterials: ['tyre', 'chrome.001', 'black_body', 'gear', 'black', 'seat', 'handle_grip', 'brake_Wire', 'stand', 'tree', 'tree_rope', 'hamut', '.004', '.008', 'bbs_tex'],
    rules: {
      body_paint: 'paint', wing_paint: 'paint', bonnet_paint: 'paint',
      tire: 'tire', disk: 'rim', disk_paint: 'rim', 'disk_paint.004': 'rim', material_45: 'rim',
      disk_brake: 'brake_disc', disk_brake_tr: 'brake_disc',
      '.001': 'glass', alum: 'chrome', alum_logo: 'chrome', 'Material.013': 'chrome', 'Material.026': 'exhaust',
      'Material.001': 'light_head', 'Material.017': 'light_head', 'Material.014': 'light_tail',
      'Material.015': 'light_amber', 'Material.011': 'light_reverse',
      plastic: 'trim', focus: 'trim', 'Material.003': 'trim', 'number_texture.001': 'trim', texture_logo: 'chrome', '.009': 'trim',
    },
    splitLightsByZ: ['light_head'],
    cockpit: {
      width: 1.68, height: 1.37, cowlZ: -0.50, headerZ: -0.06, cowlY: 0.90,
      seat: seat(0.35, 1.07, 0.24, 0.42, 0.22, 0.36, 0.64, 0.32),
      cockpitArchetype: 'jdm-80s-analog', drivetrainKind: 'ice', defaultHex: '#c81c22', paintFinish: 'solid',
    },
  },
  {
    id: 'e36_m3',
    rawDir: 'bmw-e36-m3',
    forward: '+z',
    targetLength: 4.43,
    targetTris: 30000,
    skipMaterials: ['Scene'],
    rules: {
      CarPaint: 'paint',
      'Tire.001': 'tire', 'MainColor.001': 'rim', 'SeconadryColor.001': 'rim', 'Textures.001': 'brake_disc',
      Windows: 'glass', Mirror: 'chrome', Exhaust: 'exhaust',
      HeadLights: 'light_head', Light: 'light_head', RearLights: 'light_tail',
      Plastic: 'trim', Cover: 'trim', LicencePlate: 'trim',
    },
    cockpit: {
      width: 1.71, height: 1.34, cowlZ: -0.52, headerZ: -0.06, cowlY: 0.89,
      seat: seat(0.36, 1.06, 0.24, 0.42, 0.22, 0.36, 0.64, 0.32),
      cockpitArchetype: 'euro-driver-cockpit', drivetrainKind: 'ice', defaultHex: '#1b6dc1', paintFinish: 'metallic',
    },
  },
  {
    id: 'm4_csl',
    rawDir: 'bmw-m4-csl',
    forward: '+z',
    targetLength: 4.79,
    targetTris: 30000,
    maxPaintTris: 18000,
    simplifyWheelRims: true,
    dropDeepInteriorOnHeavy: true,
    skipNodePatterns: [/engine|strutbrace|bumperbar|reinforcement|diff_|unused|heatshield|radsupport|intercooler|radiator/i],
    skipMaterials: ['M4xNME_EngineB', 'M4xNME_mechanical', 'M4xNME_Buttons', 'M4xNME_Buttons2', 'M4xNME_Buttons.005', 'M4xNME_Buttons2.001', 'M4xNME_stitch', 'M4xNME_stitch.001', 'M4xNME_hud2.003', 'M4xNME_net'],
    rules: {
      M4xNME_Paint: 'paint', 'M4xNME_Paint2.002': 'paint_secondary', M4xNME_Paint2: 'paint_secondary',
      'Scene_-_Root.002': 'tire', M4xNME_silver: 'rim', 'M4xNME_silver.001': 'chrome',
      'amdb11_caliper.002': 'caliper', 'amdb11_brake.002': 'brake_disc', 'amdb11_misc_chrome.002': 'rim', 'amdb11_misc.002': 'trim',
      'M4xNME_Carbon1.001': 'carbon', 'M4xNME_Carbon1.002': 'carbon', M4xNME_Carbon1: 'carbon', 'M4xNME_Carbon1.004': 'carbon',
      M4xNME_GlassClear: 'glass', 'M4xNME_GlassClear.005': 'light_tail', 'M4xNME_GlassClear.004': 'trim',
      M4xNME_Lights: 'light_head', M4xNME_runningY: 'light_amber', M4xNME_highbeam: 'light_head',
      'M4xNME_taillight_top.001': 'light_tail', 'M4xNME_brake.002': 'light_tail', 'M4xNME_LS8.001': 'light_tail', M4xNME_fogred: 'light_tail', M4xNME_brake: 'light_tail',
      M4xNME_Badge: 'chrome', M4xNME_badge_csl: 'chrome',
      M4xNME_Black: 'trim', 'M4xNME_Black.002': 'trim', M4xNME_Blackint: 'trim',
    },
    nodeRules: [
      { match: /exhaust/i, slot: 'exhaust' },
      { match: /wheels_enkei/i, slot: 'rim', markWheel: true },
    ],
    bodyRimToTrim: true,
    cockpit: {
      width: 1.89, height: 1.39, cowlZ: -0.56, headerZ: -0.06, cowlY: 0.92,
      seat: seat(0.40, 1.07, 0.25, 0.42, 0.22, 0.35, 0.64, 0.32),
      cockpitArchetype: 'supercar-f1-tft', drivetrainKind: 'ice', defaultHex: '#7d8388', paintFinish: 'matte',
    },
  },
  {
    id: 'merc_300sl',
    rawDir: 'mercedes-300sl',
    forward: '+z',
    targetLength: 4.52,
    targetTris: 28000,
    rules: {
      main_color: 'paint',
      chrome: 'chrome', 'mid-chrome': 'rim', tire: 'tire', black: 'trim',
      'Material.004': 'glass', Material: 'light_head', 'Material.003': 'light_amber', 'Material.005': 'light_amber',
      'Material.006': 'light_tail', 'Material.007': 'exhaust', 'Material.001': 'chrome', 'Material.002': 'trim', material: 'trim',
    },
    cockpit: {
      width: 1.79, height: 1.30, cowlZ: -0.42, headerZ: 0.04, cowlY: 0.87,
      seat: seat(0.36, 1.03, 0.34, 0.41, 0.21, 0.38, 0.64, 0.30),
      cockpitArchetype: 'classic-gt-wood', drivetrainKind: 'ice', defaultHex: '#cfd4d8', paintFinish: 'metallic',
    },
  },
  {
    id: 'amg_gt',
    rawDir: 'mercedes-amg-gt',
    yawDeg: 257,
    targetLength: 4.55,
    targetTris: 30000,
    maxPaintTris: 18000,
    dropDeepInteriorOnHeavy: true,
    cloneRearWheelsToFront: true,
    clipWheelXToTire: true,
    includeWheelChrome: true,
    skipMaterials: ['Material.035'],
    rules: {
      'Material.001': 'paint',
      'Material.023': 'tire', 'Material.009': 'rim', 'Material.008': 'rim', 'Material.012': 'caliper',
      Material: 'glass',
      'Material.019': 'light_head', 'Material.027': 'light_head', 'Material.026': 'light_head', 'Material.016': 'light_head',
      'Material.014': 'light_tail', 'Material.034': 'light_tail', 'Material.013': 'light_tail',
      'Material.028': 'chrome', 'Material.015': 'exhaust', 'Material.018': 'chrome', 'Material.021': 'chrome', 'Material.022': 'chrome',
      'Material.004': 'interior', 'Material.032': 'interior',
      'Material.006': 'trim', 'Material.005': 'trim', 'Material.020': 'trim', 'Material.003': 'trim', 'Material.033': 'trim',
    },
    bodyRimToTrim: true,
    cockpit: {
      width: 1.94, height: 1.29, cowlZ: -0.44, headerZ: 0.06, cowlY: 0.87,
      seat: seat(0.41, 1.01, 0.38, 0.42, 0.21, 0.35, 0.64, 0.30),
      cockpitArchetype: 'supercar-f1-tft', drivetrainKind: 'ice', defaultHex: '#20b5a4', paintFinish: 'metallic',
    },
  },
  {
    id: 'giulia_sprint',
    rawDir: 'alfa-romeo-giulia-sprint',
    forward: '+z',
    targetLength: 4.08,
    targetTris: 26000,
    splitTireFromRimRatio: 0.64,
    skipNodePatterns: [/^(?:Cube\.0(?:14|15|16|17|18|19|20)|Plane\.00[45]|Cylinder\.002|Circle\.0(?:08|09|10|11))/i],
    rules: {
      body: 'paint', tire: 'rim', chrome: 'chrome', glass: 'glass', interior: 'interior', misc: 'trim',
    },
    cockpit: {
      width: 1.58, height: 1.31, cowlZ: -0.46, headerZ: -0.02, cowlY: 0.88,
      seat: seat(0.34, 1.04, 0.24, 0.41, 0.21, 0.37, 0.63, 0.30),
      cockpitArchetype: 'classic-gt-wood', drivetrainKind: 'ice', defaultHex: '#c81c22', paintFinish: 'solid',
    },
  },
  {
    id: 'lotus_elise',
    rawDir: 'lotus-elise',
    forward: '-z',
    targetLength: 3.79,
    targetTris: 30000,
    maxPaintTris: 18000,
    simplifyWheelRims: true,
    dropDeepInteriorOnHeavy: true,
    skipNodePatterns: [/Layer11_/i],
    skipMaterialPatterns: [/^NANA-/i],
    skipMaterials: ['material', 'SHADE'],
    rules: {
      'CAR.carros': 'paint',
      'CAR.black': 'trim', 'CAR.chrome': 'chrome', 'CAR.gris': 'interior',
      'CAR.verre': 'glass', 'CAR.mirroir': 'chrome', 'CAR.logo': 'chrome', 'CAR.ecusson': 'chrome', 'CAR.plaque': 'trim',
      'CAR.lamp-avant-milieu': 'light_head', 'CAR.lamp-avant-bas': 'light_head', 'CAR.lamp-avant-haut': 'light_head',
      'CAR.lamp-arr-rouge': 'light_tail', 'CAR.lamp-arr-bas': 'light_tail', 'CAR.feu': 'light_tail',
      'CAR.lamp-arr-orange': 'light_amber', 'CAR.feu-2': 'light_amber',
    },
    nodeRules: [
      { match: /Layer(?:2|16|17|18)_CAR\.black/i, slot: 'tire', markWheel: true },
      { match: /Layer(?:2|16|17|18)_CAR\.(?:chrome|logo)/i, slot: 'rim', markWheel: true },
    ],
    cockpit: {
      width: 1.72, height: 1.12, cowlZ: -0.48, headerZ: 0.00, cowlY: 0.78,
      seat: seat(0.36, 0.90, 0.28, 0.40, 0.19, 0.33, 0.60, 0.28),
      cockpitArchetype: 'ferrari-f40-carbon', drivetrainKind: 'ice', defaultHex: '#f5be18', paintFinish: 'metallic',
    },
  },
  {
    id: 'delta_integrale',
    rawDir: 'lancia-delta-integrale',
    forward: '+z',
    targetLength: 3.90,
    targetTris: 30000,
    maxPaintTris: 18000,
    simplifyWheelRims: true,
    skipMaterials: ['Red_Suns', 'Legion', 'Legend', 'Alpha_mask', 'Cube'],
    rules: {
      Paint: 'paint',
      Tire: 'tire', material: 'rim', rim_2: 'rim',
      Chrome_Detail: 'chrome', detail_1: 'trim', Black: 'trim', glass: 'glass',
      Light: 'light_head', LightBump: 'glass_clear',
      Light_Rear: 'light_tail', LightBump_rear: 'light_tail',
      Logo: 'chrome', Number: 'trim', Shield_2: 'chrome',
    },
    nodeRules: [
      { match: /^Exhaust_/i, slot: 'exhaust' },
      { match: /^Light glass\.002/i, slot: 'light_head' },
      { match: /^Light Glass Bump\.002/i, slot: 'glass_clear' },
    ],
    splitLightsByZ: ['light_head'],
    cockpit: {
      width: 1.77, height: 1.37, cowlZ: -0.48, headerZ: -0.06, cowlY: 0.91,
      seat: seat(0.36, 1.07, 0.22, 0.42, 0.22, 0.36, 0.64, 0.32),
      cockpitArchetype: 'jdm-80s-analog', drivetrainKind: 'ice', defaultHex: '#d61c22', paintFinish: 'solid',
    },
  },
  {
    id: 'audi_tt',
    rawDir: 'audi-tt',
    forward: '+z',
    targetLength: 4.18,
    targetTris: 28000,
    rules: {
      varnish: 'paint',
      wheel_rubber: 'tire', brakes: 'caliper',
      glass: 'glass', chrome: 'chrome', metal: 'chrome', metal_dark: 'trim', black_plastic: 'trim',
      front_lamps: 'light_head', brakelights_red: 'light_tail', blinker_lamps: 'light_amber', rearlights_white: 'light_reverse',
      sits_leather: 'interior', panel: 'interior', interior: 'interior', mirror_left: 'chrome',
    },
    nodeRules: [
      { match: /_wheel_(?:metal|chrome)/i, slot: 'rim', markWheel: true },
      { match: /_wheel_metal_dark/i, slot: 'brake_disc', markWheel: true },
    ],
    cockpit: {
      width: 1.83, height: 1.35, cowlZ: -0.52, headerZ: -0.06, cowlY: 0.89,
      seat: seat(0.38, 1.05, 0.24, 0.42, 0.22, 0.35, 0.63, 0.32),
      cockpitArchetype: 'euro-driver-cockpit', drivetrainKind: 'ice', defaultHex: '#d41d24', paintFinish: 'metallic',
    },
  },
  {
    id: 'volvo_v60',
    rawDir: 'volvo-v60-polestar',
    forward: '-z',
    targetLength: 4.64,
    targetTris: 26000,
    rules: {
      body_paint: 'paint',
      wheel_tire: 'tire', wheel_disk: 'rim', wheel_black: 'rim', wheel_metal: 'rim',
      disk_brake: 'brake_disc', 'disk_brake_tr.': 'brake_disc',
      win_glass: 'glass', body_chrome: 'chrome', headlight_chrome: 'chrome', mirror: 'chrome',
      hl_front: 'light_head', headlight_dso: 'light_head', headlight_backglass: 'light_tail',
      headlight_signalglass: 'light_amber', hl_goback: 'light_reverse',
      body_black: 'trim', body_focus: 'trim', body_plastic: 'trim', win_frame: 'trim', body_door_fr: 'trim',
      frame_tex: 'trim', plate_tex: 'trim', 'volvo_logo.tex': 'chrome',
    },
    cockpit: {
      width: 1.86, height: 1.48, cowlZ: -0.54, headerZ: -0.08, cowlY: 0.97,
      seat: seat(0.40, 1.15, 0.24, 0.43, 0.23, 0.36, 0.65, 0.33),
      cockpitArchetype: 'euro-driver-cockpit', drivetrainKind: 'ice', defaultHex: '#0093d0', paintFinish: 'solid',
    },
  },

  // ---- JDM / TOUGE (4) ----
  {
    id: 'silvia_s13',
    rawDir: 'nissan-silvia-s13',
    forward: '+z',
    targetLength: 4.47,
    targetTris: 26000,
    rules: {
      CarPaint: 'paint', CarPaint2: 'paint_secondary',
      Tyre: 'tire', Rims: 'rim', 'Rims.001': 'rim', 'RimsDark.001': 'rim', 'Lugs.001': 'rim',
      DOut: 'brake_disc', DBlackIn: 'brake_disc', Dblack: 'brake_disc', Caliper: 'caliper',
      Windows: 'glass', Chrome: 'chrome', ChromeRough: 'chrome', ChromeRough2: 'chrome', Mirror: 'chrome',
      HeadIns2: 'light_head', HeadlightInside: 'light_head', HeadInsi: 'light_head', HeadAlpha1: 'glass_clear', HeadAlpha3: 'glass_clear',
      Taillight: 'light_tail', TailAlpha: 'light_tail', FrontIndi2: 'light_amber',
      material: 'exhaust', ExhD: 'exhaust', UnderBody: 'undercarriage',
      Plastic: 'trim', 'Plastic.002': 'trim', PlasticRough: 'trim', PlasticShiny: 'trim', DarkPlastic: 'trim', Grill: 'trim', Plate: 'trim', Plateb: 'trim',
    },
    cockpit: {
      width: 1.69, height: 1.29, cowlZ: -0.50, headerZ: -0.04, cowlY: 0.87,
      seat: seat(0.36, 1.03, 0.24, 0.42, 0.21, 0.36, 0.64, 0.31),
      cockpitArchetype: 'jdm-80s-analog', drivetrainKind: 'ice', defaultHex: '#63907a', paintFinish: 'metallic',
    },
  },
  {
    id: 'silvia_s14',
    rawDir: 'nissan-silvia-s14',
    forward: '+z',
    targetLength: 4.52,
    targetTris: 22000,
    rules: {
      'Material.003': 'paint',
      'Material.021': 'tire', 'Material.022': 'rim', 'Material.015': 'brake_disc',
      'Material.006': 'glass', 'Material.007': 'glass_clear',
      'Material.009': 'light_head', 'Material.010': 'light_tail', 'Material.011': 'light_amber',
      'Material.008': 'chrome', 'Material.017': 'chrome', 'Material.020': 'chrome', 'Material.026': 'chrome',
      'Material.002': 'trim', 'Material.004': 'trim', 'Material.005': 'trim', 'Material.012': 'trim',
    },
    splitLightsByZ: ['light_head'],
    cockpit: {
      width: 1.73, height: 1.30, cowlZ: -0.50, headerZ: -0.04, cowlY: 0.87,
      seat: seat(0.36, 1.03, 0.24, 0.42, 0.21, 0.36, 0.64, 0.31),
      cockpitArchetype: 'jdm-80s-analog', drivetrainKind: 'ice', defaultHex: '#7c1a2e', paintFinish: 'pearl',
    },
  },
  {
    id: 'silvia_s15',
    rawDir: 'nissan-silvia-s15',
    forward: '+z',
    targetLength: 4.45,
    targetTris: 30000,
    maxPaintTris: 18000,
    simplifyWheelRims: true,
    dropDeepInteriorOnHeavy: true,
    skipMaterials: ['S15_ST_RS', 'seat2', 'LEATHERS13TSSTER', 'AE86_CUSHIONSS13TB', 'S13TB_ROLLCAGETBS', 'seatacc1', 'seatcen', 'seatcarb1', 'seatacc2', 'strap', 'strap2', 'straplogo', 'SketchUV_Texture', 'splogo1'],
    rules: {
      BODY1: 'paint',
      generic_tyre1: 'tire', generic_tread1: 'tire',
      wheel_1: 'rim', ln_1: 'rim', center_1: 'rim', center_2: 'rim', wheel_bl: 'rim', logo_1: 'rim', logo_2: 'rim',
      rotor_face2: 'brake_disc', rotor_face2_1: 'brake_disc', calip: 'caliper', caliper_5: 'caliper',
      window: 'glass', glass_bl: 'trim',
      hlgl: 'glass_clear', hlmat: 'light_head', hlmat1: 'light_head', material_42: 'light_head',
      tlgl: 'light_tail', material_36: 'light_tail', revgl: 'light_tail', material_37: 'light_reverse', signal: 'light_amber',
      exh1: 'exhaust', exh2: 'exhaust', burnt: 'exhaust',
      material_13: 'carbon', material_33: 'chrome', bar_1: 'chrome',
      FrontColor: 'trim', material_8: 'trim', exh4: 'trim', trimbl: 'trim', auto: 'trim', diff: 'trim', diff_sup: 'trim',
    },
    cockpit: {
      width: 1.70, height: 1.28, cowlZ: -0.50, headerZ: -0.04, cowlY: 0.87,
      seat: seat(0.36, 1.02, 0.25, 0.42, 0.21, 0.35, 0.64, 0.31),
      cockpitArchetype: 'jdm-80s-analog', drivetrainKind: 'ice', defaultHex: '#1859b8', paintFinish: 'metallic',
    },
  },
  {
    id: 'rx7_fc',
    rawDir: 'mazda-rx7-fc3s',
    forward: '+z',
    targetLength: 4.31,
    targetTris: 28000,
    simplifyWheelRims: true,
    skipMaterials: ['text_color', 'daf4n1234n', 'list', 'texture'],
    rules: {
      body: 'paint', mirror_paint: 'paint',
      'chrome.005': 'rim', 'chrome.004': 'rim',
      'Material.043': 'brake_disc', 'Material.042': 'caliper', 'Material.006': 'caliper',
      body_glass: 'glass', light_glass: 'glass_clear', back_light_signal_glass: 'light_tail',
      bumper_light: 'light_head', 'light_chrome.003': 'light_head',
      back_light: 'light_tail', back_light_chrome: 'chrome', back_light_signal: 'light_amber', signal_light: 'light_amber', back_light_goback: 'light_reverse',
      exhaust_chrome: 'exhaust', chrome: 'chrome', mirror: 'chrome', 'mirror_int.': 'chrome',
      body_plastic: 'trim', 'wiper.rubber': 'trim', focus: 'trim', mirror_plastic: 'trim', back_light_plastic: 'trim', body_farme_glass: 'trim', numberplate: 'trim',
    },
    nodeRules: [
      { match: /^wheel\./i, matMatch: /^body_plastic$/i, slot: 'tire', markWheel: true },
      { match: /^wheel\./i, matMatch: /^wiper\.rubber$/i, slot: 'rim', markWheel: true },
      { match: /^wheel\./i, matMatch: /^chrome\./i, slot: 'rim', markWheel: true },
    ],
    cockpit: {
      width: 1.69, height: 1.27, cowlZ: -0.48, headerZ: -0.02, cowlY: 0.86,
      seat: seat(0.36, 1.01, 0.26, 0.42, 0.21, 0.36, 0.64, 0.31),
      cockpitArchetype: 'jdm-80s-analog', drivetrainKind: 'ice', defaultHex: '#f1f3f5', paintFinish: 'solid',
    },
  },

  // ---- SUPERCARS & EV HYPERCAR (6) ----
  {
    id: 'tesla_roadster',
    rawDir: 'tesla-roadster-2020',
    forward: '+z',
    targetLength: 4.55,
    targetTris: 26000,
    maxPaintTris: 14000,
    maxExteriorKB: 450,
    simplifyWheelRims: true,
    dropDeepInteriorOnHeavy: true,
    skipMaterials: ['seats', 'interior', 'licence_plate_light'],
    rules: {
      car_main_paint: 'paint',
      Rims: 'rim', Thread: 'tire', Sidewall: 'tire', Brake_Disc: 'brake_disc', calipers: 'caliper',
      carbon_fibre: 'carbon',
      Glass_mid_tint: 'glass', Glass_Tint_max: 'glass', Glass_Clear: 'glass_clear',
      headlights_AHO: 'light_head', headlights_main: 'light_head',
      Glass_rear_lights_main: 'light_tail', Glass_rear_lights_DHO: 'light_tail', ior_1: 'light_tail',
      Glass_Amber: 'light_amber', indicator_left: 'light_amber',
      chrome: 'chrome', mirror: 'chrome', 'Metal_-_Black_rough': 'trim', non_lustrous_metal: 'trim', grill: 'trim',
    },
    cockpit: {
      width: 1.98, height: 1.18, cowlZ: -0.58, headerZ: -0.02, cowlY: 0.82,
      seat: seat(0.42, 0.94, 0.30, 0.42, 0.20, 0.34, 0.64, 0.29),
      cockpitArchetype: 'tesla-minimalist', drivetrainKind: 'ev', defaultHex: '#c41820', paintFinish: 'metallic',
    },
  },
  {
    id: 'ferrari_488',
    rawDir: 'ferrari-488-pista',
    forward: '+x',
    targetLength: 4.60,
    targetTris: 30000,
    maxPaintTris: 18000,
    dropDeepInteriorOnHeavy: true,
    skipMaterials: ['Volk', 'sasasa', 'CUERO_NEGRO', 'Material.007', 'Material.005'],
    rules: {
      GREEN_car_paint: 'paint', Coloured: 'paint_secondary',
      CARBON_FIBER_4x4: 'carbon', Carbon2: 'carbon',
      Tyre_Side: 'tire', Tyre: 'tire', material: 'rim', Rim_Nut: 'rim', 'Rim.001': 'rim', material_7: 'rim',
      Brakedisk: 'brake_disc', Brakedisk_02: 'brake_disc', Brakedisk_03: 'brake_disc', Caliper: 'caliper', Brake_Pad: 'caliper',
      '7A_Glass_mqm_lunas_de_coche': 'glass', '7B_Glass_Darkened_mqm': 'glass',
      'LUCES_LED.001': 'light_head', '7A_RED': 'light_tail', 'Material.012': 'light_tail',
      Material: 'exhaust', Base: 'trim', 'Material.003': 'trim', 'Material.011': 'trim', 'Material.002': 'trim',
    },
    cockpit: {
      width: 1.98, height: 1.21, cowlZ: -0.54, headerZ: 0.02, cowlY: 0.82,
      seat: seat(0.42, 0.95, 0.28, 0.41, 0.20, 0.34, 0.62, 0.29),
      cockpitArchetype: 'supercar-f1-tft', drivetrainKind: 'ice', defaultHex: '#d40000', paintFinish: 'solid',
    },
  },
  {
    id: 'lambo_revuelto',
    rawDir: 'lamborghini-revuelto',
    forward: '+z',
    targetLength: 4.95,
    targetTris: 30000,
    dropDeepInteriorOnHeavy: true,
    skipMaterials: ['Interior_Black', 'Interior_black', 'Interior_color', 'Steering_wheel', 'Start_button_lol', 'Cluster'],
    rules: {
      Body: 'paint', Carbon: 'carbon',
      Tire: 'tire', material: 'rim', Brake_rotor: 'undercarriage', Caliper: 'caliper',
      Windows: 'glass', Headlight_glass: 'glass_clear', 'Headlight_glass.001': 'glass_clear', Turning_light_glass: 'glass_clear',
      Headlight: 'light_head', Light: 'light_head', Headlight_light: 'light_head', Headlight_ligh_second: 'light_head',
      Tail_light: 'light_tail', Taillight_glass: 'light_tail', Tail_light_brake: 'light_tail', Taillight_rear: 'light_tail',
      Turning_light_inside: 'light_amber', Turning_light_right: 'light_amber', Turning_light_Left: 'light_amber',
      Exhaust: 'exhaust', mirror: 'chrome', Logo: 'chrome', Plastic: 'trim', Vents: 'trim', Engine: 'trim', Sphere: 'trim', Inside_Headlight: 'trim', Metal: 'trim',
    },
    cockpit: {
      width: 2.03, height: 1.16, cowlZ: -0.58, headerZ: 0.02, cowlY: 0.80,
      seat: seat(0.43, 0.92, 0.28, 0.41, 0.19, 0.34, 0.62, 0.28),
      cockpitArchetype: 'supercar-f1-tft', drivetrainKind: 'ice', defaultHex: '#ff5210', paintFinish: 'pearl',
    },
  },
  {
    id: 'aston_db11',
    rawDir: 'aston-martin-db11',
    forward: '+z',
    targetLength: 4.74,
    targetTris: 30000,
    maxPaintTris: 18000,
    dropDeepInteriorOnHeavy: true,
    skipNodePatterns: [/engbaycrap|engine_v|intake|radiator|bumperbar|tierod|seat_|doorpanel|steer|pedal|signalstalk/i],
    skipMaterials: ['etkc', 'etk_engine_i6', 'amdb11_engine', 'amdb11_bolt', 'amdb11_stickers', 'amdb11_leather', 'amdb11_leather_2', 'amdb11_leather_3', 'amdb11_interior', 'amdb11_interior_light', 'amdb11_stitch_1', 'amdb11_stitch_2', 'amdb11_gauge', 'amdb11_gauge_speedo', 'amdb11_screen_2', 'amdb11_symbols2'],
    rules: {
      amdb11: 'paint', amdb11_roof: 'paint_secondary',
      'Scene_-_Root': 'tire', amdb11_mirror: 'rim', amdb11_wheel_grey: 'rim',
      amdb11_brake: 'brake_disc', amdb11_caliper: 'caliper',
      amdb11_glass: 'glass', amdb11_glass_tint: 'glass', amdb11_rearglass: 'light_tail',
      amdb11_headlights: 'light_head', amdb11_headlight: 'light_head', amdb11_highbeam: 'light_head', amdb11_runninglight: 'light_head', amdb11_lights: 'light_head',
      amdb11_taillight: 'light_tail', amdb11_chmsl: 'light_tail',
      amdb11_signal_L: 'light_amber', amdb11_signal_R: 'light_amber', amdb11_signal_RL: 'light_amber', amdb11_signal_RR: 'light_amber',
      amdb11_reverselight: 'light_reverse',
      amdb11_misc_chrome: 'chrome', amdb11_badging_chrome: 'chrome', amdb11_mirrors: 'chrome', amdb11_amr: 'chrome',
      amdb11_grey: 'trim', amdb11_black_ext: 'trim', amdb11_black_2: 'trim', amdb11_finish: 'trim', amdb11_silver: 'chrome', amdb11_misc: 'trim', amdb11_grille: 'trim', amdb11_badging: 'trim', amdb11_trim: 'trim',
    },
    nodeRules: [
      { match: /wheel_03/i, matMatch: /amdb11_black_ext/i, slot: 'rim', markWheel: true },
      { match: /wheel_03/i, matMatch: /amdb11_mirror/i, slot: 'rim', markWheel: true },
    ],
    splitLightsByZ: ['light_head'],
    bodyRimToTrim: false,
    cockpit: {
      width: 1.95, height: 1.28, cowlZ: -0.46, headerZ: 0.04, cowlY: 0.86,
      seat: seat(0.41, 1.00, 0.34, 0.42, 0.21, 0.35, 0.64, 0.30),
      cockpitArchetype: 'classic-gt-wood', drivetrainKind: 'ice', defaultHex: '#1d4d3e', paintFinish: 'metallic',
    },
  },
  {
    id: 'jaguar_xj220',
    rawDir: 'jaguar-xj220',
    forward: '+z',
    targetLength: 4.93,
    targetTris: 24000,
    skipMaterials: ['material'],
    rules: {
      body: 'paint',
      tyre: 'tire', rims: 'rim', disk: 'brake_disc', caliper: 'caliper',
      glass: 'glass', chrome: 'chrome', light: 'light_head',
      chassis: 'undercarriage', interior: 'interior', stwheel: 'interior',
      plastic: 'trim', frames: 'trim', engine: 'trim', plastic_matte: 'trim',
    },
    splitLightsByZ: ['light_head'],
    cockpit: {
      width: 2.01, height: 1.15, cowlZ: -0.56, headerZ: 0.02, cowlY: 0.79,
      seat: seat(0.42, 0.91, 0.28, 0.41, 0.19, 0.35, 0.62, 0.28),
      cockpitArchetype: 'ferrari-f40-carbon', drivetrainKind: 'ice', defaultHex: '#9aa4ad', paintFinish: 'metallic',
    },
  },
  {
    id: 'koenigsegg_gemera',
    rawDir: 'koenigsegg-gemera',
    forward: '-z',
    targetLength: 4.97,
    targetTris: 26000,
    skipMaterials: ['Koenigsegg_transparent_logo_Brake', 'Koenigsegg_transparent_logo', 'Material.004'],
    rules: {
      Main_Body: 'paint', Main_Body_Line: 'carbon', Carbon: 'carbon',
      Tires: 'tire', disk: 'rim', disk_circles: 'brake_disc',
      Windows: 'glass', Exhaust: 'exhaust',
      Material: 'light_head', 'Material.002': 'light_tail',
      'Material.003': 'chrome', Koenigsegg_Logo: 'chrome', Engine_Lines: 'chrome',
      Black_Plastics_Interior_and_others: 'trim', Yellow_Plastics_Interior_and_others: 'interior',
      'Material.001': 'trim', HeadlightTail_light_Plastic: 'trim', HeadlightTail_light_metal: 'chrome', Vents: 'trim', Back: 'trim',
      Engine: 'trim', Engine_sides: 'trim', engine_plastic: 'trim', engine_Metals: 'chrome',
    },
    cockpit: {
      width: 1.99, height: 1.30, cowlZ: -0.58, headerZ: -0.04, cowlY: 0.87,
      seat: seat(0.42, 1.00, 0.26, 0.42, 0.21, 0.34, 0.64, 0.30),
      cockpitArchetype: 'supercar-f1-tft', drivetrainKind: 'ice', defaultHex: '#8d969e', paintFinish: 'metallic',
    },
  },

  // ---- AMERICAN MUSCLE & CLASSICS (3) ----
  {
    id: 'camaro_70',
    rawDir: 'chevy-camaro-1970',
    forward: '-z',
    targetLength: 4.78,
    targetTris: 30000,
    maxPaintTris: 18000,
    simplifyWheelRims: true,
    dropDeepInteriorOnHeavy: true,
    skipMaterials: ['wood', 'dash', 'glass'],
    rules: {
      body: 'paint', chrome: 'chrome', silver: 'brake_disc',
      d_glass: 'glass', r_glass: 'light_tail', lamp: 'light_reverse', checker: 'light_amber',
      material: 'trim', material_5: 'interior', grey: 'interior', black: 'trim', material_9: 'trim',
    },
    nodeRules: [
      { match: /^Object_(?:13|29|35|36|37|43|59|65|66|67|73|89|95|96|97|103|104|105|108|124)$/, matMatch: /^material$/, slot: 'tire', markWheel: true },
      { match: /^Object_(?:10|16|40|46|70|76|100|111)$/, matMatch: /^chrome$/, slot: 'rim', markWheel: true },
      { match: /^Object_(?:25|26|32|55|56|62|85|86|92|120|121|127)$/, matMatch: /^silver$/, slot: 'brake_disc', markWheel: true },
      { match: /^Object_(?:22|52|82|117)$/, matMatch: /^material_9$/, slot: 'caliper' },
      { match: /^Object_238$/, slot: 'light_head' },
    ],
    cockpit: {
      width: 1.89, height: 1.28, cowlZ: -0.44, headerZ: 0.04, cowlY: 0.87,
      seat: seat(0.40, 1.03, 0.30, 0.42, 0.21, 0.38, 0.64, 0.31),
      cockpitArchetype: 'muscle-retro-chrome', drivetrainKind: 'ice', defaultHex: '#183780', paintFinish: 'metallic',
    },
  },
  {
    id: 'firebird_70',
    rawDir: 'pontiac-firebird-1970',
    forward: '-x',
    targetLength: 4.87,
    targetTris: 30000,
    maxPaintTris: 18000,
    simplifyWheelRims: true,
    dropDeepInteriorOnHeavy: true,
    skipMaterials: ['int_tex'],
    rules: {
      body: 'paint', decals: 'paint_secondary', chrome: 'chrome',
      silver: 'rim', white: 'rim', logo: 'rim',
      d_glass: 'glass', glass: 'glass_clear', r_glass: 'light_tail', lamp: 'light_head', o_glass: 'light_amber',
      material: 'trim', material_6: 'interior', orange: 'trim', black: 'trim', plate: 'trim',
    },
    nodeRules: [
      { match: /^Object_(?:26|29|30|31|32|35|45|48|49|50|51|54|70|73|76|77|78|79|89|95)$/, matMatch: /^material$/, slot: 'tire', markWheel: true },
      { match: /^Object_(?:19|20|38|39|63|64|82|83)$/, matMatch: /^white$/, slot: 'rim', markWheel: true },
      { match: /^Object_(?:23|42|67|86)$/, matMatch: /^silver$/, slot: 'rim', markWheel: true },
    ],
    cockpit: {
      width: 1.86, height: 1.28, cowlZ: -0.44, headerZ: 0.04, cowlY: 0.87,
      seat: seat(0.40, 1.03, 0.30, 0.42, 0.21, 0.38, 0.64, 0.31),
      cockpitArchetype: 'muscle-retro-chrome', drivetrainKind: 'ice', defaultHex: '#f4f4f0', paintFinish: 'solid',
    },
  },
  {
    id: 'malibu_65',
    rawDir: 'chevy-malibu-1965',
    forward: '-z',
    targetLength: 4.99,
    targetTris: 28000,
    simplifyWheelRims: true,
    rules: {
      Car_Paint: 'paint',
      Tires: 'tire', Tires_Yellow: 'tire',
      Chrome: 'chrome', Chrome_Darker: 'chrome', Bolt_Chrome: 'rim', Bolt_Chrome_Darker: 'rim', Mirrors: 'chrome',
      Window_Glass_Clear: 'glass',
      Headlights: 'light_head', Reflector: 'light_head', Glass_Red_Distorted: 'light_tail',
      Glass_Orange_Distorted: 'light_amber', Headlights_Glass_Distorted_Rear: 'light_reverse',
      Undercarriage: 'undercarriage', Black_PlasticMetal: 'trim', White_PlasticMetal: 'chrome', Red_PlasticMetal: 'light_tail',
    },
    bodyRimToTrim: false,
    cockpit: {
      width: 1.89, height: 1.35, cowlZ: -0.46, headerZ: 0.02, cowlY: 0.91,
      seat: seat(0.42, 1.08, 0.28, 0.43, 0.22, 0.39, 0.65, 0.32),
      cockpitArchetype: 'muscle-retro-chrome', drivetrainKind: 'ice', defaultHex: '#184b32', paintFinish: 'metallic',
    },
  },

  // ---- BAY AREA EVERYDAY, SUVs, TRUCKS & VANS (7) ----
  {
    id: 'mini_countryman',
    rawDir: 'mini-countryman',
    forward: '+z',
    targetLength: 4.30,
    targetTris: 26000,
    rules: {
      varnish: 'paint',
      wheel_rubber: 'tire', brakes: 'caliper',
      glass: 'glass', chrome: 'chrome', metal: 'chrome', metal_dark: 'trim', black_plastic: 'trim',
      front_lamps: 'light_head', brakelights_red: 'light_tail', blinker_lamps: 'light_amber', back_blinkers: 'light_amber', rearlights_white: 'light_reverse',
      sits_leather: 'interior', panel: 'interior', interior: 'interior', mirror_left: 'chrome', mirror_right: 'chrome',
    },
    nodeRules: [
      { match: /_wheel_(?:metal|chrome)/i, slot: 'rim', markWheel: true },
      { match: /_wheel_metal_dark/i, slot: 'brake_disc', markWheel: true },
    ],
    cockpit: {
      width: 1.82, height: 1.56, cowlZ: -0.54, headerZ: -0.10, cowlY: 1.02,
      seat: seat(0.39, 1.24, 0.22, 0.43, 0.23, 0.36, 0.65, 0.34),
      cockpitArchetype: 'euro-driver-cockpit', drivetrainKind: 'ice', defaultHex: '#2c5a3e', paintFinish: 'metallic',
    },
  },
  {
    id: 'forester_xt',
    rawDir: 'subaru-forester',
    forward: '-x',
    targetLength: 4.56,
    targetTris: 28000,
    dropDeepInteriorOnHeavy: false,
    rules: {
      Body_Color: 'paint',
      Tires: 'tire', '0131_Silver': 'rim', '0133_Gray': 'brake_disc',
      Translucent_Glass_Gray: 'glass', Tinted_Glass: 'glass', Translucent_Glass_Blue1: 'glass_clear',
      Headlights: 'light_head', '0093_AliceBlue': 'chrome',
      Taillight_Glass: 'light_tail', '0020_Red': 'trim', '0021_DarkRed': 'trim',
      Turn_Signal_Reflector: 'light_amber', '0024_OrangeRed': 'light_amber', '0046_Gold': 'trim', vehiclelights_1: 'light_amber',
      Chrome_02: 'chrome', Color_000: 'chrome', Color_002: 'chrome',
      Black_Plastic: 'trim', '0136_Charcoal': 'trim', '0137_Black': 'trim', '0132_LightGray': 'trim', '0134_DimGray': 'trim', '0135_DarkGray': 'glass', Material: 'trim',
      Interior_1: 'interior', Interior_2: 'interior', Interior_3: 'interior', Leather_1: 'interior', Upholstery: 'interior', Carpet: 'interior', Wood_Trim: 'interior', LCD_Screen: 'interior',
    },
    bodyRimToTrim: true,
    cockpit: {
      width: 1.78, height: 1.70, cowlZ: -0.56, headerZ: -0.12, cowlY: 1.12,
      seat: seat(0.39, 1.36, 0.22, 0.44, 0.24, 0.37, 0.66, 0.35),
      cockpitArchetype: 'commuter-practical', drivetrainKind: 'ice', defaultHex: '#24406e', paintFinish: 'metallic',
    },
  },
  {
    id: 'trackhawk',
    rawDir: 'jeep-grand-cherokee-trackhawk',
    forward: '+z',
    targetLength: 4.85,
    targetTris: 30000,
    maxPaintTris: 18000,
    dropDeepInteriorOnHeavy: true,
    skipMaterialPatterns: [/^Interieur_/i],
    skipMaterials: ['Motor'],
    rules: {
      Body: 'paint',
      Pneus: 'tire', Jante_noir: 'rim', Jante_alu: 'rim', Disk: 'brake_disc', Frein: 'caliper',
      Vitre: 'glass', Vitre_ar: 'glass', Phare_vitre: 'glass_clear',
      Phare_LED: 'light_head', Phare_optique: 'light_head', Phare: 'light_head', Phare_noir: 'trim',
      Feux_rouge: 'light_tail', Feux_red_reflect: 'light_tail', Plastique_red: 'light_tail',
      Clignotant: 'light_amber', Feux_blanc: 'light_reverse', Feux_r_tro: 'light_amber',
      Chrome: 'chrome', Feux_chrome_text: 'chrome', Logo: 'chrome', Miroir: 'chrome', Metal_alu: 'chrome', Metal: 'exhaust',
      Plastique_noir: 'trim', Plastique_gris: 'trim', Vitre_noir: 'trim', Grille: 'trim', Grille_2: 'trim', Grille_3: 'trim', Dessous: 'undercarriage',
    },
    cockpit: {
      width: 1.95, height: 1.73, cowlZ: -0.56, headerZ: -0.10, cowlY: 1.16,
      seat: seat(0.43, 1.40, 0.24, 0.44, 0.24, 0.37, 0.66, 0.34),
      cockpitArchetype: 'luxury-suv-wide', drivetrainKind: 'ice', defaultHex: '#a51822', paintFinish: 'metallic',
    },
  },
  {
    id: 'g_wagon',
    rawDir: 'mercedes-g-class',
    forward: '+z',
    targetLength: 4.87,
    targetTris: 22000,
    maxHubY: 1.15,
    rules: {
      'Material.001': 'paint',
      'Material.007': 'tire', 'Material.006': 'rim', 'Material.008': 'brake_disc',
      'Material.004': 'glass', 'Material.005': 'light_head',
      'Material.012': 'light_tail', 'Material.013': 'light_tail',
      'Material.002': 'chrome', 'Material.014': 'chrome', 'Material.015': 'chrome',
      'Material.003': 'trim', 'Material.009': 'trim',
    },
    cockpit: {
      width: 1.98, height: 1.96, cowlZ: -0.58, headerZ: -0.14, cowlY: 1.32,
      seat: seat(0.44, 1.56, 0.22, 0.44, 0.24, 0.37, 0.66, 0.35),
      cockpitArchetype: 'luxury-suv-wide', drivetrainKind: 'ice', defaultHex: '#181a1f', paintFinish: 'matte',
    },
  },
  {
    id: 'range_rover_svr',
    rawDir: 'range-rover-sport-svr',
    forward: '+z',
    targetLength: 4.88,
    targetTris: 36000,
    dropDeepInteriorOnHeavy: true,
    skipMaterials: ['rM_Engine_Max1', 'rM_Interior_Max1', 'rM_InteriorTiled_Common_Max1'],
    rules: {
      carPaint: 'paint',
      rM_Opaque_PaintSolidBlack_Max1: 'paint_secondary',
      rM_CarPaint_Trim_CarbonA_Max1: 'carbon',
      tyre: 'tire',
      rM_Rim_Main_Max1: 'rim', rM_Rim_NoTint_Max1: 'rim', rM_Rim_Secondary_Max1: 'rim', rM_RimBadge_Max1: 'rim',
      phong4: 'brake_disc', calip: 'caliper',
      glass_N: 'glass', rM_Glass_WindowFront_Low1: 'glass',
      rM_LightGlassNormal_Red_Low1: 'light_tail', rM_LightGlassNormal_Orange_Low1: 'light_amber',
      rM_LightBucket_Max1: 'light_head',
      rM_Opaque_ChromeSmooth_Max1: 'chrome', rM_Badge_Max1: 'chrome', rM_GlassOpaque_Mirror_Max1: 'chrome',
      rM_Opaque_AluminumRough_Max1: 'exhaust',
      rM_Chassis_Max1: 'undercarriage',
      rM_CarPaint_Trim_PianoBlack_Max1: 'trim', rM_Opaque_PlasticRoughBlack_Max1: 'trim',
      rM_Opaque_PlasticSmoothBlack_Max1: 'trim', rM_Opaque_PlasticRoughBlack_Max_002: 'trim',
      rM_Glass_WindowSurroundFront_Low1: 'trim', rM_GrilleA_Max1: 'trim', rM_Opaque_RubberRough_Max1: 'trim',
    },
    splitLightsByZ: ['light_head'],
    cockpit: {
      width: 2.02, height: 1.80, cowlZ: -0.58, headerZ: -0.10, cowlY: 1.20,
      seat: seat(0.44, 1.44, 0.24, 0.44, 0.24, 0.36, 0.66, 0.34),
      cockpitArchetype: 'luxury-suv-wide', drivetrainKind: 'ice', defaultHex: '#1250b8', paintFinish: 'metallic',
    },
  },
  {
    id: 'ford_ranger',
    rawDir: 'ford-ranger-sport',
    forward: '+z',
    targetLength: 5.35,
    targetTris: 30000,
    maxPaintTris: 16000,
    simplifyWheelRims: true,
    dropDeepInteriorOnHeavy: true,
    maxHubY: 1.15,
    rules: {
      carpaint: 'paint',
      tyre: 'tire', black_rim: 'rim', Material__34: 'rim', disc: 'brake_disc',
      windows_glass: 'glass', clearglass: 'glass_clear',
      redglass: 'light_tail', material: 'light_tail',
      chrome: 'chrome', mirror: 'chrome',
      black: 'trim', black_gloss: 'trim', Material__27: 'trim', Material__31: 'trim', Material__29: 'chrome', Material__32: 'undercarriage', interior: 'interior',
    },
    cockpit: {
      width: 1.92, height: 1.88, cowlZ: -0.58, headerZ: -0.12, cowlY: 1.24,
      seat: seat(0.43, 1.48, 0.16, 0.44, 0.24, 0.38, 0.66, 0.35),
      cockpitArchetype: 'luxury-suv-wide', drivetrainKind: 'ice', defaultHex: '#254a8a', paintFinish: 'metallic',
    },
  },
  {
    id: 'vw_bus',
    rawDir: 'vw-transporter-t1',
    forward: '+z',
    targetLength: 4.29,
    targetTris: 28000,
    maxPaintTris: 16000,
    simplifyWheelRims: true,
    skipMaterialPatterns: [/_Sticker$/i],
    rules: {
      Blue_Car_Paint: 'paint', White_Car_Paint: 'paint_secondary',
      Rubber: 'trim', Chrome: 'chrome', Mirror: 'chrome', Grunge_Metal: 'undercarriage', Black: 'trim',
      Glass: 'glass', Clear: 'glass_clear',
      Headlight_Bulb: 'light_head', Indicator: 'light_amber', Rear_Lights: 'light_tail',
    },
    nodeRules: [
      { match: /^Object_(?:29|30)$/, matMatch: /^Rubber$/, slot: 'tire', markWheel: true },
      { match: /^Object_(?:17|18|33|34)$/, slot: 'rim', markWheel: true },
    ],
    cockpit: {
      width: 1.75, height: 1.92, cowlZ: -1.80, headerZ: -1.36, cowlY: 1.22,
      seat: seat(0.42, 1.48, -1.20, 0.42, 0.25, 0.40, 0.64, 0.40),
      cockpitArchetype: 'kei-pickup-util', drivetrainKind: 'ice', defaultHex: '#35789c', paintFinish: 'solid',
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

  const selected = args.length ? WAVE2B_CARS.filter((c) => args.includes(c.id)) : WAVE2B_CARS
  if (!selected.length) {
    console.log('No Wave 2B cars configured yet. Run with --inspect <rawDir...> once Batch 3 drops!')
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
    const rawTris = countTris(srcDoc)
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

    // Forge matching bespoke 3D cockpit.glb (with keepAttributes: true so live screen UVs survive!)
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
      `[${status}] ${job.id.padEnd(18)} ext:${String(qa.extKB).padStart(5)} KB + cp:${String(qa.cpKB).padStart(4)} KB = ${String(qa.totKB).padStart(5)} KB | dim:${qa.dims.join('x').padEnd(14)} y0:${qa.yMin} | paint:${qa.paintTris} flip:${qa.flipPct}% sharp:${qa.sharpPct}%`,
    )
    results.push(qa)
  }

  const bad = results.filter((r) => r.issues.length)
  console.log(`\nWave 2B built ${results.length} cars. Max combined: ${Math.max(...results.map((r) => r.totKB), 0)} KB. Issues: ${bad.length}`)
  if (bad.length) process.exitCode = 1
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
