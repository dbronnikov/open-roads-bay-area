import { tundraWheel } from './tundraWheel'
import { axleFit } from './axles'
import * as T from 'three'
import type { Vehicle } from '../vehicles'
import { bodySpec, type LegacyBodyId } from './shape'
import { sti04Wheels } from './sti04Wheels'
import { gt310Wheels } from './gt310Wheels'

// The three values at each cross-section of a spoke are radius, half width
// and tangential offset, in units of the wheel lip radius.
type Section = [number, number, number]
export interface Wheel {
  inches: number
  mm: number
  rear?: number
  count: number
  pair?: boolean
  face: number
  shoulder: number
  caliper: number
  shape: Section[]
  // Bolt circle, front and rear disc diameters in mm.
  hardware?: [pcd: number, front: number, rear: number]
  center?: (wheel: Parts, hub: number, surface: typeof Surface) => void
  drilled?: boolean
  camber?: [front: number, rear: number] // inward lean in degrees
  dish?: [number, number]
}
const alloy = 0xced1da,
  machined = 0xe2e2e6,
  graphite = 0x505566,
  iron = 0x262736
// prettier-ignore
const designs: Record<LegacyBodyId, Wheel> = {
  sti04: sti04Wheels,
  gt310: gt310Wheels,
  frs: { inches: 17, mm: 215, count: 5, pair: true, face: machined, shoulder: 0x2e3038, caliper: 0x949092,
    hardware: [100,294,290],
    shape: [[.198,.041,.043],[.274,.057,.06],[.37,.058,.098],[.553,.051,.156],
      [.744,.046,.223],[.868,.047,.259],[.937,.072,.276]] },
  s2000: { inches: 17, mm: 215, rear: 245, count: 5, pair: true, face: 0xe1e2e5, shoulder: 0x9496a0, caliper: 0x9f9b95,
    hardware: [114.3,300,282],
    shape: [[.232,.05,.05],[.302,.071,.071],[.369,.075,.078],[.461,.064,.104],
      [.675,.053,.175],[.834,.055,.224],[.903,.063,.244],[.943,.082,.258]] },
  '135i': { inches: 18, mm: 215, rear: 245, count: 5, pair: true, face: 0xb5b7bf, shoulder: 0x6c707f, caliper: 0x383c4e,
    shape: [[.205,.081,.066],[.34,.07,.076],[.64,.058,.093],[.829,.07,.108],[.975,.095,.125]] },
  e46: { inches: 19, mm: 225, rear: 255, count: 10, pair: true, face: machined, shoulder: graphite, caliper: 0x454653,
    shape: [[.232,.035,.031],[.417,.029,.043],[.63,.027,.055],[.857,.031,.073],[.953,.046,.085]] },
  e90: { inches: 19, mm: 245, rear: 265, count: 10, pair: true, face: 0xd7d9e3, shoulder: 0x464853, caliper: 0x36394b,
    shape: [[.215,.038,.041],[.39,.031,.053],[.568,.029,.071],[.839,.03,.108],[.964,.05,.127]] },
  r1s: { inches: 22, mm: 275, rear: 305, count: 5, pair: true, face: 0x181b24, shoulder: 0x878b98, caliper: 0x13bbff,
    shape: [[.188,.077,.068],[.279,.078,.077],[.69,.083,.089],[.833,.081,.106],[.972,.092,.114]] },
  z3m: { inches: 17, mm: 225, rear: 245, count: 5, face: 0x9798a7, shoulder: 0x636574, caliper: 0x403f4a,
    shape: [[.20,.17,0],[.398,.177,.015],[.606,.13,.02],[.82,.108,.013],[.94,.144,.006]] },
  prius: { inches: 15, mm: 195, count: 5, face: 0xe1e4ed, shoulder: iron, caliper: 0x434452,
    shape: [[.218,.122,0],[.382,.116,0],[.679,.151,0],[.825,.186,0],[.95,.254,0]] },
  etron: { inches: 20, mm: 255, count: 5, face: machined, shoulder: 0x323644, caliper: 0xff6722,
    shape: [[.235,.129,0],[.43,.105,.028],[.58,.097,.092],[.803,.12,.201],[.926,.151,.254]] },
  miata: { inches: 17, mm: 205, count: 8, face: 0x85878e, shoulder: 0x434651, caliper: 0x97979c,
    hardware: [100,280,280],
    shape: [[.17,.06,0],[.243,.071,0],[.325,.104,0],[.415,.083,0],
      [.612,.058,0],[.817,.049,0],[.905,.054,0],[.975,.077,0]] },
  tundra: tundraWheel,
  z06: { inches: 18, mm: 275, rear: 325, count: 5, pair: true, face: alloy, shoulder: 0x858791, caliper: 0xdb2920,
    shape: [[.205,.081,.057],[.37,.067,.077],[.597,.052,.098],[.832,.046,.119],[.966,.069,.135]] },
  evo9: { inches: 17, mm: 235, count: 5, pair: true, face: alloy, shoulder: 0x818594, caliper: 0xce201a,
    shape: [[.2,.086,.057],[.35,.067,.075],[.52,.047,.122],[.852,.044,.226],[.968,.061,.257]] },
  crown: { inches: 17, mm: 225, count: 5, face: machined, shoulder: 0x959599, caliper: 0x4a4951,
    shape: [[.2,.16,0],[.355,.195,0],[.54,.169,0],[.843,.151,0],[.955,.198,0]] },
  nsx91: { inches: 15, mm: 205, rear: 225, count: 5, hardware: [114.3,282,282], face: alloy, shoulder: 0x9b9da6, caliper: 0x555361,
    shape: [[.33,.256,0],[.426,.219,0],[.531,.191,0],[.642,.181,0],[.784,.184,0],[.843,.19,0],[.888,.211,0],[.93,.267,0]] },
}

