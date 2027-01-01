// Pure-Node glTF 2.0 binary (.glb) writer & creased-normal geometry builder.
// Enforces right-handed CCW outward winding, crease-angle normal splitting
// (crisp automotive character lines with zero blobby normal smearing),
// exact AutomotiveSlot material naming, and compact indexed binary packing.

export const DEFAULT_MATERIALS = {
  paint:           { baseColorFactor: [0.85, 0.14, 0.16, 1], metallicFactor: 0.45, roughnessFactor: 0.22 },
  paint_secondary: { baseColorFactor: [0.14, 0.15, 0.18, 1], metallicFactor: 0.35, roughnessFactor: 0.26 },
  glass:           { baseColorFactor: [0.06, 0.09, 0.13, 0.82], metallicFactor: 0.1, roughnessFactor: 0.06, alphaMode: 'BLEND' },
  glass_clear:     { baseColorFactor: [0.88, 0.94, 1.0, 0.32], metallicFactor: 0.05, roughnessFactor: 0.04, alphaMode: 'BLEND' },
  chrome:          { baseColorFactor: [0.92, 0.94, 0.97, 1], metallicFactor: 1.0, roughnessFactor: 0.08 },
  trim:            { baseColorFactor: [0.11, 0.12, 0.14, 1], metallicFactor: 0.12, roughnessFactor: 0.56 },
  carbon:          { baseColorFactor: [0.13, 0.14, 0.16, 1], metallicFactor: 0.22, roughnessFactor: 0.32 },
  tire:            { baseColorFactor: [0.09, 0.095, 0.105, 1], metallicFactor: 0.02, roughnessFactor: 0.86 },
  rim:             { baseColorFactor: [0.76, 0.78, 0.82, 1], metallicFactor: 0.88, roughnessFactor: 0.2 },
  brake_disc:      { baseColorFactor: [0.58, 0.6, 0.64, 1], metallicFactor: 0.9, roughnessFactor: 0.34 },
  caliper:         { baseColorFactor: [0.82, 0.12, 0.12, 1], metallicFactor: 0.35, roughnessFactor: 0.28 },
  light_head:      { baseColorFactor: [1.0, 0.98, 0.94, 1], metallicFactor: 0.1, roughnessFactor: 0.1, emissiveFactor: [1.0, 0.96, 0.88] },
  light_tail:      { baseColorFactor: [0.85, 0.06, 0.05, 1], metallicFactor: 0.1, roughnessFactor: 0.14, emissiveFactor: [0.95, 0.07, 0.04] },
  light_amber:     { baseColorFactor: [1.0, 0.58, 0.06, 1], metallicFactor: 0.1, roughnessFactor: 0.15, emissiveFactor: [1.0, 0.55, 0.04] },
  light_reverse:   { baseColorFactor: [0.92, 0.95, 1.0, 1], metallicFactor: 0.1, roughnessFactor: 0.14, emissiveFactor: [0.45, 0.48, 0.52] },
  light_blue:      { baseColorFactor: [0.08, 0.36, 1.0, 1], metallicFactor: 0.1, roughnessFactor: 0.14, emissiveFactor: [0.12, 0.45, 1.0] },
  interior:        { baseColorFactor: [0.1, 0.105, 0.12, 1], metallicFactor: 0.05, roughnessFactor: 0.78 },
  undercarriage:   { baseColorFactor: [0.05, 0.055, 0.065, 1], metallicFactor: 0.08, roughnessFactor: 0.9 },
  exhaust:         { baseColorFactor: [0.72, 0.74, 0.78, 1], metallicFactor: 0.92, roughnessFactor: 0.24 },
  // Cockpit bespoke materials
  dash_pad:        { baseColorFactor: [0.09, 0.095, 0.11, 1], metallicFactor: 0.04, roughnessFactor: 0.74 },
  cowl_leather:    { baseColorFactor: [0.085, 0.09, 0.105, 1], metallicFactor: 0.04, roughnessFactor: 0.72 },
  leather_wheel:   { baseColorFactor: [0.08, 0.085, 0.1, 1], metallicFactor: 0.05, roughnessFactor: 0.68 },
  alcantara:       { baseColorFactor: [0.1, 0.1, 0.12, 1], metallicFactor: 0.02, roughnessFactor: 0.92 },
  accent_stitch:   { baseColorFactor: [0.76, 0.1, 0.12, 1], metallicFactor: 0.05, roughnessFactor: 0.6 },
  screen_bezel:    { baseColorFactor: [0.04, 0.045, 0.055, 1], metallicFactor: 0.1, roughnessFactor: 0.08 },
  dark_metal:      { baseColorFactor: [0.22, 0.24, 0.28, 1], metallicFactor: 0.72, roughnessFactor: 0.34 },
  alcantara_red:   { baseColorFactor: [0.68, 0.09, 0.12, 1], metallicFactor: 0.02, roughnessFactor: 0.88 },
  leather_tan:     { baseColorFactor: [0.46, 0.29, 0.17, 1], metallicFactor: 0.04, roughnessFactor: 0.62 },
  wood_ash:        { baseColorFactor: [0.32, 0.22, 0.14, 1], metallicFactor: 0.04, roughnessFactor: 0.68 },
  wood_walnut:     { baseColorFactor: [0.32, 0.21, 0.13, 1], metallicFactor: 0.04, roughnessFactor: 0.66 },
  metal_brushed:   { baseColorFactor: [0.66, 0.69, 0.73, 1], metallicFactor: 0.85, roughnessFactor: 0.32 },
  accent_yellow:   { baseColorFactor: [0.95, 0.76, 0.08, 1], metallicFactor: 0.15, roughnessFactor: 0.35 },
  accent_red:      { baseColorFactor: [0.85, 0.12, 0.14, 1], metallicFactor: 0.15, roughnessFactor: 0.35 },
  screen_glass:    { baseColorFactor: [0.05, 0.07, 0.1, 1], metallicFactor: 0.1, roughnessFactor: 0.08 },
  mirror_glass:    { baseColorFactor: [0.78, 0.83, 0.88, 1], metallicFactor: 0.95, roughnessFactor: 0.04 },
}

