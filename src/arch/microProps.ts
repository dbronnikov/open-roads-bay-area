import * as T from 'three'
import type { Batches } from '../batch.ts'
import {
  createArchitecturalMaterial,
  createAwningMaterial,
  createMetalKitMaterial,
  createRoadReflectorMaterial,
  createSignGlowMaterial,
} from '../lookdev.ts'
import { KIT_PARTS } from './contract.ts'

/**
 * Step 2b street-furniture & commercial parking-lot instanced kit part keys.
 * Additive companion to the frozen 19-entry KIT_PARTS in contract.ts.
 */
export const EXTRA_KIT_PARTS = {
  bench: 'kitBench',
  bikeRack: 'kitBikeRack',
  newsRack: 'kitNewsRack',
  cartCorral: 'kitCartCorral',
  dumpsterEnclosure: 'kitDumpsterEnclosure',
  utilityPole: 'kitUtilityPole',
  poleTransformer: 'kitPoleTransformer',
  drainGrate: 'kitDrainGrate',
  manholeCover: 'kitManholeCover',
  roadMarker: 'kitRoadMarker',
} as const

export type ExtraKitPartKey = (typeof EXTRA_KIT_PARTS)[keyof typeof EXTRA_KIT_PARTS]

type V3 = [number, number, number]

/**
 * Lightweight indexed geometry builder with baked per-face / per-vertex
 * shading tints (multiplied at runtime with InstancedMesh instanceColor).
 */
class KitBuilder {
  private pos: number[] = []
  private norm: number[] = []
  private col: number[] = []
  private idx: number[] = []

  private vert(p: V3, n: V3, r: number, g: number, b: number): number {
    const id = this.pos.length / 3
    this.pos.push(p[0], p[1], p[2])
    this.norm.push(n[0], n[1], n[2])
    this.col.push(r, g, b)
    return id
  }

  quad(
    a: V3,
    b: V3,
    c: V3,
    d: V3,
    shade: number | [number, number, number] = 1,
    shadeTop?: number | [number, number, number],
  ) {
    const ux = b[0] - a[0],
      uy = b[1] - a[1],
      uz = b[2] - a[2]
    const vx = d[0] - a[0],
      vy = d[1] - a[1],
      vz = d[2] - a[2]
    let nx = uy * vz - uz * vy
    let ny = uz * vx - ux * vz
    let nz = ux * vy - uy * vx
    const len = Math.hypot(nx, ny, nz) || 1
    nx /= len
    ny /= len
    nz /= len
    const n: V3 = [nx, ny, nz]
    const lo: [number, number, number] = typeof shade === 'number' ? [shade, shade, shade] : shade
    const hi: [number, number, number] =
      shadeTop === undefined ? lo : typeof shadeTop === 'number' ? [shadeTop, shadeTop, shadeTop] : shadeTop
    const i0 = this.vert(a, n, lo[0], lo[1], lo[2])
    const i1 = this.vert(b, n, lo[0], lo[1], lo[2])
    const i2 = this.vert(c, n, hi[0], hi[1], hi[2])
    const i3 = this.vert(d, n, hi[0], hi[1], hi[2])
    this.idx.push(i0, i1, i2, i0, i2, i3)
  }

  tri(a: V3, b: V3, c: V3, shade: number | [number, number, number] = 1) {
    const ux = b[0] - a[0],
      uy = b[1] - a[1],
      uz = b[2] - a[2]
    const vx = c[0] - a[0],
      vy = c[1] - a[1],
      vz = c[2] - a[2]
    let nx = uy * vz - uz * vy
    let ny = uz * vx - ux * vz
    let nz = ux * vy - uy * vx
    const len = Math.hypot(nx, ny, nz) || 1
    const n: V3 = [nx / len, ny / len, nz / len]
    const s: [number, number, number] = typeof shade === 'number' ? [shade, shade, shade] : shade
    const i0 = this.vert(a, n, s[0], s[1], s[2])
    const i1 = this.vert(b, n, s[0], s[1], s[2])
    const i2 = this.vert(c, n, s[0], s[1], s[2])
    this.idx.push(i0, i1, i2)
  }

  /** Axis-aligned box with subtle vertical AO (darker bottom, crisp top). */
  box(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    opts?: {
      side?: number | [number, number, number]
      sideLow?: number | [number, number, number]
      top?: number | [number, number, number]
      bottom?: number | [number, number, number]
      front?: number | [number, number, number]
      back?: number | [number, number, number]
      skipBottom?: boolean
      skipBack?: boolean
    },
  ) {
    const side = opts?.side ?? 0.94
    const sideLow = opts?.sideLow ?? (typeof side === 'number' ? side * 0.84 : [side[0] * 0.84, side[1] * 0.84, side[2] * 0.84])
    const top = opts?.top ?? 1.0
    const bot = opts?.bottom ?? 0.56
    const front = opts?.front ?? side
    const back = opts?.back ?? side
    // +Z front
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], sideLow, front)
    // -Z back
    if (!opts?.skipBack) this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], sideLow, back)
    // +X right
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], sideLow, side)
    // -X left
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], sideLow, side)
    // +Y top
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], top)
    // -Y bottom
    if (!opts?.skipBottom) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], bot)
  }

  /** Vertical prism/cylinder centered at (cx, cz) from y0 to y1. */
  cyl(
    cx: number,
    cz: number,
    y0: number,
    y1: number,
    rBot: number,
    rTop: number,
    sides: number,
    sideShade: number | [number, number, number] = 0.92,
    topShade: number | [number, number, number] = 1.0,
    capTop = true,
    capBottom = false,
  ) {
    const step = (Math.PI * 2) / sides
    const sHi: [number, number, number] = typeof sideShade === 'number' ? [sideShade, sideShade, sideShade] : sideShade
    const sLo: [number, number, number] = [sHi[0] * 0.84, sHi[1] * 0.84, sHi[2] * 0.84]
    const tCol: [number, number, number] = typeof topShade === 'number' ? [topShade, topShade, topShade] : topShade

    const botRing: number[] = []
    const topRing: number[] = []
    for (let i = 0; i < sides; i++) {
      const a = i * step
      const ca = Math.cos(a)
      const sa = Math.sin(a)
      const dy = y1 - y0 || 1
      const slope = (rBot - rTop) / dy
      const nl = Math.hypot(1, slope) || 1
      const n: V3 = [ca / nl, slope / nl, sa / nl]
      botRing.push(this.vert([cx + ca * rBot, y0, cz + sa * rBot], n, sLo[0], sLo[1], sLo[2]))
      topRing.push(this.vert([cx + ca * rTop, y1, cz + sa * rTop], n, sHi[0], sHi[1], sHi[2]))
    }
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides
      this.idx.push(botRing[i], topRing[j], botRing[j], botRing[i], topRing[i], topRing[j])
    }
    if (capTop && rTop > 1e-4) {
      const center = this.vert([cx, y1, cz], [0, 1, 0], tCol[0], tCol[1], tCol[2])
      const rim: number[] = []
      for (let i = 0; i < sides; i++) {
        const a = i * step
        rim.push(this.vert([cx + Math.cos(a) * rTop, y1, cz + Math.sin(a) * rTop], [0, 1, 0], tCol[0], tCol[1], tCol[2]))
      }
      for (let i = 0; i < sides; i++) {
        this.idx.push(center, rim[(i + 1) % sides], rim[i])
      }
    }
    if (capBottom && rBot > 1e-4) {
      const center = this.vert([cx, y0, cz], [0, -1, 0], 0.45, 0.45, 0.45)
      const rim: number[] = []
      for (let i = 0; i < sides; i++) {
        const a = i * step
        rim.push(this.vert([cx + Math.cos(a) * rBot, y0, cz + Math.sin(a) * rBot], [0, -1, 0], 0.45, 0.45, 0.45))
      }
      for (let i = 0; i < sides; i++) {
        this.idx.push(center, rim[i], rim[(i + 1) % sides])
      }
    }
  }

  build(): T.BufferGeometry {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new T.Float32BufferAttribute(this.norm, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(this.col, 3))
    g.setIndex(this.idx)
    g.computeBoundingBox()
    g.computeBoundingSphere()
    return g
  }
}

// ---------------------------------------------------------------------------
// Kit Geometry Builders
// ---------------------------------------------------------------------------

/** Sloped retail/cafe fabric awning: x in [-0.5,0.5], y in [0,1], z in [0,1]. */
function buildAwningSlope(low = false): T.BufferGeometry {
  const b = new KitBuilder()
  const valY = 0.22
  // Sloped top fabric plane
  b.quad([-0.5, valY, 1], [0.5, valY, 1], [0.5, 1, 0], [-0.5, 1, 0], 0.94, 1.0)
  // Vertical front valance flap
  b.quad([-0.5, 0, 1], [0.5, 0, 1], [0.5, valY, 1], [-0.5, valY, 1], 0.84, 0.92)
  // Closed triangular side gussets + short side valance returns
  b.tri([0.5, valY, 1], [0.5, valY, 0], [0.5, 1, 0], 0.84)
  b.tri([-0.5, valY, 0], [-0.5, valY, 1], [-0.5, 1, 0], 0.84)
  b.quad([0.5, 0, 1], [0.5, 0, 0], [0.5, valY, 0], [0.5, valY, 1], 0.72)
  b.quad([-0.5, 0, 0], [-0.5, 0, 1], [-0.5, valY, 1], [-0.5, valY, 0], 0.72)
  // Shaded underside soffit
  b.quad([-0.5, valY - 0.02, 0], [0.5, valY - 0.02, 0], [0.5, valY - 0.02, 1], [-0.5, valY - 0.02, 1], 0.44)
  if (!low) {
    // Subtle tension seam ribs along slope + valance trim band
    for (const u of [-0.32, 0, 0.32]) {
      b.quad([u - 0.014, valY + 0.012, 0.99], [u + 0.014, valY + 0.012, 0.99], [u + 0.014, 1.012, 0.01], [u - 0.014, 1.012, 0.01], 0.78)
    }
    b.quad([-0.5, 0.0, 1.008], [0.5, 0.0, 1.008], [0.5, 0.045, 1.008], [-0.5, 0.045, 1.008], 0.66)
  }
  return b.build()
}

