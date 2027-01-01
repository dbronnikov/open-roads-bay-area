import type { Plot } from '../../ground.ts'
import type { Lot } from '../../map.ts'
import {
  hashPick,
  hashRange,
  hashUnit,
  toneColor,
  type ArchetypePalette,
  type BuildingArchetype,
  type BuildingContext,
  type BuildingMetrics,
  type Point2,
  type SurfaceWriter,
  type WallContext,
} from '../contract.ts'
import { emitParapet, emitRecessedWindow, emitWallBox, sampleRoofPads } from '../grammar.ts'
import {
  placeAcCondenser,
  placeAwningSlope,
  placeCanopyBlade,
  placeDownspout,
  placeGableVent,
  placeHvacRtu,
  placeMailbox,
  placePlanter,
  placeRoofVent,
  placeWallSconce,
} from '../microProps.ts'

// Calibrated Bay Area / Milpitas multi-family stucco palettes (ACESFilmic-balanced):
// terracotta-sand, sage-cream, warm taupe, coastal gray-beige, wood/bronze trim, deep earth/charcoal wainscot.
const APARTMENT_PALETTES: readonly ArchetypePalette[] = [
  // Terracotta-sand & espresso bronze
  {
    wall: '#d8bfaa',
    accent: '#9c6e5b',
    trim: '#f2e5d4',
    door: '#5a3a33',
    garage: '#a8968b',
    frame: '#3b353c',
    awning: '#844b3c',
    signBg: '#3e353b',
    signGlow: '#ffd898',
    coping: '#6e5c55',
    wainscot: '#7b665c',
  },
  // Sage-cream & warm cedar
  {
    wall: '#c7ccb8',
    accent: '#7d8a79',
    trim: '#f1eadc',
    door: '#6c4939',
    garage: '#9da195',
    frame: '#363b3e',
    awning: '#466156',
    signBg: '#353d3b',
    signGlow: '#ffdd9e',
    coping: '#5e6660',
    wainscot: '#6b6d65',
  },
  // Warm taupe & roasted timber bronze
  {
    wall: '#cec1b4',
    accent: '#8b7566',
    trim: '#eee4d6',
    door: '#3b535e',
    garage: '#9e9289',
    frame: '#34353d',
    awning: '#564c47',
    signBg: '#36343a',
    signGlow: '#ffd996',
    coping: '#645c58',
    wainscot: '#675c56',
  },
  // Coastal gray-beige & warm cedar-wood accent
  {
    wall: '#cac6bd',
    accent: '#8e735c',
    trim: '#ece8df',
    door: '#424b56',
    garage: '#9a9691',
    frame: '#333842',
    awning: '#485a68',
    signBg: '#343944',
    signGlow: '#ffe0a6',
    coping: '#5e636b',
    wainscot: '#636469',
  },
  // Sunlit ochre-cream & adobe terracotta
  {
    wall: '#dccab0',
    accent: '#a7765c',
    trim: '#f4ead8',
    door: '#3a5458',
    garage: '#b3a18f',
    frame: '#3e373c',
    awning: '#7d4b3d',
    signBg: '#3f383d',
    signGlow: '#ffd590',
    coping: '#726056',
    wainscot: '#7d6c60',
  },
  // Warm clay-stone & charcoal bronze
  {
    wall: '#cbb8aa',
    accent: '#7b6b6c',
    trim: '#ede3d7',
    door: '#77433b',
    garage: '#9b8d87',
    frame: '#35343c',
    awning: '#515e64',
    signBg: '#36353e',
    signGlow: '#ffda98',
    coping: '#655d60',
    wainscot: '#685e60',
  },
  // Warm oat-linen & olive bronze
  {
    wall: '#d5cbbd',
    accent: '#867e6d',
    trim: '#f1ebe0',
    door: '#44594c',
    garage: '#a59d92',
    frame: '#38383d',
    awning: '#4f6256',
    signBg: '#393a3e',
    signGlow: '#ffdda0',
    coping: '#68655e',
    wainscot: '#6f6a61',
  },
]

const WARM_GLASS = ['#ffc487', '#ffd89c', '#f4b57e', '#ffcf94', '#f8be82', '#ffe0a8']
const COOL_GLASS = ['#4d5f84', '#3d4f73', '#566482', '#455972']
const RTU_TONES = ['#a5acb4', '#9aa1aa', '#b1b5ba']
const MAILBOX_TONES = ['#44474f', '#544a45', '#4c545e']

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v))
}

/** Compute building-wide story pitch so floor bands & balconies wrap consistently around corners. */
function computeFloorPitch(metrics: BuildingMetrics): { floorH: number; floors: number } {
  const estStories = Math.max(1, metrics.stories)
  if (estStories === 1 && metrics.eaveMaxY < 4.9) {
    return { floorH: 3.0, floors: 1 }
  }
  const floorH = clamp(metrics.eaveMaxY / estStories, 2.88, 3.32)
  const floors = clamp(Math.floor((metrics.eaveMaxY + 0.35) / floorH), 1, 10)
  return { floorH, floors }
}

/** Non-overlapping stucco wainscot segment with sloped cap rail. */
function emitStuccoWainscot(
  shell: SurfaceWriter,
  wall: WallContext,
  u0: number,
  u1: number,
  yBottom: number,
  yTop: number,
  depth: number,
  wainscotColor: string,
  capColor: string,
) {
  if (u1 - u0 < 0.72 || yTop - yBottom < 0.25) return
  const { pos } = wall
  emitWallBox(shell, pos, u0, u1, yBottom, yTop, 0.01, depth, wainscotColor, {
    skipBack: true,
    skipBottom: true,
    skipTop: true,
    frontShade: 0.9,
  })
  emitWallBox(shell, pos, u0 - 0.02, u1 + 0.02, yTop, yTop + 0.085, 0.01, depth + 0.032, capColor, {
    skipBack: true,
  })
}

/** Non-overlapping vertical stucco pier/pilaster with plinth base & crisp capital. */
function emitStuccoPier(
  shell: SurfaceWriter,
  wall: WallContext,
  u: number,
  yBottom: number,
  yTop: number,
  width: number,
  depth: number,
  shaftColor: string,
  plinthColor: string,
  capColor: string,
) {
  if (yTop - yBottom < 1.85) return
  const { pos } = wall
  const hw = width * 0.5
  const plinthTop = Math.min(yTop - 0.75, Math.max(yBottom + 0.65, 0.88))
  // Base plinth (top face forms ledge cleanly beneath shaft)
  emitWallBox(shell, pos, u - hw - 0.038, u + hw + 0.038, yBottom, plinthTop, 0.01, depth + 0.038, plinthColor, {
    skipBack: true,
    skipBottom: true,
  })
  // Main vertical pier shaft (skips top & bottom so zero coplanar faces with plinth or cap)
  emitWallBox(shell, pos, u - hw, u + hw, plinthTop, yTop - 0.16, 0.01, depth, shaftColor, {
    skipBack: true,
    skipBottom: true,
    skipTop: true,
  })
  // Crown capital block (bottom face forms shadowed soffit cleanly at yTop - 0.16)
  emitWallBox(shell, pos, u - hw - 0.044, u + hw + 0.044, yTop - 0.16, yTop, 0.01, depth + 0.048, capColor, {
    skipBack: true,
  })
}

/**
 * Projecting upper-floor apartment balcony module:
 * clean slab deck, solid fascia trim, slim guardrail posts, top handrail & side returns,
 * plus either a Bay Area stucco/timber privacy panel or open horizontal bronze rails.
 * Every box plane is strictly separated so zero coplanar Z-fighting occurs.
 */
