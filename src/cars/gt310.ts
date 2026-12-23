import * as T from 'three'
import type { Palette } from './finish'
import { type Design, mix, smooth, sat } from './shape'
import { patch, steps, rail, vec, block } from './surface'

// 997.2 GT3, non-RS. Section coordinates in mm, -Z forward. The bumper
// corners consume part of each overhang as the skin wraps around to the side.
const front = -1190.5, rear = 1164.5, nose = -2209, tail = 2240.5
const pt = (x: number, y: number, z: number) => vec(.001 * x, .001 * y, .001 * z)
const bell = (t: number) => Math.exp(-t * t)
const sides = [-1, 1]
const seq = (n: number) => steps(n, -1, 1)
const sorted = (a: number[]) => a.sort((x, y) => x - y).filter((x, i, v) => !i || x > v[i - 1] + .001)
const pi = Math.PI

// Shape-preserving Hermite sections. Turn the derivative through zero at
// each extremum, including the crown of each fender, for smooth reflections.
function survey(rows: number[][]) {
  return (s: number, col = 1) => {
    let i = 0
    while (i < rows.length - 2 && s > rows[i + 1][0]) ++i
    const a = rows[i], b = rows[i + 1], h = b[0] - a[0], v = sat((s - a[0]) / h)
    const slope = (j: number) => (rows[j + 1][col] - rows[j][col]) / (rows[j + 1][0] - rows[j][0])
    function tangent(j: number) {
      if (!j || j === rows.length - 1) return slope(i)
      const l = slope(j - 1), r = slope(j)
      return l * r <= 0 ? 0 : 2 * l * r / (l + r)
    }
    return mix(a[col], b[col], v * v * (3 - 2 * v)) + h * v * (1 - v) * ((1 - v) * tangent(i) - v * tangent(i + 1))
  }
}

// Longitudinal station, maximum half-breadth, centre, crest, shoulder break.
const section = survey([
  [nose, 782, 492, 522, 503], [-2182, 788, 518, 571, 535], [-2110, 806, 552, 639, 584],
  [-1990, 838, 592, 716, 614], [-1780, 862, 639, 759, 658], [-1520, 870, 682, 787, 687],
  [front, 871, 753, 816, 712], [-850, 862, 834, 841, 723], [-620, 843, 845, 842, 723],
  [-200, 833, 842, 837, 720], [210, 831, 843, 842, 721], [540, 850, 856, 859, 734],
  [860, 884, 871, 862, 742], [rear, 898, 877, 867, 746], [1380, 900.4, 894, 865, 741],
  [1600, 892.5, 910, 862, 733], [1810, 877, 885, 833, 720], [2030, 836, 831, 798, 694],
  [2160, 780, 760, 767, 669], [2212, 763, 703, 735, 643], [tail, 758, 643, 697, 618],
])
const skirt = (s: number) => 132 + 50 * smooth(1510, 2160, s) + 30 * smooth(-1570, -2110, s)
const sweep = (s: number) => s < 0 ? 342 * sat((-s - 1570) / 639) ** 1.19 : 425 * sat((s - 1550) / 690.5) ** 1.19
function wrap(u: number, s: number) {
  const t = Math.abs(u)
  return s - Math.sign(s) * sweep(s) * (s < 0 ? .5 * t * t + .5 * t ** 6 : .63 * t * t + .37 * t ** 5)
}
const width = (s: number) => section(s) - 32
const lightHeight = (a: number, v: number) => 646 + 111 * v - 11 * v * v - 10 * a
function bonnet(u: number, s: number, lift = 0) {
  const t = Math.abs(u), centre = section(s, 2), h = section(s, 3), shoulder = section(s, 4)
  const crown = mix(.797, .857, smooth(-1030, -520, s))
  const cap = (t - crown) / (1 - crown)
  const crease = smooth(-695, -940, s) * smooth(-2180, -1990, s)
  const seam = .532 + .124 * smooth(-2160, -820, s)
  // The inner edge of the raised lamp pod runs back to the windscreen.
  const run = smooth(.373, crown, t) * .62 + smooth(seam - .12, crown, t) * .38
  const valley = -11 * bell((t - seam) / .077) * crease
  const y = cap <= 0 ? mix(centre, h, run) + valley :
    h + (shoulder - h) * (1 - Math.sqrt(Math.max(0, 1 - cap * cap)))
  let h0 = y
  const x = width(s) * u, z = wrap(u, s)
  if (s < -1550 && t > .4) {
    // Settle both high fenders onto the tilted headlamp bezel. Project
    // the sheet into the same local axes used to place the optical glass.
    const a = (Math.abs(x) - 594) / 121, b = (z + 1935) / 119
    const v = (b - a * 53 / 119) / (1 - 53 * 20 / (119 * 121)), f = a - v * 20 / 121
    h0 = mix(y, lightHeight(f, v), smooth(1.67, .942, Math.hypot(f, v)) * smooth(1, .913, t))
  }
  return pt(x, h0 + lift, z)
}
function arch(s: number) {
  const f = s < 0
  return { z: f ? front : rear, y: f ? 323.55 : 332.8, r: f ? 364 : 367 }
}
function cut(s: number) {
  const { z, y, r } = arch(s), d = Math.abs(s - z)
  if (d > r + 13) return skirt(s)
  return mix(skirt(s), y + Math.sqrt(Math.max(0, r * r - d * d)), smooth(r + 13, r, d))
}
function flank(k: number, s: number, y: number, push = 0) {
  const { z, y: cy, r } = arch(s), edge = section(s, 4), bottom = skirt(s)
  const t = sat((y - bottom) / (edge - bottom))
  const d = Math.hypot(s - z, Math.max(0, y - cy)) - r
  const inDoor = smooth(-1000, -680, s) * smooth(970, 410, s)
  const lip = 9 * bell((d - 17) / 40)
  const dish = -16 * inDoor * bell((y - 395) / 174)
  const hem = (-20 * smooth(.18, 0, t) + 11 * bell((t - .083) / .064)) * inDoor
  const taper = (1 - inDoor) * (-17 * smooth(.28, 0, t)) - 30 * smooth(1600, 2140, s) * smooth(.36, 0, t)
  const x = section(s) - 32 * t ** 4 + (lip + dish + hem + taper) * smooth(1, .86, t)
  return pt(k * (x + push), y, wrap(1, s))
}
const across = sorted([...seq(36), ...sides.flatMap(k => [.532, .573, .628, .91, .95, .973, .99, .997].map(u => u * k))])
const levels = [0, .03, .07, .11, .145, .175, .22, .35, .5, .62, .68, .73, .8, .87, .94, 1]
const zs = sorted([...steps(65, nose, tail), -2182, -2150, -2120, -2075, -2030, -850, -690, 1530, 1600, 2170, 2200, 2225,
...[front, rear].flatMap(z => {
  const { r } = arch(z)
  return [...steps(26, 0, pi).map(a => z + r * Math.cos(a)),
  ...sides.flatMap(k => [4, 9, 13, 25, 50, 85].map(b => z + k * (r + b)))]
})])

