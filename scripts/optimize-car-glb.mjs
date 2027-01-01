#!/usr/bin/env node
// Node 24+ CLI tool to inspect, normalize real-world dimensions/orientation/ground
// contact, validate automotiveShader material slots & wheel/cockpit nodes, apply
// built-in KHR_draco_mesh_compression (using Three.js's local draco_encoder.js,
// or external gltf-transform if installed), repack cleanly, and enforce the
// <600 KB per-car GLB budget for Open Roads: Bay Area.
//
// Usage:
//   node scripts/optimize-car-glb.mjs <input.glb|.gltf> [options]
//   Options:
//     --out <path.glb>             Write normalized/optimized GLB (omit to inspect only)
//     --length <m>                 Target real-world length along Z (uniform scale)
//     --width <m>                  Expected width for proportion validation
//     --height <m>                 Expected height for proportion validation
//     --forward <-z|+z|+x|-x>      Source forward axis (default: -z)
//     --no-normalize               Skip centering/grounding/scaling wrapper
//     --budget <kb>                Max KB budget (default: 600)
//     --compress <auto|draco|meshopt|none>  Compression mode (default: auto = built-in Draco)
//     --pos-bits <n>               Draco position quantization bits (default: 13)
//     --norm-bits <n>              Draco normal quantization bits (default: 9)
//     --uv-bits <n>                Draco UV quantization bits (default: 11)
//     --strip-extras               Drop COLOR_0 / TANGENT / extra UVs
//     --strip-textures             Strip embedded textures when PBR material slots replace them
//     --strict                     Exit non-zero if over budget
//     --json                       Output JSON report only

import { readFileSync, writeFileSync, mkdirSync, statSync, unlinkSync, existsSync } from 'node:fs'
import { dirname, extname, resolve, basename, join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const __dirname = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(__dirname, '..')

const GLB_MAGIC = 0x46546c67 // 'glTF'
const GLB_VERSION = 2
const CHUNK_JSON = 0x4e4f534a // 'JSON'
const CHUNK_BIN = 0x004e4942 // 'BIN\0'

const COMPONENT_SIZES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }
const TYPE_COUNTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 }
const NORM_DIVISOR = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 }

// Mirrors src/cars/automotiveShader.ts classifyMaterialSlot
function classifySlot(materialName = '', meshName = '') {
  const key = `${materialName} ${meshName}`.toLowerCase()
  if (/paint_secondary|secondary_paint|roof_paint|two_tone|accent_paint|stripe/.test(key)) return 'paint_secondary'
  if (/headlight_lens|lamp_lens|glass_clear|clear_glass|lens_clear|light_cover/.test(key)) return 'glass_clear'
  if (/light_head|headlight|headlamp|head_lamp|front_lamp|drl|foglight|fog_light/.test(key)) return 'light_head'
  if (/light_tail|taillight|taillamp|tail_lamp|brake_light|brakelight|brake_lamp|rear_light|rear_lamp|stoplight|lightbar_rear/.test(key)) return 'light_tail'
  if (/light_amber|indicator|turn_signal|blinker|sidemarker|amber/.test(key)) return 'light_amber'
  if (/light_reverse|reverse_light|backup_light/.test(key)) return 'light_reverse'
  if (/caliper|brembo/.test(key)) return 'caliper'
  if (/brake_disc|rotor|brake_disk|disc_brake/.test(key)) return 'brake_disc'
  if (/tire|tyre|tread|sidewall/.test(key)) return 'tire'
  if (/(?:^|[\s._-])rim(?:$|[\s._-]|mtl|s)|wheel_alloy|alloy|spoke|hubcap|wheel_metal|wheel_rim/.test(key)) return 'rim'
  if (/carbon|cf_|kevlar/.test(key)) return 'carbon'
  if (/exhaust|muffler|tailpipe/.test(key)) return 'exhaust'
  if (/chrome|mirror_glass|badge|emblem|logo|silver_trim|brightwork/.test(key)) return 'chrome'
  if (/glass|window|windshield|windscreen|sunroof|glazing/.test(key)) return 'glass'
  if (/interior|cabin|seat|dash|cockpit|steering/.test(key)) return 'interior'
  if (/undercarriage|underbody|chassis|floorpan|wheelwell|arch_liner/.test(key)) return 'undercarriage'
  if (/trim|grille|grill|plastic|diffuser|splitter|vent|wiper|rubber|seal|molding|black_gloss|pillar_black|mudflap|bumper_black|license/.test(key))
    return 'trim'
  if (/paint|car_paint|carpaint|body_color|clearcoat|exterior|hood|bonnet|fender|door|roof|trunk|bumper|spoiler|wing|shell|chassis_body|\bbody\b/.test(key))
    return 'paint'
  return 'trim'
}

