// High-precision creased CAD automotive body builder.
// Produces crisp 1:1 silhouettes with hard character lines, true wheel-arch cutouts,
// recessed dark wheelhouse tubs, sculpted fender flares, recessed multi-element
// headlights & taillights with clear lenses, structural greenhouse pillars + flush
// tinted glass + dark cabin interior, aerodynamic wings/diffusers/splitters,
// Waymo LiDAR suite, Milpitas PD lightbar/push-bumper, and origami Cybertruck facets.
import { SceneNodeBuilder } from './glb-writer.mjs'
import { buildWheelNodes } from './wheels.mjs'

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
const lerp = (a, b, t) => a + (b - a) * t
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1)
  return t * t * (3 - 2 * t)
}

// Piecewise smooth cubic/cosine interpolation along longitudinal Z stations [[z, val], ...]
function sampleCurve(keys, z, smooth = false) {
  if (z <= keys[0][0]) return keys[0][1]
  const last = keys.length - 1
  if (z >= keys[last][0]) return keys[last][1]
  for (let i = 0; i < last; i++) {
    const [z0, v0] = keys[i], [z1, v1] = keys[i + 1]
    if (z <= z1) {
      const u = (z - z0) / (z1 - z0)
      const t = smooth ? u * u * (3 - 2 * u) : u
      return lerp(v0, v1, t)
    }
  }
  return keys[last][1]
}

// Evaluate wheel-arch cutout lift at longitudinal coordinate z
function wheelArchLift(z, axleZ, tireRadius, clearance, sillY) {
  const archR = tireRadius + clearance
  const dz = Math.abs(z - axleZ)
  if (dz >= archR * 0.995) return sillY
  const y = tireRadius + Math.sqrt(Math.max(0, archR * archR - dz * dz))
  return Math.max(sillY, y)
}

// Build a sculpted smooth wheel-arch lip + dark recessed wheelhouse tub behind each wheel
function addWheelArchAndTub(chassis, xSide, axleZ, halfW, tireRadius, clearance, wheelW, flareMat, flareOut, blocky = false) {
  const archR = tireRadius + clearance
  const tubR = archR - 0.012
  const tubDepth = wheelW + 0.12
  const segs = blocky ? 6 : 28
  const startA = -Math.PI * 0.06
  const endA = Math.PI * 1.06
  const flare = chassis.part(flareMat, blocky ? 18 : 48)
  const tub = chassis.part('undercarriage', 36)

  const xOut = xSide * (halfW + flareOut)
  const xMid = xSide * (halfW - 0.01)
  const xIn = xSide * Math.max(0.18, halfW - tubDepth)

  const flareRings = []
  const tubRings = []
  for (let i = 0; i <= segs; i++) {
    const a = lerp(startA, endA, i / segs)
    const ca = Math.cos(a), sa = Math.sin(a)
    const zIn = axleZ - ca * archR
    const yIn = Math.max(0.06, tireRadius + sa * archR)
    const zShoulder = axleZ - ca * (archR + 0.036)
    const yShoulder = Math.max(0.06, tireRadius + sa * (archR + 0.036))
    const zOut = axleZ - ca * (archR + 0.056)
    const yOut = Math.max(0.06, tireRadius + sa * (archR + 0.056))

    // 5-pt chamfered cross-section of sculpted wheel arch lip (smoothly catches studio reflections!)
    const p0 = [xMid, yIn, zIn]
    const p1 = [xOut, yIn, zIn]
    const p2 = [xOut, yShoulder, zShoulder]
    const p3 = [lerp(xMid, xOut, 0.55), yOut, zOut]
    const p4 = [xMid - xSide * 0.014, yOut, zOut]
    flareRings.push(xSide > 0 ? [p0, p1, p2, p3, p4] : [p4, p3, p2, p1, p0])

    // Recessed inner wheelhouse arch liner
    const zt = axleZ - ca * tubR
    const yt = Math.max(0.08, tireRadius + sa * tubR)
    tubRings.push([
      [xMid, yt, zt],
      [xIn, yt, zt],
    ])
  }
  flare.addLoft(flareRings, true, true, true)

  // Inner wheelhouse liner shell (faces outward toward tire)
  for (let i = 0; i < tubRings.length - 1; i++) {
    const [aOut, aIn] = tubRings[i]
    const [bOut, bIn] = tubRings[i + 1]
    if (xSide > 0) {
      tub.addQuad(aOut, bOut, bIn, aIn)
    } else {
      tub.addQuad(aIn, bIn, bOut, aOut)
    }
  }
  // Flat vertical inner wall closing the wheelhouse backing
  const wallCenter = [xIn, tireRadius + archR * 0.25, axleZ]
  for (let i = 0; i < tubRings.length - 1; i++) {
    const a = tubRings[i][1]
    const b = tubRings[i + 1][1]
    if (xSide > 0) tub.addTri(wallCenter, a, b)
    else tub.addTri(wallCenter, b, a)
  }
}