/** Contemporary cantilevered aluminum canopy with tie-rod struts: x [-0.5,0.5], y [0,1], z [0,1]. */
function buildCanopyBlade(low = false): T.BufferGeometry {
  const b = new KitBuilder()
  // Main structural fascia deck
  b.box(-0.5, 0, 0, 0.5, 0.24, 1.0, { side: 0.92, top: 0.96, bottom: 0.46, skipBack: true })
  if (!low) {
    // Crisp projecting front edge drip lip + dark recessed louver underside bands
    b.box(-0.505, -0.02, 0.92, 0.505, 0.27, 1.02, { side: 0.86, top: 1.0, bottom: 0.55 })
    for (const z of [0.22, 0.46, 0.70]) {
      b.box(-0.46, -0.025, z - 0.03, 0.46, 0.01, z + 0.03, { side: 0.36, bottom: 0.32, top: 0.5 })
    }
    // Two slender angled steel tie-rod struts back to compact upper wall plates
    for (const s of [-0.36, 0.36]) {
      const rw = 0.008
      b.quad([s - rw, 0.24, 0.76], [s + rw, 0.24, 0.76], [s + rw, 0.98, 0.03], [s - rw, 0.98, 0.03], 0.75)
      b.quad([s + rw, 0.24, 0.76], [s + rw, 0.20, 0.76], [s + rw, 0.94, 0.03], [s + rw, 0.98, 0.03], 0.62)
      b.quad([s - rw, 0.20, 0.76], [s - rw, 0.24, 0.76], [s - rw, 0.98, 0.03], [s - rw, 0.94, 0.03], 0.62)
      // Compact wall mounting plate
      b.box(s - 0.02, 0.91, 0, s + 0.02, 1.0, 0.04, { side: 0.68, skipBack: true })
    }
  }
  return b.build()
}

/** Commercial packaged rooftop HVAC unit (RTU): base at y=0, top at y=1, x/z in [-0.5,0.5]. */
function buildHvacRtu(low = false): T.BufferGeometry {
  const b = new KitBuilder()
  // Curb mount plinth slightly sunk below y=0 for sloped deck tolerance
  b.box(-0.44, -0.06, -0.44, 0.44, 0.16, 0.44, { side: 0.62, top: 0.66, skipBottom: true })
  // Main galvanized steel housing
  b.box(-0.5, 0.16, -0.5, 0.5, 0.84, 0.5, { side: 0.94, sideLow: 0.78, top: 1.0, skipBottom: true })
  if (!low) {
    // Recessed dark coil intake louver bands on front and rear
    b.box(-0.42, 0.26, 0.495, 0.08, 0.72, 0.515, { side: 0.24, front: 0.2, top: 0.52 })
    b.box(-0.42, 0.26, -0.515, 0.08, 0.72, -0.495, { side: 0.24, back: 0.2, top: 0.52 })
    // Raised circular condenser fan shroud + dark fan cavity
    b.cyl(0.22, 0, 0.84, 0.98, 0.2, 0.19, 10, 0.82, 0.16, true, false)
    b.cyl(-0.22, 0, 0.84, 0.95, 0.16, 0.15, 8, 0.82, 0.16, true, false)
    // Side economizer weather hood
    b.box(-0.58, 0.34, -0.24, -0.5, 0.74, 0.24, { side: 0.82, top: 0.94, bottom: 0.28 })
    // Top roof seam cap rim
    b.box(-0.51, 0.81, -0.51, 0.51, 0.85, 0.51, { side: 0.8, top: 0.98, skipBottom: true })
  }
  return b.build()
}

/** Attic mushroom exhaust vent / plumbing stack: base at y=0, top at y=1. */
function buildRoofVent(): T.BufferGeometry {
  const b = new KitBuilder()
  // Flashed base collar sunk slightly into roof shingles
  b.cyl(0, 0, -0.14, 0.22, 0.5, 0.32, 6, 0.68, 0.76, true, false)
  // Neck riser
  b.cyl(0, 0, 0.22, 0.68, 0.24, 0.24, 6, 0.8, 0.85, false, false)
  // Hooded mushroom cap with dark underside
  b.cyl(0, 0, 0.64, 0.76, 0.48, 0.46, 6, 0.88, 0.96, false, true)
  b.cyl(0, 0, 0.76, 1.0, 0.46, 0.12, 6, 0.95, 1.0, true, false)
  return b.build()
}

/** Ground/side-yard residential & commercial split-system AC condenser: base at y=0, top at y=1. */
function buildAcCondenser(): T.BufferGeometry {
  const b = new KitBuilder()
  // Precast concrete equipment pad
  b.box(-0.54, -0.12, -0.54, 0.54, 0.1, 0.54, { side: [0.82, 0.8, 0.77], top: [0.88, 0.86, 0.83], skipBottom: true })
  // Louvered metal condenser body
  b.box(-0.46, 0.1, -0.46, 0.46, 0.92, 0.46, { side: 0.88, sideLow: 0.74, top: 0.96, skipBottom: true })
  // Dark coil grille wrap around middle body
  b.box(-0.475, 0.22, -0.42, 0.475, 0.8, 0.42, { side: 0.32, top: 0.75, skipBottom: true })
  b.box(-0.42, 0.22, -0.475, 0.42, 0.8, 0.475, { side: 0.32, top: 0.75, skipBottom: true })
  // Top fan guard dome + dark fan pit
  b.cyl(0, 0, 0.92, 1.0, 0.34, 0.32, 10, 0.78, 0.18, true, false)
  return b.build()
}

/** Extruded metallic commercial fascia sign cabinet frame: centered x/y, z in [0,1]. */
function buildSignBox(): T.BufferGeometry {
  const b = new KitBuilder()
  // Main aluminum box body
  b.box(-0.5, -0.5, 0, 0.5, 0.5, 0.86, { side: 0.86, top: 0.96, bottom: 0.56, front: 0.25, skipBack: true })
  // Slim projecting front bezel frame around recessed acrylic face (stays proportional on wide signs)
  b.box(-0.506, 0.43, 0.82, 0.506, 0.506, 1.0, { side: 0.92, top: 1.0, bottom: 0.52 })
  b.box(-0.506, -0.506, 0.82, 0.506, -0.43, 1.0, { side: 0.92, top: 0.84, bottom: 0.5 })
  b.box(-0.506, -0.43, 0.82, -0.486, 0.43, 1.0, { side: 0.88 })
  b.box(0.486, -0.43, 0.82, 0.506, 0.43, 1.0, { side: 0.88 })
  return b.build()
}

/** Beveled luminous acrylic panel for sign faces & sconces: centered x/y, z in [0,1]. */
function buildSignGlow(): T.BufferGeometry {
  const b = new KitBuilder()
  b.box(-0.5, -0.5, 0, 0.5, 0.5, 1.0, {
    side: 0.94,
    sideLow: 0.86,
    front: 1.0,
    top: 0.9,
    bottom: 0.84,
    skipBack: true,
  })
  return b.build()
}

/** Projecting pedestrian blade sign bracket + hanging frame: x thickness, y height, z in [0,1]. */
function buildBladeSign(): T.BufferGeometry {
  const b = new KitBuilder()
  // Wall mounting plate
  b.box(-0.5, -0.48, 0, 0.5, 0.48, 0.08, { side: 0.72, skipBack: true })
  // Upper cantilever bracket bar + decorative tip finial
  b.box(-0.22, 0.36, 0.06, 0.22, 0.48, 1.0, { side: 0.84, top: 0.95 })
  // Lower stay bar
  b.box(-0.18, -0.44, 0.06, 0.18, -0.34, 0.88, { side: 0.78 })
  // Suspended double-sided sign housing
  b.box(-0.42, -0.34, 0.18, 0.42, 0.36, 0.94, { side: 0.92, top: 0.96, bottom: 0.55 })
  return b.build()
}

/** Architectural coach lantern / commercial wall-pack sconce housing: z in [0,1]. */
function buildWallSconce(): T.BufferGeometry {
  const b = new KitBuilder()
  // Backplate
  b.box(-0.36, -0.46, 0, 0.36, 0.46, 0.14, { side: 0.78, skipBack: true })
  // Hooded metal cap projecting outward over diffuser
  b.box(-0.5, 0.18, 0.1, 0.5, 0.5, 1.0, { side: 0.9, top: 1.0, bottom: 0.45 })
  // Lower base bracket
  b.box(-0.38, -0.5, 0.1, 0.38, -0.34, 0.86, { side: 0.76, bottom: 0.48 })
  return b.build()
}

/** Beveled concrete street curb & gutter lip: x length [-0.5,0.5], y [0,1], z [-0.5,0.5] (+Z = road). */
function buildCurbSegment(): T.BufferGeometry {
  const b = new KitBuilder()
  // Deep footing skirt down to y=-0.38 so sloped streets never show floating seams
  const yBase = -0.38
  // Road-facing battered curb face (+Z slopes back slightly from 0.5 at base to 0.34 at top)
  b.quad([-0.5, yBase, 0.5], [0.5, yBase, 0.5], [0.5, 1.0, 0.32], [-0.5, 1.0, 0.32], 0.76, 0.94)
  // Top concrete curb crown
  b.quad([-0.5, 1.0, 0.32], [0.5, 1.0, 0.32], [0.5, 1.0, -0.5], [-0.5, 1.0, -0.5], 1.0)
  // Sidewalk-facing back edge
  b.quad([0.5, yBase, -0.5], [-0.5, yBase, -0.5], [-0.5, 1.0, -0.5], [0.5, 1.0, -0.5], 0.72, 0.86)
  // End caps
  b.quad([0.5, yBase, 0.5], [0.5, yBase, -0.5], [0.5, 1.0, -0.5], [0.5, 1.0, 0.32], 0.78, 0.9)
  b.quad([-0.5, yBase, -0.5], [-0.5, yBase, 0.5], [-0.5, 1.0, 0.32], [-0.5, 1.0, -0.5], 0.78, 0.9)
  return b.build()
}