const tau = Math.PI * 2
type Point = [number, number, number]
const Surface = { Satin: 0, Metal: 1, Rubber: 2, Rotor: 3 } as const
type Surface = (typeof Surface)[keyof typeof Surface]

// Build indexed surfaces directly so every rotating part shares a single draw.
class Parts {
  private positions: number[] = []
  private finishes: number[] = []
  private indices: number[] = []
  private tint = new T.Color()

  strip(
    rows: number,
    columns: number,
    sample: (row: number, col: number) => Point,
    color: number,
    surface: Surface,
    closed = false,
  ) {
    this.tint.setHex(color)
    // A profile reaching the axis has one pole, not an entire ring. Share
    // its vertex so the centre of each cap and lug is a clean triangle fan.
    const rowsByParity = [new Array<number>(columns), new Array<number>(columns)]
    for (let i = 0; i < rows; i++) {
      const row = rowsByParity[i % 2]
      for (let j = 0; j < columns; j++) {
        const p = this.positions,
          n = p.length
        const [x, y, z] = sample(i, j)
        if (j && x === p[n - 3] && y === p[n - 2] && z === p[n - 1]) {
          row[j] = row[j - 1]
          continue
        }
        row[j] = n / 3
        p.push(x, y, z)
        this.finishes.push(this.tint.r, this.tint.g, this.tint.b, surface)
      }
      if (!i) continue
      const prev = rowsByParity[(i - 1) % 2]
      for (let j = closed ? 0 : 1; j < columns; j++) {
        const h = j ? j - 1 : columns - 1
        if (row[h] !== row[j]) this.indices.push(prev[h], row[h], row[j])
        if (prev[h] !== prev[j]) this.indices.push(row[j], prev[j], prev[h])
      }
    }
  }

