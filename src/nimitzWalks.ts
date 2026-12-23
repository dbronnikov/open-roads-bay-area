import * as T from 'three'
import type { DeckPanels } from './decks'
import type { Terrain } from './map'

type Point = [number, number, number]
type Position = (station: number, right: number, height: number) => Point
type Section = [number, number]

// Caltrans 37-0109L/R, W Calaveras over I-880. The 1.5 m walks start at
// the collision edges of the narrower game carriageways. Stations run in
// traffic direction. 2020 USGS 3DEP tile 15009800 supports the inward roll,
// low parapet and approximate light spacing. Hardware and finishes estimated.
const screen: Section[] = [[0, 1.34], [0, 2.19], [-.08, 2.44], [-.23, 2.67], [-.45, 2.86], [-.74, 3.01]]

function net(stations: number[], point: Position) {
  // One repeatable diamond tile. Filter the wire at oblique angles to
  // preserve coverage through the bend without thousands of narrow faces.
  const tile = document.createElement('canvas')
  tile.width = tile.height = 32
  const ctx = tile.getContext('2d')!
  ctx.strokeStyle = '#434352'
  ctx.lineWidth = 2.3
  for (const i of [0, 32]) {
    ctx.moveTo(i, 0)
    ctx.lineTo(32 - i, 32)
  }
  ctx.stroke()
  const map = new T.CanvasTexture(tile)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  map.wrapS = map.wrapT = T.RepeatWrapping
  const material = new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false, side: T.DoubleSide })
  material.forceSinglePass = true
  const geo = new T.BufferGeometry()
  const vertices: number[] = [], uv: number[] = [], index: number[] = []
  const n = screen.length
  for (const d of stations) {
    let v = 0
    for (const [j, [u, h]] of screen.entries()) {
      if (j) v += Math.hypot(u - screen[j - 1][0], h - screen[j - 1][1])
      const k = vertices.length / 3
      vertices.push(...point(d, u, h))
      uv.push(d * 7.5, v * 7.5)
      if (j && k >= n) index.push(k - n - 1, k - n, k, k - n - 1, k, k - 1)
    }
  }
  geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setIndex(index)
  return new T.Mesh(geo, material)
}

// Keep the shared headlight and grain code, then shade only these two
// meshes in their own deck coordinates. No dynamic lights or extra pass.
function finish(base: T.MeshBasicMaterial, point: Position, length: number, half: number, lamps: number[]) {
  const [x, , z] = point(0, 0, 0), [a, , b] = point(length, 0, 0)
  const mat = base.clone()
  const daylight = typeof location !== 'undefined' && location.search.includes('daylight')
  mat.customProgramCacheKey = () => 'nimitz-walks'
  mat.onBeforeCompile = (shader, renderer) => {
    base.onBeforeCompile(shader, renderer)
    shader.uniforms.walkAxis = { value: new T.Vector4(x, z, (a - x) / length, (b - z) / length) }
    shader.uniforms.walkLamps = { value: new T.Vector4(...lamps, half) }
    shader.uniforms.litWalk = { value: daylight ? 0 : 1 }
    shader.fragmentShader = 'uniform vec4 walkAxis, walkLamps; uniform float litWalk;\n' +
      shader.fragmentShader.replace('#include <opaque_fragment>', /* glsl */`
        vec2 p = deckPos.xz - walkAxis.xy;
        float d = dot(p,walkAxis.zw);
        float u = dot(p,vec2(-walkAxis.w,walkAxis.z));
        float edge = walkLamps.w-u;
        vec3 diff = abs(vec3(d)-walkLamps.xyz);
        float dx = min(min(diff.x,diff.y),diff.z);
        float falloff = exp(-.012*dx*dx-.019*(edge-1.)*(edge-1.));
        float top = smoothstep(13.4,13.58,deckPos.y);
        float blend = smoothstep(.7,5.,min(d,96.-d));
        float roadway = top*blend*(1.-smoothstep(walkLamps.w-.42,walkLamps.w-.36,abs(u)));
        float lane = (walkLamps.w-.38)/(walkLamps.w>6.?2.:1.5);
        float track = abs(fract((u+walkLamps.w-.38)/lane)-.5)*lane-.81;
        float wear = exp(-track*track*7.);
        float joint = 1.-smoothstep(.025,.076,abs(d-48.));
        vec3 pavement = vec3(.079,.065,.048)*(1.-.45*wear);
        outgoingLight += roadway * (1.-litWalk*.8) * pavement;
        outgoingLight *= 1.-roadway*(.083*wear+.36*joint);
        outgoingLight *= mix(vec3(1.),vec3(.45,.48,.6),litWalk);
        outgoingLight += litWalk * vec3(.26,.172,.094) * falloff * top;
        float lens = step(23.,deckPos.y)*step(.99,vColor.r);
        outgoingLight += litWalk * lens * vec3(1.9,1.28,.69);
        #include <opaque_fragment>
      `)
  }
  return mat
}

