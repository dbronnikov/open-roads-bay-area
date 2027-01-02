// Botanical alpha-cutout canyon flora models backed by Step 3's 512x512 2x2
// leaf & bark atlas (src/lookdev.ts, matching src/trees.ts). Distant oaks keep
// the forked trunk, primary scaffold limbs, dark inner cores, and arched leaf
// sprig cards; fine twigs and outer foliage fade in separately via leaf0/leaf1.
// Ground herbs (grass/heads) and stones (rock/chip) stay lean solid geometry
// with valid UVs and uUseAtlas = 0.0.
import * as T from 'three'
import { randomAt } from './sierraData'

type V = [number, number, number]
type Tile = [number, number, number, number]

const tau = Math.PI * 2
const color = (hex: number) => new T.Color(hex)
const along = (p: V, a: number, r: number, y: number): V => [
  p[0] + Math.cos(a) * r,
  p[1] + y,
  p[2] + Math.sin(a) * r,
]
const ico = new T.IcosahedronGeometry(1, 0).attributes.position

// Exact 2x2 botanical atlas tile bounds (matches src/trees.ts & src/lookdev.ts)
const TILE_OAK: Tile = [0.008, 0.008, 0.492, 0.492]
const TILE_CYPRESS: Tile = [0.508, 0.008, 0.992, 0.492]
const TILE_SHRUB: Tile = [0.008, 0.508, 0.492, 0.992]
const TILE_BARK: Tile = [0.506, 0.506, 0.994, 0.994]
void TILE_CYPRESS