/** Precast trapezoidal concrete parking wheel stop: base y=0, top y=1. */
function buildWheelStop(): T.BufferGeometry {
  const b = new KitBuilder()
  const y0 = -0.1
  // Front & back sloped faces
  b.quad([-0.5, y0, 0.5], [0.5, y0, 0.5], [0.46, 1.0, 0.28], [-0.46, 1.0, 0.28], 0.74, 0.94)
  b.quad([0.5, y0, -0.5], [-0.5, y0, -0.5], [-0.46, 1.0, -0.28], [0.46, 1.0, -0.28], 0.74, 0.94)
  // Top flat face
  b.quad([-0.46, 1.0, 0.28], [0.46, 1.0, 0.28], [0.46, 1.0, -0.28], [-0.46, 1.0, -0.28], 1.0)
  // Tapered end faces
  b.quad([0.5, y0, 0.5], [0.5, y0, -0.5], [0.46, 1.0, -0.28], [0.46, 1.0, 0.28], 0.8)
  b.quad([-0.5, y0, -0.5], [-0.5, y0, 0.5], [-0.46, 1.0, 0.28], [-0.46, 1.0, -0.28], 0.8)
  return b.build()
}

/** Domed steel pipe safety bollard with reflective top sleeve: base y=0, top y=1. */
function buildBollard(): T.BufferGeometry {
  const b = new KitBuilder()
  b.cyl(0, 0, -0.1, 0.08, 0.5, 0.48, 6, 0.55, 0.65, true, false)
  b.cyl(0, 0, 0.08, 0.76, 0.38, 0.38, 6, 0.86, 0.9, false, false)
  b.cyl(0, 0, 0.76, 0.89, 0.395, 0.395, 6, 1.0, 1.0, false, false)
  b.cyl(0, 0, 0.89, 1.0, 0.38, 0.14, 6, 0.9, 0.98, true, false)
  return b.build()
}

/** Cast-iron Bay Area fire hydrant with bonnet, side nozzles & flange: base y=0, top y=1. */
function buildHydrant(): T.BufferGeometry {
  const b = new KitBuilder()
  b.cyl(0, 0, -0.12, 0.1, 0.46, 0.42, 6, 0.66, 0.76, true, false)
  b.cyl(0, 0, 0.1, 0.74, 0.33, 0.3, 6, 0.92, 0.96, false, false)
  b.cyl(0, 0, 0.72, 0.79, 0.37, 0.37, 6, 0.86, 0.94, true, false)
  b.cyl(0, 0, 0.79, 0.93, 0.3, 0.14, 6, 0.94, 1.0, true, false)
  b.cyl(0, 0, 0.93, 1.0, 0.1, 0.09, 6, 0.84, 0.96, true, false)
  b.box(-0.48, 0.44, -0.11, 0.48, 0.64, 0.11, { side: 0.82, top: 0.92 })
  b.box(-0.14, 0.38, 0.24, 0.14, 0.64, 0.48, { side: 0.86, top: 0.94 })
  return b.build()
}

/** Pad-mounted PG&E utility transformer / telecom cabinet: base y=0, top y=1. */
function buildUtilityBox(): T.BufferGeometry {
  const b = new KitBuilder()
  // Concrete plinth pad
  b.box(-0.53, -0.18, -0.53, 0.53, 0.14, 0.53, { side: [0.8, 0.79, 0.76], top: [0.88, 0.87, 0.84], skipBottom: true })
  // Main cabinet body
  b.box(-0.48, 0.14, -0.48, 0.48, 0.93, 0.48, { side: 0.94, sideLow: 0.78, top: 0.98, skipBottom: true })
  // Front door reveal seam + latch recess
  b.box(-0.015, 0.18, 0.475, 0.015, 0.89, 0.495, { side: 0.35 })
  b.box(0.06, 0.5, 0.475, 0.16, 0.64, 0.5, { side: 0.42 })
  // Side cooling louver panel
  b.box(0.475, 0.34, -0.26, 0.495, 0.76, 0.26, { side: 0.42 })
  // Overhanging sloped rain cap
  b.box(-0.51, 0.92, -0.51, 0.51, 1.0, 0.51, { side: 0.84, top: 1.0, bottom: 0.5 })
  return b.build()
}

/** Suburban curbside post-mounted mailbox: base y=0, top y=1, front at +Z. */
function buildMailbox(): T.BufferGeometry {
  const b = new KitBuilder()
  // Support post
  b.box(-0.12, -0.18, -0.1, 0.12, 0.78, 0.1, { side: 0.52, sideLow: 0.42, skipBottom: true })
  // Mounting cross-plank
  b.box(-0.24, 0.74, -0.36, 0.24, 0.79, 0.36, { side: 0.62 })
  // Arched mailbox body (lower walls + chamfered top)
  b.box(-0.26, 0.79, -0.46, 0.26, 0.93, 0.46, { side: 0.94, front: 0.82, skipBottom: true })
  b.quad([-0.26, 0.93, 0.46], [0.26, 0.93, 0.46], [0.16, 1.0, 0.46], [-0.16, 1.0, 0.46], 0.86)
  b.quad([0.26, 0.93, -0.46], [-0.26, 0.93, -0.46], [-0.16, 1.0, -0.46], [0.16, 1.0, -0.46], 0.86)
  b.quad([0.26, 0.93, 0.46], [0.26, 0.93, -0.46], [0.16, 1.0, -0.46], [0.16, 1.0, 0.46], 0.95)
  b.quad([-0.26, 0.93, -0.46], [-0.26, 0.93, 0.46], [-0.16, 1.0, 0.46], [-0.16, 1.0, -0.46], 0.95)
  b.quad([-0.16, 1.0, 0.46], [0.16, 1.0, 0.46], [0.16, 1.0, -0.46], [-0.16, 1.0, -0.46], 1.0)
  // Small red flag tab on right side
  b.box(0.26, 0.84, 0.14, 0.31, 0.96, 0.24, { side: [0.95, 0.28, 0.22] })
  return b.build()
}

/** Commercial sidewalk litter receptacle / slatted waste bin: base y=0, top y=1. */
function buildTrashBin(): T.BufferGeometry {
  const b = new KitBuilder()
  b.cyl(0, 0, -0.1, 0.1, 0.38, 0.42, 6, 0.52, 0.62, false, false)
  b.cyl(0, 0, 0.1, 0.72, 0.45, 0.48, 6, 0.9, 0.92, true, false)
  b.cyl(0, 0, 0.72, 0.86, 0.36, 0.36, 6, 0.2, 0.2, false, false)
  b.cyl(0, 0, 0.84, 0.92, 0.5, 0.48, 6, 0.88, 0.96, false, true)
  b.cyl(0, 0, 0.92, 1.0, 0.48, 0.18, 6, 0.94, 1.0, true, false)
  return b.build()
}

/** Vertical architectural rain downspout with collector head, straps & elbow: y in [0,1], z in [0,1]. */
function buildDownspout(): T.BufferGeometry {
  const b = new KitBuilder()
  // Compact top rain collector scupper head (stays well-proportioned on tall commercial walls)
  b.box(-0.46, 0.955, 0, 0.46, 1.0, 0.96, { side: 0.9, top: 0.96, bottom: 0.56, skipBack: true })
  // Main fluted vertical leader pipe
  b.box(-0.26, 0.045, 0.12, 0.26, 0.955, 0.68, { side: 0.94, sideLow: 0.82 })
  // 3 horizontal wall mounting straps
  for (const y of [0.24, 0.52, 0.78]) {
    b.box(-0.36, y - 0.006, 0, 0.36, y + 0.006, 0.74, { side: 0.68, skipBack: true })
  }
  // Compact bottom kick-out splash elbow
  b.box(-0.28, -0.02, 0.12, 0.28, 0.055, 0.96, { side: 0.84, top: 0.92 })
  return b.build()
}

/** Architectural precast concrete / terracotta storefront & porch planter box: base y=0, top y=1. */
function buildPlanterBox(): T.BufferGeometry {
  const b = new KitBuilder()
  // Grounded base plinth (sunk slightly below grade for sloped sidewalks)
  b.box(-0.44, -0.18, -0.44, 0.44, 0.14, 0.44, { side: 0.74, skipBottom: true })
  // Main planter walls
  b.box(-0.48, 0.14, -0.48, 0.48, 0.86, 0.48, { side: 0.94, sideLow: 0.82, skipBottom: true })
  // Thick projecting chamfered top rim collar (4 rim rails framing recessed dark mulch bed)
  b.box(-0.52, 0.86, 0.36, 0.52, 1.0, 0.52, { side: 0.92, top: 1.0, bottom: 0.6 })
  b.box(-0.52, 0.86, -0.52, 0.52, 1.0, -0.36, { side: 0.92, top: 1.0, bottom: 0.6 })
  b.box(-0.52, 0.86, -0.36, -0.36, 1.0, 0.36, { side: 0.92, top: 1.0, bottom: 0.6 })
  b.box(0.36, 0.86, -0.36, 0.52, 1.0, 0.36, { side: 0.92, top: 1.0, bottom: 0.6 })
  // Recessed dark organic mulch/soil bed
  b.quad([-0.38, 0.88, 0.38], [0.38, 0.88, 0.38], [0.38, 0.88, -0.38], [-0.38, 0.88, -0.38], [0.32, 0.27, 0.22])
  return b.build()
}

/** Architectural louvered gable attic vent: centered x/y, z in [0,1]. */
function buildGableVent(): T.BufferGeometry {
  const b = new KitBuilder()
  // Outer trim frame
  b.box(-0.5, -0.5, 0, 0.5, 0.5, 0.72, { side: 0.94, front: 0.22, skipBack: true })
  // Raised border casing rails
  b.box(-0.52, 0.36, 0.65, 0.52, 0.52, 1.0, { side: 0.96, top: 1.0 })
  b.box(-0.52, -0.52, 0.65, 0.52, -0.36, 1.0, { side: 0.96, bottom: 0.58 })
  b.box(-0.52, -0.36, 0.65, -0.36, 0.36, 1.0, { side: 0.92 })
  b.box(0.36, -0.36, 0.65, 0.52, 0.36, 1.0, { side: 0.92 })
  // Recessed horizontal louver blades
  for (const y of [-0.22, 0, 0.22]) {
    b.box(-0.36, y - 0.04, 0.6, 0.36, y + 0.04, 0.92, { side: 0.76, bottom: 0.35 })
  }
  return b.build()
}