// Build lower body tub using dense architectural stations with crease lines & wheel arch cutouts
function addLowerBody(chassis, hero) {
  const {
    length, width, wheelbase, tireRadius,
    frontAxleZ, rearAxleZ, sillY,
    noseY, cowlY, beltY, rearDeckY,
    cowlZ, rearDeckStartZ,
    noseTaper, rearTaper, haunchBulge, doorTuck,
    archClearance, bodyCreaseDeg, flatShaded,
    pickupBed, twoToneDoors,
  } = hero

  const halfL = length * 0.5
  const halfW = width * 0.5
  const fz = frontAxleZ ?? -wheelbase * 0.5
  const rz = rearAxleZ ?? wheelbase * 0.5
  const archR = tireRadius + archClearance

  // Build dense sculptural longitudinal stations around nose, curved hood, wheel arches, cowl, doors, and tail
  const rawZ = new Set([
    -halfL,
    -halfL + 0.03,
    -halfL + 0.09,
    -halfL + 0.18,
    -halfL + 0.30,
    lerp(-halfL + 0.30, cowlZ, 0.33),
    lerp(-halfL + 0.30, cowlZ, 0.66),
    cowlZ - 0.16,
    cowlZ,
    cowlZ + 0.20,
    lerp(cowlZ, rearDeckStartZ, 0.35),
    lerp(cowlZ, rearDeckStartZ, 0.65),
    rearDeckStartZ - 0.18,
    rearDeckStartZ,
    lerp(rearDeckStartZ, halfL - 0.25, 0.5),
    halfL - 0.26,
    halfL - 0.14,
    halfL - 0.06,
    halfL - 0.02,
    halfL,
  ])
  // Add fine wheel-arch stations around both axles for buttery-smooth circular cutouts
  const archSamples = flatShaded ? 4 : 20
  for (const ax of [fz, rz]) {
    rawZ.add(ax - archR - 0.04)
    rawZ.add(ax + archR + 0.04)
    for (let k = 0; k <= archSamples; k++) {
      const a = (k / archSamples) * Math.PI
      const z = ax - Math.cos(a) * archR * 0.992
      if (z > -halfL + 0.03 && z < halfL - 0.03) rawZ.add(z)
    }
  }
  const zs = [...rawZ].sort((a, b) => a - b)

  // Height & width profile functions (smooth curved transitions!)
  const deckProfile = hero.deckProfile || [
    [-halfL, noseY * 0.72],
    [-halfL + 0.09, noseY * 0.96],
    [-halfL + 0.24, noseY + 0.02],
    [fz, lerp(noseY, cowlY, 0.54)],
    [cowlZ, cowlY],
    [0, beltY],
    [rearDeckStartZ, rearDeckY],
    [halfL - 0.12, rearDeckY - 0.015],
    [halfL - 0.04, rearDeckY - 0.035],
    [halfL, rearDeckY - 0.09],
  ]

  const beltProfile = hero.beltProfile || [
    [-halfL, noseY * 0.64],
    [-halfL + 0.10, noseY * 0.91],
    [-halfL + 0.26, noseY * 0.98],
    [fz, lerp(noseY, cowlY, 0.58)],
    [cowlZ, cowlY - 0.02],
    [0, beltY - 0.02],
    [rearDeckStartZ, rearDeckY - 0.03],
    [halfL - 0.08, rearDeckY - 0.05],
    [halfL, rearDeckY - 0.13],
  ]

  const widthFactor = (z) => {
    let wf = 1.0
    if (z < fz) {
      const t = clamp((-z - -fz) / (halfL + fz), 0, 1)
      wf -= noseTaper * (t * t)
    }
    if (z > rz) {
      const t = clamp((z - rz) / (halfL - rz), 0, 1)
      wf -= rearTaper * (t * t)
    }
    const haunch = Math.exp(-(((z - rz) / (archR * 1.45)) ** 2)) * haunchBulge
    const frontFlare = Math.exp(-(((z - fz) / (archR * 1.35)) ** 2)) * (haunchBulge * 0.5)
    const midDoor = Math.exp(-(((z - (fz + rz) * 0.5) / (wheelbase * 0.34)) ** 2)) * doorTuck
    return wf + haunch + frontFlare - midDoor
  }

  // Higher crease threshold (48 deg) gives liquid-smooth curved hood/shoulder/bumper reflections
  // while preserving crisp 80-90 deg cutlines at sills, wheel arches, and pickup bed walls!
  const paintPart = chassis.part('paint', flatShaded ? 8 : (bodyCreaseDeg ?? 48))
  const lowerRings = []

  for (let si = 0; si < zs.length; si++) {
    const z = zs[si]
    const wf = widthFactor(z)
    const w = halfW * wf
    const yDeck = sampleCurve(deckProfile, z, !flatShaded)
    const yBelt = sampleCurve(beltProfile, z, !flatShaded)

    // Smooth curved nose & tail corner wrap (replaces abrupt boxy ends!)
    const dFront = z - (-halfL)
    const dRear = halfL - z
    let tipInset = 1.0
    if (dFront < 0.32) {
      const t = clamp(dFront / 0.32, 0, 1)
      tipInset = lerp(0.84, 1.0, Math.pow(t, 0.45))
    } else if (dRear < 0.24) {
      const t = clamp(dRear / 0.24, 0, 1)
      tipInset = lerp(0.89, 1.0, Math.pow(t, 0.45))
    }

    // Ground sill lifts at front approach & rear departure bumpers
    let baseSill = sillY
    if (z < fz - archR * 0.7) {
      const t = clamp((fz - archR * 0.7 - z) / (halfL + fz - archR * 0.7), 0, 1)
      baseSill += t * (hero.frontApproachLift ?? 0.055)
    }
    if (z > rz + archR * 0.7) {
      const t = clamp((z - (rz + archR * 0.7)) / (halfL - rz - archR * 0.7), 0, 1)
      baseSill += t * (hero.rearDepartureLift ?? 0.085)
    }

    // Wheel arch cutout height on outer sill
    const archF = wheelArchLift(z, fz, tireRadius, archClearance, baseSill)
    const archR_ = wheelArchLift(z, rz, tireRadius, archClearance, baseSill)
    const outerBottomY = Math.min(yBelt - 0.08, Math.max(baseSill, archF, archR_))

    // Curved tumblehome flank + sculpted hood power-dome (eliminates flat planar hood glare!)
    const baseCrown = hero.hoodCrown ?? 0.055
    // Gentle longitudinal hood camber + sculpted twin hood power-dome channels forward of cowl!
    const hoodZone = smoothstep(cowlZ + 0.04, cowlZ - 0.22, z) * smoothstep(-halfL + 0.02, -halfL + 0.25, z)
    const crown = baseCrown + hoodZone * 0.032
    const domeChannelDip = hoodZone * 0.012
    const creaseY = lerp(outerBottomY, yBelt, hero.creaseHeightFrac ?? 0.62)
    const lowerDoorY = lerp(outerBottomY, creaseY, 0.46)
    const upperFlankY = lerp(creaseY, yBelt, 0.55)

    const xUnder = w * 0.72 * tipInset
    const xSill = w * 0.94 * tipInset
    const xLowerDoor = w * (1.0 - (hero.rockerUndercut ?? 0.032)) * tipInset
    const xCrease = w * 1.016 * tipInset
    const xUpperFlank = w * 0.992 * tipInset
    const xShoulder = w * (hero.shoulderInset ?? 0.93) * tipInset
    const xDeckEdge = w * (hero.deckEdgeInset ?? 0.80) * tipInset

    // For pickup bed section, depress the center deck cleanly into the bed!
    const inBed = pickupBed && z > pickupBed.startZ && z < pickupBed.endZ
    const bedWallW = xDeckEdge * 0.86
    const bedFloorY = pickupBed ? pickupBed.floorY : yDeck

    // Constant 12-point smooth half-ring cross-section across all stations
    const halfRing = inBed
      ? [
          [0, baseSill, z],
          [xUnder, baseSill, z],
          [xSill, outerBottomY, z],
          [xLowerDoor, lowerDoorY, z],
          [xCrease, creaseY, z],
          [xUpperFlank, upperFlankY, z],
          [xShoulder, yBelt, z],
          [xDeckEdge, yDeck, z],
          [bedWallW, yDeck, z],
          [bedWallW, lerp(yDeck, bedFloorY, 0.5), z],
          [bedWallW, bedFloorY, z],
          [0, bedFloorY, z],
        ]
      : [
          [0, baseSill, z],
          [xUnder, baseSill, z],
          [xSill, outerBottomY, z],
          [xLowerDoor, lowerDoorY, z],
          [xCrease, creaseY, z],
          [xUpperFlank, upperFlankY, z],
          [xShoulder, yBelt, z],
          [xDeckEdge, yDeck + crown * 0.14, z],
          [xDeckEdge * 0.68, yDeck + crown * 0.55 - domeChannelDip, z],
          [xDeckEdge * 0.42, yDeck + crown * 0.84, z],
          [xDeckEdge * 0.18, yDeck + crown * 0.97, z],
          [0, yDeck + crown, z],
        ]

    const fullRing = [...halfRing]
    for (let k = halfRing.length - 2; k >= 1; k--) {
      const p = halfRing[k]
      fullRing.push([-p[0], p[1], p[2]])
    }
    lowerRings.push(fullRing)
  }

  paintPart.addLoft(lowerRings, true, true, true)

  // Two-tone Police Interceptor white door skins (painted outer door panels in paint_secondary)
  if (twoToneDoors) {
    const sec = chassis.part('paint_secondary', 28)
    const doorZ0 = cowlZ + 0.06
    const doorZ1 = rearDeckStartZ - 0.06
    for (const side of [-1, 1]) {
      const xO = side * (halfW * (1.015 - doorTuck * 0.5) + 0.006)
      sec.addBeveledBox(xO, lerp(sillY, beltY, 0.52), (doorZ0 + doorZ1) * 0.5, 0.014, (beltY - sillY) * 0.58, doorZ1 - doorZ0, 0.005)
    }
  }

  // Dark undercarriage floor pan + wheel arches & dark tubs
  const under = chassis.part('undercarriage', 25)
  under.addBox(0, sillY + 0.02, 0, halfW * 1.48, 0.04, length * 0.86)

  const flareMat = hero.blackFenderFlares ? 'trim' : 'paint'
  const flareOut = hero.fenderFlareOut ?? 0.022
  const wFront = hero.wheelStyle?.widthFront ?? 0.245
  const wRear = hero.wheelStyle?.widthRear ?? wFront
  for (const side of [-1, 1]) {
    addWheelArchAndTub(chassis, side, fz, halfW * widthFactor(fz), tireRadius, archClearance, wFront, flareMat, flareOut, Boolean(flatShaded))
    addWheelArchAndTub(chassis, side, rz, halfW * widthFactor(rz), tireRadius, archClearance, wRear, flareMat, flareOut * 1.15, Boolean(flatShaded))
  }

  // Pickup bed dark composite bed liner
  if (pickupBed) {
    const trim = chassis.part('trim', 25)
    const bw = halfW * 1.38
    const bl = pickupBed.endZ - pickupBed.startZ - 0.06
    const bcz = (pickupBed.startZ + pickupBed.endZ) * 0.5
    trim.addBox(0, pickupBed.floorY + 0.012, bcz, bw, 0.024, bl)
    // Ribbed bed strips
    for (let k = -3; k <= 3; k++) {
      trim.addBox(k * (bw * 0.12), pickupBed.floorY + 0.028, bcz, 0.032, 0.012, bl * 0.94)
    }
  }

  // Crisp side skirts / rocker splitters between wheel arches
  const skirtMat = hero.carbonAero ? 'carbon' : 'trim'
  const skirt = chassis.part(skirtMat, 25)
  const skZ0 = fz + archR + 0.04
  const skZ1 = rz - archR - 0.04
  if (skZ1 > skZ0 + 0.2) {
    for (const side of [-1, 1]) {
      skirt.addBeveledBox(
        side * (halfW * (1.0 - doorTuck * 0.6) + 0.01),
        sillY + 0.022,
        (skZ0 + skZ1) * 0.5,
        0.065,
        0.052,
        skZ1 - skZ0,
        0.008,
      )
    }
  }

  // Sculpted side doors shutlines & flush/pull door handles
  const trim = chassis.part('trim', 25)
  const handleMat = hero.chromeHandles ? 'chrome' : 'trim'
  const handlePart = chassis.part(handleMat, 25)
  const handleZ = lerp(cowlZ, rearDeckStartZ, 0.42)
  const handleY = beltY - 0.11
  for (const side of [-1, 1]) {
    const xH = side * (halfW * widthFactor(handleZ) + 0.004)
    handlePart.addBeveledBox(xH, handleY, handleZ, 0.026, 0.03, 0.145, 0.006)
    if (hero.fourDoor) {
      const rzH = lerp(cowlZ, rearDeckStartZ, 0.78)
      const xHR = side * (halfW * widthFactor(rzH) + 0.004)
      handlePart.addBeveledBox(xHR, handleY, rzH, 0.026, 0.03, 0.145, 0.006)
    }
    // Crisp mirror stalk + sculpted aerodynamic wing mirror housing
    const mZ = cowlZ + 0.16
    const mY = cowlY + 0.09
    const mX = side * (halfW * widthFactor(mZ) + 0.095)
    trim.addBox(side * (halfW * widthFactor(mZ) + 0.03), mY - 0.025, mZ + 0.01, 0.08, 0.024, 0.055, 0, 0, side * 0.35)
    const mirrorCap = chassis.part(hero.blackMirrors ? 'trim' : 'paint', 28)
    mirrorCap.addBeveledBox(mX, mY, mZ, 0.145, 0.088, 0.095, 0.018, 0, -side * 0.18, 0)
    trim.addBox(mX, mY, mZ + 0.044, 0.12, 0.066, 0.012, 0, -side * 0.18, 0)
  }
}

