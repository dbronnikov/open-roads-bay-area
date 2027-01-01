import * as T from 'three'

type Species = 'palm' | 'oak' | 'cypress' | 'shrub'
const V = T.Vector3
const C = T.Color
const turn = 2 * Math.PI
const radial = (a: number, r: number, h = 0) => new V(Math.cos(a) * r, h, Math.sin(a) * r)

// Atlas tile bounds (matches 512x512 2x2 botanical atlas in src/lookdev.ts)
const TILE_OAK: [number, number, number, number] = [0.008, 0.008, 0.492, 0.492]
const TILE_CYPRESS: [number, number, number, number] = [0.508, 0.008, 0.992, 0.492]
const TILE_SHRUB: [number, number, number, number] = [0.008, 0.508, 0.492, 0.992]
const TILE_BARK: [number, number, number, number] = [0.506, 0.506, 0.994, 0.994]

/**
 * Alpha-cutout botanical unit-height tree & shrub meshes backed by the 2x2
 * species leaf & bark atlas in lookdev.ts:
 *   - Furrowed bark trunks & scaffold limbs mapped to Tile (1,1)
 *   - Compact shaded inner canopy core mapped to opaque leaf-tile center
 *   - Layered shallow-V arched botanical leaf-cluster cards with canopy-transferred normals
 *   - Real dappled alpha-tested leaf shadows via Batches.customDepthMaterial
 */