/** Slatted California transit / street bench: base y=0, top y=1, seat faces +Z. */
function buildBench(): T.BufferGeometry {
  const b = new KitBuilder()
  const frameSide: [number, number, number] = [0.24, 0.26, 0.3]
  const frameTop: [number, number, number] = [0.3, 0.32, 0.36]
  const frameLow: [number, number, number] = [0.18, 0.2, 0.24]
  // Twin cast-iron / dark-steel end leg & armrest frames (sunk below y=0 for sloped verges)
  for (const sx of [-0.43, 0.43]) {
    b.box(sx - 0.032, -0.1, -0.34, sx + 0.032, 0.48, 0.42, {
      side: frameSide,
      sideLow: frameLow,
      top: frameTop,
      skipBottom: true,
    })
    b.box(sx - 0.032, 0.48, -0.46, sx + 0.032, 0.96, -0.33, {
      side: frameSide,
      sideLow: frameLow,
      top: frameTop,
      skipBottom: true,
    })
    b.box(sx - 0.038, 0.65, -0.35, sx + 0.038, 0.73, 0.36, {
      side: frameSide,
      sideLow: frameLow,
      top: frameTop,
      bottom: frameLow,
    })
  }
  // 3 horizontal seat slats (multiply with instanceColor for redwood/cedar/slate finishes)
  for (const [z0, z1, tint] of [
    [-0.24, -0.04, 0.92],
    [0.01, 0.21, 0.96],
    [0.26, 0.46, 0.99],
  ] as const) {
    b.box(-0.49, 0.46, z0, 0.49, 0.54, z1, {
      side: tint * 0.92,
      sideLow: tint * 0.78,
      top: tint,
      skipBottom: true,
    })
  }
  // 2 horizontal backrest slats facing +Z
  for (const [y0, y1, z0, z1, tint] of [
    [0.62, 0.77, -0.39, -0.31, 0.93],
    [0.82, 0.98, -0.43, -0.35, 0.98],
  ] as const) {
    b.box(-0.49, y0, z0, 0.49, y1, z1, {
      side: tint * 0.9,
      sideLow: tint * 0.78,
      front: tint,
      back: tint * 0.84,
      top: tint,
      bottom: tint * 0.55,
    })
  }
  return b.build()
}

/** 3-loop California inverted-U commercial steel bike rack: base y=0, top y=1. */
function buildBikeRack(): T.BufferGeometry {
  const b = new KitBuilder()
  // Twin bolted longitudinal steel base rails (sunk slightly below grade)
  for (const sz of [-0.38, 0.38]) {
    b.box(-0.49, -0.08, sz - 0.08, 0.49, 0.07, sz + 0.08, {
      side: 0.72,
      sideLow: 0.58,
      top: 0.82,
      skipBottom: true,
    })
  }
  // 3 inverted-U tubular steel hoops along X (uprights meet base rail & top bar cleanly without coplanar overlap)
  for (const hx of [-0.36, 0, 0.36]) {
    b.box(hx - 0.042, 0.07, -0.41, hx + 0.042, 0.88, -0.31, {
      side: 0.92,
      sideLow: 0.78,
      top: 0.98,
      skipBottom: true,
    })
    b.box(hx - 0.042, 0.07, 0.31, hx + 0.042, 0.88, 0.41, {
      side: 0.92,
      sideLow: 0.78,
      top: 0.98,
      skipBottom: true,
    })
    b.box(hx - 0.044, 0.88, -0.41, hx + 0.044, 1.0, 0.41, {
      side: 0.94,
      sideLow: 0.84,
      top: 1.0,
      bottom: 0.54,
    })
  }
  return b.build()
}

/** Dual-bay California sidewalk newspaper / publication dispenser rack: base y=0, front +Z. */
function buildNewsRack(): T.BufferGeometry {
  const b = new KitBuilder()
  const darkBase: [number, number, number] = [0.16, 0.17, 0.2]
  const darkLow: [number, number, number] = [0.12, 0.13, 0.15]
  const darkTop: [number, number, number] = [0.22, 0.23, 0.27]
  const bezelCol: [number, number, number] = [0.1, 0.11, 0.13]
  const windowFront: [number, number, number] = [1.0, 1.0, 0.98]
  const windowLow: [number, number, number] = [0.94, 0.94, 0.92]
  const windowSide: [number, number, number] = [0.88, 0.88, 0.86]
  const handleFront: [number, number, number] = [0.95, 0.96, 0.99]
  const handleLow: [number, number, number] = [0.82, 0.84, 0.88]
  // Concrete/steel bolted curb plinth (10 tris)
  b.box(-0.5, -0.1, -0.44, 0.5, 0.09, 0.44, {
    side: darkBase,
    sideLow: darkLow,
    top: darkTop,
    skipBottom: true,
  })
  // Twin side-by-side dispenser bays (64 tris each -> 138 tris total, <= 140)
  for (const [cx, tint] of [
    [-0.255, [0.4, 0.4, 0.42] as [number, number, number]],
    [0.255, [0.29, 0.33, 0.37] as [number, number, number]],
  ] as const) {
    // Steel pedestal riser
    b.box(cx - 0.14, 0.09, -0.28, cx + 0.14, 0.33, 0.28, {
      side: darkBase,
      sideLow: darkLow,
      top: darkTop,
      skipBottom: true,
    })
    // Main sheet-metal dispenser cabinet (mid-dark vertex tint so bright front window & handle pop clearly)
    b.box(cx - 0.22, 0.33, -0.42, cx + 0.22, 0.93, 0.42, {
      side: [tint[0] * 0.92, tint[1] * 0.92, tint[2] * 0.92],
      sideLow: [tint[0] * 0.76, tint[1] * 0.76, tint[2] * 0.76],
      front: tint,
      top: [tint[0] * 1.05, tint[1] * 1.05, tint[2] * 1.05],
      bottom: [tint[0] * 0.5, tint[1] * 0.5, tint[2] * 0.5],
    })
    // Overhanging rain-shedding lid hood (starts cleanly at y = 0.93)
    b.box(cx - 0.235, 0.93, -0.45, cx + 0.235, 1.0, 0.46, {
      side: [tint[0] * 0.88, tint[1] * 0.88, tint[2] * 0.88],
      sideLow: [tint[0] * 0.74, tint[1] * 0.74, tint[2] * 0.74],
      front: [tint[0] * 0.96, tint[1] * 0.96, tint[2] * 0.96],
      top: [tint[0] * 1.08, tint[1] * 1.08, tint[2] * 1.08],
      bottom: [tint[0] * 0.46, tint[1] * 0.46, tint[2] * 0.46],
    })
    // Dark rubber gasket bezel framing the paper display window (+Z)
    b.box(cx - 0.175, 0.5, 0.42, cx + 0.175, 0.86, 0.448, {
      side: bezelCol,
      sideLow: [0.07, 0.08, 0.1],
      front: bezelCol,
      top: [0.15, 0.16, 0.19],
      bottom: [0.06, 0.07, 0.08],
      skipBack: true,
    })
    // Bright glazed newsprint display window pane proud of dark bezel (+Z)
    b.box(cx - 0.142, 0.535, 0.448, cx + 0.142, 0.825, 0.472, {
      side: windowSide,
      sideLow: windowLow,
      front: windowFront,
      top: windowFront,
      bottom: [0.76, 0.76, 0.74],
      skipBack: true,
    })
    // Crisp metallic pull handle / coin-latch bar below window (+Z)
    b.box(cx - 0.125, 0.4, 0.42, cx + 0.125, 0.455, 0.482, {
      side: handleLow,
      sideLow: handleLow,
      front: handleFront,
      top: handleFront,
      bottom: [0.54, 0.56, 0.6],
      skipBack: true,
    })
  }
  return b.build()
}

/** Commercial shopping-center steel shopping-cart corral: base y=0, open mouth +Z, sign mast -Z. */
function buildCartCorral(low = false): T.BufferGeometry {
  const b = new KitBuilder()
  const steel: [number, number, number] = [0.84, 0.86, 0.9]
  const steelLow: [number, number, number] = [0.68, 0.7, 0.74]
  const steelTop: [number, number, number] = [0.94, 0.95, 0.98]
  if (low) {
    // Simplified LOD silhouette (52 tris): twin side bumper rails + rear cross-rail & sign mast/header
    for (const sx of [-0.46, 0.46]) {
      b.box(sx - 0.035, -0.04, -0.49, sx + 0.035, 0.4, 0.49, {
        side: steel,
        sideLow: steelLow,
        top: steelTop,
        skipBottom: true,
      })
    }
    b.box(-0.425, 0.16, -0.482, 0.425, 0.38, -0.438, {
      side: steel,
      sideLow: steelLow,
      top: steelTop,
      skipBottom: true,
    })
    b.box(-0.04, -0.04, -0.49, 0.04, 0.8, -0.43, {
      side: steel,
      sideLow: steelLow,
      top: steelTop,
      skipBottom: true,
    })
    b.box(-0.32, 0.8, -0.5, 0.32, 1.0, -0.42, {
      side: 0.92,
      front: 1.0,
      back: 0.96,
      top: 0.98,
      bottom: 0.56,
    })
    return b.build()
  }
  // Full detail (132 tris): steel tubular perimeter rails, branded bumper bands, sign mast, nested carts
  for (const sx of [-0.46, 0.46]) {
    // Upper galvanized guard rail
    b.box(sx - 0.03, 0.35, -0.49, sx + 0.03, 0.4, 0.49, {
      side: steel,
      sideLow: steelLow,
      top: steelTop,
      bottom: [0.54, 0.56, 0.6],
    })
    // Mid branded retail accent bumper rail (multiplies cleanly with instanceColor)
    b.box(sx - 0.034, 0.18, -0.472, sx + 0.034, 0.27, 0.472, {
      side: 0.94,
      sideLow: 0.82,
      top: 1.0,
      bottom: 0.58,
    })
    // Front & rear upright tubular posts (sunk below grade for sloped lot tolerance)
    for (const sz of [-0.46, 0.46]) {
      b.box(sx - 0.038, -0.06, sz - 0.02, sx + 0.038, 0.42, sz + 0.02, {
        side: steel,
        sideLow: steelLow,
        top: steelTop,
        skipBottom: true,
      })
    }
  }
  // Rear horizontal cross-rail (trimmed to inner post faces & inset in Z inside mast to prevent coplanar overlap)
  b.box(-0.422, 0.34, -0.478, 0.422, 0.39, -0.442, {
    side: steel,
    sideLow: steelLow,
    top: steelTop,
    bottom: [0.54, 0.56, 0.6],
  })
  // Tall center sign mast at rear (-Z)
  b.box(-0.034, -0.06, -0.488, 0.034, 0.8, -0.432, {
    side: steel,
    sideLow: steelLow,
    top: steelTop,
    skipBottom: true,
  })
  // Double-sided overhead retail cart-return header sign
  b.box(-0.32, 0.8, -0.5, 0.32, 1.0, -0.42, {
    side: 0.92,
    sideLow: 0.84,
    front: 1.0,
    back: 0.96,
    top: 0.98,
    bottom: 0.56,
  })
  // Nested shopping-cart stack silhouette tucked cleanly inside bay
  b.box(-0.28, 0.06, -0.38, 0.28, 0.36, 0.14, {
    side: [0.64, 0.67, 0.72],
    sideLow: [0.34, 0.36, 0.42],
    front: [0.7, 0.73, 0.78],
    top: [0.78, 0.81, 0.86],
    skipBottom: true,
  })
  return b.build()
}