// Build architectural upper greenhouse: recessed tinted glass + real 3D A/B/C pillars + roof + dark interior
function addGreenhouse(chassis, hero) {
  const {
    width, height,
    cowlZ, headerZ, roofEndZ, rearGlassEndZ,
    cowlY, beltY, rearDeckY,
    roofWidthFrac, glassRoof, twoToneRoof, flatShaded,
  } = hero

  const halfW = width * 0.5
  const beltW = halfW * (hero.greenhouseBeltFrac ?? 0.87)
  const roofW = halfW * (roofWidthFrac ?? 0.68)
  const roofY = height
  const roofPeakY = roofY + (hero.roofCrown ?? 0.022)

  // 1. Recessed tinted glass cabin volume (slightly inset from pillars so pillars stand proud!)
  const glass = chassis.part('glass', flatShaded ? 10 : 28)
  const gInset = 0.016
  const glassStations = [
    { z: cowlZ + 0.02, yBot: cowlY - 0.01, yTop: cowlY + 0.01, wBot: beltW - gInset, wTop: beltW - gInset - 0.01 },
    { z: headerZ,      yBot: beltY - 0.02, yTop: roofY - 0.018, wBot: beltW - gInset, wTop: roofW - gInset },
    { z: roofEndZ,     yBot: lerp(beltY, rearDeckY, 0.6) - 0.02, yTop: roofY - 0.02, wBot: beltW * 0.96 - gInset, wTop: roofW * 0.95 - gInset },
    { z: rearGlassEndZ, yBot: rearDeckY - 0.02, yTop: rearDeckY + 0.01, wBot: beltW * 0.9 - gInset, wTop: beltW * 0.86 - gInset },
  ]
  const glassRings = glassStations.map((s) => [
    [0, s.yBot, s.z],
    [s.wBot, s.yBot, s.z],
    [s.wTop, s.yTop, s.z],
    [0, s.yTop + 0.012, s.z],
    [-s.wTop, s.yTop, s.z],
    [-s.wBot, s.yBot, s.z],
  ])
  glass.addLoft(glassRings, true, true, true)

  // 2. Dark 3D interior cabin silhouette visible behind the tinted glass (seats, headrests, dash, wheel)
  const interior = chassis.part('interior', 35)
  const cabCenterZ = lerp(headerZ, roofEndZ, 0.45)
  interior.addBox(0, cowlY - 0.08, cowlZ + 0.25, beltW * 1.55, 0.22, 0.36) // dashboard mass
  for (const side of [-1, 1]) {
    // Sport bucket seat backrest + headrest
    interior.addBeveledBox(side * beltW * 0.44, lerp(beltY, roofY, 0.32), cabCenterZ + 0.16, 0.38, (roofY - beltY) * 0.82, 0.12, 0.03, 0.2, 0, 0)
    interior.addBeveledBox(side * beltW * 0.44, roofY - 0.18, cabCenterZ + 0.21, 0.2, 0.16, 0.09, 0.025, 0.15, 0, 0)
  }
  // Steering wheel silhouette inside cabin
  interior.addCylinder(-beltW * 0.44, cowlY + 0.03, cowlZ + 0.45, 0.16, 0.16, 0.035, 14, 'z', true, true)

  // 3. Smoothly Crowned 7-Station Arched Roof Panel (eliminates flat overhead white softbox glare!)
  const roofMat = glassRoof ? 'glass' : twoToneRoof ? 'paint_secondary' : 'paint'
  const roofPart = chassis.part(roofMat, flatShaded ? 8 : 48)
  const rRail = chassis.part(twoToneRoof ? 'paint_secondary' : 'paint', flatShaded ? 8 : 44)
  const rMidZ = (headerZ + roofEndZ) * 0.5
  const roofStations = 7
  const roofRings = []
  for (let i = 0; i < roofStations; i++) {
    const t = i / (roofStations - 1)
    const rz = lerp(headerZ - 0.02, roofEndZ + 0.02, t)
    const arch = Math.sin(t * Math.PI) // smooth longitudinal dome peaking over B-pillar
    const wScale = lerp(0.99, 0.95, t) + arch * 0.025
    const rw = roofW * wScale
    const yEdge = roofY - 0.022 + arch * 0.022
    const yTop = roofY + 0.004 + arch * 0.028
    const crownH = (hero.roofCrown ?? 0.036) + arch * 0.022
    roofRings.push([
      [0, yEdge - 0.005, rz],
      [rw, yEdge, rz],
      [rw * 0.95, yTop, rz],
      [rw * 0.62, yTop + crownH * 0.68, rz],
      [rw * 0.28, yTop + crownH * 0.94, rz],
      [0, yTop + crownH, rz],
      [-rw * 0.28, yTop + crownH * 0.94, rz],
      [-rw * 0.62, yTop + crownH * 0.68, rz],
      [-rw * 0.95, yTop, rz],
      [-rw, yEdge, rz],
    ])
  }
  roofPart.addLoft(roofRings, true, true, true)

  // 4. Crisp 3D A-pillars, B-pillars, C-pillars, and dark window trim surrounds
  const trim = chassis.part('trim', 25)
  const pillarR = hero.pillarRadius ?? 0.032
  const bPillarZ = lerp(headerZ, roofEndZ, hero.fourDoor ? 0.48 : 0.62)
  for (const side of [-1, 1]) {
    // A-pillar (painted outer frame)
    rRail.addTube([
      [side * (beltW - 0.008), cowlY - 0.01, cowlZ + 0.02],
      [side * (lerp(beltW, roofW, 0.52)), lerp(cowlY, roofY, 0.52), lerp(cowlZ, headerZ, 0.52)],
      [side * (roofW - 0.008), roofY - 0.008, headerZ],
    ], pillarR, 8, false, true)
    // Cant rail along roof edge
    rRail.addTube([
      [side * (roofW - 0.008), roofY - 0.008, headerZ],
      [side * (roofW - 0.004), roofY + 0.006, rMidZ],
      [side * (roofW * 0.95 - 0.008), roofY - 0.01, roofEndZ],
    ], pillarR * 0.92, 8, false, true)
    // C-pillar (structural painted buttress)
    const cPillarPart = hero.blackCPillar ? trim : rRail
    cPillarPart.addTube([
      [side * (roofW * 0.95 - 0.008), roofY - 0.01, roofEndZ],
      [side * lerp(roofW * 0.95, beltW * 0.92, 0.5), lerp(roofY, rearDeckY, 0.5), lerp(roofEndZ, rearGlassEndZ, 0.5)],
      [side * (beltW * 0.91), rearDeckY - 0.01, rearGlassEndZ],
    ], pillarR * (hero.thickCPillar ? 1.45 : 1.1), 8, false, true)
    // B-pillar (satin black vertical divider between front/rear side glass)
    trim.addTube([
      [side * (beltW - 0.01), beltY - 0.01, bPillarZ + 0.04],
      [side * (roofW - 0.01), roofY - 0.015, bPillarZ],
    ], pillarR * 0.85, 6, false, true)
    // Beltline window rubber trim rail
    trim.addTube([
      [side * (beltW + 0.002), cowlY + 0.005, cowlZ + 0.06],
      [side * (beltW + 0.002), beltY + 0.004, bPillarZ],
      [side * (beltW * 0.93), rearDeckY + 0.005, rearGlassEndZ - 0.04],
    ], 0.014, 6, false, true)
  }

  // Windshield wiper blades parked at base of windshield
  for (const off of [-0.28, 0.24]) {
    trim.addBox(off, cowlY + 0.025, cowlZ + 0.04, 0.44, 0.014, 0.016, 0, 0.14, 0)
  }
}