function emitBalconyModule(
  shell: SurfaceWriter,
  wall: WallContext,
  opts: {
    balcL: number
    balcR: number
    deckY: number
    depth: number
    solidPanel: boolean
    lean: boolean
    slabColor: string
    fasciaColor: string
    railColor: string
    panelColor: string
  },
) {
  const { pos } = wall
  const { balcL, balcR, deckY, depth, solidPanel, lean, slabColor, fasciaColor, railColor, panelColor } = opts
  const balcW = balcR - balcL
  if (balcW < 1.65 || depth < 0.72) return

  const deckBot = deckY - 0.18
  const deckTop = deckY
  const railTop = deckTop + 1.02
  const railBarBot = railTop - 0.05

  // 1. Projecting structural balcony deck slab
  emitWallBox(shell, pos, balcL, balcR, deckBot, deckTop, 0.015, depth, slabColor, {
    skipBack: true,
    topShade: 0.85,
    bottomShade: 0.44,
  })

  // 2. Solid projecting fascia trim band along front slab edge (eye-level street balconies)
  if (!lean) {
    emitWallBox(shell, pos, balcL + 0.008, balcR - 0.008, deckBot + 0.012, deckTop - 0.012, depth, depth + 0.032, fasciaColor, {
      skipBack: true,
      skipTop: true,
      skipBottom: true,
      frontShade: 0.96,
    })
  }

  // 3. Top front handrail bar
  emitWallBox(shell, pos, balcL, balcR, railBarBot, railTop, depth - 0.06, depth, railColor, {
    skipBack: lean,
    skipBottom: true,
    frontShade: 0.92,
    topShade: 1.04,
  })

  // 4. Side top handrail returns (terminate cleanly at depth - 0.06 with skipFront -> zero overlap)
  emitWallBox(shell, pos, balcL, balcL + 0.05, railBarBot, railTop, 0.015, depth - 0.06, railColor, {
    skipBack: true,
    skipFront: true,
    skipBottom: true,
    skipRight: true,
    topShade: 1.04,
  })
  emitWallBox(shell, pos, balcR - 0.05, balcR, railBarBot, railTop, 0.015, depth - 0.06, railColor, {
    skipBack: true,
    skipFront: true,
    skipBottom: true,
    skipLeft: true,
    topShade: 1.04,
  })

  // 5. Corner vertical guardrail posts strictly between deckTop and railBarBot
  emitWallBox(shell, pos, balcL + 0.006, balcL + 0.05, deckTop, railBarBot, depth - 0.054, depth - 0.006, railColor, {
    skipTop: true,
    skipBottom: true,
    skipBack: lean,
  })
  emitWallBox(shell, pos, balcR - 0.05, balcR - 0.006, deckTop, railBarBot, depth - 0.054, depth - 0.006, railColor, {
    skipTop: true,
    skipBottom: true,
    skipBack: lean,
  })

  // 6. Guardrail infill: solid Bay Area privacy knee-panel OR slim open horizontal bronze rails
  if (solidPanel) {
    // Front knee panel (8cm drainage gap above deck, 25cm shadow gap below handrail)
    emitWallBox(
      shell,
      pos,
      balcL + 0.058,
      balcR - 0.058,
      deckTop + 0.08,
      deckTop + 0.72,
      depth - 0.044,
      depth - 0.016,
      panelColor,
      { skipBack: lean, skipBottom: true, frontShade: 0.94, topShade: 0.98 },
    )
    if (!lean) {
      // Side return privacy panels (strictly clear of corner posts at depth - 0.054)
      emitWallBox(
        shell,
        pos,
        balcL + 0.01,
        balcL + 0.04,
        deckTop + 0.08,
        deckTop + 0.72,
        0.015,
        depth - 0.064,
        panelColor,
        { skipBack: true, skipBottom: true, skipRight: true },
      )
      emitWallBox(
        shell,
        pos,
        balcR - 0.04,
        balcR - 0.01,
        deckTop + 0.08,
        deckTop + 0.72,
        0.015,
        depth - 0.064,
        panelColor,
        { skipBack: true, skipBottom: true, skipLeft: true },
      )
    }
  } else {
    // Single centered intermediate stanchion on wide eye-level open balconies
    if (!lean && balcW > 2.2) {
      const pu = (balcL + balcR) * 0.5
      emitWallBox(shell, pos, pu - 0.02, pu + 0.02, deckTop, railBarBot, depth - 0.052, depth - 0.008, railColor, {
        skipTop: true,
        skipBottom: true,
        skipBack: true,
      })
    }
    // Crisp horizontal front mid-rail(s)
    const railHeights = lean ? [0.48] : [0.33, 0.65]
    for (const rh of railHeights) {
      emitWallBox(
        shell,
        pos,
        balcL + 0.058,
        balcR - 0.058,
        deckTop + rh,
        deckTop + rh + 0.04,
        depth - 0.042,
        depth - 0.018,
        railColor,
        { skipBack: lean, skipBottom: true, skipLeft: true, skipRight: true },
      )
    }
    if (!lean) {
      // Matching side return mid-rails
      emitWallBox(
        shell,
        pos,
        balcL + 0.012,
        balcL + 0.038,
        deckTop + 0.48,
        deckTop + 0.52,
        0.015,
        depth - 0.064,
        railColor,
        { skipBack: true, skipBottom: true, skipRight: true },
      )
      emitWallBox(
        shell,
        pos,
        balcR - 0.038,
        balcR - 0.012,
        deckTop + 0.48,
        deckTop + 0.52,
        0.015,
        depth - 0.064,
        railColor,
        { skipBack: true, skipBottom: true, skipLeft: true },
      )
    }
  }
}

/**
 * Recessed apartment lobby / breezeway entry portal with grounded concrete stoop,
 * profiled casing jambs, warm illuminated glazing lites, and brass hardware.
 */