const WHEEL_PATTERNS = {
  fl: /(?:^|[\s._-])(?:wheel|tire|tyre|rim)[\s._-]*(?:fl|lf|front[\s._-]*left)|(?:^|[\s._-])(?:fl|lf|front[\s._-]*left)[\s._-]*(?:wheel|tire|tyre|rim|steer)/i,
  fr: /(?:^|[\s._-])(?:wheel|tire|tyre|rim)[\s._-]*(?:fr|rf|front[\s._-]*right)|(?:^|[\s._-])(?:fr|rf|front[\s._-]*right)[\s._-]*(?:wheel|tire|tyre|rim|steer)/i,
  rl: /(?:^|[\s._-])(?:wheel|tire|tyre|rim)[\s._-]*(?:rl|lr|rear[\s._-]*left|back[\s._-]*left)|(?:^|[\s._-])(?:rl|lr|rear[\s._-]*left|back[\s._-]*left)[\s._-]*(?:wheel|tire|tyre|rim|steer)/i,
  rr: /(?:^|[\s._-])(?:wheel|tire|tyre|rim)[\s._-]*(?:rr|rb|rear[\s._-]*right|back[\s._-]*right)|(?:^|[\s._-])(?:rr|rb|rear[\s._-]*right|back[\s._-]*right)[\s._-]*(?:wheel|tire|tyre|rim|steer)/i,
}

const COCKPIT_PATTERNS = {
  steeringWheel: /steering_wheel|steering|wheel_rim|steer_wheel/i,
  gaugeCluster: /gauge|cluster|instrument|dash_screen|speedo|tach/i,
  centerScreen: /center_screen|infotainment|nav_screen|touchscreen|mmi|display_center/i,
  mirrorLeft: /mirror_left|driver_mirror|mirror_lens_l/i,
}

// --- Minimal 4x4 column-major matrix math ---

function mat4Identity() {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
}

function mat4Mul(a, b) {
  const out = new Array(16).fill(0)
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      out[col * 4 + row] =
        a[0 * 4 + row] * b[col * 4 + 0] +
        a[1 * 4 + row] * b[col * 4 + 1] +
        a[2 * 4 + row] * b[col * 4 + 2] +
        a[3 * 4 + row] * b[col * 4 + 3]
    }
  }
  return out
}

function mat4FromTRS(t = [0, 0, 0], r = [0, 0, 0, 1], s = [1, 1, 1]) {
  const [x, y, z, w] = r
  const x2 = x + x, y2 = y + y, z2 = z + z
  const xx = x * x2, xy = x * y2, xz = x * z2
  const yy = y * y2, yz = y * z2, zz = z * z2
  const wx = w * x2, wy = w * y2, wz = w * z2
  const [sx, sy, sz] = s
  return [
    (1 - (yy + zz)) * sx, (xy + wz) * sx, (xz - wy) * sx, 0,
    (xy - wz) * sy, (1 - (xx + zz)) * sy, (yz + wx) * sy, 0,
    (xz + wy) * sz, (yz - wx) * sz, (1 - (xx + yy)) * sz, 0,
    t[0], t[1], t[2], 1,
  ]
}

function nodeLocalMatrix(node) {
  if (node.matrix && node.matrix.length === 16) return node.matrix
  return mat4FromTRS(node.translation, node.rotation, node.scale)
}

function transformPoint(m, x, y, z) {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12],
    m[1] * x + m[5] * y + m[9] * z + m[13],
    m[2] * x + m[6] * y + m[10] * z + m[14],
  ]
}

function readGltfOrGlb(inputPath) {
  const abs = resolve(inputPath)
  const ext = extname(abs).toLowerCase()
  const raw = readFileSync(abs)
  if (ext === '.glb') {
    if (raw.length < 20) throw new Error('GLB file too short')
    const magic = raw.readUInt32LE(0)
    const version = raw.readUInt32LE(4)
    if (magic !== GLB_MAGIC || version !== GLB_VERSION) {
      throw new Error(`Invalid GLB header (magic=0x${magic.toString(16)}, version=${version})`)
    }
    let offset = 12
    let json = null
    let bin = Buffer.alloc(0)
    while (offset + 8 <= raw.length) {
      const len = raw.readUInt32LE(offset)
      const type = raw.readUInt32LE(offset + 4)
      const body = raw.subarray(offset + 8, offset + 8 + len)
      if (type === CHUNK_JSON) json = JSON.parse(body.toString('utf8'))
      else if (type === CHUNK_BIN) bin = Buffer.from(body)
      offset += 8 + len
    }
    if (!json) throw new Error('GLB missing JSON chunk')
    return { json, buffers: [bin], fileBytes: raw.length }
  }

  const json = JSON.parse(raw.toString('utf8'))
  const baseDir = dirname(abs)
  const buffers = (json.buffers ?? []).map((b) => {
    if (!b.uri) return Buffer.alloc(b.byteLength ?? 0)
    if (b.uri.startsWith('data:')) {
      const comma = b.uri.indexOf(',')
      return Buffer.from(b.uri.slice(comma + 1), 'base64')
    }
    return readFileSync(resolve(baseDir, b.uri))
  })
  const totalBytes = raw.length + buffers.reduce((s, buf) => s + buf.length, 0)
  return { json, buffers, fileBytes: totalBytes }
}

