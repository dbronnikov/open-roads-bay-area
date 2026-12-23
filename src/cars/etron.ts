import type * as T from 'three'
import { axleFit } from './axles'
import type { Face } from './face'
import { solid, type Palette } from './finish'
import type { Trim } from './rear'
import { mix, sat, smooth, type Design } from './shape'
import { block, patch, rail as tube, steps, vec } from './surface'

// GE e-tron SUV, original metre sections. Front is negative Z. The hood
// camera samples the same bonnet as the exterior, without the glasshouse.
const both = [-1, 1]
const wave = (v: number) => Math.sin(Math.PI * v)
const bell = (v: number) => Math.exp(-v * v)
const sorted = (a: number[]) => a.sort((x, y) => x - y).filter((x, i, v) => !i || x - v[i - 1] > .00001)
// Keep the fit of curved strips while dropping near-collinear samples
// along straight window borders and sills before the tube sweep.
function rail(body: T.Group, points: T.Vector3[], radius: number, mat: T.Material) {
  const path = [points[0]]
  for (let i = 1; i < points.length - 1; i++) {
    const a = path[path.length - 1], b = points[i + 1]
    const line = b.clone().sub(a)
    const t = sat(points[i].clone().sub(a).dot(line) / (line.lengthSq() || 1))
    if (a.clone().lerp(b, t).distanceTo(points[i]) > .00065) path.push(points[i])
  }
  path.push(points[points.length - 1])
  tube(body, path, radius, mat)
}
export function etronBody(body: T.Group, d: Design, m: Palette, front: Face, back: Face) {
  const { L, cowl } = d
  const { paint, chrome, black, glass, gap, trim } = m
  const solidRed = solid('#77152a'), led = solid('#effaff')
  const wheel = [axleFit(d.spec, true), axleFit(d.spec, false)]
  // Clearance includes the combined suspension roll and braking dive.
  const r = wheel[0].radius + .076
  const base = .186
  // The face coordinates turn the front and rear corners. End this
  // remapping before the wheel wells to keep the wheel cuts circular.
  function end(z: number) {
    const nose = z < 0
    const face = nose ? front : back
    const t = sat((Math.abs(z) - (nose ? 2.01 : 1.94)) / (L - (nose ? 2.01 : 1.94)))
    return { face, t, bend: t ** 2.6 }
  }
  const belt = (z: number) => 1.122 + .031 * z + .024 * bell((z - 1.60) / .83) - .102 * smooth(-.935, -1.4, z) - .069 * smooth(-1.60, -2.43, z)
  const width = (z: number) => .922 + .014 * bell((z + 1.50) / .63) + .015 * bell((z - 1.42) / .63)
  function top(u: number, z: number, lift = 0) {
    const { face, t, bend } = end(z)
    const edge = face.edge(.97 * u, 1)
    const v = Math.abs(u), shoulder = belt(z)
    const hood = 1.144 - .154 * ((z - cowl) / 1.232) ** 2
    const centre = mix(hood, shoulder + .046, smooth(cowl, -.96, z))
    const shape = mix(centre, shoulder + .026, smooth(.42, .925, v)) - .026 * v ** 18
    const crease = .016 * bell((v - .57 - .13 * (z + 2)) / .075) + .009 * bell((v - .81) / .084)
    const height = shape + crease * smooth(-2.45, -2.14, z) * smooth(-.91, -1.28, z)
    return vec(mix(width(z) * u, edge.x, bend), mix(height, edge.y, bend) + lift, z + t * (edge.z - Math.sign(z) * L))
  }
  function side(sign: number, z: number, v: number, offset = 0) {
    const { face, t, bend } = end(z)
    const edge = face.edge(.97, v)
    const y = mix(mix(base, belt(z), v), edge.y, bend)
    const fender = .006 * smooth(.55, .451, Math.hypot(z - wheel[+(z >= 0)].z, Math.max(0, y - wheel[0].radius)))
    const swage = .013 * bell((v - .858) / .092) + .003 * bell((v - .875) / .035)
    const flank = -.021 * bell((v - .407) / .22) - .015 * smooth(.26, .017, v) + .009 * wave(v)
    return vec(sign * (mix(width(z) + (swage + flank + fender) * smooth(1, .943, v), edge.x, bend) + offset),
      y, z + t * (edge.z - Math.sign(z) * L))
  }
  const sideY = (s: number, z: number, y: number, h = 0) => {
    const { face, bend } = end(z)
    const lo = mix(base, face.bottom, bend)
    return side(s, z, (y - lo) / (mix(belt(z), face.rim(.97), bend) - lo), h)
  }
  const xs = front.xs.map(x => x / .97)
  const zs = sorted([...steps(48, -L, L), ...steps(7, -L, -2.01), ...steps(7, 1.94, L)])
  patch(body, paint, [...xs.slice(1).reverse().map(x => -x), ...xs], zs, top)
  block(body, black, vec(0, .235, 0), 1.27, .118, 4.48, .03)
  const wheelCuts = sorted([...zs, ...wheel.flatMap(a => steps(30, 0, Math.PI).map(t => a.z + r * Math.cos(t)))])
  for (const s of both) {
    const cut = (z: number) => {
      const a = wheel[+(z >= 0)], dz = Math.abs(z - a.z)
      return dz > r + .00001 ? 0 : (a.radius + Math.sqrt(Math.max(0, r * r - dz * dz)) - base) / (belt(z) - base)
    }
    // Independent panels to either side of each arch keep the part below
    // axle height vertical. Normals come from the uncut fender.
    const intervals = [-L, ...wheel.flatMap(a => [a.z - r, a.z + r]), L]
    for (let i = 1; i < intervals.length; i++) {
      const span = wheelCuts.filter(z => z >= intervals[i - 1] - .00001 && z <= intervals[i] + .00001)
      const f = (z: number, v: number) => v > .858 || i % 2 ? v : mix(cut(z), .858, v / .858)
      const rows = i === 1 || i === 5 ? front.ys :
        [0, .067, .149, .219, .331, .475, .568, .681, .767, .801, .836, .858, .877, .895, .923, .956, .982, 1]
      const panel = patch(body, paint, span, rows, (z, t) => side(s, z, f(z, t)))
      const n = panel.geometry.attributes.normal
      let k = 0
      for (const t of rows) for (const z of span) {
        const v = f(z, t)
        const normal = side(s, z + .002, v).sub(side(s, z - .002, v))
          .cross(side(s, z, v + .002).sub(side(s, z, v - .002))).normalize()
        n.setXYZ(k++, normal.x, normal.y, normal.z)
      }
      patch(body, black, span, [0, .76, 1], (z, v) => {
        const p = side(s, z, f(z, 0))
        p.x = mix(p.x, s * .601, sat(v / .76))
        p.y = mix(p.y, base, sat((v - .76) / .24))
        return p
      })
      if (i % 2) {
        const limit = (z: number) => i === 1 ? .327 : i === 3 ? .368 + .042 * smooth(-.78, .86, z) : .58 + .048 * smooth(1.91, 2.34, z)
        // The bumper turns sharply inboard near the floor. Match the
        // corner subdivisions so the paint cannot show through its trim.
        const rows = i === 3 ? [0, .19, .7, .95, 1] : sorted([...steps(21), .19, .7, .95])
        patch(body, trim, span, rows, (z, t) =>
          sideY(s, z, mix(side(s, z, 0).y, limit(z), t), .008 + .009 * wave(t)))
        rail(body, span.map(z => sideY(s, z, limit(z), .005)), .004, black)
        if (i !== 3) {
          const face = i === 1 ? front : back, z = i === 1 ? -L : L
          patch(body, trim, [0, .31, .60, .80, 1], rows, (u, v) => {
            const y = mix(face.bottom, limit(z), v)
            const p = face.at(s * .963, y, .015)
            return p.lerp(sideY(s, z, y, .008 + .009 * wave(v)), u).add(vec(s * .003 * wave(u), 0, Math.sign(z) * .009 * wave(u)))
          })
        }
      }
    }
    for (const a of wheel) {
      const arc = steps(32, 0, Math.PI)
      const shoulder = (t: number, v: number) => {
        const radius = r + .056 * v
        const z = a.z + radius * Math.cos(t), y = a.radius + radius * Math.sin(t)
        return sideY(s, z, y, .004 + .009 * wave(v))
      }
      patch(body, trim, arc, [0, .22, .72, 1], shoulder)
      rail(body, arc.map(t => shoulder(t, 0)), .006, black)
      for (const t of [0, Math.PI]) {
        patch(body, trim, [0, .22, .72, 1], 5, (v, u) => {
          const p = shoulder(t, v)
          return sideY(s, p.z, mix(a.radius, base, u), .004 + .009 * wave(v))
        })
        patch(body, black, 1, 2, (v, u) => {
          const p = sideY(s, shoulder(t, 0).z, mix(a.radius, base, u))
          p.x = mix(p.x, s * .605, v)
          return p
        })
      }
    }
    // Battery sill inlays have a rising kick just ahead of the rear arch.
    const sill = (u: number, v: number) => sideY(s, mix(-.756 + .194 * v, .597 + .178 * v, u), .383 + .053 * u + .064 * v, .019)
    patch(body, black, 16, 2, sill)
    patch(body, chrome, 16, 2, (u, v) => sill(u, .085 + .684 * v).add(vec(.005 * s, 0, 0)))
    rail(body, steps(16).map(u => sill(u, .358).add(vec(.006 * s, 0, 0))), .003, trim)
    for (const [foot, waist, tip] of [[-.948, -.956, -.919], [.126, .144, .197], [.82, 1.242, 1.265]]) {
      const zAt = (t: number) => mix(foot, waist, smooth(.315, .794, t)) + (tip - waist) * smooth(.78, 1, t)
      const seam = steps(26, .198, 1).map(v => side(s, zAt(v), v, .005))
      for (const u of [.996, .98, .955, .925, .89, .86]) seam.push(top(s * u, tip, .005))
      tube(body, seam, .003, gap)
      if (foot < 0) continue
      const z = waist - .169
      const point = side(s, z, .817, .009)
      block(body, black, point, .015, .032, .211, .011)
      block(body, paint, point.clone().add(vec(.011 * s, .009, 0)), .03, .03, .218, .014)
    }
    // Charge flap behind the front wheel and its horizontal release strip.
    const flap = steps(30, 0, Math.PI * 2).map(t => {
      const p = (k: number) => Math.sign(k) * Math.abs(k) ** .325
      return sideY(s, -1.136 + .151 * p(Math.cos(t)), .842 + .078 * p(Math.sin(t)), .003)
    })
    rail(body, flap, .0028, gap)
    patch(body, black, 9, 1, (u, v) => sideY(s, mix(-1.294 + .061 * v, -.967, u), .907 + .028 * v, .007))
    rail(body, steps(6, -1.126, -1.009).map(z => sideY(s, z, .921, .009)), .004, chrome)
    rail(body, steps(32, -L, cowl + .125).map(z =>
      top(s * mix(.476, .809, Math.sqrt(sat((z + L) / (cowl + L)))), z, .003)), .003, gap)
    rail(body, steps(14).map(t => top(s * mix(.756, .764 / .97, t), mix(2.124, L, t), .003)), .003, gap)
    // Horizontal continuation of lamp lenses around each corner.
    for (const rear of [false, true]) {
      const lens = (u: number, v: number, h: number) => {
        const z = rear ? mix(L, 2.073 - .145 * v, u) : mix(-L, -2.03 + .132 * v, u)
        const lo = rear ? mix(.937, .980, u) : mix(.705, .762, u)
        const hi = rear ? mix(1.096, 1.107, u) : mix(.812, .904, u)
        return sideY(s, z, mix(lo, hi, v), h)
      }
      const turn = (v: number, h: number) => (rear ? back : front).at(s * (rear ? .962 : .956),
        rear ? mix(.936, 1.096, v) : mix(.706, .814, v), h)
      patch(body, black, 2, 4, (u, v) => turn(v, .011).lerp(lens(0, v, .006), u))
      patch(body, rear ? solidRed : glass, 2, 3, (u, v) => turn(.06 + .885 * v, .016).lerp(lens(0, .06 + .885 * v, .009), u))
      patch(body, black, 10, 4, (u, v) => lens(u, v, .005))
      patch(body, rear ? solidRed : glass, 10, 4, (u, v) => lens(.96 * u, .06 + .885 * v, .009))
      for (let j = 0; j < (rear ? 7 : 4); j++) {
        const t = rear ? .134 + .11 * j : .156 + .128 * j
        const path = [turn(t, rear ? .029 : .023), ...steps(7, 0, .81).map(u => lens(u, t, .015))]
        rail(body, path, rear ? .004 : .0046, rear ? (j % 2 ? solidRed : m.tail) : led)
      }
      if (!rear) rail(body, [turn(.915, .016), ...steps(9).map(u => lens(u, .89, .014))], .007, led)
    }
  }
  canopy(body, d, m, top)
  singleframe(front, m)
  return { top, side }
}

