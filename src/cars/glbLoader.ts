// Lazy GLTFLoader + DRACOLoader + MeshoptDecoder runtime for 1:1 GLB car
// exteriors. Normalizes orientation/scale/ground-contact, binds named material
// slots to automotiveShader, auto-repivots wheels & stationary brake calipers,
// computes taillight halo anchors, and extracts a clean hood mesh for onboard
// Hood & Cockpit views.
import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import type { Vehicle } from '../vehicles'
import {
  classifyMaterialSlot,
  createAutomotiveMaterialSet,
  createContactShadow,
  getAutomotiveEnvMap,
  type AutomotiveMaterialSet,
  type EnvPreset,
} from './automotiveShader'
import {
  getCarDefinition,
  resolveCarPaint,
  resolveCarPaintSwatch,
  type AutomotiveSlot,
  type CarGlbConfig,
  type PaintSwatch,
} from './registry'
import { design, type Design } from './shape'
import { addWheels } from './wheels'
import type { CarSurfaces } from './loader'
import { fitFor } from '../cockpit/fit'

export interface RiggedWheel {
  steer: T.Group
  roll: T.Group
  front: boolean
  restY: number
  index: 0 | 1 | 2 | 3
}

export interface BuiltGlbCar {
  root: T.Group
  body: T.Group
  wheels: RiggedWheel[]
  materials: AutomotiveMaterialSet
  surfaces: CarSurfaces
  design: Design
  buildHood: () => T.Group
  setPaint: (hex: string, swatch?: Partial<PaintSwatch>) => void
  setBraking: (braking: boolean, reversing?: boolean) => void
  setEnvMap: (envMap: T.Texture | null, intensity?: number) => void
  dispose: () => void
}

interface CachedExterior {
  template: T.Group
  tailAnchor: T.Vector3
  bounds: T.Box3
}

let sharedLoader: GLTFLoader | undefined

export function getSharedGltfLoader(): GLTFLoader {
  if (sharedLoader) return sharedLoader
  const loader = new GLTFLoader()
  const draco = new DRACOLoader()
  draco.setDecoderPath('/draco/')
  draco.preload()
  loader.setDRACOLoader(draco)
  loader.setMeshoptDecoder(MeshoptDecoder)
  sharedLoader = loader
  return loader
}

const exteriorCache = new Map<string, CachedExterior>()
const exteriorInflight = new Map<string, Promise<CachedExterior>>()

type CornerKey = 'fl' | 'fr' | 'rl' | 'rr'
const CORNER_ORDER: readonly CornerKey[] = ['fl', 'fr', 'rl', 'rr']

const WHEEL_PATTERNS: Record<CornerKey, RegExp> = {
  fl: /(?:^|[\s._-])(?:wheel|tire|tyre|rim)[\s._-]*(?:fl|lf|front[\s._-]*left)|(?:^|[\s._-])(?:fl|lf|front[\s._-]*left)[\s._-]*(?:wheel|tire|tyre|rim|steer)/i,
  fr: /(?:^|[\s._-])(?:wheel|tire|tyre|rim)[\s._-]*(?:fr|rf|front[\s._-]*right)|(?:^|[\s._-])(?:fr|rf|front[\s._-]*right)[\s._-]*(?:wheel|tire|tyre|rim|steer)/i,
  rl: /(?:^|[\s._-])(?:wheel|tire|tyre|rim)[\s._-]*(?:rl|lr|rear[\s._-]*left|back[\s._-]*left)|(?:^|[\s._-])(?:rl|lr|rear[\s._-]*left|back[\s._-]*left)[\s._-]*(?:wheel|tire|tyre|rim|steer)/i,
  rr: /(?:^|[\s._-])(?:wheel|tire|tyre|rim)[\s._-]*(?:rr|rb|rear[\s._-]*right|back[\s._-]*right)|(?:^|[\s._-])(?:rr|rb|rear[\s._-]*right|back[\s._-]*right)[\s._-]*(?:wheel|tire|tyre|rim|steer)/i,
}

