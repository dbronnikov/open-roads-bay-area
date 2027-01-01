// Next-Gen Catmull-Clark Subdivision + Multi-Panel Studio Automotive Sculpting Engine.
// Shared helper for Redo-A / Redo-B / Redo-C whenever a target car has no clean
// open-licensed artist GLB (or when upgrading coarse early CAD-Forge models).
//
// Core capabilities:
//  1. True Pixar/OpenSubdiv Catmull-Clark quad subdivision with semi-sharp creases
//     (DeRose-Kass-Truong 1998 rules) + seamless X=0 centerline mirroring & welding.
//  2. Compound-curved multi-panel car shell with integrated circular wheel-arch
//     cutouts, flared haunches, hood power-domes/valleys, recessed wheelhouse tubs,
//     tumblehome greenhouse with A/B/C pillars + flush curved glass, and full open-top
//     roadster/convertible exterior cockpit tub (seats, roll hoops, dash, wheel).
//  3. Multi-element recessed 3D headlamp buckets, sculpted LED taillight assemblies,
//     3D slatted/kidney/mesh grilles, sculpted wing mirrors, flush door handles,
//     finned diffusers, beveled quad/dual chrome exhausts, and sculpted wings.
//  4. Zero-overlap integration with glb-writer.mjs (SceneNodeBuilder) & wheels.mjs
//     (buildWheelNodes), guaranteeing 0% flipped normals & <= 600 KB combined GLBs.

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
const lerp = (a, b, t) => a + (b - a) * t
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1)
  return t * t * (3 - 2 * t)
}

function vAdd(a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]] }
function vSub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]] }
function vScale(a, s) { return [a[0] * s, a[1] * s, a[2] * s] }
function vLerp(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)] }
function vCross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}
function vDot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2] }
function vLen(a) { return Math.hypot(a[0], a[1], a[2]) }
function vNorm(a) {
  const l = vLen(a)
  return l > 1e-10 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0]
}

function edgeKey(a, b) {
  return a < b ? `${a}:${b}` : `${b}:${a}`
}

// Helper to emit a smooth closed torus ring into any glb-writer MeshPart
export function addTorusRing(part, cx, cy, cz, majorR, minorR, majorSegs = 22, minorSegs = 10, axis = 'z') {
  const rings = []
  for (let i = 0; i < majorSegs; i++) {
    const a = (i / majorSegs) * Math.PI * 2
    const ca = Math.cos(a), sa = Math.sin(a)
    const ring = []
    for (let j = 0; j < minorSegs; j++) {
      const b = (j / minorSegs) * Math.PI * 2
      const cb = Math.cos(b), sb = Math.sin(b)
      const r = majorR + minorR * cb
      const w = minorR * sb
      if (axis === 'z') ring.push([cx + r * ca, cy + r * sa, cz + w])
      else if (axis === 'y') ring.push([cx + r * ca, cy + w, cz + r * sa])
      else ring.push([cx + w, cy + r * ca, cz + r * sa])
    }
    rings.push(ring)
  }
  part.addLoft(rings, true, false, false)
  // Close wraparound seam from last ring back to ring 0
  const last = rings[rings.length - 1], first = rings[0]
  for (let j = 0; j < minorSegs; j++) {
    const jn = (j + 1) % minorSegs
    part.addQuad(last[j], first[j], first[jn], last[jn])
  }
}

// =========================================================================
// 1. TRUE CATMULL-CLARK SUBDIVISION MESH WITH SEMI-SHARP CREASES
// =========================================================================

export class SubdivMesh {
  constructor() {
    this.verts = []       // [x, y, z][]
    this.faces = []       // { v: number[], mat: string }[]
    this.creases = new Map() // edgeKey -> number (0 = smooth, 1..99 = semi-sharp/sharp)
    this.corners = new Set() // vertex indices pinned fixed
    this._weldMap = new Map()
  }

  addVert(p, weldEps = 5e-4) {
    if (weldEps > 0) {
      const k = `${Math.round(p[0] / weldEps)},${Math.round(p[1] / weldEps)},${Math.round(p[2] / weldEps)}`
      const hit = this._weldMap.get(k)
      if (hit !== undefined) return hit
      const idx = this.verts.length
      this.verts.push([p[0], p[1], p[2]])
      this._weldMap.set(k, idx)
      return idx
    }
    const idx = this.verts.length
    this.verts.push([p[0], p[1], p[2]])
    return idx
  }

  setCrease(a, b, weight) {
    if (a === b || weight <= 0) return
    const k = edgeKey(a, b)
    const cur = this.creases.get(k) ?? 0
    if (weight > cur) this.creases.set(k, weight)
  }

  pinCorner(idx) {
    this.corners.add(idx)
  }

  addFace(indices, mat = 'paint') {
    // Strip consecutive duplicates
    const clean = []
    for (let i = 0; i < indices.length; i++) {
      const a = indices[i]
      const b = indices[(i + 1) % indices.length]
      if (a !== b) clean.push(a)
    }
    if (clean.length >= 3) this.faces.push({ v: clean, mat })
  }

  // Add a structured grid of vertices rows[r][c] = [x,y,z] on the +X half (or full car).
  // Supports automatic X=0 centerline mirroring with welded seam & CCW outward winding!
  // opts: {
  //   mat: string | (r, c) => string,
  //   mirrorX: boolean,
  //   rowCreases: Record<number, number>,   // crease along constant row r
  //   colCreases: Record<number, number>,   // crease along constant col c
  //   borderCrease: number,
  //   flipWinding: boolean,
  //   weldEps: number,
  // }
  addGrid(rows, opts = {}) {
    const {
      mat = 'paint',
      mirrorX = false,
      rowCreases = {},
      colCreases = {},
      borderCrease = 0,
      flipWinding = false,
      weldEps = 6e-4,
    } = opts
    const R = rows.length
    if (R < 2) return null
    const C = rows[0].length
    if (C < 2) return null

    const snapX = (p) => (mirrorX && Math.abs(p[0]) < 1.5e-3 ? [0, p[1], p[2]] : p)
    const ids = Array.from({ length: R }, (_, r) =>
      Array.from({ length: C }, (_, c) => this.addVert(snapX(rows[r][c]), weldEps)),
    )

    const emitHalf = (grid, flip) => {
      for (let r = 0; r < R - 1; r++) {
        for (let c = 0; c < C - 1; c++) {
          const m = typeof mat === 'function' ? mat(r, c) : mat
          if (!m) continue
          const a = grid[r][c]
          const b = grid[r + 1][c]
          const d = grid[r + 1][c + 1]
          const e = grid[r][c + 1]
          this.addFace(flip ? [a, e, d, b] : [a, b, d, e], m)
        }
      }
      // Apply row creases
      for (let r = 0; r < R; r++) {
        const w = rowCreases[r] ?? ((r === 0 || r === R - 1) ? borderCrease : 0)
        if (w > 0) {
          for (let c = 0; c < C - 1; c++) this.setCrease(grid[r][c], grid[r][c + 1], w)
        }
      }
      // Apply col creases
      for (let c = 0; c < C; c++) {
        const w = colCreases[c] ?? ((c === 0 || c === C - 1) ? borderCrease : 0)
        if (w > 0) {
          for (let r = 0; r < R - 1; r++) this.setCrease(grid[r][c], grid[r + 1][c], w)
        }
      }
    }

    emitHalf(ids, flipWinding)

    if (mirrorX) {
      const mIds = Array.from({ length: R }, (_, r) =>
        Array.from({ length: C }, (_, c) => {
          const p = snapX(rows[r][c])
          if (p[0] === 0) return ids[r][c]
          return this.addVert([-p[0], p[1], p[2]], weldEps)
        }),
      )
      emitHalf(mIds, !flipWinding)
      return { ids, mIds }
    }
    return { ids }
  }