/** Screened California CMU masonry & wood-gate dumpster enclosure: base y=0, gates face +Z. */
function buildDumpsterEnclosure(low = false): T.BufferGeometry {
  const b = new KitBuilder()
  const padSide: [number, number, number] = [0.76, 0.75, 0.72]
  const padTop: [number, number, number] = [0.84, 0.83, 0.8]
  const capSide: [number, number, number] = [0.9, 0.89, 0.86]
  const capTop: [number, number, number] = [0.98, 0.97, 0.95]
  // Concrete slab apron pad (sunk below grade for sloped parking corners)
  b.box(-0.5, -0.1, -0.5, 0.5, 0.04, 0.5, {
    side: padSide,
    sideLow: [0.62, 0.61, 0.59],
    top: padTop,
    skipBottom: true,
  })
  if (low) {
    // Simplified LOD silhouette (30 tris)
    b.box(-0.48, 0.04, -0.48, 0.48, 0.94, 0.46, {
      side: 0.92,
      sideLow: 0.78,
      front: [0.5, 0.38, 0.28],
      top: [0.34, 0.38, 0.34],
      skipBottom: true,
    })
    b.box(-0.5, 0.94, -0.5, 0.5, 1.0, 0.48, {
      side: capSide,
      sideLow: [0.78, 0.77, 0.74],
      top: capTop,
      skipBottom: true,
    })
    return b.build()
  }
  // 3-sided CMU masonry screen walls (left, right, rear)
  b.box(-0.48, 0.04, -0.48, -0.37, 0.94, 0.46, { side: 0.93, sideLow: 0.78, top: 0.96, skipBottom: true })
  b.box(0.37, 0.04, -0.48, 0.48, 0.94, 0.46, { side: 0.93, sideLow: 0.78, top: 0.96, skipBottom: true })
  b.box(-0.37, 0.04, -0.48, 0.37, 0.94, -0.38, { side: 0.93, sideLow: 0.78, top: 0.96, skipBottom: true })
  // Projecting precast concrete coping cap along top of the 3 walls
  b.box(-0.5, 0.94, -0.5, -0.35, 1.0, 0.48, { side: capSide, sideLow: [0.8, 0.79, 0.76], top: capTop, skipBottom: true })
  b.box(0.35, 0.94, -0.5, 0.5, 1.0, 0.48, { side: capSide, sideLow: [0.8, 0.79, 0.76], top: capTop, skipBottom: true })
  b.box(-0.35, 0.94, -0.5, 0.35, 1.0, -0.36, { side: capSide, sideLow: [0.8, 0.79, 0.76], top: capTop, skipBottom: true })
  // Twin recessed cedar/redwood slatted front service gates (+Z) with center seam reveal
  const woodFront: [number, number, number] = [0.54, 0.4, 0.29]
  const woodSide: [number, number, number] = [0.46, 0.34, 0.25]
  const woodLow: [number, number, number] = [0.36, 0.26, 0.19]
  const woodTop: [number, number, number] = [0.58, 0.44, 0.32]
  b.box(-0.36, 0.08, 0.39, -0.015, 0.89, 0.44, {
    side: woodSide,
    sideLow: woodLow,
    front: woodFront,
    back: woodSide,
    top: woodTop,
    skipBottom: true,
  })
  b.box(0.015, 0.08, 0.39, 0.36, 0.89, 0.44, {
    side: woodSide,
    sideLow: woodLow,
    front: woodFront,
    back: woodSide,
    top: woodTop,
    skipBottom: true,
  })
  // Dark commercial steel bin silhouette seated inside the masonry enclosure
  b.box(-0.3, 0.06, -0.3, 0.3, 0.76, 0.28, {
    side: [0.24, 0.36, 0.29],
    sideLow: [0.16, 0.24, 0.2],
    top: [0.16, 0.18, 0.21],
    skipBottom: true,
  })
  return b.build()
}

/**
 * Wooden PG&E utility distribution pole with crossarm, 3 ceramic pin insulators,
 * and lower telecom bracket. Height normalized to y in [0, 1] (scaled to ~9.0m).
 * Local +Z faces toward the road so crossarm & transformer clear sidewalks.
 * Wire anchor points at h=9.0m: top [-0.82, 0, +0.82] y=8.38m (z=0.145), telecom y=6.72m (z=0.165).
 */
function buildUtilityPole(low = false): T.BufferGeometry {
  const b = new KitBuilder()
  const wood: [number, number, number] = [0.46, 0.34, 0.24]
  const woodTop: [number, number, number] = [0.54, 0.42, 0.30]
  const woodArm: [number, number, number] = [0.42, 0.31, 0.22]
  const steel: [number, number, number] = [0.60, 0.63, 0.67]
  const insulator: [number, number, number] = [0.52, 0.64, 0.68]

  // Tapered creosote wood shaft sunk slightly below grade for sloped verges
  b.cyl(0, 0, -0.04, 1.0, 0.145, 0.105, low ? 5 : 6, wood, woodTop, true, false)

  // Upper wooden crossarm mounted cleanly on road-facing (+Z) side of pole
  b.box(-1.02, 0.904, 0.108, 1.02, 0.922, 0.188, {
    side: woodArm,
    sideLow: [0.32, 0.23, 0.16],
    top: woodTop,
    bottom: [0.24, 0.17, 0.12],
  })

  // Lower telecom messenger clamp bracket
  b.box(-0.15, 0.739, 0.122, 0.15, 0.754, 0.205, {
    side: steel,
    sideLow: [0.42, 0.45, 0.49],
    top: [0.72, 0.75, 0.78],
    bottom: [0.34, 0.36, 0.40],
  })

  if (!low) {
    // 3 ceramic pin insulators sitting flush on crossarm top (wire connects at y=0.931 -> 8.38m)
    for (const px of [-0.82, 0, 0.82]) {
      b.cyl(px, 0.145, 0.922, 0.946, 0.046, 0.028, 6, insulator, [0.70, 0.80, 0.84], true, false)
    }
    // Crossarm center mounting saddle bracket on rear/sides of shaft
    b.box(-0.14, 0.904, -0.14, 0.14, 0.922, -0.106, {
      side: steel,
      sideLow: [0.44, 0.47, 0.52],
      top: [0.72, 0.75, 0.78],
      bottom: [0.34, 0.36, 0.40],
    })
  }
  return b.build()
}

/**
 * Pole-mounted PG&E oil-cooled cylindrical steel distribution transformer.
 * Local coordinates in meters relative to pole center (mounted road-side +Z).
 */
function buildPoleTransformer(): T.BufferGeometry {
  const b = new KitBuilder()
  const tank: [number, number, number] = [0.68, 0.72, 0.75]
  const lid: [number, number, number] = [0.76, 0.80, 0.83]
  const bush: [number, number, number] = [0.42, 0.36, 0.32]
  // Steel mounting hanger bracket tucked between pole shaft (z=0.11) and tank (z=0.18)
  b.box(-0.09, 0.58, 0.115, 0.09, 0.78, 0.18, {
    side: [0.42, 0.45, 0.49],
    sideLow: [0.30, 0.32, 0.35],
    top: lid,
    bottom: [0.24, 0.26, 0.29],
  })
  // Main oil-cooled cylindrical drum (8-sided, capped top & bottom for upward sightlines)
  b.cyl(0, 0.40, 0.0, 0.92, 0.22, 0.22, 8, tank, lid, true, true)
  // High-voltage ceramic bushing on top of drum
  b.cyl(0, 0.40, 0.92, 1.16, 0.055, 0.032, 6, bush, [0.56, 0.50, 0.46], true, false)
  return b.build()
}

/**
 * Flush curb-gutter cast-iron storm-drain grate.
 * x runs along curb [-0.5, 0.5], z runs across gutter [-0.5, 0.5].
 */
