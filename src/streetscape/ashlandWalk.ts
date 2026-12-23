import * as T from 'three'
import type { Props } from './props'
import { crowns, walks } from './ashlandData'
import { section } from './ashlandGround'

// One opaque mesh. The transverse groove is faint every four feet and
// deep every third panel. Use metric coordinates to keep joints consistent
// through bends and fade the fine broom marks before they alias.
const concrete = new T.MeshLambertMaterial({ side: T.DoubleSide, vertexColors: true })
concrete.onBeforeCompile = (shader) => {
  shader.vertexShader = 'varying vec2 slab;\n' + shader.vertexShader.replace(
    '#include <begin_vertex>', '#include <begin_vertex>\nslab = uv;')
  shader.fragmentShader = 'varying vec2 slab;\n' + shader.fragmentShader.replace(
    '#include <color_fragment>', `
    #include <color_fragment>
    float panel = slab.x / 1.2192;
    float block = panel / 3.;
    float breadth = max(0.002, fwidth(slab.x));
    float narrow = abs(fract(panel + .5) - .5)*1.2192;
    float wide = abs(fract(block + .5) - .5)*3.6576;
    float back = smoothstep(.604, .612, slab.y);
    float joint = min(wide*.58, mix(10., narrow, back));
    float groove = (1.-smoothstep(.002, .014+breadth*.42, joint)) / (1.+breadth*6.);
    float edge = 1.-smoothstep(.004, .015+fwidth(slab.y)*.35, abs(slab.y-.61));
    float grain = fract(52.982 * fract(dot(floor(slab*vec2(87.,37.)), vec2(.06711,.00584))));
    float marks = (grain-.5) * .19 * (1.-smoothstep(.008,.05,breadth));
    float tint = fract(sin(floor(block)*13.17)*81.62)-.5;
    diffuseColor.rgb *= 1. + .095*tint + marks - .61*groove - .4*edge;
  `)
}

// Grade the ramps down *beside* each v15 apron. Leave the actual pad
// untouched, including the camera, tire shadows, collision and parking.
export function ashlandWalk(props: Props) {
  residentialWalk(props, 'Ashland Drive', walks, crowns)
}

export function residentialWalk(
  { batch, map }: Props, street: string, strips: typeof walks,
  trees: (number[] | typeof crowns[number])[], lights: number[][] = [],
) {
  const xyz: number[] = [], rgb: number[] = [], uv: number[] = [], indices: number[] = []
  // Model the gutter trough just above the terrain to avoid cutting into
  // the two-metre height grid. Preserve the curb reveal above the street.
  const profile = [
    [0, -0.04, 0x444049], [0.034, 0.026, 0x948b83],
    [0.406, 0.023, 0x6a6462],
    [0.457, 0.121, 0xaca39e], [0.48, 0.138, 0xdbcec3], [0.61, 0.138, 0xaca7a0],
    [1.79, 0.163, 0xa69f9a], [1.83, 0.16, 0x95897b],
    [1.86, 0.074, 0x705f50], [1.94, -0.03, 0x484135],
  ].map(([offset, height, tint]) => ({ offset, height, color: new T.Color(tint) }))
  for (const { knots, runs } of strips) {
    for (const [start, end] of runs) {
      const length = end - start
      const stops = [start, end]
      for (const [t] of knots) if (start < t && t < end) stops.push(t)
      for (let t = start + 2.45; t < end - 1.6; t += 1.58) stops.push(t)
      for (const d of [0.36, 0.7, 1.28]) if (d < length / 2) stops.push(start + d, end - d)
      stops.sort((a, b) => a - b)
      for (const t of stops) {
        const { x, z, dx, dz } = section(knots, t)
        const d = Math.min(t - start, end - t)
        let shade = 1
        for (const [cx, cz, h, w] of trees) {
          const r = Math.hypot(x - cx + h * 0.115, z - cz)
          if (r < w * 0.62) shade *= 0.56 + 0.44 * T.MathUtils.smoothstep(r, w * 0.32, w * 0.62)
        }
        let pool = 0
        for (const [a, b] of lights) pool = Math.max(pool, 1 - Math.hypot(x - a, z - b) / 10.2)
        const n = profile.length
        for (const [j, { offset, height, color }] of profile.entries()) {
          const u = x + dx * offset / 1.94, v = z + dz * offset / 1.94
          const lift = T.MathUtils.smoothstep(d, 0, 1.34 - 0.4 * offset)
          const y = map.height(u, v) + T.MathUtils.lerp(Math.min(-0.014, height), height, lift)
          const k = xyz.length / 3
          xyz.push(u, y, v)
          uv.push(t, offset)
          rgb.push(color.r * shade + pool * .21, color.g * shade + pool * .075, color.b * shade + pool * .024)
          if (t !== start && j) indices.push(k - n - 1, k - n, k, k, k - 1, k - n - 1)
        }
      }
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setIndex(indices)
  g.computeVertexNormals()
  const mesh = new T.Mesh(g, concrete)
  mesh.name = street + ' walks'
  g.computeBoundingBox()
  g.boundingBox!.getCenter(mesh.position)
  g.translate(-mesh.position.x, -mesh.position.y, -mesh.position.z)
  batch.attach(mesh)
}