// The rear quarter glass tapers toward the D-pillar. Keep the chrome edge
// continuous from the base of the windshield to the rear window corner.
function canopy(body: T.Group, d: Design, m: Palette, top: (u: number, z: number, h?: number) => T.Vector3) {
  const { paint, glass, chrome, black, trim } = m
  const roof = (u: number, t: number, lift = 0) => {
    const half = .674 - .047 * t + .031 * wave(t)
    return vec(u * half, 1.605 - .074 * (2 * t - 1) ** 2 - .046 * u * u + lift,
      mix(d.header + .095 * u * u, d.roofEnd - .051 * u * u, t))
  }
  function screen(u: number, v: number, rear: boolean, h = 0) {
    const foot = top((rear ? .789 : .867) * u, rear ? d.rear - .136 * u * u : d.cowl + .211 * u * u)
    const p = foot.lerp(roof(u, +rear), v)
    p.y += .025 * wave(v) + h
    p.z += (rear ? 1 : -1) * (.021 * wave(v) + h)
    p.x += .016 * u * wave(v)
    return p
  }
  const across = steps(28, -1, 1)
  patch(body, paint, across, 18, roof)
  patch(body, glass, steps(16, -.79, .79), 13, (u, v) => roof(u, .077 + .694 * v, .005))
  rail(body, across.map(u => roof(.79 * u, .409, .007)), .008, black)
  for (const rear of [true, false]) {
    const limit = rear ? .959 : .942
    const pane = across.map(u => u * limit)
    patch(body, glass, pane, 14, (u, v) => screen(u, v, rear))
    for (const t of [0, 1]) rail(body, pane.map(u => screen(u, t, rear)), .009, black)
    for (const s of both) {
      patch(body, paint, 3, 14, (u, v) => screen(s * mix(limit, 1, u), v, rear))
      rail(body, steps(14).map(v => screen(s * limit, v, rear)), .008, black)
      rail(body, steps(14).map(v => screen(s, v, rear)), .021, paint)
      if (!rear) rail(body, steps(14, -.356, .352).map(u => screen(u + .417 * s, .041 + .042 * u, false, .009)), .009, black)
    }
  }
  for (const t of steps(6, .16, .78)) rail(body, steps(16, -.891, .891).map(u => screen(u, t, true, .003)), .0014, trim)
  rail(body, steps(12, -.02, .687).map(u => screen(u, .095 - .036 * u, true, .014)), .011, black)
  rail(body, [screen(-.026, .014, true, .009), screen(-.018, .095, true, .014)], .016, black)
  // Spoiler, shadow under the trailing lip, and the live high stop light.
  const spoiler = (u: number, v: number) => {
    const p = roof(u, 1)
    p.z += .315 * v - .046 * u * u * v
    p.y += .023 * wave(v) - .016 * v
    return p
  }
  patch(body, paint, across, 7, spoiler)
  const shade = (u: number, t: number) => screen(u, .806, true).lerp(spoiler(u, 1).add(vec(0, -.027, 0)), t)
  patch(body, black, across, 4, shade)
  patch(body, black, across, 1, (u, v) => shade(u, 1).lerp(spoiler(u, 1), v))
  for (const s of both)
    patch(body, black, 7, 1, (u, v) => shade(s, u).lerp(spoiler(s, u), v))
  patch(body, m.tail, steps(16, -.284, .284), 1, (u, v) => spoiler(u, 1).add(vec(0, -.022 * v, .003)))
  patch(body, paint, steps(12, 0, Math.PI * 2), 5, (t, v) => roof(.041 * (1 - v) * Math.cos(t), .879 + .064 * v + .045 * (1 - v) * Math.sin(t), .069 * v))
  for (const s of both) {
    const railAt = (t: number, h: number) => roof(s * .911, .065 + .883 * t, .021 + h + .024 * wave(t))
    rail(body, steps(20).map(t => railAt(t, 0)), .016, chrome)
    for (const t of [0, 1]) rail(body, [railAt(t, -.02), railAt(t, 0)], .019, trim)
    const panel = (u: number, v: number, h = 0) => {
      const a = screen(s, v, false), b = screen(s, v, true)
      const p = top(s * mix(.867, .789, u), mix(d.cowl + .211, d.rear - .136, u)).lerp(roof(s, u), v)
      p.x += s * (h + .016 * wave(v) + .039 * wave(u) * (1 - v))
      p.y += .025 * wave(v)
      p.z = mix(a.z, b.z, u)
      return p
    }
    patch(body, paint, 27, 12, panel)
    const pane = (u: number, t: number, h = .009) => {
      const v = mix(.058, .906, t)
      const a = screen(s, v, false).z, b = screen(s, v, true).z
      const recede = .083 * (1 - Math.sqrt(1 - (2 * t - 1) ** 8))
      const z = mix(a + .071 + recede, 1.608 - .298 * v - recede, u)
      return panel((z - a) / (b - a), v, h)
    }
    const ring = [...steps(36).map(u => pane(u, 0)), ...steps(16).slice(1).map(v => pane(1, v)),
    ...steps(36, 1, 0).slice(1).map(u => pane(u, 1)), ...steps(16, 1, 0).slice(1).map(v => pane(0, v))]
    patch(body, glass, 28, 13, pane)
    rail(body, ring, .013, black)
    rail(body, ring.map(p => p.clone().add(vec(.009 * s, 0, 0))), .01, chrome)
    for (const [foot, tip, w] of [[.2, .269, .077], [1.242, 1.044, .052]]) {
      const post = (u: number, t: number) => {
        const v = mix(.058, .906, t), a = screen(s, v, false).z, b = screen(s, v, true).z
        return panel((mix(foot, tip, t) + w * u - a) / (b - a), v, .015)
      }
      patch(body, black, [-1, 0, 1], 14, post)
      rail(body, steps(14).map(t => post(0, t)), .004, trim)
    }
    // Conventional U.S. mirrors with dark bases and body-coloured caps.
    const center = vec(.987 * s, 1.159, -.69)
    rail(body, [pane(.068, .007), center.clone().add(vec(-.068 * s, -.034, -.024)), center], .022, black)
    const angles = steps(24, 0, Math.PI * 2)
    const pod = (angle: number, v: number) => {
      const p = (x: number) => Math.sign(x) * Math.abs(x) ** .739
      const radius = .12 + .88 * Math.sqrt(1 - (1 - v) ** 2)
      const x = radius * p(Math.cos(angle))
      return center.clone().add(vec(s * .103 * x, .065 * radius * p(Math.sin(angle)), .141 * (v - .57) + .029 * x))
    }
    patch(body, paint, angles, 1, (a, u) => pod(a, 0).lerp(center.clone().add(vec(0, 0, -.084)), u))
    patch(body, paint, angles.slice(0, 13), 7, pod)
    patch(body, black, angles.slice(12), 7, pod)
    patch(body, glass, angles, [0, .94, 1], (a, v) => center.clone().add(vec(0, 0, .061)).lerp(pod(a, 1), v))
    rail(body, angles.map(a => pod(a, 1)), .006, black)
    rail(body, steps(12, .12, .85).map(v => pod(.109, v)), .004, chrome)
  }
}