function vSub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]] }
function vCross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}
function vDot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2] }
function vLen(a) { return Math.hypot(a[0], a[1], a[2]) }
function vNorm(a) {
  const l = vLen(a)
  return l > 1e-10 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0]
}

export class MeshPart {
  constructor(material, creaseDeg = 34) {
    this.material = material
    this.creaseCos = Math.cos((creaseDeg * Math.PI) / 180)
    // Raw triangles: each tri is { p: [v0, v1, v2], uv: [uv0, uv1, uv2], smoothGroup: number }
    this.tris = []
    this._smoothGroup = 1
  }

  nextSmoothGroup() {
    this._smoothGroup++
    return this._smoothGroup
  }

  addTri(a, b, c, uvA = [0, 0], uvB = [1, 0], uvC = [1, 1], sg = 0) {
    // Reject degenerate triangles
    const ab = vSub(b, a)
    const ac = vSub(c, a)
    const cr = vCross(ab, ac)
    if (vLen(cr) < 1e-9) return
    this.tris.push({ p: [a, b, c], uv: [uvA, uvB, uvC], n: vNorm(cr), sg })
  }

  // CCW quad (a -> b -> c -> d viewed from outside)
  addQuad(a, b, c, d, uvA = [0, 0], uvB = [1, 0], uvC = [1, 1], uvD = [0, 1], sg = 0) {
    this.addTri(a, b, c, uvA, uvB, uvC, sg)
    this.addTri(a, c, d, uvA, uvC, uvD, sg)
  }

  // Mirror quad across X=0 (flips winding to preserve CCW outward normal!)
  addQuadMirroredX(a, b, c, d, uvA = [0, 0], uvB = [1, 0], uvC = [1, 1], uvD = [0, 1], sg = 0) {
    const mx = (p) => [-p[0], p[1], p[2]]
    this.addQuad(mx(a), mx(d), mx(c), mx(b), uvA, uvD, uvC, uvB, sg)
  }

