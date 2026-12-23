import * as T from 'three'
import type { Batches } from './batch'
import { bucket, type Terrain } from './map'

// Greathouse Drive, southwest of I-680 way 863756087. s runs south from
// the tangent point, u runs out toward the houses. April 2020 Santa Clara
// 3DEP 15509925, fitted in the streets grid, elevations in NAVD88 metres.
// The wall sits on a berm. Neither its crest nor its face follows lane grade.
const yaw = Math.atan2(558.32, 770.49)
const tx = Math.sin(yaw),
  tz = Math.cos(yaw)
const x = (s: number, u: number) => -1441.7 + tx * s - tz * u
const z = (s: number, u: number) => -2714.14 + tz * s + tx * u
const wall = (s: number) => 20.3 - 0.0063 * s
const mid = 58.5,
  cx = x(mid, wall(mid)),
  cz = z(mid, wall(mid))
const crest = [34.61, 34.55, 34.51, 34.47, 34.45, 34.46, 34.49, 34.47, 34.41, 34.35, 34.33, 34.34, 34.32]

// Low vegetation returns in front of the masonry, as (station, offset, height).
const cover = [
  [13, 16.9, 1.4],
  [15, 16.8, 1],
  [19, 16.4, 0.9],
  [27, 16.9, 0.8],
  [31, 17.1, 0.8],
  [33, 17.2, 1],
  [37, 17.2, 1.3],
  [93, 16.4, 1],
  [107, 18.5, 1.6],
]

const material = new T.MeshLambertMaterial({ side: T.DoubleSide, vertexColors: true })
// Fade individual joints below pixel scale at freeway speeds. Only the
// masonry faces have positive course coordinates. No texture or extra pass.
material.onBeforeCompile = (shader) => {
  shader.vertexShader =
    'varying vec2 course;\n' +
    shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ncourse = uv;')
  shader.fragmentShader =
    `
    varying vec2 course;
    float fleck(vec2 p) {
      vec3 q = fract(p.xyx * vec3(.1031,.1137,.0973));
      q += dot(q, q.yzx + 33.33);
      return fract((q.x + q.y) * q.z) - .5;
    }
    float bankNoise(vec2 p) {
      vec2 t = smoothstep(vec2(0.),vec2(1.),fract(p));
      vec2 a = floor(p);
      return mix(mix(fleck(a),fleck(a+vec2(1.,0.)),t.x),
                 mix(fleck(a+vec2(0.,1.)),fleck(a+1.),t.x),t.y);
    }
  ` +
    shader.fragmentShader.replace(
      '#include <color_fragment>',
      `
      #include <color_fragment>
      vec2 p = course / vec2(.4064, .2032);
      vec2 pixel = max(fwidth(p), vec2(.001));
      if (course.y >= 0.) {
        p.x += .5 * mod(floor(p.y), 2.);
        vec2 seam = .5 - abs(fract(p) - .5);
        vec2 line = (1. - smoothstep(vec2(0.), pixel + vec2(.035,.064), seam))
                    * (1. - smoothstep(vec2(.04), vec2(.36), pixel));
        float stain = fleck(floor(p)) * (1. - smoothstep(.15,1.,pixel.x));
        diffuseColor.rgb *= 1. - .26*max(line.x,line.y) + .21*stain
                            + .14*bankNoise(course * vec2(1.7,.5));
      } else if (course.y < -10.) {
        vec2 q = course * vec2(.63,1.2);
        float straw = bankNoise(q*.37) + .64*bankNoise(q) + .42*bankNoise(q*4.);
        float grit = bankNoise(q * vec2(54.,16.) + q.yx * 6.) * (1. - smoothstep(.025,.19,pixel.x));
        diffuseColor.rgb *= 1. + vec3(.54,.37,.22)*straw + .33*grit;
      }
    `,
    )
}

type Block = (x: number, z: number, width: number, length: number, yaw: number) => void
type Vertex = [u: number, y: number, color: number, course?: number]

