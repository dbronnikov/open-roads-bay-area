import * as T from 'three'
import type { Vehicle } from '../vehicles'

// The three values at each cross-section of a spoke are radius, half width
// and tangential offset, in units of the wheel lip radius.
type Section = [number, number, number]
interface Wheel {
  inches: number
  mm: number
  rear?: number
  count: number
  pair?: boolean
  face: number
  shoulder: number
  caliper: number
  shape: Section[]
}
const alloy = 0xced1da,
  machined = 0xe2e2e6,
  graphite = 0x505566,
  iron = 0x262736
// prettier-ignore
const designs: Record<Vehicle['id'], Wheel> = {
  frs: { inches: 17, mm: 215, count: 5, pair: true, face: machined, shoulder: iron, caliper: 0xd84421,
    shape: [[.20,.071,.065],[.35,.052,.08],[.61,.045,.147],[.82,.046,.22],[.961,.065,.245]] },
  s2000: { inches: 17, mm: 215, rear: 245, count: 5, pair: true, face: alloy, shoulder: 0x868a98, caliper: 0xc52c20,
    shape: [[.22,.081,.066],[.36,.066,.098],[.63,.052,.124],[.847,.058,.155],[.977,.076,.164]] },
  '135i': { inches: 18, mm: 215, rear: 245, count: 5, pair: true, face: 0xb5b7bf, shoulder: 0x6c707f, caliper: 0x383c4e,
    shape: [[.205,.081,.066],[.34,.07,.076],[.64,.058,.093],[.829,.07,.108],[.975,.095,.125]] },
  e46: { inches: 19, mm: 225, rear: 255, count: 10, pair: true, face: machined, shoulder: graphite, caliper: 0x454653,
    shape: [[.232,.035,.031],[.417,.029,.043],[.63,.027,.055],[.857,.031,.073],[.953,.046,.085]] },
  e90: { inches: 19, mm: 245, rear: 265, count: 8, pair: true, face: 0xabb2bf, shoulder: 0x6a6d7a, caliper: 0x36394b,
    shape: [[.215,.04,.029],[.45,.034,.034],[.568,.03,.062],[.839,.029,.155],[.962,.05,.19]] },
  r1s: { inches: 22, mm: 285, count: 5, pair: true, face: 0x848c99, shoulder: iron, caliper: 0x13bbff,
    shape: [[.215,.065,.068],[.359,.053,.071],[.589,.048,.105],[.827,.105,.197],[.945,.121,.221]] },
  z3m: { inches: 17, mm: 225, rear: 245, count: 5, face: alloy, shoulder: 0x9295a4, caliper: 0x403f4a,
    shape: [[.20,.142,0],[.373,.128,-.008],[.647,.105,.012],[.805,.115,.028],[.902,.151,.029]] },
  prius: { inches: 15, mm: 195, count: 5, face: 0xc5c7d1, shoulder: 0x999daa, caliper: 0x434452,
    shape: [[.24,.158,0],[.444,.22,.01],[.679,.204,.087],[.833,.226,.108],[.929,.269,.116]] },
  etron: { inches: 20, mm: 255, count: 5, face: machined, shoulder: 0x323644, caliper: 0xff6722,
    shape: [[.235,.129,0],[.43,.105,.028],[.58,.097,.092],[.803,.12,.201],[.926,.151,.254]] },
  miata: { inches: 17, mm: 205, count: 8, face: 0x777d89, shoulder: 0x393d4d, caliper: 0xe92725,
    shape: [[.224,.086,0],[.387,.068,0],[.604,.059,-.008],[.83,.058,-.008],[.963,.073,0]] },
  tundra: { inches: 18, mm: 275, count: 5, pair: true, face: 0x969ba9, shoulder: iron, caliper: 0x595e68,
    shape: [[.228,.085,.073],[.359,.08,.08],[.591,.074,.098],[.837,.099,.124],[.949,.121,.141]] },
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
  const { id, tireRadius: R } = spec
  const { inches, mm, rear, count, face, shoulder, shape, pair, caliper } = design
  const half = Math.min((spec.width - spec.track) / 2 - 0.008, (front ? mm : (rear ?? mm)) / 2000)
  const rim = inches * 0.0127 + 0.011
  const lip = half - 0.009
  const dish = id === 'z3m' ? 0.06 : rear && !front ? 0.042 : 0.026
  const hub = lip - dish
  const barrel = id === 'z3m' ? 0.86 : id === 'prius' ? 0.84 : 0.92
  const wheel = new Parts()
  const { Satin, Metal, Rubber, Rotor } = Surface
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
    face,
    Metal,
  )
  wheel.turn(
    [
      [hub, 0.028],
      [hub + 0.002, rim * 0.262],
      [hub - 0.006, rim * 0.322],
      [hub - 0.028, rim * 0.323],
    ],
    face,
    Metal,
    32,
  )

  function blade(angle: number, hand: number, rows: Section[], paint: number, recess = 0) {
    const cos = Math.cos(angle),
      sin = Math.sin(angle)
    // Each ring of a blade has a slightly crowned face and two chamfers.
    function section(i: number, j: number): Point {
      const [r, w, offset] = rows[i]
      const u = i / (rows.length - 1)
      const depth = hub + dish * (1 - (1 - u) ** 3) + 0.006 * Math.sin(Math.PI * u) - recess
      const edge = j === 0 || j === 6
      const t = (offset * hand + w * [-1.18, -1, -0.77, 0, 0.77, 1, 1.18][j]) * rim
      const x = depth - (edge ? 0.026 : j === 1 || j === 5 ? 0.005 : j === 3 ? -0.002 : 0)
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
    if (id === 'r1s' || id === 'tundra')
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

  // Recessed sockets and hex lug nuts around a polished centre cap.
  const bolts = id === 'miata' ? 4 : 5
  for (let i = 0; i < bolts; i++) {
    const a = (tau * (i + 0.5)) / bolts
    const y = 0.053 * Math.cos(a),
      z = 0.053 * Math.sin(a)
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
  } else if (id === 's2000') {
    wheel.turn(
      [
        [hub + 0.009, 0],
        [hub + 0.009, 0.027],
      ],
      0xbb1725,
      Satin,
      24,
    )
    for (const s of [-1, 1])
      wheel.strip(
        2,
        2,
        (i, j) => [hub + 0.01, (i - 0.5) * 0.034, s * (0.008 + j * 0.005 + i * 0.003)],
        machined,
        Satin,
      )
    wheel.strip(2, 2, (i, j) => [hub + 0.01, (i - 0.5) * 0.005, (j - 0.5) * 0.022], machined, Satin)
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

  const disc = rim * (front ? 0.759 : 0.702)
  const plane = hub - 0.025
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
  if (['e46', 'e90', 'miata', 'z3m'].includes(id)) {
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
  const depth = hub - 0.003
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

export function addWheels(root: T.Group, spec: Vehicle) {
  const wheels: { steer: T.Group; roll: T.Group; front: boolean }[] = []
  for (const front of [true, false]) {
    // Each axle shares geometry. The opposite side is mirrored along X so
    // directional spokes and tread agree when rolling forwards.
    const { wheel, caliper, half } = castWheel(spec, designs[spec.id], front)
    const material = finish(spec.tireRadius, half, spec.id === 'tundra')
    for (const side of [-1, 1]) {
      const steer = new T.Group(),
        roll = new T.Group()
      steer.position.set((side * spec.track) / 2, spec.tireRadius, ((front ? -1 : 1) * spec.wheelbase) / 2)
      const tire = new T.Mesh(wheel, material)
      const brake = new T.Mesh(caliper, material)
      tire.scale.x = brake.scale.x = side
      roll.add(tire)
      steer.add(roll, brake)
      root.add(steer)
      wheels.push({ steer, roll, front })
    }
  }
  return wheels
}