export function specimen(kind: string) {
  const p: number[] = []
  const n: number[] = []
  const c: number[] = []
  const uv: number[] = []
  const idx: number[] = []

  const oakVariant = kind.endsWith('1') ? 1 : 0
  const rnd = randomAt(3733 + oakVariant * 917)
  const jitter = (range: number) => range * (2 * rnd() - 1)

  const deepShade = color(0x233548)
  const tmpA = new T.Vector3()
  const tmpB = new T.Vector3()
  const tmpC = new T.Vector3()
  const tmpE1 = new T.Vector3()
  const tmpE2 = new T.Vector3()
  const tmpN = new T.Vector3()
  const tmpP = new T.Vector3()
  const tmpUp = new T.Vector3()
  const tmpRef = new T.Vector3()
  const tmpS = new T.Vector3()
  const tmpT = new T.Vector3()
  const tmpDir = new T.Vector3()
  const tmpEuler = new T.Euler(0, 0, 0, 'YXZ')

  function addVert(
    px: number,
    py: number,
    pz: number,
    nx: number,
    ny: number,
    nz: number,
    cr: number,
    cg: number,
    cb: number,
    u: number,
    v: number,
  ): number {
    const id = p.length / 3
    p.push(px, py, pz)
    n.push(nx, ny, nz)
    c.push(cr, cg, cb)
    uv.push(u, v)
    return id
  }

  function tri(
    a: V,
    b: V,
    d: V,
    base: T.Color,
    sa = 1,
    sb = sa,
    sd = sa,
    ua = 0.5,
    va = 0.0,
    ub = 0.5,
    vb = 1.0,
    ud = 1.0,
    vd = 0.0,
  ) {
    tmpA.set(a[0], a[1], a[2])
    tmpB.set(b[0], b[1], b[2])
    tmpC.set(d[0], d[1], d[2])
    tmpE1.subVectors(tmpB, tmpA)
    tmpE2.subVectors(tmpC, tmpA)
    tmpN.crossVectors(tmpE1, tmpE2)
    if (tmpN.lengthSq() < 1e-10) tmpN.set(0, 1, 0)
    else tmpN.normalize()
    const ia = addVert(a[0], a[1], a[2], tmpN.x, tmpN.y, tmpN.z, base.r * sa, base.g * sa, base.b * sa, ua, va)
    const ib = addVert(b[0], b[1], b[2], tmpN.x, tmpN.y, tmpN.z, base.r * sb, base.g * sb, base.b * sb, ub, vb)
    const ic = addVert(d[0], d[1], d[2], tmpN.x, tmpN.y, tmpN.z, base.r * sd, base.g * sd, base.b * sd, ud, vd)
    idx.push(ia, ib, ic)
  }

  // Solid irregular rock/chip clumps (uUseAtlas = 0.0, crisp face normals, valid planar UVs).
  function solidClump(o: V, rx: number, ry: number, rz: number, tint: T.Color, tilt = 0, irregular = 0.135) {
    const phase = rnd() * tau
    const cp = Math.cos(phase)
    const sp = Math.sin(phase)
    for (let j = 0; j < ico.count; j += 3) {
      const shade = 0.83 + rnd() * 0.31
      const pts: V[] = []
      const cols: number[] = []
      const uvs: [number, number][] = []
      for (let i = j; i < j + 3; i++) {
        const x = ico.getX(i)
        const y = ico.getY(i)
        const z = ico.getZ(i)
        const k = 1 + irregular * Math.cos(phase + x * 4 + y * 6 - z * 7)
        const u = (x * cp - z * sp) * k
        const v = (z * cp + x * sp) * k
        pts.push([o[0] + rx * u, o[1] + ry * y * k + u * tilt, o[2] + rz * v])
        cols.push(shade * (0.78 + 0.51 * y + 0.075 * u))
        uvs.push([u * 0.5 + 0.5, v * 0.5 + 0.5])
      }
      tri(
        pts[0],
        pts[1],
        pts[2],
        tint,
        cols[0],
        cols[1],
        cols[2],
        uvs[0][0],
        uvs[0][1],
        uvs[1][0],
        uvs[1][1],
        uvs[2][0],
        uvs[2][1],
      )
    }
  }

  // Tapered furrowed bark stem mapped continuously into TILE_BARK with smooth radial normals.
  function stem(a: V, b: V, w: number, w2: number, bark: T.Color, sides = 4, vSpan = 0.48) {
    tmpDir.set(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    const segLen = tmpDir.length()
    if (segLen < 1e-6) return
    tmpDir.divideScalar(segLen)
    if (Math.abs(tmpDir.y) > 0.92) tmpRef.set(1, 0, 0)
    else tmpRef.set(0, 1, 0)
    tmpS.crossVectors(tmpRef, tmpDir).normalize()
    tmpT.crossVectors(tmpDir, tmpS).normalize()

    const u0 = TILE_BARK[0]
    const uSpan = TILE_BARK[2] - TILE_BARK[0]
    const v0 = TILE_BARK[1]
    const v1 = Math.min(TILE_BARK[3], v0 + vSpan)

    const rowA: number[] = []
    const rowB: number[] = []
    for (let i = 0; i <= sides; i++) {
      const k = i % sides
      const yaw = (tau * k) / sides
      const cy = Math.cos(yaw)
      const sy = Math.sin(yaw)
      const nx = tmpS.x * cy + tmpT.x * sy
      const ny = tmpS.y * cy + tmpT.y * sy
      const nz = tmpS.z * cy + tmpT.z * sy
      const f = (0.78 + 0.36 * rnd()) * 1.18
      const uVal = u0 + (i / sides) * uSpan
      rowA.push(
        addVert(
          a[0] + nx * w,
          a[1] + ny * w,
          a[2] + nz * w,
          nx,
          ny,
          nz,
          bark.r * f * 0.72,
          bark.g * f * 0.72,
          bark.b * f * 0.72,
          uVal,
          v0,
        ),
      )
      rowB.push(
        addVert(
          b[0] + nx * w2,
          b[1] + ny * w2,
          b[2] + nz * w2,
          nx,
          ny,
          nz,
          bark.r * f,
          bark.g * f,
          bark.b * f,
          uVal,
          v1,
        ),
      )
    }
    for (let i = 0; i < sides; i++) {
      idx.push(rowA[i], rowB[i], rowA[i + 1], rowA[i + 1], rowB[i], rowB[i + 1])
    }
  }

  // Compact shaded opaque inner core mapped strictly inside the solid center disc
  // of the species leaf tile so looking up inside a canopy never shows hollow gaps.
  function innerCore(
    center: V,
    rx: number,
    ry: number,
    rz: number,
    crownCenter: T.Vector3,
    crownRadius: number,
    tile: Tile,
    midTone: T.Color,
    sides = 5,
  ) {
    const cu = (tile[0] + tile[2]) * 0.5
    const cv = (tile[1] + tile[3]) * 0.5
    const rUv = 0.055
    const mkVert = (px: number, py: number, pz: number, uOff: number, vOff: number): number => {
      const wx = center[0] + px
      const wy = center[1] + py
      const wz = center[2] + pz
      tmpN.set(wx - crownCenter.x, wy - crownCenter.y + crownRadius * 0.16, wz - crownCenter.z)
      if (tmpN.lengthSq() < 1e-6) tmpN.set(0, 1, 0)
      else tmpN.normalize()
      const shadeT = T.MathUtils.clamp(0.45 + tmpN.y * 0.45, 0.25, 0.92)
      const col = midTone.clone().multiplyScalar((0.68 + 0.42 * shadeT) * 1.12)
      return addVert(wx, wy, wz, tmpN.x, tmpN.y, tmpN.z, col.r, col.g, col.b, cu + uOff, cv + vOff)
    }
    const bot = mkVert(0, -ry, 0, 0, -rUv)
    const top = mkVert(0, ry, 0, 0, rUv)
    const ringIds: number[] = []
    for (let i = 0; i < sides; i++) {
      const a = (tau * i) / sides
      ringIds.push(mkVert(Math.cos(a) * rx, 0, Math.sin(a) * rz, Math.cos(a) * rUv, Math.sin(a) * rUv))
    }
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides
      idx.push(bot, ringIds[j], ringIds[i])
      idx.push(ringIds[i], ringIds[j], top)
    }
  }

  // Shallow V-folded 2-quad botanical leaf-sprig card (4 tris, 6 verts) with smooth
  // canopy-transferred outward normals so overlapping sprays wrap light volumetrically.
  function leafCard(
    center: V,
    halfW: number,
    halfH: number,
    tile: Tile,
    crownCenter: T.Vector3,
    crownRadius: number,
    rot: T.Euler,
    midTone: T.Color,
    tipTone: T.Color,
    aoBoost = 1,
    warmShift = 0,
  ) {
    const [u0, v0, u1, v1] = tile
    const uMid = (u0 + u1) * 0.5
    const camber = Math.min(halfW, halfH) * 0.28
    const cardTone = midTone.clone().lerp(tipTone, T.MathUtils.clamp(rnd() * 0.34 + warmShift, 0, 0.85))
    tmpUp.set(0, 0, 1).applyEuler(rot).normalize()

    const mkVert = (lx: number, ly: number, lz: number, u: number, v: number): number => {
      tmpP.set(lx, ly, lz).applyEuler(rot)
      const wx = tmpP.x + center[0]
      const wy = tmpP.y + center[1]
      const wz = tmpP.z + center[2]
      tmpN.set(wx - crownCenter.x, wy - crownCenter.y + crownRadius * 0.24, wz - crownCenter.z)
      if (tmpN.lengthSq() < 1e-6) tmpN.set(0, 1, 0)
      else tmpN.normalize()
      tmpN.multiplyScalar(0.76).addScaledVector(tmpUp, 0.24).normalize()

      const distCore = Math.hypot(wx - crownCenter.x, wy - crownCenter.y, wz - crownCenter.z) / Math.max(0.05, crownRadius)
      const coreAO = T.MathUtils.clamp(0.54 + 0.56 * distCore, 0.48, 1.18) * aoBoost * 1.22
      const sunH = T.MathUtils.clamp(0.50 + tmpN.y * 0.46, 0, 1)
      const col =
        sunH < 0.5
          ? deepShade.clone().lerp(cardTone, sunH * 2.0)
          : cardTone.clone().lerp(tipTone, (sunH - 0.5) * 1.9)
      col.multiplyScalar(coreAO)
      return addVert(wx, wy, wz, tmpN.x, tmpN.y, tmpN.z, col.r, col.g, col.b, u, v)
    }

    const bl = mkVert(-halfW, -halfH, -camber, u0, v0)
    const bm = mkVert(0, -halfH, camber * 0.55, uMid, v0)
    const br = mkVert(halfW, -halfH, -camber, u1, v0)
    const tl = mkVert(-halfW, halfH, -camber, u0, v1)
    const tm = mkVert(0, halfH, camber * 0.55, uMid, v1)
    const tr = mkVert(halfW, halfH, -camber, u1, v1)
    idx.push(bl, bm, tm, bl, tm, tl)
    idx.push(bm, br, tr, bm, tr, tm)
  }

  // Oriented tuft of 2-3 crossed shallow-V leaf cards hugging a bough endpoint.
  function boughSprig(
    center: V,
    size: number,
    aspectY: number,
    tile: Tile,
    crownCenter: T.Vector3,
    crownRadius: number,
    midTone: T.Color,
    tipTone: T.Color,
    cardCount = 3,
    aoBoost = 1,
    warmShift = 0,
  ) {
    const outX = center[0] - crownCenter.x
    const outZ = center[2] - crownCenter.z
    const yawBase = Math.atan2(outX, outZ) + jitter(0.5)
    for (let k = 0; k < cardCount; k++) {
      const pitch = k === 0 ? -Math.PI * 0.36 + jitter(0.28) : -0.18 + jitter(0.45)
      const yaw = yawBase + (k * tau) / cardCount + jitter(0.32)
      const roll = jitter(0.55)
      const sc = 0.88 + rnd() * 0.28
      const pos: V = [
        center[0] + jitter(size * 0.16),
        center[1] + jitter(size * 0.14),
        center[2] + jitter(size * 0.16),
      ]
      tmpEuler.set(pitch, yaw, roll, 'YXZ')
      leafCard(
        pos,
        size * sc,
        size * aspectY * sc,
        tile,
        crownCenter,
        crownRadius,
        tmpEuler,
        midTone,
        tipTone,
        aoBoost * (0.92 + rnd() * 0.16),
        warmShift + rnd() * 0.12,
      )
    }
  }

  const origin: V = [0, 0, 0]

  if (kind === 'bendOak') {
    // One leaning, forked silhouette. The stem stays on the bank while
    // the crown reaches over the road. Local X and Z span 16 m per unit.
    const trunk = color(0x513b31)
    const tipSun = color(0x889950)
    const crownCenter = new T.Vector3(0.10, 0.68, 0.02)
    const crownRadius = 0.56
    const root: V = [0, -0.08, 0]
    const fork: V = [-0.021, 0.21, 0.025]
    const crotch: V = [0.032, 0.35, 0.016]
    stem(root, fork, 0.055, 0.038, trunk, 8, 0.48)
    stem(fork, crotch, 0.039, 0.033, trunk, 7, 0.30)
    for (let j = 0; j < 7; j++) {
      stem(fork, along(root, j * 0.9, 0.10, 0.05), 0.022, 0.014, trunk, 4, 0.28)
    }
    // Primary bough ends on the bank, upstream and above the outside lane.
    const fans: V[] = [
      [-0.28, 0.62, -0.21], [-0.21, 0.59, 0.14], [-0.04, 0.67, 0.37],
      [0.05, 0.68, -0.33], [0.29, 0.69, -0.24], [0.44, 0.72, -0.09],
      [0.14, 0.74, 0.26], [0.33, 0.65, 0.31], [0.42, 0.67, 0.14],
      [0.02, 0.79, -0.06], [0.24, 0.85, 0.12],
    ]
    for (const [i, tip] of fans.entries()) {
      const [x, y, z] = tip
      const a = Math.atan2(z, x)
      const start = i < 4 ? fork : crotch
      const knee = along(start, a + 0.32, 0.16, 0.13)
      const wrist: V = [x * 0.87, y - 0.16, z * 0.92]
      stem(start, knee, 0.026, 0.018, trunk, 5, 0.32)
      stem(knee, wrist, 0.019, 0.013, trunk, 4, 0.26)
      stem(wrist, tip, 0.014, 0.005, trunk, 3, 0.20)
      const green = color(0x3f5a36).lerp(color(0x697843), 0.62 * rnd())
      const tipCol = green.clone().lerp(tipSun, 0.55)
      innerCore(tip, 0.095, 0.068, 0.090, crownCenter, crownRadius, TILE_OAK, green, 5)
      boughSprig(tip, 0.22, 0.88, TILE_OAK, crownCenter, crownRadius, green, tipCol, 3, 0.96, 0.08)
      for (let j = 0; j < 6; j++) {
        const angle = a + j * 2.4
        const bud = along(tip, angle, 0.14 + rnd() * 0.055, rnd() * 0.12 - 0.08)
        const r = 0.085 + 0.058 * rnd()
        stem(wrist, bud, 0.008, 0.002, trunk, 3, 0.18)
        const budTone = green.clone().multiplyScalar(0.84 + rnd() * 0.42)
        const budTip = budTone.clone().lerp(tipSun, 0.48)
        boughSprig(bud, r, 0.86, TILE_OAK, crownCenter, crownRadius, budTone, budTip, j % 2 === 0 ? 3 : 2, 0.98, 0.12)
      }
    }
    // Pin the uppermost vertex to the measured return group. Blend the
    // offset above the fork to keep the root fixed in the terrain.
    let top = 0
    for (let i = 3; i < p.length; i += 3) if (p[i + 1] > p[top + 1]) top = i
    const dx = 4.79 / 16 - p[top]
    const dz = 2.32 / 16 - p[top + 2]
    const height = p[top + 1]
    for (let i = 0; i < p.length; i += 3) {
      const t = T.MathUtils.smoothstep(p[i + 1], 0.26, height)
      p[i] += dx * t
      p[i + 1] /= height
      p[i + 2] += dz * t
      tmpN.set(n[i], n[i + 1] * height, n[i + 2])
      if (tmpN.lengthSq() > 1e-8) {
        tmpN.normalize()
        n[i] = tmpN.x
        n[i + 1] = tmpN.y
        n[i + 2] = tmpN.z
      }
    }
  } else if (kind.startsWith('oak') || kind.startsWith('leaf')) {
    const detail = kind.startsWith('leaf')
    const oak = color(oakVariant ? 0x596839 : 0x436040)
    const tipSun = color(oakVariant ? 0x9aa254 : 0x7e944e)
    const bark = color(0x4c3734)
    const base: V = [0.013, -0.16, 0.009]
    const hinge: V = [-0.032, 0.18, 0.013]
    const fork: V = [0.012, 0.292, -0.04]
    const crownCenter = new T.Vector3(0.01, 0.60, 0.0)
    const crownRadius = 0.52

    // Consume identical random events for the two additive layers.
    const crowns: { o: V; r: number; a: number; knee: V; end: V }[] = []
    for (let j = 0; j < 8; j++) {
      const a = 2.39996 * j + 0.75 * rnd()
      const knee = along(j % 2 ? hinge : fork, a, 0.058 + 0.125 * rnd(), 0.055 + rnd() * 0.198)
      const end = along(knee, a - 0.52 + rnd(), 0.09 + 0.138 * rnd(), 0.035 + 0.133 * rnd())
      const o = along(end, a + 0.25, 0.043, (j < 5 ? 0.123 : 0.21) + rnd() * 0.057)
      crowns.push({ o, r: 0.16 + rnd() * 0.114, a, knee, end })
    }
    crowns.push({ o: [0.01, 0.81, 0.01], r: 0.283, a: 2.4, knee: fork, end: [0.05, 0.61, 0] })

    if (!detail) {
      stem(base, hinge, 0.062, 0.039, bark, 6, 0.48)
      stem(hinge, fork, 0.044, 0.036, bark, 5, 0.28)
      for (const [i, { knee, end, o, r }] of crowns.entries()) {
        stem(i % 2 ? hinge : fork, knee, 0.032, 0.019, bark, 4, 0.30)
        stem(knee, end, 0.021, 0.009, bark, 3, 0.24)
        const midCol = oak.clone().multiplyScalar(0.88 + rnd() * 0.32)
        const topCol = midCol.clone().lerp(tipSun, 0.46)
        innerCore(o, r * 0.48, r * 0.34, r * 0.50, crownCenter, crownRadius, TILE_OAK, midCol, 5)
        boughSprig(o, r * 1.16, 0.86, TILE_OAK, crownCenter, crownRadius, midCol, topCol, 3, 0.96, i === 8 ? 0.18 : 0.06)
      }
      boughSprig([0.01, 0.85, 0.01], 0.28, 0.86, TILE_OAK, crownCenter, crownRadius, oak, tipSun, 2, 1.06, 0.20)
    } else {
      for (let i = 0; i < 6; i++) {
        stem(hinge, along(base, i * 1.05, 0.092, 0.117), 0.021, 0.009, bark, 3, 0.24)
      }
      for (const { o, knee, r, a, end } of crowns) {
        const tip = along(end, a + 1.5, 0.11, 0.09)
        stem(knee, tip, 0.012, 0.004, bark, 3, 0.20)
        for (let j = 0; j < 5; j++) {
          const angle = j * 2.4 + a
          const twig = along(o, angle, r * (0.68 + rnd() * 0.36), r * (0.52 * rnd() - 0.28))
          const radius = r * (0.48 + 0.26 * rnd())
          const green = oak.clone().lerp(color(0x87944e), rnd() * 0.46)
          const greenTip = green.clone().lerp(tipSun, 0.56)
          boughSprig(twig, radius, 0.86, TILE_OAK, crownCenter, crownRadius, green, greenTip, 3, 0.96, 0.10)
        }
        // Two outer rim-catching sprig cards keep the close-up silhouette airy and organic.
        for (let m = 0; m < 2; m++) {
          const b = a + m * 3.1 + rnd() * 0.9
          const e = along(o, b, r * (0.94 + rnd() * 0.24), r * (0.18 + rnd() * 0.24))
          tmpEuler.set(-0.26 + jitter(0.35), b + Math.PI * 0.5, jitter(0.45), 'YXZ')
          leafCard(e, r * 0.42, r * 0.36, TILE_OAK, crownCenter, crownRadius, tmpEuler, oak, tipSun, 1.08, 0.20)
        }
      }
    }
  } else if (kind === 'sage') {
    const olive = color(0x747645)
    const sageDeep = color(0x3f5a46)
    const petal = color(0x9c994e)
    const crownCenter = new T.Vector3(0, 0.34, 0)
    const crownRadius = 0.58
    for (let i = 0; i < 4; i++) {
      const a = i * 2.4
      const r = 0.29 + rnd() * 0.2
      const o = along(origin, a, i === 0 ? 0 : 0.35, (i === 0 ? 0.50 : 0.23) + rnd() * 0.14)
      const shrubTone = olive.clone().lerp(sageDeep, rnd() * 0.82)
      const shrubTip = shrubTone.clone().lerp(petal, 0.38)
      innerCore(o, r * 0.42, r * 0.35, r * 0.42, crownCenter, crownRadius, TILE_SHRUB, shrubTone, 4)
      boughSprig(o, r * 1.12, 0.86, TILE_SHRUB, crownCenter, crownRadius, shrubTone, shrubTip, i === 0 ? 4 : 3, 0.98, 0.08)
    }
    // Two sunlit golden-ochre bloom cards near the top of the mound.
    for (let j = 0; j < 2; j++) {
      const a = j * 2.8 + 0.5
      tmpEuler.set(-0.32 + jitter(0.22), a, jitter(0.35), 'YXZ')
      leafCard(along(origin, a, 0.16, 0.72), 0.18, 0.20, TILE_SHRUB, crownCenter, crownRadius, tmpEuler, olive, petal, 1.10, 0.48)
    }
  } else if (kind === 'grass' || kind === 'heads') {
    const heads = kind === 'heads'
    const count = heads ? 10 : 14
    for (let i = 0; i < count; i++) {
      const a = tau * rnd()
      const o = along(origin, a, 0.32 * rnd(), -0.12)
      const tip = along(o, a, 0.08 + rnd() * 0.44, 0.36 + 0.76 * rnd())
      const straw = color(0xb7894c).lerp(color(0xe4bd72), rnd() * 0.82)
      if (!heads) {
        const b = along(o, a + 1.44, 0.08 + rnd() * 0.09, 0)
        tri(o, tip, b, straw, 0.27, 1.32, 0.41, 0.0, 0.0, 0.5, 1.0, 1.0, 0.0)
      } else {
        const joint = along(o, a, 0.061, 0.55)
        const edge = along(joint, a + 1.3, 0.018, 0)
        tri(o, edge, joint, straw, 0.23, 0.83, 0.72, 0.0, 0.0, 1.0, 0.45, 0.2, 0.45)
        const end = along(joint, a, 0.08 + 0.27 * rnd(), 0.49 + rnd() * 0.44)
        tri(edge, end, joint, straw, 0.68, 1.26, 0.75, 1.0, 0.45, 0.5, 1.0, 0.2, 0.45)
        if (i % 2 === 0) {
          const k = along(end, a + 1.42, 0.027, -0.14)
          const l = along(end, a - 1.7, 0.024, -0.17)
          tri(k, end, l, straw, 0.84, 1.72, 0.76, 0.0, 0.8, 0.5, 1.0, 1.0, 0.8)
        }
      }
    }
  } else if (kind === 'rock' || kind === 'chip') {
    const stone = color(kind === 'rock' ? 0x897465 : 0x9f8971)
    solidClump([0, 0.19, 0], 0.55, 0.63, 0.48, stone, 0.11, 0.25)
    if (kind === 'rock') {
      solidClump([-0.31, 0.12, 0.16], 0.46, 0.41, 0.38, color(0x775e53), -0.04, 0.15)
      solidClump([0.22, 0.45, -0.01], 0.37, 0.48, 0.36, color(0x9c8169), 0.03, 0.18)
    }
  }

  const geo = new T.InstancedBufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  geo.setAttribute('normal', new T.Float32BufferAttribute(n, 3))
  geo.setAttribute('tint', new T.Float32BufferAttribute(c, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setIndex(idx)
  return geo
}