// Recessed multi-element front fascia (grilles, splitters, headlights + clear cover lenses)
function addFrontFascia(chassis, hero) {
  const { length, width, sillY, noseY, frontStyle, headlightStyle, carbonAero, noseTaper } = hero
  const zF = -length * 0.5
  const halfW = width * 0.5 * (1.0 - noseTaper * 0.85)
  const trim = chassis.part('trim', 25)
  const aero = chassis.part(carbonAero ? 'carbon' : 'trim', 25)
  const chrome = chassis.part('chrome', 25)
  const head = chassis.part('light_head', 25)
  const amber = chassis.part('light_amber', 25)
  const clear = chassis.part('glass_clear', 25)

  // Front chin splitter / lower lip
  const splitterY = sillY + (hero.frontApproachLift ?? 0.055) - 0.015
  if (hero.hasSplitter !== false) {
    aero.addBeveledBox(0, splitterY, zF - 0.018, halfW * 1.72, 0.032, 0.18, 0.008)
  }

  // Lower intake / grille assembly
  const grilleY = lerp(splitterY + 0.04, noseY - 0.04, 0.36)
  const grilleH = Math.max(0.11, (noseY - splitterY) * (frontStyle === 'ev_clean' ? 0.26 : 0.44))
  const grilleW = halfW * (frontStyle === 'ev_clean' ? 1.05 : frontStyle === 'wide_mouth' ? 1.48 : 1.24)
  trim.addBeveledBox(0, grilleY, zF + 0.012, grilleW, grilleH, 0.08, 0.012)

  // Optional horizontal grille slats / intercooler core
  if (frontStyle === 'r34_intercooler' || frontStyle === 'wide_mouth' || frontStyle === 'jdm_mesh') {
    // Visible aluminum intercooler core inside intake!
    chrome.addBox(0, grilleY - 0.01, zF + 0.025, grilleW * 0.66, grilleH * 0.65, 0.03)
    for (let k = -1; k <= 1; k++) {
      trim.addBox(0, grilleY + k * grilleH * 0.26, zF - 0.008, grilleW * 0.94, 0.014, 0.02)
    }
  } else if (frontStyle === 'mustang_grille' || frontStyle === 'chrome_grille') {
    const barPart = frontStyle === 'chrome_grille' ? chrome : trim
    // Recessed Jaguar/coupe oval-trapezoid grille frame sitting flush inside tapered nose
    barPart.addBeveledBox(0, noseY - 0.16, zF + 0.022, grilleW * 0.72, 0.17, 0.045, 0.012)
    trim.addBeveledBox(0, noseY - 0.16, zF + 0.012, grilleW * 0.66, 0.14, 0.036, 0.008)
    for (let k = -2; k <= 2; k++) {
      chrome.addBox(0, noseY - 0.16 + k * 0.026, zF + 0.002, grilleW * 0.62, 0.007, 0.01)
    }
  }

  // Side corner air curtains / brake ducts
  if (frontStyle !== 'ev_clean' && frontStyle !== 'cyber_bar' && frontStyle !== 'kei_flat') {
    for (const side of [-1, 1]) {
      trim.addBeveledBox(side * halfW * 0.62, grilleY + 0.01, zF + 0.055, halfW * 0.26, grilleH * 0.76, 0.05, 0.01, 0, side * 0.34, 0)
    }
  }

  // Bespoke Car-Specific Headlights!
  const hlY = hero.headlightY ?? (noseY - 0.085)
  const hlX = halfW * 0.68

  if (headlightStyle === 'rivian_stadium') {
    // Full-width Rivian horizontal white LED lightbar + twin iconic vertical stadium ovals!
    trim.addBeveledBox(0, hlY, zF + 0.004, halfW * 1.88, 0.14, 0.05, 0.012)
    head.addBeveledBox(0, hlY, zF - 0.02, halfW * 1.84, 0.045, 0.025, 0.008)
    for (const side of [-1, 1]) {
      // Iconic vertical stadium oval ring
      trim.addBeveledBox(side * hlX * 0.95, hlY, zF - 0.008, 0.15, 0.25, 0.05, 0.03)
      head.addBeveledBox(side * hlX * 0.95, hlY, zF - 0.032, 0.12, 0.21, 0.022, 0.025)
      trim.addBox(side * hlX * 0.95, hlY, zF - 0.042, 0.055, 0.12, 0.012)
      chrome.addCylinder(side * hlX * 0.95, hlY + 0.03, zF - 0.038, 0.022, 0.022, 0.014, 12, 'z')
      chrome.addCylinder(side * hlX * 0.95, hlY - 0.03, zF - 0.038, 0.022, 0.022, 0.014, 12, 'z')
      // Front tow hooks
      trim.addBeveledBox(side * halfW * 0.42, splitterY + 0.05, zF - 0.02, 0.06, 0.035, 0.08, 0.008)
    }
  } else if (headlightStyle === 'cyber_bar') {
    // Razor-sharp full-width Cybertruck front lightbar
    trim.addBox(0, hlY, zF + 0.005, halfW * 1.94, 0.075, 0.04)
    head.addBox(0, hlY, zF - 0.014, halfW * 1.9, 0.042, 0.02)
  } else if (headlightStyle === 'lucid_blade') {
    // Continuous razor-thin swept Lucid micro-lens lightbar + chrome canopy brow hugging the curved nose!
    trim.addBeveledBox(0, hlY, zF + 0.022, halfW * 1.44, 0.065, 0.055, 0.008)
    head.addBeveledBox(0, hlY, zF + 0.002, halfW * 1.38, 0.028, 0.022, 0.005)
    chrome.addBox(0, hlY + 0.028, zF + 0.006, halfW * 1.40, 0.014, 0.022)
    // Swept corner headlamp extensions curving smoothly into front fenders
    for (const side of [-1, 1]) {
      trim.addBeveledBox(side * halfW * 0.74, hlY, zF + 0.075, 0.26, 0.062, 0.048, 0.008, 0, side * 0.42, 0)
      head.addBeveledBox(side * halfW * 0.74, hlY, zF + 0.056, 0.23, 0.026, 0.020, 0.005, 0, side * 0.42, 0)
      chrome.addBox(side * halfW * 0.74, hlY + 0.026, zF + 0.060, 0.24, 0.013, 0.020, 0, side * 0.42, 0)
    }
  } else if (headlightStyle === 'porsche_oval') {
    // 911 GT3 RS sloped frog-eye oval lamps with 4-point matrix LEDs
    for (const side of [-1, 1]) {
      const hx = side * hlX * 0.98
      const hz = zF + 0.24
      const hy = noseY + 0.04
      trim.addCylinder(hx, hy, hz, 0.135, 0.135, 0.055, 16, 'y')
      chrome.addCylinder(hx, hy + 0.018, hz - 0.01, 0.095, 0.095, 0.03, 14, 'y')
      // 4-point Porsche LED dots
      for (const [dx, dz] of [[-0.045, -0.045], [0.045, -0.045], [-0.045, 0.045], [0.045, 0.045]]) {
        head.addBox(hx + dx, hy + 0.036, hz + dz - 0.01, 0.024, 0.014, 0.024)
      }
      clear.addCylinder(hx, hy + 0.042, hz, 0.138, 0.138, 0.016, 16, 'y')
      // Lower DRL blade strip
      head.addBox(side * halfW * 0.72, grilleY + 0.09, zF - 0.008, 0.24, 0.024, 0.018, 0, side * 0.22, 0)
    }
  } else if (headlightStyle === 'wedge_popup') {
    // Ferrari F40 / Countach: crisp flush recessed clear-covered fog/driving lamps + hood pop-up panel shutlines
    for (const side of [-1, 1]) {
      const hx = side * hlX * 0.92
      trim.addBeveledBox(hx, hlY, zF + 0.025, 0.34, 0.095, 0.07, 0.01, 0, side * 0.18, 0)
      head.addBeveledBox(hx - side * 0.06, hlY, zF - 0.005, 0.14, 0.055, 0.025, 0.008, 0, side * 0.18, 0)
      amber.addBeveledBox(hx + side * 0.09, hlY, zF + 0.01, 0.09, 0.048, 0.022, 0.006, 0, side * 0.22, 0)
      clear.addBeveledBox(hx, hlY, zF - 0.014, 0.35, 0.1, 0.014, 0.004, 0, side * 0.18, 0)
      // Pop-up headlight lid outlines on upper fenders
      trim.addBox(hx, noseY + 0.055, zF + 0.34, 0.28, 0.01, 0.22)
    }
  } else if (headlightStyle === 'mustang_tribar') {
    // Mustang S650 aggressive recessed housing with 3 crisp DRL slashes
    for (const side of [-1, 1]) {
      const hx = side * hlX * 0.94
      trim.addBeveledBox(hx, hlY, zF + 0.028, 0.38, 0.09, 0.08, 0.01, 0, side * 0.22, 0)
      for (let k = -1; k <= 1; k++) {
        head.addBox(hx + k * 0.085, hlY, zF - 0.008, 0.042, 0.055, 0.024, 0, side * 0.22, side * 0.2)
      }
      clear.addBeveledBox(hx, hlY, zF - 0.018, 0.39, 0.096, 0.012, 0.004, 0, side * 0.22, 0)
    }
  } else if (headlightStyle === 'kei_round') {
    // Honda Acty charming retro rectangular/round kei truck lamps + amber turn signals
    trim.addBeveledBox(0, hlY, zF + 0.005, halfW * 1.84, 0.17, 0.045, 0.01)
    for (const side of [-1, 1]) {
      chrome.addBeveledBox(side * halfW * 0.68, hlY, zF - 0.012, 0.22, 0.135, 0.028, 0.01)
      head.addBeveledBox(side * halfW * 0.68, hlY, zF - 0.026, 0.19, 0.11, 0.016, 0.008)
      amber.addBeveledBox(side * halfW * 0.72, hlY - 0.16, zF - 0.014, 0.14, 0.05, 0.02, 0.006)
    }
  } else {
    // Sharp modern blade / JDM rectangular / Taycan / C8 / Tesla Highland multi-element headlamps
    const isBlade = headlightStyle === 'blade' || headlightStyle === 'taycan' || headlightStyle === 'c8_blade'
    const hH = isBlade ? 0.064 : 0.105
    const hW = isBlade ? 0.34 : 0.36
    for (const side of [-1, 1]) {
      const hx = side * hlX * (isBlade ? 0.88 : 0.94)
      const yaw = side * (isBlade ? 0.38 : 0.16)
      const hz = zF + (isBlade ? 0.075 : 0.035)
      trim.addBeveledBox(hx, hlY, hz, hW, hH, 0.075, 0.01, 0, yaw, 0)
      chrome.addCylinder(hx - side * 0.05, hlY, hz - 0.018, hH * 0.28, hH * 0.28, 0.028, 12, 'z')
      chrome.addCylinder(hx + side * 0.05, hlY, hz - 0.005, hH * 0.24, hH * 0.24, 0.028, 12, 'z')
      head.addBeveledBox(hx, hlY - hH * 0.22, hz - 0.030, hW * 0.88, 0.020, 0.022, 0.004, 0, yaw, 0)
      head.addBeveledBox(hx - side * 0.03, hlY + 0.008, hz - 0.028, hW * 0.48, hH * 0.34, 0.020, 0.005, 0, yaw, 0)
      if (!isBlade) {
        amber.addBox(hx + side * (hW * 0.42), hlY, hz + 0.020, 0.055, hH * 0.72, 0.024, 0, yaw, 0)
      }
      if (headlightStyle === 'taycan') {
        trim.addBox(hx + side * 0.05, hlY - 0.14, hz + 0.005, 0.075, 0.22, 0.055, 0, yaw, 0)
      }
      clear.addBeveledBox(hx, hlY, hz - 0.038, hW + 0.008, hH + 0.006, 0.012, 0.005, 0, yaw, 0)
    }
  }
}