  // Profile order runs up the outside face, across the tread and back in.
  turn(profile: [number, number][], color: number, surface: Surface, segments = 64, y = 0, z = 0) {
    this.strip(
      profile.length,
      segments,
      (i, j) => {
        const [depth, r] = profile[i],
          a = (tau * j) / segments
        return [depth, y + r * Math.cos(a), z + r * Math.sin(a)]
      },
      color,
      surface,
      true,
    )
  }
  geometry() {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3))
    g.setAttribute('finish', new T.Float32BufferAttribute(this.finishes, 4))
    g.setIndex(this.indices)
    g.computeVertexNormals()
    return g
  }
}

// +X is outboard. Dish the hub and loft the blades from the lug circle to
// the barrel, with distinct beveled edges to catch passing highlights.
function castWheel(spec: Vehicle, design: Wheel, front: boolean) {
  const { id } = spec
  const { radius: R, track } = axleFit(spec, front)
  const { inches, mm, rear, count, face, shoulder, shape, pair, caliper, hardware } = design
  // Retain the AP2's stagger. Its rear sidewall bulge reaches the fender
  // line, with the tread and lip set back from the outer edge.
  const clearance = id === 's2000' && !front ? 0 : 0.008
  const nominal = (front ? mm : (rear ?? mm)) / 2000
  const half = design.camber ? nominal : Math.min((spec.width - track) / 2 - clearance, nominal)
  const rim = (id === 'z06' && !front ? 19 : id === 'nsx91' && !front ? 16 : inches) * 0.0127 + 0.011
  // The track locates the tyre centre, ET locates the mounting pad from it.
  // Keep staggered bead seats and a shallow cast boss over each mounting pad.
  const c6 = id === 'z06', evo = id === 'evo9'
  const lip = c6 ? (front ? 9.5 : 12) * .0127 + .007 : evo ? 8 * .0127 + .007 : half - .009
  const mount = front ? .04 : .059
  const dish = design.dish?.[front ? 0 : 1] ?? (id === 'nsx91' ? (front ? .017 : .023) : c6 ? lip - mount - .048 : evo ? .024 :
    id === 's2000' ? (front ? 0.021 : 0.03) : id === 'z3m' ? (front ? 0.018 : 0.042) : rear && !front ? 0.042 : 0.026)
  const hub = lip - dish
  const barrel = c6 ? .89 : evo ? .882 : id === 'z3m' ? 0.86 : id === 'prius' ? 0.863 : hardware ? 0.934 : 0.92
  const wheel = new Parts()
  const { Satin, Metal, Rubber } = Surface
  const dark = 0x10101a

  // Molded bead, sidewall bulge, shoulders, contact patch and inner bead.
  wheel.turn(
    [
      [lip - 0.011, rim - 0.009],
      [lip + 0.001, rim],
      [lip + 0.002, rim + 0.005],
      [half - 0.002, rim + 0.018],
      [half, (rim + R) * 0.5],
      [half - 0.003, R - 0.027],
      [half - 0.009, R - 0.012],
      [half - 0.018, R - 0.004],
      [half - 0.033, R],
      [-half + 0.033, R],
      [-half + 0.018, R - 0.004],
      [-half + 0.009, R - 0.012],
      [-half, R - 0.034],
      [-half + 0.009, rim],
    ],
    0x23232f,
    Rubber,
  )
  wheel.turn(
    [
      [-half + 0.009, rim],
      [-half + 0.009, rim * 0.58],
      [-half + 0.019, 0],
    ],
    dark,
    Satin,
  )
  wheel.turn(
    [
      [-half + 0.009, rim * barrel],
      [lip - 0.012, rim * barrel],
    ],
    iron,
    Metal,
  )
  wheel.turn(
    [
      [lip - 0.012, rim * barrel],
      [lip, rim * (barrel + 0.021)],
    ],
    shoulder,
    Metal,
  )
  wheel.turn(
    [
      [lip, rim * (barrel + 0.021)],
      [lip + 0.002, rim * 0.982],
      [lip + 0.001, rim * 0.992],
      [lip, rim],
    ],
    id === 'frs' ? shoulder : face,
    Metal,
  )
  wheel.turn(
    [
      [hub, 0.028],
      [hub + 0.002, rim * 0.262],
      [hub - 0.006, rim * 0.322],
      [hub - 0.028, rim * 0.323],
    ],
    id === 'frs' ? shoulder : face,
    Metal,
    32,
  )

  function blade(angle: number, hand: number, rows: Section[], paint: number, recess = 0) {
    const cos = Math.cos(angle),
      sin = Math.sin(angle)
    // Each ring of a blade has a slightly crowned face and two chamfers.
    function section(i: number, j: number): Point {
      const [r, w, offset] = rows[i]
      // Use the physical radial distance for the more densely sampled
      // spoke roots. The faces rise to a shallow crown before the lip.
      const u = hardware ? (r - rows[0][0]) / (rows[rows.length - 1][0] - rows[0][0]) : i / (rows.length - 1)
      const depth = hub + dish * (1 - (1 - u) ** (hardware ? 2 : 3)) + 0.006 * Math.sin(Math.PI * u) - recess
      const edge = j === 0 || j === 6
      const t = (offset * hand + w * [-1.18, -1, -0.77, 0, 0.77, 1, 1.18][j]) * rim
      // The forged NA1 spokes have a broad radius across their faces.
      if (id === 'nsx91') {
        const crown = [0.026, 0.009, 0.002, -0.0025, 0.002, 0.009, 0.026][j]
        return [depth - crown, r * rim * cos - t * sin, r * rim * sin + t * cos]
      }
      const x = depth - (edge ? (hardware ? 0.014 : 0.026) : j === 1 || j === 5 ? 0.005 : j === 3 ? -0.002 : 0)
      return [x, r * rim * cos - t * sin, r * rim * sin + t * cos]
    }
    wheel.strip(rows.length, 3, (i, j) => section(i, j), shoulder, Metal)
    wheel.strip(rows.length, 3, (i, j) => section(i, j + 2), paint, id === 'prius' ? Satin : Metal)
    wheel.strip(rows.length, 3, (i, j) => section(i, j + 4), shoulder, Metal)
  }
  for (let k = 0; k < count; k++) {
    const a = (tau * k) / count
    blade(a, 1, shape, face)
    if (pair) blade(a, -1, shape, face)
    if (id === 'prius') {
      // Black painted alloy under the 2012 silver full covers.
      blade(a, 1, [[.263,.14,0],[.487,.157,0],[.735,.19,0],[.862,.241,0]], dark, .009)
    }
    // The Scion casting has five recessed charcoal spokes in addition
    // to the ten bright faces. Keep the silver V open near the hub.
    if (id === 'frs')
      blade(a, 1, [[.28,.051,0],[.48,.065,0],[.715,.048,0],[.942,.074,0]], shoulder, .012)
    if (id === 'etron')
      blade(
        a,
        1,
        [
          [0.27, 0.117, -0.02],
          [0.51, 0.141, -0.071],
          [0.72, 0.225, -0.09],
          [0.922, 0.281, -0.048],
        ],
        graphite,
        0.009,
      )
    if (id === 'tundra')
      blade(
        a,
        1,
        [
          [0.571, 0.055, 0],
          [0.771, 0.123, 0],
          [0.954, 0.169, 0],
        ],
        iron,
        0.012,
      )
  }

  if (design.center) design.center(wheel, hub, Surface)
  else standardCenter(wheel, hub, caliper, shoulder, spec, hardware)

  return makeBrakes(wheel, hub, rim, half, front, spec, design)
}

