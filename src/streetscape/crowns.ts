import * as T from 'three'
import type { Batches } from '../batch'

export type Habit = 'ash' | 'gum' | 'round' | 'spire' | 'date' | 'queen'
const V = T.Vector3,
  C = T.Color
const around = (a: number, r: number, y: number) => new V(Math.cos(a) * r, y, Math.sin(a) * r)
const ico = new T.IcosahedronGeometry(1, 0).getAttribute('position')

// Height and crown diameter scale independently. One reusable mesh contains the
// trunk, branch structure and leaf clusters, including their shaded undersides.
function specimen(form: Habit, variant: number, far: boolean) {
  let seed = 14513 + variant * 317
  const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  const noise = (amplitude: number) => (rand() * 2 - 1) * amplitude
  const pos: number[] = [],
    norm: number[] = [],
    rgb: number[] = [],
    uvs: number[] = []
  const vertex = (v: T.Vector3, color: T.Color, gain = 1, n?: T.Vector3, u = 0.25, vv = 0.25) => {
    pos.push(v.x, v.y, v.z)
    if (n) norm.push(n.x, n.y, n.z)
    else norm.push(0, 1, 0)
    rgb.push(color.r * gain, color.g * gain, color.b * gain)
    uvs.push(u, vv)
  }
  const redwood = form === 'spire',
    narrow = form === 'gum'
  const crownCenter = new V(0, redwood ? 0.6 : 0.68, 0)
  const bark = new C(redwood ? 0x93604b : narrow ? 0x917264 : 0x846f66)
  const shade = new C(redwood ? 0x233449 : 0x343649)
  const mid = new C(redwood ? 0x21665c : narrow ? 0x948045 : form === 'round' ? 0x4f864f : 0x437556)
  const tip = new C(redwood ? 0x659660 : narrow ? 0xe49a51 : 0xa1ba69)
  function limb(a: T.Vector3, b: T.Vector3, ra: number, rb: number, n: number) {
    const dir = b.clone().sub(a).normalize()
    const u = new V(0, 0, 1).cross(dir).normalize()
    const v = dir.clone().cross(u)
    const dirAt = (angle: number) =>
      new V().addScaledVector(u, Math.cos(angle)).addScaledVector(v, Math.sin(angle)).normalize()
    const point = (p: T.Vector3, d: T.Vector3, r: number) => p.clone().addScaledVector(d, r)
    for (let i = 0; i < n; ++i) {
      const t = (Math.PI * 2 * i) / n,
        t1 = (Math.PI * 2 * (i + 1)) / n
      const d0 = dirAt(t),
        d1 = dirAt(t1)
      const a0 = point(a, d0, ra),
        a1 = point(a, d1, ra),
        b0 = point(b, d0, rb),
        b1 = point(b, d1, rb)
      const tone = 0.86 + noise(0.21)
      const low = a.y < 0.02 ? 0.57 : 0.88
      vertex(a0, bark, low * tone, d0, 0.56 + (i / n) * 0.38, 0.56)
      vertex(a1, bark, low * tone, d1, 0.56 + ((i + 1) / n) * 0.38, 0.56)
      vertex(b0, bark, tone, d0, 0.56 + (i / n) * 0.38, 0.94)
      vertex(b0, bark, tone, d0, 0.56 + (i / n) * 0.38, 0.94)
      vertex(a1, bark, low * tone, d1, 0.56 + ((i + 1) / n) * 0.38, 0.56)
      vertex(b1, bark, tone, d1, 0.56 + ((i + 1) / n) * 0.38, 0.94)
    }
  }
  function tuft(p: T.Vector3, rx: number, ry: number, rz: number, factor: number) {
    const r = new T.Euler(noise(0.32), rand() * 6.28, noise(0.22))
    const scales = new V(rx, ry, rz)
    const lit = mid.clone().lerp(tip, Math.max(0, p.y - 0.45) * 0.58)
    for (let i = 0; i < ico.count; ++i) {
      const q = new V().fromBufferAttribute(ico, i).applyEuler(r)
      const localN = q.clone().normalize()
      const light = Math.min(1, Math.max(0, 0.5 + q.y * 0.43 + (p.y - 0.67) * 0.52))
      const tint =
        light < 0.52 ? shade.clone().lerp(lit, light * 1.92) : lit.clone().lerp(tip, (light - 0.52) * 1.67)
      const bump = 0.1 * Math.sin(q.x * 18 + q.z * 9 + q.y * 11)
      const worldP = q
        .multiply(scales)
        .multiplyScalar(1 + bump)
        .add(p)
      const globalN = worldP.clone().sub(crownCenter)
      globalN.y += 0.12
      if (globalN.lengthSq() < 1e-6) globalN.set(0, 1, 0)
      else globalN.normalize()
      const smoothN = localN.multiplyScalar(0.34).addScaledVector(globalN, 0.66).normalize()
      // Solid opaque interior of oak (0,0) or cypress (1,0) tile so distant district crowns stay lush
      const leafU = (redwood ? 0.75 : 0.25) + localN.x * 0.08
      const leafV = 0.25 + localN.z * 0.08
      vertex(worldP, tint, factor, smoothN, leafU, leafV)
    }
  }
  // Stagger smaller sprays around each branch tip to let sky through.
  function cluster(p: T.Vector3, size: number, height: number) {
    tuft(p, size, height, size * 0.91, 0.77 + rand() * 0.17)
    if (far) return
    for (let j = 0; j < 6; ++j) {
      const a = j * 2.4 + noise(0.19)
      const q = around(a, size * (0.76 + noise(0.2)), height * noise(0.64)).add(p)
      const r = size * (0.47 + noise(0.14))
      tuft(q, r, height * (0.52 + noise(0.12)), r * 0.83, 1 + noise(0.23))
      // Discontinuous small leaf fans give the foreground edge a finer silhouette.
      for (let k = 0; k < 4; ++k) {
        const b = a + noise(1.62)
        const root = q.clone().add(around(b, r * 0.46, noise(r * 0.54)))
        const end = root.clone().add(around(b, r * (0.57 + rand() * 0.4), noise(0.018)))
        const side = around(b + 1.57, r * 0.33, 0.008)
        const color = mid.clone().lerp(tip, rand() * 0.72)
        const fanN = end.clone().sub(crownCenter)
        fanN.y += 0.14
        if (fanN.lengthSq() < 1e-6) fanN.set(0, 1, 0)
        else fanN.normalize()
        const fanU = redwood ? 0.75 : 0.25
        vertex(root.clone().sub(side), mid, 1, fanN, fanU - 0.06, 0.22)
        vertex(root.clone().add(side), mid, 1, fanN, fanU + 0.06, 0.22)
        vertex(end, color, 1, fanN, fanU, 0.30)
      }
    }
  }
  const trunk = redwood ? 0.065 : narrow ? 0.031 : 0.022
  const foot = new V(0, 0.031, 0)
  const fork = around(rand() * 6.28, redwood ? 0.008 : 0.023, redwood ? 0.26 : 0.17 + noise(0.028))
  limb(new V(), foot, trunk * 1.58, trunk * 1.07, 9)
  limb(foot, fork, trunk * 1.1, trunk * 0.88, 9)
  if (!far)
    for (let j = 0; j < 6; ++j)
      limb(
        around(j * 1.04, trunk * 0.71, 0.049),
        around(j * 1.04, trunk * 2.02, 0),
        trunk * 0.37,
        trunk * 0.19,
        4,
      )
  if (redwood) {
    limb(fork, new V(0, 0.99, 0), trunk * 0.88, 0.008, 7)
    for (let i = 0; i < (far ? 14 : 42); ++i) {
      const t = i / (far ? 14 : 42),
        a = i * 2.4,
        y = 0.265 + t * 0.715
      const r = (0.42 + noise(0.065)) * (1 - t) ** 0.76 + 0.02
      const b = around(a, r, y - r * 0.14)
      if (!far) limb(new V(0, y, 0), b, 0.022, 0.006, 4)
      tuft(around(a, r * 0.46, y), r * 0.69, 0.049 + r * 0.13, r * 0.54, 0.91 + noise(0.13))
      if (!far) tuft(b, r * 0.3, 0.023 + r * 0.07, r * 0.26, 0.94)
    }
    tuft(new V(0, 0.92, 0), 0.095, 0.112, 0.095, 1.13)
  } else {
    const hub = around(rand() * 6.28, 0.036, narrow ? 0.61 : 0.5)
    limb(fork, hub, trunk * 0.91, trunk * 0.54, 6)
    limb(hub, new V(0, 0.86, 0), trunk * 0.55, 0.006, 5)
    const count = far ? 7 : 12
    for (let i = 0; i < count; ++i) {
      const t = i / count,
        a = i * 2.4 + noise(0.23)
      const elevation = (narrow ? 0.42 : 0.49) + t * (narrow ? 0.42 : 0.33) + noise(0.044)
      const reach = (narrow ? 0.39 - 0.26 * t : 0.345 - 0.132 * t) + noise(0.056)
      // Stagger the branch collars up the leader, with crooked elbows below the leaves.
      const origin = fork.clone().lerp(hub, Math.min(1, t * 1.32))
      const bend = around(
        a + noise(0.48),
        reach * (0.4 + noise(0.08)),
        origin.y + (elevation - origin.y) * (0.44 + noise(0.18)),
      )
      const end = around(a, reach, elevation)
      if (!far) {
        limb(origin, bend, trunk * 0.62, trunk * 0.46, 5)
        limb(bend, end, trunk * 0.46, 0.005, 4)
        const split = around(a + 0.4, reach * 0.91, elevation + noise(0.072))
        limb(bend, split, 0.008, 0.003, 4)
        tuft(split, 0.105, 0.088, 0.112, 0.92)
      }
      cluster(end, (far ? 0.243 : 0.156) + noise(0.022), (far ? 0.189 : 0.124) + noise(0.026))
    }
    cluster(new V(0, 0.83, 0), 0.198, 0.16)
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new T.Float32BufferAttribute(norm, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
  g.computeBoundingBox()
  const size = g.boundingBox!.getSize(new V())
  const scale = 1 / Math.max(size.x, size.z)
  g.scale(scale, 1 / size.y, scale)
  const nAttr = g.attributes.normal
  const invS = 1 / scale
  const invH = size.y
  const tmpN = new V()
  for (let i = 0; i < nAttr.count; i++) {
    tmpN.set(nAttr.getX(i) * invS, nAttr.getY(i) * invH, nAttr.getZ(i) * invS).normalize()
    nAttr.setXYZ(i, tmpN.x, tmpN.y, tmpN.z)
  }
  return g
}

// Indexed by the owner's existing shared parts. Distant batches reuse reduced
// crowns with the same footprint. Existing palms already have a mobile LOD.
const detailed = new WeakMap<Batches, T.InstancedMesh[] | null>()
const levels = new WeakMap<T.BufferGeometry, [T.BufferGeometry, T.BufferGeometry]>()
export function crownDetail(mesh: T.InstancedMesh, distance: number) {
  const pair = levels.get(mesh.geometry)
  if (!pair) return false
  mesh.geometry = pair[distance > (mesh.geometry === pair[0] ? 238 : 201) ? 1 : 0]
  return true
}
export function treePart(batch: Batches, habit: Habit, variant: number, compact = false) {
  if (habit === 'date' || habit === 'queen') return 'palm' + variant
  // Optional fixed low detail for dense rows. A separate part keeps other
  // districts' distance switching independent of the touch-screen budget.
  if (compact) {
    const name = 'compact-' + habit
    if (!batch.parts.has(name))
      batch.parts.set(name, { geo: specimen(habit, 0, true), mat: batch.parts.get('oak0')!.mat })
    return name
  }
  detailed.set(batch, null)
  const name = 'canton-' + habit + (habit === 'ash' ? variant : 0)
  if (!batch.parts.has(name)) {
    const near = specimen(habit, habit === 'ash' ? variant : 0, false)
    const far = specimen(habit, 0, true)
    levels.set(near, [near, far])
    levels.set(far, [near, far])
    batch.parts.set(name, { geo: near, mat: batch.parts.get('oak0')!.mat })
  }
  return name
}

// Only visit batches that requested one of these meshes. The original
// mobile detail pass handles its own traversal.
export function desktopCrowns(batch: Batches, x: number, z: number) {
  let meshes = detailed.get(batch)
  if (meshes === undefined) return
  if (meshes === null) {
    meshes = []
    for (const { group } of batch.cells.values())
      for (const o of group.children)
        if (o instanceof T.InstancedMesh && levels.has(o.geometry)) meshes.push(o)
    detailed.set(batch, meshes)
  }
  for (const o of meshes) {
    const c = o.boundingSphere!.center
    crownDetail(o, Math.hypot(c.x - x, c.z - z))
  }
}