function emitLobbyPortal(
  shell: SurfaceWriter,
  lit: SurfaceWriter,
  wall: WallContext,
  opts: {
    u: number
    portalW: number
    doorH: number
    stepBot: number
    trimColor: string
    doorColor: string
    frameColor: string
    stoopColor: string
  },
) {
  const { pos } = wall
  const { u, portalW, doorH, stepBot, trimColor, doorColor, frameColor, stoopColor } = opts
  const pl = u - portalW * 0.5
  const pr = u + portalW * 0.5
  const doorBot = 0.08
  const doorTop = doorBot + doorH
  const jambDepth = 0.165
  const leafBack = 0.045
  const leafFront = 0.075

  // 1. Grounded concrete entry threshold stoop
  emitWallBox(shell, pos, pl - 0.22, pr + 0.22, stepBot, doorBot, 0.015, 0.64, stoopColor, {
    skipBack: true,
    skipBottom: true,
    topShade: 0.94,
  })

  // 2. Shadowed inner reveal cheeks (non-overlapping with outer jambs!)
  const revealCol = toneColor(frameColor).clone().multiplyScalar(0.54)
  const soffitCol = toneColor(frameColor).clone().multiplyScalar(0.4)
  shell.quad(
    pos(pl, doorBot, jambDepth),
    pos(pl, doorBot, leafBack),
    pos(pl, doorTop, leafBack),
    pos(pl, doorTop, jambDepth),
    revealCol,
    soffitCol,
  )
  shell.quad(
    pos(pr, doorBot, leafBack),
    pos(pr, doorBot, jambDepth),
    pos(pr, doorTop, jambDepth),
    pos(pr, doorTop, leafBack),
    revealCol,
    soffitCol,
  )

  // 3. Outer profiled jamb casing columns & projecting header lintel
  emitWallBox(shell, pos, pl - 0.12, pl, doorBot, doorTop, 0.015, jambDepth, trimColor, {
    skipBack: true,
    skipRight: true,
    skipTop: true,
    skipBottom: true,
  })
  emitWallBox(shell, pos, pr, pr + 0.12, doorBot, doorTop, 0.015, jambDepth, trimColor, {
    skipBack: true,
    skipLeft: true,
    skipTop: true,
    skipBottom: true,
  })
  emitWallBox(shell, pos, pl - 0.16, pr + 0.16, doorTop, doorTop + 0.16, 0.015, jambDepth + 0.045, trimColor, {
    skipBack: true,
    bottomShade: 0.44,
  })

  // 4. Recessed door panel (inset 8mm from portal edges -> zero coplanar overlap)
  emitWallBox(shell, pos, pl + 0.008, pr - 0.008, doorBot + 0.008, doorTop - 0.008, leafBack, leafFront, doorColor, {
    skipBack: true,
    frontShade: 0.88,
  })

  // 5. Warm glowing lobby glazing lites + bronze transom rail + brass pull handles
  const glowHi = toneColor('#ffd89a')
  const glowLo = glowHi.clone().multiplyScalar(0.62)
  const glassT = leafFront + 0.008
  const transomY = doorTop - 0.42
  const isDouble = portalW >= 1.72

  // Upper transom glass band
  lit.quad(
    pos(pl + 0.08, transomY + 0.04, glassT),
    pos(pr - 0.08, transomY + 0.04, glassT),
    pos(pr - 0.08, doorTop - 0.07, glassT),
    pos(pl + 0.08, doorTop - 0.07, glassT),
    glowLo,
    glowHi,
  )
  // Horizontal transom bar (non-overlapping with center stile)
  emitWallBox(shell, pos, pl + 0.016, pr - 0.016, transomY - 0.025, transomY + 0.025, leafFront, leafFront + 0.024, frameColor, {
    skipBack: true,
  })

  if (isDouble) {
    // Slim center meeting stile flush in depth with transom bar (watertight joint, zero overlap)
    emitWallBox(
      shell,
      pos,
      u - 0.024,
      u + 0.024,
      doorBot + 0.016,
      transomY - 0.025,
      leafFront,
      leafFront + 0.024,
      frameColor,
      { skipBack: true, skipTop: true },
    )
    // Paired tall entry glass lites + vertical brass pull handles
    for (const side of [-1, 1] as const) {
      const lx0 = side < 0 ? pl + 0.14 : u + 0.12
      const lx1 = side < 0 ? u - 0.12 : pr - 0.14
      if (lx1 - lx0 > 0.22) {
        lit.quad(
          pos(lx0, doorBot + 0.62, glassT),
          pos(lx1, doorBot + 0.62, glassT),
          pos(lx1, transomY - 0.1, glassT),
          pos(lx0, transomY - 0.1, glassT),
          glowLo,
          glowHi,
        )
      }
      const hu = u + side * 0.085
      emitWallBox(
        shell,
        pos,
        hu - 0.016,
        hu + 0.016,
        doorBot + 0.86,
        doorBot + 1.18,
        leafFront,
        leafFront + 0.045,
        '#d9b578',
        { skipBack: true },
      )
    }
  } else {
    // Single apartment lobby door with wide upper vision lite & brass lever handle
    lit.quad(
      pos(pl + 0.16, doorBot + 0.82, glassT),
      pos(pr - 0.16, doorBot + 0.82, glassT),
      pos(pr - 0.16, transomY - 0.1, glassT),
      pos(pl + 0.16, transomY - 0.1, glassT),
      glowLo,
      glowHi,
    )
    emitWallBox(
      shell,
      pos,
      pr - 0.18,
      pr - 0.13,
      doorBot + 0.88,
      doorBot + 1.14,
      leafFront,
      leafFront + 0.045,
      '#d9b578',
      { skipBack: true },
    )
  }
}

/** Clean non-overlapping rear/side secondary stairwell exit door with overhead wall sconce. */
function emitSecondaryExitDoor(
  shell: SurfaceWriter,
  batch: BuildingContext['batch'],
  wall: WallContext,
  u: number,
  yBottom: number,
  frameColor: string,
  doorColor: string,
) {
  const { pos, yaw } = wall
  const w = 1.04
  const h = 2.12
  const l = u - w * 0.5
  const r = u + w * 0.5
  const top = yBottom + h
  const reveal = 0.135

  // Jamb columns terminate strictly at top -> zero overlap with overhead lintel
  emitWallBox(shell, pos, l - 0.08, l, yBottom, top, 0.015, reveal, frameColor, {
    skipBack: true,
    skipBottom: true,
    skipTop: true,
  })
  emitWallBox(shell, pos, r, r + 0.08, yBottom, top, 0.015, reveal, frameColor, {
    skipBack: true,
    skipBottom: true,
    skipTop: true,
  })
  emitWallBox(shell, pos, l - 0.1, r + 0.1, top, top + 0.1, 0.015, reveal + 0.03, frameColor, {
    skipBack: true,
  })
  // Recessed door leaf inset cleanly inside jambs
  emitWallBox(shell, pos, l + 0.006, r - 0.006, yBottom + 0.006, top - 0.006, 0.015, 0.052, doorColor, {
    skipBack: true,
    skipBottom: true,
    frontShade: 0.86,
  })
  // Subtle kickplate + horizontal panic push bar
  emitWallBox(shell, pos, l + 0.06, r - 0.06, yBottom + 0.03, yBottom + 0.32, 0.052, 0.068, '#8b9099', {
    skipBack: true,
  })
  emitWallBox(shell, pos, l + 0.14, r - 0.14, yBottom + 0.96, yBottom + 1.02, 0.052, 0.098, '#c4c7cc', {
    skipBack: true,
  })

  if (wall.headroom(u, 0.5) >= top + 0.52) {
    const [sx, sy, sz] = pos(u, top + 0.28, 0.02)
    placeWallSconce(batch, sx, sy, sz, yaw, 0.24, 0.2, 0.17, frameColor, '#ffe0a2')
  }
}

function pointInRing(x: number, z: number, ring: readonly Point2[]): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i]
    const [xj, zj] = ring[j]
    if ((zi > z) !== (zj > z) && x < xi + ((xj - xi) * (z - zi)) / (zj - zi)) {
      inside = !inside
    }
  }
  return inside
}

function minDistToRing(x: number, z: number, ring: readonly Point2[]): number {
  let best = Infinity
  for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i]
    const [bx, bz] = ring[(i + 1) % ring.length]
    const dx = bx - ax
    const dz = bz - az
    const l2 = dx * dx + dz * dz
    const t = l2 > 1e-8 ? clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1) : 0
    const d = Math.hypot(x - (ax + t * dx), z - (az + t * dz))
    if (d < best) best = d
  }
  return best
}

function hitsHardPaving(x: number, z: number, paving: readonly Plot[], extra: number): boolean {
  for (let i = 0; i < paving.length; i++) {
    const p = paving[i]
    if (p.grass) continue
    const maxR = Math.max(p.w, p.d) * 0.6 + extra
    if (Math.abs(x - p.x) > maxR || Math.abs(z - p.z) > maxR) continue
    const c = Math.cos(p.yaw)
    const s = Math.sin(p.yaw)
    const dx = x - p.x
    const dz = z - p.z
    if (Math.abs(dx * c + dz * s) <= p.w * 0.5 + extra && Math.abs(dz * c - dx * s) <= p.d * 0.5 + extra) {
      return true
    }
  }
  return false
}

/**
 * Inspects both corners of a footprint wall edge to detect concave inside corners
 * and compute exact exterior miter clearance (mapped cleanly to local u = -half / +half).
 */
