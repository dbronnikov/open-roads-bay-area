import * as T from 'three'
import type { Batches } from './batch'
import type { Flat } from './ground'
import type { Terrain } from './map'

// One instance per vehicle. Each silhouette shares its wheels, trim, glass
// and body in a single mesh. Only the paint uses the per-instance color.
const finishes = new T.ShaderMaterial({
  side: T.DoubleSide,
  fog: true,
  uniforms: T.UniformsUtils.clone(T.UniformsLib.fog),
  vertexShader: `
    #include <fog_pars_vertex>
    attribute vec4 finish;
    varying vec3 eye, n;
    varying vec4 panel;
    varying float height;
    #ifdef MOVING
      attribute vec3 motion;
      varying vec3 lamps;
    #endif
    void main() {
      vec4 p = modelMatrix * instanceMatrix * vec4(position, 1.);
      vec4 mvPosition = viewMatrix * p;
      eye = cameraPosition - p.xyz;
      n = mat3(modelMatrix * instanceMatrix) * normal;
      height = position.y;
      panel = finish;
      if (finish.w == 1.) panel.rgb = instanceColor;
      #ifdef MOVING
        // Visibility, signed lamp intensity, wheel rotation (in radians).
        lamps = vec3(motion.x, finish.w == -1. ? 1. : finish.w == -2. ? -motion.z : 0., motion.y);
      #endif
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }`,
  fragmentShader: `
    #include <fog_pars_fragment>
    varying vec3 eye, n;
    varying vec4 panel;
    varying float height;
    #ifdef MOVING
      varying vec3 lamps;
    #endif
    void main() {
      #ifdef MOVING
        // Screen-door fading keeps the opaque vehicles depth sorted.
        if (lamps.x < 1. && lamps.x < fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(.06711,.00584))))) discard;
      #endif
      vec3 N = gl_FrontFacing ? normalize(n) : -normalize(n);
      vec3 sun = normalize(vec3(9.,6.,-2.));
      vec3 base = panel.rgb;
      if (panel.w > 2.5) {
        // Local coordinates on the wheel disc. A silver rim, spokes and
        // center cap can all share the same tire fan.
        vec2 uv = panel.xy;
        float r = length(uv);
        float phase = atan(uv.y, uv.x + .00001);
        #ifdef MOVING
          phase += lamps.z;
        #endif
        float spokes = cos(5. * phase);
        float alloy = max(smoothstep(.44,.55,r), smoothstep(.30,.47,spokes));
        base = mix(vec3(.009,.008,.016), vec3(.56,.52,.54),
          max(1. - smoothstep(.12,.19,r), alloy * (1. - smoothstep(.59,.65,r))));
      }
      vec3 c = base * (vec3(.39,.35,.44) + .26*N.y +
        vec3(.43,.31,.22) * max(0.,dot(N,sun)));
      if (panel.w > .5 && panel.w < 2.5) {
        vec3 V = normalize(eye);
        vec3 R = reflect(-V,N);
        float edge = pow(1. - clamp(dot(N,V),0.,1.),3.);
        float horizon = .095 + .024 * sin(39.*R.x) + .016 * sin(83.*R.z);
        vec3 sky = mix(vec3(.016,.013,.038),vec3(.96,.47,.28),
          smoothstep(horizon,horizon+.08,R.y));
        sky = mix(sky,vec3(.21,.20,.49),smoothstep(.22,.6,R.y));
        float glass = .08 + .27 * smoothstep(.92,1.75,height);
        c += sky * ((panel.w > 1.5 ? glass : .07) + .26 * edge);
        c += vec3(.9,.65,.37) * pow(max(0.,dot(R,normalize(vec3(.96,.15,-.2)))),38.);
      }
      gl_FragColor = vec4(c * (.53 + .47 * smoothstep(.06,.73,height)),1.);
      #ifdef MOVING
        if (lamps.y > 0.) gl_FragColor.rgb = vec3(1.6,1.36,.97);
        if (lamps.y < 0.) gl_FragColor.rgb = -lamps.y * vec3(1.5,.027,.022);
      #endif
      #include <colorspace_fragment>
      #include <fog_fragment>
    }`,
})

const paints = [
  '#efece5',
  '#cacdd5',
  '#46404e',
  '#9da5ac',
  '#1c1f2a',
  '#f9f6ed',
  '#363d47',
  '#24618c',
  '#a2293f',
  '#364d53',
  '#b4a08b',
  '#203557',
  '#809193',
  '#bf4740',
]
const models = [
  { name: 'sedan', halfWidth: 0.9, end: 2.26, axle: 1.35, tire: 0.32, sill: 0.91, roof: 1.46 },
  { name: 'suv', halfWidth: 0.93, end: 2.22, axle: 1.34, tire: 0.35, sill: 1.02, roof: 1.7 },
  { name: 'pickup', halfWidth: 0.96, end: 2.41, axle: 1.49, tire: 0.37, sill: 1.11, roof: 1.81 },
]
type Vertex = [number, number, number]
type Finish = [number, number, number, number]
const paint: Finish = [0, 0, 0, 1],
  glass: Finish = [0.012, 0.018, 0.04, 2]
