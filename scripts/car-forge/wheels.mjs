// High-precision multi-part wheel, tire, drilled rotor, and painted brake caliper forge.
// Emits wheel_fl, wheel_fr, wheel_rl, wheel_rr + caliper_fl..rr in exact vehicle coordinates
// (Y-up, ground Y=0, front -Z, rear +Z, left -X, right +X).
import { SceneNodeBuilder } from './glb-writer.mjs'

// Lathe a profile [[xLocal, r], ...] around the X axle (right-handed CCW outward).
// xLocal is along axle (+ is outboard on right wheel, mirrored for left wheel).
function addTireLathe(part, profile, radialSegs = 28, sign = 1) {
  // For right wheel (sign=+1), outboard is +X; profile goes inner-bead -> outer-bead.
  // Reversing when sign=-1 keeps outward winding consistent!
  const pts = sign > 0 ? profile : [...profile].reverse().map(([x, r]) => [-x, r])
  const rings = pts.map(([x, r]) => {
    const ring = []
    for (let i = 0; i < radialSegs; i++) {
      const th = (i / radialSegs) * Math.PI * 2
      // Advancing along +X, outward CCW from +X: y = -sin, z = cos
      ring.push([x, -Math.sin(th) * r, Math.cos(th) * r])
    }
    return ring
  })
  part.addLoft(rings, true, false, false)
}

