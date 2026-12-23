import * as T from 'three'
import type { Props } from './props'

type Point = (station: number, offset: number) => readonly [number, number]
type Crown = { t: number; x: number; z: number; h: number; width: number }

// City details 410 / 427 / 430. The transverse profile starts at the
// asphalt edge. Fit the gutter above the 2 m triangles of the driving mesh.
const section = [
  [6.34, -.035, 0x3a3740], [6.38, .033, 0x91837b], [6.74, .026, 0x6d615d],
  [6.79, .153, 0x9e9187], [6.82, .176, 0xe2d6c5], [6.95, .176, 0xad9e92],
  [6.98, .178, 0xbcb2a5], [8.18, .202, 0xb6ac9f], [8.22, .197, 0x918277],
  [8.26, .088, 0x67594e], [8.32, -.034, 0x413a39],
].map(([d, h, tint]) => ({ d, h, color: new T.Color(tint) }))

// Surface coordinates are metres along the run and across the slabs.
// Negative second coordinate denotes the timber screen. Fade grooves
// before the planks, scores or aggregate become subpixel.
const finish = new T.MeshLambertMaterial({ side: T.DoubleSide, vertexColors: true })
finish.onBeforeCompile = (shader) => {
  const varying = 'varying vec2 verge;\n'
  shader.vertexShader = varying + shader.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\nverge = uv;')
  shader.fragmentShader = varying + shader.fragmentShader.replace('#include <color_fragment>', `
    #include <color_fragment>
    float t = verge.x;
    float span = max(.001, fwidth(t));
    float edge = fwidth(verge.y);
    float grain = fract(52.982*fract(dot(floor(verge*vec2(86.,45.)),vec2(.06711,.00584))))-.5;
    float light = 1. + grain*.15*(1.-smoothstep(.01,.07,span));
    if(verge.y < 0.){
      float plank = t/.164;
      float tint = fract(sin(floor(plank)*9.31)*71.85)-.5;
      float groove = abs(fract(plank+.5)-.5)*.164;
      light += (.22*tint-.54*(1.-smoothstep(.001,.008+.32*span,groove)))/(1.+span*12.);
    } else {
      float score = abs(fract(t/1.2192+.5)-.5)*1.2192;
      float joint = abs(fract(t/3.6576+.5)-.5)*3.6576;
      float line = min(joint*.58, verge.y>.61 ? score : 8.);
      float seam = 1.-smoothstep(.003,.018+.35*edge,abs(verge.y-.61));
      float cut = 1.-smoothstep(.002,.015+.38*span,line);
      float tint = fract(sin(floor(t/3.6576)*12.87)*86.11)-.5;
      light += (.12*tint-.73*cut-.48*seam)/(1.+span*6.);
    }
    diffuseColor.rgb *= light;
  `)
}

// Approximate the linear returns at the rear of the municipal planting
// strip as timber. Leave older trees, paths, driveways and dividers open.
// Start, end, initial offset, final offset, height.
const screens = [
  [116, 194, 11.8, 11.85, 1.8], [194, 268, 11.85, 12, 1.66],
  [309, 361, 12, 12.2, 1.74], [361, 405.5, 12.2, 12.53, 1.91],
  [425, 448.6, 12.36, 12.28, 2.04], [489, 519, 11.54, 11.81, 1.94],
  [534, 548, 11.69, 11.54, 1.92],
]

export function evansWalk({ batch, map, block, decor }: Props, point: Point, trees: Crown[]) {
  const xyz: number[] = [], rgb: number[] = [], uv: number[] = [], faces: number[] = []
  const smooth = T.MathUtils.smoothstep
  function vertex(x: number, y: number, z: number, color: T.Color, shade: number, t: number, d: number) {
    xyz.push(x, y, z)
    rgb.push(color.r * shade, color.g * shade, color.b * shade)
    uv.push(t, d)
  }
  function shadow(t: number, x: number, z: number) {
    let gain = 1
    for (const tree of trees) {
      if (Math.abs(t - tree.t) > 7) continue
      const d = Math.hypot(x - tree.x + tree.h * .115, z - tree.z - .18)
      gain *= .51 + .49 * smooth(d, tree.width * .29, tree.width * .62)
    }
    return gain
  }
  // Intersections with the v18 pad edges, in station coordinates. The
  // centre apron crosses at an angle. Feather both ends below terrain
  // so the entire driveway retains the game's headlamps and car shadow.
  function room(t: number, d: number) {
    const q = t - .327 * (d - 6.52)
    return Math.min(t - 108, 550 - t, Math.max(410.5 - t, t - 416.6),
      Math.max(453 - q, q - 458.9), Math.max(522.3 - t, t - 528.5))
  }
  for (let t = 108; t <= 550; t += .25) {
    if (t % 1 && room(t, 7.4) > 3) continue
    for (const [k, { d, h, color }] of section.entries()) {
      const [x, z] = point(t, d)
      const lift = smooth(room(t, d), .19, 2.12 - .3 * (d - 6.34))
      const y = map.height(x, z) + T.MathUtils.lerp(-.045, h, lift)
      const n = xyz.length / 3, m = section.length
      vertex(x, y, z, color, shadow(t, x, z), t, d - 6.34)
      if (k && t > 108) faces.push(n-m-1, n-m, n, n, n-1, n-m-1)
    }
  }

  const stains = [0xb78d71, 0xa57d66, 0xb0856b, 0xa38070].map(c => new T.Color(c))
  for (const [start, end, from, to, h] of screens) {
    const panels = Math.ceil((end - start) / 2.43)
    const step = (end - start) / panels
    const at = (i: number) => point(start + step * i, from + (to - from) * i / panels)
    for (let i = 0; i < panels; i++) {
      const [x, z] = at(i), [u, v] = at(i + 1)
      const a = map.height(x, z), b = map.height(u, v)
      const top = Math.max(a, b) + h, yaw = Math.atan2(z - v, u - x)
      const l = Math.hypot(x - u, z - v), t = start + step * i
      const mx = (x + u) / 2, mz = (z + v) / 2
      const color = stains[Math.floor(t * 7) % stains.length]
      const n = xyz.length / 3
      for (const [px, pz, y, s] of [[x, z, a, t], [u, v, b, t + step]]) {
        const shade = shadow(s, px, pz)
        vertex(px, y - .23, pz, color, shade * .49, s, -3.5)
        vertex(px, top, pz, color, shade, s, -1)
      }
      faces.push(n, n+1, n+3, n+3, n+2, n)
      batch.shape('box', mx, top, mz, l + .02, .079, .155, '#bf9674', yaw)
      batch.shape('box', x, (a + top) * .5, z, .137, top - a + .26, .16, '#815e50', yaw)
      if (i === panels - 1 && !screens.some(([s]) => s === end))
        batch.shape('box', u, (b + top) * .5, v, .137, top - b + .26, .16, '#815e50', yaw)
      block(mx, mz, l + .11, .16, yaw)
      decor.shadows.push([mx, mz, l * .5 + .17, -yaw + Math.PI / 2, .23])
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setIndex(faces)
  geo.computeVertexNormals()
  const mesh = new T.Mesh(geo, finish)
  mesh.name = 'Evans west walk'
  geo.computeBoundingBox()
  geo.boundingBox!.getCenter(mesh.position)
  geo.translate(-mesh.position.x, -mesh.position.y, -mesh.position.z)
  batch.attach(mesh)
}