function readAccessorFloatArray(json, buffers, accessorIndex) {
  const acc = json.accessors?.[accessorIndex]
  if (!acc || acc.bufferView === undefined) return null
  const bv = json.bufferViews[acc.bufferView]
  if (!bv || bv.extensions?.EXT_meshopt_compression) return null
  const buf = buffers[bv.buffer ?? 0]
  if (!buf) return null
  const compCount = TYPE_COUNTS[acc.type] ?? 1
  const compSize = COMPONENT_SIZES[acc.componentType] ?? 4
  const stride = bv.byteStride || compCount * compSize
  const start = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0)
  const out = new Float32Array(acc.count * compCount)
  const div = acc.normalized ? (NORM_DIVISOR[acc.componentType] ?? 1) : 1

  for (let i = 0; i < acc.count; i++) {
    const base = start + i * stride
    if (base + compCount * compSize > buf.length) return null
    for (let c = 0; c < compCount; c++) {
      const o = base + c * compSize
      let val = 0
      switch (acc.componentType) {
        case 5126: val = buf.readFloatLE(o); break
        case 5120: val = buf.readInt8(o) / div; break
        case 5121: val = buf.readUInt8(o) / div; break
        case 5122: val = buf.readInt16LE(o) / div; break
        case 5123: val = buf.readUInt16LE(o) / div; break
        case 5125: val = buf.readUInt32LE(o); break
      }
      out[i * compCount + c] = val
    }
  }
  return out
}

function readAccessorIndices(json, buffers, accessorIndex) {
  const acc = json.accessors?.[accessorIndex]
  if (!acc || acc.bufferView === undefined) return null
  const bv = json.bufferViews[acc.bufferView]
  if (!bv || bv.extensions?.EXT_meshopt_compression) return null
  const buf = buffers[bv.buffer ?? 0]
  if (!buf) return null
  const compSize = COMPONENT_SIZES[acc.componentType] ?? 2
  const stride = bv.byteStride || compSize
  const start = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0)
  const out = new Uint32Array(acc.count)
  for (let i = 0; i < acc.count; i++) {
    const o = start + i * stride
    if (o + compSize > buf.length) return null
    if (acc.componentType === 5121) out[i] = buf.readUInt8(o)
    else if (acc.componentType === 5123) out[i] = buf.readUInt16LE(o)
    else if (acc.componentType === 5125) out[i] = buf.readUInt32LE(o)
    else return null
  }
  return out
}

function readAccessorBounds(json, buffers, accessorIndex) {
  const acc = json.accessors?.[accessorIndex]
  if (!acc) return null
  if (Array.isArray(acc.min) && Array.isArray(acc.max) && acc.min.length >= 3 && acc.max.length >= 3) {
    const div = acc.normalized ? (NORM_DIVISOR[acc.componentType] ?? 1) : 1
    return {
      min: [acc.min[0] / div, acc.min[1] / div, acc.min[2] / div],
      max: [acc.max[0] / div, acc.max[1] / div, acc.max[2] / div],
    }
  }
  const arr = readAccessorFloatArray(json, buffers, accessorIndex)
  if (!arr || arr.length < 3) return null
  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < arr.length; i += 3) {
    if (arr[i] < min[0]) min[0] = arr[i]
    if (arr[i + 1] < min[1]) min[1] = arr[i + 1]
    if (arr[i + 2] < min[2]) min[2] = arr[i + 2]
    if (arr[i] > max[0]) max[0] = arr[i]
    if (arr[i + 1] > max[1]) max[1] = arr[i + 1]
    if (arr[i + 2] > max[2]) max[2] = arr[i + 2]
  }
  return Number.isFinite(min[0]) ? { min, max } : null
}