function edgeCornerConcavity(
  ring: readonly Point2[],
  edgeIdx: number,
  areaSign: number,
): { leftConcave: boolean; rightConcave: boolean; leftInset: number; rightInset: number } {
  const n = ring.length
  if (n < 3 || edgeIdx < 0 || edgeIdx >= n) {
    return { leftConcave: false, rightConcave: false, leftInset: 0, rightInset: 0 }
  }
  const a = ring[edgeIdx]
  const b = ring[(edgeIdx + 1) % n]
  const edx = b[0] - a[0]
  const edz = b[1] - a[1]
  const elen = Math.hypot(edx, edz)
  if (elen < 1e-4) return { leftConcave: false, rightConcave: false, leftInset: 0, rightInset: 0 }
  const ux = edx / elen
  const uz = edz / elen
  const sign = areaSign >= 0 ? 1 : -1

  // Walk backward from A to find previous non-degenerate vertex
  let prev = ring[(edgeIdx + n - 1) % n]
  for (let step = 1; step < n; step++) {
    const cand = ring[(edgeIdx + n - step) % n]
    if (Math.hypot(a[0] - cand[0], a[1] - cand[1]) > 0.05) {
      prev = cand
      break
    }
  }
  // Walk forward from B to find next non-degenerate vertex
  let next = ring[(edgeIdx + 2) % n]
  for (let step = 2; step <= n; step++) {
    const cand = ring[(edgeIdx + step) % n]
    if (Math.hypot(cand[0] - b[0], cand[1] - b[1]) > 0.05) {
      next = cand
      break
    }
  }

  const cornerInfo = (inDx: number, inDz: number, outDx: number, outDz: number) => {
    const inLen = Math.hypot(inDx, inDz)
    const outLen = Math.hypot(outDx, outDz)
    if (inLen < 1e-4 || outLen < 1e-4) return { concave: false, inset: 0 }
    const ix = inDx / inLen
    const iz = inDz / inLen
    const ox = outDx / outLen
    const oz = outDz / outLen
    const cross = ix * oz - iz * ox
    if (cross * sign >= -0.02) return { concave: false, inset: 0 }
    // Exterior opening angle alpha between the two walls meeting at a concave corner:
    // outward normals have dot(nIn, nOut) = dot(i, o); alpha = acos(-dot(i, o))
    const dot = clamp(ix * ox + iz * oz, -0.995, 0.995)
    const alpha = Math.acos(-dot)
    const halfTan = Math.max(0.22, Math.tan(alpha * 0.5))
    const inset = clamp(0.14 / halfTan, 0.14, 0.65)
    return { concave: true, inset }
  }

  const aInfo = cornerInfo(a[0] - prev[0], a[1] - prev[1], ux, uz)
  const bInfo = cornerInfo(ux, uz, next[0] - b[0], next[1] - b[1])

  // In houses.ts wall frame: when area > 0, u = +half is ring[i] (A) and u = -half is ring[i+1] (B);
  // when area < 0, u = -half is ring[i] (A) and u = +half is ring[i+1] (B).
  return sign > 0
    ? { leftConcave: bInfo.concave, rightConcave: aInfo.concave, leftInset: bInfo.inset, rightInset: aInfo.inset }
    : { leftConcave: aInfo.concave, rightConcave: bInfo.concave, leftInset: aInfo.inset, rightInset: bInfo.inset }
}

