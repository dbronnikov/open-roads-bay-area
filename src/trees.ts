import * as T from 'three'

type Species = 'palm' | 'oak' | 'cypress' | 'shrub'
const V = T.Vector3
const C = T.Color
const turn = 2 * Math.PI
const radial = (a: number, r: number, h = 0) => new V(Math.cos(a) * r, h, Math.sin(a) * r)

// Layered, organic unit-height tree & shrub meshes with smooth canopy-transferred
// normals, interior-to-tip canopy AO, and smooth cylindrical bark geometry.
// Colors are linear in the vertex buffer; PBR lighting, SSS, and scale come from the scene.
export function treeGeo(kind: Species, variant: number): T.BufferGeometry {
  let seed = Math.imul(variant + 117, 1013904223)
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const jitter = (range: number) => range * (2 * rand() - 1)
  const pos: number[] = []
  const norm: number[] = []
  const rgb: number[] = []

  const tmpN = new V()

  function pushVert(p: T.Vector3, n: T.Vector3, c: T.Color) {
    pos.push(p.x, p.y, p.z)
    norm.push(n.x, n.y, n.z)
    rgb.push(c.r, c.g, c.b)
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
  ) {
    pushVert(a, na, ca)
    pushVert(b, nb, cb)
    pushVert(c, nc, cc)
  }

  type RingPoint = { p: T.Vector3; n: T.Vector3 }

  function ring(center: T.Vector3, radius: number, count: number, phase = 0, wobble = 0): RingPoint[] {
    return Array.from({ length: count }, (_, i) => {
      const a = phase + (turn * i) / count
      const r = radius * (1 + wobble * Math.sin(a * 3 + center.y * 11))
      const nx = Math.cos(a)
      const nz = Math.sin(a)
      return {
        p: new V(center.x + nx * r, center.y, center.z + nz * r),
        n: new V(nx, 0.08, nz).normalize(),
      }
    })
  }

  function band(a: RingPoint[], b: RingPoint[], lo: T.Color, hi: T.Color) {
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length
      const f = 1 + jitter(0.08)
      const l = lo.clone().multiplyScalar(f)
      const h = hi.clone().multiplyScalar(f)
      tri(a[i].p, b[i].p, a[j].p, a[i].n, b[i].n, a[j].n, l, h, l)
      tri(a[j].p, b[i].p, b[j].p, a[j].n, b[i].n, b[j].n, l, h, h)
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
        return { p: center.clone().addScaledVector(n, r), n }
      })
    band(mkRing(a, ra), mkRing(b, rb), lo, hi)
  }

  const bark = new C(0x7c5454)
  const darkBark = new C(0x3e2d43)
  const deepShade = new C(0x233349)
  const midGreen = new C(0x296e5a).lerp(new C(0x4c7d46), rand() * 0.72)
  const tipSun = new C(0x7eb06a).lerp(new C(0xc2a85b), rand() * 0.55)

  // Compact, scalloped organic foliage cushion pad (2 elevation rings + apex/base)
  // with smooth canopy-transferred normals and interior-to-outer AO gradation.
  function leafCluster(
    center: T.Vector3,
    rx: number,
    ry: number,
    rz: number,
    crownCenter: T.Vector3,
    crownRadius: number,
    sides = 6,
    aoBoost = 1,
    warmShift = 0,
  ) {
    const rot = new T.Euler(jitter(0.28), turn * rand(), jitter(0.28))
    const padTone = midGreen.clone().lerp(tipSun, T.MathUtils.clamp(rand() * 0.28 + warmShift, 0, 0.75))
    const padPhase = rand() * turn

    const evalPoint = (elev: number, az: number): { p: T.Vector3; n: T.Vector3; c: T.Color } => {
      const cosE = Math.cos(elev)
      const sinE = Math.sin(elev)
      const scallop = 1 + 0.16 * Math.sin(az * 3 + padPhase) + 0.09 * Math.cos(az * 2 - padPhase * 0.7)
      const local = new V(Math.cos(az) * cosE * rx * scallop, sinE * ry, Math.sin(az) * cosE * rz * scallop)
      local.applyEuler(rot)
      const worldP = local.clone().add(center)

      // Smooth canopy-transferred normal: 34% local cluster dome + 66% global canopy outward
      const localN = new V(
        local.x / Math.max(0.01, rx),
        local.y / Math.max(0.01, ry),
        local.z / Math.max(0.01, rz),
      ).normalize()
      const globalN = worldP.clone().sub(crownCenter)
      globalN.y += crownRadius * 0.22
      if (globalN.lengthSq() < 1e-6) globalN.set(0, 1, 0)
      else globalN.normalize()
      const blendedN = localN.multiplyScalar(0.34).addScaledVector(globalN, 0.66).normalize()

      const distFromCore = worldP.distanceTo(crownCenter) / Math.max(0.05, crownRadius)
      const coreAO = T.MathUtils.clamp(0.42 + 0.60 * distFromCore, 0.38, 1.08) * aoBoost
      const heightShade = T.MathUtils.clamp(0.50 + blendedN.y * 0.46 + sinE * 0.18, 0, 1)
      const col =
        heightShade < 0.54
          ? deepShade.clone().lerp(padTone, heightShade / 0.54)
          : padTone.clone().lerp(tipSun, (heightShade - 0.54) * 1.85)
      col.multiplyScalar(coreAO)
      return { p: worldP, n: blendedN, c: col }
    }

    const botCenter = evalPoint(-Math.PI * 0.48, 0)
    const topCenter = evalPoint(Math.PI * 0.48, 0)
    const rLow = Array.from({ length: sides }, (_, i) => evalPoint(-0.26, (turn * i) / sides))
    const rHigh = Array.from({ length: sides }, (_, i) => evalPoint(0.44, (turn * (i + 0.45)) / sides))

    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides
      tri(botCenter.p, rLow[j].p, rLow[i].p, botCenter.n, rLow[j].n, rLow[i].n, botCenter.c, rLow[j].c, rLow[i].c)
      tri(rLow[i].p, rLow[j].p, rHigh[i].p, rLow[i].n, rLow[j].n, rHigh[i].n, rLow[i].c, rLow[j].c, rHigh[i].c)
      tri(rLow[j].p, rHigh[j].p, rHigh[i].p, rLow[j].n, rHigh[j].n, rHigh[i].n, rLow[j].c, rHigh[j].c, rHigh[i].c)
      tri(rHigh[i].p, rHigh[j].p, topCenter.p, rHigh[i].n, rHigh[j].n, topCenter.n, rHigh[i].c, rHigh[j].c, topCenter.c)
    }
  }

  // Compound layered bough: one broad primary foliage pad surrounded by 2-3 smaller
  // nested peripheral leaf puffs hugging the silhouette (creates organic ruffled edges
  // with ZERO sharp spikes!).
  function layeredBough(
    center: T.Vector3,
    rx: number,
    ry: number,
    rz: number,
    crownCenter: T.Vector3,
    crownRadius: number,
    puffs = 3,
    aoBoost = 1,
  ) {
    leafCluster(center, rx, ry, rz, crownCenter, crownRadius, 6, aoBoost * 0.96, 0)
    const baseA = rand() * turn
    for (let k = 0; k < puffs; k++) {
      const a = baseA + (k * turn) / puffs + jitter(0.32)
      const off = new V(
        Math.cos(a) * rx * (0.58 + rand() * 0.24),
        jitter(ry * 0.42) + ry * 0.14,
        Math.sin(a) * rz * (0.58 + rand() * 0.24),
      )
      const subScale = 0.44 + rand() * 0.18
      leafCluster(
        center.clone().add(off),
        rx * subScale,
        ry * (subScale * 0.95),
        rz * subScale,
        crownCenter,
        crownRadius,
        5,
        aoBoost * (0.94 + rand() * 0.14),
        0.08 + rand() * 0.12,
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
      band(last, next, bark.clone().multiplyScalar(0.66 + 0.16 * t), light)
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
      tri(l, ridge, r, nOut, nOut, nOut, russet)
      tri(l, end, ridge, nOut, nOut, nOut, darkBark, russet, bark)
      tri(ridge, end, r, nOut, nOut, nOut, bark, russet, darkBark)
    }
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
          tri(p, q, seam, fn, fn, fn, col, col, edge)
          tri(q, notch, seam, fn, fn, fn, col, edge, edge)
          tri(seam, notch, point, fn, fn, fn, edge, edge, col)
          p = q
          seam = notch
        }
      }
    }
  } else if (kind === 'oak') {
    // Root-flared smooth 9-sided trunk splitting into organic scaffold limbs
    const foot = new V(0, 0.06, 0)
    const fork = radial(turn * rand(), 0.022, 0.25 + jitter(0.02))
    const crownHub = radial(turn * rand(), 0.030, 0.49)
    band(ring(new V(), 0.062, 9, 0, 0.14), ring(foot, 0.044, 9, 0.1, 0.06), darkBark.clone().multiplyScalar(0.78), darkBark)
    band(ring(foot, 0.044, 9, 0.1, 0.06), ring(fork, 0.033, 9, 0.2, 0.04), darkBark, bark)
    limbSegment(fork, crownHub, 0.031, 0.022, 7, bark, darkBark)

    const crownCenter = new V(0, 0.69, 0)
    const crownRadius = 0.44

    // Shaded inner heart bough + sunlit crown crest
    leafCluster(new V(0, 0.68, 0), 0.24, 0.16, 0.23, crownCenter, crownRadius, 6, 0.78, -0.05)
    layeredBough(new V(jitter(0.04), 0.87, jitter(0.04)), 0.21, 0.125, 0.20, crownCenter, crownRadius, 3, 1.06)

    // 5 primary scaffold limbs supporting tiered, airy multi-puff leaf boughs
    const limbCount = 5
    const baseAngle = rand() * turn
    for (let i = 0; i < limbCount; i++) {
      const a = baseAngle + (i * turn) / limbCount + jitter(0.20)
      const elbow = radial(a, 0.14 + jitter(0.02), 0.36 + jitter(0.03))
      const tipB = radial(a + jitter(0.16), 0.27 + jitter(0.03), 0.54 + jitter(0.035))
      limbSegment(fork, elbow, 0.024, 0.017, 6, bark, darkBark)
      limbSegment(elbow, tipB, 0.016, 0.008, 5, darkBark, bark)

      // Lower spreading leafy bough with peripheral sub-puffs
      const lowCenter = radial(a, 0.29 + jitter(0.03), 0.56 + jitter(0.04))
      layeredBough(lowCenter, 0.185 + jitter(0.02), 0.11 + jitter(0.014), 0.175 + jitter(0.02), crownCenter, crownRadius, 3, 0.94)

      // Staggered mid-upper foliage tier between limbs
      const midAngle = a + turn / (limbCount * 2) + jitter(0.18)
      const midCenter = radial(midAngle, 0.23 + jitter(0.025), 0.73 + jitter(0.04))
      layeredBough(midCenter, 0.175 + jitter(0.02), 0.115 + jitter(0.015), 0.165 + jitter(0.02), crownCenter, crownRadius, 2, 1.02)

      // Upper shoulder tuft
      const hiCenter = radial(a + 0.3 + jitter(0.2), 0.145 + jitter(0.02), 0.85 + jitter(0.03))
      leafCluster(hiCenter, 0.14 + jitter(0.018), 0.10 + jitter(0.015), 0.135 + jitter(0.018), crownCenter, crownRadius, 6, 1.05, 0.1)
    }
  } else if (kind === 'cypress') {
    // Tapered smooth trunk + 13 spiraled overlapping evergreen foliage whorls (no spikes)
    band(ring(new V(), 0.032, 8), ring(new V(0, 0.22, 0), 0.020, 8), darkBark, bark)
    limbSegment(new V(0, 0.18, 0), new V(0, 0.92, 0), 0.018, 0.004, 6, darkBark, bark)

    const crownCenter = new V(0, 0.54, 0)
    const crownRadius = 0.42
    const tiers = 12
    for (let i = 0; i < tiers; i++) {
      const t = i / (tiers - 1)
      const y = 0.15 + t * 0.79
      const envelope = Math.sin(Math.pow(t, 0.72) * Math.PI * 0.92) * (0.118 + 0.02 * Math.sin(t * 9))
      const r = Math.max(0.024, envelope)
      const swayX = 0.014 * Math.sin(t * 4.8 + variant)
      const swayZ = 0.012 * Math.cos(t * 3.7 + variant)
      const whorls = t < 0.78 ? 3 : 2
      for (let w = 0; w < whorls; w++) {
        const a = i * 2.39996 + (w * turn) / whorls + jitter(0.24)
        const offR = r * (0.46 + rand() * 0.2)
        const c = new V(swayX + Math.cos(a) * offR, y + jitter(0.014), swayZ + Math.sin(a) * offR)
        leafCluster(c, r * 0.84, 0.068 + (1 - t) * 0.026, r * 0.78, crownCenter, crownRadius, 5, 0.88 + t * 0.18, t * 0.14)
      }
    }
    leafCluster(new V(0.01 * Math.sin(variant), 0.965, 0), 0.032, 0.052, 0.032, crownCenter, crownRadius, 5, 1.08, 0.18)
  } else {
    // Organic layered ornamental shrub mound: nested soft scalloped leaf puffs (no spikes!)
    const crownCenter = new V(0, 0.40, 0)
    const crownRadius = 0.72
    leafCluster(new V(0, 0.56, 0), 0.46, 0.30, 0.44, crownCenter, crownRadius, 6, 1.02, 0.08)
    const lobes = 8
    for (let i = 0; i < lobes; i++) {
      const a = (i * turn) / lobes + jitter(0.24)
      const tier = i % 2
      const distR = tier === 0 ? 0.46 + jitter(0.06) : 0.34 + jitter(0.05)
      const y = tier === 0 ? 0.33 + jitter(0.04) : 0.52 + jitter(0.05)
      layeredBough(
        radial(a, distR, y),
        0.29 + jitter(0.04),
        0.21 + jitter(0.03),
        0.27 + jitter(0.04),
        crownCenter,
        crownRadius,
        2,
        tier === 0 ? 0.88 : 1.03,
      )
    }
  }

  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setAttribute('normal', new T.Float32BufferAttribute(norm, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  geo.computeBoundingBox()
  const { min, max } = geo.boundingBox!
  const height = max.y - min.y
  const width = kind === 'palm' ? 0.47 / Math.max(max.x - min.x, max.z - min.z) : 1 / height
  geo.translate(0, -min.y, 0)
  geo.scale(width, 1 / height, width)

  // Re-normalize vertex normals after non-uniform X/Z vs Y scaling
  const nAttr = geo.attributes.normal
  const invW = 1 / width
  const invH = height
  for (let i = 0; i < nAttr.count; i++) {
    tmpN.set(nAttr.getX(i) * invW, nAttr.getY(i) * invH, nAttr.getZ(i) * invW).normalize()
    nAttr.setXYZ(i, tmpN.x, tmpN.y, tmpN.z)
  }
  return geo
}