function hoodGaps(g: T.Group, dark: T.Material) {
  for (const k of sides) {
    const seam = sorted([-2115, ...zs.filter(s => s > -2115 && s < -789), -789]).map(s => bonnet(k * (.532 + .124 * smooth(-2160, -820, s)), s, 3.5))
    rail(g, seam, .0024, dark)
    rail(g, steps(10).map(t => bonnet(k * (.45 + .083 * Math.sin(.5 * pi * t)), -2141 + 26 * (1 - Math.cos(.5 * pi * t)), 3.5)), .0023, dark)
  }
  rail(g, steps(18, -.45, .45).map(u => bonnet(u, -2141, 1)), .0022, dark)
  patch(g, dark, steps(22, -.826, .826), 3, (u, t) => bonnet(u, -892 + 190 * u * u + 88 * t, 4))
}

export function gt310Hood(hood: T.Group, paint: T.Material, dark: T.Material) {
  patch(hood, paint, across, zs.filter(z => z <= -690), bonnet)
  hoodGaps(hood, dark)
}

function skin(g: T.Group, m: Palette) {
  const { paint, black, gap } = m
  // Sample tangents on the continuous fender. Dense arch sections then
  // have no visible effect on the long reflection just below the glazing.
  const upper = patch(g, paint, across, zs, bonnet)
  const normals = upper.geometry.getAttribute('normal')
  let index = 0
  for (const s of zs) for (const u of across) {
    const dz = bonnet(u, Math.min(tail, s + 6)).sub(bonnet(u, Math.max(nose, s - 6)))
    const du = bonnet(Math.min(1, u + .018), s).sub(bonnet(Math.max(-1, u - .018), s))
    const n = dz.cross(du).normalize()
    // Roll the crown into the flank with a shared tangent at the shoulder.
    if (Math.abs(u) > .978) {
      const sign = Math.sign(u), y = section(s, 4)
      const ds = flank(sign, s + 1, y).sub(flank(sign, s - 1, y))
      const dy = flank(sign, s, y + 1).sub(flank(sign, s, y - 1))
      n.lerp(dy.cross(ds).normalize().multiplyScalar(sign), smooth(.978, 1, Math.abs(u))).normalize()
    }
    normals.setXYZ(index++, n.x, n.y, n.z)
  }
  // Keep the bright hood paint from extending through the glazing.
  patch(g, black, seq(12), steps(14, -810, 1562), (u, s) =>
    bonnet(.877 * u, s - 222 * s / 1500 * u * u, 8))
  hoodGaps(g, gap)
  block(g, black, pt(0, 155, -272), 1.097, .046, 3.434, 0)
  for (const k of sides) {
    // Sample the *uncut* side at each vertex to keep normals independent
    // of sampling density and shear where the arch turns into the sill.
    const side = patch(g, paint, zs, levels, (s, t) => flank(k, s, mix(cut(s), section(s, 4), t)))
    const normal = side.geometry.getAttribute('normal')
    let i = 0
    for (const t of levels) for (const s of zs) {
      const y = mix(cut(s), section(s, 4), t)
      const ds = flank(k, s + 1, y).sub(flank(k, s - 1, y))
      const dy = flank(k, s, y + 1).sub(flank(k, s, y - 1))
      const n = dy.cross(ds).normalize()
      normal.setXYZ(i++, n.x, n.y, n.z)
    }
    // One continuous wheel-well liner. Return to x=538 mm inboard of
    // the tire and close against the undertray, even through the arches.
    patch(g, black, zs, [0, .86, 1], (s, t) => {
      const p = flank(k, s, cut(s))
      p.x = mix(p.x, k * .538, sat(t / .86))
      p.y = mix(p.y, .142, sat((t - .86) / .14))
      return p
    })
    for (const z of [front, rear]) {
      const { r } = arch(z)
      const range = zs.filter(s => Math.abs(s - z) <= r + 13.001)
      patch(g, paint, range, [0, .3, .67, 1], (s, t) => {
        const p = flank(k, s, cut(s), -10 * t * t)
        p.y -= .006 * Math.sin(pi * t * .8)
        return p
      })
    }
    const door = (s: number, y: number) => flank(k, s, y, 2)
    const outline = [[-680, 715], [-687, 621], [-692, 425], [-684, 312], [-674, 259], [-642, 249],
    [40, 249], [270, 250], [339, 260], [398, 305], [528, 501], [583, 635], [581, 698], [558, 734]]
    rail(g, outline.map(([s, y]) => door(s, y)), .0028, gap, true)
    rail(g, steps(28, -807, 770).map(s => door(s, 247)), .0024, gap)
    const sill = steps(26, -807, 770)
    patch(g, paint, sill, [0, .065, .24, .72, .94, 1], (s, v) => {
      const p = flank(k, s, mix(130, 239, v))
      p.x += k * (.002 + .023 * Math.sqrt(1 - (2 * v - 1) ** 4)) * smooth(-807, -749, s) * smooth(770, 698, s)
      return p
    })
    rail(g, sill.map(s => flank(k, s, 136, 1)), .008, black)
    // Recess and the proud, rear-hinged door pull.
    const pod = (material: T.Material, s: number, y: number, w: number, h: number, push: number, rise: number) => {
      patch(g, material, steps(24, 0, 2 * pi), [.014, .64, .86, 1], (a, t) =>
        flank(k, s + t * w * Math.cos(a), y + t * h * Math.sin(a), push + rise * (1 - t * t)))
    }
    pod(m.trim, 428, 683, 106, 35, 3, 0)
    pod(paint, 428, 687, 110, 26, 5, 20)
    if (k === -1) pod(m.black, 502, 686, 9, 9, 24, 1)
    if (k === 1) {
      const lid = steps(34, 0, 2 * pi).map(a => bonnet(.907 + .078 * Math.sin(a), -1136 + 93 * Math.cos(a), 3))
      rail(g, lid, .0024, gap)
    }
  }
}