function inspectAsset(json, buffers, fileBytes, opts) {
  const nodes = json.nodes ?? []
  const meshes = json.meshes ?? []
  const materials = json.materials ?? []
  const accessors = json.accessors ?? []
  const images = json.images ?? []
  const scenes = json.scenes ?? []
  const sceneIdx = json.scene ?? 0
  const rootIndices = scenes[sceneIdx]?.nodes ?? nodes.map((_, i) => i)

  let triangles = 0
  let vertices = 0
  let primitives = 0
  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  const wheelNodes = { fl: null, fr: null, rl: null, rr: null }
  const cockpitNodes = { steeringWheel: null, gaugeCluster: null, centerScreen: null, mirrorLeft: null }
  const slotCounts = {}
  const materialBindings = []

  function expandCorners(m, b) {
    for (const x of [b.min[0], b.max[0]]) {
      for (const y of [b.min[1], b.max[1]]) {
        for (const z of [b.min[2], b.max[2]]) {
          const [tx, ty, tz] = transformPoint(m, x, y, z)
          if (tx < min[0]) min[0] = tx
          if (ty < min[1]) min[1] = ty
          if (tz < min[2]) min[2] = tz
          if (tx > max[0]) max[0] = tx
          if (ty > max[1]) max[1] = ty
          if (tz > max[2]) max[2] = tz
        }
      }
    }
  }

  function visit(nodeIdx, parentMat) {
    const node = nodes[nodeIdx]
    if (!node) return
    const world = mat4Mul(parentMat, nodeLocalMatrix(node))
    const name = node.name ?? ''

    for (const [corner, rx] of Object.entries(WHEEL_PATTERNS)) {
      if (!wheelNodes[corner] && rx.test(name)) wheelNodes[corner] = name
    }
    for (const [part, rx] of Object.entries(COCKPIT_PATTERNS)) {
      if (!cockpitNodes[part] && rx.test(name)) cockpitNodes[part] = name
    }

    if (node.mesh !== undefined && meshes[node.mesh]) {
      const mesh = meshes[node.mesh]
      const meshName = mesh.name ?? name
      for (const [corner, rx] of Object.entries(WHEEL_PATTERNS)) {
        if (!wheelNodes[corner] && rx.test(meshName)) wheelNodes[corner] = meshName
      }
      for (const [part, rx] of Object.entries(COCKPIT_PATTERNS)) {
        if (!cockpitNodes[part] && rx.test(meshName)) cockpitNodes[part] = meshName
      }

      for (const prim of mesh.primitives ?? []) {
        primitives++
        const posIdx = prim.attributes?.POSITION
        if (posIdx !== undefined && accessors[posIdx]) {
          vertices += accessors[posIdx].count ?? 0
          const b = readAccessorBounds(json, buffers, posIdx)
          if (b) expandCorners(world, b)
        }
        if (prim.indices !== undefined && accessors[prim.indices]) {
          triangles += Math.floor((accessors[prim.indices].count ?? 0) / 3)
        } else if (posIdx !== undefined && accessors[posIdx]) {
          triangles += Math.floor((accessors[posIdx].count ?? 0) / 3)
        }
        const matName = prim.material !== undefined ? (materials[prim.material]?.name ?? `mat_${prim.material}`) : ''
        const slot = classifySlot(matName, meshName)
        slotCounts[slot] = (slotCounts[slot] ?? 0) + 1
        if (materialBindings.length < 64 && !materialBindings.some((m) => m.material === matName && m.mesh === meshName)) {
          materialBindings.push({ material: matName || '(unnamed)', mesh: meshName || '(unnamed)', slot })
        }
      }
    }

    for (const child of node.children ?? []) visit(child, world)
  }

  for (const idx of rootIndices) visit(idx, mat4Identity())

  const validBounds = Number.isFinite(min[0])
  const size = validBounds ? [max[0] - min[0], max[1] - min[1], max[2] - min[2]] : [0, 0, 0]
  const extensionsUsed = json.extensionsUsed ?? []
  const sizeKB = +(fileBytes / 1024).toFixed(1)
  const warnings = []

  if (sizeKB > opts.budget) {
    warnings.push(`Over budget: ${sizeKB} KB > ${opts.budget} KB target`)
  }
  if (triangles > 80000) {
    warnings.push(`High triangle count (${triangles.toLocaleString()}); recommend < 45k tris for smooth web perf`)
  }
  if (images.length > 0) {
    warnings.push(`Contains ${images.length} embedded/referenced texture(s); prefer PBR material slots where possible`)
  }
  if (validBounds && Math.abs(min[1]) > 0.03) {
    warnings.push(`Ground offset yMin=${min[1].toFixed(3)}m (should be 0.000m)`)
  }
  if (opts.length && validBounds && Math.abs(size[2] - opts.length) > 0.08) {
    warnings.push(`Length Z=${size[2].toFixed(3)}m differs from target ${opts.length}m`)
  }
  if (opts.width && validBounds && Math.abs(size[0] - opts.width) > 0.14) {
    warnings.push(`Width X=${size[0].toFixed(3)}m differs from expected ${opts.width}m`)
  }
  if (opts.height && validBounds && Math.abs(size[1] - opts.height) > 0.14) {
    warnings.push(`Height Y=${size[1].toFixed(3)}m differs from expected ${opts.height}m`)
  }

  return {
    fileKB: sizeKB,
    budgetKB: opts.budget,
    withinBudget: sizeKB <= opts.budget,
    nodes: nodes.length,
    meshes: meshes.length,
    primitives,
    vertices,
    triangles,
    materials: materials.length,
    images: images.length,
    extensionsUsed,
    bounds: validBounds ? { min: min.map((n) => +n.toFixed(4)), max: max.map((n) => +n.toFixed(4)) } : null,
    dimensions: { widthX: +size[0].toFixed(3), heightY: +size[1].toFixed(3), lengthZ: +size[2].toFixed(3) },
    wheelNodes,
    cockpitNodes,
    slotCounts,
    materialBindings,
    warnings,
  }
}

function forwardQuat(axis) {
  switch (axis) {
    case '+z': return [0, 1, 0, 0]
    case '+x': return [0, Math.SQRT1_2, 0, Math.SQRT1_2]
    case '-x': return [0, -Math.SQRT1_2, 0, Math.SQRT1_2]
    case '-z':
    default: return [0, 0, 0, 1]
  }
}

