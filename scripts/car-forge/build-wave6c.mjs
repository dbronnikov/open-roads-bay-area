// Dedicated Wave 6C Car Forge & QA Driver (`@wave3-builder` owned).
// Processes 20 verified CC-BY-4.0 Drop 3 American Muscle, Classics, Trucks, Bay Area EVs & Quirky Icons
// from `data/raw-cars/<rawDir>/` into normalized, hub-centered, pre-steer-straightened,
// crease-normal-clean Meshopt GLBs under `public/models/cars/<id>/{exterior,cockpit}.glb` (<= 600 KB combined!).
//
// Usage:
//   node scripts/car-forge/build-wave6c.mjs [carId...]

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

function getSlotMaterial(doc, matCache, slot) {
  if (matCache.has(slot)) return matCache.get(slot)
  const spec = SLOT_PBR[slot] || SLOT_PBR.trim
  const m = doc.createMaterial(slot)
    .setBaseColorFactor(spec.color)
    .setMetallicFactor(spec.met)
    .setRoughnessFactor(spec.rgh)
  if (spec.emissive) m.setEmissiveFactor(spec.emissive)
  if (spec.alpha) m.setAlphaMode(spec.alpha)
  matCache.set(slot, m)
  return m
}

function appendForgedWheels(outDoc, matCache, wheelSpec) {
  const buf = outDoc.getRoot().listBuffers()[0]
  const rootNode = outDoc.getRoot().listNodes().find((n) => n.getName() === 'car_root') || outDoc.getRoot().listScenes()[0]
  const wNodes = buildWheelNodes(
    {
      wheelbase: wheelSpec.rearAxleZ - wheelSpec.frontAxleZ,
      track: wheelSpec.track,
      tireRadius: wheelSpec.tireRadius,
      frontAxleZ: wheelSpec.frontAxleZ,
      rearAxleZ: wheelSpec.rearAxleZ,
    },
    wheelSpec,
  )
  for (const wn of wNodes) {
    const node = outDoc.createNode(wn.name)
    if (wn.translation) node.setTranslation(wn.translation)
    const mesh = outDoc.createMesh(wn.name)
    for (const part of wn.parts.values()) {
      const c = part.compile()
      if (!c) continue
      const prim = outDoc.createPrimitive()
        .setMaterial(getSlotMaterial(outDoc, matCache, c.material))
        .setAttribute('POSITION', outDoc.createAccessor().setType('VEC3').setArray(new Float32Array(c.positions)).setBuffer(buf))
        .setAttribute('NORMAL', outDoc.createAccessor().setType('VEC3').setArray(new Float32Array(c.normals)).setBuffer(buf))
        .setIndices(outDoc.createAccessor().setType('SCALAR').setArray(c.indices.length > 65535 ? new Uint32Array(c.indices) : new Uint16Array(c.indices)).setBuffer(buf))
      mesh.addPrimitive(prim)
    }
    node.setMesh(mesh)
    rootNode.addChild(node)
  }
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
  const bodyLiftY = job.syntheticWheels?.bodyLiftY ?? 0

  const transformPos = (wm, x, y, z) => {
    const wx = wm[0] * x + wm[4] * y + wm[8] * z + wm[12]
    const wy = wm[1] * x + wm[5] * y + wm[9] * z + wm[13]
    const wz = wm[2] * x + wm[6] * y + wm[10] * z + wm[14]
    const [rx, ry, rz] = rotPt([wx, wy, wz])
    return [rx * scale - cx, ry * scale - minY + bodyLiftY, rz * scale - cz]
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
      if (/caliper|calliper|wheelbrake/i.test(nm)) isCaliper = true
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
      if (job.skipPrimitiveBoxes && job.skipPrimitiveBoxes.length) {
        const plo = [Infinity, Infinity, Infinity]
        const phi = [-Infinity, -Infinity, -Infinity]
        const tp = [0, 0, 0]
        for (let k = 0; k < posAcc.getCount(); k++) {
          posAcc.getElement(k, tp)
          const p = transformPos(wm, tp[0], tp[1], tp[2])
          if (p[0] < plo[0]) plo[0] = p[0]; if (p[0] > phi[0]) phi[0] = p[0]
          if (p[1] < plo[1]) plo[1] = p[1]; if (p[1] > phi[1]) phi[1] = p[1]
          if (p[2] < plo[2]) plo[2] = p[2]; if (p[2] > phi[2]) phi[2] = p[2]
        }
        const skipThis = job.skipPrimitiveBoxes.some((b) =>
          (b.minX === undefined || plo[0] >= b.minX) &&
          (b.maxX === undefined || phi[0] <= b.maxX) &&
          (b.minY === undefined || plo[1] >= b.minY) &&
          (b.maxY === undefined || phi[1] <= b.maxY) &&
          (b.minZ === undefined || plo[2] >= b.minZ) &&
          (b.maxZ === undefined || phi[2] <= b.maxZ)
        )
        if (skipThis) continue
      }
      let slot = (job.rules && job.rules[matName]) || defaultClassify(matName)
      let nodeIsWheel = baseNodeIsWheel
      if (job.nodeRules) {
        for (const nr of job.nodeRules) {
          if (nr.match.test(nodeName) && (!nr.matMatch || nr.matMatch.test(matName))) {
            slot = nr.slot
            if (nr.markWheel !== undefined) nodeIsWheel = nr.markWheel
            break
          }
        }
      }
      if (job.dropDeepInteriorOnHeavy && slot === 'interior') continue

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

  const quadTireTris = { fl: [], fr: [], rl: [], rr: [] }
  const quadFallbackTris = { fl: [], fr: [], rl: [], rr: [] }
  const maxHubY = job.maxHubY ?? 1.15
  const hubExcl = new Set(job.hubExcludeMaterials || [])
  if (!job.syntheticWheels) {
    for (const t of allTris) {
      if (hubExcl.has(t.matName) || Math.abs(t.cx) < 0.24 || Math.abs(t.cz) < halfLen * 0.16 || t.cy > maxHubY) continue
      const q = quadOf(t.cx, t.cz)
      if (job.splitTireFromRimRatio) {
        if (t.slot === 'rim' || t.slot === 'tire') quadTireTris[q].push(t)
      } else {
        if (t.slot === 'tire') quadTireTris[q].push(t)
        else if (t.nodeIsWheel && t.slot === 'rim') quadFallbackTris[q].push(t)
      }
    }
  }

  const hubs = {}
  for (const q of QUADS) {
    const src = quadTireTris[q].length >= 16 ? quadTireTris[q] : quadFallbackTris[q]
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

    const cluster = src.filter((t) => Math.hypot(t.cx - hx0, t.cz - hz0) <= 0.65 && t.cy <= yFloor + maxHubY)
    let mnX = Infinity, mxX = -Infinity, mnY = Infinity, mxY = -Infinity, mnZ = Infinity, mxZ = -Infinity
    for (const t of cluster) {
      for (const p of [t.p0, t.p1, t.p2]) {
        if (p[0] < mnX) mnX = p[0]; if (p[0] > mxX) mxX = p[0]
        if (p[1] < mnY) mnY = p[1]; if (p[1] > mxY) mxY = p[1]
        if (p[2] < mnZ) mnZ = p[2]; if (p[2] > mxZ) mxZ = p[2]
      }
    }
    const D = Math.min(1.15, Math.max(0.38, mxY - mnY))
    hubs[q] = { cx: (mnX + mxX) * 0.5, cy: mnY + D * 0.5, cz: (mnZ + mxZ) * 0.5, minX: mnX, maxX: mxX, minY: mnY, D, R: D * 0.5, src }
  }

  // Cross-check tire diameters across all 4 corners to clamp stray rubber/trim outliers
  const validDs = QUADS.map((q) => hubs[q]?.D).filter((d) => d && d >= 0.38 && d <= 1.15)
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

  // Compute deferred forged wheel specification if forgeSpokedWheels or syntheticWheels is set!
  let deferredWheelSpec = null
  if (job.syntheticWheels) {
    deferredWheelSpec = { ...job.syntheticWheels }
  } else if (job.forgeSpokedWheels && hubs.fl && hubs.fr && hubs.rl && hubs.rr) {
    const fz = job.forgeSpokedWheels.frontAxleZ ?? ((hubs.fl.cz + hubs.fr.cz) * 0.5)
    const rz = job.forgeSpokedWheels.rearAxleZ ?? ((hubs.rl.cz + hubs.rr.cz) * 0.5)
    const trackF = Math.abs(hubs.fr.cx - hubs.fl.cx)
    const trackR = Math.abs(hubs.rr.cx - hubs.rl.cx)
    const track = job.forgeSpokedWheels.track ?? ((trackF + trackR) * 0.5)
    const tireR = job.forgeSpokedWheels.tireRadius ?? ((hubs.fl.R + hubs.fr.R + hubs.rl.R + hubs.rr.R) * 0.25)
    deferredWheelSpec = { ...job.forgeSpokedWheels, frontAxleZ: fz, rearAxleZ: rz, track, tireRadius: tireR }
  }

  // PASS 3: Strict tight-sphere + 2D YZ containment routing into body_shell, wheel_fl..rr, caliper_fl..rr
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

  const dropRawWheels = Boolean(job.forgeSpokedWheels)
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
      const maxR2D = Math.max(
        Math.hypot(t.p0[1] - hub.cy, t.p0[2] - hub.cz),
        Math.hypot(t.p1[1] - hub.cy, t.p1[2] - hub.cz),
        Math.hypot(t.p2[1] - hub.cy, t.p2[2] - hub.cz),
      )
      const capR2D = t.slot === 'trim' ? (job.wheelMaxTrimR2D ?? hub.R * 1.05) : (job.wheelMaxR2D ?? hub.R * 1.12)
      const inWheelSphere = dC <= hub.R * 1.12 && maxVertD <= hub.R * 1.22 && maxVertY <= hub.minY + hub.D + 0.035 && inTireX && maxR2D <= capR2D

      if (dropRawWheels) {
        // When forging crisp spoked wheels, cleanly purge raw wheel/rim/tire/caliper/brake_disc inside wheel wells!
        const purgeR = (t.slot === 'tire' || t.slot === 'rim' || t.slot === 'brake_disc' || t.slot === 'caliper') ? hub.R * 1.25 : hub.R * 1.06
        if (dC <= purgeR && maxVertY <= hub.minY + hub.D + 0.04 && (WHEEL_SLOTS.has(t.slot) || t.slot === 'caliper' || t.nodeIsWheel || (job.includeWheelChrome && t.slot === 'chrome'))) {
          continue
        }
      } else {
        const calR = job.caliperMaxR ?? 0.88
        if ((t.nodeIsCaliper || t.slot === 'caliper') && t.slot !== 'paint' && (!job.caliperSlotsOnly || t.slot === 'caliper') && dC <= hub.R * calR && maxVertD <= hub.R * (calR + 0.08) && inTireX) {
          group = `caliper_${q}`
        } else if (
          inWheelSphere &&
          ((t.nodeIsWheel && (WHEEL_SLOTS.has(t.slot) || t.slot === 'trim' || t.slot === 'chrome')) ||
            (job.splitWheelsBySlot !== false && (WHEEL_SLOTS.has(t.slot) || (job.includeWheelChrome && t.slot === 'chrome'))))
        ) {
          group = `wheel_${q}`
        }
      }
    }
    let finalSlot = t.slot
    if (group === 'body_shell') {
      if (dropRawWheels && (t.slot === 'tire' || t.slot === 'brake_disc' || t.slot === 'caliper')) continue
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
  if (!dropRawWheels && job.splitTireFromRimRatio) {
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
        for (let k = 0; k < 9; k++) { dst.pos.push(b.pos[i + k]); dst.norm.push(b.norm[i + k]) }
      }
      buckets.delete(key)
      if (tireB.pos.length) buckets.set(`${corner}|tire`, tireB)
      if (rimB.pos.length) buckets.set(`${corner}|rim`, rimB)
    }
  }

  // PASS 3B: Optional clean clone of dead-straight rear wheels onto front hubs
  if (!dropRawWheels && job.cloneRearWheelsToFront && hubs.fl && hubs.fr && hubs.rl && hubs.rr) {
    for (const [k, b] of [...buckets.entries()]) {
      if (b.group === 'wheel_fl' || b.group === 'wheel_fr' || b.group === 'caliper_fl' || b.group === 'caliper_fr') {
        buckets.delete(k)
      } else if (b.group === 'body_shell' && (b.slot === 'rim' || b.slot === 'tire' || b.slot === 'caliper' || b.slot === 'brake_disc' || (job.includeWheelChrome && b.slot === 'chrome'))) {
        const nPos = [], nNorm = []
        for (let i = 0; i < b.pos.length; i += 9) {
          const cx = (b.pos[i] + b.pos[i + 3] + b.pos[i + 6]) / 3
          const cy = (b.pos[i + 1] + b.pos[i + 4] + b.pos[i + 7]) / 3
          const cz = (b.pos[i + 2] + b.pos[i + 5] + b.pos[i + 8]) / 3
          const dFL = Math.hypot(cx - hubs.fl.cx, cy - hubs.fl.cy, cz - hubs.fl.cz)
          const dFR = Math.hypot(cx - hubs.fr.cx, cy - hubs.fr.cy, cz - hubs.fr.cz)
          const purgeR = b.slot === 'chrome' ? 1.48 : 1.38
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
            cPos[i] = b.pos[i] + dx; cPos[i + 1] = b.pos[i + 1] + dy; cPos[i + 2] = b.pos[i + 2] + dz
          }
          buckets.set(`${dstGroup}|${b.slot}`, { group: dstGroup, slot: b.slot, pos: cPos, norm: [...b.norm] })
        }
      }
    }
  }

  // PASS 4: Auto-straighten any pre-steered FRONT wheels ONLY (`fl`, `fr`) to exact 0.0° straight-ahead!
  if (!dropRawWheels) {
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
        console.log(`  [STRAIGHTEN] ${job.id} ${wGroup}: un-steered ${bestDeg.toFixed(1)}° (${origW.toFixed(2)}m -> ${bestW.toFixed(2)}m)`)
      }
    }

    if (job.groundWheels) {
      for (const q of QUADS) {
        const wGroup = `wheel_${q}`
        let wMinY = Infinity
        for (const b of buckets.values()) {
          if (b.group !== wGroup) continue
          for (let i = 1; i < b.pos.length; i += 3) if (b.pos[i] < wMinY) wMinY = b.pos[i]
        }
        if (Number.isFinite(wMinY) && Math.abs(wMinY) > 0.005 && Math.abs(wMinY) < 0.09) {
          for (const b of buckets.values()) {
            if (b.group !== wGroup && b.group !== `caliper_${q}`) continue
            for (let i = 1; i < b.pos.length; i += 3) b.pos[i] -= wMinY
          }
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
        .setMaterial(getSlotMaterial(outDoc, matCache, b.slot))
      if (uvArr) prim.setAttribute('TEXCOORD_0', outDoc.createAccessor().setType('VEC2').setArray(uvArr).setBuffer(buf))
      mesh.addPrimitive(prim)
    }
    const n = outDoc.createNode(groupName).setMesh(mesh)
    // Center wheel/caliper node translation right on its exact hub for 0.0000m spin/steer pivot!
    if (/^(wheel|caliper)_(fl|fr|rl|rr)$/.test(groupName)) {
      const q = groupName.split('_')[1]
      const wb = list.reduce((acc, b) => {
        for (let i = 0; i < b.pos.length; i += 3) {
          if (b.pos[i] < acc.lo[0]) acc.lo[0] = b.pos[i]
          if (b.pos[i + 1] < acc.lo[1]) acc.lo[1] = b.pos[i + 1]
          if (b.pos[i + 2] < acc.lo[2]) acc.lo[2] = b.pos[i + 2]
          if (b.pos[i] > acc.hi[0]) acc.hi[0] = b.pos[i]
          if (b.pos[i + 1] > acc.hi[1]) acc.hi[1] = b.pos[i + 1]
          if (b.pos[i + 2] > acc.hi[2]) acc.hi[2] = b.pos[i + 2]
        }
        return acc
      }, { lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] })
      const wHub = hubs[q]
      const cxH = groupName.startsWith('wheel_') ? (wb.lo[0] + wb.hi[0]) * 0.5 : (wHub?.cx ?? (wb.lo[0] + wb.hi[0]) * 0.5)
      const cyH = groupName.startsWith('wheel_') ? (wb.lo[1] + wb.hi[1]) * 0.5 : (wHub?.cy ?? (wb.lo[1] + wb.hi[1]) * 0.5)
      const czH = groupName.startsWith('wheel_') ? (wb.lo[2] + wb.hi[2]) * 0.5 : (wHub?.cz ?? (wb.lo[2] + wb.hi[2]) * 0.5)
      n.setTranslation([cxH, cyH, czH])
      for (const p of mesh.listPrimitives()) {
        const pos = p.getAttribute('POSITION')
        const arr = pos.getArray()
        for (let i = 0; i < arr.length; i += 3) {
          arr[i] -= cxH; arr[i + 1] -= cyH; arr[i + 2] -= czH
        }
        pos.setArray(arr)
      }
    }
    rootNode.addChild(n)
  }

  return { outDoc, matCache, deferredWheelSpec }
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