const CALIPER_PATTERNS: Record<CornerKey, RegExp> = {
  fl: /(?:caliper|brake[\s._-]*caliper)[\s._-]*(?:fl|lf|front[\s._-]*left)|(?:fl|lf|front[\s._-]*left)[\s._-]*(?:caliper|brake)/i,
  fr: /(?:caliper|brake[\s._-]*caliper)[\s._-]*(?:fr|rf|front[\s._-]*right)|(?:fr|rf|front[\s._-]*right)[\s._-]*(?:caliper|brake)/i,
  rl: /(?:caliper|brake[\s._-]*caliper)[\s._-]*(?:rl|lr|rear[\s._-]*left)|(?:rl|lr|rear[\s._-]*left)[\s._-]*(?:caliper|brake)/i,
  rr: /(?:caliper|brake[\s._-]*caliper)[\s._-]*(?:rr|rb|rear[\s._-]*right)|(?:rr|rb|rear[\s._-]*right)[\s._-]*(?:caliper|brake)/i,
}

function normalizeExteriorScene(raw: T.Object3D, spec: Vehicle, config: CarGlbConfig): CachedExterior {
  const container = new T.Group()
  container.name = `glb-${spec.id}`

  const pivot = new T.Group()
  pivot.add(raw)

  // Rotate to game forward axis (-Z forward, +X right, +Y up)
  const axis = config.forwardAxis ?? '-z'
  if (axis === '+z') pivot.rotation.y = Math.PI
  else if (axis === '+x') pivot.rotation.y = Math.PI / 2
  else if (axis === '-x') pivot.rotation.y = -Math.PI / 2

  pivot.updateMatrixWorld(true)
  const rawBox = new T.Box3().setFromObject(pivot)
  const rawSize = rawBox.getSize(new T.Vector3())

  let scale = 1
  if (config.scaleOverride && config.scaleOverride > 0) {
    scale = config.scaleOverride
  } else if (config.autoNormalize !== false && rawSize.z > 0.05) {
    const ratio = spec.length / rawSize.z
    if (Math.abs(ratio - 1) > 0.015) scale = ratio
  }
  pivot.scale.setScalar(scale)
  pivot.updateMatrixWorld(true)

  const scaledBox = new T.Box3().setFromObject(pivot)
  const center = scaledBox.getCenter(new T.Vector3())
  pivot.position.set(-center.x, -scaledBox.min.y + (config.yOffset ?? 0), -center.z)
  container.add(pivot)
  container.updateMatrixWorld(true)

  // Mark geometries as shared template buffers & ensure normals exist.
  let tailX = spec.width * 0.36
  let tailY = Math.min(spec.height * 0.62, 0.88)
  let tailZ = spec.length * 0.49
  const tailBox = new T.Box3()
  let foundTail = false

  container.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return
    const geom = obj.geometry as T.BufferGeometry
    if (!geom.attributes.normal) geom.computeVertexNormals()
    geom.userData.sharedTemplate = true

    const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
    for (const m of mats) {
      const std = m as T.MeshStandardMaterial | undefined
      if (std?.map) std.map.userData.sharedTexture = true
      if (std?.normalMap) std.normalMap.userData.sharedTexture = true
      if (std?.emissiveMap) std.emissiveMap.userData.sharedTexture = true
    }
    const mat = mats[0]
    const slot = classifyMaterialSlot(mat?.name ?? '', obj.name, config.materialMap)
    if (slot === 'light_tail') {
      const b = new T.Box3().setFromObject(obj)
      if (!b.isEmpty()) {
        tailBox.union(b)
        foundTail = true
      }
    }
  })

  if (config.haloOffset) {
    tailX = Math.abs(config.haloOffset.x)
    tailY = config.haloOffset.y
    tailZ = config.haloOffset.z
  } else if (foundTail) {
    const tCenter = tailBox.getCenter(new T.Vector3())
    const tSize = tailBox.getSize(new T.Vector3())
    tailX = Math.max(spec.width * 0.22, tSize.x * 0.42)
    tailY = tCenter.y
    tailZ = tailBox.max.z + 0.045
  }

  const bounds = new T.Box3().setFromObject(container)
  return {
    template: container,
    tailAnchor: new T.Vector3(tailX, tailY, tailZ),
    bounds,
  }
}

export function isGlbExteriorLoaded(carId: string): boolean {
  return exteriorCache.has(carId)
}