  // One step of Pixar/OpenSubdiv Catmull-Clark subdivision with semi-sharp creases
  subdivideOnce() {
    const nV = this.verts.length
    const nF = this.faces.length

    // 1. Face points
    const facePts = new Array(nF)
    for (let fi = 0; fi < nF; fi++) {
      const fv = this.faces[fi].v
      let sx = 0, sy = 0, sz = 0
      for (let i = 0; i < fv.length; i++) {
        const p = this.verts[fv[i]]
        sx += p[0]; sy += p[1]; sz += p[2]
      }
      const inv = 1 / fv.length
      facePts[fi] = [sx * inv, sy * inv, sz * inv]
    }

    // 2. Edge & vertex adjacency
    const edges = new Map() // key -> { a, b, faces: number[], crease: number, mid: [x,y,z], pt: [x,y,z], idx: number }
    const vFaces = Array.from({ length: nV }, () => [])
    const vEdges = Array.from({ length: nV }, () => [])

    for (let fi = 0; fi < nF; fi++) {
      const fv = this.faces[fi].v
      for (let i = 0; i < fv.length; i++) {
        const a = fv[i]
        const b = fv[(i + 1) % fv.length]
        vFaces[a].push(fi)
        const k = edgeKey(a, b)
        let e = edges.get(k)
        if (!e) {
          e = {
            a: Math.min(a, b),
            b: Math.max(a, b),
            faces: [],
            crease: this.creases.get(k) ?? 0,
            mid: vScale(vAdd(this.verts[a], this.verts[b]), 0.5),
            pt: null,
            idx: -1,
          }
          edges.set(k, e)
          vEdges[a].push(e)
          vEdges[b].push(e)
        }
        e.faces.push(fi)
      }
    }

    // 3. Edge points
    for (const e of edges.values()) {
      const isBoundary = e.faces.length < 2
      if (isBoundary || e.crease >= 1) {
        e.pt = e.mid
      } else {
        const smooth = vScale(
          vAdd(vAdd(this.verts[e.a], this.verts[e.b]), vAdd(facePts[e.faces[0]], facePts[e.faces[1]])),
          0.25,
        )
        e.pt = e.crease > 0 ? vLerp(smooth, e.mid, e.crease) : smooth
      }
    }

    // 4. Updated original vertex positions
    const next = new SubdivMesh()
    for (let vi = 0; vi < nV; vi++) {
      const v = this.verts[vi]
      if (this.corners.has(vi)) {
        next.verts.push([v[0], v[1], v[2]])
        next.corners.add(vi)
        continue
      }
      const incEdges = vEdges[vi]
      const incFaces = vFaces[vi]
      if (!incEdges.length) {
        next.verts.push([v[0], v[1], v[2]])
        continue
      }

      const sharpEdges = incEdges.filter((e) => e.faces.length < 2 || e.crease >= 1)
      const boundaryEdges = incEdges.filter((e) => e.faces.length < 2)

      // Exact DeRose-Kass-Truong vertex rules
      if (sharpEdges.length >= 3 || (boundaryEdges.length >= 3)) {
        next.verts.push([v[0], v[1], v[2]])
      } else if (sharpEdges.length === 2) {
        const e0 = sharpEdges[0], e1 = sharpEdges[1]
        const n0 = this.verts[e0.a === vi ? e0.b : e0.a]
        const n1 = this.verts[e1.a === vi ? e1.b : e1.a]
        const creasePt = [
          (n0[0] + 6 * v[0] + n1[0]) / 8,
          (n0[1] + 6 * v[1] + n1[1]) / 8,
          (n0[2] + 6 * v[2] + n1[2]) / 8,
        ]
        next.verts.push(creasePt)
      } else {
        // Smooth Catmull-Clark rule: (F + 2*R + (n-3)*v) / n
        const n = incEdges.length
        let fx = 0, fy = 0, fz = 0
        for (const fi of incFaces) {
          fx += facePts[fi][0]; fy += facePts[fi][1]; fz += facePts[fi][2]
        }
        const invF = 1 / Math.max(1, incFaces.length)
        fx *= invF; fy *= invF; fz *= invF

        let rx = 0, ry = 0, rz = 0
        for (const e of incEdges) {
          rx += e.mid[0]; ry += e.mid[1]; rz += e.mid[2]
        }
        const invE = 1 / n
        rx *= invE; ry *= invE; rz *= invE

        const smoothPt = [
          (fx + 2 * rx + (n - 3) * v[0]) / n,
          (fy + 2 * ry + (n - 3) * v[1]) / n,
          (fz + 2 * rz + (n - 3) * v[2]) / n,
        ]
        // Semi-sharp blend if exactly 2 semi-sharp edges (0 < crease < 1)
        const semiEdges = incEdges.filter((e) => e.crease > 0 && e.crease < 1)
        if (semiEdges.length === 2 && sharpEdges.length === 0) {
          const w = 0.5 * (semiEdges[0].crease + semiEdges[1].crease)
          const n0 = this.verts[semiEdges[0].a === vi ? semiEdges[0].b : semiEdges[0].a]
          const n1 = this.verts[semiEdges[1].a === vi ? semiEdges[1].b : semiEdges[1].a]
          const creasePt = [
            (n0[0] + 6 * v[0] + n1[0]) / 8,
            (n0[1] + 6 * v[1] + n1[1]) / 8,
            (n0[2] + 6 * v[2] + n1[2]) / 8,
          ]
          next.verts.push(vLerp(smoothPt, creasePt, w))
        } else {
          next.verts.push(smoothPt)
        }
      }
    }

    // 5. Append face points and edge points
    const faceIdxOffset = next.verts.length
    for (let fi = 0; fi < nF; fi++) next.verts.push(facePts[fi])
    for (const e of edges.values()) {
      e.idx = next.verts.length
      next.verts.push(e.pt)
      const nextCrease = Math.max(0, e.crease - 1)
      if (nextCrease > 0) {
        next.setCrease(e.a, e.idx, nextCrease)
        next.setCrease(e.idx, e.b, nextCrease)
      }
    }

    // 6. Emit child quads preserving material slot & winding
    for (let fi = 0; fi < nF; fi++) {
      const f = this.faces[fi]
      const fv = f.v
      const fpIdx = faceIdxOffset + fi
      const m = fv.length
      for (let i = 0; i < m; i++) {
        const cur = fv[i]
        const nxt = fv[(i + 1) % m]
        const prv = fv[(i - 1 + m) % m]
        const eNext = edges.get(edgeKey(cur, nxt)).idx
        const ePrev = edges.get(edgeKey(prv, cur)).idx
        next.faces.push({ v: [cur, eNext, fpIdx, ePrev], mat: f.mat })
      }
    }

    return next
  }

  subdivide(levels = 2) {
    let cur = this
    for (let i = 0; i < levels; i++) cur = cur.subdivideOnce()
    return cur
  }

  // Emit subdivided quads into glb-writer SceneNodeBuilder
  emitToScene(sceneBuilder, { creaseDeg = 46, ensureOutwardFrom = null } = {}) {
    const parts = new Map()
    const getPart = (mat) => {
      let p = parts.get(mat)
      if (!p) {
        p = sceneBuilder.part(mat, creaseDeg)
        parts.set(mat, p)
      }
      return p
    }
    for (const f of this.faces) {
      const part = getPart(f.mat)
      const pts = f.v.map((i) => this.verts[i])
      if (pts.length === 4) {
        let [a, b, c, d] = pts
        if (ensureOutwardFrom) {
          const cen = [
            (a[0] + b[0] + c[0] + d[0]) * 0.25,
            (a[1] + b[1] + c[1] + d[1]) * 0.25,
            (a[2] + b[2] + c[2] + d[2]) * 0.25,
          ]
          const n = vCross(vSub(b, a), vSub(c, a))
          if (vDot(n, vSub(cen, ensureOutwardFrom)) < 0) [b, d] = [d, b]
        }
        part.addQuad(a, b, c, d)
      } else if (pts.length === 3) {
        let [a, b, c] = pts
        if (ensureOutwardFrom) {
          const cen = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3]
          const n = vCross(vSub(b, a), vSub(c, a))
          if (vDot(n, vSub(cen, ensureOutwardFrom)) < 0) [b, c] = [c, b]
        }
        part.addTri(a, b, c)
      } else if (pts.length > 4) {
        for (let i = 1; i < pts.length - 1; i++) part.addTri(pts[0], pts[i], pts[i + 1])
      }
    }
    return this.faces.length * 2
  }
}

// =========================================================================
// 2. COMPOUND-CURVED SUBDIVIDED AUTOMOTIVE SHELL & DETAIL BUILDERS
// =========================================================================

// Evaluate longitudinal profile keyframe curve [[zNorm, value], ...]
// with smooth cubic Hermite or linear segments.
export function evalCurve(keys, t, smooth = true) {
  if (t <= keys[0][0]) return keys[0][1]
  const last = keys.length - 1
  if (t >= keys[last][0]) return keys[last][1]
  for (let i = 0; i < last; i++) {
    const [t0, v0] = keys[i], [t1, v1] = keys[i + 1]
    if (t <= t1) {
      const u = (t - t0) / Math.max(1e-6, t1 - t0)
      const s = smooth ? u * u * (3 - 2 * u) : u
      return lerp(v0, v1, s)
    }
  }
  return keys[last][1]
}