export function greathouse(key: number, map: Terrain, batch: Batches, block: Block) {
  if (key !== bucket(cx, cz)) return
  const positions: number[] = [],
    colors: number[] = [],
    uv: number[] = [],
    index: number[] = []
  const color = new T.Color()
  function vertex(s: number, [u, y, tint, course = -1]: Vertex) {
    positions.push(wall(mid) - u, y, s - mid)
    uv.push(s, course)
    // Soft contact shade under the two dense groups of existing crowns.
    const grove = Math.exp(-(((s - 65) / 15) ** 2)) + 0.7 * Math.exp(-(((s - 109) / 10) ** 2))
    let shade = 0.93 + 0.04 * Math.sin(1.8 * s + 2 * u) - grove * (0.38 + 0.06 * Math.sin(3 * s - y))
    if (course < -10) {
      for (const [at, offset, height] of cover) {
        const d2 = (s - at) ** 2 + (u - offset) ** 2
        if (d2 < 12) shade *= 1 - 0.59 * Math.exp(-d2 / (1.3 * height ** 2))
      }
    }
    color.setHex(tint).multiplyScalar(shade)
    colors.push(color.r, color.g, color.b)
  }
  function strip(s: number, a: Vertex[], b: Vertex[]) {
    for (let j = 1; j < a.length; j++) {
      const n = positions.length / 3
      vertex(s, a[j - 1])
      vertex(s + 1, b[j - 1])
      vertex(s + 1, b[j])
      vertex(s, a[j])
      index.push(n, n + 1, n + 2, n, n + 2, n + 3)
    }
  }
  function crown(s: number) {
    const t = T.MathUtils.clamp(s / 9 - 0.5, 0, crest.length - 1)
    return T.MathUtils.lerp(crest[Math.floor(t)], crest[Math.ceil(t)], t % 1)
  }
  function bank(s: number): Vertex[] {
    const u = wall(s),
      h = crown(s)
    const ground = (r: number) => map.height(x(s, r), z(s, r))
    const taper = T.MathUtils.smoothstep(Math.min(s, 117 - s), 0, 4)
    function edge(r: number, level: number, tint: number): Vertex {
      const base = ground(r)
      return [r, T.MathUtils.lerp(base - 0.12, Math.max(level, base + 0.08), taper), tint, -r]
    }
    const toe = ground(11.75)
    return [
      [11.75, toe - 0.09, 0x4b5351, -11.75],
      edge(12.35, toe + 0.29, 0x686463),
      edge(13.8, h - 0.78, 0x998b65),
      edge(15.6, h - 0.26, 0x9b9064),
      edge(17.3, h - 0.04, 0x7d784f),
      edge(u - 0.65, h, 0x676944),
      edge(u, h, 0x303834),
      edge(u + 0.8, h - 0.2, 0x606244),
      [22.8, ground(22.8) - 0.13, 0x43514e, -22.8],
    ]
  }
  function section(s: number, top: number): Vertex[] {
    const u = wall(s),
      y = top - 0.075
    return [
      [u - 0.12, y - 3.2, 0x554638, 3.2],
      [u - 0.12, y - 1.86, 0x77685a, 1.86],
      [u - 0.12, y - 1.35, 0xa49383, 1.35],
      [u - 0.12, y - 0.09, 0xb5a393, 0.09],
      [u - 0.12, y, 0x85766b, 0],
      [u - 0.16, y, 0x886e58],
      [u - 0.16, top - 0.018, 0xc2b39f],
      [u - 0.14, top, 0xdecbb1],
      [u + 0.14, top, 0xdecbb1],
      [u + 0.16, y, 0xad9176],
      [u + 0.12, y, 0x907963, 0],
      [u + 0.12, y - 3.2, 0x876e58, 3.2],
    ]
  }
  // The strongest top returns form three levels. Carry the middle one
  // under the dense canopy where the aerial survey has gaps.
  for (let s = 0; s < 117; s++) {
    const top = s < 28 ? 36.52 : s < 100 ? 36.32 : 36.12
    strip(s, bank(s), bank(s + 1))
    strip(s, section(s, top), section(s + 1, top))
    if (s === 0 || s === 28 || s === 100 || s === 116) {
      const a = s === 116 ? 117 : s,
        u = wall(a),
        n = positions.length / 3
      const high = s === 28 || s === 100 ? top + 0.2 : top
      for (const r of [u - 0.12, u + 0.12]) {
        vertex(a, [r, high - 3.25, 0x806c5c])
        vertex(a, [r, high, 0x9b8d7f])
      }
      index.push(n, n + 1, n + 2, n + 1, n + 2, n + 3)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setIndex(index)
  geo.computeVertexNormals()
  const mesh = new T.Mesh(geo, material)
  mesh.position.set(cx, 0, cz)
  mesh.rotation.y = yaw
  batch.attach(mesh)
  // Ordinary wall collision, never an extra rail. Short rectangles keep
  // the existing district collision index local to this strip.
  const angle = yaw + Math.atan(0.0063)
  for (let s = 4.5; s < 117; s += 9) {
    block(x(s, wall(s)), z(s, wall(s)), 0.25, 9.01, angle)
  }
  // Reuse the existing foliage batches without consuming district random draws.
  for (const [s, u, h] of cover) {
    batch.shape(
      'shrub' + (s % 3 ? 1 : 0),
      x(s, u),
      crown(s) - 0.23,
      z(s, u),
      2 * h,
      h + 0.2,
      1.6 * h,
      '#d6cab3',
      s,
    )
  }
}