function standardCenter(wheel: Parts, hub: number, caliper: number, shoulder: number, spec: Vehicle, hardware: Wheel['hardware']) {
  const { Satin, Metal } = Surface
  const { id } = spec
  const c6 = id === 'z06', evo = id === 'evo9'
  const dark = 0x10101a
  // Recessed sockets and hex lug nuts around a polished centre cap.
  const bolts = id === 'miata' ? 4 : 5
  const pitch = c6 ? .060325 : evo ? .05715 : hardware ? hardware[0] / 2000 : 0.053
  for (let i = 0; i < bolts; i++) {
    const a = (tau * (i + (id === 'miata' ? 0.25 : 0.5))) / bolts
    const y = pitch * Math.cos(a),
      z = pitch * Math.sin(a)
    if (id === 'nsx91') {
      // The socket openings are recessed into a single wide hub cover.
      wheel.turn([[hub+.010,0],[hub+.010,.012],[hub+.011,.016]], dark, Satin, 14,y,z)
      wheel.turn([[hub+.010,.016],[hub+.013,.018],[hub+.014,.021]], shoulder, Metal, 14,y,z)
      continue
    }
    wheel.turn(
      [
        [hub + 0.004, 0.009],
        [hub + 0.005, 0.016],
        [hub, 0.018],
      ],
      iron,
      Satin,
      10,
      y,
      z,
    )
    wheel.turn(
      [
        [hub + 0.009, 0],
        [hub + 0.009, 0.008],
        [hub + 0.004, 0.01],
      ],
      alloy,
      Metal,
      6,
      y,
      z,
    )
  }
  wheel.turn(
    [
      [hub + 0.008, 0],
      [hub + 0.008, 0.03],
    ],
    dark,
    Satin,
    24,
  )
  wheel.turn(
    [
      [hub + 0.008, 0.029],
      [hub + 0.009, 0.033],
      [hub, 0.036],
    ],
    machined,
    Metal,
    24,
  )
  if (spec.make === 'BMW') {
    for (let i = 0; i < 4; i++)
      wheel.strip(
        2,
        6,
        (r, j) => {
          const a = ((i + j / 5) * Math.PI) / 2
          return [hub + 0.009, 0.021 * r * Math.cos(a), 0.021 * r * Math.sin(a)]
        },
        i % 2 ? 0x3a9dff : machined,
        Satin,
      )
  } else if (c6 || evo) {
    // Cast emblems interrupt the plain centre caps on the shared wheel.
    if (evo) for (let k=0;k<3;k++) {
      const a = k*tau/3
      wheel.strip(2,2,(i,j) => {
        const v=(i+j)*.011, t=(i-j)*.0064
        return [hub+.009, v*Math.cos(a)-t*Math.sin(a), t*Math.cos(a)+v*Math.sin(a)]
      },machined,Satin)
    }
    else for (const dir of [-1,1])
      wheel.strip(2,4,(i,j)=>[hub+.009, .011*(i-.5)+.002*j, dir*(.002+.005*j+.004*i)],dir>0?0xe72624:machined,Satin)
  } else if (id === 'nsx91') {
    wheel.turn([[hub+.0093,0],[hub+.0093,.079],[hub+.008,.082]],alloy,Metal,36)
    wheel.turn([[hub+.009,.082],[hub+.009,.084]],iron,Satin,36)
    wheel.turn([[hub+.008,.084],[hub+.009,.087],[hub+.007,.092],[hub-.012,.095]],alloy,Metal,36)
    // Small ACURA wordmark on the center cover, formed by beveled strokes.
    const letterA = [[0,0,1,3],[1,3,2,0],[.36,1,1.64,1]]
    const letters=[letterA,[[2,3,0,3],[0,3,0,0],[0,0,2,0]],[[0,3,0,0],[0,0,2,0],[2,0,2,3]],
      [[0,0,0,3],[0,3,2,3],[2,3,2,1.6],[2,1.6,0,1.6],[1,1.6,2,0]],letterA]
    for(const [k,letter] of letters.entries()) for (const [a,b,c,d] of letter)
      wheel.strip(2,2,(i,j)=>{
        const t=.00058*(2*i-1)/Math.hypot(c-a,d-b)
        return [hub+.0106,.0027*(b+j*(d-b)-1.5)+t*(c-a),.0027*(a+j*(c-a)+k*3-7)-t*(d-b)]
      },iron,Satin)
  } else if (id === 's2000') {
    wheel.turn(
      [
        [hub + 0.009, 0],
        [hub + 0.009, 0.027],
      ],
      alloy,
      Satin,
      24,
    )
    // Dark inset H on the silver road-car cap, inside a rounded frame.
    wheel.strip(2, 24, (i, j) => {
      const a = tau * j / 24
      const round = (x: number) => Math.sign(x) * Math.abs(x) ** 0.54
      return [hub + 0.01, (0.015 + i * 0.0025) * round(Math.cos(a)), (0.018 + i * 0.0025) * round(Math.sin(a))]
    }, iron, Satin, true)
    for (const s of [-1, 1])
      wheel.strip(
        2,
        2,
        (i, j) => [hub + 0.01, (i - 0.5) * 0.024, s * (0.005 + j * 0.005 + i * 0.003)],
        iron,
        Satin,
      )
    wheel.strip(2, 2, (i, j) => [hub + 0.0098, (i - 0.5) * 0.005, (j - 0.5) * 0.018], iron, Satin)
  } else if (id === 'r1s') {
    wheel.turn(
      [
        [hub + 0.009, 0.011],
        [hub + 0.009, 0.026],
      ],
      caliper,
      Satin,
      4,
    )
  } else {
    function oval(y: number, z: number, rY: number, rZ: number) {
      wheel.strip(
        2,
        16,
        (i, j) => [
          hub + 0.009,
          y + (rY + i * 0.003) * Math.cos((j * tau) / 16),
          z + (rZ + i * 0.003) * Math.sin((j * tau) / 16),
        ],
        machined,
        Satin,
        true,
      )
    }
    if (id === 'etron') {
      for (const shift of [-3, -1, 1, 3]) oval(0, shift * 0.0055, 0.007, 0.007)
    } else {
      oval(0, 0, 0.014, 0.022)
      if (spec.make === 'Toyota') {
        oval(0, 0, 0.014, 0.006)
        oval(0.006, 0, 0.006, 0.016)
      } else if (id === 'miata') {
        wheel.strip(
          2,
          3,
          (i, j) => [hub + 0.009, (j === 1 ? -0.007 : 0.007) + i * 0.004, (j - 1) * 0.02],
          machined,
          Satin,
        )
      } else {
        wheel.strip(2, 2, (i, j) => [hub + 0.009, (i - 0.5) * 0.006, (j - 0.5) * 0.048], machined, Satin)
      }
    }
  }
}

