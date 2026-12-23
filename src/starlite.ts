import * as T from 'three'
import { bucket } from './map'
import { ashlandTree } from './streetscape/ashlandTree'
import { treePart } from './streetscape/crowns'
import type { Props } from './streetscape/props'
import { at, beds, trees } from './starliteSite'

const cement = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })

// Grade-following panels with fine transverse tool marks. Fade both the
// marks and the grit in the distance instead of drawing thin geometry.
cement.onBeforeCompile = shader => {
  const varying = 'varying vec2 walkUV;\n'
  shader.vertexShader = varying + shader.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\nwalkUV=uv;')
  shader.fragmentShader = varying + shader.fragmentShader.replace('#include <color_fragment>', `
    #include <color_fragment>
    float span = max(.001, fwidth(walkUV.x));
    float seam = abs(fract(walkUV.x/1.52+.5)-.5)*1.52;
    float groove = (1.-smoothstep(.003,.017+.24*span,seam))/(1.+12.*span);
    float grit = fract(52.982 * fract(dot(floor(walkUV*vec2(51.,109.)), vec2(.06711,.00584))));
    diffuseColor.rgb *= 1. - .54 * groove + (grit-.5)*.22*(1.-smoothstep(.01,.09,span));
  `)
}

// One profile across the park-side sidewalk. Offsets from the edge of
// the existing 10 m / 12.6 m roads. Leave a gap to the vehicle surface.
// Follow the baked grade at every section including the rolled ends.
function walk({ map, batch }: Props) {
  const xyz: number[] = [], rgb: number[] = [], uv: number[] = [], indices: number[] = []
  const profile = [
    [.22, -.03, 0x524c48], [.28, .035, 0x776f64], [.32, .125, 0xb2a99a],
    [.35, .144, 0xeadac2], [.51, .144, 0xb6a995], [.532, .133, 0x736858],
    [.555, .144, 0xbdb4a5], [1.85, .147, 0xb8ad9d], [1.9, .125, 0x887d60],
    [1.99, -.04, 0x594734],
  ].map(([offset, rise, tint]) => ({ offset, rise, color: new T.Color(tint) }))
  const n = profile.length
  let station = 0
  function section(u: number, v: number, du: number, dv: number, lift: number, distance: number) {
    for (const [i, { offset, rise, color }] of profile.entries()) {
      const a = u + du * offset, b = v + dv * offset
      const [x, z] = at(a, b)
      let shade = 1
      for (const [tu, tv, h, w] of trees) {
        const d = Math.hypot(tu - h * .116 - a, tv - b)
        if (d < w * .62) shade *= .58 + .42 * T.MathUtils.smoothstep(d, w * .26, w * .62)
      }
      const k = xyz.length / 3
      xyz.push(x, map.height(x, z) + T.MathUtils.lerp(Math.min(-.03, rise), rise, lift), z)
      uv.push(distance, offset)
      rgb.push(color.r * shade, color.g * shade, color.b * shade)
      if (k >= n && i) indices.push(k - n - 1, k - n, k, k, k - 1, k - n - 1)
    }
  }

  // Panel joints follow the sidewalk, including its return at the corner.
  function run(length: number, point: (t: number) => [number, number, number, number, number]) {
    const count = Math.ceil(length)
    for (let j = 0; j < count; j++) {
      const d = j * length / count
      const [u, v, du, dv, lift] = point(d)
      section(u, v, du, dv, lift, station + d)
    }
    station += length
  }
  run(102.5, d => {
    const u = 2 + d
    return [u, -1.16 - Math.max(0, 30 - u) * .0097, 0, 1, T.MathUtils.smoothstep(d, 0, 2)]
  })
  run(4.65 * Math.PI / 2, d => {
    const angle = d / 4.65, c = Math.cos(angle), s = Math.sin(angle)
    return [104.5 + 4.65 * s, 3.49 - 4.65 * c, -s, c, .27 + .73 * T.MathUtils.smoothstep(Math.abs(s - c), .22, .87)]
  })
  run(80, d => [109.15 + .0225 * d, 3.49 + d, -1, .0225, T.MathUtils.smoothstep(80 - d, 0, 2)])
  section(110.95, 83.49, -1, .0225, 0, station)
  const geo = new T.BufferGeometry()
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  const mesh = new T.Mesh(geo, cement)
  mesh.name = 'Starlite perimeter walk'
  geo.computeBoundingBox()
  geo.boundingBox!.getCenter(mesh.position)
  geo.translate(-mesh.position.x, -mesh.position.y, -mesh.position.z)
  batch.attach(mesh)
}

// Fine splayed foliage around the two masses of clipped shrubs.
function bunch() {
  const points: number[] = [], colors: number[] = []
  for (let i = 0; i < 23; i++) {
    const a = i * 2.4, c = Math.cos(a), s = Math.sin(a)
    const r = .22 + i * .024, h = 1.2 - .78 * r + .23 * Math.cos(i * 5)
    points.push(c * .11 - .064 * s, 0, s * .11 + .064 * c, c * .11 + .064 * s, 0,
      s * .11 - .064 * c, c * r, h, s * r)
    colors.push(.065, .09, .035, .15, .24, .053, i % 3 ? .57 : .88, .75, .21)
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  g.computeVertexNormals()
  return g
}

// Retire generic trunk proxies only after the seeded placement pass. The
// measured crowns and their contact boxes stream once per 192 m owner.
export function starlite(key: number, props: Props) {
  if (key !== bucket(-2750, 510)) return
  const { batch, map, decor, block } = props
  walk(props)
  if (!batch.parts.has('starlite-grass'))
    batch.parts.set('starlite-grass', { geo: bunch(), mat: batch.parts.get('oak0')!.mat })
  for (const [i, [u, v, h, w, form]] of trees.entries()) {
    const [x, z] = at(u, v)
    const rear = v > 26 && u < 85 && !form
    const part = rear ? 'oak' + i % 2 : form === 'tall' ? treePart(batch, 'spire', 0) :
      ashlandTree(batch, form === 'wide' || i % 2 === 0)
    const tint = v > 55 && rear ? '#deddec' : ['#ead69f', '#f7e1c3', '#dff2dd', '#ebf0bc', '#e4f0b2'][i % 5]
    batch.shape(part, x, map.height(x, z) - .09, z, w, h + .09, w, tint, u * .93)
    const trunk = Math.max(.19, w * (rear || form === 'tall' ? .095 : .047))
    block(x, z, trunk, trunk)
    decor.shadows.push([x, z, trunk * 1.4])
  }
  for (const [i, [u, v, r, h]] of beds.entries()) {
    const [x, z] = at(u, v)
    const y = map.height(x, z)
    const tint = ['#d0e8af', '#f2d874', '#bedbb4', '#def3a1'][i % 4]
    batch.shape('shrub0', x, y - .14, z, r * 1.23, h + .2, r, tint, v)
    for (let j = 0; j < 5; j++) {
      const a = i * 1.73 + j * 1.257
      const [tx, tz] = at(u + Math.cos(a) * r, v + Math.sin(a) * r)
      const size = .33 + .14 * Math.cos(i + j)
      batch.shape('starlite-grass', tx, map.height(tx, tz) - .03, tz, size, size, size, '#fce7ae', a)
    }
    decor.shadows.push([x, z, r])
  }
}