export function treeGeo(kind: Species, variant: number): T.BufferGeometry {
  let seed = Math.imul(variant + 117, 1013904223)
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const jitter = (range: number) => range * (2 * rand() - 1)
  const pos: number[] = []
  const norm: number[] = []
  const rgb: number[] = []
  const uv: number[] = []
  const idx: number[] = []

  const tmpN = new V()

  function addVert(p: T.Vector3, n: T.Vector3, c: T.Color, u: number, v: number): number {
    const id = pos.length / 3
    pos.push(p.x, p.y, p.z)
    norm.push(n.x, n.y, n.z)
    rgb.push(c.r, c.g, c.b)
    uv.push(u, v)
    return id
  }

  function tri(
    a: T.Vector3,
    b: T.Vector3,
    c: T.Vector3,
    na: T.Vector3,
    nb: T.Vector3,
    nc: T.Vector3,
    ca: T.Color,
    cb = ca,
    cc = ca,
    ua = 0.25,
    va = 0.25,
    ub = ua,
    vb = va,
    uc = ua,
    vc = va,
  ) {
    const ia = addVert(a, na, ca, ua, va)
    const ib = addVert(b, nb, cb, ub, vb)
    const ic = addVert(c, nc, cc, uc, vc)
    idx.push(ia, ib, ic)
  }

  type RingPoint = { p: T.Vector3; n: T.Vector3; u: number }

  function ring(center: T.Vector3, radius: number, count: number, phase = 0, wobble = 0): RingPoint[] {
    return Array.from({ length: count }, (_, i) => {
      const a = phase + (turn * i) / count
      const r = radius * (1 + wobble * Math.sin(a * 3 + center.y * 11))
      const nx = Math.cos(a)
      const nz = Math.sin(a)
      return {
        p: new V(center.x + nx * r, center.y, center.z + nz * r),
        n: new V(nx, 0.08, nz).normalize(),
        u: i / count,
      }
    })
  }

  function band(a: RingPoint[], b: RingPoint[], lo: T.Color, hi: T.Color, v0 = TILE_BARK[1], v1 = TILE_BARK[3]) {
    const n = a.length
    const uSpan = TILE_BARK[2] - TILE_BARK[0]
    const rowA: number[] = []
    const rowB: number[] = []
    for (let i = 0; i <= n; i++) {
      const k = i % n
      const f = 1 + jitter(0.06)
      const uVal = TILE_BARK[0] + (i / n) * uSpan
      rowA.push(addVert(a[k].p, a[k].n, lo.clone().multiplyScalar(f), uVal, v0))
      rowB.push(addVert(b[k].p, b[k].n, hi.clone().multiplyScalar(f), uVal, v1))
    }
    for (let i = 0; i < n; i++) {
      idx.push(rowA[i], rowB[i], rowA[i + 1], rowA[i + 1], rowB[i], rowB[i + 1])
    }
  }

  function limbSegment(a: T.Vector3, b: T.Vector3, ra: number, rb: number, sides: number, lo: T.Color, hi: T.Color) {
    const dir = b.clone().sub(a).normalize()
    const ref = Math.abs(dir.y) > 0.92 ? new V(1, 0, 0) : new V(0, 1, 0)
    const u = new V().crossVectors(ref, dir).normalize()
    const v = new V().crossVectors(dir, u).normalize()
    const mkRing = (center: T.Vector3, r: number): RingPoint[] =>
      Array.from({ length: sides }, (_, i) => {
        const ang = (turn * i) / sides
        const ca = Math.cos(ang)
        const sa = Math.sin(ang)
        const n = new V().addScaledVector(u, ca).addScaledVector(v, sa).normalize()
        return { p: center.clone().addScaledVector(n, r), n, u: i / sides }
      })
    band(mkRing(a, ra), mkRing(b, rb), lo, hi, TILE_BARK[1], TILE_BARK[1] + 0.24)
  }

  const bark = new C(0x885c57)
  const darkBark = new C(0x433045)
  const deepShade = new C(0x233548)
  const midGreen = new C(0x2e7556).lerp(new C(0x528844), rand() * 0.72)
  const tipSun = new C(0x88b96a).lerp(new C(0xcbb35e), rand() * 0.55)

  // Compact shaded opaque inner core so looking up inside a crown never looks hollow.
  // Mapped strictly inside the solid opaque center disc of the species leaf tile.
  function innerCore(
    center: T.Vector3,
    rx: number,
    ry: number,
    rz: number,
    crownCenter: T.Vector3,
    crownRadius: number,
    tile: [number, number, number, number],
    sides = 6,
  ) {
    const cu = (tile[0] + tile[2]) * 0.5
    const cv = (tile[1] + tile[3]) * 0.5
    const rUv = 0.055
    const mkVert = (px: number, py: number, pz: number, uOff: number, vOff: number): number => {
      const p = new V(center.x + px, center.y + py, center.z + pz)
      const n = p.clone().sub(crownCenter)
      n.y += crownRadius * 0.16
      if (n.lengthSq() < 1e-6) n.set(0, 1, 0)
      else n.normalize()
      const shadeT = T.MathUtils.clamp(0.28 + n.y * 0.45, 0.05, 0.75)
      const col = deepShade.clone().lerp(midGreen, shadeT).multiplyScalar(0.68)
      return addVert(p, n, col, cu + uOff, cv + vOff)
    }
    const bot = mkVert(0, -ry, 0, 0, -rUv)
    const top = mkVert(0, ry, 0, 0, rUv)
    const ringIds = Array.from({ length: sides }, (_, i) => {
      const a = (turn * i) / sides
      return mkVert(Math.cos(a) * rx, 0, Math.sin(a) * rz, Math.cos(a) * rUv, Math.sin(a) * rUv)
    })
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides
      idx.push(bot, ringIds[j], ringIds[i])
      idx.push(ringIds[i], ringIds[j], top)
    }
  }

  // Shallow V-folded 2-quad botanical sprig card (4 tris, 6 verts) with smooth
  // canopy-transferred outward normals so overlapping leaf sprays wrap light volumetrically.
  function leafCard(
    center: T.Vector3,
    halfW: number,
    halfH: number,
    tile: [number, number, number, number],
    crownCenter: T.Vector3,
    crownRadius: number,
    rot: T.Euler,
    aoBoost = 1,
    warmShift = 0,
  ) {
    const [u0, v0, u1, v1] = tile
    const uMid = (u0 + u1) * 0.5
    const vMid = (v0 + v1) * 0.5
    const camber = Math.min(halfW, halfH) * 0.28
    const cardTone = midGreen.clone().lerp(tipSun, T.MathUtils.clamp(rand() * 0.34 + warmShift, 0, 0.85))
    const cardUp = new V(0, 0, 1).applyEuler(rot).normalize()

    const mkVert = (lx: number, ly: number, lz: number, u: number, v: number): number => {
      const local = new V(lx, ly, lz).applyEuler(rot)
      const wp = local.add(center)
      const gN = wp.clone().sub(crownCenter)
      gN.y += crownRadius * 0.24
      if (gN.lengthSq() < 1e-6) gN.set(0, 1, 0)
      else gN.normalize()
      const n = cardUp.clone().multiplyScalar(0.24).addScaledVector(gN, 0.76).normalize()

      const distCore = wp.distanceTo(crownCenter) / Math.max(0.05, crownRadius)
      const coreAO = T.MathUtils.clamp(0.48 + 0.58 * distCore, 0.42, 1.12) * aoBoost
      const sunH = T.MathUtils.clamp(0.50 + n.y * 0.46, 0, 1)
      const col =
        sunH < 0.5
          ? deepShade.clone().lerp(cardTone, sunH * 2.0)
          : cardTone.clone().lerp(tipSun, (sunH - 0.5) * 1.9)
      col.multiplyScalar(coreAO)
      return addVert(wp, n, col, u, v)
    }

    // 3x2 shallow cup/fold (4 triangles, zero harsh planar edges)
    const bl = mkVert(-halfW, -halfH, -camber, u0, v0)
    const bm = mkVert(0, -halfH, camber * 0.55, uMid, v0)
    const br = mkVert(halfW, -halfH, -camber, u1, v0)
    const tl = mkVert(-halfW, halfH, -camber, u0, v1)
    const tm = mkVert(0, halfH, camber * 0.55, uMid, v1)
    const tr = mkVert(halfW, halfH, -camber, u1, v1)
    idx.push(bl, bm, tm, bl, tm, tl)
    idx.push(bm, br, tr, bm, tr, tm)
    // Suppress unused warning on vMid when kept for clarity
    void vMid
  }

  // Oriented tuft of 2-3 crossed leaf cards hugging a bough endpoint
  function boughSprig(
    center: T.Vector3,
    size: number,
    aspectY: number,
    tile: [number, number, number, number],
    crownCenter: T.Vector3,
    crownRadius: number,
    cardCount = 3,
    aoBoost = 1,
    warmShift = 0,
  ) {
    const outDir = center.clone().sub(crownCenter).normalize()
    const yawBase = Math.atan2(outDir.x, outDir.z) + jitter(0.5)
    for (let k = 0; k < cardCount; k++) {
      const pitch = k === 0 ? -Math.PI * 0.36 + jitter(0.28) : -0.18 + jitter(0.45)
      const yaw = yawBase + (k * turn) / cardCount + jitter(0.32)
      const roll = jitter(0.55)
      const jOff = new V(jitter(size * 0.16), jitter(size * 0.14), jitter(size * 0.16))
      const sc = 0.88 + rand() * 0.28
      leafCard(
        center.clone().add(jOff),
        size * sc,
        size * aspectY * sc,
        tile,
        crownCenter,
        crownRadius,
        new T.Euler(pitch, yaw, roll, 'YXZ'),
        aoBoost * (0.92 + rand() * 0.16),
        warmShift + rand() * 0.12,
      )
    }
  }

  if (kind === 'palm') {
    const lean = radial(turn * rand(), 0.018 + rand() * 0.032)
    const spine = (t: number) => new V(lean.x * t * t, t * 0.835, lean.z * Math.sin(t * 2.1))
    let last = ring(spine(0), 0.029, 9, 0, 0.04)
    for (let i = 1; i <= 15; i++) {
      const t = i / 15
      const scar = i % 2 === 0 ? 0.0011 : -0.0005
      const r = 0.0135 + 0.0065 * t ** 10 + 0.0075 * (1 - t) ** 5 + scar + jitter(0.0005)
      const next = ring(spine(t), r, 9, t * 0.35, 0.03)
      const light = new C(0xb48067).lerp(bark, 0.48 + jitter(0.18))
      const v0 = TILE_BARK[1] + ((i - 1) / 15) * (TILE_BARK[3] - TILE_BARK[1])
      const v1 = TILE_BARK[1] + (i / 15) * (TILE_BARK[3] - TILE_BARK[1])
      band(last, next, bark.clone().multiplyScalar(0.66 + 0.16 * t), light, v0, v1)
      last = next
    }
    const crown = spine(1)
    for (let i = 0; i < 14; i++) {
      const a = (i * turn) / 14
      const l = radial(a - 0.33, 0.017).add(crown)
      const r = radial(a + 0.33, 0.017).add(crown)
      const ridge = radial(a, 0.036, -0.026).add(crown)
      const end = radial(a + jitter(0.14), 0.04 + jitter(0.01), -0.095 + jitter(0.03)).add(crown)
      const nOut = radial(a, 1, -0.25).normalize()
      const russet = new C(0xad7158).lerp(bark, rand())
      tri(l, ridge, r, nOut, nOut, nOut, russet, russet, russet, 0.65, 0.65, 0.72, 0.72, 0.78, 0.65)
      tri(l, end, ridge, nOut, nOut, nOut, darkBark, russet, bark, 0.65, 0.65, 0.72, 0.56, 0.78, 0.72)
      tri(ridge, end, r, nOut, nOut, nOut, bark, russet, darkBark, 0.72, 0.72, 0.72, 0.56, 0.78, 0.65)
    }
    // Palm fronds stay crisp opaque serrated blades (mapped into solid opaque center of Oak tile)
    const pCu = (TILE_OAK[0] + TILE_OAK[2]) * 0.5
    const pCv = (TILE_OAK[1] + TILE_OAK[3]) * 0.5
    for (let i = 0; i < 23; i++) {
      const a = i * 2.39996 + jitter(0.09)
      const tier = i < 7 ? 0 : i < 16 ? 1 : 2
      const dir = radial(a, 1)
      const side = radial(a - Math.PI / 2, 1)
      const length = [0.205, 0.255, 0.155][tier] + jitter(0.022)
      const lift = [0.172, 0.248, 0.312][tier] + jitter(0.016)
      const end = [-0.142, -0.042, 0.112][tier] + jitter(0.03)
      const sweep = jitter(0.036)
      const width = 0.026 + jitter(0.006)
      const base = deepShade.clone().lerp(midGreen, [0.26, 0.48, 0.72][tier])
      const blade = midGreen
        .clone()
        .lerp(tipSun, [0.08, 0.28, 0.68][tier])
        .multiplyScalar(1 + jitter(0.14))
      const at = (t: number) => {
        const p = crown.clone().addScaledVector(dir, length * Math.sin(t * 1.44))
        p.addScaledVector(side, sweep * t * t)
        p.y += t * lift - (lift - end) * t ** 2.3
        return p
      }
      for (const sign of [-1, 1]) {
        const n = tier === 2 ? 5 : 7
        const rib = (p: T.Vector3, w: number) =>
          p
            .clone()
            .addScaledVector(side, sign * w)
            .add(new V(0, -w * 0.56, 0))
        let p = crown
        let seam = rib(p, 0.002)
        for (let j = 1; j <= n; j++) {
          const t = j / n
          const q = at(t)
          const w = width * (0.1 + 0.9 * Math.sin(t * Math.PI) ** 0.7)
          const notch = rib(q, w * 0.4)
          const point = rib(q, w * (1 + jitter(0.14)) + 0.003).addScaledVector(dir, 0.013)
          point.y -= 0.008 * t
          const col = base.clone().lerp(blade, Math.min(1, t * 1.75))
          const edge = col.clone().multiplyScalar(0.72 + jitter(0.08))
          tmpN
            .copy(dir)
            .multiplyScalar(0.35 * t)
            .addScaledVector(side, sign * 0.34)
            .add(new V(0, 0.85 - 0.32 * t, 0))
            .normalize()
          const fn = tmpN.clone()
          tri(p, q, seam, fn, fn, fn, col, col, edge, pCu, pCv, pCu + 0.02, pCv + 0.02, pCu - 0.02, pCv + 0.01)
          tri(q, notch, seam, fn, fn, fn, col, edge, edge, pCu + 0.02, pCv + 0.02, pCu, pCv - 0.02, pCu - 0.02, pCv + 0.01)
          tri(seam, notch, point, fn, fn, fn, edge, edge, col, pCu - 0.02, pCv + 0.01, pCu, pCv - 0.02, pCu + 0.03, pCv - 0.01)
          p = q
          seam = notch
        }
      }
    }
  } else if (kind === 'oak') {
    // Root-flared furrowed trunk splitting into 5 organic scaffold limbs
    const foot = new V(0, 0.06, 0)
    const fork = radial(turn * rand(), 0.022, 0.25 + jitter(0.02))
    const crownHub = radial(turn * rand(), 0.030, 0.49)
    band(ring(new V(), 0.062, 8, 0, 0.14), ring(foot, 0.044, 8, 0.1, 0.06), darkBark.clone().multiplyScalar(0.78), darkBark, TILE_BARK[1], TILE_BARK[1] + 0.12)
    band(ring(foot, 0.044, 8, 0.1, 0.06), ring(fork, 0.033, 8, 0.2, 0.04), darkBark, bark, TILE_BARK[1] + 0.12, TILE_BARK[3])
    limbSegment(fork, crownHub, 0.030, 0.020, 5, bark, darkBark)

    const crownCenter = new V(0, 0.69, 0)
    const crownRadius = 0.46

    // Compact dark interior core + broad sunlit top & lower spreading leaf-sprig cards
    innerCore(new V(0, 0.68, 0), 0.22, 0.14, 0.21, crownCenter, crownRadius, TILE_OAK, 6)
    boughSprig(new V(jitter(0.04), 0.88, jitter(0.04)), 0.27, 0.88, TILE_OAK, crownCenter, crownRadius, 3, 1.08, 0.16)
    boughSprig(new V(jitter(0.05), 0.72, jitter(0.05)), 0.26, 0.86, TILE_OAK, crownCenter, crownRadius, 2, 0.86, 0.0)

    const limbCount = 5
    const baseAngle = rand() * turn
    for (let i = 0; i < limbCount; i++) {
      const a = baseAngle + (i * turn) / limbCount + jitter(0.20)
      const elbow = radial(a, 0.14 + jitter(0.02), 0.36 + jitter(0.03))
      const tipB = radial(a + jitter(0.16), 0.27 + jitter(0.03), 0.54 + jitter(0.035))
      limbSegment(fork, elbow, 0.023, 0.016, 5, bark, darkBark)
      limbSegment(elbow, tipB, 0.015, 0.008, 4, darkBark, bark)

      const lowCenter = radial(a, 0.28 + jitter(0.03), 0.56 + jitter(0.04))
      boughSprig(lowCenter, 0.245 + jitter(0.025), 0.88, TILE_OAK, crownCenter, crownRadius, 3, 0.94, 0.04)

      const midAngle = a + turn / (limbCount * 2) + jitter(0.18)
      const midCenter = radial(midAngle, 0.22 + jitter(0.025), 0.75 + jitter(0.04))
      boughSprig(midCenter, 0.23 + jitter(0.02), 0.88, TILE_OAK, crownCenter, crownRadius, 3, 1.04, 0.14)
    }
  } else if (kind === 'cypress') {
    // Tapered furrowed trunk + slim shaded inner spindle + overlapping feathery needle-fan cards
    band(ring(new V(), 0.032, 6), ring(new V(0, 0.22, 0), 0.020, 6), darkBark, bark, TILE_BARK[1], TILE_BARK[3])
    limbSegment(new V(0, 0.18, 0), new V(0, 0.90, 0), 0.017, 0.004, 4, darkBark, bark)

    const crownCenter = new V(0, 0.54, 0)
    const crownRadius = 0.42
    innerCore(new V(0, 0.54, 0), 0.068, 0.34, 0.064, crownCenter, crownRadius, TILE_CYPRESS, 6)

    const tiers = 10
    for (let i = 0; i < tiers; i++) {
      const t = i / (tiers - 1)
      const y = 0.16 + t * 0.74
      const env = Math.sin(Math.pow(t, 0.70) * Math.PI * 0.93) * (0.145 + 0.02 * Math.sin(t * 9))
      const r = Math.max(0.045, env)
      const cards = t < 0.72 ? 3 : 2
      const swayX = 0.012 * Math.sin(t * 4.8 + variant)
      const swayZ = 0.010 * Math.cos(t * 3.7 + variant)
      for (let w = 0; w < cards; w++) {
        const a = i * 2.39996 + (w * turn) / cards + jitter(0.24)
        const c = new V(swayX + Math.cos(a) * r * 0.28, y + jitter(0.014), swayZ + Math.sin(a) * r * 0.28)
        leafCard(
          c,
          r * 1.15,
          0.11 + (1 - t) * 0.04,
          TILE_CYPRESS,
          crownCenter,
          crownRadius,
          new T.Euler(-0.22 + jitter(0.2), a + Math.PI * 0.5, jitter(0.25), 'YXZ'),
          0.88 + t * 0.20,
          t * 0.16,
        )
      }
    }
    leafCard(new V(0.01 * Math.sin(variant), 0.94, 0), 0.065, 0.09, TILE_CYPRESS, crownCenter, crownRadius, new T.Euler(0, rand() * turn, 0), 1.08, 0.20)
  } else {
    // Organic ornamental shrub mound: compact shaded inner core + radiating botanical leaf cards
    const crownCenter = new V(0, 0.40, 0)
    const crownRadius = 0.70
    innerCore(new V(0, 0.38, 0), 0.42, 0.24, 0.40, crownCenter, crownRadius, TILE_SHRUB, 6)
    const baseA = rand() * turn
    for (let i = 0; i < 6; i++) {
      const a = baseA + (i * turn) / 6 + jitter(0.25)
      boughSprig(radial(a, 0.38 + jitter(0.05), 0.34 + jitter(0.04)), 0.38 + jitter(0.04), 0.85, TILE_SHRUB, crownCenter, crownRadius, 2, 0.90, 0.04)
    }
    for (let i = 0; i < 3; i++) {
      const a = baseA + 0.5 + (i * turn) / 3 + jitter(0.22)
      boughSprig(radial(a, 0.19 + jitter(0.04), 0.56 + jitter(0.04)), 0.38 + jitter(0.03), 0.82, TILE_SHRUB, crownCenter, crownRadius, 2, 1.06, 0.14)
    }
  }

  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new T.Float32BufferAttribute(norm, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeBoundingBox()
  const { min, max } = g.boundingBox!
  const height = max.y - min.y
  const width = kind === 'palm' ? 0.47 / Math.max(max.x - min.x, max.z - min.z) : 1 / height
  g.translate(0, -min.y, 0)
  g.scale(width, 1 / height, width)

  const nAttr = g.attributes.normal
  const invW = 1 / width
  const invH = height
  for (let i = 0; i < nAttr.count; i++) {
    tmpN.set(nAttr.getX(i) * invW, nAttr.getY(i) * invH, nAttr.getZ(i) * invW).normalize()
    nAttr.setXYZ(i, tmpN.x, tmpN.y, tmpN.z)
  }
  return g
}