function makeBrakes(wheel: Parts, hub: number, rim: number, half: number, front: boolean, spec: Vehicle, design: Wheel) {
  const { Satin, Rotor } = Surface
  const { caliper, hardware } = design
  const { id } = spec
  const dark = 0x10101a
  const c6 = id === 'z06', evo = id === 'evo9'
  const mount = front ? .04 : .059
  const disc = c6 ? (front ? .178 : .17) : evo ? (front ? .16 : .15) :
    hardware ? hardware[front ? 1 : 2] / 2000 : rim * (front ? 0.759 : 0.702)
  // Leave clearance behind the split blades for the stationary calipers.
  const brakeHub = hardware ? hub - 0.013 : hub
  const plane = c6 ? mount - .011 : brakeHub - 0.025
  wheel.turn(
    [
      [plane + 0.011, 0.052],
      [plane + 0.011, disc * 0.55],
      [plane + 0.005, disc * 0.58],
      [plane, disc * 0.58],
      [plane, disc * 0.66],
    ],
    iron,
    Satin,
  )
  wheel.turn(
    [
      [plane, disc * 0.66],
      [plane, disc * 0.98],
      [plane - 0.002, disc],
      [plane - 0.019, disc],
    ],
    0x666471,
    Rotor,
  )
  wheel.turn(
    [
      [plane, disc * 0.955],
      [plane + 0.001, disc * 0.961],
      [plane, disc * 0.982],
    ],
    0x747385,
    Satin,
  )
  if (design.drilled || ['e46', 'e90', 'z3m', 'z06'].includes(id)) {
    for (let row = 0; row < 2; row++)
      for (let i = 0; i < 22; i++) {
        const a = ((i + 0.28 * row) * tau) / 22,
          r = disc * (0.754 + 0.116 * row)
        wheel.turn(
          [
            [plane + 0.001, 0],
            [plane + 0.001, 0.0036],
          ],
          dark,
          Satin,
          6,
          r * Math.cos(a),
          r * Math.sin(a),
        )
      }
  }
  // The caliper remains on the upright, independent of wheel rotation.
  const fixed = new Parts()
  const depth = c6 ? plane + .036 : brakeHub - 0.003
  const pad = (i: number, j: number): Point => {
    const t = (j / 12) * 2 - 1
    const a = (front ? 1.45 : -1.45) + t * 0.442
    const corner = Math.abs(t) ** 6
    const r = disc * ([0.68, 0.68, 0.734, 1.018, 1.072, 1.072][i] + (i < 3 ? 0.12 : -0.12) * corner)
    const notch = j === 2 || j === 10 ? 0.005 : 0
    return [depth - [0.039, 0.006, 0, 0, 0.006, 0.039][i] - notch, r * Math.cos(a), r * Math.sin(a)]
  }
  fixed.strip(6, 13, pad, caliper, Satin)
  for (const j of [0, 12]) fixed.strip(3, 2, (i, k) => pad(k ? 5 - i : i, j), caliper, Satin)
  for (const j of [3, 9]) {
    const a = (front ? 1.45 : -1.45) + (j / 6 - 1) * 0.442
    fixed.turn(
      [
        [depth + 0.002, 0],
        [depth + 0.002, 0.004],
        [depth, 0.006],
      ],
      iron,
      Satin,
      8,
      disc * 0.863 * Math.cos(a),
      disc * 0.863 * Math.sin(a),
    )
  }
  fixed.strip(
    2,
    5,
    (i, j) => {
      const angle = (front ? 1.45 : -1.45) + (j - 2) * 0.045,
        r = disc * (0.84 + 0.046 * i)
      return [depth + 0.001, r * Math.cos(angle), r * Math.sin(angle)]
    },
    machined,
    Satin,
  )
  return { wheel: wheel.geometry(), caliper: fixed.geometry(), half }
}