export function getLoadedGlbExterior(carId: string): CachedExterior | undefined {
  return exteriorCache.get(carId)
}

export function preloadGlbExterior(spec: Vehicle, config: CarGlbConfig): Promise<CachedExterior> {
  const hit = exteriorCache.get(spec.id)
  if (hit) return Promise.resolve(hit)
  let pending = exteriorInflight.get(spec.id)
  if (!pending) {
    const loader = getSharedGltfLoader()
    pending = loader
      .loadAsync(config.exteriorUrl)
      .then((gltf) => {
        const normalized = normalizeExteriorScene(gltf.scene, spec, config)
        exteriorCache.set(spec.id, normalized)
        return normalized
      })
      .finally(() => {
        exteriorInflight.delete(spec.id)
      })
    exteriorInflight.set(spec.id, pending)
  }
  return pending
}

function isDescendantOf(child: T.Object3D, ancestor: T.Object3D): boolean {
  let p = child.parent
  while (p) {
    if (p === ancestor) return true
    p = p.parent
  }
  return false
}

function findCornerNode(
  root: T.Object3D,
  explicitName: string | undefined,
  pattern: RegExp,
  exclude: Set<T.Object3D>,
): T.Object3D | undefined {
  if (explicitName) {
    const exact = root.getObjectByName(explicitName)
    if (exact && !exclude.has(exact)) return exact
    const target = explicitName.toLowerCase()
    let ciMatch: T.Object3D | undefined
    root.traverse((o) => {
      if (!ciMatch && !exclude.has(o) && o.name.toLowerCase() === target) ciMatch = o
    })
    if (ciMatch) return ciMatch
  }
  // Prefer highest-level group/mesh whose name matches so a tire+rim parent group stays together
  let best: T.Object3D | undefined
  root.traverse((o) => {
    if (o === root || exclude.has(o) || !o.name) return
    if (pattern.test(o.name)) {
      if (!best || isDescendantOf(best, o)) best = o
    }
  })
  return best
}

function bindSlotMaterial(
  mesh: T.Mesh,
  origMat: T.Material | undefined,
  slot: AutomotiveSlot,
  materials: AutomotiveMaterialSet,
): T.Material {
  const hasUv = !!(mesh.geometry as T.BufferGeometry | undefined)?.attributes?.uv
  // Never bind UV-dependent carbon weave maps onto UV-less meshes
  const baseSlot = slot === 'carbon' && !hasUv ? materials.carbonNoUv : materials.slots[slot]
  // Never copy raw authored diffuse/normal maps onto paint slots (avoids noisy/stretched UV artifacts
  // on community CC-BY paint shells); preserve authored textures on non-paint meshes that have real UVs.
  if (slot === 'paint' || slot === 'paint_secondary' || !hasUv) {
    return baseSlot
  }

  const std = origMat as T.MeshStandardMaterial | undefined
  const hasMap = !!std?.map
  const hasNormal = !!std?.normalMap
  const hasEmissiveMap = !!std?.emissiveMap

  if (!hasMap && !hasNormal && !hasEmissiveMap) {
    return baseSlot
  }

  const custom = baseSlot.clone()
  if (hasMap && std?.map) {
    custom.map = std.map
    if (slot !== 'light_tail' && slot !== 'light_head') {
      custom.color.set('#ffffff')
    }
  }
  if (hasNormal && std?.normalMap) {
    custom.normalMap = std.normalMap
    custom.normalScale.copy(std.normalScale)
  }
  if (hasEmissiveMap && std?.emissiveMap) {
    custom.emissiveMap = std.emissiveMap
  }
  custom.userData.clonedInstanceMat = true
  if (slot === 'light_tail') materials.tailMaterials.push(custom)
  else if (slot === 'light_reverse') materials.reverseMaterials.push(custom)
  return custom
}

interface ClipVert {
  x: number
  y: number
  z: number
  nx: number
  ny: number
  nz: number
  u: number
  v: number
}