  // Axis-aligned or oriented crisp box (sharp 90° edges via distinct smooth groups or crease threshold)
  addBox(cx, cy, cz, sx, sy, sz, rotX = 0, rotY = 0, rotZ = 0) {
    const hx = sx / 2, hy = sy / 2, hz = sz / 2
    const cX = Math.cos(rotX), sX = Math.sin(rotX)
    const cY = Math.cos(rotY), sY = Math.sin(rotY)
    const cZ = Math.cos(rotZ), sZ = Math.sin(rotZ)
    const xf = (x, y, z) => {
      // Euler Z -> X -> Y
      let x1 = x * cZ - y * sZ
      let y1 = x * sZ + y * cZ
      let z1 = z
      let y2 = y1 * cX - z1 * sX
      let z2 = y1 * sX + z1 * cX
      let x3 = x1 * cY + z2 * sY
      let z3 = -x1 * sY + z2 * cY
      return [cx + x3, cy + y2, cz + z3]
    }
    const p = [
      xf(-hx, -hy, -hz), // 0
      xf( hx, -hy, -hz), // 1
      xf( hx,  hy, -hz), // 2
      xf(-hx,  hy, -hz), // 3
      xf(-hx, -hy,  hz), // 4
      xf( hx, -hy,  hz), // 5
      xf( hx,  hy,  hz), // 6
      xf(-hx,  hy,  hz), // 7
    ]
    // All 6 faces CCW from outside
    this.addQuad(p[4], p[5], p[6], p[7]) // +Z
    this.addQuad(p[1], p[0], p[3], p[2]) // -Z
    this.addQuad(p[5], p[1], p[2], p[6]) // +X
    this.addQuad(p[0], p[4], p[7], p[3]) // -X
    this.addQuad(p[7], p[6], p[2], p[3]) // +Y
    this.addQuad(p[0], p[1], p[5], p[4]) // -Y
  }