function applyNormalizeWrapper(json, buffers, opts) {
  if (opts.noNormalize) return
  const sceneIdx = json.scene ?? 0
  if (!json.scenes?.[sceneIdx]?.nodes?.length) return

  const q = forwardQuat(opts.forward)
  const tmpJson = structuredClone(json)
  const nodes = tmpJson.nodes ?? []
  const origRoots = tmpJson.scenes[sceneIdx].nodes
  const tempWrapIdx = nodes.length
  nodes.push({ name: '_tmp_rot', rotation: q, children: origRoots })
  tmpJson.nodes = nodes
  tmpJson.scenes[sceneIdx].nodes = [tempWrapIdx]
  const rotReport = inspectAsset(tmpJson, buffers, 0, opts)
  if (!rotReport.bounds) return

  const b = rotReport.bounds
  const sizeZ = b.max[2] - b.min[2]
  let scale = 1
  if (opts.length && sizeZ > 0.01) scale = opts.length / sizeZ

  const cx = ((b.min[0] + b.max[0]) / 2) * scale
  const cz = ((b.min[2] + b.max[2]) / 2) * scale
  const minY = b.min[1] * scale

  const alreadyIdentity =
    opts.forward === '-z' &&
    Math.abs(scale - 1) < 0.002 &&
    Math.abs(cx) < 0.002 &&
    Math.abs(cz) < 0.002 &&
    Math.abs(minY) < 0.002
  if (alreadyIdentity) return

  const realNodes = (json.nodes ??= [])
  const wrapIdx = realNodes.length
  const wrapNode = {
    name: 'NormalizedCarRoot',
    children: json.scenes[sceneIdx].nodes,
    translation: [-cx, -minY, -cz],
    scale: [scale, scale, scale],
  }
  if (opts.forward !== '-z') wrapNode.rotation = q
  realNodes.push(wrapNode)
  json.scenes[sceneIdx].nodes = [wrapIdx]
}

// --- Built-in KHR_draco_mesh_compression via Three.js's local draco_encoder.js ---

let dracoModCache = null
function loadLocalDracoEncoder() {
  if (dracoModCache) return dracoModCache
  const encoderPath = join(REPO_ROOT, 'node_modules/three/examples/jsm/libs/draco/gltf/draco_encoder.js')
  if (!existsSync(encoderPath)) return null
  const code = readFileSync(encoderPath, 'utf8')
  const ctx = {
    console, Math, Int8Array, Uint8Array, Int16Array, Uint16Array, Int32Array,
    Uint32Array, Float32Array, Float64Array, ArrayBuffer, DataView, Buffer, process,
  }
  vm.runInNewContext(code, ctx)
  dracoModCache = ctx.DracoEncoderModule({})
  return dracoModCache
}