async function simplifySinglePrimIsolated(doc, prim, buf, ratio, err, creaseDeg = 42) {
  const posAcc = prim.getAttribute('POSITION')
  const idxAcc = prim.getIndices()
  if (!posAcc) return
  const tmpDoc = new Document()
  const tmpBuf = tmpDoc.createBuffer()
  const tmpScene = tmpDoc.createScene('S')
  const tmpMesh = tmpDoc.createMesh('M')
  const tmpPrim = tmpDoc.createPrimitive()
    .setAttribute('POSITION', tmpDoc.createAccessor().setType('VEC3').setArray(new Float32Array(posAcc.getArray())).setBuffer(tmpBuf))
  if (idxAcc) {
    const srcIdx = idxAcc.getArray()
    const copyIdx = srcIdx instanceof Uint32Array ? new Uint32Array(srcIdx) : new Uint16Array(srcIdx)
    tmpPrim.setIndices(tmpDoc.createAccessor().setType('SCALAR').setArray(copyIdx).setBuffer(tmpBuf))
  }
  tmpMesh.addPrimitive(tmpPrim)
  tmpScene.addChild(tmpDoc.createNode('N').setMesh(tmpMesh))
  await tmpDoc.transform(
    weld({ tolerance: err >= 0.20 ? 0.008 : ratio < 0.25 ? 0.003 : 0.0005 }),
    simplify({ simplifier: MeshoptSimplifier, ratio, error: err, lockBorder: false }),
  )
  const outPos = tmpPrim.getAttribute('POSITION')
  const outIdx = tmpPrim.getIndices()
  if (!outPos) return
  const cnt = outIdx ? outIdx.getCount() : outPos.getCount()
  const rawPos = new Float32Array(cnt * 3)
  const tmp = [0, 0, 0]
  for (let i = 0; i < cnt; i++) {
    outPos.getElement(outIdx ? outIdx.getScalar(i) : i, tmp)
    rawPos[i * 3] = tmp[0]; rawPos[i * 3 + 1] = tmp[1]; rawPos[i * 3 + 2] = tmp[2]
  }
  const rawNorm = recomputeCreaseNormals(rawPos, creaseDeg)
  const { posArr, normArr, idxArr } = indexByPosNorm(rawPos, rawNorm, false)
  prim.setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(posArr).setBuffer(buf))
  prim.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(normArr).setBuffer(buf))
  prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(idxArr).setBuffer(buf))
}