const plastic: Finish = [0.015, 0.013, 0.024, 0],
  steel: Finish = [0.44, 0.43, 0.48, 0]
const head: Finish = [1, 0.89, 0.75, 0],
  beam: Finish = [1, 0.89, 0.75, -1],
  tail: Finish = [0.75, 0.017, 0.05, -2]

function vehicle({ name, halfWidth: w, end, axle, tire, sill, roof }: (typeof models)[number]) {
  const suv = name === 'suv',
    pickup = name === 'pickup'
  const points: number[] = [],
    colors: number[] = []
  function triangle(a: Vertex, b: Vertex, c: Vertex, ca: Finish, cb = ca, cc = ca) {
    points.push(...a, ...b, ...c)
    colors.push(...ca, ...cb, ...cc)
  }
  function quad(a: Vertex, b: Vertex, c: Vertex, d: Vertex, f: Finish) {
    triangle(a, b, c, f)
    triangle(a, c, d, f)
  }
  function ring(y: number, r: number, length: number): Vertex[] {
    const k = pickup ? 0.11 : 0.18
    return [
      [-r + k, y, -length],
      [r - k, y, -length],
      [r, y, -length + k],
      [r, y, length - k],
      [r - k, y, length],
      [-r + k, y, length],
      [-r, y, length - k],
      [-r, y, -length + k],
    ]
  }
  function band(a: Vertex[], b: Vertex[], f: Finish) {
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length
      quad(a[i], a[j], b[j], b[i], f)
    }
  }
  const skirt = ring(tire - 0.14, w - 0.07, end - 0.07)
  const bumper = ring(tire, w - 0.014, end)
  const shoulder = ring(sill - 0.16, w, end)
  const hood = ring(sill, w - 0.07, end - 0.11)
  band(skirt, bumper, plastic)
  quad(skirt[0], skirt[1], skirt[4], skirt[5], plastic)
  band(bumper, shoulder, paint)
  band(shoulder, hood, paint)
  for (let i = 1; i < 7; i++) triangle(hood[0], hood[i], hood[i + 1], paint)

  // A sloped windshield, tapered pillars and a separate rear window.
  const front = pickup ? -1.08 : -1.19,
    back = pickup ? 0.8 : suv ? 1.99 : 1.57
  const a = suv || pickup ? -0.55 : -0.39,
    b = pickup ? 0.69 : suv ? 1.77 : 0.86
  const r = w - 0.09,
    top = w - 0.215,
    high = roof - 0.065
  const base: Vertex[] = [
    [-r, sill, front],
    [r, sill, front],
    [r, sill, back],
    [-r, sill, back],
  ]
  const brow: Vertex[] = [
    [-top, high, a],
    [top, high, a],
    [top, high, b],
    [-top, high, b],
  ]
  const lid: Vertex[] = [
    [-top + 0.08, roof, a + 0.09],
    [top - 0.08, roof, a + 0.09],
    [top - 0.08, roof, b - 0.08],
    [-top + 0.08, roof, b - 0.08],
  ]
  band(base, brow, glass)
  band(brow, lid, paint)
  quad(lid[0], lid[1], lid[2], lid[3], paint)
  function panel(y: number, z: number, x: number, width: number, h: number, f: Finish) {
    const l = x - width / 2,
      u = x + width / 2
    quad([l, y, z], [u, y, z], [u, y + h, z], [l, y + h, z], f)
  }
  const grille = pickup ? 1.08 : suv ? 0.92 : 0.76
  panel(tire + 0.04, -end - 0.006, 0, grille, sill - tire - 0.26, plastic)
  panel(sill - 0.255, -end - 0.012, 0, grille, 0.022, steel)
  panel(sill - 0.331, -end - 0.012, 0, grille, 0.022, steel)
  panel(tire + 0.03, -end - 0.018, 0, 0.34, 0.15, head)
  panel(sill - 0.26, end + 0.006, 0, 0.29, 0.042, plastic)
  panel(tire + 0.08, end + 0.008, 0, 0.49, 0.22, plastic)
  panel(tire + 0.11, end + 0.014, 0, 0.38, 0.16, head)
  if (pickup) {
    const d = end - 0.24,
      y = sill + 0.008
    quad([-r + 0.06, y, back], [r - 0.06, y, back], [r - 0.06, y, d], [-r + 0.06, y, d], plastic)
  }
  for (const side of [-1, 1]) {
    const k = pickup ? 0.11 : 0.18
    const span = pickup ? 0.3 : suv ? 0.32 : 0.37
    const x = side * (w - k - span / 2)
    panel(sill - 0.38, -end - 0.008, x, span + 0.045, 0.212, plastic)
    panel(sill - 0.343, -end - 0.016, x, span, 0.12, beam)
    panel(sill - 0.335, -end - 0.02, x, span, 0.029, steel)
    panel(sill - 0.375, end + 0.008, x, span + 0.045, 0.202, plastic)
    panel(sill - (pickup ? 0.58 : 0.34), end + 0.014, x, span, pickup ? 0.39 : 0.136, tail)
    panel(sill - 0.314, end + 0.02, x - side * 0.051, span * 0.48, 0.032, head)
    const lo = side * (r + 0.006),
      hi = side * (top + 0.006)
    for (const [z, u, d] of [
      [front, a, 0.089],
      [0.09, 0.09, 0.089],
      [back, b, -0.156],
    ]) {
      quad([lo, sill, z], [lo, sill, z + d], [hi, high, u + d], [hi, high, u], z === 0.09 ? plastic : paint)
    }
    if (suv) {
      quad([hi, high, a], [hi, roof + 0.064, a + 0.18], [hi, roof + 0.064, b - 0.12], [hi, high, b], plastic)
    }
    for (const [lower, upper, shift] of [
      [front, a, -0.008],
      [back, b, 0.008],
    ]) {
      const u = lower + shift,
        v = upper + shift
      quad([lo, sill, u], [lo - side * 0.07, sill, u], [hi - side * 0.07, high, v], [hi, high, v], paint)
    }
    // Wing mirrors, door handles, wraparound lamps.
    const mirror = side * (w + 0.135)
    panel(sill + 0.025, front + 0.225, side * (w - 0.005), 0.28, 0.109, plastic)
    quad(
      [lo, sill + 0.14, front + 0.225],
      [mirror, sill + 0.14, front + 0.225],
      [mirror, sill + 0.14, front + 0.11],
      [lo, sill + 0.14, front + 0.11],
      paint,
    )
    quad(
      [lo, sill + 0.025, front + 0.225],
      [mirror, sill + 0.025, front + 0.225],
      [mirror, sill + 0.14, front + 0.11],
      [lo, sill + 0.14, front + 0.11],
      paint,
    )
    const edge = side * (w + 0.002)
    for (const z of [-0.06, pickup ? 0.56 : 0.97]) {
      quad(
        [edge, sill - 0.19, z],
        [edge, sill - 0.19, z - 0.18],
        [edge, sill - 0.15, z - 0.18],
        [edge, sill - 0.15, z],
        steel,
      )
    }
    quad(
      [edge, sill - 0.16, 0.08],
      [edge, sill - 0.16, 0.093],
      [edge - side * 0.012, tire, 0.093],
      [edge - side * 0.012, tire, 0.08],
      plastic,
    )
    for (const s of [-1, 1]) {
      const l = s * (end - k),
        h = sill - 0.34
      quad(
        [edge, h, l],
        [edge, h + 0.15, l],
        [edge - side * k, h + 0.15, s * (end + 0.008)],
        [edge - side * k, h, s * (end + 0.008)],
        s > 0 ? tail : beam,
      )
    }
    for (const z of [-axle, axle]) {
      const rim = (i: number): Finish => [Math.sin((i * Math.PI) / 5), Math.cos((i * Math.PI) / 5), 0, 3]
      const at = (u: number, i: number): Vertex => [u, tire * (1 + rim(i)[1]), z + tire * rim(i)[0]]
      const outer = side * (w + 0.023),
        inner = outer - side * 0.215
      for (let i = 0; i < 10; i++) {
        quad(at(inner, i), at(outer, i), at(outer, i + 1), at(inner, i + 1), plastic)
        triangle([outer, tire, z], at(outer, i), at(outer, i + 1), [0, 0, 0, 3], rim(i), rim(i + 1))
      }
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  geo.setAttribute('finish', new T.Float32BufferAttribute(colors, 4))
  geo.computeVertexNormals()
  return geo
}

export { models, vehicle, finishes, paints }

export function parkedCar(
  batch: Batches,
  map: Terrain,
  decor: Flat,
  x: number,
  z: number,
  yaw: number,
  seed: number,
  deliveryColor?: string,
) {
  // Hash fractional and sequential seeds alike so a whole row can be
  // regenerated in any order when its tile streams back into view.
  const key = Math.imul(Math.floor(seed * 65537) ^ 0x65f21, 0x45d9f3b)
  const hash = Math.imul(key ^ (key >>> 16), 0x45d9f3b) >>> 0
  const model = models[hash % 12 < 6 ? 0 : hash % 12 < 10 ? 1 : 2]
  if (!batch.parts.has(model.name)) batch.parts.set(model.name, { geo: vehicle(model), mat: finishes })
  const c = Math.cos(yaw),
    s = Math.sin(yaw),
    d = model.axle
  const h = (u: number, v: number) => map.height(x + c * u - s * v, z + s * u + c * v)
  const a = h(-0.8, -d),
    b = h(0.8, -d),
    e = h(-0.8, d),
    f = h(0.8, d)
  const pitch = Math.atan2(a + b - e - f, 4 * d),
    roll = Math.atan2(b + f - a - e, 3.2)
  const o = batch.obj
  o.position.set(x, (a + b + e + f) / 4 - 0.008, z)
  o.rotation.set(pitch, -yaw, roll, 'YXZ')
  o.scale.setScalar(1)
  batch.put(model.name, deliveryColor ?? paints[(hash >>> 8) % paints.length])
  decor.shadows.push([x - 0.18, z + 0.035, model.end + .34, yaw, model.halfWidth])
  return model
}

export function parkingLamp(batch: Batches, map: Terrain, decor: Flat, x: number, z: number, yaw: number) {
  const add = batch.frame(x, map.height(x, z), z, -yaw)
  const pole = '#534d5d'
  add('cylinder', 0, 0.37, 0, 0.78, 1.15, 0.78, '#ae988a')
  add('cylinder', 0, 0.75, 0, 0.795, 0.16, 0.795, '#eab057')
  add('box', 0, 4.82, 0, 0.175, 7.86, 0.175, pole)
  add('box', 0, 8.59, 0, 0.14, 0.12, 1.94, pole)
  for (const s of [-1, 1]) {
    add('box', 0, 8.6, s * 1.19, 0.62, 0.22, 0.92, pole)
    add('box', 0, 8.47, s * 1.19, 0.58, 0.076, 0.88, '#ffedbd', 0, true)
  }
  decor.shadows.push([x - 0.3, z, 0.88])
  decor.lights.push([x, z, 12])
}

export function cartCorral(batch: Batches, map: Terrain, decor: Flat, x: number, z: number, yaw: number) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw)
  const frame = (v: number) => {
    const u = x - s * v,
      w = z + c * v
    return batch.frame(u, map.height(u, w), w, -yaw)
  }
  const add = frame(0),
    rail = '#bab7bc',
    accent = '#b63647'
  for (const side of [-1, 1]) {
    add('box', side * 0.865, 0.9, 0, 0.07, 0.07, 3.84, rail)
    add('box', side * 0.865, 0.55, 0, 0.07, 0.21, 3.8, accent)
    for (const v of [-1.86, 0, 1.86]) add('cylinder', side * 0.865, 0.31, v, 0.078, 1.19, 0.078, rail)
  }
  add('box', 0, 0.89, 1.86, 1.78, 0.08, 0.08, rail)
  add('cylinder', 0, 1.13, 1.86, 0.094, 2.71, 0.094, rail)
  add('box', 0, 2.35, 1.86, 1.03, 0.63, 0.09, accent)
  // Shopping cart pictogram visible from either end.
  for (const u of [-0.17, 0.17]) add('box', u, 2.18, 1.86, 0.063, 0.063, 0.108, '#fff3dc')
  add('box', 0, 2.35, 1.86, 0.48, 0.17, 0.108, '#fff3dc')
  add('box', 0.224, 2.42, 1.86, 0.048, 0.23, 0.108, '#fff3dc')
  add('box', 0.271, 2.52, 1.86, 0.14, 0.04, 0.108, '#fff3dc')
  // Nested trolleys, staggered between two return lanes.
  for (const side of [-1, 1]) {
    const u = side * 0.4
    for (let i = 0; i < (side > 0 ? 4 : 2); i++) {
      const v = 1.21 - i * 0.43,
        cart = frame(v)
      cart('box', u, 0.69, 0, 0.54, 0.34, 0.66, '#85889a')
      cart('box', u, 0.86, 0, 0.57, 0.04, 0.68, rail)
      cart('box', u, 0.99, -0.39, 0.59, 0.055, 0.055, accent)
      for (const k of [-1, 1]) {
        cart('box', u + k * 0.23, 0.56, -0.37, 0.035, 0.85, 0.035, rail)
        cart('box', u + k * 0.23, 0.08, -0.37, 0.074, 0.16, 0.14, '#342c3f')
      }
    }
  }
  for (const v of [-0.26, 0.99]) decor.shadows.push([x - v * s, z + v * c, 1.03])
}