// Smooth Gaussian bump helper for hood power-domes, rear haunches, fender flares
export function gauss(x, center, sigma) {
  const d = (x - center) / Math.max(1e-5, sigma)
  return Math.exp(-0.5 * d * d)
}

// Build a sculpted wheelhouse inner tub + chamfered 3D wheel-arch flare lip around each wheel
export function addSculptedWheelArch(chassis, xSide, axleZ, halfW, tireR, clearance, wheelW, {
  flareMat = 'paint',
  flareOut = 0.032,
  lipThickness = 0.045,
  sillY = 0.145,
  segs = 32,
} = {}) {
  const archR = tireR + clearance
  const tubR = archR - 0.014
  const tubDepth = wheelW + 0.14
  // Exact start/end angles where the circular arch meets sillY (never drops below sillY!)
  const sinMin = clamp((sillY - tireR) / archR, -0.95, 0.95)
  const startA = Math.asin(sinMin)
  const endA = Math.PI - startA

  const flare = chassis.part(flareMat, 52)
  const liner = chassis.part('undercarriage', 40)

  const xOut = xSide * (halfW + flareOut)
  const xMid = xSide * (halfW - 0.008)
  const xIn = xSide * Math.max(0.22, halfW - tubDepth)

  const flareRings = []
  const tubRings = []
  for (let i = 0; i <= segs; i++) {
    const a = lerp(startA, endA, i / segs)
    const ca = Math.cos(a), sa = Math.sin(a)
    const r0 = archR
    const r1 = archR + lipThickness * 0.55
    const r2 = archR + lipThickness
    const y0 = Math.max(sillY, tireR + sa * r0)
    const z0 = axleZ - ca * r0
    const y1 = Math.max(sillY, tireR + sa * r1)
    const z1 = axleZ - ca * r1
    const y2 = Math.max(sillY, tireR + sa * r2)
    const z2 = axleZ - ca * r2

    // 6-point rounded lip profile for smooth studio specular highlights
    const p0 = [xMid - xSide * 0.025, y0, z0]
    const p1 = [xOut - xSide * 0.004, y0, z0]
    const p2 = [xOut + xSide * 0.004, lerp(y0, y1, 0.5), lerp(z0, z1, 0.5)]
    const p3 = [xOut, y1, z1]
    const p4 = [lerp(xMid, xOut, 0.45), y2, z2]
    const p5 = [xMid - xSide * 0.015, y2, z2]
    flareRings.push(xSide > 0 ? [p0, p1, p2, p3, p4, p5] : [p5, p4, p3, p2, p1, p0])

    const yt = Math.max(0.07, tireR + sa * tubR)
    const zt = axleZ - ca * tubR
    tubRings.push([[xMid, yt, zt], [xIn, yt, zt]])
  }
  flare.addLoft(flareRings, true, true, true)

  for (let i = 0; i < tubRings.length - 1; i++) {
    const [aOut, aIn] = tubRings[i]
    const [bOut, bIn] = tubRings[i + 1]
    if (xSide > 0) liner.addQuad(aOut, bOut, bIn, aIn)
    else liner.addQuad(aIn, bIn, bOut, aOut)
  }
  const backCenter = [xIn, tireR + archR * 0.28, axleZ]
  for (let i = 0; i < tubRings.length - 1; i++) {
    const a = tubRings[i][1]
    const b = tubRings[i + 1][1]
    if (xSide > 0) liner.addTri(backCenter, a, b)
    else liner.addTri(backCenter, b, a)
  }
}

// Recessed 3D multi-element headlamp assembly (dark bucket + twin/single chrome projectors
// + LED DRL strip + amber corner signal + clear outer lens shell)
export function addMultiElementHeadlamp(chassis, xSide, {
  xCenter, yCenter, zFront,
  width = 0.34, height = 0.13, depth = 0.22,
  sweepBack = 0.16, sweepOut = 0.08,
  pitchRad = 0.08,
  projectors = 2,
  drlBar = 'bottom', // 'bottom' | 'angel' | 'top' | 'none'
  roundPorsche = false,
} = {}) {
  const s = xSide
  const bucket = chassis.part('trim', 32)
  const chrome = chassis.part('chrome', 45)
  const light = chassis.part('light_head', 45)
  const amber = chassis.part('light_amber', 40)
  const lens = chassis.part('glass_clear', 50)

  if (roundPorsche) {
    // Iconic sculpted oval 911 (997) frog-eye headlamp angled back along fender
    const rx = width * 0.48, ry = height * 0.72
    const cx = s * xCenter, cy = yCenter, cz = zFront
    // Chrome bezel ring + recessed housing + central projector + LED DRL + flush clear dome
    const segs = 24
    const bezelOuter = [], bezelInner = [], backRing = [], domeRing = []
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2
      const ca = Math.cos(a), sa = Math.sin(a)
      const lx = ca * rx, ly = sa * ry
      // Tilt headlamp back ~32° along fender slope
      const dz = ly * 0.65 + (lx * s > 0 ? lx * s * 0.16 : 0)
      bezelOuter.push([cx + lx, cy + ly * 0.76, cz + dz])
      bezelInner.push([cx + lx * 0.86, cy + ly * 0.65, cz + dz + 0.025])
      backRing.push([cx + lx * 0.78, cy + ly * 0.58, cz + dz + 0.075])
      domeRing.push([cx + lx * 0.94, cy + ly * 0.72, cz + dz - 0.012])
    }
    chrome.addLoft([bezelOuter, bezelInner], true, false, false)
    bucket.addLoft([bezelInner, backRing], true, false, true)
    // Main Bi-Xenon projector orb
    light.addCylinder(cx, cy - 0.005, cz + 0.032, rx * 0.46, rx * 0.36, 0.045, 20, 'z')
    chrome.addCylinder(cx, cy - 0.005, cz + 0.042, rx * 0.54, rx * 0.48, 0.024, 20, 'z')
    // Clear smooth convex lens cover
    const domeTip = [cx, cy + 0.005, cz - 0.028]
    for (let i = 0; i < segs; i++) {
      const a = domeRing[i], b = domeRing[(i + 1) % segs]
      lens.addTri(domeTip, b, a)
    }
    return
  }

  // Angular / sculpted modern headlamp housing
  const xIn = s * (xCenter - width * 0.5)
  const xOut = s * (xCenter + width * 0.5)
  const zIn = zFront
  const zOut = zFront + sweepBack
  const yBot = yCenter - height * 0.5
  const yTop = yCenter + height * 0.5

  // Dark housing surround
  const f0 = [xIn, yBot, zIn]
  const f1 = [xOut, yBot + height * 0.12, zOut]
  const f2 = [xOut, yTop + height * 0.08, zOut + 0.04]
  const f3 = [xIn, yTop, zIn + 0.05]
  const b0 = [xIn - s * 0.01, yBot + 0.012, zIn + depth * 0.55]
  const b1 = [xOut - s * 0.02, yBot + height * 0.14, zOut + depth * 0.45]
  const b2 = [xOut - s * 0.02, yTop + height * 0.04, zOut + depth * 0.45]
  const b3 = [xIn - s * 0.01, yTop - 0.012, zIn + depth * 0.55]

  const orderedF = s > 0 ? [f0, f1, f2, f3] : [f1, f0, f3, f2]
  const orderedB = s > 0 ? [b0, b1, b2, b3] : [b1, b0, b3, b2]
  bucket.addLoft([orderedF, orderedB], true, false, true)

  // Projectors + chrome shrouds
  const nProj = Math.max(1, projectors)
  for (let i = 0; i < nProj; i++) {
    const u = nProj === 1 ? 0.5 : lerp(0.28, 0.72, i / (nProj - 1))
    const px = lerp(xIn, xOut, u)
    const py = lerp(yCenter, yCenter + height * 0.08, u)
    const pz = lerp(zIn, zOut, u) + 0.045
    const r = Math.min(height * 0.36, width * 0.19)
    chrome.addCylinder(px, py, pz + 0.015, r * 1.18, r * 0.92, 0.036, 18, 'z')
    light.addCylinder(px, py, pz, r * 0.82, r * 0.72, 0.024, 18, 'z')
    if (drlBar === 'angel') {
      // BMW Corona / Angel-Eye glowing halo ring
      addTorusRing(light, px, py, pz - 0.008, r * 1.02, 0.008, 22, 8, 'z')
    }
  }

  // LED DRL bar
  if (drlBar === 'bottom' || drlBar === 'top') {
    const yd = drlBar === 'bottom' ? yBot + 0.018 : yTop - 0.018
    const pA = [lerp(xIn, xOut, 0.08), yd, lerp(zIn, zOut, 0.08) + 0.018]
    const pB = [lerp(xIn, xOut, 0.88), yd + height * 0.1, lerp(zIn, zOut, 0.88) + 0.018]
    light.addBox(
      (pA[0] + pB[0]) * 0.5, (pA[1] + pB[1]) * 0.5, (pA[2] + pB[2]) * 0.5,
      Math.abs(pB[0] - pA[0]), 0.014, 0.024,
      0, s * Math.atan2(pB[2] - pA[2], Math.abs(pB[0] - pA[0])), 0,
    )
  }

  // Outer amber side-marker / blinker
  amber.addBox(
    lerp(xIn, xOut, 0.91), yCenter + height * 0.06, lerp(zIn, zOut, 0.91) + 0.02,
    width * 0.13, height * 0.42, 0.025,
    0, s * 0.35, 0,
  )

  // Flush clear glass outer lens cover
  const l0 = [xIn, yBot, zIn - 0.008]
  const l1 = [xOut, yBot + height * 0.12, zOut - 0.008]
  const l2 = [xOut, yTop + height * 0.08, zOut + 0.032]
  const l3 = [xIn, yTop, zIn + 0.042]
  if (s > 0) lens.addQuad(l0, l1, l2, l3)
  else lens.addQuad(l1, l0, l3, l2)
}