  // Chamfered / beveled box along all edges (dramatically better specular catch-lights than plain boxes!)
  addBeveledBox(cx, cy, cz, sx, sy, sz, bevel = 0.012, rotX = 0, rotY = 0, rotZ = 0) {
    const b = Math.min(bevel, sx * 0.35, sy * 0.35, sz * 0.35)
    if (b < 0.001) return this.addBox(cx, cy, cz, sx, sy, sz, rotX, rotY, rotZ)
    const cX = Math.cos(rotX), sX = Math.sin(rotX)
    const cY = Math.cos(rotY), sY = Math.sin(rotY)
    const cZ = Math.cos(rotZ), sZ = Math.sin(rotZ)
    const xf = (x, y, z) => {
      let x1 = x * cZ - y * sZ
      let y1 = x * sZ + y * cZ
      let z1 = z
      let y2 = y1 * cX - z1 * sX
      let z2 = y1 * sX + z1 * cX
      let x3 = x1 * cY + z2 * sY
      let z3 = -x1 * sY + z2 * cY
      return [cx + x3, cy + y2, cz + z3]
    }
    // 4-ring loft along Z with chamfered XY cross-section
    const hx = sx / 2, hy = sy / 2, hz = sz / 2
    const ix = hx - b, iy = hy - b, iz = hz - b
    const ring = (rx, ry, z) => [
      xf(-rx + b * 0.7, -ry, z),
      xf( rx - b * 0.7, -ry, z),
      xf( rx, -ry + b * 0.7, z),
      xf( rx,  ry - b * 0.7, z),
      xf( rx - b * 0.7,  ry, z),
      xf(-rx + b * 0.7,  ry, z),
      xf(-rx,  ry - b * 0.7, z),
      xf(-rx, -ry + b * 0.7, z),
    ]
    const rings = [
      ring(ix, iy, -hz),
      ring(hx, hy, -iz),
      ring(hx, hy,  iz),
      ring(ix, iy,  hz),
    ]
    const n = 8
    const sg = this.nextSmoothGroup()
    for (let r = 0; r < rings.length - 1; r++) {
      const a = rings[r], bn = rings[r + 1]
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n
        // Check winding: ring goes CCW in XY as seen from +Z; advancing from -Z to +Z -> outward is (a[i], a[j], bn[j], bn[i])?
        // Let's verify: bottom edge a[0]=(-x,-y,-z), a[1]=(+x,-y,-z), bn[1]=(+x,-y,+z).
        // (a[1]-a[0]) = (+1,0,0), (bn[1]-a[0]) = (+1,0,+1) -> cross = (0, -1, 0) = outward -Y! YES!
        this.addQuad(a[i], a[j], bn[j], bn[i], [0, 0], [1, 0], [1, 1], [0, 1], sg)
      }
    }
    // Front cap (-Z, normal -Z: CW in XY from +Z = reversed fan)
    const cFront = xf(0, 0, -hz)
    const cBack = xf(0, 0, hz)
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      this.addTri(cFront, rings[0][j], rings[0][i], [0.5, 0.5], [1, 0], [0, 0], 0)
      this.addTri(cBack, rings[3][i], rings[3][j], [0.5, 0.5], [0, 0], [1, 0], 0)
    }
  }

  // Loft a sequence of 2D/3D closed or open cross-section rings.
  // If closedU=true, wraps last point in each ring to first.
  // Assumes ring points progress CCW around the loft axis when viewed from the LAST ring toward the FIRST ring
  // (e.g. rings moving from -Z to +Z, points CCW in XY from +Z -> outward normal!).
  addLoft(rings, closedU = true, capStart = true, capEnd = true, smoothGroup = 0) {
    const sg = smoothGroup || this.nextSmoothGroup()
    const numRings = rings.length
    const n = rings[0].length
    const segs = closedU ? n : n - 1
    for (let r = 0; r < numRings - 1; r++) {
      const a = rings[r], b = rings[r + 1]
      const v0 = r / (numRings - 1), v1 = (r + 1) / (numRings - 1)
      for (let i = 0; i < segs; i++) {
        const j = (i + 1) % n
        const u0 = i / segs, u1 = (i + 1) / segs
        this.addQuad(a[i], a[j], b[j], b[i], [u0, v0], [u1, v0], [u1, v1], [u0, v1], sg)
      }
    }
    if (closedU && capStart) {
      const first = rings[0]
      const center = [0, 0, 0]
      for (const p of first) { center[0] += p[0]; center[1] += p[1]; center[2] += p[2] }
      center[0] /= n; center[1] /= n; center[2] /= n
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n
        this.addTri(center, first[j], first[i], [0.5, 0.5], [1, 0], [0, 0], 0)
      }
    }
    if (closedU && capEnd) {
      const last = rings[numRings - 1]
      const center = [0, 0, 0]
      for (const p of last) { center[0] += p[0]; center[1] += p[1]; center[2] += p[2] }
      center[0] /= n; center[1] /= n; center[2] /= n
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n
        this.addTri(center, last[i], last[j], [0.5, 0.5], [0, 0], [1, 0], 0)
      }
    }
  }

  // Cylinder along arbitrary axis (axis='x'|'y'|'z')
  addCylinder(cx, cy, cz, rStart, rEnd, length, segs = 20, axis = 'x', capStart = true, capEnd = true) {
    const half = length / 2
    const r0 = [], r1 = []
    for (let i = 0; i < segs; i++) {
      const th = (i / segs) * Math.PI * 2
      const cs = Math.cos(th), sn = Math.sin(th)
      if (axis === 'x') {
        // Advancing -X to +X: CCW from +X is (+Y -> +Z -> -Y -> -Z), i.e. (y=sn, z=-cs)?
        // Let's verify: cross((0, cos, sin) - ...):
        // Take a[0]=( -half, 0, r), a[1]=(-half, r*eps, r), b[1]=(+half, r*eps, r).
        // (a[1]-a[0])=(0, +eps, 0), (b[1]-a[0])=(+len, +eps, 0) -> cross = (0, 0, -eps*len) inward!
        // So for +X advancing, we want (y = -sn, z = cs) so a[0]=(0, r), a[1]=(-eps, r) -> cross=(0, 0, +eps*len) outward +Z!
        r0.push([cx - half, cy - sn * rStart, cz + cs * rStart])
        r1.push([cx + half, cy - sn * rEnd,   cz + cs * rEnd])
      } else if (axis === 'y') {
        // Advancing -Y to +Y: CCW from +Y is (+Z -> +X -> -Z -> -X), i.e. (x=sn, z=cs)
        // Check: a[0]=(0,-h,r), a[1]=(+eps,-h,r), b[1]=(+eps,+h,r):
        // (a1-a0)=(+eps,0,0), (b1-a0)=(+eps,+2h,0) -> cross=(0, 0, +2h*eps) outward +Z!
        r0.push([cx + sn * rStart, cy - half, cz + cs * rStart])
        r1.push([cx + sn * rEnd,   cy + half, cz + cs * rEnd])
      } else {
        // Advancing -Z to +Z: CCW from +Z is (+X -> +Y -> -X -> -Y), i.e. (x=cs, y=sn)
        r0.push([cx + cs * rStart, cy + sn * rStart, cz - half])
        r1.push([cx + cs * rEnd,   cy + sn * rEnd,   cz + half])
      }
    }
    this.addLoft([r0, r1], true, capStart, capEnd)
  }

  // Tube along a 3D polyline (for pillars, steering wheel rims, exhaust pipes, spoilers, push bumpers!)
  addTube(points, radius, radialSegs = 10, closedLoop = false, capEnds = true) {
    const nPts = points.length
    if (nPts < 2) return
    const rings = []
    let prevNormal = null
    for (let i = 0; i < nPts; i++) {
      const pPrev = points[closedLoop ? (i - 1 + nPts) % nPts : Math.max(0, i - 1)]
      const pNext = points[closedLoop ? (i + 1) % nPts : Math.min(nPts - 1, i + 1)]
      const tang = vNorm(vSub(pNext, pPrev))
      let ref = prevNormal
      if (!ref) {
        const up = Math.abs(tang[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]
        ref = vNorm(vCross(up, tang))
      } else {
        // Parallel transport frame
        const dot = vDot(ref, tang)
        ref = vNorm([ref[0] - dot * tang[0], ref[1] - dot * tang[1], ref[2] - dot * tang[2]])
      }
      prevNormal = ref
      const binorm = vNorm(vCross(tang, ref))
      const r = typeof radius === 'function' ? radius(i / (nPts - 1)) : radius
      const ring = []
      for (let j = 0; j < radialSegs; j++) {
        const th = (j / radialSegs) * Math.PI * 2
        const cs = Math.cos(th), sn = Math.sin(th)
        ring.push([
          points[i][0] + (ref[0] * cs + binorm[0] * sn) * r,
          points[i][1] + (ref[1] * cs + binorm[1] * sn) * r,
          points[i][2] + (ref[2] * cs + binorm[2] * sn) * r,
        ])
      }
      rings.push(ring)
    }
    if (closedLoop) rings.push(rings[0])
    this.addLoft(rings, true, !closedLoop && capEnds, !closedLoop && capEnds)
  }

  // Extrude a 2D closed polygon (CCW in XY or ZY) with optional thickness along X or Z.
  // For side profiles extruded along X from x0 to x1 (x1 > x0): poly2D is [[z, y], ...] CCW in (Z, Y) viewed from +X!
  // Wait: in right-handed (X,Y,Z), viewed from +X, +Y is up and -Z is right!
  // So let's just auto-compute 2D signed area and orient cleanly!
  addExtrudedSideProfile(zyPoly, x0, x1) {
    // Compute area in (u=-z, v=y) so +X is out of screen
    let area = 0
    const n = zyPoly.length
    for (let i = 0; i < n; i++) {
      const a = zyPoly[i], b = zyPoly[(i + 1) % n]
      const ua = -a[0], va = a[1]
      const ub = -b[0], vb = b[1]
      area += ua * vb - ub * va
    }
    const pts = area >= 0 ? zyPoly : [...zyPoly].reverse()
    const lo = Math.min(x0, x1), hi = Math.max(x0, x1)
    const r0 = pts.map(([z, y]) => [lo, y, z])
    const r1 = pts.map(([z, y]) => [hi, y, z])
    // Check edge winding: pts is CCW from +X, advancing lo -> hi (+X).
    // Wait: addLoft expects ring CCW from LAST ring (+X)! That's exact!
    this.addLoft([r0, r1], true, true, true, 0)
  }

  // Compile raw triangles into creased-normal indexed buffers!
  compile() {
    if (this.tris.length === 0) return null
    const quant = (p) => `${Math.round(p[0] * 10000)},${Math.round(p[1] * 10000)},${Math.round(p[2] * 10000)}`
    // Map position hash -> list of { triIdx, cornerIdx }
    const posMap = new Map()
    for (let ti = 0; ti < this.tris.length; ti++) {
      const t = this.tris[ti]
      for (let ci = 0; ci < 3; ci++) {
        const key = quant(t.p[ci])
        let list = posMap.get(key)
        if (!list) { list = []; posMap.set(key, list) }
        list.push([ti, ci])
      }
    }

    const positions = []
    const normals = []
    const uvs = []
    const indices = []
    const vertCache = new Map()

    for (let ti = 0; ti < this.tris.length; ti++) {
      const t = this.tris[ti]
      for (let ci = 0; ci < 3; ci++) {
        const pos = t.p[ci]
        const uv = t.uv[ci]
        const key = quant(pos)
        let nx = t.n[0], ny = t.n[1], nz = t.n[2]
        if (t.sg !== 0) {
          const neighbors = posMap.get(key)
          let sx = 0, sy = 0, sz = 0
          for (const [nti] of neighbors) {
            const nt = this.tris[nti]
            if (nt.sg === t.sg && vDot(t.n, nt.n) >= this.creaseCos) {
              sx += nt.n[0]; sy += nt.n[1]; sz += nt.n[2]
            }
          }
          const avg = vNorm([sx, sy, sz])
          nx = avg[0]; ny = avg[1]; nz = avg[2]
        }
        const vKey = `${key}|${Math.round(nx * 500)},${Math.round(ny * 500)},${Math.round(nz * 500)}|${Math.round(uv[0] * 1000)},${Math.round(uv[1] * 1000)}`
        let idx = vertCache.get(vKey)
        if (idx === undefined) {
          idx = positions.length / 3
          vertCache.set(vKey, idx)
          positions.push(pos[0], pos[1], pos[2])
          normals.push(nx, ny, nz)
          uvs.push(uv[0], uv[1])
        }
        indices.push(idx)
      }
    }

    return {
      material: this.material,
      positions: new Float32Array(positions),
      normals: new Float32Array(normals),
      uvs: new Float32Array(uvs),
      indices: positions.length / 3 < 65535 ? new Uint16Array(indices) : new Uint32Array(indices),
      triCount: this.tris.length,
    }
  }
}