function buildDrainGrate(): T.BufferGeometry {
  const b = new KitBuilder()
  const sump: [number, number, number] = [0.05, 0.055, 0.065]
  const iron: [number, number, number] = [0.32, 0.34, 0.36]
  const ironEdge: [number, number, number] = [0.22, 0.23, 0.25]
  // Recessed dark sump floor inside grate opening (y=0.004)
  b.quad([-0.44, 0.004, 0.42], [0.44, 0.004, 0.42], [0.44, 0.004, -0.42], [-0.44, 0.004, -0.42], sump)
  // Outer bevelled perimeter skirt down into asphalt (y=-0.015 to 0.020)
  b.quad([-0.5, -0.015, 0.5], [0.5, -0.015, 0.5], [0.5, 0.020, 0.5], [-0.5, 0.020, 0.5], ironEdge)
  b.quad([0.5, -0.015, -0.5], [-0.5, -0.015, -0.5], [-0.5, 0.020, -0.5], [0.5, 0.020, -0.5], ironEdge)
  b.quad([0.5, -0.015, 0.5], [0.5, -0.015, -0.5], [0.5, 0.020, -0.5], [0.5, 0.020, 0.5], ironEdge)
  b.quad([-0.5, -0.015, -0.5], [-0.5, -0.015, 0.5], [-0.5, 0.020, 0.5], [-0.5, 0.020, -0.5], ironEdge)
  // 4 outer iron frame strips (non-overlapping top quads at y=0.020)
  b.quad([-0.5, 0.020, 0.5], [0.5, 0.020, 0.5], [0.5, 0.020, 0.42], [-0.5, 0.020, 0.42], iron)
  b.quad([-0.5, 0.020, -0.42], [0.5, 0.020, -0.42], [0.5, 0.020, -0.5], [-0.5, 0.020, -0.5], iron)
  b.quad([-0.5, 0.020, 0.42], [-0.44, 0.020, 0.42], [-0.44, 0.020, -0.42], [-0.5, 0.020, -0.42], iron)
  b.quad([0.44, 0.020, 0.42], [0.5, 0.020, 0.42], [0.5, 0.020, -0.42], [0.44, 0.020, -0.42], iron)
  // 5 transverse cast-iron grate bars spanning cleanly inside the frame at y=0.022
  for (const bx of [-0.32, -0.16, 0.0, 0.16, 0.32]) {
    b.quad([bx - 0.036, 0.022, 0.415], [bx + 0.036, 0.022, 0.415], [bx + 0.036, 0.022, -0.415], [bx - 0.036, 0.022, -0.415], iron)
  }
  return b.build()
}

/**
 * Circular cast-iron municipal utility manhole cover set flush in travel lanes.
 * Unit diameter (scaled ~0.78m), subtle raised tread boss for crisp road shadow/specular.
 */
function buildManholeCover(): T.BufferGeometry {
  const b = new KitBuilder()
  const rim: [number, number, number] = [0.24, 0.25, 0.27]
  const lid: [number, number, number] = [0.34, 0.35, 0.38]
  // Beveled 8-sided cast-iron collar & cover disc sunk slightly into pavement
  b.cyl(0, 0, -0.016, 0.016, 0.52, 0.48, 8, rim, lid, true, false)
  // Subtle raised central embossed bar (non-overlapping top plane at y=0.024)
  b.box(-0.22, 0.016, -0.06, 0.22, 0.024, 0.06, {
    side: [0.28, 0.29, 0.32],
    top: [0.42, 0.43, 0.46],
    skipBottom: true,
  })
  return b.build()
}

/**
 * Beveled raised California Botts'-dot / cat's-eye pavement reflector stud (10 tris,
 * outward-wound indexed frustum, bottom skipped). Local +Z / -Z are the sloped
 * retro-reflective lens faces; local X spans across the lane line.
 */
function buildRoadMarker(): T.BufferGeometry {
  const b = new KitBuilder()
  const hx0 = 0.082
  const hz0 = 0.068
  const hx1 = 0.054
  const hz1 = 0.032
  const y0 = -0.008
  const y1 = 0.026
  const topCol: [number, number, number] = [0.88, 0.88, 0.88]
  const lensCol: [number, number, number] = [1.0, 1.0, 1.0]
  const sideCol: [number, number, number] = [0.74, 0.74, 0.74]

  // +Z sloped retro-reflective lens face
  b.quad([-hx0, y0, hz0], [hx0, y0, hz0], [hx1, y1, hz1], [-hx1, y1, hz1], lensCol)
  // -Z sloped retro-reflective lens face
  b.quad([hx0, y0, -hz0], [-hx0, y0, -hz0], [-hx1, y1, -hz1], [hx1, y1, -hz1], lensCol)
  // +X beveled side cheek
  b.quad([hx0, y0, hz0], [hx0, y0, -hz0], [hx1, y1, -hz1], [hx1, y1, hz1], sideCol)
  // -X beveled side cheek
  b.quad([-hx0, y0, -hz0], [-hx0, y0, hz0], [-hx1, y1, hz1], [-hx1, y1, -hz1], sideCol)
  // +Y ceramic top crown
  b.quad([-hx1, y1, hz1], [hx1, y1, hz1], [hx1, y1, -hz1], [-hx1, y1, -hz1], topCol)
  return b.build()
}

// ---------------------------------------------------------------------------
// Shared Material & Registration Singleton
// ---------------------------------------------------------------------------

interface KitAssets {
  archMat: T.MeshStandardMaterial
  metalMat: T.MeshStandardMaterial
  awningMat: T.MeshStandardMaterial
  signGlowMat: T.MeshStandardMaterial
  reflectorMat: T.MeshStandardMaterial
  geos: Record<string, { geo: T.BufferGeometry; lowGeo?: T.BufferGeometry }>
}

let cachedAssets: KitAssets | undefined

function getKitAssets(): KitAssets {
  if (cachedAssets) return cachedAssets
  cachedAssets = {
    archMat: createArchitecturalMaterial({ vertexColors: true, side: T.FrontSide }),
    metalMat: createMetalKitMaterial(),
    awningMat: createAwningMaterial(),
    signGlowMat: createSignGlowMaterial(),
    reflectorMat: createRoadReflectorMaterial(),
    geos: {
      [KIT_PARTS.awningSlope]: { geo: buildAwningSlope(false), lowGeo: buildAwningSlope(true) },
      [KIT_PARTS.canopyBlade]: { geo: buildCanopyBlade(false), lowGeo: buildCanopyBlade(true) },
      [KIT_PARTS.hvacRtu]: { geo: buildHvacRtu(false), lowGeo: buildHvacRtu(true) },
      [KIT_PARTS.roofVent]: { geo: buildRoofVent() },
      [KIT_PARTS.acCondenser]: { geo: buildAcCondenser() },
      [KIT_PARTS.signBox]: { geo: buildSignBox() },
      [KIT_PARTS.signGlow]: { geo: buildSignGlow() },
      [KIT_PARTS.bladeSign]: { geo: buildBladeSign() },
      [KIT_PARTS.wallSconce]: { geo: buildWallSconce() },
      [KIT_PARTS.curbSegment]: { geo: buildCurbSegment() },
      [KIT_PARTS.wheelStop]: { geo: buildWheelStop() },
      [KIT_PARTS.bollard]: { geo: buildBollard() },
      [KIT_PARTS.hydrant]: { geo: buildHydrant() },
      [KIT_PARTS.utilityBox]: { geo: buildUtilityBox() },
      [KIT_PARTS.mailbox]: { geo: buildMailbox() },
      [KIT_PARTS.trashBin]: { geo: buildTrashBin() },
      [KIT_PARTS.downspout]: { geo: buildDownspout() },
      [KIT_PARTS.planterBox]: { geo: buildPlanterBox() },
      [KIT_PARTS.gableVent]: { geo: buildGableVent() },
      [EXTRA_KIT_PARTS.bench]: { geo: buildBench() },
      [EXTRA_KIT_PARTS.bikeRack]: { geo: buildBikeRack() },
      [EXTRA_KIT_PARTS.newsRack]: { geo: buildNewsRack() },
      [EXTRA_KIT_PARTS.cartCorral]: { geo: buildCartCorral(false), lowGeo: buildCartCorral(true) },
      [EXTRA_KIT_PARTS.dumpsterEnclosure]: {
        geo: buildDumpsterEnclosure(false),
        lowGeo: buildDumpsterEnclosure(true),
      },
      [EXTRA_KIT_PARTS.utilityPole]: {
        geo: buildUtilityPole(false),
        lowGeo: buildUtilityPole(true),
      },
      [EXTRA_KIT_PARTS.poleTransformer]: { geo: buildPoleTransformer() },
      [EXTRA_KIT_PARTS.drainGrate]: { geo: buildDrainGrate() },
      [EXTRA_KIT_PARTS.manholeCover]: { geo: buildManholeCover() },
      [EXTRA_KIT_PARTS.roadMarker]: { geo: buildRoadMarker() },
    },
  }
  return cachedAssets
}

/**
 * Idempotently registers every shared architectural micro-prop kit part,
 * material, shadow policy, and distance LOD contract onto a Batches instance.
 */