// Recessed multi-element rear fascia (taillights, diffusers, exhausts, license plate)
function addRearFascia(chassis, hero) {
  const { length, width, sillY, rearDeckY, taillightStyle, exhaustStyle, carbonAero, rearTaper } = hero
  const zR = length * 0.5
  const halfW = width * 0.5 * (1.0 - rearTaper * 0.78)
  const trim = chassis.part('trim', 25)
  const aero = chassis.part(carbonAero ? 'carbon' : 'trim', 25)
  const chrome = chassis.part('chrome', 25)
  const exhaust = chassis.part('exhaust', 25)
  const tail = chassis.part('light_tail', 25)
  const amber = chassis.part('light_amber', 25)
  const rev = chassis.part('light_reverse', 25)
  const clear = chassis.part('glass_clear', 25)

  // Rear diffuser valance + vertical aero strakes
  const diffY = sillY + (hero.rearDepartureLift ?? 0.085) + 0.04
  const diffW = halfW * 1.56
  aero.addBeveledBox(0, diffY, zR - 0.015, diffW, 0.16, 0.12, 0.012)
  if (hero.hasDiffuserFins !== false) {
    for (const fx of [-0.52, -0.26, 0, 0.26, 0.52]) {
      aero.addBox(fx * halfW * 0.9, diffY - 0.01, zR + 0.042, 0.018, 0.13, 0.065)
    }
  }

  // Authentic exhaust tip arrays
  const addTip = (x, y, r = 0.046) => {
    exhaust.addCylinder(x, y, zR + 0.045, r, r, 0.09, 14, 'z', true, true)
    trim.addCylinder(x, y, zR + 0.088, r * 0.78, r * 0.78, 0.02, 12, 'z', true, true)
  }
  const exY = diffY + 0.01
  if (exhaustStyle === 'dual') {
    addTip(-halfW * 0.58, exY, 0.048)
    addTip( halfW * 0.58, exY, 0.048)
  } else if (exhaustStyle === 'quad') {
    for (const s of [-1, 1]) {
      addTip(s * halfW * 0.56, exY, 0.042)
      addTip(s * halfW * 0.7, exY, 0.042)
    }
  } else if (exhaustStyle === 'twin_center') {
    addTip(-0.075, exY, 0.048)
    addTip( 0.075, exY, 0.048)
  } else if (exhaustStyle === 'triple_center') {
    addTip(-0.11, exY, 0.042)
    addTip( 0.0,  exY, 0.048)
    addTip( 0.11, exY, 0.042)
  } else if (exhaustStyle === 'quad_center') {
    for (const off of [-0.15, -0.05, 0.05, 0.15]) addTip(off, exY, 0.04)
  } else if (exhaustStyle === 'jdm_canon') {
    addTip(-halfW * 0.56, exY, 0.062)
  } else if (exhaustStyle === 'single_right') {
    addTip(halfW * 0.52, exY, 0.036)
  }

  // California Rear License Plate Recess + Plate
  const plateY = hero.plateY ?? lerp(diffY + 0.14, rearDeckY - 0.16, 0.45)
  trim.addBeveledBox(0, plateY, zR - 0.005, 0.34, 0.175, 0.035, 0.008)
  chrome.addBox(0, plateY, zR + 0.01, 0.305, 0.15, 0.01)

  // Bespoke Car-Specific Taillights!
  const tlY = hero.taillightY ?? (rearDeckY - 0.12)
  const tlX = halfW * 0.68

  if (taillightStyle === 'full_lightbar') {
    // Full-width glowing red lightbar (Cybertruck, Rivian R1T, Lucid Air, Porsche GT3 RS, Taycan)
    trim.addBeveledBox(0, tlY, zR - 0.008, halfW * 1.88, 0.095, 0.055, 0.01)
    tail.addBeveledBox(0, tlY, zR + 0.016, halfW * 1.82, 0.045, 0.025, 0.006)
    for (const side of [-1, 1]) {
      tail.addBeveledBox(side * tlX * 1.02, tlY, zR + 0.018, 0.28, 0.065, 0.028, 0.008, 0, -side * 0.12, 0)
    }
  } else if (taillightStyle === 'quad_round') {
    // Iconic Nissan Skyline GT-R R34 (big outer, smaller inner!) & Ferrari F40 twin round lamps!
    const isF40 = hero.id === 'ferrari_f40'
    if (isF40) {
      // Full-width black mesh rear grille panel framing twin round lamps per side
      trim.addBeveledBox(0, tlY, zR - 0.006, halfW * 1.86, 0.2, 0.055, 0.01)
    }
    for (const side of [-1, 1]) {
      const outerR = isF40 ? 0.068 : 0.078
      const innerR = isF40 ? 0.068 : 0.058
      const ox = side * halfW * 0.74
      const ix = side * halfW * 0.48
      // Outer ring
      trim.addCylinder(ox, tlY, zR + 0.002, outerR + 0.012, outerR + 0.012, 0.036, 16, 'z')
      tail.addCylinder(ox, tlY, zR + 0.018, outerR, outerR, 0.02, 16, 'z')
      // Inner ring (amber/red on F40, red afterburner on R34)
      trim.addCylinder(ix, tlY, zR + 0.002, innerR + 0.01, innerR + 0.01, 0.036, 16, 'z')
      ;(isF40 ? amber : tail).addCylinder(ix, tlY, zR + 0.018, innerR, innerR, 0.02, 16, 'z')
      rev.addBox(side * halfW * 0.24, tlY - 0.04, zR + 0.014, 0.075, 0.03, 0.016)
    }
  } else if (taillightStyle === 'mustang_tribar') {
    // Iconic Ford Mustang S650 3 angled vertical LED bars per side inside gloss-black panel
    trim.addBeveledBox(0, tlY, zR - 0.006, halfW * 1.86, 0.175, 0.05, 0.01)
    for (const side of [-1, 1]) {
      for (const idx of [-1, 0, 1]) {
        tail.addBeveledBox(side * (halfW * 0.64 + idx * 0.1), tlY, zR + 0.02, 0.048, 0.145, 0.026, 0.006, 0, 0, -side * 0.16)
      }
    }
  } else if (taillightStyle === 'rx7_bar') {
    // RX-7 FD3S full-width smoked glass bar with triple circular glowing lenses inside
    trim.addBeveledBox(0, tlY, zR - 0.006, halfW * 1.86, 0.15, 0.055, 0.012)
    for (const side of [-1, 1]) {
      for (const f of [0.46, 0.64, 0.8]) {
        tail.addCylinder(side * halfW * f, tlY, zR + 0.016, 0.045, 0.045, 0.02, 14, 'z')
      }
    }
    clear.addBeveledBox(0, tlY, zR + 0.024, halfW * 1.84, 0.145, 0.012, 0.006)
  } else if (taillightStyle === 'supra_quad') {
    // Supra A80 iconic dark housings with 4 glowing pods per side
    for (const side of [-1, 1]) {
      trim.addBeveledBox(side * halfW * 0.65, tlY, zR - 0.005, 0.44, 0.145, 0.055, 0.016, 0, -side * 0.14, 0)
      for (let k = 0; k < 4; k++) {
        const px = side * (halfW * 0.45 + k * 0.095)
        const p = k === 3 ? amber : tail
        p.addCylinder(px, tlY, zR + 0.02, 0.036, 0.036, 0.02, 12, 'z')
      }
      clear.addBeveledBox(side * halfW * 0.65, tlY, zR + 0.028, 0.43, 0.138, 0.012, 0.01, 0, -side * 0.14, 0)
    }
  } else if (taillightStyle === 'c8_twin_l') {
    // Corvette C8 Z06 sharp angular twin-boomerang LED blades
    for (const side of [-1, 1]) {
      const bx = side * halfW * 0.64
      trim.addBeveledBox(bx, tlY, zR - 0.006, 0.48, 0.135, 0.055, 0.01, 0, -side * 0.16, 0)
      tail.addBeveledBox(bx - side * 0.08, tlY + 0.01, zR + 0.02, 0.18, 0.075, 0.024, 0.006, 0, -side * 0.16, side * 0.2)
      tail.addBeveledBox(bx + side * 0.12, tlY + 0.01, zR + 0.01, 0.18, 0.075, 0.024, 0.006, 0, -side * 0.16, side * 0.2)
    }
  } else if (taillightStyle === 'c_clamp') {
    // Tesla Model 3 Highland / Model Y crisp C-clamp crab-claw LED lamps
    for (const side of [-1, 1]) {
      const bx = side * halfW * 0.72
      const yaw = -side * 0.22
      trim.addBeveledBox(bx, tlY, zR - 0.008, 0.36, 0.115, 0.06, 0.01, 0, yaw, 0)
      tail.addBox(bx, tlY + 0.036, zR + 0.02, 0.31, 0.024, 0.02, 0, yaw, 0)
      tail.addBox(bx, tlY - 0.036, zR + 0.02, 0.31, 0.024, 0.02, 0, yaw, 0)
      tail.addBox(bx + side * 0.14, tlY, zR + 0.005, 0.03, 0.095, 0.024, 0, yaw, 0)
      rev.addBox(bx - side * 0.05, tlY, zR + 0.018, 0.12, 0.022, 0.016, 0, yaw, 0)
    }
  } else {
    // Crisp modern boomerang / retro rectangular tri-color tail blocks
    const hH = taillightStyle === 'retro_rect' ? 0.125 : 0.095
    const hW = taillightStyle === 'retro_rect' ? 0.4 : 0.44
    for (const side of [-1, 1]) {
      const bx = side * halfW * 0.68
      const yaw = -side * (taillightStyle === 'retro_rect' ? 0.04 : 0.18)
      trim.addBeveledBox(bx, tlY, zR - 0.006, hW, hH, 0.055, 0.01, 0, yaw, 0)
      tail.addBeveledBox(bx, tlY + hH * 0.12, zR + 0.02, hW * 0.88, hH * 0.56, 0.022, 0.006, 0, yaw, 0)
      amber.addBox(bx + side * hW * 0.25, tlY - hH * 0.28, zR + 0.018, hW * 0.36, hH * 0.28, 0.018, 0, yaw, 0)
      rev.addBox(bx - side * hW * 0.22, tlY - hH * 0.28, zR + 0.018, hW * 0.34, hH * 0.28, 0.018, 0, yaw, 0)
    }
  }
}