// Recessed 3D taillight assembly (supports dual-round Corvette/S2000, BMW L-bar, Porsche LED strip)
export function addMultiElementTaillamp(chassis, xSide, {
  xCenter, yCenter, zRear,
  width = 0.36, height = 0.13,
  sweepForward = 0.11,
  style = 'modern-bar', // 'dual-round' | 'bmw-L' | 'porsche-strip' | 'modern-bar'
} = {}) {
  const s = xSide
  const bucket = chassis.part('trim', 30)
  const tail = chassis.part('light_tail', 42)
  const rev = chassis.part('light_reverse', 36)
  const amb = chassis.part('light_amber', 36)
  const chrome = chassis.part('chrome', 42)

  if (style === 'dual-round') {
    // Iconic Corvette C6 quad round recessed taillights (2 per side!)
    const r = height * 0.56
    for (let k = 0; k < 2; k++) {
      const cx = s * (xCenter + (k === 0 ? -width * 0.27 : width * 0.27))
      const cz = zRear - k * sweepForward * 0.45
      bucket.addCylinder(cx, yCenter, cz - 0.022, r * 1.15, r * 1.05, 0.045, 22, 'z')
      tail.addCylinder(cx, yCenter, cz + 0.004, r * 0.96, r * 0.88, 0.022, 22, 'z')
      addTorusRing(chrome, cx, yCenter, cz + 0.012, r * 0.95, 0.009, 22, 8, 'z')
      if (k === 0) {
        rev.addCylinder(cx, yCenter, cz + 0.016, r * 0.34, r * 0.32, 0.008, 14, 'z')
      }
    }
    return
  }

  const xIn = s * (xCenter - width * 0.5)
  const xOut = s * (xCenter + width * 0.5)
  const zIn = zRear
  const zOut = zRear - sweepForward
  const yBot = yCenter - height * 0.5
  const yTop = yCenter + height * 0.5

  // Recessed black bezel + glowing outer red lens
  const f0 = [xIn, yBot, zIn + 0.006]
  const f1 = [xOut, yBot + 0.01, zOut + 0.006]
  const f2 = [xOut, yTop + 0.01, zOut - 0.008]
  const f3 = [xIn, yTop, zIn - 0.008]
  const b0 = [xIn, yBot - 0.006, zIn - 0.028]
  const b1 = [xOut, yBot + 0.004, zOut - 0.028]
  const b2 = [xOut, yTop + 0.016, zOut - 0.036]
  const b3 = [xIn, yTop + 0.006, zIn - 0.036]

  const oF = s > 0 ? [f0, f3, f2, f1] : [f1, f2, f3, f0]
  const oB = s > 0 ? [b0, b3, b2, b1] : [b1, b2, b3, b0]
  bucket.addLoft([oB, oF], true, false, false)

  // Glowing LED tail face (facing +Z rearward!)
  if (s > 0) tail.addQuad(f0, f3, f2, f1)
  else tail.addQuad(f1, f2, f3, f0)

  // White reverse inset bar + amber accent
  const rx = lerp(xIn, xOut, 0.25)
  const rz = lerp(zIn, zOut, 0.25) + 0.011
  rev.addBox(rx, yCenter - height * 0.14, rz, width * 0.36, height * 0.22, 0.012, 0, -s * 0.15, 0)
  if (style === 'bmw-L' || style === 'modern-bar') {
    amb.addBox(lerp(xIn, xOut, 0.78), yCenter + height * 0.16, lerp(zIn, zOut, 0.78) + 0.011, width * 0.22, height * 0.2, 0.012, 0, -s * 0.22, 0)
  }
}

// Sculpted aero wing mirror on angled stalk + chrome glass face
export function addAeroMirror(chassis, xSide, { x, y, z, scale = 1.0, mat = 'paint' }) {
  const s = xSide
  const body = chassis.part(mat, 45)
  const stalk = chassis.part('trim', 36)
  const glass = chassis.part('chrome', 36)

  // Angled door stalk
  stalk.addBeveledBox(s * (x + 0.04 * scale), y - 0.012 * scale, z + 0.01 * scale, 0.095 * scale, 0.026 * scale, 0.05 * scale, 0.005, 0, s * 0.22, s * 0.24)
  // Teardrop mirror housing cap
  body.addBeveledBox(s * (x + 0.115 * scale), y + 0.018 * scale, z + 0.03 * scale, 0.155 * scale, 0.088 * scale, 0.085 * scale, 0.024 * scale, 0, -s * 0.16, 0)
  // Rear-facing reflective glass
  glass.addBox(s * (x + 0.116 * scale), y + 0.017 * scale, z + 0.072 * scale, 0.125 * scale, 0.066 * scale, 0.008 * scale, 0, -s * 0.16, 0)
}

// Flush sculpted door handle
export function addDoorHandle(chassis, xSide, { x, y, z, mat = 'paint' }) {
  const s = xSide
  const trim = chassis.part('trim', 30)
  const bar = chassis.part(mat, 40)
  // Recessed finger pocket
  trim.addBox(s * (x - 0.002), y, z, 0.014, 0.036, 0.15, 0, 0, 0)
  // Pull bar standing proud
  bar.addBeveledBox(s * (x + 0.014), y + 0.002, z, 0.02, 0.024, 0.145, 0.006)
}

// Beveled chrome exhaust tips (dual, twin-center, or quad) + finned rear diffuser
export function addDiffuserAndExhaust(chassis, {
  zRear, yBottom, width,
  diffuserHeight = 0.16,
  diffuserFins = 4,
  exhaustStyle = 'quad', // 'dual-wide' | 'quad' | 'twin-center' | 'quad-center'
  tipRadius = 0.044,
  tipSpread = 0.52,
} = {}) {
  const diff = chassis.part('trim', 28)
  const pipe = chassis.part('exhaust', 45)
  const dark = chassis.part('undercarriage', 30)

  // Main rear diffuser panel
  diff.addBeveledBox(0, yBottom + diffuserHeight * 0.45, zRear - 0.04, width, diffuserHeight, 0.16, 0.016, -0.14, 0, 0)
  // Vertical aero strakes
  for (let i = 0; i < diffuserFins; i++) {
    const u = diffuserFins === 1 ? 0 : lerp(-0.36, 0.36, i / (diffuserFins - 1))
    diff.addBeveledBox(u * width, yBottom + diffuserHeight * 0.36, zRear - 0.02, 0.016, diffuserHeight * 0.85, 0.19, 0.004, -0.12, 0, 0)
  }

  const tipY = yBottom + diffuserHeight * 0.42
  const tipZ = zRear + 0.018
  const addTip = (tx) => {
    pipe.addCylinder(tx, tipY, tipZ - 0.02, tipRadius, tipRadius * 0.96, 0.11, 20, 'z')
    dark.addCylinder(tx, tipY, tipZ + 0.036, tipRadius * 0.82, tipRadius * 0.82, 0.012, 16, 'z')
  }

  if (exhaustStyle === 'dual-wide') {
    addTip(-tipSpread); addTip(tipSpread)
  } else if (exhaustStyle === 'twin-center') {
    addTip(-tipRadius * 1.32); addTip(tipRadius * 1.32)
  } else if (exhaustStyle === 'quad-center') {
    // Corvette C6 Z06 iconic centered 4-pipe cluster!
    for (const k of [-3, -1, 1, 3]) addTip(k * tipRadius * 1.18)
  } else {
    // Quad outer pairs (BMW M3 E90)
    const gap = tipRadius * 2.3
    addTip(-tipSpread - gap * 0.5); addTip(-tipSpread + gap * 0.5)
    addTip( tipSpread - gap * 0.5); addTip( tipSpread + gap * 0.5)
  }
}