// The roof edge curves into the A-post, then continues back to the engine lid.
// Station, centre height, pillar half-width, lateral drop, corner sweep.
const crown = survey([
  [-850, 834, 734, -5, 177], [-680, 951, 706, 11, 148], [-370, 1129, 644, 32, 114], [-178, 1214, 604, 52, 99],
  [64, 1268, 586, 62, 65], [234, 1280, 582, 64, 27], [484, 1267, 579, 64, -22],
  [706, 1238, 581, 66, -65], [881, 1197, 596, 74, -92], [1138, 1107, 631, 83, -109],
  [1386, 1002, 682, 68, -134], [1587, 920, 754, 50, -150],
])
function canopy(u: number, s: number) {
  const z = s + crown(s, 4) * u * u
  const p = pt(crown(s, 2) * u, crown(s) - crown(s, 3) * (.64 * u * u + .36 * u ** 8), z)
  const join = smooth(-640, -850, s) + smooth(1340, 1587, s)
  if (join > 0) {
    const edge = bonnet(crown(s, 2) * u / width(z), z)
    p.y += join * (edge.y - (s < 0 ? .834 + .005 * u * u : .920 - .050 * u * u))
  }
  return p
}
function cabin(g: T.Group, m: Palette) {
  const { paint, screen, trim, black, gap } = m
  // Slightly deeper tint to soften the bright deck through both panes.
  screen.fragmentShader = screen.fragmentShader.replace("opacity=.34+.49*edge;", "opacity=.68+.28*edge;")
  const u = seq(24)
  const rearPane = steps(15, 881, 1587), frontPane = steps(14, -850, -178)
  patch(g, paint, u, sorted([...steps(18, -178, 881), 234]), canopy)
  for (const pane of [frontPane, rearPane]) {
    const fore = pane === frontPane
    const span = (s: number) => fore ? .929 : .897 - .163 * smooth(881, 1570, s)
    patch(g, screen, u, pane, (a, s) => canopy(span(s) * a, s))
    for (const k of sides) {
      patch(g, paint, 4, pane, (a, s) => canopy(k * mix(span(s), 1, a), s))
      rail(g, pane.map(s => canopy(k * span(s), s)), .012, black)
      if (fore) rail(g, steps(12, -.42, .36).map(a => canopy(.44 * k + a, -805 + 58 * a).add(vec(0, .009, -.008))), .007, black)
    }
    for (const s of [pane[0], pane[pane.length - 1]]) rail(g, u.map(a => canopy(span(s) * a, s)), .011, black)
  }
  for (const s of steps(8, 971, 1490)) rail(g, steps(12, -.68, .68).map(a => canopy(a, s).add(vec(0, .002, .002))), .001, trim)
  rail(g, steps(12, -.29, .29).map(a => canopy(a, 868)), .01, m.tail)
  for (const k of sides) {
    // Align the lower edge with the side of the glasshouse at the cowl
    // and the narrow base of the C-pillar. A narrow painted arc closes
    // around the rear quarterlight before the backlit screen takes over.
    const at = (s: number, v: number) => {
      const head = canopy(k, s), z = head.z * 1000
      const w = mix(734, 754, smooth(-675, 1437, z)) + 33 * Math.sin(pi * sat((z + 673) / 2110))
      const foot = bonnet(k * w / width(z), z)
      const p = foot.lerp(head, v)
      p.x += k * .019 * Math.sin(pi * v)
      return p
    }
    const foot = (s: number) => .026 + .146 * smooth(930, 1360, s)
    const high = (s: number) => {
      const fore = Math.sqrt(1 - sat((-s - 490) / 258) ** 3)
      const aft = Math.sqrt(1 - sat((s - 616) / 714) ** 7)
      const rise = canopy(k, s).y - at(s, 0).y
      return foot(s) + fore * aft * Math.max(0, 1 - .031 / Math.max(.01, rise) - foot(s))
    }
    const edge = sorted([...steps(35, -850, 1587), -766, -748, -716, -670, 565, 605, 655, 1254, 1296, 1310, 1322, 1329, 1330])
    const light = edge.filter(s => s >= -748 && s <= 1330)
    patch(g, paint, edge, 1, (s, v) => at(s, v * foot(s)))
    patch(g, paint, edge, 5, (s, v) => at(s, mix(high(s), 1, v)))
    patch(g, screen, light, 9, (s, v) => at(s, mix(foot(s), high(s), v)))
    for (const h of [high, foot]) rail(g, light.map(s => at(s, h(s))), .0105, black)
    rail(g, edge.map(s => canopy(k, s)), .008, paint)
    const post = (u: number, v: number) => {
      const s = 545 + 70 * v + 33 * u
      return at(s, mix(foot(s), high(s), v)).add(vec(k * .003, 0, 0))
    }
    patch(g, black, [-1, 1], 11, post)
    rail(g, steps(11).map(v => post(-1, v)), .0035, trim)
    rail(g, steps(11).map(v => post(1, v)), .0035, trim)
    rail(g, steps(9).map(v => bonnet(k * mix(.934, 1, v), -656 - 24 * v, 1)), .0028, gap)
    rail(g, steps(9).map(v => bonnet(k * mix(.947, 1, v), 529 + 29 * v, 1)), .0028, gap)
    // Compact flag mirror and painted nacelle with a separate dark plinth.
    rail(g, [pt(734 * k, 858, -513), pt(807 * k, 882, -476), pt(866 * k, 906, -432)], .023, black, true)
    const pod = (a: number, v: number) => {
      const x = Math.cos(a) * Math.sin(v), y = Math.sin(a) * Math.sin(v)
      return pt(k * (876 + 100 * x), 929 + 56 * y + 9 * x, -421 - 117 * Math.cos(v) + 26 * x)
    }
    const ring = steps(20, 0, 2 * pi)
    patch(g, paint, ring, steps(8, .01, pi * .5), pod)
    patch(g, black, ring, [0, .4, 1], (a, t) => pod(a, pi * .5).lerp(pt(k * 876, 929, -374), .131 * t).add(vec(0, 0, .006 * t)))
    patch(g, m.chrome, ring, [.131, .6, 1], (a, t) => pod(a, pi * .5).lerp(pt(k * 876, 929, -389), t).add(vec(0, 0, .005)))
    // Contoured high-back seat and bolsters visible through the smoked glass.
    const bucket = (a: number, t: number) => {
      const w = 237 - 110 * smooth(.61, .79, t) - 26 * t ** 9
      return pt(k * 370 + w * Math.cos(a), 690 + 439 * t - 24 * Math.cos(a) ** 2,
        147 + 168 * t + 72 * Math.sin(a) - 65 * (1 - t) * Math.cos(a) ** 2)
    }
    patch(g, trim, steps(14, 0, 2 * pi), steps(12), bucket)
    patch(g, trim, steps(14, 0, 2 * pi), [0, 1], (a, t) => bucket(a, 1).lerp(pt(k * 370, 1143, 315), t))
    for (const dir of sides) rail(g, steps(12).map(t => bucket(1.5 * pi + dir * .75, t)), .003, gap)
  }
  block(g, black, pt(0, 833, -427), 1.392, .099, .413, .03)
  block(g, trim, pt(-372, 872, -390), .424, .101, .235, .038)
  rail(g, steps(26, 0, 2 * pi).map(a => pt(-372 + 164 * Math.sin(a), 829 + 152 * Math.cos(a), -191 - 56 * Math.cos(a))), .019, black)
  block(g, black, pt(0, 1118, -293), .214, .06, .031, .013)
  block(g, black, pt(0, 1150, -283), .031, .062, .019, 0)
}