// Bespoke iconic aero & special equipment (wings, engine bays, Waymo LiDAR, Police lightbar, Kei rack!)
function addSignatureFeatures(chassis, hero) {
  const { length, width, height, rearDeckY, rearDeckStartZ, cowlZ, headerZ, roofEndZ, wingStyle } = hero
  const halfL = length * 0.5
  const halfW = width * 0.5
  const paint = chassis.part('paint', 26)
  const carbon = chassis.part('carbon', 24)
  const trim = chassis.part('trim', 25)
  const chrome = chassis.part('chrome', 25)
  const head = chassis.part('light_head', 25)
  const tail = chassis.part('light_tail', 25)
  const amber = chassis.part('light_amber', 25)
  const blue = chassis.part('light_blue', 25)
  const clear = chassis.part('glass_clear', 25)

  // --- REAR WINGS & SPOILERS ---
  const wz = halfL - 0.18
  if (wingStyle === 'swan_neck_drs') {
    // Porsche 911 GT3 RS massive swan-neck DRS wing taller than roof!
    const wy = height + 0.055
    carbon.addBeveledBox(0, wy, wz + 0.04, width * 0.94, 0.036, 0.28, 0.008, 0.08, 0, 0)
    // Lower mainplane + upper DRS flap
    carbon.addBeveledBox(0, wy + 0.042, wz + 0.09, width * 0.92, 0.024, 0.13, 0.006, 0.18, 0, 0)
    // Swan-neck uprights reaching over top of blade
    for (const s of [-1, 1]) {
      trim.addBox(s * 0.36, lerp(rearDeckY, wy, 0.52), wz - 0.06, 0.026, wy - rearDeckY + 0.08, 0.12, -0.18, 0, 0)
      trim.addBox(s * 0.36, wy + 0.03, wz - 0.01, 0.026, 0.045, 0.16)
      // Big vertical DRS endplates
      paint.addBeveledBox(s * width * 0.47, wy + 0.02, wz + 0.05, 0.022, 0.22, 0.34, 0.005)
    }
  } else if (wingStyle === 'f40_integrated') {
    // Ferrari F40 iconic full-width body-integrated side-buttress wing!
    const wy = height - 0.04
    paint.addBeveledBox(0, wy, wz + 0.02, width * 0.96, 0.052, 0.26, 0.01, 0.06, 0, 0)
    for (const s of [-1, 1]) {
      paint.addBeveledBox(s * width * 0.465, lerp(rearDeckY, wy, 0.5), wz + 0.01, 0.07, wy - rearDeckY + 0.06, 0.34, 0.012, -0.12, 0, 0)
    }
  } else if (wingStyle === 'countach_v') {
    // Lamborghini Countach iconic chevron V-wing on twin center pylons
    const wy = height + 0.06
    paint.addBeveledBox(0, wy, wz + 0.04, width * 0.92, 0.042, 0.24, 0.008, 0.1, 0, 0)
    for (const s of [-1, 1]) {
      paint.addBeveledBox(s * 0.3, lerp(rearDeckY, wy, 0.5), wz + 0.02, 0.036, wy - rearDeckY + 0.04, 0.22, 0.006)
      paint.addBeveledBox(s * width * 0.46, wy - 0.01, wz + 0.04, 0.024, 0.18, 0.28, 0.005)
    }
  } else if (wingStyle === 'r34_wing') {
    // Nissan Skyline GT-R R34 double-element wing
    const wy = rearDeckY + 0.21
    paint.addBeveledBox(0, wy, wz + 0.02, width * 0.84, 0.036, 0.2, 0.008, 0.06, 0, 0)
    carbon.addBeveledBox(0, wy - 0.04, wz + 0.01, width * 0.8, 0.022, 0.12, 0.005)
    for (const s of [-1, 1]) {
      paint.addBeveledBox(s * width * 0.42, lerp(rearDeckY, wy, 0.5), wz + 0.02, 0.036, 0.23, 0.24, 0.008)
    }
  } else if (wingStyle === 'supra_hoop') {
    // Toyota Supra A80 signature curved arched hoop spoiler!
    const pts = []
    const wy = rearDeckY + 0.2
    for (let i = 0; i <= 12; i++) {
      const t = i / 12
      const a = t * Math.PI
      pts.push([-Math.cos(a) * width * 0.43, rearDeckY - 0.02 + Math.pow(Math.sin(a), 0.55) * 0.22, wz + 0.02])
    }
    paint.addTube(pts, 0.046, 10, false, true)
    paint.addBeveledBox(0, wy, wz + 0.03, width * 0.72, 0.034, 0.16, 0.008, 0.05, 0, 0)
  } else if (wingStyle === 'civic_pedestal' || wingStyle === 'c8_high_wing') {
    const wy = rearDeckY + (wingStyle === 'c8_high_wing' ? 0.22 : 0.18)
    const bladePart = wingStyle === 'civic_pedestal' ? carbon : paint
    bladePart.addBeveledBox(0, wy, wz + 0.03, width * 0.86, 0.034, 0.21, 0.008, 0.07, 0, 0)
    for (const s of [-1, 1]) {
      trim.addBox(s * 0.34, lerp(rearDeckY, wy, 0.5), wz, 0.026, wy - rearDeckY + 0.02, 0.12, -0.14, 0, 0)
      bladePart.addBeveledBox(s * width * 0.435, wy, wz + 0.03, 0.022, 0.14, 0.24, 0.005)
    }
  } else if (wingStyle === 'ducktail' || wingStyle === 'lip') {
    const lipPart = hero.carbonAero ? carbon : paint
    const h = wingStyle === 'ducktail' ? 0.085 : 0.045
    lipPart.addBeveledBox(0, rearDeckY + h * 0.35, halfL - 0.05, width * 0.76, h, 0.11, 0.01, 0.3, 0, 0)
  }

  // --- HOOD VENTS / FENDER LOUVERS / SIDE INTAKES ---
  if (hero.hoodVents) {
    const vz = cowlZ - 0.55
    const vy = lerp(hero.noseY, hero.cowlY, 0.58) + 0.03
    if (hero.id === 'gt3rs_992') {
      // Twin GT3 RS hood extractor nostrils + front fender louvers
      for (const s of [-1, 1]) {
        carbon.addBeveledBox(s * 0.28, vy, vz, 0.24, 0.028, 0.38, 0.006, 0.14, 0, 0)
        // Fender top louver slats over front wheels
        for (let k = 0; k < 4; k++) {
          carbon.addBox(s * halfW * 0.82, hero.cowlY - 0.02, (hero.frontAxleZ ?? -1.2) - 0.14 + k * 0.075, 0.16, 0.016, 0.035, 0.2, 0, 0)
        }
      }
    } else {
      trim.addBeveledBox(0, vy, vz, 0.42, 0.026, 0.28, 0.008, 0.12, 0, 0)
    }
  }

  if (hero.sideScoops) {
    // Dramatic mid-engine side intakes (C8 Z06 boomerang, F40 NACA ducts, Countach upper box scoops!)
    const sz = lerp(cowlZ, rearDeckStartZ, 0.78)
    const sy = lerp(hero.sillY, hero.beltY, 0.58)
    for (const s of [-1, 1]) {
      const scoopPart = hero.id === 'countach' ? paint : carbon
      scoopPart.addBeveledBox(s * (halfW + 0.018), sy, sz, 0.09, 0.26, 0.48, 0.012)
      trim.addBox(s * (halfW + 0.036), sy, sz - 0.22, 0.06, 0.21, 0.06)
      if (hero.id === 'countach') {
        // Countach signature upper shoulder airbox scoops behind side windows
        paint.addBeveledBox(s * (halfW * 0.82), hero.beltY + 0.1, rearDeckStartZ - 0.05, 0.19, 0.16, 0.42, 0.012)
        trim.addBox(s * (halfW * 0.82), hero.beltY + 0.1, rearDeckStartZ - 0.26, 0.14, 0.11, 0.04)
      }
    }
  }

  if (hero.engineBayWindow) {
    // Slotted/glass mid-engine bay cover with red twin-turbo/V8 intake manifold inside!
    const ez = lerp(rearDeckStartZ, halfL - 0.25, 0.48)
    const ey = rearDeckY + 0.015
    trim.addBeveledBox(0, ey - 0.03, ez, width * 0.54, 0.05, 0.78, 0.01)
    // Red Ferrari/Corvette valve covers visible through engine glass!
    const valveRed = chassis.part('caliper', 25)
    for (const s of [-1, 1]) {
      valveRed.addBeveledBox(s * 0.17, ey - 0.01, ez, 0.14, 0.048, 0.58, 0.01)
    }
    clear.addBeveledBox(0, ey + 0.018, ez, width * 0.52, 0.016, 0.76, 0.005)
    if (hero.id === 'ferrari_f40') {
      // F40 Lexan horizontal cooling louver slats
      for (let k = -3; k <= 3; k++) {
        trim.addBox(0, ey + 0.025, ez + k * 0.1, width * 0.48, 0.012, 0.018)
      }
    }
  }

  // --- WAYMO 5TH-GEN AUTONOMOUS LIDAR & SENSOR SUITE ---
  if (hero.waymoSensors) {
    const roofMidZ = lerp(headerZ, roofEndZ, 0.42)
    // Sleek white aerodynamic roof pod fairing
    paint.addBeveledBox(0, height + 0.065, roofMidZ, 0.56, 0.11, 0.78, 0.035)
    // Gloss black 360° spinning LiDAR dome cylinder + optical band
    trim.addCylinder(0, height + 0.19, roofMidZ, 0.205, 0.185, 0.16, 22, 'y')
    clear.addCylinder(0, height + 0.2, roofMidZ, 0.21, 0.19, 0.08, 22, 'y')
    paint.addCylinder(0, height + 0.28, roofMidZ, 0.19, 0.15, 0.045, 22, 'y')
    // Front & rear perimeter sensor pods on nose/fenders/tail
    for (const s of [-1, 1]) {
      paint.addBeveledBox(s * halfW * 0.96, hero.cowlY + 0.03, hero.frontAxleZ + 0.18, 0.08, 0.085, 0.18, 0.02)
      trim.addBox(s * halfW * 0.99, hero.cowlY + 0.03, hero.frontAxleZ + 0.18, 0.04, 0.055, 0.12)
    }
    paint.addBeveledBox(0, hero.noseY - 0.12, -halfL - 0.02, 0.22, 0.08, 0.09, 0.02)
    trim.addBox(0, hero.noseY - 0.12, -halfL - 0.06, 0.14, 0.045, 0.03)
    paint.addBeveledBox(0, height + 0.055, roofEndZ - 0.08, 0.34, 0.09, 0.24, 0.025)
    trim.addBox(0, height + 0.055, roofEndZ + 0.04, 0.24, 0.05, 0.03)
  }

  // --- MILPITAS PD POLICE INTERCEPTOR PACKAGE ---
  if (hero.policePackage) {
    // 1. Heavy-duty front steel push bumper (PB400)
    const pz = -halfL - 0.065
    for (const s of [-1, 1]) {
      trim.addBeveledBox(s * 0.42, lerp(hero.sillY, hero.noseY, 0.56), pz, 0.065, 0.44, 0.11, 0.012)
    }
    trim.addBeveledBox(0, hero.noseY - 0.12, pz - 0.01, 0.9, 0.065, 0.065, 0.01)
    trim.addBeveledBox(0, hero.sillY + 0.22, pz - 0.01, 0.9, 0.065, 0.065, 0.01)
    // 2. Full-width modern low-profile LED police roof lightbar (Red left, Blue right, Clear center, Amber rear)
    const lbZ = lerp(headerZ, roofEndZ, 0.32)
    const lbY = height + 0.075
    const lbW = width * 0.64
    trim.addBeveledBox(0, lbY, lbZ, lbW, 0.068, 0.24, 0.014)
    // Mounting feet
    for (const s of [-1, 1]) {
      trim.addBox(s * lbW * 0.44, height + 0.025, lbZ, 0.07, 0.055, 0.16)
    }
    // Red driver side, Blue passenger side, Clear takedowns, Amber traffic advisor rear
    tail.addBeveledBox(-lbW * 0.29, lbY, lbZ - 0.01, lbW * 0.38, 0.056, 0.22, 0.01)
    blue.addBeveledBox( lbW * 0.29, lbY, lbZ - 0.01, lbW * 0.38, 0.056, 0.22, 0.01)
    head.addBeveledBox(0, lbY, lbZ - 0.06, lbW * 0.2, 0.052, 0.12, 0.008)
    amber.addBeveledBox(0, lbY, lbZ + 0.09, lbW * 0.68, 0.036, 0.06, 0.006)
    // 3. Dual A-pillar Unity police searchlights
    for (const s of [-1, 1]) {
      const sx = s * halfW * 0.89
      const sy = hero.cowlY + 0.16
      const sz = cowlZ + 0.16
      chrome.addCylinder(sx, sy, sz, 0.075, 0.055, 0.09, 14, 'z')
      head.addCylinder(sx, sy, sz - 0.044, 0.066, 0.066, 0.012, 14, 'z')
    }
    // 4. Trunk radio whip antennas
    trim.addCylinder(-0.36, rearDeckY + 0.34, halfL - 0.36, 0.006, 0.004, 0.65, 6, 'y')
    trim.addCylinder( 0.36, rearDeckY + 0.24, halfL - 0.36, 0.006, 0.004, 0.45, 6, 'y')
  }

  // --- KEI TRUCK CAB-GUARD HEADACHE RACK & MUDFLAPS ---
  if (hero.keiRack) {
    const rz = roofEndZ + 0.05
    trim.addTube([
      [-halfW * 0.86, rearDeckY, rz],
      [-halfW * 0.82, height + 0.04, rz],
      [ halfW * 0.82, height + 0.04, rz],
      [ halfW * 0.86, rearDeckY, rz],
    ], 0.02, 8, false, true)
    for (const ox of [-0.36, 0, 0.36]) {
      trim.addBox(ox, lerp(rearDeckY, height, 0.55), rz, 0.022, height - rearDeckY, 0.022)
    }
    // Cute rear rubber mudflaps
    for (const s of [-1, 1]) {
      trim.addBox(s * halfW * 0.72, 0.19, halfL - 0.04, 0.22, 0.22, 0.015)
    }
  }
}