function clipPolyPlane(
  poly: ClipVert[],
  evalDist: (p: ClipVert) => number, // <= 0 is inside
): ClipVert[] {
  if (poly.length < 3) return []
  const out: ClipVert[] = []
  let prev = poly[poly.length - 1]
  let prevD = evalDist(prev)
  for (let i = 0; i < poly.length; i++) {
    const curr = poly[i]
    const currD = evalDist(curr)
    const prevIn = prevD <= 0
    const currIn = currD <= 0
    if (prevIn !== currIn) {
      const t = prevD / (prevD - currD)
      const nx = prev.nx + (curr.nx - prev.nx) * t
      const ny = prev.ny + (curr.ny - prev.ny) * t
      const nz = prev.nz + (curr.nz - prev.nz) * t
      const nLen = Math.hypot(nx, ny, nz) || 1
      out.push({
        x: prev.x + (curr.x - prev.x) * t,
        y: prev.y + (curr.y - prev.y) * t,
        z: prev.z + (curr.z - prev.z) * t,
        nx: nx / nLen,
        ny: ny / nLen,
        nz: nz / nLen,
        u: prev.u + (curr.u - prev.u) * t,
        v: prev.v + (curr.v - prev.v) * t,
      })
    }
    if (currIn) out.push(curr)
    prev = curr
    prevD = currD
  }
  return out
}

/**
 * Extracts a clean 1:1 hood + front fenders group from the GLB exterior for
 * onboard Hood and Cockpit views using exact Sutherland-Hodgman plane clipping
 * in body-local space so large hood triangles never drop out or form sawtooth seams.
 */
function extractHoodGroup(
  body: T.Group,
  clipZ: number,
  maxHoodY: number,
  config: CarGlbConfig,
): T.Group {
  const hood = new T.Group()
  hood.name = 'glb-hood'
  body.updateMatrixWorld(true)

  // Always extract in body-local space so buildHood() works identically
  // regardless of the car's world position, altitude, or heading.
  const invBodyMat = new T.Matrix4().copy(body.matrixWorld).invert()
  const tmpP = new T.Vector3()
  const tmpN = new T.Vector3()
  const localMat = new T.Matrix4()
  const normalMat = new T.Matrix3()
  const meshBox = new T.Box3()

  body.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return
    if (obj.name === 'contact-shadow') return
    const slot =
      (obj.userData.automotiveSlot as AutomotiveSlot | undefined) ??
      classifyMaterialSlot('', obj.name, config.materialMap)
    // Never include exterior glazing, interior shell, or rear optics in the forward hood rig
    if (
      slot === 'glass' ||
      slot === 'interior' ||
      slot === 'light_tail' ||
      slot === 'light_reverse' ||
      slot === 'undercarriage'
    ) {
      return
    }
    const geom = obj.geometry as T.BufferGeometry
    if (!geom.attributes.position) return
    if (!geom.boundingBox) geom.computeBoundingBox()
    if (!geom.boundingBox || geom.boundingBox.isEmpty()) return

    localMat.multiplyMatrices(invBodyMat, obj.matrixWorld)
    meshBox.copy(geom.boundingBox).applyMatrix4(localMat)
    if (meshBox.isEmpty() || meshBox.min.z > clipZ || meshBox.min.y > maxHoodY) return

    // Entire mesh is cleanly forward of the cowl & below roof/eye height -> shallow clone sharing geometry & live material!
    if (meshBox.max.z <= clipZ && meshBox.max.y <= maxHoodY) {
      const clone = new T.Mesh(geom, obj.material)
      clone.applyMatrix4(localMat)
      hood.add(clone)
      return
    }

    // Mesh crosses clipZ or maxHoodY -> exact Sutherland-Hodgman clip against z <= clipZ & y <= maxHoodY
    const pos = geom.attributes.position
    const norm = geom.attributes.normal
    const uv = geom.attributes.uv
    const index = geom.index
    normalMat.getNormalMatrix(localMat)

    const outPos: number[] = []
    const outNorm: number[] = []
    const outUv: number[] = []
    const triCount = index ? index.count / 3 : pos.count / 3

    const readVert = (idx: number): ClipVert => {
      tmpP.fromBufferAttribute(pos, idx).applyMatrix4(localMat)
      if (norm) {
        tmpN.fromBufferAttribute(norm, idx).applyMatrix3(normalMat).normalize()
      } else {
        tmpN.set(0, 1, 0)
      }
      return {
        x: tmpP.x,
        y: tmpP.y,
        z: tmpP.z,
        nx: tmpN.x,
        ny: tmpN.y,
        nz: tmpN.z,
        u: uv ? uv.getX(idx) : 0,
        v: uv ? uv.getY(idx) : 0,
      }
    }

    for (let t = 0; t < triCount; t++) {
      const i0 = index ? index.getX(t * 3) : t * 3
      const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1
      const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2
      const v0 = readVert(i0)
      const v1 = readVert(i1)
      const v2 = readVert(i2)
      if (v0.z > clipZ && v1.z > clipZ && v2.z > clipZ) continue
      if (v0.y > maxHoodY && v1.y > maxHoodY && v2.y > maxHoodY) continue

      let poly: ClipVert[] = [v0, v1, v2]
      if (v0.z > clipZ || v1.z > clipZ || v2.z > clipZ) {
        poly = clipPolyPlane(poly, (p) => p.z - clipZ)
        if (poly.length < 3) continue
      }
      if (poly.some((p) => p.y > maxHoodY)) {
        poly = clipPolyPlane(poly, (p) => p.y - maxHoodY)
        if (poly.length < 3) continue
      }

      const p0 = poly[0]
      for (let k = 1; k + 1 < poly.length; k++) {
        const p1 = poly[k]
        const p2 = poly[k + 1]
        outPos.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z)
        if (norm) outNorm.push(p0.nx, p0.ny, p0.nz, p1.nx, p1.ny, p1.nz, p2.nx, p2.ny, p2.nz)
        if (uv) outUv.push(p0.u, p0.v, p1.u, p1.v, p2.u, p2.v)
      }
    }

    if (outPos.length >= 9) {
      const sliced = new T.BufferGeometry()
      sliced.setAttribute('position', new T.Float32BufferAttribute(outPos, 3))
      if (outNorm.length === outPos.length) {
        sliced.setAttribute('normal', new T.Float32BufferAttribute(outNorm, 3))
      } else {
        sliced.computeVertexNormals()
      }
      if (outUv.length === (outPos.length / 3) * 2) {
        sliced.setAttribute('uv', new T.Float32BufferAttribute(outUv, 2))
      }
      const mesh = new T.Mesh(sliced, obj.material)
      hood.add(mesh)
    }
  })

  return hood
}