// Platinum Singleframe. Separate diagonal shoulders, horizontal blades
// and eight vertical ribs above the partially open cooling section.
function singleframe(f: Face, m: Palette) {
  const { body, at } = f
  const { black, trim, chrome, glass } = m
  const led = solid('#effaff'), steel = solid('#797f90'), smoked = solid('#444557')
  // Width stations at each change of angle of the frame.
  const levels = [.45, .462, .48, .511, .565, .634, .703, .758, .821, .835]
  const widths = [.404, .453, .472, .49, .526, .571, .589, .587, .451, .417]
  const span = (y: number) => {
    if (y >= .835) return .417
    const k = Math.max(1, levels.findIndex(v => v >= y))
    return mix(widths[k - 1], widths[k], sat((y - levels[k - 1]) / (levels[k] - levels[k - 1])))
  }
  const ribbon = (path: number[][], r: number, mat: T.Material, h: number) => {
    const points = [at(path[0][0], path[0][1], h)]
    for (let i = 1; i < path.length; i++) {
      const [x, y] = path[i - 1], [a, b] = path[i]
      const count = Math.ceil(Math.hypot(a - x, b - y) * 29)
      for (let j = 1; j <= count; j++) points.push(at(mix(x, a, j / count), mix(y, b, j / count), h))
    }
    rail(body, points, r, mat)
  }
  const us = steps(22, -1, 1)
  const backing = (u: number, y: number, h: number) => at(u * span(y), y, h)
  patch(body, smoked, us, sorted([...levels, ...steps(15, .45, .835)]), (u, y) => backing(u, y, .008))
  for (const y of steps(10, .478, .806)) {
    const h = y < .601 ? .01 : .015
    patch(body, y < .601 ? black : steel, us, 1, (u, v) => backing(u, y + h * (2 * v - 1), .011))
    rail(body, us.map(u => backing(u, y + h, .012)), .0035, chrome)
  }
  for (const s of both) {
    const rim = [...steps(8, 0, .404).map(x => [x, .45]), ...levels.map((y, i) => [widths[i], y]),
    ...steps(8, .417, 0).map(x => [x, .835])]
    const path = rim.filter(([x, y], i, a) => !i || x !== a[i - 1][0] || y !== a[i - 1][1])
    ribbon(path.map(([x, y]) => [s * x, y]), .021, black, .012)
    ribbon(path.map(([x, y]) => [s * x, y]), .016, chrome, .023)
    for (const x of [.078, .228, .378, .526]) {
      const lo = x > .5 ? .59 : .466, hi = x > .5 ? .768 : .818
      const rib = (v: number, h: number) => at(s * (x + .012 * v), mix(lo, hi, v), h)
      rail(body, steps(16).map(v => rib(v, .017)), .012, trim)
      rail(body, steps(16).map(v => rib(v, .025)), .0075, chrome)
    }
    const panel = (a: number[][], mat: T.Material, h = .008) => f.poly(a.map(([x, y]) => [x * s, y]), mat, h)
    const line = (a: number[][], r: number, mat: T.Material, h = .013) => ribbon(a.map(([x, y]) => [x * s, y]), r, mat, h)
    // The DRL forks at the outer projector, with four horizontal light bars
    // in the stepped section below the main low beam.
    panel([[.445, .837], [.801, .875], [.884, .866], [.958, .814], [.963, .706], [.862, .704], [.815, .754], [.613, .752]], black)
    panel([[.489, .834], [.807, .864], [.882, .851], [.926, .817], [.914, .752], [.852, .749], [.818, .768], [.617, .764]], glass, .014)
    for (const x of [.644, .79]) {
      panel([[x - .057, .829], [x + .056, .833], [x + .046, .773], [x - .045, .776]], steel, .017)
      panel([[x - .039, .82], [x + .04, .825], [x + .033, .778], [x - .031, .78]], trim, .021)
      line([[x - .027, .794], [x + .029, .795]], .008, led, .026)
    }
    line([[.517, .837], [.826, .858], [.908, .835]], .005, chrome, .021)
    line([[.595, .774], [.821, .776], [.867, .83], [.914, .832]], .007, led, .027)
    for (let i = 0; i < 4; i++) {
      const x = .839 + .008 * i, y = .759 - .014 * i
      line([[x, y], [.957, y + .004]], .0046, led, .02)
    }
    // Angular corner air curtains and the silver skid insert below the
    // cooling inlet follow the painted face through the rounded corners.
    panel([[.558, .536], [.887, .578], [.921, .37], [.472, .421]], trim)
    panel([[.81, .556], [.874, .573], [.895, .393], [.804, .441]], black, .014)
    patch(body, chrome, 3, [0, .14, .32, .6, .71, .826, .96, 1], (u, v) => {
      const bend = smooth(.56, 1, v)
      const x = mix(.802 - .024 * v + .124 * bend, .842 + .036 * v + .037 * bend, u)
      return at(s * x, mix(.567 + .002 * u, .37 + .027 * u, v), .018)
    })
    line([[.551, .539], [.797, .564]], .006, black)
    line([[.478, .426], [.771, .443]], .006, chrome, .014)
    const opening = (u: number, v: number) => at(s * u * mix(.689, .433, v), .314 + .083 * v, .005)
    patch(body, black, 14, 4, opening)
    for (const x of [.213, .375]) line([[x, .314], [x, .394]], .008, trim, .01)
    patch(body, trim, f.xs.map(x => x / .97), [.226, .238, .251, .272, .288, .306, .328], (u, y) => at(s * .969 * u, y, .009))
    patch(body, chrome, steps(16), 4, (u, v) => at(s * u * mix(.73, .619, v), .242 + .061 * v, .011))
    line([[.038, .278], [.639, .278]], .007, steel, .017)
  }
  for (const x of [-.1395, -.0465, .0465, .1395]) {
    const ring = steps(26, 0, Math.PI * 2).map(a => [x + .056 * Math.cos(a), .741 + .054 * Math.sin(a)])
    ribbon(ring, .011, black, .037)
    ribbon(ring, .0065, chrome, .046)
  }
}