// A sky band and warm horizon give the alloy faces reflections without an
// environment map. Use local tire coordinates for tread and machined grooves.
function finish(radius: number, half: number, truck: boolean) {
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: { size: { value: new T.Vector3(radius, half, truck ? 36 : 54) } },
    vertexShader: `
      attribute vec4 finish;
      varying vec4 paint;
      varying vec3 local, world, n, delta;
      void main(){
        local=position;
        world=(modelMatrix*vec4(position,1.)).xyz;
        delta=mat3(modelMatrix)*position;
        n=mat3(modelMatrix)*normal;
        paint=finish;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec4 paint;
      varying vec3 local, world, n, delta;
      uniform vec3 size;
      float slot(float phase,float width) {
        float footprint=fwidth(phase);
        float blur = clamp(footprint*.55,.015,.5);
        float d=abs(fract(phase+.5)-.5);
        float cut=smoothstep(-width-blur,-width+blur,d)-smoothstep(width-blur,width+blur,d);
        return mix(cut,width*2.,smoothstep(.4,1.,footprint));
      }
      void main(){
        vec3 N=normalize(n)*(gl_FrontFacing?1.:-1.);
        vec3 V=normalize(cameraPosition-world);
        vec3 R=reflect(-V,N);
        float light=dot(N,normalize(vec3(.63,.74,-.25)));
        float height=delta.y/size.x;
        float radius=length(local.yz);
        float ao=(1.-.62*smoothstep(.46,1.,height))*(.25+.75*smoothstep(-1.,-.62,height));
        vec3 col=paint.rgb*(vec3(.48,.49,.61)+max(0.,light)*vec3(.66,.55,.48)+.29*N.y);
        if(paint.a>2.5){
          float grain=1.-smoothstep(.0008,.003,fwidth(radius));
          float brushed=.84+.16*grain*sin(radius*1840.);
          col=paint.rgb*brushed*(.27+.46*abs(delta.y-delta.z)/radius);
        } else if(paint.a>1.5){
          float u=local.x/size.y;
          float angle=atan(local.z,local.y)/6.283185;
          float shoulder=smoothstep(.91,.986,radius/size.x);
          float cut=slot((abs(u)-.19)*2.6,.045);
          float slash=slot(angle*size.z+.79*abs(u),.073);
          float tread=max(cut,slash*smoothstep(.1,.65,abs(u)));
          float bead=slot((radius/size.x-.756)*21.,.09);
          col*=1.-mix(.19*bead,.72*tread,shoulder);
          col+=vec3(.025,.023,.03)*pow(max(0.,R.y),5.)*(1.-tread*shoulder);
        } else if(paint.a>.5){
          float sky=smoothstep(.015,.17,R.y);
          vec3 env=mix(vec3(.12,.11,.18),vec3(1.4,1.16,1.03),sky);
          env=mix(env,vec3(.65,.75,1.04),smoothstep(.27,.71,R.y));
          float edge=pow(1.-clamp(dot(N,V),0.,1.),3.);
          col=mix(col,env*paint.rgb,.56)+env*(.035+.31*edge);
          col+=vec3(1.,.82,.71)*pow(max(0.,dot(R,normalize(vec3(.96,.18,-.23)))),44.);
        }
        gl_FragColor=vec4(col*ao,1.);
        #include <colorspace_fragment>
      }`,
  })
}