// A single original mipmapped atlas for optics, perforated screens and
// lettering. The surrounding bezels, ducts and splitters are separate solids.
function graphics(g: T.Group) {
  const sheet = document.createElement('canvas')
  sheet.width = 1024; sheet.height = 768
  const c = sheet.getContext('2d')!
  const map = new T.CanvasTexture(sheet)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  const ink = new T.MeshBasicMaterial({ map, side: T.DoubleSide, alphaTest: .37 })
  function ramp(y: number, h: number, ...stops: string[]) {
    const a = c.createLinearGradient(0, y, 0, y + h)
    stops.forEach((stop, i) => a.addColorStop(i / (stops.length - 1), stop))
    return a
  }
  function disc(x: number, y: number, r: number, fill: string | CanvasGradient) {
    c.fillStyle = fill; c.beginPath(); c.arc(x, y, r, 0, 2 * pi); c.fill()
  }
  const chrome = (y: number, h: number) => ramp(y, h, '#e6e6ff', '#4d5164', '#202334', '#c1ced7', '#f7f6ff', '#8b8491')
  disc(160, 160, 159, '#101021')
  disc(160, 160, 151, chrome(4, 306))
  disc(160, 160, 145, '#343040')
  disc(160, 160, 140, ramp(32, 253, '#1b1d24', '#121421', '#707787', '#b0bacd', '#303746'))
  for (let i = 0; i < 14; i++) {
    c.strokeStyle = i % 2 ? '#868995' : '#b7bbca'
    c.lineWidth = 2; c.beginPath()
    c.arc(160, 160, 130 - i * 4, -.31 * pi, -.009 * pi); c.stroke()
  }
  // Offset the two projectors diagonally, opposite the lens rake, and
  // separate their reflectors from the dark inner bezel.
  for (const [y, r, offset] of [[112, 85, -39], [221, 65, 48]]) {
    c.save(); c.translate(-offset, 0)
    disc(160, y, r + 6, '#212132')
    disc(160, y, r, chrome(y - r, r * 2))
    disc(160, y, r * .79, '#e4e5ec')
    disc(160, y, r * .72, '#292e46')
    const bulb = c.createRadialGradient(155, y + 6, 0, 160, y, .71 * r)
      ;['#ffffff', '#fbffff', '#d7eaff', '#85aff9', '#425982', '#171e32'].forEach((f, i) => bulb.addColorStop(i / 5, f))
    disc(160, y, r * .66, offset < 0 ? bulb : '#202c3c')
    disc(160, y, r * .395, offset < 0 ? '#ffffff' : '#0a0d18')
    disc(145, y - 24, 9, '#ffffff')
    c.restore()
  }
  c.fillStyle = '#101429'; c.fillRect(330, 0, 330, 92)
  c.fillStyle = chrome(0, 92); c.fillRect(333, 5, 324, 82)
  c.fillStyle = '#616079'; c.fillRect(335, 13, 320, 33)
  for (let i = 0; i < 10; i++)disc(350 + i * 32, 30, 11, '#f7fbff')
  c.fillStyle = '#f4feff'; c.fillRect(335, 55, 320, 16)
  c.fillStyle = '#101321'; c.fillRect(672, 0, 352, 176)
  c.strokeStyle = '#bd9360'; c.lineWidth = 3; c.strokeRect(680, 7, 336, 161)
  c.textAlign = 'center'
  c.fillStyle = '#faca64'; c.font = 'bold 23px Arial'; c.fillText('C A L I F O R N I A', 848, 41)
  c.font = 'bold 99px Arial'; c.fillText('AFTRHRS', 848, 139, 309)
  for (const x of [731, 965]) for (const y of [18, 157]) disc(x, y, 4, '#bebebe')
  c.save()
  c.translate(495, 186); c.scale(1.5, 1)
  c.font = 'italic 900 96px Arial'
  c.lineWidth = 5; c.strokeStyle = '#151627'; c.strokeText('GT3', 0, 0, 180)
  c.fillStyle = '#302939'; c.fillText('GT3', 0, 0, 180)
  c.restore()
  c.font = 'italic 900 73px Arial'
  c.lineWidth = 4; c.strokeStyle = '#756f73'; c.strokeText('3.8', 433, 278)
  c.fillStyle = '#9a989a'; c.fillText('3.8', 433, 278)
  const crest = new Path2D('M548 209 Q598 191 648 209 L643 264 Q639 295 598 311 Q557 295 553 264Z')
  c.fillStyle = '#dbad59'; c.fill(crest); c.lineWidth = 4; c.strokeStyle = '#221b22'; c.stroke(crest)
  c.save(); c.clip(crest)
  c.fillStyle = '#2b1c1c'; c.font = 'bold 17px Arial'; c.fillText('PORSCHE', 598, 222, 86)
  for (let i = 0; i < 6; i++) {
    c.fillStyle = i % 2 ? '#b31622' : '#221719'
    c.fillRect(i > 2 ? 549 : 598, 228 + 13 * i, 49, 12)
  }
  disc(598, 260, 23, '#e2b45d')
  c.fillStyle = '#1b1012'; c.font = 'bold 33px serif'; c.fillText('♞', 598, 272)
  c.restore()
  c.fillStyle = '#0b0c13'; c.fillRect(0, 326, 1024, 320)
  c.strokeStyle = '#333345'; c.lineWidth = 1.7
  for (let x = -325; x < 1330; x += 13) for (const k of sides) {
    c.beginPath(); c.moveTo(x, 326); c.lineTo(x + k * 308, 642); c.stroke()
  }
  c.fillStyle = ramp(651, 117, '#3a0410', '#af101e', '#730314', '#d3232d', '#5d0211', '#290210')
  c.fillRect(0, 651, 1024, 117)
  for (let i = 0; i < 33; i++) {
    disc(15 + i * 31, 750, 9, '#ff483c')
    disc(15 + i * 31, 667, 8, '#ff5136')
  }
  c.fillStyle = ramp(239, 51, '#b24800', '#ffbc63', '#ff7c24', '#9a3204')
  c.fillRect(734, 239, 216, 51)
  return (box: number[], n: number, l: number, where: (a: number, t: number) => T.Vector3) => {
    const p = patch(g, ink, n, l, where)
    const uv = []
    const [x, y, w, h] = box
    for (let j = 0; j <= l; j++) for (let i = 0; i <= n; i++) uv.push((x + w * i / n) / 1024, 1 - (y + h * (1 - j / l)) / 768)
    p.geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  }
}
type Mark = ReturnType<typeof graphics>

