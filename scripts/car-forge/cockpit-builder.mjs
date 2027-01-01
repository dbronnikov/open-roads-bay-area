// Bespoke 3D Cockpit GLB Forge!
// Builds true-to-life, car-specific 3D interiors in exact vehicle coordinates
// (Y-up, ground Y=0, front -Z, rear +Z, LHD driver left -X, RHD +X, center-seat 0).
// Emits clean live-bound nodes matching @car-engine's glbCockpit.ts contract:
//   - steering_wheel (pre-tilted by -seat.tilt so tilted column Z-rotation spins cleanly with zero wobble!)
//   - gauge_cluster (perspective-calibrated through the open upper wheel window with [0..1] UVs!)
//   - center_screen (clean [0..1] UVs facing driver for live 16:9 infotainment/telemetry/Waymo/MDT!)
//   - mirror_left & mirror_right (clean [0..1] UVs nestled inside sleek lofted aerodynamic wing mirrors!)
import { SceneNodeBuilder } from './glb-writer.mjs'

const lerp = (a, b, t) => a + (b - a) * t
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))

// Add a crisp flat quad facing +Z (toward driver), rotated by pitchX and yawY, with exact [0..1] UVs
function addScreenQuad(node, matName, w, h, rotX = 0, rotY = 0) {
  const part = node.part(matName, 10)
  const hw = w * 0.5, hh = h * 0.5
  const cX = Math.cos(rotX), sX = Math.sin(rotX)
  const cY = Math.cos(rotY), sY = Math.sin(rotY)
  const xf = (x, y, z) => {
    const y1 = y * cX - z * sX
    const z1 = y * sX + z * cX
    const x2 = x * cY + z1 * sY
    const z2 = -x * sY + z1 * cY
    return [x2, y1, z2]
  }
  const bl = xf(-hw, -hh, 0)
  const br = xf( hw, -hh, 0)
  const tr = xf( hw,  hh, 0)
  const tl = xf(-hw,  hh, 0)
  // CCW from +Z: bl -> br -> tr -> tl with standard UVs (0,0)=BL, (1,0)=BR, (1,1)=TR, (0,1)=TL
  part.addQuad(bl, br, tr, tl, [0, 0], [1, 0], [1, 1], [0, 1], 0)
}

// Add a smooth lofted aerodynamic wing mirror pod (teardrop outer shell tapering smoothly outward)
function addAeroWingMirror(paintPart, trimPart, side, mx, my, mz, cabinW) {
  // Streamlined swept A-pillar sail mount + tapered stalk
  const sailX = side * (cabinW + 0.008)
  const stalkPts = [
    [sailX, my - 0.036, mz - 0.015],
    [lerp(sailX, mx, 0.55), my - 0.022, mz - 0.008],
    [mx - side * 0.03, my - 0.008, mz - 0.004],
  ]
  trimPart.addTube(stalkPts, (t) => lerp(0.022, 0.015, t), 12, false, true)
  // Gloss black triangular mirror base sail
  trimPart.addBeveledBox(sailX, my - 0.032, mz - 0.015, 0.036, 0.055, 0.088, 0.008)

  // Sculpted aerodynamic 5-ring mirror housing lofted along X (inner -> outer tip)
  // Ring cross-section in YZ: rounded nose at -Z, gently curved top/bottom, recessed flat lip at +Z
  const yaw = -side * 0.14
  const cY = Math.cos(yaw), sY = Math.sin(yaw)
  const toWorld = (lx, ly, lz) => [
    mx + lx * cY + lz * sY,
    my + ly,
    mz - lx * sY + lz * cY,
  ]
  const stations = [
    { x: -0.072, ry: 0.028, rzF: 0.036, rzB: 0.024, dy: -0.005 },
    { x: -0.048, ry: 0.043, rzF: 0.056, rzB: 0.036, dy: 0.0 },
    { x:  0.005, ry: 0.046, rzF: 0.062, rzB: 0.038, dy: 0.003 },
    { x:  0.052, ry: 0.039, rzF: 0.052, rzB: 0.034, dy: 0.002 },
    { x:  0.078, ry: 0.022, rzF: 0.032, rzB: 0.022, dy: -0.003 },
  ]
  const radial = 14
  const rings = stations.map((st) => {
    const lx = side * st.x
    const ring = []
    for (let i = 0; i < radial; i++) {
      // Progress CCW from +X when side > 0 (or reversed when side < 0 so outward normal is preserved)
      const th = (i / radial) * Math.PI * 2
      const cs = Math.cos(th)
      const sn = Math.sin(th)
      const lz = cs >= 0 ? cs * st.rzB : cs * st.rzF
      const ly = st.dy + (-sn) * st.ry
      ring.push(toWorld(lx, ly, lz))
    }
    return side > 0 ? ring : ring.reverse()
  })
  paintPart.addLoft(rings, true, true, true)
  // Dark slim mirror bezel ring facing +Z
  trimPart.addBeveledBox(mx, my, mz + 0.032, 0.132, 0.074, 0.014, 0.005, 0, yaw, 0)
}