async function simplifyProtected(doc, job, targetTris, err, maxPaintOverride = null) {
  const buf = doc.getRoot().listBuffers()[0]
  let paintTris = 0
  let wheelRimTris = 0
  for (const m of doc.getRoot().listMeshes()) {
    if (!/^wheel_/.test(m.getName())) continue
    for (const p of m.listPrimitives()) {
      if (p.getMaterial()?.getName() === 'rim') wheelRimTris += (p.getIndices()?.getCount() || 0) / 3
    }
  }
  const protectWheelRim = job.protectWheelRimForce || (!job.simplifyWheelRims && wheelRimTris <= 16000)

  // Count protected vs rest tris cleanly WITHOUT ever deleting wheel nodes!
  const paintPrims = []
  const restPrims = []
  let restTris = 0
  for (const m of doc.getRoot().listMeshes()) {
    const isWheelMesh = /^wheel_/.test(m.getName())
    for (const p of m.listPrimitives()) {
      const nm = p.getMaterial()?.getName() || ''
      const pTris = (p.getIndices()?.getCount() || 0) / 3
      const protectLight = (nm === 'light_tail' || nm === 'light_head') && pTris <= 8000
      if (nm === 'paint' || nm === 'paint_secondary') {
        paintPrims.push([p, nm, pTris])
        if (nm === 'paint') paintTris += pTris
      } else if ((nm === 'glass' && pTris <= 12000) || protectLight || (protectWheelRim && isWheelMesh && nm === 'rim')) {
        // Protected: leave completely untouched!
      } else {
        restPrims.push([p, nm, pTris])
        restTris += pTris
      }
    }
  }

  // Simplify non-paint rest primitives individually in isolated temp Docs (ZERO node pruning possible!)
  const restBudget = Math.max(4000, targetTris - Math.min(paintTris, maxPaintOverride ?? job.maxPaintTris ?? 18000))
  if (restTris > restBudget) {
    const ratio = Math.max(0.015, restBudget / restTris)
    for (const [p, nm, pTris] of restPrims) {
      if (pTris < 180) continue
      const pErr = Math.max(err, nm === 'tire' ? 0.02 : 0.04)
      await simplifySinglePrimIsolated(doc, p, buf, ratio, pErr, nm === 'tire' || nm === 'rim' ? 50 : 42)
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

  // Simplify paint primitives cleanly in isolated temp Docs!
  const maxPaint = maxPaintOverride ?? job.maxPaintTris ?? 20000
  for (const [p, nm, pTris] of paintPrims) {
    const cap = nm === 'paint_secondary' ? Math.min(9000, maxPaint) : maxPaint
    if (pTris > cap) {
      const pRatio = Math.max(0.02, cap / pTris)
      const pErr = Math.max(err * 0.65, 0.014)
      await simplifySinglePrimIsolated(doc, p, buf, pRatio, pErr, job.paintCreaseDeg ?? 42)
    }
  }
  await doc.transform(prune({ keepAttributes: true }))
}

// Ruthless post-build QA check (12-angle roll + ±28° steer-pivot + flip% + <= 600 KB budget!)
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
      for (let i = 0; i < pos.getCount(); i++) { pos.getElement(i, tmp); pts.push(xf(wm, tmp)) }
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
  let maxDrift = 0, maxRollOrbit = 0, maxRollBounce = 0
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
    if (wb.size[0] > 0.48) issues.push(`WIDE(${wb.size[0].toFixed(2)}):${tag}`)
    if (circErr > 0.06) issues.push(`OVAL(${(circErr * 100).toFixed(1)}%):${tag}`)
    if (hubErr > 0.015) issues.push(`HUB(${hubErr.toFixed(3)}):${tag}`)
    if (Math.abs(wb.lo[1]) > 0.025) issues.push(`MINY(${wb.lo[1].toFixed(3)}):${tag}`)
    let rOrbit = 0, rBounce = 0
    for (let m = 1; m < 12; m++) {
      const a = (m * Math.PI) / 6, ca = Math.cos(a), sa = Math.sin(a)
      let loY = 1e9, hiY = -1e9, loZ = 1e9, hiZ = -1e9
      for (const p of wPts) {
        const dy = p[1] - wt[1], dz = p[2] - wt[2]
        const ry = wt[1] + dy * ca - dz * sa
        const rz = wt[2] + dy * sa + dz * ca
        if (ry < loY) loY = ry; if (ry > hiY) hiY = ry
        if (rz < loZ) loZ = rz; if (rz > hiZ) hiZ = rz
      }
      const orb = Math.hypot((loY + hiY) * 0.5 - wb.center[1], (loZ + hiZ) * 0.5 - wb.center[2])
      const bnc = Math.abs(loY - wb.lo[1])
      if (orb > rOrbit) rOrbit = orb
      if (bnc > rBounce) rBounce = bnc
    }
    if (rOrbit > maxRollOrbit) maxRollOrbit = rOrbit
    if (rBounce > maxRollBounce) maxRollBounce = rBounce
    if (rOrbit >= 0.015) issues.push(`ROLL_ORBIT(${rOrbit.toFixed(3)}m):${tag}`)
    if (rBounce >= 0.015) issues.push(`ROLL_BOUNCE(${rBounce.toFixed(3)}m):${tag}`)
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
  return {
    id, extKB, cpKB, totKB, dims, yMin: +b.min[1].toFixed(3), paintTris, flipPct,
    maxDrift: +maxDrift.toFixed(4), maxRollOrbit: +maxRollOrbit.toFixed(4), maxRollBounce: +maxRollBounce.toFixed(4), issues,
  }
}

const seat = (left, height, aft, reach, drop, diameter, cluster, tilt) =>
  ({ left, height, aft, reach, drop, diameter, cluster, tilt })

// =========================================================================
// WAVE 6C — 20 AMERICAN MUSCLE, CLASSICS, TRUCKS, BAY AREA EVs & QUIRKY ICONS
// =========================================================================

const WAVE6C_CARS = [
  // 1. 1968 Dodge Charger R/T 440 Magnum
  {
    id: 'dodge_charger_68',
    rawDir: 'dodge-charger-1968',
    forward: '+z',
    targetLength: 5.283,
    targetTris: 26000,
    maxPaintTris: 20000,
    dropDeepInteriorOnHeavy: true,
    // Skip Charcoal (90k-tri SketchUp backface/engine duplicate) and Color_000/B07/A01 (coplanar white/orange hood/nose/roof decals that z-fight Color_008_1)
    skipMaterials: ['Charcoal', 'Color_000', 'Color_B07', 'Color_A01'],
    // Skip ONLY whole raw pre-steered wheel primitives (sidewall + rim + hubcap)
    // without carving a single triangle out of the front fenders or rear quarters!
    skipPrimitiveBoxes: [
      { minX: -1.02, maxX: -0.48, minY: -0.05, maxY: 0.74, minZ: -2.06, maxZ: -1.30 },
      { minX: 0.48, maxX: 1.02, minY: -0.05, maxY: 0.74, minZ: -2.06, maxZ: -1.30 },
      { minX: -1.02, maxX: -0.58, minY: -0.05, maxY: 0.74, minZ: 0.94, maxZ: 1.70 },
      { minX: 0.58, maxX: 1.02, minY: -0.05, maxY: 0.74, minZ: 0.94, maxZ: 1.70 },
    ],
    syntheticWheels: {
      frontAxleZ: -1.685, rearAxleZ: 1.325, track: 1.62, tireRadius: 0.355, bodyLiftY: 0.06,
      design: 'five', widthFront: 0.24, widthRear: 0.27, rimRatio: 0.56, dish: 0.032,
    },
    rules: {
      // SketchUp outer body shell is Color_008_1 (~18k tris); Charcoal is dark inner/frame/engine trim
      Color_008_1: 'paint',
      Charcoal: 'trim',
      Color_007: 'interior',
      Color_003: 'chrome',
      Color_A06: 'light_tail',
      Color_009: 'trim',
      DimGray_1: 'trim',
      Metal_Corrogated_Shiny: 'trim',
      Color_A01: 'trim',
      Color_B07: 'trim',
      Color_004: 'chrome',
      Color_001: 'interior',
      Wood_Cherry_Original_1: 'interior',
      Color_002: 'chrome',
      Color_B01: 'trim',
      Color_C01: 'light_amber',
      Color_000: 'light_head',
      Translucent_Glass_Gray_1: 'glass',
      Color_B02: 'trim',
      Fencing_Diamond_Mesh: 'trim',
      Metal_Steel_Textured_White: 'trim',
    },
    boxSlotRules: [
      // Keep the iconic 1968 Charger slatted blackout front grille & hidden headlight doors matte dark trim
      { maxZ: -2.45, minY: 0.48, maxY: 0.75, minX: -0.90, maxX: 0.90, fromSlots: ['paint'], slot: 'trim' },
    ],
    cockpit: {
      width: 1.94, height: 1.35, cowlZ: -0.54, headerZ: 0.08, cowlY: 0.94,
      seat: seat(0.41, 1.07, 0.24, 0.42, 0.22, 0.39, 0.64, 0.28),
      cockpitArchetype: 'classic-gt-wood', drivetrainKind: 'ice', defaultHex: '#181a1f', paintFinish: 'solid',
    },
  },

  // 2. 2018 Dodge Challenger SRT Hellcat
  {
    id: 'dodge_challenger_srt',
    rawDir: 'dodge-challenger-srt',
    forward: '+z',
    targetLength: 5.027,
    targetTris: 30000,
    maxPaintTris: 14000,
    groundWheels: true,
    rules: {
      Carosserie: 'paint',
      RIMS_BLACK: 'rim',
      Tire: 'tire',
      plaquette_de_frein: 'brake_disc',
      'plaquette_de_frein.001': 'brake_disc',
      'Material.009': 'caliper',
      'visse.001': 'rim',
      'Material.012': 'rim',
      Material: 'brake_disc',
      Carbon: 'carbon',
      Chrom: 'chrome',
      Miror: 'chrome',
      Glace: 'glass_clear',
      'Material.001': 'glass',
      'Material.003': 'light_head',
      Light_RED: 'light_head',
      'Material.006': 'light_tail',
      'Material.015': 'light_tail',
      'Material.004': 'light_tail',
      'Material.002': 'trim',
      Metal: 'trim',
      Black: 'trim',
      Black_metal: 'trim',
    },
    cockpit: {
      width: 1.92, height: 1.45, cowlZ: -0.56, headerZ: 0.06, cowlY: 0.98,
      seat: seat(0.41, 1.13, 0.24, 0.41, 0.21, 0.36, 0.63, 0.26),
      cockpitArchetype: 'euro-driver-cockpit', drivetrainKind: 'ice', defaultHex: '#d9381e', paintFinish: 'metallic',
    },
  },

  // 3. 1968 Chevrolet Chevelle SS 396
  {
    id: 'chevelle_ss_68',
    rawDir: 'chevy-chevelle-ss-1968',
    forward: '+z',
    targetLength: 5.006,
    targetTris: 28000,
    maxPaintTris: 14000,
    includeWheelChrome: true,
    // Strip the 3D ground watermark text ("Sketchfab.com/RobinMikArt") along left rocker
    skipNodes: ['Text.007_bulb_0'],
    forgeSpokedWheels: { design: 'five', widthFront: 0.24, widthRear: 0.26, rimRatio: 0.56, dish: 0.030 },
    rules: {
      PAINT: 'paint',
      chrome: 'chrome',
      plastoc: 'trim',
      tyre_texture_bake: 'tire',
      glass: 'glass',
      headlight: 'light_head',
      bulb: 'light_head',
      taillight: 'light_tail',
      plate: 'chrome',
      Material: 'chrome',
    },
    cockpit: {
      width: 1.92, height: 1.36, cowlZ: -0.54, headerZ: 0.08, cowlY: 0.94,
      seat: seat(0.40, 1.08, 0.24, 0.42, 0.22, 0.39, 0.64, 0.28),
      cockpitArchetype: 'classic-gt-wood', drivetrainKind: 'ice', defaultHex: '#1d4d8f', paintFinish: 'metallic',
    },
  },

  // 4. 1980 Chevrolet El Camino SS
  {
    id: 'el_camino_80',
    rawDir: 'chevy-el-camino-1980',
    forward: '+z',
    targetLength: 5.120,
    targetTris: 22000,
    maxPaintTris: 10000,
    includeWheelChrome: true,
    forgeSpokedWheels: { design: 'five', widthFront: 0.23, widthRear: 0.25, rimRatio: 0.56, dish: 0.028 },
    rules: {
      Paint: 'paint',
      Paint2: 'trim',
      Chrome: 'chrome',
      Plastic: 'trim',
      Black: 'trim',
      Glass: 'glass',
      Lights: 'light_head',
      Taillights: 'light_tail',
      Indicator: 'light_amber',
      Plate: 'chrome',
      Logo: 'chrome',
    },
    boxSlotRules: [
      { maxY: 0.72, minX: -1.05, maxX: -0.55, minZ: -2.05, maxZ: -1.05, fromSlots: ['trim', 'chrome'], slot: 'tire' },
      { maxY: 0.72, minX: 0.55, maxX: 1.05, minZ: -2.05, maxZ: -1.05, fromSlots: ['trim', 'chrome'], slot: 'tire' },
      { maxY: 0.72, minX: -1.05, maxX: -0.55, minZ: 0.85, maxZ: 1.85, fromSlots: ['trim', 'chrome'], slot: 'tire' },
      { maxY: 0.72, minX: 0.55, maxX: 1.05, minZ: 0.85, maxZ: 1.85, fromSlots: ['trim', 'chrome'], slot: 'tire' },
    ],
    cockpit: {
      width: 1.83, height: 1.38, cowlZ: -0.54, headerZ: 0.04, cowlY: 0.94,
      seat: seat(0.40, 1.09, 0.20, 0.42, 0.22, 0.38, 0.64, 0.28),
      cockpitArchetype: 'classic-gt-wood', drivetrainKind: 'ice', defaultHex: '#8c1b22', paintFinish: 'metallic',
    },
  },

  // 5. 1966 Ford GT40 Mk I (Le Mans Legend — RHD!)
  {
    id: 'ford_gt40_mk1',
    rawDir: 'ford-gt40-mk1',
    forward: '+z',
    targetLength: 4.064,
    targetTris: 26000,
    maxPaintTris: 14000,
    dropDeepInteriorOnHeavy: true,
    forgeSpokedWheels: { design: 'mesh', widthFront: 0.24, widthRear: 0.29, rimRatio: 0.58, dish: 0.036 },
    rules: {
      car_body: 'paint',
      tires: 'tire',
      steel: 'chrome',
      'steel.001': 'trim',
      material_0: 'interior',
      Material: 'trim',
      'Material.001': 'trim',
      'Material.002': 'light_tail',
      'Material.003': 'light_head',
      glass: 'glass',
      'glass.001': 'glass_clear',
      mirror: 'chrome',
    },
    cockpit: {
      width: 1.78, height: 1.04, cowlZ: -0.50, headerZ: 0.08, cowlY: 0.78,
      seat: seat(-0.36, 0.89, 0.16, 0.42, 0.22, 0.34, 0.62, 0.24),
      cockpitArchetype: 'ferrari-f40-carbon', drivetrainKind: 'ice', defaultHex: '#6eb4d6', paintFinish: 'solid',
    },
  },

  // 6. 1965 Shelby Cobra 427 S/C (NEW MAKE: Shelby — mounted on forged Halibrand wheels!)
  {
    id: 'shelby_cobra_427',
    rawDir: 'shelby-cobra-427',
    forward: '+z',
    targetLength: 4.020,
    targetTris: 26000,
    maxPaintTris: 14000,
    recomputePaintNormals: true,
    syntheticWheels: {
      frontAxleZ: -1.31, rearAxleZ: 0.97, track: 1.48, tireRadius: 0.315, bodyLiftY: 0.16,
      design: 'mesh', widthFront: 0.24, widthRear: 0.28, rimRatio: 0.56, dish: 0.036,
    },
    rules: {
      Main_body: 'paint',
      Secondary_body: 'paint_secondary',
      Exhaust: 'exhaust',
      'Chrome.002': 'chrome',
      Chrome: 'chrome',
      'Chrome.001': 'chrome',
      Air_intakes: 'trim',
      Seating: 'interior',
      Interior_base: 'interior',
      Emission: 'trim',
      'Material.017': 'trim',
      'Material.018': 'chrome',
      'Material.020': 'chrome',
      'Material.022': 'interior',
      'Material.023': 'chrome',
      'Material.024': 'interior',
      Intermittent: 'light_amber',
      Stop: 'light_tail',
      Glass: 'glass',
    },
    cockpit: {
      width: 1.72, height: 1.18, cowlZ: -0.46, headerZ: 0.04, cowlY: 0.84,
      seat: seat(0.36, 0.98, 0.26, 0.41, 0.22, 0.36, 0.62, 0.28),
      cockpitArchetype: 'classic-gt-wood', drivetrainKind: 'ice', defaultHex: '#153978', paintFinish: 'metallic',
    },
  },

  // 7. 1933 Ford 3-Window Coupe Hot Rod (swapped in for open-door Mach 1!)
  {
    id: 'ford_coupe_33',
    rawDir: 'ford-coupe-33-hotrod',
    forward: '-x',
    targetLength: 4.180,
    targetTris: 24000,
    maxPaintTris: 12000,
    splitLightsByZ: ['light_head'],
    groundWheels: true,
    rules: {
      fordcoupe_body: 'paint',
      fordcoupe_bottom: 'undercarriage',
      fordcoupe_chrome: 'chrome',
      fordcoupe_grill: 'chrome',
      fordcoupe_interior: 'interior',
      fordcoupe_glass: 'glass',
      fordcoupe_headlights: 'light_head',
      tire: 'tire',
      material: 'rim',
    },
    cockpit: {
      width: 1.66, height: 1.48, cowlZ: -0.44, headerZ: 0.06, cowlY: 1.04,
      seat: seat(0.36, 1.18, 0.28, 0.41, 0.22, 0.38, 0.62, 0.28),
      cockpitArchetype: 'classic-gt-wood', drivetrainKind: 'ice', defaultHex: '#181a22', paintFinish: 'solid',
    },
  },

  // 8. 1965 Pontiac GTO 389 Tri-Power (exact -142.05° de-skewed from raw 38° pose!)
  {
    id: 'pontiac_gto_65',
    rawDir: 'pontiac-gto-1965',
    yawDeg: -142.05,
    targetLength: 5.235,
    targetTris: 26000,
    maxPaintTris: 14000,
    includeWheelChrome: true,
    forgeSpokedWheels: { design: 'five', widthFront: 0.23, widthRear: 0.25, rimRatio: 0.56, dish: 0.028 },
    rules: {
      carpaint: 'paint',
      chrome: 'chrome',
      tires: 'tire',
      glass: 'glass',
      taillight: 'light_tail',
      headlightbulb: 'light_head',
      headlightassembly: 'chrome',
      parkinglight: 'light_amber',
      gto_badge: 'chrome',
      GTO_bar001__0: 'trim',
    },
    cockpit: {
      width: 1.86, height: 1.36, cowlZ: -0.54, headerZ: 0.08, cowlY: 0.94,
      seat: seat(0.40, 1.08, 0.24, 0.42, 0.22, 0.39, 0.64, 0.28),
      cockpitArchetype: 'classic-gt-wood', drivetrainKind: 'ice', defaultHex: '#8e1b24', paintFinish: 'metallic',
    },
  },

  // 9. 1987 Pontiac Fiero GT (Mid-Engine 80s Wedge!)
  {
    id: 'pontiac_fiero_gt',
    rawDir: 'pontiac-fiero-gt-1987',
    forward: '+z',
    targetLength: 4.194,
    targetTris: 26000,
    maxPaintTris: 14000,
    dropDeepInteriorOnHeavy: true,
    groundWheels: true,
    rules: {
      Metall: 'paint',
      Plastic: 'trim',
      deffuse: 'interior',
      'Tires-Front': 'tire',
      Tires2: 'tire',
      Spicy: 'rim',
      Spicy02: 'rim',
      Spicy03: 'rim',
      Glass: 'glass',
      Steklo: 'glass',
      Backfary: 'light_tail',
      'Front-fary': 'light_head',
      headlight: 'light_head',
      headlight2: 'light_head',
      Glushitel: 'exhaust',
      Dniwe: 'undercarriage',
      emblem: 'chrome',
      Part01_0: 'chrome',
      'pepsi.002': 'trim',
      material: 'trim',
      'Material.003': 'trim',
      'whs.001': 'trim',
    },
    cockpit: {
      width: 1.75, height: 1.19, cowlZ: -0.50, headerZ: 0.06, cowlY: 0.85,
      seat: seat(0.37, 0.98, 0.22, 0.41, 0.21, 0.36, 0.62, 0.26),
      cockpitArchetype: 'jdm-80s-analog', drivetrainKind: 'ice', defaultHex: '#b82428', paintFinish: 'solid',
    },
  },

  // 10. 1957 Chevrolet Bel Air Hardtop
  {
    id: 'chevy_bel_air_57',
    rawDir: 'chevy-bel-air-1957',
    forward: '-x',
    targetLength: 5.080,
    targetTris: 26000,
    maxPaintTris: 13000,
    dropDeepInteriorOnHeavy: true,
    skipNodes: ['Object_32', 'Object_33'], // 62k-tri overlapping fine grille backing mesh (Object_34 grille bar kept!)
    includeWheelChrome: true,
    forgeSpokedWheels: { design: 'mesh', widthFront: 0.22, widthRear: 0.22, rimRatio: 0.56, dish: 0.026 },
    rules: {
      wire_028089177: 'paint',
      wire_224086086: 'chrome',
      wire_134110008: 'tire',
      wire_229166215: 'glass',
      wire_006134006: 'light_tail',
      wire_134006006: 'light_head',
      wire_087224198: 'interior',
      wire_177028149: 'trim',
      wire_143224087: 'interior',
      wire_224198087: 'chrome',
    },
    cockpit: {
      width: 1.88, height: 1.52, cowlZ: -0.54, headerZ: 0.06, cowlY: 1.02,
      seat: seat(0.41, 1.18, 0.22, 0.42, 0.23, 0.40, 0.64, 0.30),
      cockpitArchetype: 'classic-gt-wood', drivetrainKind: 'ice', defaultHex: '#46a6a8', paintFinish: 'solid',
    },
  },

  // 11. 1959 Cadillac Eldorado Biarritz (Iconic Tailfins!)
  {
    id: 'cadillac_eldorado_59',
    rawDir: 'cadillac-eldorado-1959',
    forward: '+z',
    targetLength: 5.715,
    targetTris: 28000,
    maxPaintTris: 14000,
    skipMaterials: ['cadillac7VRayMtl9SG', 'cadillac7lambert14SG'],
    includeWheelChrome: true,
    groundWheels: true,
    rules: {
      cadillac7Car_Ref_ShaderSG: 'paint',
      cadillac7blinn8SG: 'chrome',
      cadillac7pTorus4_blinnSG: 'tire',
      cadillac7VRayMtl7SG: 'glass',
      cadillac7pasted__Car_lamp_behindSG: 'light_tail',
      cadillac7pasted__pasted__Car_lamp_behindSG: 'light_tail',
      cadillac7Car_lampSG: 'light_head',
      cadillac7pasted__Car_lampSG: 'light_amber',
      cadillac7pasted__Car_lamp_underSG: 'light_reverse',
      cadillac7remork_avant1_blinnSG: 'chrome',
      cadillac7lambert8SG: 'paint_secondary',
      cadillac7lambert11SG: 'trim',
      cadillac7blinn4SG: 'interior',
      cadillac7blinn5SG: 'chrome',
      cadillac7blinn6SG: 'chrome',
      cadillac7blinn7SG: 'chrome',
      cadillac7VRayMtl10SG: 'chrome',
      cadillac7VRayMtl11SG: 'chrome',
    },
    cockpit: {
      width: 2.04, height: 1.38, cowlZ: -0.58, headerZ: 0.06, cowlY: 0.96,
      seat: seat(0.43, 1.10, 0.24, 0.43, 0.23, 0.41, 0.65, 0.30),
      cockpitArchetype: 'rolls-luxury-wood', drivetrainKind: 'ice', defaultHex: '#e8a8b4', paintFinish: 'pearl',
    },
  },

  // 12. 1971 Oldsmobile Cutlass Supreme 442 (NEW MAKE: Oldsmobile!)
  {
    id: 'oldsmobile_cutlass_71',
    rawDir: 'oldsmobile-cutlass-1971',
    forward: '-z',
    targetLength: 5.171,
    targetTris: 28000,
    maxPaintTris: 14000,
    skipMaterials: ['M_Dome'],
    splitTireFromRimRatio: 0.60,
    splitLightsByZ: ['light_head'],
    groundWheels: true,
    rules: {
      M_Paint: 'paint',
      M_Chrome: 'chrome',
      M_Badge: 'chrome',
      M_Black: 'trim',
      M_Glass: 'glass',
      M_Lights: 'light_head',
      M_Wheel: 'rim',
      M_License: 'chrome',
    },
    cockpit: {
      width: 1.94, height: 1.36, cowlZ: -0.54, headerZ: 0.08, cowlY: 0.94,
      seat: seat(0.41, 1.08, 0.24, 0.42, 0.22, 0.39, 0.64, 0.28),
      cockpitArchetype: 'classic-gt-wood', drivetrainKind: 'ice', defaultHex: '#2c5a3f', paintFinish: 'metallic',
    },
  },

  // 13. 2019 Ford F-150 Raptor SuperCrew
  {
    id: 'ford_f150_raptor',
    rawDir: 'ford-f150-raptor',
    forward: '+z',
    targetLength: 5.890,
    targetTris: 28000,
    maxPaintTris: 13000,
    dropDeepInteriorOnHeavy: true,
    groundWheels: true,
    rules: {
      Body: 'paint',
      Body_black: 'trim',
      Body_benne: 'trim',
      Chassis: 'undercarriage',
      Dessous: 'undercarriage',
      Plastique_noir: 'trim',
      Plastique_red: 'trim',
      Black: 'trim',
      Metal_noir: 'trim',
      Metal_alu: 'chrome',
      Chrome: 'chrome',
      Miroir: 'chrome',
      Logo_FORD: 'chrome',
      Pneus: 'tire',
      Jante: 'rim',
      Jante_ecrou: 'rim',
      Disk: 'brake_disc',
      Frein: 'caliper',
      Vitres: 'glass',
      Vitres_ar: 'glass',
      Vitre_toit: 'glass',
      Phare: 'light_head',
      Phare_blanc: 'light_head',
      Phare_optique: 'light_head',
      Phare_orange: 'light_amber',
      Phare_orange_gla: 'light_amber',
      Phare_glass: 'glass_clear',
      Phare_plastique: 'trim',
      Feux_red_chrome: 'light_tail',
      Feux_red_glass: 'light_tail',
      Feux_red_light: 'light_tail',
      Feux_stop: 'light_tail',
      Feux_blanc: 'light_reverse',
      Feux_orange: 'light_amber',
      Feux_orange_glas: 'light_amber',
      Feux_retro: 'light_amber',
      Feux_glass: 'glass_clear',
      Feux_chrome: 'chrome',
      Interieur: 'interior',
      Interieur_cuir: 'interior',
      Interieur_gris: 'interior',
      Interieur_carbon: 'interior',
      Interieur_consol: 'interior',
      Interieur_sol: 'interior',
      Interieur_speed: 'interior',
    },
    cockpit: {
      width: 2.19, height: 1.99, cowlZ: -0.68, headerZ: -0.06, cowlY: 1.32,
      seat: seat(0.45, 1.56, 0.04, 0.44, 0.24, 0.39, 0.68, 0.30),
      cockpitArchetype: 'luxury-suv-wide', drivetrainKind: 'ice', defaultHex: '#18549c', paintFinish: 'metallic',
    },
  },

  // 14. 1990 Chevrolet Silverado 1500 GMT400
  {
    id: 'chevy_silverado_90',
    rawDir: 'chevy-silverado-1990',
    forward: '+z',
    targetLength: 5.410,
    targetTris: 28000,
    maxPaintTris: 18000,
    // Skip ONLY whole raw wheel primitives (tire + rim + hubcap + bolts) cleanly without touching a single fender or door panel!
    skipPrimitiveBoxes: [
      { minX: -0.96, maxX: -0.65, minY: -0.05, maxY: 0.82, minZ: -2.30, maxZ: -1.45 },
      { minX: 0.65, maxX: 0.96, minY: -0.05, maxY: 0.82, minZ: -2.30, maxZ: -1.45 },
      { minX: -0.96, maxX: -0.65, minY: -0.05, maxY: 0.82, minZ: 1.08, maxZ: 1.93 },
      { minX: 0.65, maxX: 0.96, minY: -0.05, maxY: 0.82, minZ: 1.08, maxZ: 1.93 },
    ],
    syntheticWheels: {
      frontAxleZ: -1.875, rearAxleZ: 1.505, track: 1.62, tireRadius: 0.395, bodyLiftY: 0,
      design: 'five', widthFront: 0.255, widthRear: 0.255, rimRatio: 0.54, dish: 0.028,
    },
    rules: {
      // SketchUp outer body shell (fenders, hood, doors, extended cab, bed, tailgate) is material_4 (15.3k tris)!
      material_4: 'paint',
      material_2: 'trim',
      material: 'trim',
      material_3: 'chrome',
      material_5: 'undercarriage',
      material_1: 'glass',
      material_10: 'glass',
      material_6: 'light_tail',
      material_18: 'light_amber',
      material_17: 'light_head',
      material_19: 'chrome',
      material_11: 'chrome',
      material_13: 'chrome',
      material_15: 'chrome',
      material_14: 'chrome',
      material_12: 'trim',
      material_16: 'trim',
      material_7: 'chrome',
      material_20: 'chrome',
      material_0: 'interior',
      material_8: 'trim',
      material_9: 'trim',
    },
    cockpit: {
      width: 1.96, height: 1.80, cowlZ: -0.62, headerZ: -0.04, cowlY: 1.24,
      seat: seat(0.43, 1.46, 0.04, 0.44, 0.24, 0.40, 0.66, 0.30),
      cockpitArchetype: 'kei-pickup-util', drivetrainKind: 'ice', defaultHex: '#8d7d52', paintFinish: 'metallic',
    },
  },

  // 15. 2016 Jeep Wrangler Rubicon JK 2-Door
  {
    id: 'jeep_wrangler_jk',
    rawDir: 'jeep-wrangler-jk',
    forward: '+z',
    targetLength: 4.173,
    targetTris: 28000,
    maxPaintTris: 14000,
    // Skip ground plane + hollow open tailgate spare drum cleanly
    skipMaterials: ['blinn18'],
    skipNodes: ['polySurface853_blinn12_0'],
    forgeSpokedWheels: { design: 'five', widthFront: 0.275, widthRear: 0.275, rimRatio: 0.52, dish: 0.028 },
    rules: {
      aiCarPaint1: 'paint',
      jeep_wrangler_aiStandardSurface4: 'tire',
      aiStandardSurface5: 'rim',
      blinn5: 'trim',
      blinn12: 'trim',
      blinn3: 'trim',
      blinn15: 'trim',
      blinn16: 'chrome',
      blinn17: 'chrome',
      aiStandardSurface11: 'trim',
      aiStandardSurface12: 'trim',
      aiStandardSurface13: 'chrome', // front bumper tow hooks
      aiStandardSurface10: 'light_amber',
      aiStandardSurface9: 'light_tail', // rear Wrangler taillights (+z) -> vivid red!
      aiStandardSurface6: 'glass',
      phong1: 'glass',
      jeep_wrangler_aiStandardSurface3: 'chrome',
      jeep_wrangler_aiStandardSurface2: 'chrome',
      numberplate: 'chrome',
    },
    nodeRules: [
      // Iconic twin round Wrangler front headlights (pSphere3 at -z) -> crisp white LED!
      { match: /^pSphere3_/, slot: 'light_head' },
    ],
    cockpit: {
      width: 1.87, height: 1.84, cowlZ: -0.48, headerZ: -0.02, cowlY: 1.28,
      seat: seat(0.41, 1.48, 0.14, 0.42, 0.24, 0.38, 0.65, 0.30),
      cockpitArchetype: 'kei-pickup-util', drivetrainKind: 'ice', defaultHex: '#c43222', paintFinish: 'solid',
    },
  },

  // 16. 2020 Tesla Model S Performance (Bay Area Silicon Valley Icon!)
  {
    id: 'tesla_model_s',
    rawDir: 'tesla-model-s',
    forward: '-x',
    targetLength: 4.979,
    targetTris: 26000,
    maxPaintTris: 13000,
    recomputePaintNormals: true,
    forgeSpokedWheels: { design: 'twin5', widthFront: 0.255, widthRear: 0.275, rimRatio: 0.68, dish: 0.022 },
    rules: {
      metalic: 'paint',
      metalic_0: 'paint',
      metalic_1: 'paint',
      metalic_2: 'paint',
      metalic_3: 'paint',
      metalic_4: 'paint',
      Box001__0: 'chrome',
      carrosseria: 'chrome',
      goma_roda: 'tire',
      croma_roda: 'rim',
      vidre: 'glass',
      contornvidre: 'trim',
      davant: 'trim',
      maneta: 'chrome',
      mirall: 'chrome',
      peke: 'light_amber',
      '08_-_Default': 'light_tail',
      Material_612: 'light_head',
      Material_613: 'light_head',
      Material_614: 'chrome',
    },
    nodeRules: [
      { match: /^(Plane019|Object001|1_|2_|5_|6_)/i, slot: 'light_head' },
      { match: /^Plane018/i, slot: 'light_tail' },
      { match: /^Box0(15|16)/i, slot: 'light_amber' },
    ],
    cockpit: {
      width: 1.96, height: 1.44, cowlZ: -0.58, headerZ: 0.00, cowlY: 0.94,
      seat: seat(0.39, 1.14, 0.16, 0.40, 0.21, 0.36, 0.62, 0.25),
      cockpitArchetype: 'rivian-dual-wood', drivetrainKind: 'ev', defaultHex: '#b81d24', paintFinish: 'metallic',
    },
  },

  // 17. 2020 Tesla Model X Performance (Bay Area Silicon Valley Icon!)
  {
    id: 'tesla_model_x',
    rawDir: 'tesla-model-x',
    forward: '+z',
    targetLength: 5.037,
    targetTris: 28000,
    maxPaintTris: 14000,
    skipMaterials: ['ground'],
    // Drop ALL 12 raw wheel/rim nodes cleanly so ZERO floating rim rings remain, then mount 22" forged Tesla Turbine alloys!
    skipNodes: [
      'Object_97', 'Object_98', 'Object_100', 'Object_103', 'Object_106', 'Object_109',
      'Object_112', 'Object_113', 'Object_115', 'Object_116', 'Object_118', 'Object_119',
    ],
    syntheticWheels: {
      frontAxleZ: -1.48, rearAxleZ: 1.48, track: 1.72, tireRadius: 0.395, bodyLiftY: 0.19,
      design: 'twin5', widthFront: 0.27, widthRear: 0.29, rimRatio: 0.68, dish: 0.024,
    },
    rules: {
      car_paint: 'paint',
      'car_paint.001': 'paint',
      rubber: 'trim',
      'rubber.001': 'trim',
      dark_metal: 'trim',
      metal: 'chrome',
      glass: 'glass',
      window: 'glass',
      Material: 'light_tail',
      'Material.002': 'light_head',
      'Material.003': 'chrome',
      'Material.001': 'chrome',
      emmision: 'light_amber',
    },
    nodeRules: [
      // Outer LED headlight (Object_63) & taillight (Object_21) covers were dark tinted 'glass' hiding the LEDs inside!
      { match: /^Object_63$/, slot: 'light_head' },
      { match: /^Object_21$/, slot: 'light_tail' },
    ],
    cockpit: {
      width: 2.00, height: 1.68, cowlZ: -0.60, headerZ: -0.02, cowlY: 1.14,
      seat: seat(0.41, 1.32, 0.14, 0.41, 0.22, 0.37, 0.63, 0.26),
      cockpitArchetype: 'rivian-dual-wood', drivetrainKind: 'ev', defaultHex: '#eef1f6', paintFinish: 'pearl',
    },
  },

  // 18. 1980 Caterham Super 7 (NEW MAKE: Caterham — authentic RHD open-wheel!)
  {
    id: 'caterham_super7',
    rawDir: 'caterham-super-7',
    forward: '+z',
    targetLength: 3.380,
    targetTris: 26000,
    maxPaintTris: 13000,
    caliperSlotsOnly: true,
    caliperMaxR: 0.65,
    groundWheels: true,
    rules: {
      Paint: 'paint',
      Tire: 'tire',
      Tread: 'tire',
      material: 'rim',
      Wheel_bolt: 'rim',
      Disk: 'brake_disc',
      Caliper: 'caliper',
      Brake_pads: 'caliper',
      Glass: 'glass',
      Headlights: 'light_head',
      Turn_lights: 'light_amber',
      turn_lights: 'light_amber',
      tail_lights: 'light_tail',
      Reflector: 'light_tail',
      Revese_light: 'light_reverse',
      exhaust: 'exhaust',
      Grill: 'chrome',
      Metal_parts: 'chrome',
      Iron_parts: 'chrome',
      Mirror: 'chrome',
      Logo: 'chrome',
      Fuel_cap: 'chrome',
      roll_bar: 'trim',
      Coil: 'trim',
      Seat: 'interior',
      Interior: 'interior',
      Misc: 'trim',
      Colored_parts: 'trim',
      Handle: 'interior',
      Steering_bar: 'interior',
      Steering_stuff: 'interior',
      Steering_shaft: 'interior',
      Speedometer: 'interior',
      Speedometer_glass: 'glass_clear',
      Speedometer_needle: 'interior',
    },
    nodeRules: [
      // Keep front cycle fenders on body_shell so paint fenders never try to enter caliper/wheel!
      { match: /WheelBrake/i, matMatch: /^Paint$/i, slot: 'paint', markWheel: false },
    ],
    boxSlotRules: [
      // Strip coplanar rear-fender chrome stone-guard plates (z-fight Paint rear fenders underneath!)
      { minZ: 0.72, maxZ: 0.88, minY: 0.20, maxY: 0.62, minX: 0.48, maxX: 0.84, fromSlots: ['chrome'], slot: '__skip__' },
      { minZ: 0.72, maxZ: 0.88, minY: 0.20, maxY: 0.62, minX: -0.84, maxX: -0.48, fromSlots: ['chrome'], slot: '__skip__' },
    ],
    cockpit: {
      width: 1.57, height: 1.12, cowlZ: -0.44, headerZ: 0.04, cowlY: 0.78,
      seat: seat(-0.32, 0.90, 0.34, 0.40, 0.21, 0.32, 0.60, 0.25),
      cockpitArchetype: 'classic-gt-wood', drivetrainKind: 'ice', defaultHex: '#0f4c3a', paintFinish: 'solid',
    },
  },

  // 19. 2015 Smart Fortwo Passion (NEW MAKE: Smart!)
  {
    id: 'smart_fortwo',
    rawDir: 'smart-fortwo',
    forward: '-z',
    targetLength: 2.695,
    targetTris: 26000,
    maxPaintTris: 12000,
    groundWheels: true,
    rules: {
      new_body_D_Albedo: 'paint',
      Ceramiks1: 'paint_secondary',
      Ceramiks: 'paint_secondary',
      Ceramiks2: 'trim',
      Jantes: 'rim',
      Pneus: 'tire',
      Vitres: 'glass',
      Vitres_noir: 'glass',
      Vitres_sun: 'glass',
      Joint_de_vitre: 'trim',
      Plastique_noir: 'trim',
      Partie_noir: 'trim',
      'Essuies-glace': 'trim',
      Plaque_fortow: 'trim',
      Plaque_blanc: 'chrome',
      Dessous: 'undercarriage',
      Miroir: 'chrome',
      chrome_go: 'chrome',
      Phare: 'light_head',
      Phare_ampoule: 'light_head',
      Phare_vitre: 'glass_clear',
      Feux_rouge_stop: 'light_tail',
      Feux_blanc: 'light_reverse',
      Feux_orange: 'light_amber',
      Interieur: 'interior',
      Leather__br: 'interior',
      Interieur_gris: 'interior',
      Interieur_noir: 'interior',
      Siges_noir: 'interior',
      Compteur: 'interior',
    },
    cockpit: {
      width: 1.66, height: 1.55, cowlZ: -0.42, headerZ: 0.02, cowlY: 1.08,
      seat: seat(0.36, 1.24, 0.14, 0.38, 0.21, 0.35, 0.60, 0.28),
      cockpitArchetype: 'commuter-practical', drivetrainKind: 'ice', defaultHex: '#f5b800', paintFinish: 'solid',
    },
  },

  // 20. 1992 Ford E-350 Type III Box Ambulance
  {
    id: 'ambulance_92',
    rawDir: 'american-ambulance-92',
    forward: '-x',
    targetLength: 6.250,
    targetTris: 26000,
    maxPaintTris: 12000,
    splitTireFromRimRatio: 0.56,
    splitLightsByZ: ['light_head'],
    groundWheels: true,
    rules: {
      Body: 'paint',
      UCB_BOTTOM: 'trim',
      Material_31: 'interior',
      RB7_StampedHorace: 'rim',
      SHVAN95_HEADLIGHTS: 'light_head',
      GENERIC_BADGES: 'chrome',
      UCB_GLASS_CLEAN: 'glass',
      Numberplates: 'chrome',
    },
    cockpit: {
      width: 2.38, height: 2.68, cowlZ: -1.78, headerZ: -1.26, cowlY: 1.50,
      seat: seat(0.56, 1.84, -1.06, 0.44, 0.26, 0.42, 0.70, 0.34),
      cockpitArchetype: 'bus-commercial', drivetrainKind: 'ice', defaultHex: '#f4f6f9', paintFinish: 'solid',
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
  const selected = args.length ? WAVE6C_CARS.filter((c) => args.includes(c.id)) : WAVE6C_CARS
  if (!selected.length) {
    console.log('No matching Wave 6C car IDs.')
    return
  }

  const results = []
  for (const job of selected) {
    const dir = join(RAW_ROOT, job.rawDir)
    const files = existsSync(dir) ? readdirSync(dir) : []
    const f = files.find((x) => x.endsWith('.glb')) || files.find((x) => x.endsWith('.gltf'))
    if (!f) { console.error(`MISSING RAW MODEL: ${dir}`); continue }

    const srcDoc = await io.read(join(dir, f))
    const buildPass = async (tightFactor = 1.0, tightPaintCap = null, posBits = 14, errVal = 0.020, simpRims = false) => {
      const { outDoc, matCache, deferredWheelSpec } = buildCleanNormalizedDoc(srcDoc, job)
      await outDoc.transform(dedup(), prune({ keepAttributes: true }))
      let curTris = countTris(outDoc)
      const targetTris = Math.round((job.targetTris ?? 26000) * tightFactor)
      if (curTris > targetTris || (job.maxPaintTris && curTris > job.maxPaintTris)) {
        await simplifyProtected(outDoc, { ...job, simplifyWheelRims: simpRims || job.simplifyWheelRims }, targetTris, errVal, tightPaintCap)
      }
      // Append crisp untouched forged/synthetic wheels AFTER body simplification!
      if (deferredWheelSpec) appendForgedWheels(outDoc, matCache, deferredWheelSpec)
      await outDoc.transform(
        dedup(),
        prune({ keepAttributes: true }),
        quantize({ quantizePosition: posBits, quantizeNormal: 10, quantizeTexcoord: 12 }),
        meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
      )
      return outDoc
    }

    const outDir = join(OUT_ROOT, job.id)
    mkdirSync(outDir, { recursive: true })
    const extPath = join(outDir, 'exterior.glb')

    let extDoc = await buildPass(1.0, null, 14, 0.022, false)
    await io.write(extPath, extDoc)
    let kb = +(statSync(extPath).size / 1024).toFixed(1)

    const maxExtKB = job.maxExteriorKB ?? 505
    if (kb > maxExtKB) {
      const factor = Math.max(0.24, (360 / kb))
      const paintCap = Math.min(job.maxPaintTris ?? 13000, Math.max(7000, Math.round(12000 * (430 / kb))))
      extDoc = await buildPass(factor, paintCap, 13, 0.065, true)
      await io.write(extPath, extDoc)
      kb = +(statSync(extPath).size / 1024).toFixed(1)
    }
    if (kb > maxExtKB) {
      const factor = Math.max(0.10, (200 / kb))
      extDoc = await buildPass(factor, 7500, 12, 0.45, true)
      await io.write(extPath, extDoc)
      kb = +(statSync(extPath).size / 1024).toFixed(1)
    }

    // Forge matching bespoke 3D cockpit.glb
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

    const qa = await auditBuiltCar(io, job.id)
    const status = qa.issues.length ? `WARN [${qa.issues.join(', ')}]` : 'PASS'
    console.log(
      `[${status}] ${job.id.padEnd(22)} ext:${String(qa.extKB).padStart(5)} KB + cp:${String(qa.cpKB).padStart(4)} KB = ${String(qa.totKB).padStart(5)} KB | dim:${qa.dims.join('x').padEnd(14)} y0:${qa.yMin} | drift:${qa.maxDrift}m orb:${qa.maxRollOrbit}m bnc:${qa.maxRollBounce}m paint:${qa.paintTris} flip:${qa.flipPct}%`,
    )
    results.push(qa)
  }

  const bad = results.filter((r) => r.issues.length)
  console.log(`\nWave 6C built ${results.length} cars. Max combined: ${Math.max(...results.map((r) => r.totKB), 0)} KB. Issues: ${bad.length}`)
  if (bad.length) process.exitCode = 1
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
