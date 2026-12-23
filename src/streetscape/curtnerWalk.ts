import * as T from 'three'
import type { Props } from './props'
import { walks, type Section } from './curtnerPlan'
import { assets } from '../survey'

// Two streamed concrete meshes. Grooves are in metres along the walk, even
// around the corner sweeps. Filter the joints out as they become subpixel.
const concrete = new T.MeshLambertMaterial({ side: T.DoubleSide, vertexColors: true })
concrete.customProgramCacheKey = () => 'redwood-concrete'
concrete.onBeforeCompile = (shader) => {
  const vary = 'varying vec2 slab;\n'
  shader.vertexShader =
    vary + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nslab=uv;')
  shader.fragmentShader =
    vary +
    shader.fragmentShader.replace(
      '#include <color_fragment>',
      `
    #include <color_fragment>
    float station=slab.x/1.525;
    float px=clamp(fwidth(slab.x),0.002,0.32);
    float depth=max(0.,slab.y);
    float score=abs(fract(station+.5)-.5)*1.525;
    float joint=(1.-smoothstep(.006,.02+px*.5,score))/(1.+px*9.);
    float seam=abs(depth-.56);
    vec2 grit=fract(floor(slab*vec2(39.,120.))*vec2(.1031,.11369));
    float speckle=fract(29.3*dot(grit,grit.yx+.23))-.5;
    float tintStep=fract(floor(station)*.613)-.5;
    diffuseColor.rgb *= 1.+.074*tintStep+.21*speckle*(1.-smoothstep(.01,.085,px))
      -.54*joint-.36*(1.-smoothstep(.006,.018+.4*fwidth(depth),seam));
  `,
    )
}
const lamps = assets.lights.filter(([id]) => [5657, 5651, 5094, 5388].includes(id))
const point = (s: Section, t: number) => [s[0] + t * (s[2] - s[0]), s[1] + t * (s[3] - s[1])]
const stone = [0x695e61, 0x8d8583, 0x897c76, 0xded7d0, 0xc2bcb7, 0x9e9b9c, 0xaba8aa, 0x797476]
const divider = [0x897c70, 0xe6ddcf, 0xcfc9c2, 0xb7aca3, 0xb7aca3, 0xcfc9c2, 0xe6ddcf, 0x897c70]

export function redwoodWalk({ batch, map }: Props, school: boolean) {
  const pos: number[] = [],
    uv: number[] = [],
    rgb: number[] = [],
    indices: number[] = []
  const hue = new T.Color(),
    day = location.search.includes('daylight')
  const ox = school ? -149 : -24
  function vertex(p: number[], d: number, color: number) {
    const [u, v, y, r] = p
    pos.push(u - ox, y, v)
    uv.push(d, r)
    hue.setHex(color)
    if (!day)
      for (const [, x, z] of lamps) {
        const f = Math.max(0, 1 - ((x + 2390 - u) ** 2 + (z + 476 - v) ** 2) / 64) ** 2
        hue.r += 0.45 * f
        hue.g += 0.236 * f
        hue.b += 0.08 * f
      }
    rgb.push(hue.r, hue.g, hue.b)
  }
  for (const { stations, island } of walks) {
    if (stations[0][0] <= -106 !== school) continue
    const colours = island ? divider : stone
    let d = 0
    const row = (s: Section) => {
      const width = Math.hypot(s[2] - s[0], s[3] - s[1])
      const edge = Math.min(0.176, width * 0.26),
        top = s[4] ?? (island ? 0.176 : 0.147)
      function sample(r: number, lift: number) {
        const [u, v] = point(s, r / width)
        return [u, v, map.height(u - 2390, v - 476) + lift, r]
      }
      if (island)
        return [
          sample(0, -0.08),
          sample(0.015, top - 0.04),
          sample(edge * 0.43, top - 0.006),
          sample(edge, top),
          sample(width * 0.5, top + 0.012),
          sample(width - edge, top),
          sample(width - edge * 0.43, top - 0.006),
          sample(width - 0.015, top - 0.04),
          sample(width, -0.08),
        ]
      return [
        sample(0, -0.07),
        sample(0.028, 0.03),
        sample(0.323, 0.026),
        sample(0.34, top - 0.017),
        sample(0.378, top),
        sample(0.56, top),
        sample(1.04, top + 0.006),
        sample(width, Math.min(0.162, top + 0.098)),
        sample(width, -0.07),
      ]
    }
    // One indexed strip per facet, with a separate normal on each arris.
    function add(points: number[][], first: boolean, warning: boolean) {
      const size = colours.length * 2
      for (let i = 0; i < colours.length; i++) {
        const base = pos.length / 3
        const color = warning && i === 5 ? 0xe0ae43 : colours[i]
        vertex(points[i], d, color)
        vertex(points[i + 1], d, color)
        if (!first) indices.push(base - size, base - size + 1, base + 1, base - size, base + 1, base)
      }
    }
    function cap(points: number[][]) {
      for (let j = 1; j < points.length - 2; j++) {
        const a = points[j],
          b = points[j + 1]
        const start = pos.length / 3
        for (const p of [a, b]) {
          vertex(p, d, 0x8c827c)
          vertex([p[0], p[1], p[2] - 0.31, p[3]], d, 0x645952)
        }
        indices.push(start, start + 1, start + 3, start, start + 3, start + 2)
      }
    }
    const start = row(stations[0])
    cap(start)
    add(start, true, false)
    for (let i = 1; i < stations.length; i++) {
      const baseHeight = island ? 0.176 : 0.147
      const [x, z, X, Z, h = baseHeight] = stations[i - 1]
      const [a, b, A, B, H = baseHeight] = stations[i]
      const len = Math.max(Math.hypot(x - a, z - b), Math.hypot(X - A, Z - B))
      const steps = Math.ceil(len / 1.45)
      for (let n = 1; n <= steps; n++) {
        const t = n / steps
        d += len / steps
        const station: Section = [
          x + t * (a - x),
          z + t * (b - z),
          X + t * (A - X),
          Z + t * (B - Z),
          h + t * (H - h),
        ]
        add(row(station), false, h < 0.05 && H < 0.05)
      }
    }
    cap(row(stations.at(-1)!))
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const mesh = new T.Mesh(geo, concrete)
  mesh.name = 'Redwood walk'
  mesh.position.set(ox - 2390, 0, -476)
  batch.attach(mesh)
}