// Build a smooth, high-craft steering wheel centered at local (0,0,0), pre-tilted by -tilt around X
// so glbCockpit.ts's tilted column Z-spin rotates the rim purely in its own plane with ZERO wobble!
function buildSteeringWheel(wheelNode, style, diameter, tilt, accentMat = 'accent_red') {
  const R = diameter * 0.5
  const rimR = style === 'kei' ? 0.013 : 0.0155
  const bossR = style === 'f40' || style === 'kei' ? 0.042 : 0.047
  const rimMat = style === 'alcantara' || style === 'gt3' || style === 'c8' ? 'alcantara' : 'leather_wheel'
  const rim = wheelNode.part(rimMat, 48)
  const hub = wheelNode.part('leather_wheel', 42)
  const metal = wheelNode.part('metal_brushed', 36)
  const darkMetal = wheelNode.part('dark_metal', 36)
  const accent = wheelNode.part(accentMat, 32)
  const carbon = wheelNode.part('carbon', 32)
  const cT = Math.cos(-tilt), sT = Math.sin(-tilt)
  const tiltPt = ([x, y, z]) => [x, y * cT - z * sT, y * sT + z * cT]

  // Helper: smooth circular cylinder tilted into the wheel plane (replaces chunky box hub!)
  const addWheelDisk = (part, cx, cy, z0, z1, r0, r1, segs = 24) => {
    const ring0 = []
    const ring1 = []
    for (let i = 0; i < segs; i++) {
      const th = (i / segs) * Math.PI * 2
      const cs = Math.cos(th), sn = Math.sin(th)
      ring0.push(tiltPt([cx + cs * r0, cy + sn * r0, z0]))
      ring1.push(tiltPt([cx + cs * r1, cy + sn * r1, z1]))
    }
    part.addLoft([ring0, ring1], true, true, true)
  }

  // Smooth 48-segment rim perimeter loop (14 radial tube segs -> silky curved grip!)
  const segs = 48
  const pts = []
  for (let i = 0; i < segs; i++) {
    const th = (i / segs) * Math.PI * 2
    let x = Math.cos(th) * R
    let y = Math.sin(th) * R
    if (style === 'squircle' || style === 'c8' || style === 'cybertruck') {
      const sx = Math.sign(x), sy = Math.sign(y)
      const ax = Math.abs(Math.cos(th)), ay = Math.abs(Math.sin(th))
      x = sx * Math.pow(ax, 0.76) * R * 1.04
      y = sy * Math.pow(ay, 0.76) * R * (style === 'cybertruck' ? 0.80 : 0.88)
    } else if (style === 'flat_bottom' || style === 'gt3' || style === 'alcantara') {
      if (y < -R * 0.80) y = -R * 0.80
    }
    pts.push(tiltPt([x, y, 0]))
  }
  rim.addTube(pts, rimR, 14, true, false)

  // Helper to emit a sculpted beveled bar in wheel-local frame tilted by -tilt around X
  const wBox = (part, x, y, z, sx, sy, sz, bev = 0.005, rz = 0) => {
    const [tx, ty, tz] = tiltPt([x, y, z])
    part.addBeveledBox(tx, ty, tz, sx, sy, sz, bev, -tilt, 0, rz)
  }

  // 12 o'clock motorsport center stripe
  if (style === 'gt3' || style === 'alcantara' || style === 'c8' || style === 'flat_bottom') {
    const topY = style === 'c8' ? R * 0.88 : R
    const stripePts = []
    for (let k = -2; k <= 2; k++) {
      const a = Math.PI * 0.5 + k * 0.032
      stripePts.push(tiltPt([Math.cos(a) * R, Math.sin(a) * (style === 'c8' ? R * 0.88 : R), 0]))
    }
    accent.addTube(stripePts, rimR + 0.0012, 12, false, true)
  }

  // Sleek circular sculpted horn / airbag boss + brushed metallic trim ring + emblem
  addWheelDisk(hub, 0, -0.008, -0.036, 0.012, bossR * 1.06, bossR * 0.96, 28)
  addWheelDisk(metal, 0, -0.008, 0.008, 0.016, bossR * 0.76, bossR * 0.72, 24)
  addWheelDisk(hub, 0, -0.008, 0.012, 0.018, bossR * 0.68, bossR * 0.65, 24)
  addWheelDisk(accent, 0, -0.008, 0.016, 0.022, bossR * 0.28, bossR * 0.24, 18)

  // Slim tapered spokes angled slightly below horizontal so upper 180° gauge window stays WIDE OPEN!
  const spokeMat = style === 'c8' || style === 'gt3' ? carbon : style === 'f40' || style === 'retro' ? metal : darkMetal
  if (style === 'kei') {
    wBox(spokeMat, -R * 0.52, -0.028, -0.012, R * 0.72, 0.022, 0.018, 0.005, 0.16)
    wBox(spokeMat,  R * 0.52, -0.028, -0.012, R * 0.72, 0.022, 0.018, 0.005, -0.16)
  } else if (style === 'cruiser') {
    for (const [ang, len] of [[-0.14, 0.72], [Math.PI + 0.14, 0.72], [-1.15, 0.72], [-Math.PI + 1.15, 0.72]]) {
      const mx = Math.cos(ang) * R * 0.50, my = Math.sin(ang) * R * 0.50 - 0.008
      wBox(spokeMat, mx, my, -0.012, R * len * 0.72, 0.026, 0.020, 0.006, ang)
    }
  } else {
    // Left & right spokes angled slightly downward (-7 deg) for maximum gauge sightline clearance!
    wBox(spokeMat, -R * 0.52, -0.022, -0.012, R * 0.68, 0.028, 0.019, 0.006, 0.12)
    wBox(spokeMat,  R * 0.52, -0.022, -0.012, R * 0.68, 0.028, 0.019, 0.006, -0.12)
    // Split twin-strut 6 o'clock lower spoke (classic motorsport/modern OEM look!)
    wBox(spokeMat, -0.018, -R * 0.50, -0.012, 0.016, R * 0.62, 0.019, 0.004, -0.06)
    wBox(spokeMat,  0.018, -R * 0.50, -0.012, 0.016, R * 0.62, 0.019, 0.004,  0.06)
    wBox(metal,    0,      -R * 0.74, -0.008, 0.044, 0.016, 0.016, 0.004, 0)
    // Compact thumb scroll wheels / controls on outer spokes
    wBox(metal, -R * 0.52, -0.018, 0.002, 0.036, 0.018, 0.010, 0.004, 0.12)
    wBox(metal,  R * 0.52, -0.018, 0.002, 0.036, 0.018, 0.010, 0.004, -0.12)
    // Motorsport drive-mode rotary dial + outer fingertip shift paddles (kept cleanly clear of gauge window!)
    if (style === 'gt3' || style === 'c8' || style === 'alcantara') {
      addWheelDisk(accent,  R * 0.30, -R * 0.28, -0.002, 0.016, 0.014, 0.012, 16)
      addWheelDisk(darkMetal, -R * 0.30, -R * 0.28, -0.002, 0.016, 0.014, 0.012, 16)
      wBox(metal, -R * 0.74, -0.005, -0.044, 0.028, 0.064, 0.007, 0.003)
      wBox(metal,  R * 0.74, -0.005, -0.044, 0.028, 0.064, 0.007, 0.003)
    }
  }
  return { rimR, bossR }
}