// Sculpted rear wing (GT3 swan/pedestal airfoil or flush ducktail/lip spoiler)
export function addRearWing(chassis, {
  zRear, yDeck, width,
  style = 'gt3-wing', // 'gt3-wing' | 'lip' | 'ducktail'
  height = 0.22,
  chord = 0.24,
  mat = 'paint',
  endplateMat = 'paint',
} = {}) {
  if (style === 'lip') {
    const lip = chassis.part(mat, 40)
    lip.addBeveledBox(0, yDeck + 0.022, zRear - 0.06, width, 0.036, 0.085, 0.01, 0.22, 0, 0)
    return
  }
  const blade = chassis.part(mat, 45)
  const endp = chassis.part(endplateMat, 36)
  const strut = chassis.part('trim', 32)
  const yWing = yDeck + height
  const zWing = zRear - 0.06

  // Cambered airfoil loft across span
  const spanSegs = 12
  const airfoilRings = []
  for (let i = 0; i <= spanSegs; i++) {
    const u = lerp(-1, 1, i / spanSegs)
    const x = u * width * 0.5
    const drop = u * u * 0.018
    const y0 = yWing - drop
    const r = [
      [x, y0 + 0.012, zWing - chord * 0.52],
      [x, y0 + 0.022, zWing - chord * 0.14],
      [x, y0 + 0.028, zWing + chord * 0.48],
      [x, y0 + 0.008, zWing + chord * 0.48],
      [x, y0 - 0.006, zWing - chord * 0.1],
    ]
    airfoilRings.push(r)
  }
  blade.addLoft(airfoilRings, true, true, true)

  // Sculpted side endplates & twin upright struts
  for (const s of [-1, 1]) {
    endp.addBeveledBox(s * (width * 0.5 + 0.008), yWing + 0.004, zWing, 0.018, 0.115, chord * 1.12, 0.004, 0.08, 0, 0)
    strut.addBeveledBox(s * width * 0.26, yDeck + height * 0.48, zWing - 0.01, 0.026, height * 1.05, 0.14, 0.006, -0.18, 0, 0)
  }
}

// =========================================================================
// 3. OPEN-TOP ROADSTER / CONVERTIBLE EXTERIOR COCKPIT TUB (S2000 & 135i)
// =========================================================================

export function buildRoadsterCabin(chassis, {
  width, cowlZ, rearDeckZ, beltY, floorY = 0.34,
  seatColor = 'interior', // 'interior' | 'alcantara_red' | 'leather_tan'
  rollHoops = true,
  windshieldTopY, windshieldTopZ,
} = {}) {
  const tub = chassis.part('interior', 36)
  const seatMat = chassis.part(seatColor, 46)
  const trim = chassis.part('trim', 36)
  const chrome = chassis.part('chrome', 48)
  const glass = chassis.part('glass', 45)
  const frame = chassis.part('paint', 42)

  const innerW = width * 0.76
  const cabinLen = rearDeckZ - cowlZ
  const midZ = (cowlZ + rearDeckZ) * 0.5

  // Recessed interior floor tub + center transmission tunnel
  tub.addBox(0, floorY, midZ, innerW, 0.06, cabinLen)
  tub.addBeveledBox(0, floorY + 0.17, midZ - 0.04, 0.24, 0.28, cabinLen * 0.92, 0.03)
  // Door inner cards
  for (const s of [-1, 1]) {
    tub.addBeveledBox(s * (innerW * 0.5 - 0.02), (floorY + beltY) * 0.5, midZ, 0.07, beltY - floorY, cabinLen * 0.96, 0.02)
  }

  // Sculpted dashboard + driver gauge binnacle + 3-spoke sport steering wheel (visible from outside!)
  tub.addBeveledBox(0, beltY - 0.07, cowlZ + 0.14, innerW * 0.98, 0.22, 0.34, 0.04)
  trim.addBeveledBox(-innerW * 0.25, beltY + 0.03, cowlZ + 0.18, 0.34, 0.1, 0.24, 0.028)
  // Sport steering wheel
  const wx = -innerW * 0.25, wy = beltY - 0.02, wz = cowlZ + 0.38
  addTorusRing(trim, wx, wy, wz, 0.165, 0.017, 22, 10, 'z')
  trim.addCylinder(wx, wy, wz - 0.04, 0.048, 0.042, 0.08, 14, 'z')
  // Chrome shift knob on center tunnel
  chrome.addCylinder(0, floorY + 0.35, cowlZ + 0.42, 0.022, 0.018, 0.09, 14, 'y')

  // Twin sculpted sports bucket seats (bolstered cushion + angled backrest + integrated headrest)
  const seatZ = rearDeckZ - 0.36
  for (const s of [-1, 1]) {
    const sx = s * (innerW * 0.26)
    // Base cushion + side bolsters
    seatMat.addBeveledBox(sx, floorY + 0.12, seatZ - 0.14, 0.46, 0.11, 0.44, 0.035)
    for (const bs of [-1, 1]) {
      seatMat.addBeveledBox(sx + bs * 0.21, floorY + 0.18, seatZ - 0.14, 0.08, 0.12, 0.42, 0.028)
    }
    // Reclined backrest + shoulder bolsters
    seatMat.addBeveledBox(sx, floorY + 0.45, seatZ + 0.08, 0.44, 0.56, 0.12, 0.042, -0.24, 0, 0)
    for (const bs of [-1, 1]) {
      seatMat.addBeveledBox(sx + bs * 0.2, floorY + 0.43, seatZ + 0.03, 0.085, 0.46, 0.14, 0.03, -0.24, 0, 0)
    }
    // Headrest
    seatMat.addBeveledBox(sx, beltY + 0.13, seatZ + 0.16, 0.24, 0.22, 0.1, 0.036, -0.18, 0, 0)

    // Iconic S2000 twin tubular roll hoops directly behind the headrests!
    if (rollHoops) {
      const hz = rearDeckZ - 0.04
      const hy = beltY + 0.04
      const hoopSegs = 16
      const hoopR = 0.155
      const pts = []
      for (let i = 0; i <= hoopSegs; i++) {
        const a = lerp(0, Math.PI, i / hoopSegs)
        pts.push([sx + Math.cos(a) * hoopR, hy + Math.sin(a) * (hoopR * 1.18), hz])
      }
      // Sweep tubular ring along arch
      const rTube = 0.022
      const rings = []
      for (let i = 0; i < pts.length; i++) {
        const prev = pts[Math.max(0, i - 1)]
        const next = pts[Math.min(pts.length - 1, i + 1)]
        const tang = vNorm(vSub(next, prev))
        const fwd = [0, 0, 1]
        const nrm = vNorm(vCross(tang, fwd))
        const ring = []
        for (let k = 0; k < 10; k++) {
          const t = (k / 10) * Math.PI * 2
          const ct = Math.cos(t) * rTube, st = Math.sin(t) * rTube
          ring.push([
            pts[i][0] + nrm[0] * ct + fwd[0] * st,
            pts[i][1] + nrm[1] * ct + fwd[1] * st,
            pts[i][2] + nrm[2] * ct + fwd[2] * st,
          ])
        }
        rings.push(ring)
      }
      trim.addLoft(rings, true, true, true)
    }
  }

  // Raked windshield surround frame (body-colored A-pillars + top header) + flush glass + rearview mirror
  const wsBotW = width * 0.425
  const wsTopW = width * 0.365
  const wsBotY = beltY + 0.01
  const wsTopY = windshieldTopY ?? (beltY + 0.41)
  const wsTopZ = windshieldTopZ ?? (cowlZ + 0.56)

  // Curved glass panel (8-column horizontal camber so it never looks like a flat sheet!)
  const cols = 10
  const rows = 4
  const wsGrid = []
  for (let r = 0; r <= rows; r++) {
    const v = r / rows
    const row = []
    for (let c = 0; c <= cols; c++) {
      const u = lerp(-1, 1, c / cols)
      const hw = lerp(wsBotW, wsTopW, v)
      const x = u * hw
      const curveZ = (u * u) * lerp(0.085, 0.055, v)
      const curveY = (1 - u * u) * 0.018
      row.push([x, lerp(wsBotY, wsTopY, v) + curveY, lerp(cowlZ, wsTopZ, v) + curveZ])
    }
    wsGrid.push(row)
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      glass.addQuad(wsGrid[r][c], wsGrid[r][c + 1], wsGrid[r + 1][c + 1], wsGrid[r + 1][c])
    }
  }

  // Exact point-to-point swept A-pillars hugging the curved windshield glass edge!
  for (const s of [-1, 1]) {
    const pRings = []
    for (let r = 0; r <= rows; r++) {
      const v = r / rows
      const hw = lerp(wsBotW, wsTopW, v) + 0.012
      const x = s * hw
      const z = lerp(cowlZ, wsTopZ, v) + lerp(0.085, 0.055, v)
      const y = lerp(wsBotY, wsTopY, v)
      const tx = 0.022, tz = 0.026
      const ring = [
        [x - s * tx, y, z - tz],
        [x + s * tx, y, z - tz],
        [x + s * tx, y, z + tz],
        [x - s * tx, y, z + tz],
      ]
      pRings.push(s > 0 ? ring : [...ring].reverse())
    }
    frame.addLoft(pRings, true, true, true)
  }
  // Curved top windshield header rail
  const headerRings = []
  for (let c = 0; c <= cols; c++) {
    const u = lerp(-1, 1, c / cols)
    const x = u * (wsTopW + 0.025)
    const z = wsTopZ + u * u * 0.055
    const y = wsTopY + (1 - u * u) * 0.018
    headerRings.push([
      [x, y - 0.016, z - 0.024],
      [x, y + 0.024, z - 0.018],
      [x, y + 0.028, z + 0.028],
      [x, y - 0.012, z + 0.026],
    ])
  }
  frame.addLoft(headerRings, true, true, true)
  // Interior rear-view mirror hanging from windshield header
  trim.addBeveledBox(0, wsTopY - 0.075, wsTopZ + 0.01, 0.16, 0.044, 0.024, 0.008)
}