function fascia(s: number, u: number, t: number, push = 0) {
  const edge = bonnet(u, s), h = skirt(s), y = mix(h, 1000 * edge.y, t)
  const x = width(s) * u + u ** 3 * (1000 * flank(1, s, mix(h, section(s, 4), t)).x - width(s))
  const r = Math.abs(u)
  const noseForm = 4 * Math.sin(pi * t) - 15 * smooth(.44, .27, t) + 12 * bell((y - 354) / 32)
  const recess = smooth(295, 345, y) * smooth(531, 491, y)
  const sternForm = -26 * smooth(.182, 0, t) - 23 - 21 * recess + 14 * bell((y - 521) / 42) + 7 * bell((y - 283) / 49)
  const depth = (s < 0 ? noseForm : sternForm) * (1 - r ** 4) * smooth(1, .96, t)
  return pt(x, y, wrap(u, s) + Math.sign(s) * (depth + push))
}
const band = sorted([...levels, .28, .4, .46, .53, .57, .995])
const cheek = (s: number, u: number, y: number, d = 0) => fascia(s, u, (y - skirt(s)) / (1000 * bonnet(u, s).y - skirt(s)), d)
function noseCap(g: T.Group, m: Palette, mark: Mark) {
  const { paint, black, chrome, gap } = m
  patch(g, paint, across, band, (u, t) => fascia(nose, u, t))
  const face = (u: number, y: number, d = 0) => cheek(nose, u, y, d)
  // Chamfered chin and a stepped black lip, extended around both front corners.
  const chin = (u: number, v: number) => {
    const p = fascia(nose, u, 0)
    p.z -= (.0145 + .032 * v) * smooth(1, .895, Math.abs(u))
    p.x += .014 * v * u
    p.y -= .055 * v + .006 * smooth(.47, .54, Math.abs(u))
    return p
  }
  patch(g, black, across, [0, .13, .85, 1], chin)
  patch(g, black, across, 1, (u, t) => chin(u, 0).lerp(fascia(nose, u, 0), t))
  patch(g, black, across, 1, (u, t) => chin(u, 1).lerp(pt(683 * u, 132, -1556), t))
  for (const k of sides) {
    patch(g, black, steps(10, nose, -1569), [0, .89, 1], (s, t) => {
      const p = flank(k, s, skirt(s))
      p.y -= .061 * t * smooth(-1450, -1790, s)
      p.x += .014 * k * t
      return p
    })
  }
  const slot = (k: number, u1: number, u2: number, b: number, h: number, drift: number, lamp = false) => {
    const panel = (a: number, t: number, d: number, shrink = 0) => {
      const gap = (lamp ? .062 : .023) * (1 - Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 6))) + shrink
      const u = mix(u1 + gap, u2 - gap, a) + drift * t + (u1 < 0 ? .04 * t * (2 * a - 1) : 0)
      const y = b + mix(shrink * 600, h - shrink * 600, t) + (lamp ? 4 * Math.sin(a * pi) - 15 * a : 3 * a * a)
      return face(u * k, y, d)
    }
    const mat = lamp ? gap : black
    patch(g, mat, 16, 8, (a, t) => panel(a, t, 6))
    for (const side of [0, 1]) {
      patch(g, lamp ? chrome : paint, 16, 2, (a, t) => panel(a, side, 7 + 5 * t, -.009 * t))
      rail(g, steps(8).map(t => panel(side, t, 8)), .004, mat)
    }
    mark(lamp ? [335, 9, 319, 71] : [6, 332, 724, 213], 16, 8, (a, t) => panel(a, t, 9, .009))
  }
  slot(1, -.339, .339, 184, 123, 0)
  for (const k of sides) {
    slot(k, .377, .431, 186, 122, .056)
    slot(k, .535, .912, 189, 154, .058)
    slot(k, .566, .957, 374, 64, .016, true)
    // Light pods sit on the rising fender, with paired projector reflectors.
    const lens = (a: number, t: number, lift: number) => {
      return pt(k * (594 + 121 * a + 20 * t), lightHeight(a, t) + lift, -1935 + 119 * t + 53 * a - .55 * lift)
    }
    const ring = steps(40, 0, 2 * pi)
    patch(g, gap, ring, [.94, 1, 1.047], (a, t) => lens(Math.cos(a) * t, Math.sin(a) * t, 6))
    mark([1, 1, 318, 318], 18, 20, (a, t) => {
      const u = 2 * a - 1, v = 2 * t - 1
      return lens(u, v, 9 + 15 * Math.max(0, 1 - u * u - v * v))
    })
    // US marker at the outboard end of the apron.
    const marker = (a: number, t: number) => flank(k, -1817 + 251 * a, 523 + 33 * t + 3 * a, 4)
    patch(g, black, 8, 2, marker)
    mark([737, 241, 206, 46], 8, 2, (a, t) => marker(.024 + .952 * a, .1 + .8 * t).add(vec(k * .003, 0, 0)))
    rail(g, steps(9).map(a => flank(k, -1822 + 319 * a, 554 + 6 * a, 2)), .002, gap)
  }
  // Low pressure outlet ahead of the luggage lid.
  patch(g, black, steps(18, -.443, .443), 2, (u, t) => bonnet(u, -2183 + 28 * t + 19 * u * u, 5))
  for (const k of sides) rail(g, [bonnet(.226 * k, -2183, 7), bonnet(.226 * k, -2155, 7)], .005, paint)
  mark([545, 195, 107, 121], 4, 5, (u, t) => bonnet(.049 * (1 - 2 * u), -2069 + 116 * t, 4))
}