export function buildCockpitScene(hero) {
  const root = new SceneNodeBuilder('cockpit_root')
  const { width, height, cowlZ, headerZ, cowlY, seat, cockpitArchetype } = hero
  const halfW = width * 0.5
  const cabinW = halfW * 0.88
  const isCenterSeat = Math.abs(seat.left) < 0.05
  const isRhd = !isCenterSeat && seat.left < 0
  const xDrv = isCenterSeat ? 0 : -seat.left
  const yEye = seat.height
  const zEye = seat.aft

  const dash = root.child('cabin_interior')
  // Use `cowl_leather` (clean dark charcoal leather — never triggers wood regex!)
  const pad = dash.part('cowl_leather', 36)
  const trim = dash.part('trim', 28)
  const bezel = dash.part('screen_bezel', 24)
  const metal = dash.part('metal_brushed', 32)
  const carbon = dash.part('carbon', 28)
  const redAlc = dash.part('accent_stitch', 28)
  const alc = dash.part('alcantara', 32)
  const paint = dash.part('paint', 42)
  const accRed = dash.part('accent_red', 28)
  const accYel = dash.part('accent_yellow', 28)
  const usesWood =
    cockpitArchetype === 'rivian-dual-wood' ||
    cockpitArchetype === 'tesla-minimalist' ||
    cockpitArchetype === 'luxury-suv-wide' ||
    cockpitArchetype === 'classic-gt-wood' ||
    cockpitArchetype === 'rolls-luxury-wood'
  const wood = usesWood ? dash.part('wood_walnut', 28) : null

  // Steering wheel hub geometry (calibrated to exact seat eye position)
  const wheelY = yEye - seat.drop
  const wheelZ = zEye - seat.reach
  const tilt = seat.tilt
  const wheelStyleMap = {
    'tesla-minimalist': 'flat_bottom',
    'tesla-cybertruck': 'cybertruck',
    'rivian-dual-wood': 'flat_bottom',
    'lucid-glass-cockpit': 'flat_bottom',
    'waymo-autonomous': 'sport',
    'r34-mfd-cockpit': 'sport',
    'jdm-rotary-cockpit': 'retro',
    'jdm-80s-analog': 'retro',
    'supra-wrap-cockpit': 'sport',
    'honda-type-r-cockpit': 'alcantara',
    'porsche-5dial': 'gt3',
    'porsche-taycan-curved': 'gt3',
    'ferrari-f40-carbon': 'f40',
    'mclaren-f1-center': 'f40',
    'supercar-f1-tft': 'gt3',
    'hypercar-analog': 'gt3',
    'lambo-wedge-cockpit': 'retro',
    'c8-fighter-cockpit': 'c8',
    'mustang-dual-screen': 'flat_bottom',
    'muscle-retro-chrome': 'retro',
    'classic-gt-wood': 'retro',
    'rolls-luxury-wood': 'cruiser',
    'luxury-suv-wide': 'sport',
    'police-interceptor': 'cruiser',
    'bus-commercial': 'cruiser',
    'kei-retro': 'kei',
    'kei-pickup-util': 'kei',
    'euro-driver-cockpit': 'sport',
    'jdm-sport-analog': 'sport',
    'commuter-practical': 'sport',
  }
  const wheelStyle = wheelStyleMap[cockpitArchetype] || 'sport'
  const R = seat.diameter * 0.5
  const rimR = wheelStyle === 'kei' ? 0.013 : 0.0155
  const bossR = wheelStyle === 'f40' || wheelStyle === 'kei' ? 0.042 : 0.047

  // =========================================================================
  // EXACT PERSPECTIVE SIGHTLINE CALIBRATION THROUGH THE STEERING WHEEL WINDOW!
  // Guarantees 100% unobstructed gauge visibility on ALL 30 cars (zero rim overlap!).
  // =========================================================================
  const isTeslaNoBinnacle = cockpitArchetype === 'tesla-minimalist' || cockpitArchetype === 'tesla-cybertruck'
  const gz = zEye - Math.max(seat.cluster, seat.reach + 0.21)

  // Ray from driver eye through underside of top rim (with 12mm air gap) -> projected to gz
  const yRimInner = wheelY + R * Math.cos(tilt) - rimR - 0.012
  const zRimInner = wheelZ - R * Math.sin(tilt)
  const yWinTop = yEye + ((yRimInner - yEye) / Math.max(0.2, zEye - zRimInner)) * (zEye - gz)

  // Ray from driver eye through top of circular horn boss (with 24mm air gap so bottom speedo line is 100% clear!)
  const yBossTop = wheelY + bossR * Math.cos(tilt) + 0.024
  const zBossTop = wheelZ - bossR * Math.sin(tilt)
  const yWinBot = yEye + ((yBossTop - yEye) / Math.max(0.2, zEye - zBossTop)) * (zEye - gz)

  const winH = Math.max(0.095, yWinTop - yWinBot)
  const gh = clamp(winH * 0.88, 0.095, 0.132)
  const gy = (yWinTop + yWinBot) * 0.5 + 0.004

  // Dash top sits cleanly below cowl/windshield sightline and frames the cluster smoothly
  const dashBackZ = gz - 0.032
  const dashFrontZ = Math.min(cowlZ - 0.05, dashBackZ - 0.36)
  const dashTopY = isTeslaNoBinnacle
    ? Math.min(cowlY + 0.005, yEye - 0.255)
    : clamp(yWinTop + 0.012, yEye - 0.31, Math.min(cowlY + 0.015, yEye - 0.235))

  // =========================================================================
  // 1. BLACK COWL / WIPER SEAL APRON (extends ~18cm forward to seal steeply sloped cab-forward hoods!)
  // =========================================================================
  if (cockpitArchetype !== 'kei-retro' && cockpitArchetype !== 'kei-pickup-util' && cockpitArchetype !== 'bus-commercial') {
    const cowlBack = dashFrontZ + 0.08
    const cowlFwd = Math.min(cowlZ - 0.14, dashFrontZ - 0.20)
    const cowlDepth = Math.max(0.24, cowlBack - cowlFwd)
    const cowlMid = (cowlBack + cowlFwd) * 0.5
    trim.addBox(0, dashTopY - 0.058, cowlMid, cabinW * 1.98, 0.105, cowlDepth)
    // Dark lower firewall backing plate below dash so zero road slit ever leaks under cowl
    trim.addBox(0, dashTopY - 0.24, dashFrontZ - 0.02, cabinW * 1.92, 0.34, 0.06)
  }

  // =========================================================================
  // 2. A-PILLARS, ROOF HEADER, INTERIOR REARVIEW MIRROR, DOOR CARDS & AERO MIRRORS
  // =========================================================================
  const roofH = Math.max(height - 0.035, yEye + 0.165)
  const pillTopW = cabinW * 0.8
  const headZ = Math.min(headerZ, zEye - 0.24)
  for (const s of [-1, 1]) {
    // Structural A-pillar framing the windshield cleanly outside forward gaze
    const pBase = [s * cabinW, dashTopY - 0.02, dashFrontZ + 0.06]
    const pMid = [s * lerp(cabinW, pillTopW, 0.5), lerp(dashTopY, roofH, 0.5), lerp(dashFrontZ + 0.06, headZ, 0.5)]
    const pTop = [s * pillTopW, roofH, headZ]
    const pMat =
      cockpitArchetype === 'ferrari-f40-carbon' ||
      cockpitArchetype === 'mclaren-f1-center' ||
      cockpitArchetype === 'supercar-f1-tft' ||
      cockpitArchetype === 'hypercar-analog'
        ? carbon
        : alc
    pMat.addTube([pBase, pMid, pTop], 0.030, 12, false, true)
    // Door upper sill + padded inner door card
    pad.addBeveledBox(s * (cabinW + 0.04), dashTopY - 0.12, lerp(dashBackZ, zEye + 0.25, 0.5), 0.10, 0.34, 0.95, 0.022)
    const doorAccent =
      cockpitArchetype === 'honda-type-r-cockpit' ? redAlc :
      cockpitArchetype === 'kei-pickup-util' || cockpitArchetype === 'bus-commercial' ? paint :
      (cockpitArchetype === 'rivian-dual-wood' || cockpitArchetype === 'luxury-suv-wide' || cockpitArchetype === 'classic-gt-wood' || cockpitArchetype === 'rolls-luxury-wood') && wood ? wood :
      cockpitArchetype === 'mclaren-f1-center' || cockpitArchetype === 'supercar-f1-tft' || cockpitArchetype === 'hypercar-analog' ? carbon : trim
    doorAccent.addBeveledBox(s * (cabinW - 0.008), dashTopY - 0.08, lerp(dashBackZ, zEye + 0.15, 0.5), 0.026, 0.058, 0.8, 0.008)

    // Sleek sculpted aerodynamic wing mirror cleanly joined to A-pillar sail!
    const mx = s * (cabinW + 0.135)
    const my = dashTopY + 0.028
    const mz = dashFrontZ + 0.22
    addAeroWingMirror(paint, trim, s, mx, my, mz, cabinW)
    if (s === -1) {
      // Live driver mirror quad (`mirror_left`) nestled inside the sculpted left mirror housing!
      const mirNode = root.child('mirror_left', [mx + 0.004, my, mz + 0.041])
      addScreenQuad(mirNode, 'mirror_glass', 0.122, 0.066, 0, 0.14)
    } else {
      // Right wing mirror quad (`mirror_right`) — live on Center-Seat (McLaren F1 LM) & RHD cars, reflective glass on LHD!
      const mirNode = root.child('mirror_right', [mx - 0.004, my, mz + 0.041])
      addScreenQuad(mirNode, 'mirror_glass', 0.122, 0.066, 0, -0.14)
    }
  }
  // Windshield header bar + interior rearview mirror (sleek & tucked high on center-seat cars!)
  alc.addBeveledBox(0, roofH + 0.01, headZ, pillTopW * 2.06, 0.052, 0.16, 0.016)
  const mirZ = isCenterSeat ? headZ - 0.12 : headZ
  const mirY = isCenterSeat ? roofH - 0.042 : roofH - 0.082
  const mirW = isCenterSeat ? 0.15 : 0.21
  const mirH = isCenterSeat ? 0.036 : 0.056
  trim.addBox(0, (roofH + mirY) * 0.5, mirZ - 0.018, 0.018, Math.max(0.024, roofH - mirY), 0.022)
  trim.addBeveledBox(0, mirY, mirZ, mirW, mirH, 0.024, 0.008)
  const mhW = mirW * 0.45, mhH = mirH * 0.40
  dash.part('mirror_glass', 10).addQuad(
    [-mhW, mirY - mhH, mirZ + 0.014],
    [ mhW, mirY - mhH, mirZ + 0.014],
    [ mhW, mirY + mhH, mirZ + 0.014],
    [-mhW, mirY + mhH, mirZ + 0.014],
  )

  // =========================================================================
  // 3. SCULPTED BESPOKE DASHBOARD, TRIM INLAY, CONSOLE & SHIFTER
  // =========================================================================
  const dashMat =
    cockpitArchetype === 'ferrari-f40-carbon' ||
    cockpitArchetype === 'mclaren-f1-center' ||
    cockpitArchetype === 'supercar-f1-tft' ||
    cockpitArchetype === 'hypercar-analog'
      ? carbon
      : pad
  const dashDepth = dashBackZ - dashFrontZ
  const dashMidZ = (dashBackZ + dashFrontZ) * 0.5
  const dashW = cabinW * 2.02

  // Main upper dash deck & recessed lower knee bolster (positioned forward of gz so cluster is 100% clear!)
  dashMat.addBeveledBox(0, dashTopY - 0.052, dashMidZ, dashW, 0.104, dashDepth, 0.026)
  trim.addBeveledBox(0, dashTopY - 0.24, dashBackZ - 0.09, dashW * 0.96, 0.30, 0.18, 0.022)

  // Bespoke horizontal dash inlay bar per archetype
  const inlayZ = dashBackZ + 0.004
  const inlayY = dashTopY - 0.082
  if ((cockpitArchetype === 'rivian-dual-wood' || cockpitArchetype === 'luxury-suv-wide' || cockpitArchetype === 'classic-gt-wood' || cockpitArchetype === 'rolls-luxury-wood') && wood) {
    wood.addBeveledBox(0, inlayY, inlayZ, dashW * 0.94, 0.086, 0.028, 0.01)
    metal.addBox(0, inlayY - 0.048, inlayZ + 0.008, dashW * 0.92, 0.009, 0.014)
    if (cockpitArchetype === 'rolls-luxury-wood') {
      // Classic Rolls-Royce analog timepiece bezel + brushed organ-stop air vents
      metal.addCylinder(0.06, inlayY + 0.005, inlayZ + 0.016, 0.026, 0.026, 0.014, 18, 'z')
      for (const vx of [-0.14, 0.26]) {
        metal.addCylinder(vx, inlayY + 0.005, inlayZ + 0.014, 0.032, 0.032, 0.012, 18, 'z')
      }
    }
  } else if (cockpitArchetype === 'hypercar-analog') {
    // Pagani / Bugatti billet aluminum chronometer spine + carbon weave deck + milled toggle array
    metal.addBeveledBox(0, inlayY, inlayZ, dashW * 0.94, 0.058, 0.024, 0.009)
    // Iconic vertical milled-aluminum center chronometer & climate dial column
    metal.addBeveledBox(0, dashTopY - 0.17, dashBackZ + 0.14, 0.145, 0.22, 0.18, 0.018, 0.24, 0, 0)
    for (let k = 0; k < 3; k++) {
      trim.addCylinder(0, dashTopY - 0.10 - k * 0.052, dashBackZ + 0.23 - k * 0.012, 0.021, 0.021, 0.014, 16, 'z')
      metal.addCylinder(0, dashTopY - 0.10 - k * 0.052, dashBackZ + 0.236 - k * 0.012, 0.015, 0.015, 0.010, 16, 'z')
    }
    accRed.addCylinder(0, dashTopY - 0.255, dashBackZ + 0.21, 0.016, 0.016, 0.014, 16, 'z')
  } else if (cockpitArchetype === 'bus-commercial') {
    // Flat commercial school-bus / heavy-van dash with driver-side switch console + door-handle bar + vertical passenger grab rail!
    trim.addBeveledBox(0, inlayY, inlayZ, dashW * 0.96, 0.11, 0.030, 0.010)
    // Overhead sun visor + interior entry grab stanchion pole on passenger aisle side
    metal.addCylinder(cabinW * 0.56, dashTopY + 0.18, dashBackZ + 0.12, 0.018, 0.018, 0.78, 12, 'y')
    // Commercial door-control lever & warning-flasher rocker switch panel to driver's right
    trim.addBeveledBox(xDrv + 0.42, dashTopY - 0.08, dashBackZ + 0.16, 0.24, 0.08, 0.26, 0.012)
    accYel.addBox(xDrv + 0.36, dashTopY - 0.036, dashBackZ + 0.14, 0.034, 0.014, 0.028)
    accRed.addBox(xDrv + 0.42, dashTopY - 0.036, dashBackZ + 0.14, 0.034, 0.014, 0.028)
    metal.addCylinder(xDrv + 0.50, dashTopY - 0.01, dashBackZ + 0.20, 0.008, 0.008, 0.16, 10, 'y')
    accRed.addCylinder(xDrv + 0.50, dashTopY + 0.075, dashBackZ + 0.20, 0.020, 0.020, 0.036, 14, 'y')
  } else if (cockpitArchetype === 'tesla-minimalist' || cockpitArchetype === 'tesla-cybertruck') {
    const strip = cockpitArchetype === 'tesla-cybertruck' ? metal : (wood || metal)
    strip.addBeveledBox(0, inlayY + 0.015, inlayZ, dashW * 0.96, 0.052, 0.026, 0.008)
    trim.addBox(0, inlayY + 0.050, inlayZ + 0.004, dashW * 0.94, 0.013, 0.018)
  } else if (cockpitArchetype === 'honda-type-r-cockpit') {
    metal.addBeveledBox(0, inlayY, inlayZ, dashW * 0.94, 0.064, 0.024, 0.008)
    redAlc.addBeveledBox(0, dashTopY - 0.34, dashBackZ + 0.22, 0.32, 0.14, 0.54, 0.02)
  } else if (cockpitArchetype === 'porsche-5dial' || cockpitArchetype === 'porsche-taycan-curved') {
    carbon.addBeveledBox(0, inlayY, inlayZ, dashW * 0.92, 0.062, 0.024, 0.008)
    // Iconic Porsche dashboard-top Sport Chrono stopwatch pod
    trim.addCylinder(0, dashTopY + 0.034, dashBackZ - 0.14, 0.042, 0.042, 0.082, 20, 'z')
    accYel.addCylinder(0, dashTopY + 0.034, dashBackZ - 0.096, 0.034, 0.034, 0.01, 20, 'z')
  } else if (cockpitArchetype === 'ferrari-f40-carbon' || cockpitArchetype === 'c8-fighter-cockpit' || cockpitArchetype === 'supercar-f1-tft' || cockpitArchetype === 'mclaren-f1-center') {
    carbon.addBeveledBox(0, inlayY, inlayZ, dashW * 0.94, 0.074, 0.026, 0.01)
    if (cockpitArchetype === 'c8-fighter-cockpit') {
      carbon.addBeveledBox(-0.02, dashTopY - 0.16, dashBackZ + 0.18, 0.062, 0.105, 0.48, 0.012, 0.25, 0.2, 0)
      metal.addBox(-0.04, dashTopY - 0.11, dashBackZ + 0.18, 0.022, 0.022, 0.38, 0.25, 0.2, 0)
    } else if (cockpitArchetype === 'supercar-f1-tft') {
      // Fighter-jet anodized start-button bridge & toggle switches along center spine
      metal.addBeveledBox(0, dashTopY - 0.20, dashBackZ + 0.20, 0.14, 0.024, 0.26, 0.006, 0.22, 0, 0)
      accRed.addCylinder(0, dashTopY - 0.185, dashBackZ + 0.18, 0.018, 0.018, 0.014, 16, 'y')
    }
  } else if (cockpitArchetype === 'muscle-retro-chrome') {
    // Classic American muscle brushed-chrome horizontal trim spear + twin-cowl passenger brow
    metal.addBeveledBox(0, inlayY, inlayZ, dashW * 0.95, 0.056, 0.024, 0.008)
    pad.addBeveledBox(-xDrv, dashTopY + 0.016, dashMidZ + 0.02, 0.34, 0.032, dashDepth * 0.72, 0.014)
  } else if (cockpitArchetype === 'kei-pickup-util') {
    paint.addBeveledBox(0, inlayY, inlayZ, dashW * 0.94, 0.068, 0.022, 0.006)
  } else if (cockpitArchetype === 'supra-wrap-cockpit') {
    pad.addBeveledBox(0.06, dashTopY - 0.14, dashBackZ + 0.12, 0.28, 0.24, 0.24, 0.02, 0, -0.34, 0)
    metal.addBox(0.03, dashTopY - 0.12, dashBackZ + 0.22, 0.2, 0.015, 0.015, 0, -0.34, 0)
  } else {
    metal.addBeveledBox(0, inlayY, inlayZ, dashW * 0.92, 0.040, 0.020, 0.008)
  }

  // Center Console Tunnel + Manual/Gated Shifter (or Center-Seat Twin Side Pods + Right-Hand F1 Shifter!)
  const consY = dashTopY - 0.32
  const consZ = dashBackZ + 0.26
  const consMat =
    cockpitArchetype === 'ferrari-f40-carbon' ||
    cockpitArchetype === 'mclaren-f1-center' ||
    cockpitArchetype === 'supercar-f1-tft' ||
    cockpitArchetype === 'hypercar-analog'
      ? carbon
      : trim
  if (isCenterSeat) {
    // McLaren F1 LM 3-seat architecture: twin flanking carbon sill pods + right-hand machined aluminum shifter!
    for (const s of [-1, 1]) {
      consMat.addBeveledBox(s * 0.31, consY + 0.02, consZ + 0.04, 0.12, 0.22, 0.68, 0.020)
      metal.addBox(s * 0.31, consY + 0.135, consZ - 0.04, 0.065, 0.010, 0.18)
    }
    // Iconic right-side F1 LM machined aluminum shift gate & solid alloy shift knob
    metal.addBeveledBox(0.28, consY + 0.14, consZ - 0.02, 0.078, 0.014, 0.11, 0.004)
    metal.addCylinder(0.28, consY + 0.22, consZ - 0.02, 0.009, 0.009, 0.13, 12, 'y')
    metal.addCylinder(0.28, consY + 0.295, consZ - 0.02, 0.022, 0.020, 0.044, 16, 'y')
  } else if (cockpitArchetype !== 'bus-commercial') {
    consMat.addBeveledBox(0, consY, consZ, 0.28, 0.24, 0.62, 0.025)
    const shiftX = isRhd ? 0.02 : -0.02
    if (hero.drivetrainKind === 'ice' && cockpitArchetype !== 'police-interceptor') {
      if (cockpitArchetype === 'ferrari-f40-carbon' || cockpitArchetype === 'lambo-wedge-cockpit' || cockpitArchetype === 'hypercar-analog') {
        metal.addBeveledBox(shiftX, consY + 0.125, consZ - 0.04, 0.11, 0.014, 0.13, 0.004)
      } else {
        trim.addCylinder(shiftX, consY + 0.14, consZ - 0.04, 0.055, 0.025, 0.065, 16, 'y')
      }
      metal.addCylinder(shiftX, consY + 0.21, consZ - 0.04, 0.009, 0.009, 0.12, 12, 'y')
      const knobPart =
        cockpitArchetype === 'honda-type-r-cockpit' ||
        cockpitArchetype === 'ferrari-f40-carbon' ||
        cockpitArchetype === 'hypercar-analog' ||
        cockpitArchetype === 'muscle-retro-chrome'
          ? metal
          : accRed
      knobPart.addCylinder(shiftX, consY + 0.28, consZ - 0.04, 0.023, 0.021, 0.044, 16, 'y')
    } else if (cockpitArchetype === 'police-interceptor') {
      trim.addBeveledBox(0, consY + 0.16, consZ - 0.06, 0.24, 0.12, 0.34, 0.012)
      accRed.addBox(-0.06, consY + 0.225, consZ - 0.12, 0.03, 0.012, 0.03)
      dash.part('light_blue', 20).addBox(0.0, consY + 0.225, consZ - 0.12, 0.03, 0.012, 0.03)
    }
  }

  // =========================================================================
  // 4. STEERING COLUMN, STALKS & LIVE-ROTATING STEERING WHEEL (`steering_wheel`)
  // =========================================================================
  // Sleek slim steering column shroud tucked cleanly below hub so gauges stay 100% unobstructed
  trim.addBeveledBox(xDrv, wheelY - 0.056, lerp(dashBackZ - 0.02, wheelZ - 0.06, 0.5), 0.084, 0.058, Math.max(0.14, wheelZ - dashBackZ + 0.03), 0.020, -tilt, 0, 0)
  if (cockpitArchetype !== 'tesla-minimalist' && cockpitArchetype !== 'tesla-cybertruck') {
    for (const s of [-1, 1]) {
      trim.addBox(xDrv + s * 0.105, wheelY - 0.005, wheelZ - 0.075, 0.12, 0.014, 0.015, 0, -s * 0.24, s * 0.15)
    }
  }

  const wheelNode = root.child('steering_wheel', [xDrv, wheelY, wheelZ])
  const accentForWheel =
    cockpitArchetype === 'porsche-5dial' ||
    cockpitArchetype === 'ferrari-f40-carbon' ||
    cockpitArchetype === 'mclaren-f1-center' ||
    cockpitArchetype === 'supercar-f1-tft' ||
    cockpitArchetype === 'hypercar-analog'
      ? 'accent_yellow'
      : 'accent_red'
  buildSteeringWheel(wheelNode, wheelStyle, seat.diameter, tilt, accentForWheel)

  // =========================================================================
  // 5. LIVE GAUGE CLUSTER (`gauge_cluster`) & 16:9 CENTER SCREEN (`center_screen`)
  // =========================================================================
  if (isTeslaNoBinnacle) {
    // Tesla Model 3 / Model Y / Cybertruck: NO driver binnacle!
    // Massive floating landscape center touchscreen receives the live `gauge_cluster` EV telemetry texture!
    const scrW = cockpitArchetype === 'tesla-cybertruck' ? 0.44 : 0.37
    const scrH = cockpitArchetype === 'tesla-cybertruck' ? 0.25 : 0.215
    const sx = 0.04
    const sy = dashTopY + 0.012
    const sz = dashBackZ + 0.085
    const yaw = -0.14
    bezel.addBeveledBox(sx, sy, sz - 0.018, scrW + 0.020, scrH + 0.020, 0.018, 0.007, -0.06, yaw, 0)
    trim.addBox(sx, sy - scrH * 0.45, sz - 0.055, 0.075, 0.075, 0.08)
    const gNode = root.child('gauge_cluster', [sx, sy, sz + 0.010])
    addScreenQuad(gNode, 'screen_glass', scrW, scrH, -0.06, yaw)
  } else {
    // Perspective-calibrated driver instrument cluster framed cleanly INSIDE upper steering wheel window!
    const aspect =
      cockpitArchetype === 'porsche-5dial' || cockpitArchetype === 'hypercar-analog' ? 2.55 :
      cockpitArchetype === 'lucid-glass-cockpit' || cockpitArchetype === 'mustang-dual-screen' ? 2.65 :
      cockpitArchetype === 'supercar-f1-tft' || cockpitArchetype === 'bus-commercial' ? 2.50 :
      cockpitArchetype === 'kei-retro' || cockpitArchetype === 'kei-pickup-util' ? 2.25 : 2.40
    const gw = clamp(gh * aspect, 0.25, 0.36)

    // Slim glossy screen bezel cleanly recessed behind the live gauge quad
    bezel.addBeveledBox(xDrv, gy, gz - 0.018, gw + 0.020, gh + 0.018, 0.020, 0.007, -0.08, 0, 0)

    const isFrameless =
      cockpitArchetype === 'rivian-dual-wood' ||
      cockpitArchetype === 'porsche-taycan-curved' ||
      cockpitArchetype === 'lucid-glass-cockpit' ||
      cockpitArchetype === 'mustang-dual-screen'
    if (!isFrameless) {
      // Sculpted sleek binnacle hood tucked right above the bezel (stays clear of rim sightline!)
      const hoodY = gy + gh * 0.56 + 0.010
      dashMat.addBeveledBox(xDrv, hoodY, gz - 0.018, gw + 0.046, 0.026, 0.11, 0.011)
      dashMat.addBeveledBox(xDrv - gw * 0.54, gy, gz - 0.022, 0.024, gh + 0.024, 0.095, 0.009)
      dashMat.addBeveledBox(xDrv + gw * 0.54, gy, gz - 0.022, 0.024, gh + 0.024, 0.095, 0.009)
    }
    const gNode = root.child('gauge_cluster', [xDrv, gy, gz + 0.010])
    addScreenQuad(gNode, 'screen_glass', gw, gh, -0.08, 0)

    // Bespoke 16:9 Center Infotainment / Telemetry / MFD / Waymo / Police MDT Screen (`center_screen`)
    // Sized cleanly around 16:9 (~1.77:1) to match @car-engine's 640x360 infotainment canvas!
    const screenSpecs = {
      'rivian-dual-wood':      { x: 0.08, y: dashTopY + 0.008, z: dashBackZ + 0.08,  w: 0.355, h: 0.200, yaw: -0.10 },
      'lucid-glass-cockpit':   { x: 0.06, y: dashTopY + 0.015, z: dashBackZ + 0.07,  w: 0.320, h: 0.180, yaw: -0.12 },
      'waymo-autonomous':      { x: 0.06, y: dashTopY + 0.008, z: dashBackZ + 0.08,  w: 0.340, h: 0.192, yaw: -0.14 },
      'r34-mfd-cockpit':       { x: 0.04, y: dashTopY + 0.068, z: dashBackZ + 0.04,  w: 0.230, h: 0.130, yaw: -0.18 },
      'honda-type-r-cockpit':  { x: 0.06, y: dashTopY + 0.048, z: dashBackZ + 0.065, w: 0.248, h: 0.140, yaw: -0.12 },
      'porsche-taycan-curved': { x: 0.08, y: dashTopY - 0.005, z: dashBackZ + 0.065, w: 0.284, h: 0.160, yaw: -0.08 },
      'porsche-5dial':         { x: 0.08, y: dashTopY - 0.012, z: dashBackZ + 0.07,  w: 0.256, h: 0.144, yaw: -0.10 },
      'supercar-f1-tft':       { x: 0.06, y: dashTopY - 0.010, z: dashBackZ + 0.075, w: 0.264, h: 0.148, yaw: -0.14 },
      'luxury-suv-wide':       { x: 0.08, y: dashTopY + 0.022, z: dashBackZ + 0.075, w: 0.336, h: 0.189, yaw: -0.11 },
      'rolls-luxury-wood':     { x: 0.06, y: dashTopY + 0.002, z: dashBackZ + 0.065, w: 0.276, h: 0.155, yaw: -0.06 },
      'c8-fighter-cockpit':    { x: 0.05, y: dashTopY + 0.004, z: dashBackZ + 0.085, w: 0.256, h: 0.144, yaw: -0.28 },
      'mustang-dual-screen':   { x: 0.05, y: dashTopY + 0.016, z: dashBackZ + 0.07,  w: 0.312, h: 0.176, yaw: -0.16 },
      'police-interceptor':    { x: 0.12, y: dashTopY - 0.035, z: dashBackZ + 0.165, w: 0.302, h: 0.170, yaw: -0.28 },
    }
    const cs = !isCenterSeat ? screenSpecs[cockpitArchetype] : null
    if (cs) {
      const csX = isRhd ? -cs.x : cs.x
      const csYaw = isRhd ? -cs.yaw : cs.yaw
      bezel.addBeveledBox(csX, cs.y, cs.z - 0.016, cs.w + 0.020, cs.h + 0.018, 0.018, 0.007, -0.08, csYaw, 0)
      if (cockpitArchetype === 'police-interceptor') {
        metal.addCylinder(csX, cs.y - 0.15, cs.z - 0.02, 0.016, 0.016, 0.20, 14, 'y')
      }
      const cNode = root.child('center_screen', [csX, cs.y, cs.z + 0.010])
      addScreenQuad(cNode, 'screen_glass', cs.w, cs.h, -0.08, csYaw)
    }
  }

  const hexToRgb = (hex) => {
    const h = hex.replace('#', '')
    return [
      parseInt(h.slice(0, 2), 16) / 255,
      parseInt(h.slice(2, 4), 16) / 255,
      parseInt(h.slice(4, 6), 16) / 255,
      1,
    ]
  }
  return {
    rootNodes: [root],
    materialOverrides: {
      paint: {
        baseColorFactor: hexToRgb(hero.defaultHex),
        metallicFactor: hero.paintFinish === 'steel' ? 0.92 : hero.paintFinish === 'metallic' ? 0.55 : 0.22,
        roughnessFactor: hero.paintFinish === 'matte' ? 0.52 : hero.paintFinish === 'steel' ? 0.24 : 0.18,
      },
    },
  }
}