export function nimitzWalk(
  scene: T.Scene, map: Terrain, way: number, stations: number[], half: number,
  deck: Position, face: DeckPanels['face'], base: T.MeshBasicMaterial,
) {
  const west = way === 23798206
  const length = stations.at(-1)!
  const lamps = west ? [11.06, 53.79, 95.19] : [8.99, 52.47, 93.19]
  // Return to grade at the existing shoulder rails. Stop before the
  // diverging ramps, which have a narrower cross section than the decks.
  const first = west ? -32 : -44, last = length + (west ? 14 : 11)
  function curb(d: number) {
    // Leave a small reveal at the skewed asphalt joint.
    if (d < 0) return half + (west ? .014 : -.009) * d + Math.min(.035, -d * .03)
    return half + Math.max(0, d - length) * (west ? .018 : .058)
  }
  const walk: Position = (d, u, h) => {
    const offset = curb(d) + u
    if (d >= 0 && d <= length) return deck(d, offset, h)
    const end = d < 0 ? 0 : length
    const [x, , z] = deck(end, offset, 0)
    const [a, y, b] = deck(end, half, 0)
    const [c, , e] = deck(end, half + 1, 0)
    const X = x + (e - b) * (d - end), Z = z - (c - a) * (d - end)
    const t = Math.min(1, Math.abs(d - end) / 3)
    return [X, y + t * (map.height(X, Z) - y) + h, Z]
  }
  const outer: Position = (d, u, h) => walk(d, u + 1.66, h)
  const runs = [first, 0, length, last]
  for (let j = 1; j < runs.length; j++) {
    const start = runs[j - 1], end = runs[j]
    const n = Math.ceil((end - start) / 1.8)
    for (let i = 0; i < n; i++) {
      const a = start + (end - start) * i / n, b = start + (end - start) * (i + 1) / n
      const lift = (d: number) => .026 + .16 * Math.min(1, (d - first) / 4, (last - d) / 3)
      const slab = (d: number, u: number, h = 0) => walk(d, u, lift(d) + h)
      face(walk(a, 0, -.26), walk(b, 0, -.26), slab(b, .03, -.03), slab(a, .03, -.03), 0x847987)
      face(slab(a, .03, -.03), slab(b, .03, -.03), slab(b, .07), slab(a, .07), 0xf3dcc5)
      face(slab(a, .07), slab(b, .07), slab(b, .24), slab(a, .24), 0xead4bc)
      face(slab(a, .24), slab(b, .24), slab(b, 1.81), slab(a, 1.81), i % 3 ? 0xb3a8a6 : 0xb9aeaa)
      face(slab(a, 1.81), slab(b, 1.81), walk(b, 1.81, -.43), walk(a, 1.81, -.43), 0x8b7f88)
      face(walk(a, .38, -.43), walk(a, 1.81, -.43), walk(b, 1.81, -.43), walk(b, .38, -.43), 0x413e50)
      face(slab(a, .24, .005), slab(a + .031, .24, .005), slab(a + .031, 1.51, .005), slab(a, 1.51, .005), 0x746774)
    }
  }

  for (const d of [first, last])
    face(walk(d, 0, -.26), walk(d, .07, .026), walk(d, 1.81, .026), walk(d, 1.81, -.43), 0x827687)
  for (const d of [0, length]) {
    face(outer(d,-.2,.18),outer(d,-.135,.49),outer(d,.15,.49),outer(d,.15,.18),0x817682)
    face(outer(d,-.135,.49),outer(d,-.107,1.35),outer(d,.15,1.35),outer(d,.15,.49),0xb0a299)
  }

  // Swept, four-sided bars. Each section is [lateral offset, height].
  function bar(a: number, b: number, start: Section, end: Section, size: number, tint: number) {
    const r = size / 2, post = a === b
    const du = end[0] - start[0], dh = end[1] - start[1]
    const span = post ? Math.hypot(du, dh) : 1
    const corners = (d: number, [u, h]: Section) =>
      [[-r,-r],[-r,r],[r,r],[r,-r]].map(([s,t]) => outer(d + (post ? s : 0), u + (post ? t * dh / span : t), h + (post ? -t * du / span : s)))
    const l = corners(a, start), k = corners(b, end)
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      face(l[i], k[i], k[j], l[j], i === 1 ? 0xe6d8c8 : i === 3 ? 0x514c62 : tint)
    }
  }
  for (let j = 1; j < stations.length; j++) {
    const a = stations[j - 1], b = stations[j]
    const band = (u: number, v: number, h: number, k: number, color: number) =>
      face(outer(a, u, h), outer(a, v, k), outer(b, v, k), outer(b, u, h), color)
    band(-.2, -.135, .183, .49, 0x726976)
    band(-.135, -.107, .49, 1.27, 0xb2a7a3)
    band(-.107, -.107, 1.27, 1.35, 0xd0c0ac)
    band(-.107, .15, 1.35, 1.35, 0xf1d6b7)
    band(.15, .15, 1.35, .18, 0x907d82)
    for (const [u,h] of [[-.235,1.04], [0,1.4], [-.74,3.01]])
      bar(a, b, [u,h], [u,h], .061, 0x928e97)
  }
  for (let i = 0; i <= 32; i++) {
    const d = length * i / 32
    for (let j = 1; j < screen.length; j++) bar(d, d, screen[j - 1], screen[j], .061, 0x696578)
    if (i % 2 === 0)
      face(outer(d-.052,-.1,.9),outer(d+.052,-.1,.9),outer(d+.052,-.24,1.04),outer(d-.052,-.24,1.04),0x534f61)
  }
  const mesh = net(stations, outer)
  mesh.name = 'Nimitz screen ' + way
  scene.add(mesh)

  for (const d of lamps) {
    const mast: Section[] = [[.16, .16], [.16, 8.3], [.03, 8.86], [-.32, 9.33], [-.88, 9.65], [-1.69, 9.86], [-2.42, 9.98]]
    for (let j = 1; j < mast.length; j++)
      bar(d, d, mast[j-1], mast[j], j === 1 ? .168 : .105, 0x908d98)
    bar(d, d, [.16, 0], [.16, 1.36], .38, 0xb4a6a3)
    const lamp = (u: number, h: number, r: number) => outer(d + r, u, h)
    for (const r of [-.21, .21]) {
      face(lamp(-2.29,9.88,r),lamp(-3.26,9.88,r),lamp(-3.16,9.78,r),lamp(-2.36,9.78,r),0xffebc3)
      face(lamp(-2.29,9.88,r),lamp(-3.26,9.88,r),lamp(-3.14,10.06,r),lamp(-2.4,10.11,r),0x767487)
    }
    face(lamp(-2.36,9.78,-.21),lamp(-3.16,9.78,-.21),lamp(-3.16,9.78,.21),lamp(-2.36,9.78,.21),0xffebc3)
    face(lamp(-2.4,10.11,-.21),lamp(-3.14,10.06,-.21),lamp(-3.14,10.06,.21),lamp(-2.4,10.11,.21),0xb5a69f)
  }
  return finish(base, deck, length, half, lamps)
}