export function buildGlbExterior(
  spec: Vehicle,
  config: CarGlbConfig,
  options?: { paint?: string; preset?: EnvPreset; envMap?: T.Texture | null },
): BuiltGlbCar {
  const cached = exteriorCache.get(spec.id)
  if (!cached) {
    throw new Error(`GLB exterior for "${spec.id}" is not loaded yet. Call preloadVehicle(spec) first.`)
  }

  const paintHex = options?.paint ?? resolveCarPaint(spec)
  const paintSwatch = resolveCarPaintSwatch(spec, paintHex)
  const materials = createAutomotiveMaterialSet({
    paintHex,
    paintSwatch,
    caliperColor: config.caliperColor,
    preset: options?.preset ?? 'sunset',
    envMap: options?.envMap,
  })

  const d = design(spec)
  // Cap hood extraction height just above waist/fender crest so A-pillars never leak into hood rig
  materials.slots.paint.userData.maxHoodY = Math.max(d.waist + 0.16, spec.height * 0.72)

  const root = new T.Group()
  root.name = `car-glb-${spec.id}`
  const body = cached.template.clone(true)
  body.name = 'glb-body'
  root.add(body)

  // Track cloned per-instance custom materials so dispose() frees everything cleanly
  const extraMaterials: T.Material[] = []

  // Bind all GLB meshes to our clearcoat PBR automotiveShader slots
  body.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return
    const orig = obj.material
    if (Array.isArray(orig)) {
      const bound = orig.map((m) => {
        const slot = classifyMaterialSlot(m?.name ?? '', obj.name, config.materialMap)
        const next = bindSlotMaterial(obj, m, slot, materials)
        if (next.userData?.clonedInstanceMat) extraMaterials.push(next)
        return next
      })
      obj.material = bound
      obj.userData.automotiveSlot = classifyMaterialSlot(orig[0]?.name ?? '', obj.name, config.materialMap)
    } else {
      const slot = classifyMaterialSlot(orig?.name ?? '', obj.name, config.materialMap)
      const next = bindSlotMaterial(obj, orig, slot, materials)
      if (next.userData?.clonedInstanceMat) extraMaterials.push(next)
      obj.material = next
      obj.userData.automotiveSlot = slot
    }
    const slotId = obj.userData.automotiveSlot as AutomotiveSlot | undefined
    const castable = slotId !== 'glass_clear'
    obj.castShadow = castable
    obj.receiveShadow = castable
  })

  // Rig steering/rolling wheels & stationary calipers in root's unrotated meter frame.
  // Compute hub centers strictly from tire/rim primitives and detach any stray
  // non-wheel meshes extending outside the tire envelope back onto `body` so
  // wheels spin cleanly around their true geometric axle with zero wobbling.
  root.updateMatrixWorld(true)
  const wheels: RiggedWheel[] = []
  const claimed = new Set<T.Object3D>()

  if (!config.useProceduralWheels) {
    for (let i = 0; i < CORNER_ORDER.length; i++) {
      const corner = CORNER_ORDER[i]
      const wheelNode = findCornerNode(body, config.wheelNodes?.[corner], WHEEL_PATTERNS[corner], claimed)
      if (!wheelNode) continue
      claimed.add(wheelNode)

      const caliperNode = findCornerNode(body, config.caliperNodes?.[corner], CALIPER_PATTERNS[corner], claimed)
      if (caliperNode && !isDescendantOf(caliperNode, wheelNode)) {
        claimed.add(caliperNode)
      }

      // Prefer tire/rim child meshes to determine the true circular hub center.
      // If the tire box is polluted by stray high geometry (> 2.4x tireRadius),
      // trust the circular rim box directly for exact axle centering.
      const tireBox = new T.Box3()
      const rimBox = new T.Box3()
      const wheelChildren: T.Mesh[] = []
      wheelNode.traverse((o) => {
        if (!(o instanceof T.Mesh)) return
        wheelChildren.push(o)
        const s = o.userData.automotiveSlot as AutomotiveSlot | undefined
        if (s === 'tire') tireBox.union(new T.Box3().setFromObject(o))
        else if (s === 'rim') rimBox.union(new T.Box3().setFromObject(o))
      })
      const tireSize = tireBox.isEmpty() ? new T.Vector3() : tireBox.getSize(new T.Vector3())
      const tirePolluted = !tireBox.isEmpty() && Math.max(tireSize.y, tireSize.z) > spec.tireRadius * 2.45
      const wBox = !tireBox.isEmpty() && !tirePolluted
        ? tireBox
        : !rimBox.isEmpty()
          ? rimBox
          : !tireBox.isEmpty()
            ? tireBox
            : new T.Box3().setFromObject(wheelNode)
      if (wBox.isEmpty()) continue
      const hub = wBox.getCenter(new T.Vector3())
      const wSize = wBox.getSize(new T.Vector3())
      const tireRadius = Math.max(0.2, Math.min(wSize.y, wSize.z) * 0.5, spec.tireRadius * 0.85)

      // Detach any stray non-tire/rim child meshes (e.g. fender trim, mirror, exhaust)
      // that sit well outside the tire envelope so they stay fixed on `body`.
      if (wheelNode !== body && wheelChildren.length > 1) {
        const strayLimit = tireRadius * 1.35 + 0.08
        for (const child of wheelChildren) {
          const s = child.userData.automotiveSlot as AutomotiveSlot | undefined
          if (s === 'tire' || s === 'rim' || s === 'brake_disc') continue
          const cb = new T.Box3().setFromObject(child)
          if (cb.isEmpty()) continue
          const distY = Math.max(Math.abs(cb.max.y - hub.y), Math.abs(cb.min.y - hub.y))
          const distZ = Math.max(Math.abs(cb.max.z - hub.z), Math.abs(cb.min.z - hub.z))
          if (distY > strayLimit || distZ > strayLimit) {
            body.attach(child)
          }
        }
      }

      const front = corner === 'fl' || corner === 'fr'
      const steer = new T.Group()
      steer.name = `steer_${corner}`
      steer.position.copy(hub)
      const roll = new T.Group()
      roll.name = `roll_${corner}`
      steer.add(roll)
      root.add(steer)
      root.updateMatrixWorld(true)

      roll.attach(wheelNode)
      if (caliperNode && !isDescendantOf(caliperNode, wheelNode)) {
        steer.attach(caliperNode)
      }

      wheels.push({
        steer,
        roll,
        front,
        restY: hub.y,
        index: i as 0 | 1 | 2 | 3,
      })
    }
  }

  // Fallback to procedural wheels only if explicitly requested
  if (config.useProceduralWheels) {
    const proc = addWheels(root, spec)
    for (let i = 0; i < proc.length; i++) {
      wheels.push({ ...proc[i], index: i as 0 | 1 | 2 | 3 })
    }
  }

  // Soft grounded contact shadow beneath the GLB chassis (attached to root so body heave doesn't lift shadow)
  const shadow = createContactShadow(spec.width, spec.length, spec.track, spec.wheelbase)
  root.add(shadow)

  const anchor = cached.tailAnchor
  const surfaces: CarSurfaces = {
    top(u: number, z: number, offset = 0) {
      const t = T.MathUtils.clamp((z + d.L) / Math.max(0.1, d.cowl + d.L), 0, 1)
      const y = T.MathUtils.lerp(d.nose, d.waist, t) - 0.04 * u * u + offset
      return new T.Vector3(u * d.W * 0.92, y, z)
    },
    halo(sign: number) {
      return new T.Vector3(sign * anchor.x, anchor.y, anchor.z)
    },
  }

  const def = getCarDefinition(spec.id)
  const seat = def?.cockpit?.seat ?? fitFor(spec)
  // Keep hood extraction strictly forward of cockpit.glb's dash front edge & below
  // the windshield cowl lip so exterior interior/dash/frame meshes never poke in.
  // Allow explicit per-car overrides (e.g. cab-over buses/vans & long-hood school bus).
  const hoodClipZ =
    def?.cockpit?.hoodClipZ ??
    config.hoodClipZ ??
    (seat ? Math.min(d.cowl, seat.aft - seat.cluster - 0.28) : d.cowl)
  const maxHoodY =
    def?.cockpit?.maxHoodY ??
    config.maxHoodY ??
    (seat ? Math.min(seat.height - 0.16, d.waist + 0.1) : d.waist + 0.12)
  const hoodEye = config.hoodEye ?? def?.cockpit?.hoodEye
  if (hoodEye) {
    root.userData.hoodEye = hoodEye
  }

  return {
    root,
    body,
    wheels,
    materials,
    surfaces,
    design: d,
    buildHood: () => extractHoodGroup(body, hoodClipZ, maxHoodY, config),
    setPaint(hex: string, swatch?: Partial<PaintSwatch>) {
      const resolved = swatch ? { ...resolveCarPaintSwatch(spec, hex), ...swatch } : resolveCarPaintSwatch(spec, hex)
      materials.setPaint(hex, resolved)
    },
    setBraking(braking: boolean, reversing = false) {
      materials.setBraking(braking, reversing)
    },
    setEnvMap(envMap: T.Texture | null, intensity = 1.0) {
      materials.setEnvMap(envMap ?? getAutomotiveEnvMap('sunset'), intensity)
    },
    dispose() {
      root.removeFromParent()
      materials.dispose()
      for (const m of extraMaterials) m.dispose()
      shadow.geometry.dispose()
      ;(shadow.material as T.Material).dispose()
      // Dispose any non-shared procedural wheel geometries if useProceduralWheels was enabled
      if (config.useProceduralWheels) {
        const geoms = new Set<T.BufferGeometry>()
        const mats = new Set<T.Material>()
        for (const w of wheels) {
          w.steer.traverse((o) => {
            if (o instanceof T.Mesh) {
              if (!o.geometry.userData?.sharedTemplate) geoms.add(o.geometry)
              if (Array.isArray(o.material)) o.material.forEach((m) => mats.add(m))
              else mats.add(o.material)
            }
          })
        }
        geoms.forEach((g) => g.dispose())
        mats.forEach((m) => m.dispose())
      }
    },
  }
}