function applyBuiltInDraco(json, buffers, opts) {
  const exts = json.extensionsUsed ?? []
  if (exts.includes('KHR_draco_mesh_compression') || exts.includes('EXT_meshopt_compression')) {
    return null // already compressed
  }
  const draco = loadLocalDracoEncoder()
  if (!draco) return null

  const outJson = structuredClone(json)
  const outBuffers = buffers.slice()
  const extraViews = []
  let encodedPrims = 0

  for (const mesh of outJson.meshes ?? []) {
    for (const prim of mesh.primitives ?? []) {
      if ((prim.mode ?? 4) !== 4) continue // TRIANGLES only
      const posIdx = prim.attributes?.POSITION
      if (posIdx === undefined) continue
      const pos = readAccessorFloatArray(outJson, outBuffers, posIdx)
      if (!pos || pos.length < 9) continue
      const numVerts = pos.length / 3

      let indices = prim.indices !== undefined ? readAccessorIndices(outJson, outBuffers, prim.indices) : null
      if (!indices) {
        indices = new Uint32Array(numVerts)
        for (let i = 0; i < numVerts; i++) indices[i] = i
      }
      const numFaces = Math.floor(indices.length / 3)
      if (numFaces < 1) continue

      const builder = new draco.MeshBuilder()
      const dMesh = new draco.Mesh()
      const attrIds = {}

      builder.AddFacesToMesh(dMesh, numFaces, indices)
      attrIds.POSITION = builder.AddFloatAttributeToMesh(dMesh, draco.POSITION, numVerts, 3, pos)

      const normIdx = prim.attributes?.NORMAL
      if (normIdx !== undefined) {
        const norm = readAccessorFloatArray(outJson, outBuffers, normIdx)
        if (norm && norm.length === numVerts * 3) {
          attrIds.NORMAL = builder.AddFloatAttributeToMesh(dMesh, draco.NORMAL, numVerts, 3, norm)
        }
      }

      const uvIdx = prim.attributes?.TEXCOORD_0
      if (uvIdx !== undefined && !opts.stripTextures) {
        const uv = readAccessorFloatArray(outJson, outBuffers, uvIdx)
        if (uv && uv.length === numVerts * 2) {
          attrIds.TEXCOORD_0 = builder.AddFloatAttributeToMesh(dMesh, draco.TEX_COORD, numVerts, 2, uv)
        }
      }

      const encoder = new draco.Encoder()
      encoder.SetEncodingMethod(draco.MESH_EDGEBREAKER_ENCODING)
      encoder.SetSpeedOptions(5, 5)
      encoder.SetAttributeQuantization(draco.POSITION, opts.posBits)
      encoder.SetAttributeQuantization(draco.NORMAL, opts.normBits)
      encoder.SetAttributeQuantization(draco.TEX_COORD, opts.uvBits)

      const encoded = new draco.DracoInt8Array()
      const byteLen = encoder.EncodeMeshToDracoBuffer(dMesh, encoded)
      if (byteLen > 0) {
        const bytes = Buffer.allocUnsafe(byteLen)
        for (let i = 0; i < byteLen; i++) bytes[i] = encoded.GetValue(i) & 0xff

        const bufIdx = outBuffers.length
        outBuffers.push(bytes)
        const viewIdx = (outJson.bufferViews ??= []).length
        outJson.bufferViews.push({ buffer: bufIdx, byteOffset: 0, byteLength: byteLen })
        extraViews.push(viewIdx)

        // Attach KHR_draco_mesh_compression extension & detach raw bufferViews on accessors
        prim.extensions = {
          ...(prim.extensions ?? {}),
          KHR_draco_mesh_compression: {
            bufferView: viewIdx,
            attributes: attrIds,
          },
        }
        // Keep only encoded attributes so unencoded attributes don't break Draco vertex reordering
        const nextAttrs = {}
        for (const k of Object.keys(attrIds)) nextAttrs[k] = prim.attributes[k]
        prim.attributes = nextAttrs
        encodedPrims++
      }

      draco.destroy(encoded)
      draco.destroy(encoder)
      draco.destroy(dMesh)
      draco.destroy(builder)
    }
  }

  if (encodedPrims === 0) return null

  // Detach raw bufferViews from accessors used exclusively by Draco-compressed primitives
  const rawUsedAccessors = new Set()
  const dracoAccessors = new Set()
  for (const mesh of outJson.meshes ?? []) {
    for (const prim of mesh.primitives ?? []) {
      const isDraco = !!prim.extensions?.KHR_draco_mesh_compression
      const target = isDraco ? dracoAccessors : rawUsedAccessors
      if (prim.indices !== undefined) target.add(prim.indices)
      for (const idx of Object.values(prim.attributes ?? {})) target.add(idx)
    }
  }
  for (const accIdx of dracoAccessors) {
    if (rawUsedAccessors.has(accIdx)) continue
    const acc = outJson.accessors?.[accIdx]
    if (acc) {
      delete acc.bufferView
      delete acc.byteOffset
    }
  }

  outJson.extensionsUsed = [...new Set([...(outJson.extensionsUsed ?? []), 'KHR_draco_mesh_compression'])]
  outJson.extensionsRequired = [...new Set([...(outJson.extensionsRequired ?? []), 'KHR_draco_mesh_compression'])]
  return { json: outJson, buffers: outBuffers, encodedPrims }
}