export const gardenApartmentsArchetype: BuildingArchetype = {
  id: 'garden-apartments',

  resolvePalette(_lot: Lot, metrics: BuildingMetrics): ArchetypePalette {
    return hashPick(APARTMENT_PALETTES, metrics.seed, 29)
  },

  decorateRoof(ctx: BuildingContext): void {
    const { metrics, points, indices, perimeter, frontEdge, batch, shell, palette, canOwnRoofEdge } = ctx
    const hasFlatRoof = metrics.isFlatRoof || metrics.flatRoofRatio > 0.55

    if (hasFlatRoof) {
      // Stepped architectural stucco parapet with cornice band & sheet-metal coping
      // (matches houses.ts parapet crown threshold: isFlatRoof || flatRoofRatio > 0.55)
      const isPodium = metrics.stories >= 4
      const parapetH = isPodium
        ? hashRange(0.76, 1.04, metrics.seed, 301)
        : hashRange(0.56, 0.82, metrics.seed, 301)
      emitParapet(shell, points, perimeter, canOwnRoofEdge, {
        height: parapetH,
        thickness: 0.32,
        wallColor: palette.wall,
        corniceColor: palette.trim,
        copingColor: palette.coping,
        frontEdge,
        pedimentBoost: frontEdge && frontEdge.width > 9 && metrics.stories >= 2 ? 0.24 : 0,
      })

      // Moderate rooftop RTU + residential exhaust vent clusters strictly inside roof deck
      const rtuPads =
        metrics.absArea > 140
          ? sampleRoofPads(points, indices, perimeter, {
              flatOnly: true,
              minInsetM: 2.2,
              minSpacingM: 7.5,
              maxCount: clamp(Math.floor(metrics.absArea / 600) + 1, 1, 5),
              seed: metrics.seed ^ 0x731,
            })
          : []

      for (let i = 0; i < rtuPads.length; i++) {
        const p = rtuPads[i]
        const rw = hashRange(1.65, 2.25, metrics.seed, 320 + i)
        const rh = hashRange(0.92, 1.24, metrics.seed, 330 + i)
        const rd = hashRange(1.3, 1.72, metrics.seed, 340 + i)
        const col = hashPick(RTU_TONES, metrics.seed, 350 + i)
        placeHvacRtu(batch, p.x, p.y - 0.03, p.z, metrics.primaryYaw, rw, rh, rd, col)
      }

      if (metrics.absArea > 100) {
        const ventPads = sampleRoofPads(points, indices, perimeter, {
          flatOnly: true,
          minInsetM: 1.5,
          minSpacingM: 5.0,
          maxCount: clamp(Math.floor(metrics.absArea / 550) + 1, 1, 4),
          seed: metrics.seed ^ 0x843,
        })
        for (let i = 0; i < ventPads.length; i++) {
          const v = ventPads[i]
          if (rtuPads.some((r) => (r.x - v.x) ** 2 + (r.z - v.z) ** 2 < 10.24)) continue
          const rad = hashRange(0.36, 0.46, metrics.seed, 370 + i)
          const vh = hashRange(0.4, 0.52, metrics.seed, 380 + i)
          placeRoofVent(batch, v.x, v.y - 0.03, v.z, metrics.primaryYaw, rad, vh, '#7a808a')
        }
      }
    } else if (metrics.absArea > 60) {
      // Pitched-roof garden apartments get flushed attic exhaust / plumbing vents along roof slopes
      const ventPads = sampleRoofPads(points, indices, perimeter, {
        flatOnly: false,
        minInsetM: 1.15,
        minSpacingM: 4.2,
        maxCount: clamp(Math.floor(metrics.absArea / 220) + 1, 1, 4),
        seed: metrics.seed ^ 0x957,
      })
      for (let i = 0; i < ventPads.length; i++) {
        const p = ventPads[i]
        const rad = hashRange(0.34, 0.44, metrics.seed, 410 + i)
        const vh = hashRange(0.36, 0.48, metrics.seed, 420 + i)
        placeRoofVent(batch, p.x, p.y - 0.05, p.z, metrics.primaryYaw, rad, vh, '#6e737d')
      }
    }
  },

  decorateWall(ctx: BuildingContext, wall: WallContext): void {
    const { metrics, palette, batch, map, shell, lit } = ctx
    const {
      w,
      half,
      yaw,
      yard,
      isFront,
      isPorch,
      isStreetFacing,
      hasSuiteFrontage,
      replaced,
      parkway,
      refaced,
      loc,
      pos,
      headroom,
      pave,
      rnd,
    } = wall
    const y = metrics.baseY
    const canDecorate = !replaced && !parkway && !refaced
    const detailed = isStreetFacing || yard < 20
    const { floorH, floors } = computeFloorPitch(metrics)
    const plan = ctx.lot.plan ?? ctx.lot.ring
    const { leftConcave, rightConcave, leftInset, rightInset } = edgeCornerConcavity(plan, wall.edge.i, metrics.area)

    // 1. Unified rhythmic apartment unit bay grid (lean spacing on distant non-street courtyard faces)
    const targetPitch = detailed ? (w > 28 ? 5.2 : 4.5) : w > 36 ? 7.8 : 6.4
    const maxBays = detailed ? 16 : 10
    const bayCount = w >= 3.6 ? clamp(Math.round(w / targetPitch), 1, maxBays) : 1
    const bayPitch = w / bayCount

    // Decide pier/pilaster divider indices on visible walls >= 8m (skip exterior piers at concave inside corners!)
    const pierIndices = new Set<number>()
    if (canDecorate && (detailed || yard < 32) && w >= 8.0 && bayCount >= 2) {
      if (!leftConcave) pierIndices.add(0)
      if (!rightConcave) pierIndices.add(bayCount)
      if (!hasSuiteFrontage) {
        const pierStride = bayCount > 10 ? 3 : bayCount > 4 ? 2 : 1
        for (let i = pierStride; i < bayCount; i += pierStride) {
          if (bayCount - i === 1 && pierStride > 1) continue
          pierIndices.add(i)
        }
      }
    }

    // Helper computing exact clear horizontal bounds for bay `i` (strictly clear of pier caps & concave inside corners)
    const bayBounds = (i: number): [number, number] => {
      const leftClear =
        i === 0 && leftConcave ? Math.max(0.24, leftInset + 0.16) : pierIndices.has(i) ? (i === 0 ? 0.5 : 0.28) : 0.18
      const rightClear =
        i + 1 === bayCount && rightConcave
          ? Math.max(0.24, rightInset + 0.16)
          : pierIndices.has(i + 1)
            ? i + 1 === bayCount
              ? 0.5
              : 0.28
            : 0.18
      return [-half + i * bayPitch + leftClear, -half + (i + 1) * bayPitch - rightClear]
    }
    // Wainscot bounds leave clean separation for the 2cm sloped cap outside pier plinths and concave corners
    const wainscotBounds = (i: number): [number, number] => {
      const leftClear =
        i === 0 && leftConcave ? leftInset + 0.02 : pierIndices.has(i) ? (i === 0 ? 0.495 : 0.26) : 0.04
      const rightClear =
        i + 1 === bayCount && rightConcave
          ? rightInset + 0.02
          : pierIndices.has(i + 1)
            ? i + 1 === bayCount
              ? 0.495
              : 0.26
            : 0.04
      return [-half + i * bayPitch + leftClear, -half + (i + 1) * bayPitch - rightClear]
    }
    // Upper stringcourse bounds butt crisply with a 5mm reveal against pier shafts and clear concave corners
    const segBounds = (i: number): [number, number] => {
      const leftClear =
        i === 0 && leftConcave ? leftInset : pierIndices.has(i) ? (i === 0 ? 0.43 : 0.19) : 0.04
      const rightClear =
        i + 1 === bayCount && rightConcave
          ? rightInset
          : pierIndices.has(i + 1)
            ? i + 1 === bayCount
              ? 0.43
              : 0.19
            : 0.04
      return [-half + i * bayPitch + leftClear, -half + (i + 1) * bayPitch - rightClear]
    }

    // 2. Assign special ground/vertical bay roles (mutually exclusive)
    // Primary lobby / breezeway entry bay on front/porch or long street-facing wings
    const lobbyCandidate =
      canDecorate &&
      !hasSuiteFrontage &&
      ((isFront || isPorch) || (isStreetFacing && w >= 18)) &&
      w >= 6.8 &&
      yard > 2.0 &&
      bayCount >= 2
    let lobbyBayIdx = -1
    let lobbyU = 0
    let lobbyPortalW = 0
    let lobbyDoorH = 0
    let hasLobbyAwning = false
    let suppressFloor1AboveLobby = false

    if (lobbyCandidate) {
      const candIdx = Math.floor(bayCount / 2)
      const [bl, br] = bayBounds(candIdx)
      const usableW = br - bl
      const cu = (bl + br) * 0.5
      const pw = clamp(usableW - 0.56, 1.35, 2.15)
      const dh = Math.min(2.24, headroom(cu, pw + 0.32) - 0.48)
      if (usableW >= 1.9 && dh >= 1.92) {
        lobbyBayIdx = candIdx
        lobbyU = cu
        lobbyPortalW = pw
        lobbyDoorH = dh
        const doorTop = 0.08 + dh + 0.16
        const awningW = Math.min(usableW - 0.12, pw + 0.72, 3.4)
        const availHead = headroom(cu, awningW)
        if (yard > 2.25 && awningW >= 1.65 && availHead >= doorTop + 0.62) {
          hasLobbyAwning = true
          // If story pitch is tight on multi-story buildings, clear floor-1 balcony/stringcourse above awning
          if (floors >= 2 && floorH - 0.24 < doorTop + 0.5) {
            suppressFloor1AboveLobby = true
          }
        }
      }
    }

    // Secondary stairwell / corridor vertical window stack on multi-story non-front walls
    let stairBayIdx = -1
    let hasServiceDoor = false
    let serviceDoorU = 0
    if (canDecorate && !hasSuiteFrontage && !isFront && !isPorch && floors >= 2) {
      if (bayCount >= 3) {
        const pickEnd = hashUnit(metrics.seed, wall.edgeIndex, 107) < 0.5 ? 0 : bayCount - 1
        if (pickEnd !== lobbyBayIdx) stairBayIdx = pickEnd
      } else if (bayCount === 1 && !isStreetFacing && w >= 4.0 && w <= 7.8 && hashUnit(metrics.seed, wall.edgeIndex, 109) < 0.55) {
        stairBayIdx = 0
      } else if (bayCount === 2 && !isStreetFacing && w >= 7.5 && hashUnit(metrics.seed, wall.edgeIndex, 111) < 0.5) {
        stairBayIdx = hashUnit(metrics.seed, wall.edgeIndex, 113) < 0.5 ? 0 : 1
      }

      if (stairBayIdx >= 0 && !isStreetFacing && w >= 6.8) {
        const [sl, sr] = bayBounds(stairBayIdx)
        const su = (sl + sr) * 0.5
        if (sr - sl >= 1.6 && headroom(su, 1.6) >= 2.85) {
          hasServiceDoor = true
          serviceDoorU = su
        }
      }
    }

    // 3. Emit structural vertical stucco piers/pilasters on bay dividers
    if (canDecorate && pierIndices.size > 0) {
      for (const idx of pierIndices) {
        const pu = -half + idx * bayPitch + (idx === 0 ? 0.24 : idx === bayCount ? -0.24 : 0)
        const topH = headroom(pu, 0.52)
        const yBot = hasSuiteFrontage ? 5.75 : Math.min(-0.1, map.height(...loc(pu, 0)) - y - 0.25)
        if (topH - yBot >= 2.0) {
          emitStuccoPier(shell, wall, pu, yBot, topH - 0.06, 0.36, 0.125, palette.wall, palette.wainscot, palette.trim)
        }
      }
    }

    // 4. Ground-floor stucco wainscot cleanly split around piers, lobby portal & rear exit door
    let wainscotTop = 0
    if (canDecorate && !hasSuiteFrontage && (detailed || yard < 32) && w >= 4.2) {
      const baseClearH = Math.min(0.74, headroom(0, Math.min(w - 0.4, 8)) - 2.15)
      if (baseClearH >= 0.42) {
        for (let i = 0; i < bayCount; i++) {
          const [s0, s1] = wainscotBounds(i)
          if (s1 - s0 < 0.72) continue
          const segMid = (s0 + s1) * 0.5
          if (headroom(segMid, s1 - s0) < 2.45) continue
          const yBot = Math.min(-0.1, map.height(...loc(segMid, 0)) - y - 0.25)

          if (i === lobbyBayIdx) {
            // Cleanly split wainscot around the recessed lobby portal + stoop
            const gap = lobbyPortalW * 0.5 + 0.26
            emitStuccoWainscot(shell, wall, s0, lobbyU - gap, yBot, baseClearH, 0.065, palette.wainscot, palette.trim)
            emitStuccoWainscot(shell, wall, lobbyU + gap, s1, yBot, baseClearH, 0.065, palette.wainscot, palette.trim)
          } else if (hasServiceDoor && i === stairBayIdx) {
            // Cleanly split wainscot around secondary stairwell exit door
            const gap = 0.68
            emitStuccoWainscot(shell, wall, s0, serviceDoorU - gap, yBot, baseClearH, 0.065, palette.wainscot, palette.trim)
            emitStuccoWainscot(shell, wall, serviceDoorU + gap, s1, yBot, baseClearH, 0.065, palette.wainscot, palette.trim)
          } else {
            emitStuccoWainscot(shell, wall, s0, s1, yBot, baseClearH, 0.065, palette.wainscot, palette.trim)
          }
        }
        wainscotTop = baseClearH + 0.095
      }
    }

    // 5. Building-wide balcony rhythm & guardrail style (lean on multi-wing / high-rise rear faces)
    const balconyPattern = Math.floor(hashUnit(metrics.seed, 201) * 3)
    const solidBalconyPanels = hashUnit(metrics.seed, 203) < 0.56
    const balconyDepth = clamp(Math.min(yard - 0.62, hashRange(0.86, 1.12, metrics.seed, 205)), 0.78, 1.12)
    const complexFootprint = ctx.edges.length > 36
    const canHostBalconies =
      canDecorate &&
      yard >= 1.65 &&
      floors >= 2 &&
      (isStreetFacing || (!complexFootprint && yard < 14))

    // Pre-verify outer road/parking/rail/concavity & cross-wall clearance for each eligible balcony bay
    // so curved/angled roads near wall ends and perpendicular concave corners never collide.
    const bayBalconyClear: boolean[] = new Array(bayCount).fill(false)
    if (canHostBalconies) {
      const roadT = balconyDepth + 0.04
      const ringT = balconyDepth + 0.14
      const leftBalcClear = leftConcave ? (balconyDepth + 0.14) * (leftInset / 0.14) : 0
      const rightBalcClear = rightConcave ? (balconyDepth + 0.14) * (rightInset / 0.14) : 0
      for (let i = 0; i < bayCount; i++) {
        if (i === stairBayIdx) continue
        const [bl, br] = bayBounds(i)
        const usableW = br - bl
        if (usableW < 2.35) continue
        const u = (bl + br) * 0.5
        const balcW = clamp(usableW - 0.16, 1.9, 3.15)
        const balcL = u - balcW * 0.5
        const balcR = u + balcW * 0.5
        if (leftConcave && balcL < -half + leftBalcClear) continue
        if (rightConcave && balcR > half - rightBalcClear) continue
        let ok = true
        for (const cu of [balcL, u, balcR]) {
          const [bx, bz] = loc(cu, roadT)
          const [rx, rz] = loc(cu, ringT)
          if (
            map.closest(bx, bz, 0).margin < 0.65 ||
            map.parking?.contains(bx, bz) ||
            map.rail?.occupied(bx, bz, 1.2) ||
            pointInRing(bx, bz, plan) ||
            pointInRing(rx, rz, plan) ||
            minDistToRing(rx, rz, plan) < ringT - 0.02
          ) {
            ok = false
            break
          }
        }
        bayBalconyClear[i] = ok
      }
    }

    const isBalconyBay = (i: number, floor: number): boolean => {
      if (!canHostBalconies || !bayBalconyClear[i] || floor < 1 || i === stairBayIdx) return false
      if (floor === 1 && i === lobbyBayIdx && suppressFloor1AboveLobby) return false
      const deckBot = floor * floorH - 0.18
      if (hasSuiteFrontage && deckBot < 5.75) return false
      if (bayCount === 1) return isStreetFacing
      if (bayCount === 2) return isStreetFacing || i === 0
      // Keep massive 6+ story mega-walls visually rhythmic and lean
      if (floors >= 6 || bayCount > 12) return i % 2 === (lobbyBayIdx >= 0 ? lobbyBayIdx % 2 : 0)
      if (balconyPattern === 0) return i % 2 === (lobbyBayIdx >= 0 ? lobbyBayIdx % 2 : 0)
      if (balconyPattern === 1) return i % 3 !== 1
      return i === 0 || i === bayCount - 1 || i === lobbyBayIdx || i % 3 === 0
    }

    // 6. Per-floor windows, upper-floor balconies, stairwell stacks & bay-split stringcourses
    const groundLow = Math.max(0.92, wainscotTop + 0.16)
    const skipDistantSliverWindows = !detailed && yard >= 25 && w < 3.4
    let highestWindowTop = 0

    for (let floor = 0; floor < floors; floor++) {
      const floorBase = floor * floorH
      const winDetailed = detailed && floor <= 3
      const emittedBalcBays = new Set<number>()

      for (let i = 0; i < bayCount; i++) {
        if (skipDistantSliverWindows) continue
        const [bl, br] = bayBounds(i)
        const usableW = br - bl
        if (usableW < 0.92) continue
        const u = (bl + br) * 0.5

        // Ground-floor lobby bay and service door bay are handled by dedicated entry builders below
        if (floor === 0 && (i === lobbyBayIdx || (hasServiceDoor && i === stairBayIdx))) continue

        // Deterministic interior illumination roll (warm lived-in multi-family variation)
        const warmProb =
          i === stairBayIdx ? 0.68 : isStreetFacing ? (floor >= 1 ? 0.5 : 0.44) : detailed ? 0.34 : 0.22
        const bright = rnd() < warmProb
        const glassList = bright ? WARM_GLASS : COOL_GLASS
        const glassColor = glassList[Math.floor(rnd() * glassList.length)]

        if (!canDecorate) continue

        // A. Secondary stairwell / corridor vertical window stack
        if (i === stairBayIdx) {
          const sw = clamp(usableW * 0.42, 0.78, 1.24)
          const availHead = headroom(u, sw + 0.26)
          const low = floor === 0 ? groundLow : floorBase + 0.44
          const sh =
            floor === 0
              ? Math.min(1.52, floorH - low - 0.5, availHead - low - 0.28)
              : Math.min(1.86, floorH - 0.86, availHead - low - 0.24)
          if (sh < 0.86) continue
          const cy = low + sh * 0.5
          if (hasSuiteFrontage && low < 5.75) continue
          if (availHead < cy + sh * 0.5 + 0.22) continue

          emitRecessedWindow(shell, lit, wall, {
            u,
            cy,
            width: sw,
            height: sh,
            style: 'office',
            frameColor: palette.frame,
            trimColor: palette.trim,
            glassColor,
            isBright: bright,
            detailed: winDetailed,
            seed: metrics.seed + wall.edgeIndex * 101 + floor * 31 + i * 7,
          })
          highestWindowTop = Math.max(highestWindowTop, low + sh)
          continue
        }

        // B. Upper-floor balcony module + tall recessed patio slider glazing
        if (isBalconyBay(i, floor) && usableW >= 2.35) {
          const balcW = clamp(usableW - 0.16, 1.9, 3.15)
          const balcL = u - balcW * 0.5
          const balcR = u + balcW * 0.5
          const sliderW = clamp(balcW - 0.52, 1.25, 2.32)
          const sliderLow = floorBase + 0.14
          const sliderH = Math.min(2.02, floorH - 0.82)
          const availHead = headroom(u, balcW + 0.18)

          if (sliderH >= 1.45 && availHead >= sliderLow + sliderH + 0.28 && (!hasSuiteFrontage || sliderLow >= 5.75)) {
            const leanBalc = !isStreetFacing || floor >= 4
            emitBalconyModule(shell, wall, {
              balcL,
              balcR,
              deckY: floorBase,
              depth: balconyDepth,
              solidPanel: solidBalconyPanels,
              lean: leanBalc,
              slabColor: palette.trim,
              fasciaColor: palette.accent,
              railColor: palette.frame,
              panelColor: palette.accent,
            })

            emitRecessedWindow(shell, lit, wall, {
              u,
              cy: sliderLow + sliderH * 0.5,
              width: sliderW,
              height: sliderH,
              style: 'residential',
              frameColor: palette.frame,
              trimColor: palette.trim,
              glassColor,
              isBright: bright,
              detailed: winDetailed,
              seed: metrics.seed + wall.edgeIndex * 103 + floor * 37 + i * 11,
            })
            emittedBalcBays.add(i)
            highestWindowTop = Math.max(highestWindowTop, sliderLow + sliderH)
            continue
          }
        }

        // C. Standard recessed apartment residential window (strictly above wainscot cap on ground floor)
        const winW = clamp((usableW - 0.44) * 0.78, 0.84, detailed ? 2.4 : 2.15)
        if (winW < 0.82) continue
        const availHead = headroom(u, winW + 0.34)
        const winLow = floor === 0 ? groundLow : floorBase + (floorH >= 3.05 ? 0.82 : 0.74)
        const maxH = floor === 0 ? Math.min(1.42, floorH - winLow - 0.52) : Math.min(1.38, floorH - (winLow - floorBase) - 0.56)
        const winH = Math.min(maxH, availHead - winLow - 0.26)
        if (winH < 0.84) continue
        const cy = winLow + winH * 0.5
        if (hasSuiteFrontage && winLow < 5.75) continue
        if (availHead < cy + winH * 0.5 + 0.24) continue

        emitRecessedWindow(shell, lit, wall, {
          u,
          cy,
          width: winW,
          height: winH,
          style: 'residential',
          frameColor: palette.frame,
          trimColor: palette.trim,
          glassColor,
          isBright: bright,
          detailed: winDetailed,
          seed: metrics.seed + wall.edgeIndex * 97 + floor * 29 + i * 13,
        })
        highestWindowTop = Math.max(highestWindowTop, winLow + winH)
      }

      // Horizontal floor stringcourse bands strictly split between piers AND skipped on balcony bays
      // (on distant non-street walls, accent only primary podium/alternating bands to stay lean)
      if (canDecorate && floor >= 1 && w >= 4.4 && (detailed || floor === 1 || floor % 2 === 1)) {
        const bandBot = floorBase - 0.16
        const bandTop = floorBase - 0.02
        if (!hasSuiteFrontage || bandBot >= 5.75) {
          for (let i = 0; i < bayCount; i++) {
            if (emittedBalcBays.has(i)) continue
            if (floor === 1 && i === lobbyBayIdx && suppressFloor1AboveLobby) continue
            const [s0, s1] = segBounds(i)
            if (s1 - s0 < 0.75) continue
            if (headroom((s0 + s1) * 0.5, s1 - s0) < bandTop + 0.45) continue
            emitWallBox(shell, pos, s0, s1, bandBot, bandTop, 0.015, 0.082, palette.accent, {
              skipBack: true,
            })
          }
        }
      }
    }

    // 7. Ground-floor lobby / breezeway entry assembly (portal, modest canopy/awning, sconces, planters)
    if (lobbyBayIdx >= 0 && canDecorate && !hasSuiteFrontage) {
      const [bl, br] = bayBounds(lobbyBayIdx)
      const usableW = br - bl
      const stepBot = Math.min(-0.14, map.height(...loc(lobbyU, 0.35)) - y - 0.16)

      emitLobbyPortal(shell, lit, wall, {
        u: lobbyU,
        portalW: lobbyPortalW,
        doorH: lobbyDoorH,
        stepBot,
        trimColor: palette.trim,
        doorColor: palette.door,
        frameColor: palette.frame,
        stoopColor: '#9f9893',
      })

      // Modest covered entry awning or cantilevered blade canopy strictly clear of floor-1 slab/windows
      if (hasLobbyAwning) {
        const doorTop = 0.08 + lobbyDoorH + 0.16
        const awningW = Math.min(usableW - 0.12, lobbyPortalW + 0.72, 3.4)
        const awningDepth = clamp(yard - 1.05, 0.76, 1.18)
        const awningY = doorTop + 0.04
        const maxCeil =
          floors >= 2 && !suppressFloor1AboveLobby
            ? floorH - 0.22
            : Math.min(headroom(lobbyU, awningW) - 0.18, floors >= 2 ? floorH + 0.58 : doorTop + 0.72)
        const awningH = Math.min(0.54, maxCeil - awningY)

        if (awningH >= 0.34) {
          const useBladeCanopy = metrics.stories >= 4 || (metrics.isFlatRoof && hashUnit(metrics.seed, 503) < 0.55)
          const [ax, ay, az] = pos(lobbyU, awningY, 0.02)
          if (useBladeCanopy) {
            placeCanopyBlade(batch, ax, ay, az, yaw, awningW, awningH, awningDepth, palette.frame)
          } else {
            placeAwningSlope(batch, ax, ay, az, yaw, awningW, awningH, awningDepth, palette.awning)
          }
        }
      }

      // Flanking warm architectural entry sconces (strictly inside bay bounds, clear of piers)
      const sconceY = 0.08 + lobbyDoorH - 0.36
      for (const side of [-1, 1] as const) {
        const su = lobbyU + side * (lobbyPortalW * 0.5 + 0.24)
        if (su < bl + 0.1 || su > br - 0.1) continue
        if (headroom(su, 0.26) < sconceY + 0.3) continue
        const [sx, sy, sz] = pos(su, sconceY, 0.02)
        placeWallSconce(batch, sx, sy, sz, yaw, 0.18, 0.32, 0.19, palette.frame, '#ffd896')
      }

      // Flanking precast entry planters when setback is safely clear of stoop, walkway, roads & L-wings
      if (yard > 2.35) {
        const planterCol = hashPick([palette.trim, palette.wainscot, '#b08770'], metrics.seed, 511)
        for (const side of [-1, 1] as const) {
          const pu = lobbyU + side * (lobbyPortalW * 0.5 + 0.64)
          if (Math.abs(pu) > half - 0.55) continue
          const [px, pz] = loc(pu, 0.62)
          if (
            !pointInRing(px, pz, plan) &&
            map.closest(px, pz, 0).margin > 1.35 &&
            !map.parking?.contains(px, pz) &&
            !map.driveways.contains(px, pz, 0.5) &&
            !map.rail?.occupied(px, pz, 1.5) &&
            !ctx.hasFrontageSurvey?.(map, px, pz)
          ) {
            placePlanter(batch, px, map.height(px, pz), pz, yaw, 0.66, 0.56, 0.66, planterCol)
          }
        }
      }

      // Straight entry approach walkway ONLY when front directly faces a non-parking public street
      if (isFront && wall.edge.score > 0.86 && yard > 1.6 && yard < 14) {
        const hit = map.closest(...loc(lobbyU, 0), 0)
        if (!hit.seg.road.parking) {
          pave(lobbyU, 1.45, '#9d9590')
        }
      }
    }

    // 8. Secondary rear/side stairwell exit door
    if (hasServiceDoor && canDecorate && !hasSuiteFrontage) {
      const yBot = Math.min(-0.04, map.height(...loc(serviceDoorU, 0)) - y - 0.08)
      emitSecondaryExitDoor(shell, batch, wall, serviceDoorU, yBot, palette.frame, palette.door)
    }

    // 9. Louvered gable attic vent under pitched roof peaks
    if (canDecorate && !metrics.isFlatRoof && metrics.flatRoofRatio <= 0.55 && w >= 4.2 && detailed) {
      let peakH = 0
      let peakU = 0
      for (const [u0, u1, h0, h1] of wall.runs) {
        if (h0 > peakH) {
          peakH = h0
          peakU = u0
        }
        if (h1 > peakH) {
          peakH = h1
          peakU = u1
        }
      }
      const minGableBase = Math.max(highestWindowTop + 0.35, floors * floorH - 0.65)
      if (
        peakH > minGableBase + 0.92 &&
        Math.abs(peakU) < half - 0.88 &&
        headroom(peakU, 0.95) >= peakH - 0.28
      ) {
        const [gx, gy, gz] = pos(peakU, peakH - 0.64, 0.02)
        placeGableVent(batch, gx, gy, gz, yaw, 0.78, 0.62, palette.trim)
      }
    }

    // 10. Corner rain downspouts (deduplicated across shared corners via ctx.state.downspouts, clear of piers & balconies)
    const maxDownspouts = metrics.absArea > 2500 ? 4 : 3
    if (canDecorate && !hasSuiteFrontage && ctx.state.downspoutCount < maxDownspouts && w >= 5.5) {
      const prefSide = hashUnit(metrics.seed, wall.edgeIndex, 601) < 0.5 ? -1 : 1
      for (const side of [prefSide, -prefSide] as const) {
        const endBay = side < 0 ? 0 : bayCount - 1
        const hasCornerPier = side < 0 ? pierIndices.has(0) : pierIndices.has(bayCount)
        const du = side * (half - (hasCornerPier ? 0.54 : 0.24))
        // Avoid grazing an end-bay projecting balcony slab when a corner pier forces the downspout inward
        if (hasCornerPier && isBalconyBay(endBay, 1)) {
          const [ebl, ebr] = bayBounds(endBay)
          const balcHalfW = clamp(ebr - ebl - 0.16, 1.9, 3.15) * 0.5
          const endCenter = (ebl + ebr) * 0.5
          if (Math.abs(du - endCenter) < balcHalfW + 0.12) continue
        }
        const eaveH = headroom(du, 0.36)
        if (eaveH > 2.6 && eaveH < 20) {
          const [dx, dz] = loc(du, 0.02)
          const tooClose = ctx.state.downspouts.some(([ox, oz]) => (ox - dx) ** 2 + (oz - dz) ** 2 < 9.0)
          if (!tooClose) {
            const gY = map.height(dx, dz)
            const runH = y + eaveH - gY - 0.16
            if (runH > 2.1) {
              placeDownspout(batch, dx, gY, dz, yaw, runH, palette.coping)
              ctx.state.downspouts.push([dx, dz])
              ctx.state.downspoutCount++
              break
            }
          }
        }
      }
    }

    // 11. Discreet side/rear-yard split-system AC condensers (strictly non-street-facing & outside footprint!)
    if (
      !ctx.state.hasAcUnit &&
      canDecorate &&
      !isFront &&
      !isPorch &&
      !isStreetFacing &&
      wall.edge.score < -0.05 &&
      w >= 5.0 &&
      yard > 2.8 &&
      hashUnit(metrics.seed, wall.edgeIndex, 655) < 0.72
    ) {
      const unitCount = metrics.absArea > 850 && w >= 10 ? 3 : metrics.absArea > 420 && w >= 7.5 ? 2 : 1
      const baseU = hashRange(-half + 1.6, half - 1.6 - (unitCount - 1) * 1.18, metrics.seed, wall.edgeIndex, 659)
      let placedAny = false
      for (let k = 0; k < unitCount; k++) {
        const au = baseU + k * 1.18
        if (Math.abs(au) > half - 0.9) continue
        if (hasServiceDoor && Math.abs(au - serviceDoorU) < 1.35) continue
        const [ax, az] = loc(au, 0.62)
        const acHit = map.closest(ax, az, 0)
        const acMargin = acHit.margin
        const acAlign =
          ((acHit.x - ax) * wall.s + (acHit.z - az) * wall.c) /
          Math.max(0.01, Math.hypot(acHit.x - ax, acHit.z - az))
        if (
          !pointInRing(ax, az, plan) &&
          acMargin > 1.9 &&
          acMargin >= metrics.roadDist - 0.5 &&
          !(acMargin < 15 && acAlign > 0.25) &&
          !map.parking?.contains(ax, az) &&
          !map.driveways.contains(ax, az, 0.5) &&
          !map.rail?.occupied(ax, az, 1.5) &&
          !ctx.hasFrontageSurvey?.(map, ax, az)
        ) {
          placeAcCondenser(batch, ax, map.height(ax, az), az, yaw, '#9ba2a8')
          placedAny = true
        }
      }
      if (placedAny) ctx.state.hasAcUnit = true
    }
  },

  decorateLot(ctx: BuildingContext): void {
    const { lot, metrics, frontEdge, porchEdge, batch, map, decor, plant, hasFrontageSurvey, state } = ctx
    const entryEdge = frontEdge ?? porchEdge
    if (!entryEdge || entryEdge.width < 5.0) return

    const plan = lot.plan ?? lot.ring
    const { mx, mz, width: w, s, c, yaw } = entryEdge
    const half = w * 0.5
    const yard = map.closest(mx, mz, 0).margin
    if (yard < 2.8 || yard > 22) return

    const loc = (u: number, t: number): Point2 => [mx + u * c + t * s, mz - u * s + t * c]
    const isClearLotSpot = (x: number, z: number, minRoadMargin: number, minWallGap: number): boolean => {
      if (map.closest(x, z, 0).margin < minRoadMargin) return false
      if (map.parking?.contains(x, z)) return false
      if (map.driveways.contains(x, z, 0.85)) return false
      if (map.rail?.occupied(x, z, 1.5)) return false
      if (hasFrontageSurvey?.(map, x, z)) return false
      if (hitsHardPaving(x, z, decor.paving, 0.65)) return false
      if (pointInRing(x, z, plan)) return false
      if (minDistToRing(x, z, plan) < minWallGap) return false
      return true
    }

    // 1. Small multi-unit curbside/entry-yard mailbox cluster (2-3 grouped posts, strictly clear of roads/walkways)
    let mailboxClusterCenter: Point2 | undefined
    if (!state.hasMailbox && yard > 3.4 && w >= 6.0) {
      const side = hashUnit(metrics.seed, 901) < 0.5 ? 1 : -1
      const clusterCount = metrics.absArea > 900 ? 3 : 2
      const clusterU = side * clamp(w * 0.28, 2.2, half - 1.1)
      const clusterT = clamp(yard * 0.44, 1.85, yard - 1.55)
      const mbColor = hashPick(MAILBOX_TONES, metrics.seed, 907)
      const coords: Point2[] = []
      let allClear = true

      for (let k = 0; k < clusterCount; k++) {
        const offset = (k - (clusterCount - 1) * 0.5) * 0.56
        const [bx, bz] = loc(clusterU + offset, clusterT)
        if (!isClearLotSpot(bx, bz, 1.45, 1.05)) {
          allClear = false
          break
        }
        coords.push([bx, bz])
      }

      if (allClear && coords.length > 0) {
        for (const [bx, bz] of coords) {
          placeMailbox(batch, bx, map.height(bx, bz), bz, yaw, mbColor)
        }
        mailboxClusterCenter = loc(clusterU, clusterT)
        state.hasMailbox = true
      }
    }

    // 2. Subtle entry-yard foundation shrubs & optional courtyard accent tree (strictly clear of entry walkways)
    const shrubRowT = Math.min(1.45, yard * 0.36)
    if (shrubRowT >= 1.05 && w >= 6.5) {
      for (const side of [-1, 1] as const) {
        const startU = side * 2.4
        const endU = side * (half - 0.85)
        const lo = Math.min(startU, endU)
        const hi = Math.max(startU, endU)
        if (hi - lo < 0.9) continue
        const count = Math.min(4, Math.max(1, Math.floor((hi - lo) / 1.35)))
        for (let k = 0; k < count; k++) {
          const su = lo + ((k + 0.5) / count) * (hi - lo)
          const [px, pz] = loc(su, shrubRowT)
          if (mailboxClusterCenter && Math.hypot(px - mailboxClusterCenter[0], pz - mailboxClusterCenter[1]) < 1.35) {
            continue
          }
          if (!isClearLotSpot(px, pz, 1.85, 0.85)) continue
          const sh = hashRange(0.76, 1.18, metrics.seed, 940 + (side > 0 ? 10 : 0) + k)
          plant(px, pz, sh, 'shrub')
        }
      }
    }

    // Occasional slender Bay Area accent cypress/palm in roomy entry yards
    if (yard > 5.4 && w >= 10 && hashUnit(metrics.seed, 971) < 0.42) {
      const side = hashUnit(metrics.seed, 973) < 0.5 ? -1 : 1
      const tu = side * clamp(w * 0.36, 3.2, half - 1.2)
      const tt = clamp(yard * 0.52, 2.4, yard - 2.3)
      const [tx, tz] = loc(tu, tt)
      const clearOfMailboxes =
        !mailboxClusterCenter || Math.hypot(tx - mailboxClusterCenter[0], tz - mailboxClusterCenter[1]) > 2.2
      if (clearOfMailboxes && isClearLotSpot(tx, tz, 2.4, 1.75)) {
        const treeKind = hashUnit(metrics.seed, 977) < 0.72 ? 'cypress' : 'palm'
        const treeH = hashRange(4.4, 7.6, metrics.seed, 979)
        plant(tx, tz, treeH, treeKind)
      }
    }
  },
}