// Map the lens over the break between the rear apron, fender and deck.
// The outer point crosses the corner and ends on the flank.
function lensPoint(k: number, a: number, t: number, d: number) {
  const run = .51 + .668 * a + .042 * t * (1 - a)
  const edge = run <= 1
  const s = edge ? tail : tail - 1750 * (run - 1)
  const u = edge ? run : 1
  const bottom = 603 + 20 * bell(a / .11) + 99 * a ** 4.8
  const top = 754 + 16 * (1 - a) - 52 * a ** 2.7
  const y = mix(bottom, top, t)
  let p: T.Vector3
  if (y <= 1000 * bonnet(u, s).y) {
    p = edge ? cheek(tail, u, y) : flank(1, s, y)
  } else {
    let low = 0, high = 1
    for (let i = 0; i < 9; i++) {
      const f = (low + high) * .5
      if (1000 * bonnet(u - .15 * f * smooth(.78, 1, u), s - 210 * f).y < y) low = f
      else high = f
    }
    p = bonnet(u - .15 * low * smooth(.78, 1, u), s - 210 * low)
  }
  const theta = mix(.41, 1.49, smooth(.53, 1.14, run))
  p.x = k * (p.x + .001 * d * Math.sin(theta))
  p.z += .001 * d * Math.cos(theta)
  p.y += .00035 * d
  return p
}
function stern(g: T.Group, m: Palette, mark: Mark) {
  const { paint, black, trim, chrome, gap } = m
  patch(g, paint, across, band, (u, t) => fascia(tail, u, t))
  const face = (u: number, y: number, d = 0) => cheek(tail, u, y, d)
  const valance = (u: number, t: number) => face(u * (.223 - .052 * t * t), 182 + (119 - 16 * u ** 6) * t, 7)
  patch(g, black, seq(34), 3, valance)
  patch(g, black, seq(34), [0, .4, 1], (u, t) =>
    face(u, 182).lerp(pt(537 * u, 153, 1416), t))
  patch(g, trim, seq(20), 8, (u, t) => face((.376 - .04 * t ** 6) * u, 322 + 171 * t, 6))
  patch(g, black, seq(14), 2, (u, t) => face(.335 * u, 469 + 26 * t, 9))
  mark([674, 2, 347, 171], 12, 8, (u, t) => pt((u - .5) * 316, 332 + 155 * t, 2222 + 5 * t))
  mark([356, 108, 286, 87], 12, 6, (u, t) => bonnet((u - .5) * .242, 2172 - 41 * t, 8))
  const slit = (u: number, t: number) => face((.409 + .023 * t) * u, 575 + 31 * t, 6)
  mark([5, 331, 989, 52], 28, 3, (u, t) => slit(u * 2 - 1, t))
  rail(g, seq(26).map(v => face(.52 * v, 620, 2)), .0024, gap)
  // Rolled horizontal returns define the inset rear panel. The upper
  // ledge follows both extraction slots out to the bumper corners.
  patch(g, paint, steps(28, -.944, .944), [0, .3, .76, 1], (u, t) =>
    face(u, 494 + 32 * t, (1 - u ** 4) * 7 * Math.sin(pi * t)))
  for (const k of sides) {
    patch(g, paint, steps(16, .164, .965), [0, .31, .72, 1], (u, t) =>
      face(u * k, 270 + 45 * t - 14 * u, 9 * Math.sin(pi * t) * smooth(.164, .31, u) * smooth(.966, .71, u)))
    rail(g, [slit(k * .546, 0), slit(k * .546, 1)], .006, paint)
    const tube = steps(22, 0, 2 * pi)
    const pipe = (a: number, r: number, z: number) => pt(k * 56 + r * Math.cos(a), 237 + r * Math.sin(a), z)
    patch(g, black, tube, [0, 1], (a, v) => pipe(a, 48, 2137 + 96 * v))
    patch(g, trim, tube, [0, 1], (a, t) => pipe(a, 48 - 6 * t, 2233))
    patch(g, black, tube, [0, 1], (a, t) => pipe(a, 42 * t, 2229))
    const vent = (a: number, t: number) => {
      const p = face(k * (.745 + .167 * t + .043 * a + .031 * Math.sin(pi * t)), 294 + 201 * t, 7 + 3 * a)
      return p
    }
    patch(g, black, 2, 9, vent)
    patch(g, trim, 1, 9, (a, t) => vent(.11 * a, t))
    rail(g, steps(8).map(t => vent(1, t)), .005, paint)
    rail(g, steps(12).map(t => flank(k, 1541 + 467 * t, 557 + 142 * t, 3)), .0025, gap)
    rail(g, steps(12).map(t => bonnet(k * (.56 + .059 * t), 1587 + 553 * t, 3)), .0025, gap)
    // Stepped LED combination lens, clear reverse strip and red light guides.
    patch(g, gap, 31, 10, (a, t) => lensPoint(k, a, t, 8))
    mark([6, 653, 1012, 110], 31, 10, (a, t) => lensPoint(k, a, t, 13))
    patch(g, chrome, 36, 6, (a, t) => lensPoint(k, .035 + .61 * a, .464 + .266 * t + (.077 - .146 * t) * a ** 3, 20))
    for (const t of [.217, .849]) {
      patch(g, m.tail, 24, 1, (a, v) => lensPoint(k, .046 + .777 * a, t + .057 * v, 20))
      for (let j = 0; j < 16; j++) {
        const a = .064 + .042 * j
        patch(g, m.tail, 1, 1, (q, v) => lensPoint(k, a + .019 * q, t - .062 + .15 * v, 21))
      }
    }
  }
}
function aero(g: T.Group, m: Palette, mark: Mark) {
  const { paint, black, gap } = m
  // Ram-air channels below a second, full-width bridge.
  const base = (u: number, t: number) => {
    const y = 903 + 27 * t + 12 * Math.sin(pi * t) - 23 * u * u
    return pt((442 + 52 * t) * u, y, 1590 + 415 * t - 29 * u * u)
  }
  patch(g, paint, seq(20), 10, base)
  patch(g, paint, seq(20), 6, (u, v) => {
    const p = base(u, 1).lerp(bonnet(.607 * u, 2119), v)
    p.z -= .054 * Math.sin(pi * v)
    return p
  })
  rail(g, seq(24).map(u => base(u, 1)), .007, black)
  for (const k of sides) {
    patch(g, paint, 10, 4, (t, v) => base(k, t).lerp(bonnet(k * .527, 1590 + 469 * t), v))
    mark([5, 342, 722, 258], 10, 5, (a, t) => base(k * (.035 + .881 * a), .095 + .36 * t).add(vec(0, .003, 0)))
    for (let j = 0; j < 3; j++)rail(g, steps(7, .037, .912).map(a => base(k * a, .163 + j * .107).add(vec(0, .006, 0))), .003, gap)
    const stand = (a: number, t: number) => pt(k * (413 + 58 * t - 19 * Math.sin(pi * t)), 892 + 143 * t, 1716 + 124 * t + a * (242 - 74 * t) - 41 * Math.sin(t * pi))
    patch(g, paint, 4, 9, stand)
    for (const a of [0, 1]) rail(g, steps(9).map(t => stand(a, t)), .013, paint)
    for (const t of [.77, .86]) block(g, black, stand(.794, t), .044, .011, .011, 0)
  }
  const foil = (u: number, t: number, thickness: number) => {
    const y = 1027 + 27 * t - 12 * u * u - 16 * Math.sin(t * pi) + thickness * (24 + 13 * Math.sin(t * pi))
    return pt(732 * u, y, 1804 + 322 * t - 56 * u * u)
  }
  for (const v of [0, 1]) {
    patch(g, paint, seq(24), 8, (u, t) => foil(u, t, v))
    patch(g, v === 1 ? black : paint, seq(24), 1, (u, t) => foil(u, v, t))
  }
  rail(g, seq(24).map(u => foil(u, 1, 1)), .009, black)
  for (const k of sides) {
    const fin = (a: number, t: number) => {
      const drop = 103 - 23 * a + 25 * Math.sin(pi * a)
      return pt(k * (732 + 6 * Math.sin(pi * t)), 1041 + 34 * a - drop * (1 - t),
        1735 + 365 * a + 39 * (1 - t) ** 3 * (1 - 2.72 * a))
    }
    patch(g, paint, 10, 6, fin)
    for (const t of [0, 1]) rail(g, steps(9).map(a => fin(a, t)), .006, paint)
    mark([351, 215, 162, 74], 4, 2, (a, t) => fin(.493 + .316 * k * (.5 - a), .274 + .371 * t).add(vec(.01 * k, 0, 0)))
  }
}

export function gt310(body: T.Group, _d: Design, m: Palette) {
  const mark = graphics(body)
  skin(body, m)
  cabin(body, m)
  noseCap(body, m, mark)
  stern(body, m, mark)
  aero(body, m, mark)
  return {
    top: (u: number, z: number, lift = 0) => bonnet(u, 1000 * z, 1000 * lift),
    halo: (k: number) => lensPoint(k, .306, .45, 68),
  }
}