export function etronRear(f: Face, t: Trim) {
  const { panel, line, pair, badge, ring, black, chrome, red, tail, glint, deep, graphite, smoked } = t
  // The hatch light is lower than the tops of the outboard modules.
  // The corners drop below the bar around the clear reversing strips.
  const span = steps(35, -.788, .788)
  const band = (y: number, h: number, mat: T.Material, z: number) =>
    patch(f.body, mat, span, 2, (x, v) => f.at(x, f.top - y - v * h, z))
  band(.119, .068, black, .008)
  band(.127, .053, deep, .012)
  band(.136, .032, red, .016)
  band(.147, .013, tail, .023)
  pair(() => {
    panel([[.352, .125], [.411, .096], [.522, .082], [.775, .067], [.916, .071], [.966, .084], [.968, .244],
    [.854, .244], [.819, .21], [.785, .188], [.351, .187]], black, .009)
    panel([[.369, .126], [.424, .102], [.744, .076], [.886, .077], [.959, .092], [.96, .233],
    [.867, .233], [.809, .185], [.407, .18]], deep, .014)
    panel([[.402, .126], [.445, .106], [.802, .079], [.856, .083], [.802, .132], [.405, .143]], red, .019)
    line([[.431, .12], [.743, .094], [.877, .092]], .004, glint, .023)
    line([[.402, .152], [.814, .154], [.884, .088]], .007, tail, .026)
    line([[.482, .169], [.784, .168], [.82, .162]], .004, smoked, .026)
    for (let i = 0; i < 8; i++) {
      const x = .886 - .044 * wave(i / 7), y = .094 + .018 * i
      line([[x, y], [.966, y + .002]], .0058, tail, .026)
    }
    line([[.764, .034], [.764, .084], [.77, .18], [.701, .395], [.687, .422], [.655, .431], [.493, .434]], .0037, black, .032)
    panel([[.509, .533], [.927, .546], [.885, .589], [.652, .582], [.567, .568]], deep, .012)
    line([[.565, .548], [.888, .562]], .005, red, .018)
  })
  for (const x of [-.077, -.0257, .0257, .077]) {
    ring(x, .071, .032, black, .006, .01)
    ring(x, .071, .032, chrome, .0045, .016)
  }
  t.panelGap([[.491, .434], [.493, .434]])
  badge('e-tron', -.54, .357, .146, .045, false)
  t.well(.31, .328, false)
  // The rear bumper has two brushed bands and a ribbed, closed diffuser.
  const us = [...f.xs.slice(1).reverse().map(x => -x / .97), ...f.xs.map(x => x / .97)]
  patch(f.body, graphite, us, [.255, .268, .283, .301, .33, .361, .405, .426, .455, .514, .573, .628], (x, y) => f.at(.969 * x, y, .009))
  patch(f.body, chrome, us, 3, (x, v) => f.at(x * mix(.886, .529, v), .558 + .067 * v, .013))
  f.line([[-.828, .578], [.828, .578]], .004, smoked, .018)
  patch(f.body, chrome, us, steps(7), (x, v) => f.at(x * mix(.881, .713, v), .311 + .140 * v + .021 * bell(x / .52), .015))
  pair(() => {
    for (let j = 0; j < 3; j++) {
      const x = .412 + .047 * j, y = .751 + .029 * j
      line([[x, y], [.716 + .046 * j, y + .002]], .008, smoked, .023)
    }
    line([[.19, .85], [.407, .85], [.491, .882]], .008, black, .021)
  })
  return [.827, .143]
}