export function registerMicroPropKit(batch: Batches): void {
  if (
    batch.parts.has(KIT_PARTS.hvacRtu) &&
    batch.parts.has(EXTRA_KIT_PARTS.bench) &&
    batch.parts.has(EXTRA_KIT_PARTS.utilityPole) &&
    batch.parts.has(EXTRA_KIT_PARTS.roadMarker)
  ) {
    return
  }
  const { archMat, metalMat, awningMat, signGlowMat, reflectorMat, geos } = getKitAssets()

  batch.registerPart(KIT_PARTS.awningSlope, {
    geo: geos[KIT_PARTS.awningSlope].geo,
    lowGeo: geos[KIT_PARTS.awningSlope].lowGeo,
    mat: awningMat,
    lodDistance: 150,
    cullDistance: 340,
    mobileCullDistance: 230,
    castShadow: true,
    receiveShadow: true,
    tier: 'detail',
  })

  batch.registerPart(KIT_PARTS.canopyBlade, {
    geo: geos[KIT_PARTS.canopyBlade].geo,
    lowGeo: geos[KIT_PARTS.canopyBlade].lowGeo,
    mat: metalMat,
    lodDistance: 155,
    cullDistance: 350,
    mobileCullDistance: 240,
    castShadow: true,
    receiveShadow: true,
    tier: 'detail',
  })

  batch.registerPart(KIT_PARTS.hvacRtu, {
    geo: geos[KIT_PARTS.hvacRtu].geo,
    lowGeo: geos[KIT_PARTS.hvacRtu].lowGeo,
    mat: metalMat,
    lodDistance: 150,
    cullDistance: 330,
    mobileCullDistance: 220,
    castShadow: true,
    receiveShadow: true,
    tier: 'detail',
  })

  batch.registerPart(KIT_PARTS.roofVent, {
    geo: geos[KIT_PARTS.roofVent].geo,
    mat: metalMat,
    cullDistance: 140,
    mobileCullDistance: 95,
    castShadow: false,
    receiveShadow: true,
    tier: 'micro',
  })

  batch.registerPart(KIT_PARTS.acCondenser, {
    geo: geos[KIT_PARTS.acCondenser].geo,
    mat: metalMat,
    cullDistance: 125,
    mobileCullDistance: 85,
    castShadow: true,
    receiveShadow: true,
    tier: 'micro',
  })

  batch.registerPart(KIT_PARTS.signBox, {
    geo: geos[KIT_PARTS.signBox].geo,
    mat: metalMat,
    cullDistance: 330,
    mobileCullDistance: 220,
    castShadow: true,
    receiveShadow: true,
    tier: 'detail',
  })

  batch.registerPart(KIT_PARTS.signGlow, {
    geo: geos[KIT_PARTS.signGlow].geo,
    mat: signGlowMat,
    cullDistance: 330,
    mobileCullDistance: 220,
    castShadow: false,
    receiveShadow: false,
    tier: 'detail',
  })

  batch.registerPart(KIT_PARTS.bladeSign, {
    geo: geos[KIT_PARTS.bladeSign].geo,
    mat: metalMat,
    cullDistance: 195,
    mobileCullDistance: 130,
    castShadow: true,
    receiveShadow: true,
    tier: 'micro',
  })

  batch.registerPart(KIT_PARTS.wallSconce, {
    geo: geos[KIT_PARTS.wallSconce].geo,
    mat: metalMat,
    cullDistance: 145,
    mobileCullDistance: 95,
    castShadow: false,
    receiveShadow: true,
    tier: 'micro',
  })

  batch.registerPart(KIT_PARTS.curbSegment, {
    geo: geos[KIT_PARTS.curbSegment].geo,
    mat: archMat,
    cullDistance: 205,
    mobileCullDistance: 135,
    castShadow: false,
    receiveShadow: true,
    tier: 'detail',
  })

  batch.registerPart(KIT_PARTS.wheelStop, {
    geo: geos[KIT_PARTS.wheelStop].geo,
    mat: archMat,
    cullDistance: 135,
    mobileCullDistance: 90,
    castShadow: true,
    receiveShadow: true,
    tier: 'micro',
  })

  batch.registerPart(KIT_PARTS.bollard, {
    geo: geos[KIT_PARTS.bollard].geo,
    mat: metalMat,
    cullDistance: 165,
    mobileCullDistance: 110,
    castShadow: true,
    receiveShadow: true,
    tier: 'micro',
  })

  batch.registerPart(KIT_PARTS.hydrant, {
    geo: geos[KIT_PARTS.hydrant].geo,
    mat: metalMat,
    cullDistance: 160,
    mobileCullDistance: 105,
    castShadow: true,
    receiveShadow: true,
    tier: 'micro',
  })

  batch.registerPart(KIT_PARTS.utilityBox, {
    geo: geos[KIT_PARTS.utilityBox].geo,
    mat: metalMat,
    cullDistance: 185,
    mobileCullDistance: 120,
    castShadow: true,
    receiveShadow: true,
    tier: 'micro',
  })

  batch.registerPart(KIT_PARTS.mailbox, {
    geo: geos[KIT_PARTS.mailbox].geo,
    mat: metalMat,
    cullDistance: 120,
    mobileCullDistance: 80,
    castShadow: true,
    receiveShadow: true,
    tier: 'micro',
  })

  batch.registerPart(KIT_PARTS.trashBin, {
    geo: geos[KIT_PARTS.trashBin].geo,
    mat: metalMat,
    cullDistance: 140,
    mobileCullDistance: 90,
    castShadow: true,
    receiveShadow: true,
    tier: 'micro',
  })

  batch.registerPart(KIT_PARTS.downspout, {
    geo: geos[KIT_PARTS.downspout].geo,
    mat: metalMat,
    cullDistance: 130,
    mobileCullDistance: 85,
    castShadow: false,
    receiveShadow: true,
    tier: 'micro',
  })

  batch.registerPart(KIT_PARTS.planterBox, {
    geo: geos[KIT_PARTS.planterBox].geo,
    mat: archMat,
    cullDistance: 175,
    mobileCullDistance: 115,
    castShadow: true,
    receiveShadow: true,
    tier: 'micro',
  })

  batch.registerPart(KIT_PARTS.gableVent, {
    geo: geos[KIT_PARTS.gableVent].geo,
    mat: archMat,
    cullDistance: 195,
    mobileCullDistance: 130,
    castShadow: false,
    receiveShadow: true,
    tier: 'micro',
  })

  batch.registerPart(EXTRA_KIT_PARTS.bench, {
    geo: geos[EXTRA_KIT_PARTS.bench].geo,
    mat: archMat,
    cullDistance: 155,
    mobileCullDistance: 100,
    castShadow: true,
    receiveShadow: true,
    tier: 'micro',
  })

  batch.registerPart(EXTRA_KIT_PARTS.bikeRack, {
    geo: geos[EXTRA_KIT_PARTS.bikeRack].geo,
    mat: metalMat,
    cullDistance: 135,
    mobileCullDistance: 88,
    castShadow: true,
    receiveShadow: true,
    tier: 'micro',
  })

  batch.registerPart(EXTRA_KIT_PARTS.newsRack, {
    geo: geos[EXTRA_KIT_PARTS.newsRack].geo,
    mat: metalMat,
    cullDistance: 145,
    mobileCullDistance: 95,
    castShadow: true,
    receiveShadow: true,
    tier: 'micro',
  })

  batch.registerPart(EXTRA_KIT_PARTS.cartCorral, {
    geo: geos[EXTRA_KIT_PARTS.cartCorral].geo,
    lowGeo: geos[EXTRA_KIT_PARTS.cartCorral].lowGeo,
    mat: metalMat,
    lodDistance: 125,
    cullDistance: 215,
    mobileCullDistance: 145,
    castShadow: true,
    receiveShadow: true,
    tier: 'detail',
  })

  batch.registerPart(EXTRA_KIT_PARTS.dumpsterEnclosure, {
    geo: geos[EXTRA_KIT_PARTS.dumpsterEnclosure].geo,
    lowGeo: geos[EXTRA_KIT_PARTS.dumpsterEnclosure].lowGeo,
    mat: archMat,
    lodDistance: 135,
    cullDistance: 245,
    mobileCullDistance: 165,
    castShadow: true,
    receiveShadow: true,
    tier: 'detail',
  })

  batch.registerPart(EXTRA_KIT_PARTS.utilityPole, {
    geo: geos[EXTRA_KIT_PARTS.utilityPole].geo,
    lowGeo: geos[EXTRA_KIT_PARTS.utilityPole].lowGeo,
    mat: archMat,
    lodDistance: 165,
    cullDistance: 340,
    mobileCullDistance: 225,
    castShadow: true,
    receiveShadow: true,
    tier: 'detail',
  })

  batch.registerPart(EXTRA_KIT_PARTS.poleTransformer, {
    geo: geos[EXTRA_KIT_PARTS.poleTransformer].geo,
    mat: metalMat,
    cullDistance: 220,
    mobileCullDistance: 145,
    castShadow: true,
    receiveShadow: true,
    tier: 'detail',
  })

  batch.registerPart(EXTRA_KIT_PARTS.drainGrate, {
    geo: geos[EXTRA_KIT_PARTS.drainGrate].geo,
    mat: metalMat,
    cullDistance: 120,
    mobileCullDistance: 75,
    castShadow: false,
    receiveShadow: true,
    tier: 'micro',
  })

  batch.registerPart(EXTRA_KIT_PARTS.manholeCover, {
    geo: geos[EXTRA_KIT_PARTS.manholeCover].geo,
    mat: metalMat,
    cullDistance: 110,
    mobileCullDistance: 70,
    castShadow: false,
    receiveShadow: true,
    tier: 'micro',
  })

  batch.registerPart(EXTRA_KIT_PARTS.roadMarker, {
    geo: geos[EXTRA_KIT_PARTS.roadMarker].geo,
    mat: reflectorMat,
    cullDistance: 135,
    mobileCullDistance: 85,
    castShadow: false,
    receiveShadow: false,
    tier: 'micro',
  })
}

// ---------------------------------------------------------------------------
// Ergonomic Wall- & World-Space Placement Helpers
// ---------------------------------------------------------------------------

/** Place a sloped fabric retail awning anchored at local wall (u, bottomY, t). */
export function placeAwningSlope(
  batch: Batches,
  x: number,
  y: number,
  z: number,
  yaw: number,
  width: number,
  height: number,
  depth: number,
  color: string,
) {
  batch.shape(KIT_PARTS.awningSlope, x, y, z, width, height, depth, color, yaw)
}

/** Place a cantilevered aluminum blade canopy anchored at (x, bottomY, z). */
export function placeCanopyBlade(
  batch: Batches,
  x: number,
  y: number,
  z: number,
  yaw: number,
  width: number,
  strutRise: number,
  depth: number,
  color: string,
) {
  batch.shape(KIT_PARTS.canopyBlade, x, y, z, width, strutRise, depth, color, yaw)
}

/** Place a fascia sign cabinet + optional unlettered backlit acrylic panel. */
export function placeSignCabinet(
  batch: Batches,
  x: number,
  y: number,
  z: number,
  yaw: number,
  width: number,
  height: number,
  depth: number,
  frameColor: string,
  glowColor: string,
  omitGlow = false,
) {
  batch.shape(KIT_PARTS.signBox, x, y, z, width, height, depth, frameColor, yaw)
  if (omitGlow) return
  const s = Math.sin(yaw),
    c = Math.cos(yaw)
  const glowW = Math.max(width * 0.72, Math.min(width * 0.968, width - 0.12))
  const glowH = Math.max(height * 0.72, Math.min(height * 0.85, height - 0.1))
  batch.shape(
    KIT_PARTS.signGlow,
    x + s * depth * 0.84,
    y,
    z + c * depth * 0.84,
    glowW,
    glowH,
    depth * 0.14,
    glowColor,
    yaw,
  )
}