export function buildWheelNodes(spec, wheelStyle) {
  const { wheelbase, track, tireRadius, frontAxleZ, rearAxleZ } = spec
  const fz = frontAxleZ ?? -wheelbase * 0.5
  const rz = rearAxleZ ?? wheelbase * 0.5
  const halfTrack = track * 0.5

  const frontWidth = wheelStyle.widthFront ?? 0.245
  const rearWidth = wheelStyle.widthRear ?? frontWidth
  const rimRatio = wheelStyle.rimRatio ?? 0.68 // rim outer radius / tire radius
  const spokes = wheelStyle.spokes ?? 5
  const style = wheelStyle.design ?? 'twin5' // 'turbine'|'cyber'|'twin5'|'forged6'|'yspoke'|'star5'|'phonedial'|'spider'|'multi10'|'steelie'|'kei'

  const corners = [
    { name: 'wheel_fl', calName: 'caliper_fl', x: -halfTrack, z: fz, sign: -1, width: frontWidth, front: true },
    { name: 'wheel_fr', calName: 'caliper_fr', x:  halfTrack, z: fz, sign:  1, width: frontWidth, front: true },
    { name: 'wheel_rl', calName: 'caliper_rl', x: -halfTrack, z: rz, sign: -1, width: rearWidth,  front: false },
    { name: 'wheel_rr', calName: 'caliper_rr', x:  halfTrack, z: rz, sign:  1, width: rearWidth,  front: false },
  ]

  const nodes = []
  for (const c of corners) {
    const R = tireRadius
    const rRim = R * rimRatio
    const hw = c.width * 0.5
    const s = c.sign // +1 right (+X outboard), -1 left (-X outboard)

    const wNode = new SceneNodeBuilder(c.name, [c.x, R, c.z])
    const tirePart = wNode.part('tire', 42)
    const rimPart = wNode.part('rim', 28)
    const darkPart = wNode.part('trim', 30)
    const chromePart = wNode.part('chrome', 26)
    const rotorPart = wNode.part('brake_disc', 26)

    // 1. Contoured automotive tire with crisp sidewall shoulder and subtle tread crown
    const tireProfile = [
      [-hw * 0.88, rRim * 0.96],
      [-hw * 0.96, rRim * 1.03],
      [-hw * 1.02, R * 0.86],
      [-hw * 0.94, R * 0.97],
      [-hw * 0.72, R * 0.998],
      [ 0,         R],
      [ hw * 0.72, R * 0.998],
      [ hw * 0.94, R * 0.97],
      [ hw * 1.02, R * 0.86],
      [ hw * 0.96, rRim * 1.03],
      [ hw * 0.88, rRim * 0.96],
    ]
    addTireLathe(tirePart, tireProfile, 28, s)

    // 2. Deep alloy barrel + machined outer rim lip (creased!)
    const dish = wheelStyle.dish ?? 0.045
    const lipX = hw * 0.86
    const faceX = lipX - dish
    const barrelProfile = [
      [lipX,       rRim * 1.01],
      [lipX + 0.008, rRim * 0.985],
      [lipX,       rRim * 0.935],
      [faceX,      rRim * 0.91],
      [-hw * 0.76, rRim * 0.88],
      [-hw * 0.84, rRim * 0.94],
    ]
    addTireLathe(rimPart, barrelProfile, 28, s)

    // Dark inner barrel backing so wheel never looks hollow from opposite angle
    darkPart.addCylinder(-s * hw * 0.55, 0, 0, rRim * 0.84, rRim * 0.84, 0.02, 20, 'x', true, true)

    // 3. Center hub + lugs / center-lock nut
    const hubR = rRim * (style === 'steelie' || style === 'kei' ? 0.34 : 0.24)
    const hubPart = style === 'steelie' ? chromePart : rimPart
    hubPart.addCylinder(s * (faceX - 0.015), 0, 0, hubR, hubR * 0.88, 0.048, 16, 'x', true, true)

    if (style === 'yspoke') {
      // Porsche GT3 RS red/anodized center-lock nut
      const nutPart = wNode.part('caliper', 25)
      nutPart.addCylinder(s * (faceX + 0.014), 0, 0, hubR * 0.52, hubR * 0.44, 0.028, 6, 'x', true, true)
    } else if (style !== 'cyber' && style !== 'steelie') {
      // 5 lug bolts
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2
        const lr = hubR * 0.62
        chromePart.addCylinder(s * (faceX + 0.008), -Math.sin(a) * lr, Math.cos(a) * lr, 0.011, 0.011, 0.016, 6, 'x', true, true)
      }
    }

    // 4. Bespoke spokes per wheel design
    const addSpoke = (part, r0, r1, w0, w1, depth0, depth1, angle, tiltAngle = 0) => {
      const th0 = angle
      const th1 = angle + tiltAngle
      const cs0 = Math.cos(th0), sn0 = Math.sin(th0)
      const cs1 = Math.cos(th1), sn1 = Math.sin(th1)
      // Tangent vectors perpendicular to radial in YZ
      const ty0 = cs0, tz0 = sn0
      const ty1 = cs1, tz1 = sn1
      const x0o = s * depth0, x0i = s * (depth0 - 0.026)
      const x1o = s * depth1, x1i = s * (depth1 - 0.022)
      const p = (x, y, z) => [x, y, z]
      const y0 = -sn0 * r0, z0 = cs0 * r0
      const y1 = -sn1 * r1, z1 = cs1 * r1
      const a0 = p(x0o, y0 - ty0 * w0, z0 - tz0 * w0)
      const a1 = p(x0o, y0 + ty0 * w0, z0 + tz0 * w0)
      const a2 = p(x0i, y0 + ty0 * w0, z0 + tz0 * w0)
      const a3 = p(x0i, y0 - ty0 * w0, z0 - tz0 * w0)
      const b0 = p(x1o, y1 - ty1 * w1, z1 - tz1 * w1)
      const b1 = p(x1o, y1 + ty1 * w1, z1 + tz1 * w1)
      const b2 = p(x1i, y1 + ty1 * w1, z1 + tz1 * w1)
      const b3 = p(x1i, y1 - ty1 * w1, z1 - tz1 * w1)
      // Ensure outward winding regardless of sign s
      if (s > 0) {
        part.addLoft([[a0, a1, a2, a3], [b0, b1, b2, b3]], true, true, true, 0)
      } else {
        part.addLoft([[a3, a2, a1, a0], [b3, b2, b1, b0]], true, true, true, 0)
      }
    }

    if (style === 'cyber') {
      // Cybertruck faceted angular matte-black aero wheel cover
      darkPart.addCylinder(s * (lipX - 0.014), 0, 0, rRim * 0.93, rRim * 0.88, 0.024, 7, 'x', true, true)
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * Math.PI * 2
        addSpoke(darkPart, rRim * 0.24, rRim * 0.93, 0.036, 0.044, lipX + 0.004, lipX - 0.008, a, 0)
      }
    } else if (style === 'turbine') {
      // Tesla Uberturbine directional 10-blade wheel
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2
        addSpoke(rimPart, hubR * 0.85, rRim * 0.92, 0.014, 0.017, faceX + 0.014, lipX - 0.014, a, s * 0.26)
      }
    } else if (style === 'twin5') {
      // Rivian 22" / Sport 5-twin-spoke
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2
        addSpoke(rimPart, hubR * 0.8, rRim * 0.92, 0.015, 0.013, faceX + 0.01, lipX - 0.016, a - 0.14, 0.04)
        addSpoke(rimPart, hubR * 0.8, rRim * 0.92, 0.015, 0.013, faceX + 0.01, lipX - 0.016, a + 0.14, -0.04)
      }
    } else if (style === 'yspoke' || style === 'spider') {
      // Porsche GT3 RS / C8 Z06 forged Y-spoke (5 forks -> 10 outer tips)
      const count = style === 'spider' ? 5 : 6
      for (let k = 0; k < count; k++) {
        const a = (k / count) * Math.PI * 2
        addSpoke(rimPart, hubR * 0.82, rRim * 0.5, 0.016, 0.012, faceX + 0.006, faceX + 0.012, a, 0)
        addSpoke(rimPart, rRim * 0.48, rRim * 0.92, 0.01, 0.01, faceX + 0.012, lipX - 0.015, a, 0.2)
        addSpoke(rimPart, rRim * 0.48, rRim * 0.92, 0.01, 0.01, faceX + 0.012, lipX - 0.015, a, -0.2)
      }
    } else if (style === 'forged6') {
      // Nissan R34 / TE37 classic concave 6-spoke forged wheel
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2
        addSpoke(rimPart, hubR * 0.8, rRim * 0.91, 0.022, 0.025, faceX - 0.01, lipX - 0.014, a, 0)
      }
    } else if (style === 'star5') {
      // Ferrari F40 iconic deep-dish 5-spoke star
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2
        addSpoke(rimPart, hubR * 0.85, rRim * 0.9, 0.026, 0.022, faceX - 0.005, faceX + 0.01, a, 0)
      }
    } else if (style === 'phonedial') {
      // Lamborghini Countach iconic 5-hole solid phone-dial dish
      rimPart.addCylinder(s * (faceX - 0.004), 0, 0, rRim * 0.91, rRim * 0.91, 0.024, 24, 'x', true, true)
      for (let k = 0; k < 5; k++) {
        const a = (k / 5) * Math.PI * 2
        const hr = rRim * 0.57
        darkPart.addCylinder(s * (faceX + 0.008), -Math.sin(a) * hr, Math.cos(a) * hr, rRim * 0.19, rRim * 0.19, 0.016, 14, 'x', true, true)
      }
    } else if (style === 'multi10') {
      // Civic Type R / Mustang / Lucid 10-spoke sport forged
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2
        addSpoke(rimPart, hubR * 0.82, rRim * 0.92, 0.013, 0.012, faceX + 0.005, lipX - 0.016, a, 0)
      }
    } else if (style === 'steelie' || style === 'kei') {
      // Police steelie (dark steel disc + chrome dog-dish cap) or Kei white steelie
      const discPart = style === 'steelie' ? darkPart : rimPart
      discPart.addCylinder(s * (faceX + 0.004), 0, 0, rRim * 0.91, rRim * 0.91, 0.024, 20, 'x', true, true)
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2
        const hr = rRim * 0.65
        darkPart.addCylinder(s * (faceX + 0.016), -Math.sin(a) * hr, Math.cos(a) * hr, rRim * 0.08, rRim * 0.08, 0.008, 8, 'x', true, true)
      }
    } else {
      for (let k = 0; k < spokes; k++) {
        const a = (k / spokes) * Math.PI * 2
        addSpoke(rimPart, hubR * 0.85, rRim * 0.92, 0.018, 0.016, faceX + 0.005, lipX - 0.015, a, 0)
      }
    }

    // 5. Brake rotor disc (spins with wheel)
    const rotorR = rRim * (c.front ? 0.74 : 0.66)
    if (style !== 'steelie' && style !== 'kei') {
      rotorPart.addCylinder(s * (faceX - 0.048), 0, 0, rotorR, rotorR, 0.026, 22, 'x', true, true)
    }

    nodes.push(wNode)

    // 6. Stationary multi-piston brake caliper (steers on front, does NOT roll!)
    if (style !== 'steelie' && style !== 'kei') {
      const calNode = new SceneNodeBuilder(c.calName, [c.x, R, c.z])
      const calPart = calNode.part('caliper', 28)
      const calZ = c.front ? rotorR * 0.76 : -rotorR * 0.76
      calPart.addBeveledBox(s * (faceX - 0.042), rotorR * 0.14, calZ, 0.068, rotorR * 0.56, 0.082, 0.012)
      nodes.push(calNode)
    }
  }
  return nodes
}