function fallbackWheelDesign(spec: Vehicle): Wheel {
  if (spec.height > 1.72) return designs.r1s
  if (spec.engine.toLowerCase().includes('electric')) return designs.etron
  if (spec.power >= 420) return designs.gt310
  if (spec.power >= 280) return designs.e90
  if (spec.height < 1.34) return designs.s2000
  return designs.e46
}

export function addWheels(root: T.Group, vehicle: Vehicle) {
  const spec = bodySpec(vehicle)
  const wheels: { steer: T.Group; roll: T.Group; front: boolean; restY: number }[] = []
  for (const front of [true, false]) {
    // Each axle shares geometry. The opposite side is mirrored along X so
    // directional spokes and tread agree when rolling forwards.
    const design = Object.hasOwn(designs, spec.id) ? designs[spec.id as LegacyBodyId] : fallbackWheelDesign(spec)
    const early = spec.id === 'z3m' && spec.year < 2001
    const { wheel, caliper, half } = castWheel(
      spec, early ? { ...design, face: alloy, shoulder: 0xa9afbb } : design, front,
    )
    const fit = axleFit(spec, front)
    const material = finish(fit.radius, half, spec.id === 'tundra')
    for (const side of [-1, 1]) {
      const steer = new T.Group(),
        roll = new T.Group()
      steer.position.set((side * fit.track) / 2, fit.radius, fit.z)
      const tire = new T.Mesh(wheel, material)
      const brake = new T.Mesh(caliper, material)
      tire.scale.x = brake.scale.x = side
      // Turn the lettered caps outward on both sides. The fixed caliper
      // stays at the same longitudinal position on each upright.
      if (design.center) tire.scale.z = side
      if (design.camber) {
        // Tilt about the ground centerline, leaving track, steering and
        // rolling radius intact. Support the inner edge of the tread.
        const a = design.camber[front ? 0 : 1] * Math.PI / 180
        steer.rotation.z = side * a
        roll.position.set(-side * fit.radius * Math.sin(a),
          fit.radius * (1 - Math.cos(a)) + (half - 0.033) * Math.tan(a), 0)
        brake.position.copy(roll.position)
      }
      roll.add(tire)
      steer.add(roll, brake)
      root.add(steer)
      wheels.push({ steer, roll, front, restY: fit.radius })
    }
  }
  return wheels
}