export class SceneNodeBuilder {
  constructor(name, translation = [0, 0, 0], rotation = [0, 0, 0, 1]) {
    this.name = name
    this.translation = translation
    this.rotation = rotation
    this.parts = new Map()
    this.children = []
  }

  part(material, creaseDeg = 34) {
    const key = `${material}@${creaseDeg}`
    let p = this.parts.get(key)
    if (!p) {
      p = new MeshPart(material, creaseDeg)
      this.parts.set(key, p)
    }
    return p
  }

  child(name, translation = [0, 0, 0], rotation = [0, 0, 0, 1]) {
    const c = new SceneNodeBuilder(name, translation, rotation)
    this.children.push(c)
    return c
  }
}

export function packGlb(rootNodes, materialOverrides = {}) {
  const matIndexMap = new Map()
  const materials = []
  const getMatIdx = (name) => {
    if (matIndexMap.has(name)) return matIndexMap.get(name)
    const spec = { ...(DEFAULT_MATERIALS[name] || DEFAULT_MATERIALS.trim), ...(materialOverrides[name] || {}) }
    const mat = {
      name,
      pbrMetallicRoughness: {
        baseColorFactor: spec.baseColorFactor || [0.5, 0.5, 0.5, 1],
        metallicFactor: spec.metallicFactor ?? 0.1,
        roughnessFactor: spec.roughnessFactor ?? 0.5,
      },
      doubleSided: Boolean(spec.doubleSided),
    }
    if (spec.emissiveFactor) mat.emissiveFactor = spec.emissiveFactor
    if (spec.alphaMode) mat.alphaMode = spec.alphaMode
    const idx = materials.length
    materials.push(mat)
    matIndexMap.set(name, idx)
    return idx
  }

  const binChunks = []
  let byteLength = 0
  const bufferViews = []
  const accessors = []
  const meshes = []
  const nodes = []
  let totalTris = 0
  let totalVerts = 0

  const appendBuffer = (typedArray, target) => {
    const pad = (4 - (byteLength % 4)) % 4
    if (pad) {
      binChunks.push(Buffer.alloc(pad))
      byteLength += pad
    }
    const offset = byteLength
    const buf = Buffer.from(typedArray.buffer, typedArray.byteOffset, typedArray.byteLength)
    binChunks.push(buf)
    byteLength += buf.byteLength
    const viewIdx = bufferViews.length
    const view = { buffer: 0, byteOffset: offset, byteLength: buf.byteLength }
    if (target) view.target = target
    bufferViews.push(view)
    return viewIdx
  }

  const computeMinMax = (arr, stride) => {
    const min = new Array(stride).fill(Infinity)
    const max = new Array(stride).fill(-Infinity)
    for (let i = 0; i < arr.length; i += stride) {
      for (let k = 0; k < stride; k++) {
        const v = arr[i + k]
        if (v < min[k]) min[k] = v
        if (v > max[k]) max[k] = v
      }
    }
    return { min, max }
  }

  const emitNode = (nb) => {
    // Group compiled primitives by material (merge same material parts across crease thresholds)
    const primitives = []
    for (const part of nb.parts.values()) {
      const c = part.compile()
      if (!c) continue
      totalTris += c.triCount
      totalVerts += c.positions.length / 3
      const posView = appendBuffer(c.positions, 34962)
      const normView = appendBuffer(c.normals, 34962)
      const uvView = appendBuffer(c.uvs, 34962)
      const idxView = appendBuffer(c.indices, 34963)
      const { min, max } = computeMinMax(c.positions, 3)

      const posAcc = accessors.length
      accessors.push({ bufferView: posView, componentType: 5126, count: c.positions.length / 3, type: 'VEC3', min, max })
      const normAcc = accessors.length
      accessors.push({ bufferView: normView, componentType: 5126, count: c.normals.length / 3, type: 'VEC3' })
      const uvAcc = accessors.length
      accessors.push({ bufferView: uvView, componentType: 5126, count: c.uvs.length / 2, type: 'VEC2' })
      const idxAcc = accessors.length
      const idxComp = c.indices instanceof Uint16Array ? 5123 : 5125
      accessors.push({ bufferView: idxView, componentType: idxComp, count: c.indices.length, type: 'SCALAR' })

      primitives.push({
        attributes: { POSITION: posAcc, NORMAL: normAcc, TEXCOORD_0: uvAcc },
        indices: idxAcc,
        material: getMatIdx(c.material),
      })
    }

    const nodeObj = { name: nb.name }
    if (nb.translation && (nb.translation[0] || nb.translation[1] || nb.translation[2])) {
      nodeObj.translation = nb.translation
    }
    if (nb.rotation && (nb.rotation[0] || nb.rotation[1] || nb.rotation[2] || nb.rotation[3] !== 1)) {
      nodeObj.rotation = nb.rotation
    }
    if (primitives.length > 0) {
      const meshIdx = meshes.length
      meshes.push({ name: `${nb.name}_mesh`, primitives })
      nodeObj.mesh = meshIdx
    }
    const myIdx = nodes.length
    nodes.push(nodeObj)
    if (nb.children.length > 0) {
      nodeObj.children = nb.children.map((ch) => emitNode(ch))
    }
    return myIdx
  }

  const sceneNodes = rootNodes.map((rn) => emitNode(rn))

  const padBin = (4 - (byteLength % 4)) % 4
  if (padBin) {
    binChunks.push(Buffer.alloc(padBin))
    byteLength += padBin
  }
  const binBuf = Buffer.concat(binChunks)

  const gltf = {
    asset: { version: '2.0', generator: 'OpenRoads-CarForge-1.0' },
    scene: 0,
    scenes: [{ name: 'CarScene', nodes: sceneNodes }],
    nodes,
    meshes,
    materials,
    accessors,
    bufferViews,
    buffers: [{ byteLength: binBuf.byteLength }],
  }

  let jsonStr = JSON.stringify(gltf)
  const jsonBytes = Buffer.byteLength(jsonStr, 'utf8')
  const jsonPad = (4 - (jsonBytes % 4)) % 4
  if (jsonPad) jsonStr += ' '.repeat(jsonPad)
  const jsonBuf = Buffer.from(jsonStr, 'utf8')

  const totalLen = 12 + 8 + jsonBuf.byteLength + 8 + binBuf.byteLength
  const header = Buffer.alloc(12)
  header.writeUInt32LE(0x46546c67, 0) // 'glTF'
  header.writeUInt32LE(2, 4)          // version 2
  header.writeUInt32LE(totalLen, 8)

  const jsonHdr = Buffer.alloc(8)
  jsonHdr.writeUInt32LE(jsonBuf.byteLength, 0)
  jsonHdr.writeUInt32LE(0x4e4f534a, 4) // 'JSON'

  const binHdr = Buffer.alloc(8)
  binHdr.writeUInt32LE(binBuf.byteLength, 0)
  binHdr.writeUInt32LE(0x004e4942, 4) // 'BIN\0'

  const glb = Buffer.concat([header, jsonHdr, jsonBuf, binHdr, binBuf])
  return { glb, totalTris, totalVerts, byteLength: glb.byteLength }
}