function repackGlb(json, buffers, stripExtras, stripTextures) {
  const outJson = structuredClone(json)
  delete outJson.cameras
  delete outJson.animations

  if (stripExtras && outJson.meshes) {
    for (const mesh of outJson.meshes) {
      for (const prim of mesh.primitives ?? []) {
        if (prim.attributes) {
          delete prim.attributes.TANGENT
          delete prim.attributes.COLOR_0
          delete prim.attributes.TEXCOORD_1
        }
      }
    }
  }

  if (stripTextures) {
    delete outJson.textures
    delete outJson.images
    delete outJson.samplers
    for (const mat of outJson.materials ?? []) {
      if (mat.pbrMetallicRoughness) {
        delete mat.pbrMetallicRoughness.baseColorTexture
        delete mat.pbrMetallicRoughness.metallicRoughnessTexture
      }
      delete mat.normalTexture
      delete mat.occlusionTexture
      delete mat.emissiveTexture
    }
  }

  // Collect all bufferViews referenced by accessors, images, or Draco/Meshopt extensions
  const usedViews = new Set()
  const referencedAccessors = new Set()
  for (const mesh of outJson.meshes ?? []) {
    for (const prim of mesh.primitives ?? []) {
      if (prim.indices !== undefined) referencedAccessors.add(prim.indices)
      for (const idx of Object.values(prim.attributes ?? {})) referencedAccessors.add(idx)
      const dracoBv = prim.extensions?.KHR_draco_mesh_compression?.bufferView
      if (dracoBv !== undefined) usedViews.add(dracoBv)
    }
  }
  for (const accIdx of referencedAccessors) {
    const acc = outJson.accessors?.[accIdx]
    if (acc?.bufferView !== undefined) usedViews.add(acc.bufferView)
    if (acc?.sparse?.indices?.bufferView !== undefined) usedViews.add(acc.sparse.indices.bufferView)
    if (acc?.sparse?.values?.bufferView !== undefined) usedViews.add(acc.sparse.values.bufferView)
  }
  for (const img of outJson.images ?? []) {
    if (img.bufferView !== undefined) usedViews.add(img.bufferView)
  }
  if ((outJson.extensionsUsed ?? []).includes('EXT_meshopt_compression')) {
    for (let i = 0; i < (outJson.bufferViews ?? []).length; i++) usedViews.add(i)
  }

  const chunks = []
  let byteOffset = 0
  const oldToNewView = new Map()
  const newViews = []

  for (let i = 0; i < (outJson.bufferViews ?? []).length; i++) {
    if (!usedViews.has(i)) continue
    const bv = outJson.bufferViews[i]
    const srcBuf = buffers[bv.buffer ?? 0]
    const start = bv.byteOffset ?? 0
    const slice = srcBuf.subarray(start, start + bv.byteLength)

    const pad = (4 - (byteOffset % 4)) % 4
    if (pad) {
      chunks.push(Buffer.alloc(pad))
      byteOffset += pad
    }
    const nextView = { ...bv, buffer: 0, byteOffset }
    oldToNewView.set(i, newViews.length)
    newViews.push(nextView)
    chunks.push(slice)
    byteOffset += slice.length
  }

  const binPad = (4 - (byteOffset % 4)) % 4
  if (binPad) {
    chunks.push(Buffer.alloc(binPad))
    byteOffset += binPad
  }
  const binBuffer = Buffer.concat(chunks, byteOffset)

  if (outJson.bufferViews) {
    outJson.bufferViews = newViews
    outJson.buffers = [{ byteLength: binBuffer.length }]
  }
  for (const acc of outJson.accessors ?? []) {
    if (acc.bufferView !== undefined) acc.bufferView = oldToNewView.get(acc.bufferView) ?? acc.bufferView
    if (acc.sparse?.indices?.bufferView !== undefined) {
      acc.sparse.indices.bufferView = oldToNewView.get(acc.sparse.indices.bufferView) ?? acc.sparse.indices.bufferView
    }
    if (acc.sparse?.values?.bufferView !== undefined) {
      acc.sparse.values.bufferView = oldToNewView.get(acc.sparse.values.bufferView) ?? acc.sparse.values.bufferView
    }
  }
  for (const mesh of outJson.meshes ?? []) {
    for (const prim of mesh.primitives ?? []) {
      const ext = prim.extensions?.KHR_draco_mesh_compression
      if (ext && ext.bufferView !== undefined) {
        ext.bufferView = oldToNewView.get(ext.bufferView) ?? ext.bufferView
      }
    }
  }
  for (const img of outJson.images ?? []) {
    if (img.bufferView !== undefined) img.bufferView = oldToNewView.get(img.bufferView) ?? img.bufferView
  }

  const jsonRaw = Buffer.from(JSON.stringify(outJson), 'utf8')
  const jsonPad = (4 - (jsonRaw.length % 4)) % 4
  const jsonChunk = jsonPad ? Buffer.concat([jsonRaw, Buffer.alloc(jsonPad, 0x20)]) : jsonRaw

  const hasBin = binBuffer.length > 0
  const totalLen = 12 + 8 + jsonChunk.length + (hasBin ? 8 + binBuffer.length : 0)
  const header = Buffer.alloc(12)
  header.writeUInt32LE(GLB_MAGIC, 0)
  header.writeUInt32LE(GLB_VERSION, 4)
  header.writeUInt32LE(totalLen, 8)

  const jsonHdr = Buffer.alloc(8)
  jsonHdr.writeUInt32LE(jsonChunk.length, 0)
  jsonHdr.writeUInt32LE(CHUNK_JSON, 4)

  if (!hasBin) return Buffer.concat([header, jsonHdr, jsonChunk])

  const binHdr = Buffer.alloc(8)
  binHdr.writeUInt32LE(binBuffer.length, 0)
  binHdr.writeUInt32LE(CHUNK_BIN, 4)
  return Buffer.concat([header, jsonHdr, jsonChunk, binHdr, binBuffer])
}

function tryGltfTransform(glbPath, mode) {
  if (mode === 'none') return null
  try {
    execFileSync('gltf-transform', ['--version'], { stdio: 'ignore' })
  } catch {
    return null
  }
  const tmpOut = glbPath + '.opt.tmp.glb'
  try {
    const cmd = mode === 'draco' ? 'draco' : mode === 'meshopt' ? 'meshopt' : 'optimize'
    const args =
      cmd === 'optimize'
        ? ['optimize', glbPath, tmpOut, '--compress', 'meshopt', '--texture-compress', 'webp']
        : [cmd, glbPath, tmpOut]
    execFileSync('gltf-transform', args, { stdio: 'pipe' })
    const beforeSize = statSync(glbPath).size
    const afterSize = statSync(tmpOut).size
    if (afterSize > 0 && afterSize < beforeSize) {
      const buf = readFileSync(tmpOut)
      writeFileSync(glbPath, buf)
      unlinkSync(tmpOut)
      return { tool: `gltf-transform ${cmd}`, beforeKB: +(beforeSize / 1024).toFixed(1), afterKB: +(afterSize / 1024).toFixed(1) }
    }
    unlinkSync(tmpOut)
    return null
  } catch {
    try { unlinkSync(tmpOut) } catch { /* ignore */ }
    return null
  }
}

