// Coaches use +Z forward and +X to the left. Dimensions are metres over rail.
// All lettering and glass share one atlas. Moving plug doors are vertex groups
// so a whole consist needs only one batch per model and material pass.
import * as T from 'three'

type P = [number, number, number]
type Rect = [number, number, number, number]
const logo: Rect = [8, 10, 228, 214],
  route: Rect = [1030, 258, 500, 86]
const vta: Rect = [250, 8, 280, 128],
  up: Rect = [540, 8, 470, 84]
const noseBadge: Rect = [16, 856, 142, 154]
const unit: Rect = [2568, 258, 151, 40],
  flag: Rect = [540, 100, 180, 106]
const white = '#f9fbff',
  silver = '#c8d0d8',
  blue = '#008cde',
  ink = '#182133',
  tire = '#282934'

function graphics() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1024
  const c = canvas.getContext('2d')!
  c.fillStyle = '#fff'
  c.fillRect(0, 0, 1024, 1024)
  // Overlapping lower-case b and a with the high BART wordmark.
  c.fillStyle = 'black'
  c.font = 'bold 30px Arial'
  c.fillText('B A R T', 82, 48)
  c.lineWidth = 32
  for (const [x, d, color] of [
    [83, -1, '#11151c'],
    [161, 1, '#018dd7'],
  ] as const) {
    c.strokeStyle = color
    c.beginPath()
    c.arc(x, 133, 46, 0, Math.PI * 2)
    c.stroke()
    c.beginPath()
    c.moveTo(x + d * 46, d < 0 ? 25 : 72)
    c.lineTo(x + d * 46, d < 0 ? 135 : 195)
    c.stroke()
  }
  c.fillStyle = '#005d9f'
  c.font = 'italic bold 118px Arial'
  c.fillText('VTA', 260, 112)
  c.fillStyle = '#f2b22a'
  c.fillRect(530, 0, 494, 96)
  c.fillStyle = '#a72f22'
  c.font = 'bold 55px Arial'
  c.fillText('UNION PACIFIC', 547, 70, 449)
  c.fillStyle = '#be2e3b'
  for (let i = 0; i < 7; i++) c.fillRect(540, 100 + i * 16, 180, 8)
  c.fillStyle = '#1a3971'
  c.fillRect(540, 100, 84, 56)
  c.fillStyle = '#fff'
  for (let j = 0; j < 5; j++) for (let i = 0; i < 7; i++) c.fillRect(545 + i * 11, 105 + j * 10, 4, 4)
  c.fillStyle = '#f2b22a'
  c.fillRect(0, 845, 180, 179)
  c.save()
  c.beginPath()
  c.moveTo(24, 863)
  c.lineTo(149, 863)
  c.bezierCurveTo(138, 933, 177, 961, 86, 1005)
  c.bezierCurveTo(-5, 961, 35, 933, 24, 863)
  c.clip()
  c.fillStyle = 'white'
  c.fillRect(0, 847, 160, 171)
  c.fillStyle = '#bc3230'
  for (let j = 0; j < 6; j++) c.fillRect(29 + j * 21, 926, 11, 94)
  c.fillStyle = '#174773'
  c.fillRect(0, 854, 160, 74)
  c.fillStyle = 'white'
  c.font = 'bold 24px Arial'
  c.textAlign = 'center'
  c.fillText('UNION', 86, 892)
  c.fillText('PACIFIC', 86, 917)
  c.restore()
  for (const [i, destination] of [
    'Berryessa',
    'Richmond',
    'Daly City',
    'Berryessa',
    'Alum Rock',
    'Mountain View',
  ].entries()) {
    const y = 254 + i * 96
    c.fillStyle = '#0b101b'
    c.fillRect(0, y, 512, 95)
    c.fillStyle = i === 0 || i === 2 ? '#00dc65' : '#ff8225'
    c.fillRect(15, y + 14, 65, 65)
    c.fillStyle = '#ffb339'
    c.font = 'bold 75px Arial'
    c.fillText(destination, 97, y + 71, 390)
    c.fillStyle = '#29130065'
    for (let j = 0; j < 95; j += 4) c.fillRect(0, y + j, 512, 1)
    for (let j = 0; j < 510; j += 4) c.fillRect(j, y, 1, 95)
  }
  c.font = 'bold 36px Arial'
  for (let i = 0; i < 12; i++) {
    c.fillStyle = ink
    c.fillText(
      String(
        (i % 6 === 0 || i % 6 === 5 ? 3000 : 4000) + [106, 55, 32, 29, 37, 118, 19, 128, 86, 87, 61, 20][i],
      ) + (i % 2 ? 'Y' : 'X'),
      525,
      291 + 48 * i,
    )
  }
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}
export function trainFinish() {
  const surface = new T.ShaderMaterial({
    uniforms: { ...T.UniformsUtils.clone(T.UniformsLib.fog), atlas: { value: graphics() } },
    side: T.DoubleSide,
    fog: true,
    vertexShader: `
      #include <fog_pars_vertex>
      attribute vec4 paint;
      attribute vec4 state;
      attribute float leaf;
      varying vec4 tint;
      varying vec2 tex;
      varying vec3 n, eye;
      void main() {
        vec3 p = position;
        if(leaf != 0. && position.x * state.x > 0.){
          p.z += leaf * max(0.,(abs(state.x)-.12)/.88);
          p.x += sign(p.x) * .062 * min(1.,abs(state.x)/.12);
        }
        tint=paint;
        tex=uv;
        if(tex.x>2.) {tex.x-=2.; tex.y-=state.z*48./1024.;}
        else if(tex.x>1.) {tex.x-=1.; tex.y-=state.y*96./1024.;}
        if(paint.a==2.) tint=state.w>0. ? vec4(1.,.02,.014,1.) : vec4(1.,.95,.78,1.);
        vec4 world=instanceMatrix*vec4(p,1.);
        n=mat3(instanceMatrix)*normal;
        eye=cameraPosition-world.xyz;
        vec4 mvPosition=viewMatrix*world;
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      #include <fog_pars_fragment>
      #include <common>
      uniform sampler2D atlas;
      varying vec4 tint;
      varying vec2 tex;
      varying vec3 n,eye;
      void main(){
        vec3 N=normalize(n), V=normalize(eye);
        N=faceforward(N,-V,N);
        vec3 light=normalize(vec3(.9,.6,-.2));
        float sun=max(0.,dot(N,light));
        vec3 base=tint.rgb*texture2D(atlas,tex).rgb;
        vec3 rgb=base*mix(vec3(.23,.21,.35),vec3(.92,.86,.88),N.y*.5+.5);
        rgb+=base*vec3(.56,.42,.32)*sun;
        vec3 R=reflect(-V,N);
        float gleam=pow(max(dot(R,light),0.),22.);
        rgb+=vec3(.32,.25,.21)*gleam;
        if(tint.a<0.){
          float sky=smoothstep(-.13,.45,R.y);
          rgb=mix(vec3(.021,.043,.09),vec3(.52,.32,.22),sky)+gleam*.55;
          gl_FragColor=vec4(rgb,.38+.42*pow(1.-abs(dot(N,V)),2.));
        }else gl_FragColor=vec4(mix(rgb,base,tint.a),1.);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  })
  const glass = surface.clone()
  glass.uniforms.atlas = surface.uniforms.atlas
  glass.transparent = true
  glass.forceSinglePass = true
  glass.depthWrite = false
  return [surface, glass]
}

const colors = new Map<string, T.Color>()
class Body {
  xyz: number[] = []
  colors: number[] = []
  uv: number[] = []
  leaf: number[] = []
  solid: number[] = []
  glass: number[] = []
  slide = 0
  // Vertices in reading order, lower left to upper left, then across.
  panel(a: P, b: P, c: P, d: P, color: string, light = 0, im?: Rect) {
    const i = this.xyz.length / 3
    this.xyz.push(...a, ...b, ...c, ...d)
    if (!colors.has(color)) colors.set(color, new T.Color(color))
    const { r, g, b: blue } = colors.get(color)!
    for (let j = 0; j < 4; j++) this.colors.push(r, g, blue, light)
    this.leaf.push(this.slide, this.slide, this.slide, this.slide)
    if (im) {
      const x = im[0] / 1024,
        y = 1 - im[1] / 1024,
        u = x + im[2] / 1024,
        v = y - im[3] / 1024
      this.uv.push(x, v, x, y, u, y, u, v)
    } else for (let j = 0; j < 4; j++) this.uv.push(0.91, 0.77)
    ;(light < 0 ? this.glass : this.solid).push(i, i + 1, i + 2, i, i + 2, i + 3)
  }
  side(x: number, y: number, z: number, h: number, d: number, color: string, light = 0, im?: Rect) {
    const l = z + (Math.sign(x) * d) / 2,
      r = 2 * z - l,
      b = y - h / 2,
      t = y + h / 2
    this.panel([x, b, l], [x, t, l], [x, t, r], [x, b, r], color, light, im)
  }
  box(x: number, y: number, z: number, w: number, h: number, d: number, color: string, light = 0) {
    const l = x - w / 2,
      r = x + w / 2,
      b = y - h / 2,
      t = y + h / 2,
      a = z - d / 2,
      f = z + d / 2
    for (const k of [a, f]) this.panel([l, b, k], [l, t, k], [r, t, k], [r, b, k], color, light)
    for (const k of [b, t]) this.panel([l, k, a], [l, k, f], [r, k, f], [r, k, a], color, light)
    for (const k of [l, r]) this.side(k, y, z, h, d, color, light)
  }
  wheel(x: number, y: number, z: number, r: number, w: number, color: string) {
    const p = (i: number, j: number): P => [
      x + (j * w) / 2,
      y + r * Math.cos((i * Math.PI) / 8),
      z + r * Math.sin((i * Math.PI) / 8),
    ]
    for (let i = 0; i < 16; i++) {
      this.panel(p(i, -1), p(i + 1, -1), p(i + 1, 1), p(i, 1), color)
      const side = Math.sign(x)
      this.panel([x + (side * w) / 2, y, z], p(i, side), p(i + 1, side), [x + (side * w) / 2, y, z], color)
    }
  }
  build() {
    const g = new T.BufferGeometry()
    for (const [name, data, size] of [
      ['position', this.xyz, 3],
      ['paint', this.colors, 4],
      ['uv', this.uv, 2],
      ['leaf', this.leaf, 1],
    ] as const)
      g.setAttribute(name, new T.Float32BufferAttribute(data, size))
    g.setIndex([...this.solid, ...this.glass])
    g.addGroup(0, this.solid.length, 0)
    if (this.glass.length) g.addGroup(this.solid.length, this.glass.length, 1)
    g.computeVertexNormals()
    return g
  }
}

export function truck(gauge: number, r: number, spacing: number) {
  const m = new Body()
  m.box(0, r + 0.14, 0, gauge + 0.07, 0.32, 2 * spacing, tire)
  for (const sign of [-1, 1]) {
    const x = (sign * gauge) / 2
    m.box(x * 1.22, r + 0.03, 0, 0.17, 0.23, spacing * 2 + 0.42, '#3e4550')
    for (const z of [-spacing, spacing]) {
      m.wheel(x, r, z, r, 0.132, '#515461')
      m.wheel(x + sign * 0.075, r, z, r * 0.85, 0.027, tire)
      m.box(x * 1.27, r, z, 0.19, 0.21, 0.31, '#717582')
    }
    for (const z of [-0.35, 0.35]) m.box(x * 1.23, r + 0.18, z, 0.26, 0.25, 0.26, '#5d6470')
  }
  return m.build()
}

// Rounded cab from horizontal sections. The centre of the nose projects
// beyond the corners. The windshield leans back under the destination box.
function cab(m: Body, end: number, w: number, bart: boolean) {
  const rows = [
    [0.51, -0.13, 0.78],
    [0.72, 0.02, 0.87],
    [0.98, 0.09, 0.95],
    [1.38, 0.12, 0.98],
    [1.55, 0.12, 1],
    [1.61, 0.12, 1],
    [2.75, -0.09, 0.97],
    [2.99, -0.16, 0.94],
    [3.1, -0.25, 0.9],
    [3.2, -0.48, 0.77],
  ]
  const pt = (i: number, t: number): P => [w * t * rows[i][2], rows[i][0], end + rows[i][1] - 0.26 * t * t]
  const palette = bart
    ? [tire, blue, white, white, blue, '#17293b', '#101626', white, silver]
    : ['#075d91', '#188fbd', white, white, '#60c8cd', '#101d30', '#101626', '#101626', white]
  for (let i = 0; i + 1 < rows.length; i++) {
    for (let j = -6; j < 6; j++)
      m.panel(pt(i, j / 6), pt(i + 1, j / 6), pt(i + 1, (j + 1) / 6), pt(i, (j + 1) / 6), palette[i])
    for (const s of [-1, 1])
      m.panel(
        pt(i, s),
        pt(i + 1, s),
        [s * w, rows[i + 1][0], end - 1],
        [s * w, rows[i][0], end - 1],
        i === 5 ? ink : i < 2 ? palette[i] : white,
      )
  }
  const front = (
    x: number,
    y: number,
    h: number,
    w: number,
    z: number,
    color: string,
    lit = 0,
    im?: Rect,
    dz = 0,
  ) => {
    m.panel(
      [x - w / 2, y - h / 2, z],
      [x - w / 2, y + h / 2, z + dz],
      [x + w / 2, y + h / 2, z + dz],
      [x + w / 2, y - h / 2, z],
      color,
      lit,
      im,
    )
  }
  // Sleeved LED boards follow the windshield rake with a recessed black edge.
  front(0, 2.83, 0.294, 1.78, end - 0.019, ink, 0, undefined, -0.075)
  front(0, 2.83, 0.252, 1.66, end - 0.02, white, 1, route, -0.064)
  front(0, 1.252, bart ? 0.493 : 0.295, bart ? 0.53 : 0.661, end + 0.129, white, 0.72, bart ? logo : vta)
  for (const s of [-1, 1]) {
    const lamp = (a: number, b: number, h: number, col: string, lit: number, pad: number) => {
      const p = (r: number, dy: number): P => [s * w * r, 1.214 + dy, end + 0.12 - 0.27 * r * r + pad]
      m.panel(p(a, -h), p(a, h), p(b, h), p(b, -h), col, lit)
    }
    lamp(0.495, 0.858, 0.144, ink, 0, 0.023)
    for (const x of [0.578, 0.679, 0.78]) lamp(x - 0.04, x + 0.04, 0.064, white, 2, 0.033)
    // Glazing mullions, inset gasket and twin windshield blades.
    front(0.86 * s, 2.145, 1.13, 0.037, end + 0.09, ink, 0, undefined, -0.21)
    m.panel(
      [s * 0.97, 1.65, end + 0.13],
      [s * 0.97, 1.68, end + 0.13],
      [s * 0.22, 2.15, end + 0.05],
      [s * 0.22, 2.12, end + 0.05],
      ink,
    )
    m.panel(
      [s * 0.88, 1.79, end + 0.109],
      [s * 0.85, 1.81, end + 0.109],
      [s * 0.12, 2.12, end + 0.058],
      [s * 0.14, 2.08, end + 0.058],
      ink,
    )
  }
  m.box(0, 0.65, end, 0.49, 0.31, 0.56, '#333542')
  m.box(0, 0.665, end + 0.28, 0.3, 0.185, 0.07, '#61636a')
  m.box(0, 2.18, end - 0.96, w * 2, 1.95, 0.13, '#455066')
  for (let j = -6; j < 6; j++) {
    const a = pt(9, j / 6),
      b = pt(9, (j + 1) / 6)
    m.panel(a, b, [b[0] / 0.77, 3.2, end - 1], [a[0] / 0.77, 3.2, end - 1], silver)
  }
}

function doors(m: Body, x: number, z: number, bottom: number, half: number) {
  const s = Math.sign(x)
  for (const d of [-1, 1]) {
    m.slide = d * half
    const at = z + d * half * 0.5
    const panel = (y: number, height: number, width: number, col: string, dx = 0.021, light = 0) =>
      m.side(x + s * dx, y, at, height, width, col, light)
    panel((1.733 + bottom) / 2, 1.733 - bottom, half, blue)
    panel(2.805, 0.37, half, blue)
    panel(1.77, 0.11, half - 0.125, ink, 0.025)
    panel(2.62, 0.11, half - 0.125, ink, 0.025)
    for (const edge of [-1, 1]) {
      m.box(
        x,
        1.987 + (bottom - 0.99) / 2,
        at + edge * (half / 2 - 0.057),
        0.04,
        2.0 - (bottom - 0.99),
        0.114,
        blue,
      )
      m.side(x + s * 0.024, 2.19, at + edge * (half / 2 - 0.124), 0.94, 0.025, ink)
    }
    panel(2.182, 0.789, half - 0.21, ink, 0.018, -1)
    m.side(x + s * 0.027, (2.99 + bottom) / 2, z + d * 0.015, 2.99 - bottom, 0.03, ink)
    panel(bottom + 0.059, 0.1, half, '#778195', 0.024)
    panel(2.791, 0.055, 0.31, '#afdef3', 0.024)
    m.slide = 0
  }
  m.side(x + s * 0.019, 3.017, z, 0.048, 0.31, '#ff533b', 0.93)
  m.box(x - s * 0.061, bottom + 0.008, z, 0.18, 0.022, half * 2, '#fbcb51', 0.5)
}

export function coach(endCab: boolean, bart = true) {
  const m = new Body(),
    w = bart ? 1.6 : 1.321,
    floor = bart ? 0.99 : 0.355
  const end = bart ? 10.29 : 5.81,
    front = endCab ? end - 0.79 : end,
    back = -end
  const doorSpots = bart ? [-7.08, 0, 7.08] : [-4.2, 1.41]
  const half = bart ? 0.7 : 0.64
  m.box(0, floor - 0.092, (front + back) / 2, w * 2 - 0.11, 0.185, front - back, '#7a8490')
  m.box(0, 0.588, 0, 2.39, 0.41, bart ? 11.4 : 3.9, tire)
  if (bart) for (const z of [-4.35, -1.68, 1.23, 4.11]) m.box(0, 0.62, z, 2.72, 0.435, 2.45, '#4b515d')
  m.box(0, 3.033, (front + back) / 2, 2 * w, 0.13, front - back, '#f5e3c9', 0.6)
  m.box(0, 3.151, (front + back) / 2, 2 * w - 0.35, 0.095, front - back, silver)
  for (const z of [-1, 1]) {
    m.box(0, 3.203, z * end * 0.47, bart ? 1.35 : 1.88, bart ? 0.023 : 0.25, 2.58, '#acb6c1')
    for (let i = -5; i <= 5; i++)
      m.box(0, bart ? 3.22 : 3.331, z * end * 0.47 + i * 0.174, 1.11, 0.008, 0.066, '#707b89')
  }
  for (const s of [-1, 1]) {
    const x = w * s,
      body = bart ? silver : white
    const roof = front
    m.panel([x, 3.07, back], [x, 3.07, roof], [x * 0.88, 3.198, roof], [x * 0.88, 3.198, back], '#b2bbc7')
    m.box(x * 0.82, 3.205, (front + back) / 2, 0.033, 0.021, front - back - 0.2, '#8692a0')
    m.box(x * 0.97, 2.963, (front + back) / 2, 0.12, 0.025, front - back - 0.35, '#ffe6b6', 1)
    m.box(x * 0.72, 2.951, (front + back) / 2, 0.076, 0.03, front - back - 0.37, '#fff3cf', 1)
    for (const z of doorSpots) doors(m, x, z, floor, half)
    const stops = [back - half, ...doorSpots, front + half]
    for (let i = 0; i < stops.length - 1; i++) {
      const a = stops[i] + half,
        b = stops[i + 1] - half,
        mid = (a + b) / 2,
        len = b - a
      m.box(x - s * 0.042, (floor + 1.67) / 2, mid, 0.081, 1.69 - floor, len, body)
      m.box(x - s * 0.042, 2.825, mid, 0.081, 0.361, len, body)
      m.side(x + s * 0.005, 1.436, mid, 0.242, len, blue)
      m.side(x + s * 0.006, 1.281, mid, 0.039, len, '#004b92')
      m.side(x + s * 0.006, 1.6, mid, 0.027, len, '#65c8f2')
      m.side(x + s * 0.007, 2.975, mid, 0.041, len, '#556272')
      if (!bart) {
        m.side(x + s * 0.007, 0.7, mid, 0.48, len, '#045e97')
        m.side(x + s * 0.007, 0.984, mid, 0.066, len, '#37bdd2')
      }
      const count = Math.max(1, Math.round(len / 1.85))
      for (let j = 0; j < count; j++) {
        const z = a + ((j + 0.5) * len) / count,
          d = len / count
        for (const sign of [-1, 1]) {
          m.box(x - s * 0.041, 2.15, z + sign * (d / 2 - 0.07), 0.077, 1.01, 0.14, body)
          m.side(x + s * 0.003, 2.15, z + sign * (d / 2 - 0.166), 0.991, 0.057, ink)
          m.side(x + s * 0.003, 2.15 + sign * 0.471, z, 0.056, d - 0.274, ink)
        }
        m.side(x, 2.15, z, 0.937, d - 0.31, ink, -1)
        m.box(s * (w - 0.373), 1.369, z, 0.58, 0.098, d - 0.12, '#305377', 0.38)
        m.box(s * (w - 0.12), 1.49, z, 0.122, 0.461, d - 0.12, i === 1 ? '#a9cf45' : '#1682b4', 0.43)
        m.box(s * (w - 0.681), 1.93, z - d * 0.475, 0.028, 1.96, 0.028, '#ccccbd', 0.46)
        if ((j + i) % 2 === 0) {
          const height = (i % 3) * 0.034
          const shirt = ['#353a54', '#7c5363', '#2b5968', '#703b42'][(j + 2 * i + (s + 1) / 2) % 4]
          const skin = ['#836151', '#b5836b', '#926450'][(i + (s + 1) / 2) % 3]
          m.box(s * (w - 0.354), 1.68 + height, z, 0.258, 0.52, 0.397, shirt, 0.25)
          m.box(s * (w - 0.354), 1.94 + height, z, 0.241, 0.113, 0.301, shirt, 0.27)
          m.box(s * (w - 0.392), 2.074 + height, z, 0.18, 0.206, 0.166, skin, 0.36)
          m.box(s * (w - 0.362), 2.157 + height, z, 0.2, 0.099, 0.182, '#2c2735')
          m.box(s * (w - 0.293), 2.084 + height, z, 0.079, 0.13, 0.184, '#2c2735')
        }
      }
      if (len > 4.25) m.side(x + s * 0.015, 2.806, mid, 0.265, 1.53, white, 1, route)
      if (bart && (i === 1 || i === 2)) m.side(x + s * 0.019, 1.375, mid, 0.528, 0.56, white, 0.48, logo)
      if (i === 0 || i === stops.length - 2) {
        m.side(x + s * 0.022, 1.17, mid, 0.182, 0.59, white, 0.5, bart ? unit : vta)
        m.side(x + s * 0.022, 2.818, mid, 0.225, 0.381, white, 0.43, flag)
      }
    }
  }
  for (const side of [-1, 1]) {
    if (side === 1 && endCab) {
      cab(m, end + 0.107, w, bart)
      continue
    }
    m.box(0, 1.921, side * end, 2 * w, 2.338, 0.099, silver)
    for (let k = 0; k < 3; k++)
      m.box(
        0,
        1.969,
        side * (end + 0.086 + k * 0.105),
        1.42 - k * 0.031,
        2.025,
        0.09,
        k % 2 ? tire : '#505568',
      )
    m.box(0, 0.693, side * (end + 0.188), 0.57, 0.24, 0.4, tire)
  }
  return m.build()
}

export function articulation(height: number) {
  const m = new Body()
  m.box(0, 1.864, 0, 2.4, 2.52, 3.45, '#535c69')
  m.box(0, 1.872, 0, 2.62, 2.527, 1.45, white)
  for (const s of [-1, 1]) {
    m.side(s * 1.315, 2.065, 0, 1.14, 1.32, ink)
    m.side(s * 1.321, 1.4, 0, 0.21, 1.44, blue)
    for (let i = 0; i < 6; i++) m.box(0, 1.82, s * (0.81 + i * 0.16), 2.52, 2.62, 0.066, tire)
    // Pantograph linkage with the contact strip on the overhead wire.
    const elbow = (height + 3.21) / 2
    const x = s * 0.42
    m.side(x, 3.256, 0, 0.13, 2.3, tire)
    for (const y of [3.27, height - 0.05])
      m.panel([x, y, -0.67], [x, y, -0.54], [x, elbow, 1.14], [x, elbow, 1.01], tire)
  }
  m.box(0, height - 0.034, -0.58, 1.94, 0.059, 0.135, '#48424a')
  return m.build()
}

// Milpitas yard stores covered auto racks. Alternating corrugated panels,
// safety stripes and retaining posts keep the long cars legible at distance.
export function autoRack(trim: string) {
  const m = new Body()
  m.box(0, 0.917, 0, 3.12, 0.29, 26.63, tire)
  m.box(0, 3.243, 0, 3.087, 4.36, 26.45, '#afb3b4')
  m.box(0, 5.48, 0, 2.528, 0.285, 26.4, '#d8d5ce')
  for (const s of [-1, 1]) {
    const x = 1.552 * s
    m.panel([x, 5.27, -13.25], [x, 5.27, 13.25], [1.15 * s, 5.642, 13.25], [1.15 * s, 5.642, -13.25], silver)
    for (let i = 0; i < 34; i++) m.side(x, 1.29 + i * 0.118, 0, 0.048, 26.2, i % 3 ? '#7c848d' : '#606573')
    for (const y of [1.06, 2.45, 3.87, 5.28]) m.box(x, y, 0, 0.1, 0.128, 26.62, trim)
    for (let j = -6; j <= 6; j++) {
      m.box(x, 3.16, j * 2.18, 0.119, 4.266, 0.142, trim)
      m.side(x * 1.035, 0.94, j * 2.18, 0.062, 0.5, '#ffce56', 0.53)
    }
    for (let j = 0; j < 9; j++) m.side(x * 1.047, 1.14 + j * 0.297, 12.768, 0.041, 0.552, tire)
    m.box(0, 3.17, s * 13.24, 0.119, 4.35, 0.13, tire)
    m.box(0, 0.86, s * 13.38, 0.38, 0.22, 0.462, '#4c4446')
  }
  return m.build()
}
export function locomotive() {
  const m = new Body()
  const gold = '#f2b22a',
    grey = '#555b66',
    red = '#bb3029'
  m.box(0, 0.848, 0, 2.78, 0.31, 18.25, tire)
  m.box(0, 1.206, 0, 3.08, 0.44, 18.06, grey)
  m.box(0, 0.56, 0, 2.63, 0.835, 5.36, '#343942')
  m.box(0, 2.76, -2.58, 1.974, 2.71, 11.63, gold)
  m.box(0, 4.196, -2.58, 2.02, 0.224, 11.66, grey)
  m.box(0, 4.054, -5.981, 2.736, 0.66, 4.14, grey)
  m.box(0, 2.787, 4.603, 2.982, 2.799, 3.55, gold)
  m.box(0, 4.223, 4.579, 3.11, 0.24, 3.91, grey)
  m.box(0, 2.091, 7.365, 1.949, 1.32, 1.935, gold)
  m.panel(
    [-0.336, 1.64, 8.34],
    [-0.336, 2.36, 8.34],
    [0.336, 2.36, 8.34],
    [0.336, 1.64, 8.34],
    white,
    0.23,
    noseBadge,
  )
  for (let i = 0; i < 2; i++) m.box(0, 2.44 + i * 0.147, 8.354, 0.128, 0.108, 0.061, '#ffe7bd', 0.81)
  m.box(0, 2.489, 8.923, 2.448, 0.043, 0.043, white)
  m.box(0, 1.911, 8.923, 2.448, 0.037, 0.037, white)
  for (let i = -2; i < 3; i++) m.box(i * 0.604, 1.932, 8.925, 0.046, 1.164, 0.046, white)
  for (const s of [-1, 1]) {
    m.box(1.546 * s, 1.387, 0, 0.079, 0.165, 18.09, red)
    m.box(s * 1.514, 2.433, -2.93, 0.049, 0.052, 11.97, '#d5d6dd')
    for (let i = 0; i < 13; i++) m.box(s * 1.516, 1.957, -8.76 + i * 0.966, 0.046, 0.99, 0.043, grey)
    m.side(s * 1.004, 2.885, -1.014, 1.144, 6.27, white, 0.18, up)
    m.side(s * 1.004, 1.901, -0.92, 0.517, 8.656, grey)
    m.side(s * 1.374, 4.04, -5.981, 0.545, 4.057, tire)
    for (let i = 0; i < 24; i++) m.side(s * 1.38, 4.04, -7.948 + i * 0.17, 0.543, 0.039, grey)
    m.side(s * 1.503, 3.589, 4.529, 0.878, 2.677, ink)
    m.side(s * 1.508, 3.58, 4.59, 0.881, 0.068, grey)
    m.side(s * 1.509, 2.56, 4.582, 0.825, 1.376, white, 0.24, flag)
    m.box(s * 0.742, 3.548, 6.398, 1.29, 0.891, 0.048, ink)
    m.box(s * 1.186, 1.81, 8.62, 0.237, 0.24, 0.115, '#f9ebbc', 0.51)
    m.box(s * 1.47, 1.95, 7.751, 0.06, 1.08, 0.06, white)
    m.box(0, 0.931, 9.108, 0.56, 0.321, 0.48, tire)
  }
  return m.build()
}