/** Place a projecting pedestrian blade sign + illuminated side faces. */
export function placeBladeSign(
  batch: Batches,
  x: number,
  y: number,
  z: number,
  yaw: number,
  height: number,
  projection: number,
  bracketColor: string,
  glowColor: string,
) {
  const s = Math.sin(yaw),
    c = Math.cos(yaw)
  const thick = 0.12
  batch.shape(KIT_PARTS.bladeSign, x, y, z, thick, height, projection, bracketColor, yaw)
  batch.shape(
    KIT_PARTS.signGlow,
    x + s * projection * 0.24,
    y + height * 0.01,
    z + c * projection * 0.24,
    thick * 0.96,
    height * 0.56,
    projection * 0.64,
    glowColor,
    yaw,
  )
}

/** Place an architectural wall sconce or residential coach lantern with glowing diffuser. */
export function placeWallSconce(
  batch: Batches,
  x: number,
  y: number,
  z: number,
  yaw: number,
  width: number,
  height: number,
  depth: number,
  housingColor: string,
  glowColor = '#ffdfa0',
) {
  const s = Math.sin(yaw),
    c = Math.cos(yaw)
  batch.shape(KIT_PARTS.wallSconce, x, y, z, width, height, depth, housingColor, yaw)
  batch.shape(
    KIT_PARTS.signGlow,
    x + s * depth * 0.24,
    y - height * 0.07,
    z + c * depth * 0.24,
    width * 0.66,
    height * 0.54,
    depth * 0.56,
    glowColor,
    yaw,
  )
}

export function placeHvacRtu(
  batch: Batches,
  x: number,
  y: number,
  z: number,
  yaw: number,
  w = 2.1,
  h = 1.15,
  d = 1.55,
  color = '#aeb4bc',
) {
  batch.shape(KIT_PARTS.hvacRtu, x, y, z, w, h, d, color, yaw)
}

export function placeRoofVent(
  batch: Batches,
  x: number,
  y: number,
  z: number,
  yaw = 0,
  radius = 0.42,
  height = 0.46,
  color = '#7c818a',
) {
  batch.shape(KIT_PARTS.roofVent, x, y, z, radius, height, radius, color, yaw)
}

export function placeAcCondenser(
  batch: Batches,
  x: number,
  y: number,
  z: number,
  yaw: number,
  color = '#9ca2a8',
) {
  batch.shape(KIT_PARTS.acCondenser, x, y, z, 0.86, 0.82, 0.86, color, yaw)
}

export function placeDownspout(
  batch: Batches,
  x: number,
  yBottom: number,
  z: number,
  yaw: number,
  height: number,
  color: string,
) {
  if (height < 1.8) return
  batch.shape(KIT_PARTS.downspout, x, yBottom, z, 0.135, height, 0.115, color, yaw)
}

export function placePlanter(
  batch: Batches,
  x: number,
  y: number,
  z: number,
  yaw: number,
  w = 0.84,
  h = 0.64,
  d = 0.84,
  color = '#b99d88',
) {
  batch.shape(KIT_PARTS.planterBox, x, y, z, w, h, d, color, yaw)
}

export function placeBollard(
  batch: Batches,
  x: number,
  y: number,
  z: number,
  color = '#c7973c',
  height = 0.96,
  diameter = 0.2,
) {
  batch.shape(KIT_PARTS.bollard, x, y, z, diameter, height, diameter, color, 0)
}

export function placeHydrant(
  batch: Batches,
  x: number,
  y: number,
  z: number,
  yaw: number,
  color = '#d9a92a',
) {
  batch.shape(KIT_PARTS.hydrant, x, y, z, 0.42, 0.82, 0.42, color, yaw)
}

export function placeUtilityBox(
  batch: Batches,
  x: number,
  y: number,
  z: number,
  yaw: number,
  w = 1.05,
  h = 1.18,
  d = 0.88,
  color = '#4e6c54',
) {
  batch.shape(KIT_PARTS.utilityBox, x, y, z, w, h, d, color, yaw)
}

export function placeMailbox(
  batch: Batches,
  x: number,
  y: number,
  z: number,
  yaw: number,
  color = '#424754',
) {
  batch.shape(KIT_PARTS.mailbox, x, y, z, 0.46, 1.16, 0.56, color, yaw)
}

export function placeTrashBin(
  batch: Batches,
  x: number,
  y: number,
  z: number,
  yaw = 0,
  color = '#49525e',
) {
  batch.shape(KIT_PARTS.trashBin, x, y, z, 0.62, 1.02, 0.62, color, yaw)
}

export function placeCurb(
  batch: Batches,
  x: number,
  y: number,
  z: number,
  yaw: number,
  length: number,
  height = 0.145,
  depth = 0.24,
  color = '#aca69f',
  roll = 0,
) {
  if (Math.abs(roll) > 1e-4) {
    batch.shapeOriented(KIT_PARTS.curbSegment, x, y, z, length, height, depth, color, yaw, 0, roll)
  } else {
    batch.shape(KIT_PARTS.curbSegment, x, y, z, length, height, depth, color, yaw)
  }
}

export function placeWheelStop(
  batch: Batches,
  x: number,
  y: number,
  z: number,
  yaw: number,
  color = '#b2ada4',
) {
  batch.shape(KIT_PARTS.wheelStop, x, y, z, 1.72, 0.135, 0.18, color, yaw)
}

export function placeGableVent(
  batch: Batches,
  x: number,
  y: number,
  z: number,
  yaw: number,
  w = 0.68,
  h = 0.58,
  color = '#dfd4c6',
) {
  batch.shape(KIT_PARTS.gableVent, x, y, z, w, h, 0.11, color, yaw)
}

/** Place a slatted California transit / street bench facing +Z (toward street/sidewalk). */
export function placeBench(
  batch: Batches,
  x: number,
  y: number,
  z: number,
  yaw: number,
  color = '#9c6c4a',
  w = 1.78,
  h = 0.84,
  d = 0.62,
) {
  batch.shape(EXTRA_KIT_PARTS.bench, x, y, z, w, h, d, color, yaw)
}

/** Place a 3-loop inverted-U commercial steel bike rack parallel to local X. */
export function placeBikeRack(
  batch: Batches,
  x: number,
  y: number,
  z: number,
  yaw: number,
  color = '#5e6874',
  w = 1.68,
  h = 0.82,
  d = 0.56,
) {
  batch.shape(EXTRA_KIT_PARTS.bikeRack, x, y, z, w, h, d, color, yaw)
}

/** Place a dual-bay California sidewalk newspaper / publication dispenser rack facing +Z. */
export function placeNewsRack(
  batch: Batches,
  x: number,
  y: number,
  z: number,
  yaw: number,
  color = '#98bddb',
  w = 1.04,
  h = 1.16,
  d = 0.46,
) {
  batch.shape(EXTRA_KIT_PARTS.newsRack, x, y, z, w, h, d, color, yaw)
}

/** Place a shopping-center steel shopping-cart corral (open return mouth faces +Z). */
export function placeCartCorral(
  batch: Batches,
  x: number,
  y: number,
  z: number,
  yaw: number,
  color = '#b83c48',
  w = 1.92,
  h = 2.42,
  d = 3.92,
) {
  batch.shape(EXTRA_KIT_PARTS.cartCorral, x, y, z, w, h, d, color, yaw)
}

/** Place a screened CMU masonry & wood-gate parking-lot dumpster enclosure (gates face +Z). */
export function placeDumpsterEnclosure(
  batch: Batches,
  x: number,
  y: number,
  z: number,
  yaw: number,
  color = '#b5a896',
  w = 2.34,
  h = 1.98,
  d = 3.55,
) {
  batch.shape(EXTRA_KIT_PARTS.dumpsterEnclosure, x, y, z, w, h, d, color, yaw)
}

/** Place a wooden PG&E utility pole (crossarm + insulators face +Z toward road). */
export function placeUtilityPole(
  batch: Batches,
  x: number,
  y: number,
  z: number,
  yaw: number,
  height = 9.0,
  color = '#d8c8b4',
) {
  batch.shape(EXTRA_KIT_PARTS.utilityPole, x, y, z, 1, height, 1, color, yaw)
}

/** Place a pole-mounted oil-cooled transformer drum on the road-facing (+Z) side. */
export function placePoleTransformer(
  batch: Batches,
  x: number,
  y: number,
  z: number,
  yaw: number,
  color = '#cfd5db',
) {
  batch.shape(EXTRA_KIT_PARTS.poleTransformer, x, y, z, 1, 1, 1, color, yaw)
}

/** Place a flush curb-gutter cast-iron storm-drain grate pitched cleanly to road grade. */
export function placeDrainGrate(
  batch: Batches,
  x: number,
  y: number,
  z: number,
  yaw: number,
  roll = 0,
  w = 0.96,
  d = 0.46,
  color = '#686d73',
) {
  if (Math.abs(roll) > 1e-4) {
    batch.shapeOriented(EXTRA_KIT_PARTS.drainGrate, x, y, z, w, 1, d, color, yaw, 0, roll)
  } else {
    batch.shape(EXTRA_KIT_PARTS.drainGrate, x, y, z, w, 1, d, color, yaw)
  }
}

/** Place a flush cast-iron utility manhole cover in a travel lane. */
export function placeManholeCover(
  batch: Batches,
  x: number,
  y: number,
  z: number,
  yaw = 0,
  diameter = 0.78,
  color = '#646970',
  pitch = 0,
  roll = 0,
) {
  if (Math.abs(pitch) > 1e-4 || Math.abs(roll) > 1e-4) {
    batch.shapeOriented(EXTRA_KIT_PARTS.manholeCover, x, y, z, diameter, 1, diameter, color, yaw, pitch, roll)
  } else {
    batch.shape(EXTRA_KIT_PARTS.manholeCover, x, y, z, diameter, 1, diameter, color, yaw)
  }
}

/** Place a raised California Botts'-dot / cat's-eye pavement reflector stud flush to road grade. */
export function placeRoadMarker(
  batch: Batches,
  x: number,
  y: number,
  z: number,
  yaw: number,
  color: string,
  pitch = 0,
  roll = 0,
) {
  if (Math.abs(pitch) > 1e-4 || Math.abs(roll) > 1e-4) {
    batch.shapeOriented(EXTRA_KIT_PARTS.roadMarker, x, y, z, 1, 1, 1, color, yaw, pitch, roll)
  } else {
    batch.shape(EXTRA_KIT_PARTS.roadMarker, x, y, z, 1, 1, 1, color, yaw)
  }
}