function parseArgs(argv) {
  const opts = {
    input: '',
    out: '',
    length: 0,
    width: 0,
    height: 0,
    forward: '-z',
    noNormalize: false,
    budget: 600,
    compress: 'auto',
    posBits: 13,
    normBits: 9,
    uvBits: 11,
    stripExtras: false,
    stripTextures: false,
    strict: false,
    json: false,
  }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (!a.startsWith('--') && !opts.input) opts.input = a
    else if (a === '--out') opts.out = argv[++i] ?? ''
    else if (a === '--length') opts.length = Number(argv[++i])
    else if (a === '--width') opts.width = Number(argv[++i])
    else if (a === '--height') opts.height = Number(argv[++i])
    else if (a === '--forward') opts.forward = argv[++i] ?? '-z'
    else if (a === '--no-normalize') opts.noNormalize = true
    else if (a === '--budget') opts.budget = Number(argv[++i]) || 600
    else if (a === '--compress') opts.compress = argv[++i] ?? 'auto'
    else if (a === '--pos-bits') opts.posBits = Number(argv[++i]) || 13
    else if (a === '--norm-bits') opts.normBits = Number(argv[++i]) || 9
    else if (a === '--uv-bits') opts.uvBits = Number(argv[++i]) || 11
    else if (a === '--strip-extras') opts.stripExtras = true
    else if (a === '--strip-textures') opts.stripTextures = true
    else if (a === '--strict') opts.strict = true
    else if (a === '--json') opts.json = true
  }
  return opts
}

function main() {
  const opts = parseArgs(process.argv.slice(2))
  if (!opts.input) {
    console.error('Usage: node scripts/optimize-car-glb.mjs <input.glb|.gltf> [--out output.glb] [--length m] [--width m] [--height m] [--forward -z|+z|+x|-x] [--budget 600] [--compress auto|draco|meshopt|none] [--strip-textures] [--strict] [--json]')
    process.exit(2)
  }

  const loaded = readGltfOrGlb(opts.input)
  const before = inspectAsset(loaded.json, loaded.buffers, loaded.fileBytes, opts)

  let after = before
  let compressionInfo = null
  if (opts.out) {
    applyNormalizeWrapper(loaded.json, loaded.buffers, opts)
    let workJson = loaded.json
    let workBuffers = loaded.buffers

    if (opts.compress === 'auto' || opts.compress === 'draco') {
      const dracoRes = applyBuiltInDraco(workJson, workBuffers, opts)
      if (dracoRes) {
        workJson = dracoRes.json
        workBuffers = dracoRes.buffers
        compressionInfo = { tool: `built-in draco (${dracoRes.encodedPrims} prims, q=${opts.posBits}/${opts.normBits}/${opts.uvBits})` }
      }
    }

    const packed = repackGlb(workJson, workBuffers, opts.stripExtras, opts.stripTextures)
    const outAbs = resolve(opts.out)
    mkdirSync(dirname(outAbs), { recursive: true })
    writeFileSync(outAbs, packed)

    if (!compressionInfo) {
      compressionInfo = tryGltfTransform(outAbs, opts.compress)
    }
    const reloaded = readGltfOrGlb(outAbs)
    after = inspectAsset(reloaded.json, reloaded.buffers, reloaded.fileBytes, opts)
  }

  const result = {
    input: basename(opts.input),
    output: opts.out || null,
    before,
    after: opts.out ? after : undefined,
    compression: compressionInfo,
  }

  if (opts.json) {
    console.log(JSON.stringify(result, null, 2))
  } else {
    const r = after
    const status = r.withinBudget ? 'PASS' : 'OVER-BUDGET'
    console.log(`[optimize-car-glb] ${opts.out || opts.input}  =>  ${status} (${r.fileKB} KB / ${r.budgetKB} KB)`)
    if (opts.out) {
      console.log(`  Size:       ${before.fileKB} KB -> ${r.fileKB} KB${compressionInfo ? ` (${compressionInfo.tool})` : ' (packed GLB)'}`)
    }
    console.log(`  Geometry:   ${r.meshes} meshes, ${r.primitives} prims, ${r.vertices.toLocaleString()} verts, ${r.triangles.toLocaleString()} tris`)
    console.log(`  Dimensions: W=${r.dimensions.widthX}m  H=${r.dimensions.heightY}m  L=${r.dimensions.lengthZ}m` + (r.bounds ? `  (yMin=${r.bounds.min[1]}m)` : ''))
    console.log(`  Slots:      ${Object.entries(r.slotCounts).map(([k, v]) => `${k}:${v}`).join(', ') || '(none)'}`)
    const wheelsFound = Object.entries(r.wheelNodes).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`)
    console.log(`  Wheels:     ${wheelsFound.length ? wheelsFound.join(', ') : '(none — static or procedural fallback)'}`)
    const cockpitFound = Object.entries(r.cockpitNodes).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`)
    if (cockpitFound.length) console.log(`  Cockpit:    ${cockpitFound.join(', ')}`)
    if (r.extensionsUsed.length) console.log(`  Extensions: ${r.extensionsUsed.join(', ')}`)
    for (const w of r.warnings) console.log(`  WARN:       ${w}`)
  }

  if (opts.strict && !after.withinBudget) {
    process.exit(1)
  }
}

main()
