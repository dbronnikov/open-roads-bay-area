// Southbound I-680 beside the Jacklin off-ramp. Santa Clara 3DEP (April
// 2020) resolves a low lead-in, then a screen rising ~4.4 m above grade.
// The playable lanes sit farther west. Keep the original steel rail's
// contact line and put the extra thickness on the infield side.
import * as T from 'three'
import type { Batches } from './batch'
import type { Segment } from './map'

type Edge = { x: number; y: number; z: number; rx: number; rz: number }
type Course = [offset: number, height: number, tint: number]
const footing: Course[] = [
  [-.10, -.20, 0x625b62], [-.10, .11, 0x887f7a], [-.03, .37, 0xbab1a6],
  [.02, .92, 0xddd2be], [.05, .98, 0xe8ddc9], [.36, .98, 0xc5b6a2],
  [.40, .92, 0x998e86], [.40, -.20, 0],
]
const screen: Course[] = [
  [.065, .96, 0x61534e], [.065, 1.04, 0xb39b82], [.065, 4.20, 0x887566],
  [.065, 4.27, 0x60554e], [.012, 4.27, 0xe5cfb2], [.012, 4.40, 0xffe4c6],
  [.39, 4.40, 0xc3ac93], [.39, 4.27, 0x635a54], [.335, 4.27, 0x968574],
  [.335, 4.20, 0xc4ae90], [.335, 1.04, 0x786654], [.335, .96, 0],
]

// Original running bond and cast joint treatment. Filter out small
// courses at driving distance. The main seams remain visible longer.
const finish = new T.MeshLambertMaterial({ side: T.DoubleSide, vertexColors: true })
finish.onBeforeCompile = (shader) => {
  shader.vertexShader = 'varying vec2 masonry;\n' + shader.vertexShader.replace(
    '#include <begin_vertex>', '#include <begin_vertex>\nmasonry = uv;')
  shader.fragmentShader = 'varying vec2 masonry;\n' + shader.fragmentShader.replace(
    '#include <color_fragment>', `
      #include <color_fragment>
      vec2 p = masonry / vec2(.4064, .2032);
      vec2 w = max(fwidth(p), vec2(.001));
      p.x += .5 * mod(floor(p.y), 2.);
      vec2 edge = .5 - abs(fract(p) - .5);
      vec2 mortar = (1. - smoothstep(vec2(0.), w + vec2(.034, .055), edge))
                   * (1. - smoothstep(.05, .42, w));
      float tint = fract(dot(fract(floor(p) * vec2(.383, .721)), vec2(14.3, 21.7))) - .5;
      float joint = (.5 - abs(fract(masonry.x / 12.192) - .5)) * 12.192;
      float seam = (1. - smoothstep(.009, .038 + w.x*.28, joint)) * (1. - smoothstep(.32, 2., w.x));
      if (masonry.y > 1.04 && masonry.y < 4.20)
        diffuseColor.rgb *= 1. + .139*tint*(1.-smoothstep(.1,.65,w.x)) - .24*max(mortar.x,mortar.y);
      diffuseColor.rgb *= 1. - .42*seam;
    `)
}

export function jacklinScreen(x: number, z: number) {
  const xyz: number[] = [], colors: number[] = [], uv: number[] = [], index: number[] = []
  const color = new T.Color()
  function vertex(p: Edge, [u, h]: Course, d: number) {
    xyz.push(p.x - x + p.rx * u, p.y + h, p.z - z + p.rz * u)
    uv.push(d, h)
    colors.push(color.r, color.g, color.b)
  }
  function strip(a: Edge, b: Edge, at: number, end: number, profile: Course[], start: boolean, last: boolean) {
    for (let i = 1; i < profile.length; i++) {
      const j = xyz.length / 3
      color.setHex(profile[i-1][2])
      for (const row of [profile[i-1], profile[i]]) {
        vertex(a, row, at)
        vertex(b, row, end)
      }
      index.push(j, j+1, j+3, j, j+3, j+2)
    }
    if (!start && !last) return
    // Close the exposed ends, including the narrow lip beneath the cap.
    const n = profile.length, j = xyz.length / 3
    color.setHex(profile === screen ? 0xb69c82 : 0xbcb2a6)
    for (const row of profile) vertex(start ? a : b, row, start ? at : end)
    for (let k = 0; k < n / 2 - 1; k++)
      index.push(j+k, j+k+1, j+n-k-2, j+k, j+n-k-2, j+n-k-1)
  }
  function span(s: Segment, a: Edge, b: Edge) {
    const way = s.road.way
    if (way !== 1452622523 && way !== 517273832 && way !== 517273834) return false
    const at = (s.road.station ?? 0) + s.at
    if (at < 2200 || at > 2439) return false
    // Snap the two leading faces to adjoining v21 cross sections.
    const end = at + s.l, last = end > 2439
    strip(a, b, at, end, footing, at < 2200 + s.l, last)
    if (at >= 2211) strip(a, b, at, end, screen, at < 2211 + s.l, last)
    return true
  }
  function finishCell(batch: Batches) {
    if (!index.length) return
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    g.setIndex(index)
    g.computeVertexNormals()
    const wall = new T.Mesh(g, finish)
    wall.position.set(x, 0, z)
    batch.attach(wall)
  }
  return { span, finishCell }
}