export function buildExteriorScene(hero) {
  const root = new SceneNodeBuilder('car_root')
  const chassis = root.child('body_shell')

  addLowerBody(chassis, hero)
  addGreenhouse(chassis, hero)
  addFrontFascia(chassis, hero)
  addRearFascia(chassis, hero)
  addSignatureFeatures(chassis, hero)

  const wheelNodes = buildWheelNodes(hero, hero.wheelStyle || {})
  for (const wn of wheelNodes) root.children.push(wn)

  // Per-car default PBR preview material overrides (runtime automotiveShader overrides these dynamically!)
  const hexToRgb = (hex) => {
    const h = hex.replace('#', '')
    return [
      parseInt(h.slice(0, 2), 16) / 255,
      parseInt(h.slice(2, 4), 16) / 255,
      parseInt(h.slice(4, 6), 16) / 255,
      1,
    ]
  }
  const overrides = {
    paint: {
      baseColorFactor: hexToRgb(hero.defaultHex),
      metallicFactor: hero.paintFinish === 'steel' ? 0.92 : hero.paintFinish === 'metallic' ? 0.55 : 0.22,
      roughnessFactor: hero.paintFinish === 'matte' ? 0.52 : hero.paintFinish === 'steel' ? 0.24 : 0.18,
    },
  }
  if (hero.secondaryHex) {
    overrides.paint_secondary = { baseColorFactor: hexToRgb(hero.secondaryHex), metallicFactor: 0.18, roughnessFactor: 0.24 }
  }
  if (hero.caliperHex) {
    overrides.caliper = { baseColorFactor: hexToRgb(hero.caliperHex), metallicFactor: 0.3, roughnessFactor: 0.26 }
  }
  if (hero.rimHex) {
    overrides.rim = { baseColorFactor: hexToRgb(hero.rimHex), metallicFactor: 0.85, roughnessFactor: 0.22 }
  }

  return { rootNodes: [root], materialOverrides: overrides }
}