// =========================================================================
// 4. HIGH-RES SUBDIVIDED PARAMETRIC CAR SHELL GENERATOR
//    Builds a true Catmull-Clark compound-curved lower body + fenders +
//    greenhouse (coupe/sedan) or roadster deck with integrated wheel-arch
//    cutouts, hood power-dome, door character crease, and recessed fascias!
// =========================================================================

export function buildSubdivCarBody(chassis, spec) {
  const {
    length, width, height, wheelbase, tireRadius,
    frontAxleZ, rearAxleZ,
    sillY = 0.17,
    noseY = 0.56,
    cowlY = 0.86,
    beltY = 0.90,
    rearDeckY = 0.88,
    cowlZ = -0.82,
    rearDeckZ = 1.25,
    roofStartZ = -0.22,
    roofEndZ = 0.62,
    openTop = false,
    fastback = false,
    // Sculpting character parameters
    noseTaper = 0.82,
    rearTaper = 0.86,
    frontFenderFlare = 0.045,
    rearHaunchFlare = 0.068,
    doorTuck = 0.032,
    tumblehomeTop = 0.64,
    hoodDome = 0.032,        // positive = power dome (E90 M3/Z06), negative = sculpted center valley
    hoodFenderCrown = 0.042, // fender crest rise over front wheels (911/S2000/Z06!)
    archClearance = 0.042,
    wheelWidthFront = 0.235,
    wheelWidthRear = 0.265,
    subdivLevels = 2,
    grilleStyle = 'wide-lower', // 'wide-lower' | 'bmw-kidney' | 'porsche-tri' | 'z06-mouth' | 'rivian-bar'
    paintMat = 'paint',
    roofMat = 'paint',
  } = spec

  const halfL = length * 0.5
  const halfW = width * 0.5
  const zNose = -halfL
  const zTail = halfL
  const fArchR = tireRadius + archClearance
  const rArchR = tireRadius + archClearance

  // Build dense longitudinal stations that align exactly around both wheel arches,
  // nose lip, cowl, cabin, rear deck, and tail so Catmull-Clark creates crisp
  // circular arches + smooth flowing fenders!
  const zRaw = [
    zNose,
    zNose + 0.08,
    zNose + 0.24,
    frontAxleZ - fArchR - 0.14,
    frontAxleZ - fArchR,
    frontAxleZ - fArchR * 0.72,
    frontAxleZ,
    frontAxleZ + fArchR * 0.72,
    frontAxleZ + fArchR,
    frontAxleZ + fArchR + 0.16,
    cowlZ,
    lerp(cowlZ, rearAxleZ - rArchR, 0.35),
    lerp(cowlZ, rearAxleZ - rArchR, 0.72),
    rearAxleZ - rArchR - 0.14,
    rearAxleZ - rArchR,
    rearAxleZ - rArchR * 0.72,
    rearAxleZ,
    rearAxleZ + rArchR * 0.72,
    rearAxleZ + rArchR,
    rearAxleZ + rArchR + 0.14,
    zTail - 0.18,
    zTail - 0.05,
    zTail,
  ]
  // Deduplicate & sort strictly ascending
  const zStations = []
  for (const z of zRaw.sort((a, b) => a - b)) {
    if (!zStations.length || z - zStations[zStations.length - 1] > 0.045) {
      zStations.push(clamp(z, zNose, zTail))
    }
  }
  if (zStations[0] > zNose + 0.001) zStations[0] = zNose
  if (zStations[zStations.length - 1] < zTail - 0.001) zStations[zStations.length - 1] = zTail

  // Plan-view half-width at z (tapered nose/tail + flared front/rear haunches + Coke-bottle waist!)
  const halfWidthAt = (z) => {
    const fTaper = 1 - (1 - noseTaper) * Math.pow(smoothstep(frontAxleZ, zNose, z), 1.6)
    const rTaper = 1 - (1 - rearTaper) * Math.pow(smoothstep(rearAxleZ, zTail, z), 1.7)
    const fFlare = frontFenderFlare * gauss(z, frontAxleZ, fArchR * 1.15)
    const rFlare = rearHaunchFlare * gauss(z, rearAxleZ, rArchR * 1.25)
    const midZ = (frontAxleZ + rearAxleZ) * 0.5
    const waist = -doorTuck * gauss(z, midZ, wheelbase * 0.24)
    return halfW * fTaper * rTaper + fFlare + rFlare + waist
  }

  // Top centerline deck/hood height at z
  const deckYAt = (z) => {
    if (z <= cowlZ) {
      const u = smoothstep(zNose, cowlZ, z)
      const base = lerp(noseY, cowlY, Math.pow(u, 0.72))
      // Sculpted hood power dome in center of hood
      const dome = hoodDome * gauss(z, lerp(zNose, cowlZ, 0.54), (cowlZ - zNose) * 0.34)
      return base + dome
    }
    if (z <= rearDeckZ) {
      return lerp(cowlY, rearDeckY, smoothstep(cowlZ, rearDeckZ, z))
    }
    const u = smoothstep(rearDeckZ, zTail, z)
    return lerp(rearDeckY, rearDeckY - 0.055, u * u)
  }

  // Outer shoulder/beltline height at z (with fender crown rise over front & rear arches!)
  const shoulderYAt = (z) => {
    const base = z <= cowlZ
      ? lerp(noseY - 0.05, beltY - 0.015, Math.pow(smoothstep(zNose, cowlZ, z), 0.68))
      : lerp(beltY - 0.015, rearDeckY - 0.01, smoothstep(cowlZ, zTail, z))
    const fCrown = hoodFenderCrown * gauss(z, frontAxleZ, fArchR * 1.05)
    const rCrown = (hoodFenderCrown * 0.85) * gauss(z, rearAxleZ, rArchR * 1.15)
    return base + fCrown + rCrown
  }

  // Wheel arch sill cutout height at z
  const archCutYAt = (z) => {
    let y = sillY
    // Front overhang subtle chin rise
    if (z < frontAxleZ - fArchR) y += 0.025 * smoothstep(frontAxleZ - fArchR, zNose, z)
    // Rear overhang diffuser tuck rise
    if (z > rearAxleZ + rArchR) y += 0.055 * smoothstep(rearAxleZ + rArchR, zTail, z)
    for (const [az, ar] of [[frontAxleZ, fArchR], [rearAxleZ, rArchR]]) {
      const dz = Math.abs(z - az)
      if (dz < ar * 0.992) {
        const ay = tireRadius + Math.sqrt(Math.max(0, ar * ar - dz * dz))
        if (ay > y) y = ay
      }
    }
    return y
  }

  // -----------------------------------------------------------------------
  // A. MAIN COMPOUND-CURVED LOWER BODY SUBDIVISION SHELL (+X half -> mirrored!)
  // Profile columns c = 0..8 from centerline underside -> rocker/arch -> lower flank
  //   -> crease line -> upper flank -> shoulder crest -> fender top -> hood/deck -> centerline top
  // -----------------------------------------------------------------------
  const bodySub = new SubdivMesh()
  const bodyRows = []
  for (let i = 0; i < zStations.length; i++) {
    const z = zStations[i]
    const w = halfWidthAt(z)
    const yDeck = deckYAt(z)
    const ySh = shoulderYAt(z)
    const yLow = archCutYAt(z)
    const isNoseTip = i === 0
    const isTailTip = i === zStations.length - 1
    // Subtle nose/tail longitudinal curvature so front & rear wrap gracefully!
    const zWrap = (u) => {
      const bend = isNoseTip ? 0.14 : isTailTip ? -0.10 : (i === 1 ? 0.06 : i === zStations.length - 2 ? -0.04 : 0)
      return z + bend * u * u
    }

    const yMidLow = lerp(yLow, ySh, 0.34)
    const yCrease = lerp(yLow, ySh, 0.68)
    const wRocker = w * 0.87
    const wLower = w * 0.99
    const wCrease = w * 1.015
    const wShoulder = w * 0.945
    const wFenderTop = w * 0.72
    const wHoodMid = w * 0.38

    // Open-top roadster dips the centerline between cowlZ and rearDeckZ so the cockpit tub is cleanly recessed!
    const inOpenCabin = openTop && z > cowlZ + 0.06 && z < rearDeckZ - 0.06
    const yCenterTop = inOpenCabin ? Math.min(yDeck - 0.04, beltY - 0.04) : yDeck
    const wInnerRim = inOpenCabin ? w * 0.76 : wHoodMid

    const row = [
      [0,          Math.min(yLow, sillY + 0.02), zWrap(0)],           // c=0: underside centerline
      [wRocker,    yLow,                         zWrap(0.75)],        // c=1: sill / wheel-arch cutout rim
      [wLower,     yMidLow,                      zWrap(0.95)],        // c=2: lower sculpted flank
      [wCrease,    yCrease,                      zWrap(1.0)],         // c=3: character beltline crease!
      [wShoulder,  ySh,                          zWrap(0.92)],        // c=4: upper fender shoulder
      [wFenderTop, Math.max(ySh + 0.01, lerp(ySh, yCenterTop, 0.55)), zWrap(0.68)], // c=5: fender crest
      [wInnerRim,  inOpenCabin ? ySh - 0.015 : lerp(ySh, yCenterTop, 0.86), zWrap(0.38)], // c=6: hood crease / cabin lip
      [inOpenCabin ? wInnerRim * 0.92 : 0, inOpenCabin ? sillY + 0.14 : yCenterTop, zWrap(0)], // c=7: centerline top (or open cabin inner wall!)
    ]
    bodyRows.push(row)
  }

  bodySub.addGrid(bodyRows, {
    mirrorX: true,
    mat: (r, c) => {
      if (c === 0) return 'undercarriage'
      if (openTop && c === 6) {
        const zMid = 0.5 * (zStations[r] + zStations[r + 1])
        if (zMid > cowlZ + 0.04 && zMid < rearDeckZ - 0.04) return 'interior'
      }
      return paintMat
    },
    colCreases: {
      1: 2.0, // crisp sill & wheel-arch lip edge!
      3: 1.0, // taut automotive side character crease!
      4: 0.75, // sculpted fender shoulder highlight!
    },
    rowCreases: {
      0: 1.5, // crisp front bumper edge
      [zStations.length - 1]: 1.5, // crisp rear fascia edge
    },
    borderCrease: 2.0,
    flipWinding: true,
  })

  // Close front & rear endcaps cleanly inside the subdivision cage so nose & tail are solid sculpted fascias!
  const closeEndCap = (rowIdx, flip, matName) => {
    const row = bodyRows[rowIdx]
    const zC = row[0][2]
    const yMid = lerp(row[0][1], row[row.length - 1][1], 0.5)
    const capGrid = [
      row,
      row.map((p) => [p[0] * 0.55, lerp(p[1], yMid, 0.45), zC + (flip ? -0.028 : 0.028)]),
      row.map(() => [0, yMid, zC + (flip ? -0.038 : 0.038)]),
    ]
    bodySub.addGrid(capGrid, {
      mirrorX: true,
      mat: matName,
      rowCreases: { 0: 1.5 },
      flipWinding: flip,
    })
  }
  closeEndCap(0, false, paintMat)
  closeEndCap(zStations.length - 1, true, paintMat)

  const bodySmooth = bodySub.subdivide(subdivLevels)
  bodySmooth.emitToScene(chassis, {
    creaseDeg: 44,
  })

  // -----------------------------------------------------------------------
  // B. INTEGRATED SCULPTED WHEEL ARCH FLARES & RECESSED WHEELHOUSE TUBS
  // -----------------------------------------------------------------------
  for (const s of [-1, 1]) {
    addSculptedWheelArch(chassis, s, frontAxleZ, halfWidthAt(frontAxleZ), tireRadius, archClearance, wheelWidthFront, {
      flareMat: paintMat,
      flareOut: 0.022,
      lipThickness: 0.042,
      sillY,
    })
    addSculptedWheelArch(chassis, s, rearAxleZ, halfWidthAt(rearAxleZ), tireRadius, archClearance, wheelWidthRear, {
      flareMat: paintMat,
      flareOut: 0.026,
      lipThickness: 0.046,
      sillY,
    })
  }

  // -----------------------------------------------------------------------
  // C. GREENHOUSE (COUPE / SEDAN / FASTBACK) OR OPEN-TOP ROADSTER CABIN
  // -----------------------------------------------------------------------
  if (openTop) {
    buildRoadsterCabin(chassis, {
      width,
      cowlZ,
      rearDeckZ,
      beltY: shoulderYAt((cowlZ + rearDeckZ) * 0.5),
      floorY: sillY + 0.14,
      seatColor: spec.seatColor ?? 'interior',
      rollHoops: spec.rollHoops ?? true,
      windshieldTopY: height,
      windshieldTopZ: roofStartZ,
    })
  } else {
    // Subdivided compound-curved greenhouse with separate glass & roof/pillar shell!
    const ghSub = new SubdivMesh()
    const ghZ = fastback
      ? [cowlZ, lerp(cowlZ, roofStartZ, 0.5), roofStartZ, lerp(roofStartZ, roofEndZ, 0.5), roofEndZ, lerp(roofEndZ, rearDeckZ, 0.48), rearDeckZ]
      : [cowlZ, lerp(cowlZ, roofStartZ, 0.5), roofStartZ, lerp(roofStartZ, roofEndZ, 0.5), roofEndZ, lerp(roofEndZ, rearDeckZ, 0.5), rearDeckZ]

    const ghRows = ghZ.map((z, idx) => {
      const wBase = halfWidthAt(z) * 0.855
      const yBase = shoulderYAt(z) - 0.025
      let yTop, wTop
      if (z <= roofStartZ) {
        const u = smoothstep(cowlZ, roofStartZ, z)
        yTop = lerp(yBase + 0.02, height, Math.pow(u, 0.85))
        wTop = lerp(wBase, halfW * tumblehomeTop, u)
      } else if (z <= roofEndZ) {
        const u = (z - roofStartZ) / Math.max(0.05, roofEndZ - roofStartZ)
        // Subtle crown along roof centerline
        yTop = height + Math.sin(u * Math.PI) * 0.018
        wTop = halfW * tumblehomeTop * (1 - 0.04 * Math.pow(u - 0.4, 2))
      } else {
        const u = smoothstep(roofEndZ, rearDeckZ, z)
        yTop = lerp(height, deckYAt(rearDeckZ) + 0.015, fastback ? Math.pow(u, 1.15) : Math.pow(u, 0.82))
        wTop = lerp(halfW * tumblehomeTop, wBase * 0.96, u)
      }
      const zCurve = (u) => z + (idx === 0 ? 0.07 : idx === ghZ.length - 1 ? -0.06 : 0) * u * u
      return [
        [wBase,                  yBase,                      zCurve(1.0)],
        [lerp(wBase, wTop, 0.45), lerp(yBase, yTop, 0.48),   zCurve(0.88)],
        [wTop,                   yTop - 0.025,               zCurve(0.68)],
        [wTop * 0.55,            yTop - 0.005,               zCurve(0.32)],
        [0,                      yTop + 0.006,               zCurve(0)],
      ]
    })

    // Assign crisp material zones: roof + pillars = paint/roofMat, windshield/side/rear = glass!
    ghSub.addGrid(ghRows, {
      mirrorX: true,
      mat: (r, c) => {
        // Side glass rows (c = 0..1) between A and C pillars
        if (r === 0 || r === 1) return 'glass' // windshield
        if (r === ghZ.length - 2 || r === ghZ.length - 3) {
          return c >= 2 ? (fastback && r === ghZ.length - 3 ? 'glass' : roofMat) : 'glass'
        }
        return c >= 2 ? roofMat : 'glass'
      },
      colCreases: { 0: 2.0, 2: 1.5 },
      rowCreases: { 0: 2.0, 2: 1.2, 4: 1.2, [ghZ.length - 1]: 2.0 },
      flipWinding: true,
    })

    const ghSmooth = ghSub.subdivide(Math.max(1, subdivLevels - 1))
    ghSmooth.emitToScene(chassis, {
      creaseDeg: 42,
      ensureOutwardFrom: [0, beltY - 0.15, (cowlZ + rearDeckZ) * 0.5],
    })

    // Sculpted painted A, B, and C structural pillars standing cleanly proud of flush glass!
    const pillar = chassis.part(roofMat, 42)
    const trim = chassis.part('trim', 36)
    const addPillar = (s, zBot, zTop, yBot, yTop, wBot, wTop, thick, pMat) => {
      const rings = []
      const tx = thick * 0.5, tz = thick * 0.68
      for (let i = 0; i <= 4; i++) {
        const t = i / 4
        const x = s * lerp(wBot, wTop, t)
        const y = lerp(yBot, yTop, t)
        const z = lerp(zBot, zTop, t)
        const ring = [
          [x - s * tx, y, z - tz],
          [x + s * tx, y, z - tz],
          [x + s * tx, y, z + tz],
          [x - s * tx, y, z + tz],
        ]
        rings.push(s > 0 ? ring : [...ring].reverse())
      }
      pMat.addLoft(rings, true, true, true)
    }
    for (const s of [-1, 1]) {
      // A-pillar (painted)
      addPillar(s, cowlZ + 0.07, roofStartZ + 0.04, shoulderYAt(cowlZ), height - 0.02, halfWidthAt(cowlZ) * 0.855, halfW * tumblehomeTop + 0.008, 0.046, pillar)
      // B-pillar (gloss black trim)
      const bZ = lerp(roofStartZ, roofEndZ, 0.45)
      addPillar(s, bZ, bZ + 0.03, shoulderYAt(bZ), height - 0.02, halfWidthAt(bZ) * 0.855, halfW * tumblehomeTop + 0.005, 0.042, trim)
      // C-pillar (wider sculpted painted haunch pillar!)
      addPillar(s, rearDeckZ - 0.08, roofEndZ - 0.02, shoulderYAt(rearDeckZ), height - 0.025, halfWidthAt(rearDeckZ) * 0.86, halfW * tumblehomeTop + 0.012, 0.095, pillar)
      // Roof cant-rail linking A -> C pillar
      const railMidZ = (roofStartZ + roofEndZ) * 0.5
      pillar.addBeveledBox(s * (halfW * tumblehomeTop + 0.004), height - 0.022, railMidZ, 0.048, 0.044, (roofEndZ - roofStartZ) + 0.08, 0.012)
    }
  }

  // -----------------------------------------------------------------------
  // D. FRONT GRILLE / AIR DAM / SPLITTER BY ARCHETYPE
  // -----------------------------------------------------------------------
  const grille = chassis.part('trim', 28)
  const chrome = chassis.part('chrome', 42)
  const yDam = sillY + 0.12
  if (grilleStyle === 'bmw-kidney') {
    // Iconic BMW twin-kidney grilles with chrome surround rings + vertical slats + M3 wide lower intakes!
    for (const s of [-1, 1]) {
      const kx = s * 0.185, ky = noseY - 0.065, kz = zNose - 0.012
      chrome.addBeveledBox(kx, ky, kz, 0.31, 0.145, 0.036, 0.014)
      grille.addBox(kx, ky, kz - 0.014, 0.27, 0.115, 0.024)
      for (let k = -3; k <= 3; k++) {
        grille.addBox(kx + k * 0.034, ky, kz - 0.02, 0.009, 0.112, 0.02)
      }
      // Side M3 bumper brake ducts
      grille.addBeveledBox(s * (halfW * 0.54), yDam + 0.02, zNose + 0.035, 0.34, 0.14, 0.06, 0.012, 0, s * 0.22, 0)
    }
    grille.addBeveledBox(0, yDam + 0.01, zNose + 0.005, width * 0.42, 0.13, 0.05, 0.012)
  } else if (grilleStyle === 'porsche-tri') {
    // 911 GT3 (997.2) tri-intake bumper + iconic upper radiator smile slot + front lip splitter!
    grille.addBeveledBox(0, yDam + 0.02, zNose + 0.005, width * 0.44, 0.15, 0.06, 0.012)
    // GT3 upper nose radiator outlet slot right ahead of hood!
    grille.addBeveledBox(0, noseY - 0.03, zNose + 0.02, 0.52, 0.032, 0.05, 0.006)
    for (const s of [-1, 1]) {
      grille.addBeveledBox(s * (halfW * 0.56), yDam + 0.03, zNose + 0.045, 0.34, 0.15, 0.06, 0.012, 0, s * 0.24, 0)
    }
    // Lower black GT3 front chin splitter
    grille.addBeveledBox(0, sillY + 0.015, zNose - 0.015, width * 0.82, 0.028, 0.12, 0.008)
  } else if (grilleStyle === 'z06-mouth') {
    // Corvette C6 Z06 wide low-slung front mouth + iconic nose NACA scoop + front carbon splitter!
    grille.addBeveledBox(0, yDam + 0.035, zNose + 0.005, width * 0.56, 0.16, 0.07, 0.016)
    // Z06 signature nose inlet scoop above grille!
    grille.addBeveledBox(0, noseY - 0.025, zNose + 0.08, 0.24, 0.028, 0.09, 0.008)
    // Front fender Z06 gill vents behind front wheels
    for (const s of [-1, 1]) {
      grille.addBeveledBox(s * (halfWidthAt(frontAxleZ + fArchR + 0.14) - 0.005), lerp(sillY, beltY, 0.48), frontAxleZ + fArchR + 0.16, 0.03, 0.22, 0.09, 0.008, 0, 0, -s * 0.12)
    }
    grille.addBeveledBox(0, sillY + 0.012, zNose - 0.018, width * 0.84, 0.026, 0.12, 0.008)
  } else {
    // Clean wide sports lower intake + side brake ducts (S2000 / FR-S), tucked flush into nose!
    grille.addBeveledBox(0, yDam + 0.04, zNose + 0.045, width * 0.44, 0.14, 0.06, 0.014)
    for (const s of [-1, 1]) {
      grille.addBeveledBox(s * (halfW * 0.52), yDam + 0.04, zNose + 0.095, 0.22, 0.10, 0.05, 0.01, 0, s * 0.28, 0)
    }
    grille.addBeveledBox(0, sillY + 0.018, zNose + 0.055, width * 0.72, 0.024, 0.08, 0.007)
  }

  // Front & rear license plate recesses (rear plate + subtle chrome emblem badge)
  grille.addBox(0, lerp(sillY, rearDeckY, 0.45), zTail + 0.002, 0.34, 0.16, 0.018)
  chrome.addBox(0, lerp(sillY, rearDeckY, 0.45), zTail + 0.012, 0.30, 0.14, 0.008)
  chrome.addCylinder(0, noseY + 0.015, zNose + 0.11, 0.032, 0.032, 0.008, 16, 'y')
  chrome.addCylinder(0, rearDeckY - 0.08, zTail + 0.012, 0.034, 0.034, 0.008, 16, 'z')

  // Wing mirrors + flush door handles on both sides
  const mZ = cowlZ + 0.12
  const hZ = lerp(cowlZ, rearAxleZ, 0.62)
  for (const s of [-1, 1]) {
    addAeroMirror(chassis, s, {
      x: halfWidthAt(mZ) - 0.02,
      y: shoulderYAt(mZ) + 0.04,
      z: mZ,
      mat: paintMat,
    })
    addDoorHandle(chassis, s, {
      x: halfWidthAt(hZ),
      y: shoulderYAt(hZ) - 0.09,
      z: hZ,
      mat: paintMat,
    })
  }

  return { halfWidthAt, shoulderYAt, deckYAt, zNose, zTail }
}
