// Upper Felter to Sierra, looking through the low southeast saddle.
// Visuals only. Keep the side track and its mouth clear of new scenery.
import * as T from 'three'
import type { Batches } from './batch'
import { STRIDE, type Terrain } from './map.ts'
import type { Habitat } from './sierraData'
import { bank, offsets, middle, distant } from './felterRidgeData.ts'

const cx = 9120,
  cy = 595,
  cz = 1824
const mix = T.MathUtils.lerp,
  smooth = T.MathUtils.smoothstep

function attach(batch: Batches, name: string, geo: T.BufferGeometry, mat: T.Material) {
  const mesh = new T.Mesh(geo, mat)
  mesh.name = name
  mesh.position.set(cx, cy, cz)
  mesh.userData.release = () => mat.dispose()
  batch.attach(mesh)
  return mesh
}

// One transparent draw behind the foreground. Preserve the measured elevation
// angles, using a representative range per band to interpolate parallax through
// the turn. Each profile fades into the unmodified sky at both ends.
function saddle(batch: Batches, day: boolean, night: boolean) {
  const pos: number[] = [],
    rgba: number[] = [],
    indices: number[] = []
  const strip = (
    trace: number[],
    r: number,
    low: number,
    high: number,
    color: string,
    a: number,
    b: number,
  ) => {
    const c = new T.Color(color)
    for (let i = 0; i < trace.length; ++i) {
      const angle = T.MathUtils.degToRad(105 + i / 2)
      const x = 9180 - cx + r * Math.sin(angle),
        z = 1912 - cz - r * Math.cos(angle)
      const y = 600 - cy + r * trace[i] * 0.0001
      const side = smooth(Math.min(i, trace.length - 1 - i), 0, 15)
      const k = pos.length / 3
      pos.push(x, y + low * r, z, x, y + high * r, z)
      rgba.push(c.r, c.g, c.b, a * side, c.r, c.g, c.b, b * side)
      if (i) indices.push(k - 2, k - 1, k, k, k - 1, k + 1)
    }
  }
  // A thin skyward veil above the distant terrain in daylight.
  if (day) strip(distant, 15000, 0, 0.074, '#f6e5c8', 0.44, 0)
  strip(distant, 15000, -0.063, 0, day ? '#a3b5c8' : night ? '#434761' : '#bb899b', 0.5, 0.98)
  strip(middle, 4200, -0.068, 0, day ? '#687c99' : night ? '#232744' : '#69577c', 0.52, 0.98)
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setAttribute('tint', new T.Float32BufferAttribute(rgba, 4))
  geo.setIndex(indices)
  const mat = new T.ShaderMaterial({
    side: T.DoubleSide,
    transparent: true,
    forceSinglePass: true,
    depthWrite: false,
    vertexShader: `
      attribute vec4 tint;
      varying vec4 shade;
      void main(){
        vec2 edge=min(cameraPosition.xz-vec2(9040.,1770.),vec2(9290.,2030.)-cameraPosition.xz);
        shade=vec4(tint.rgb,tint.a*smoothstep(0.,65.,min(edge.x,edge.y)));
        vec4 clip=projectionMatrix*modelViewMatrix*vec4(position,1.);
        // Only the background extends beyond the game's normal far plane.
        // Depth behind nearby slopes, ahead of the existing fog silhouettes.
        gl_Position=vec4(clip.xy,clip.w*.99996,clip.w);
      }`,
    fragmentShader: `
      varying vec4 shade;
      void main(){
        if(shade.a<=0.) discard;
        gl_FragColor=shade;
        #include <colorspace_fragment>
      }`,
  })
  attach(batch, 'Sierra saddle', geo, mat).renderOrder = -5
}

export function felterRidge(batch: Batches, map: Terrain, field: Habitat, key: number) {
  if (key !== 47 + 9 * STRIDE) return
  const day = !!field.uniforms.svDay.value
  const night = !day && new URLSearchParams(location.search).has('night')
  saddle(batch, day, night)

  const pos: number[] = [],
    colors: number[] = [],
    index: number[] = []
  let seed = 65652879
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const first = (10416 - field.sections[0].s) / 4
  // Average nearby normals to keep the profile spacing smooth. The outer sample rows
  // must remain in order when inside-bend normals converge.
  function frame(s: number) {
    const t = (s - 10416) / 4,
      i = first + Math.floor(t),
      f = t % 1
    const a = field.sections[i],
      b = field.sections[i + 1]
    const x = mix(a.x, b.x, f),
      z = mix(a.z, b.z, f)
    let nx = 0,
      nz = 0
    for (let j = -3; j <= 3; j++) {
      const u = field.sections[i + j],
        v = field.sections[i + j + 1]
      nx += mix(u.nx, v.nx, f)
      nz += mix(u.nz, v.nz, f)
    }
    const len = Math.hypot(nx, nz)
    return { x, z, nx: nx / len, nz: nz / len, half: mix(a.half, b.half, f) }
  }

  // Narrow, wind-combed clumps. Individual stalks start below the actual
  // supporting triangle and lean east. A few continue into pale oat heads.
  function tuft(x: number, y: number, z: number, h: number, straw: number) {
    const shade = 0.65 + rand() * 0.43
    for (let j = 0; j < 8; ++j) {
      const u = x - cx + (rand() - 0.5) * 0.32,
        v = z - cz + (rand() - 0.5) * 0.32
      const w = 0.012 + 0.025 * rand(),
        a = rand() * Math.PI
      const dx = Math.cos(a) * w,
        dz = Math.sin(a) * w
      const l = h * (0.48 + 0.63 * rand())
      const tx = u + l * (1.03 * rand() - 0.31),
        tz = v + l * (1.02 * rand() - 0.61)
      const top = y - cy + l,
        root = y - cy - 0.43
      const k = pos.length / 3,
        b = shade * (0.72 + rand() * 0.35)
      pos.push(u - dx, root, v - dz, u + dx, root, v + dz, tx, top, tz)
      colors.push(
        0.04,
        0.029,
        0.012,
        1,
        0.081,
        0.058,
        0.021,
        1,
        b * (0.36 + 0.42 * straw),
        b * (0.34 + 0.21 * straw),
        b * 0.14,
        1,
      )
      index.push(k, k + 1, k + 2)
      if (j === 0 && l > 0.32) {
        pos.push(tx, top, tz, tx + 0.045, top + 0.115, tz - 0.035, tx + 0.032, top + 0.018, tz + 0.008)
        colors.push(0.65, 0.4, 0.12, 1, 1, 0.84, 0.48, 1, 0.82, 0.64, 0.29, 1)
        index.push(k + 3, k + 4, k + 5)
      }
    }
  }

  // Restore the left cut where the graded game surface flattens the toe.
  // Keep the four perimeter edges buried. Heights at the unblended survey
  // grid are exact relative to the local road grade, with weathering between.
  const columns = [0.51, ...offsets, 13.5]
  const row = (columns.length - 1) * 3 + 1
  for (let s = 10416; s <= 10624; s++) {
    const { x, z, nx, nz, half } = frame(s)
    const grade = map.height(x - nx * (half - 0.6), z - nz * (half - 0.6))
    const i = Math.min(bank.length - 2, Math.floor((s - 10416) / 4))
    const t = (s - 10416) / 4 - i
    // Blend back early before the tight inside turn to keep the reverse sightline clear.
    const taper = smooth(s, 10416, 10424) * smooth(10624 - s, 0, 16)
    const heights = columns.map((d, k) => {
      if (!k || k === columns.length - 1) return map.height(x - nx * (half + d), z - nz * (half + d)) - 0.24
      return grade + 0.01 * mix(bank[i][k - 1], bank[i + 1][k - 1], t)
    })
    for (let j = 0; j < row; ++j) {
      const k = Math.min(columns.length - 2, Math.floor(j / 3)),
        f = j / 3 - k
      const d = mix(columns[k], columns[k + 1], f)
      const u = x - nx * (half + d),
        v = z - nz * (half + d)
      const cut = smooth(heights[4], grade + 1.1, grade + 4.1)
      const ripple = Math.sin(s * 0.41 + d * 0.7) * 0.069 + (rand() - 0.5) * 0.19
      const h = mix(heights[k], heights[k + 1], f) + (s % 4 || j % 3 ? ripple * cut : 0)
      const y = mix(map.height(u, v) - 0.28, h, taper)
      const id = pos.length / 3
      pos.push(u - cx, y - cy, v - cz)
      const lip = 6.2 + 1.12 * Math.sin(s * 0.21) + 0.64 * Math.sin(s * 0.68)
      const dry = mix(1, smooth(d, lip - 1, lip + 1), cut)
      const b = (0.84 + 0.22 * rand()) * (0.41 + 0.59 * smooth(d, 0.8, 2.8))
      colors.push(b * (0.45 + 0.11 * dry), b * (0.277 + 0.094 * dry), b * (0.169 - 0.048 * dry), 0)
      if (s > 10416 && j) index.push(id - row - 1, id - row, id, id - row - 1, id, id - 1)
    }
  }

  // Root the grass on interpolated bank faces. Gaps expose the steeper
  // middle section and leave a narrow strip of bare earth at the shoulder.
  const cutCount = index.length
  for (let i = 0; i < cutCount; i += 3) {
    const a = index[i],
      b = index[i + 1],
      c = index[i + 2]
    if (a % row < 3 || a % row >= 18 || rand() > 0.2) continue
    const height = (j: number) => (pos[a * 3 + j] + pos[b * 3 + j] + pos[c * 3 + j]) / 3
    const x = height(0) + cx,
      z = height(2) + cz,
      y = height(1) + cy
    if (y < map.height(x, z) - 0.05 || x > 9070 || (a % row < 14 && a % row > 4 && rand() > 0.09)) continue
    tuft(x, y, z, 0.21 + 0.34 * rand(), 0.61)
  }
  // The NAIP reference shows the canopy opening onto pale northeastern
  // grassland and darker pasture across the road past the junction.
  for (let s = 10420; s <= 10876; s += 2) {
    if (s >= 10632 && s < 10688) continue
    const { x, z, nx, nz, half } = frame(s)
    for (const side of [-1, 1]) {
      if (side < 0 && s < 10688) continue
      const density = 0.55 + 0.25 * Math.sin(0.13 * s + side) + 0.2 * Math.sin(0.33 * s)
      for (let k = 0; k < (s < 10632 ? 5 : 16); k++) {
        const d = 0.98 + Math.pow(rand(), 1.35) * 14,
          t = rand() * 2 - 1
        const u = x + nx * side * (half + d) + nz * t,
          v = z + nz * side * (half + d) - nx * t
        const land = field.at(u, v)
        if (rand() > density * (1 - land.trees) * (1 - land.soil) || map.closest(u, v).margin < 1.05) continue
        const h = (0.35 + 0.43 * rand()) * smooth(d, 0, 2.5)
        tuft(u, map.height(u, v), v, h, side < 0 ? 0.94 : 0.39)
      }
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setAttribute('pigment', new T.Float32BufferAttribute(colors, 4))
  geo.setIndex(index)
  // A small repeatable noise field for the cut. Mipmaps filter the grains
  // on oblique views along the shoulder and through the turn.
  const grit = new T.DataTexture(
    Uint8Array.from({ length: 128 * 128 }, () => 256 * rand()),
    128,
    128,
    T.RedFormat,
  )
  grit.wrapS = grit.wrapT = T.RepeatWrapping
  grit.magFilter = T.LinearFilter
  grit.minFilter = T.LinearMipmapLinearFilter
  grit.generateMipmaps = grit.needsUpdate = true
  const mat = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: {
      grit: { value: grit },
      sun: { value: day ? 1 : night ? -1 : 0 },
      shadows: field.uniforms.svShadows,
      origin: field.uniforms.svCenter,
    },
    vertexShader: `
      attribute vec4 pigment;
      varying vec4 tint;
      varying vec3 point;
      void main(){
        tint=pigment;
        point=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(point,1.);
      }`,
    fragmentShader: `
      varying vec4 tint;
      varying vec3 point;
      uniform sampler2D shadows,grit;
      uniform vec2 origin;
      uniform float sun;
      void main(){
        float d=distance(point,cameraPosition);
        vec2 sc=(point.xz-origin)/320.;
        float shade=texture2D(shadows,sc+.5).r*(1.-smoothstep(.31,.485,length(sc)));
        vec3 c=tint.rgb;
        if(tint.a<.5){
          vec3 n=normalize(cross(dFdx(point),dFdy(point)));
          float warm=max(0.,dot(n,vec3(.79,.53,-.32)));
          vec2 uv=vec2(dot(point.xz-vec2(9120.,1824.),vec2(.83,.56)),point.y-595.);
          float gritFine=texture2D(grit,uv*.52).r-.5;
          float gritMid=texture2D(grit,uv*vec2(.087,.142)).r-.5;
          float mottling=texture2D(grit,uv*vec2(.006,.014)).r;
          float runoff=texture2D(grit,uv*vec2(.04,.004)+.005*mottling).r;
          float roll=sin(uv.x*.52)+.51*sin(uv.x*1.67+uv.y*.69);
          float seam=sin(uv.y*7.3-uv.x*.49+roll*1.38+2.3*runoff+gritMid);
          float fissure=smoothstep(-.98,-.58,seam+gritFine*.45);
          c*=vec3(.63,.62,.67)+vec3(.47,.4,.27)*warm;
          c*=mix(vec3(.64,.61,.65),vec3(1.24,1.19,1.09),mottling);
          c*=.68+.17*fissure+.045*seam+.04*roll+.18*runoff+.4*gritFine+.31*gritMid;
          c+=vec3(.12,.089,.05)*smoothstep(.32,.52,gritFine+gritMid*.39);
        }
        c*=1.-.52*shade;
        vec3 air=vec3(.47,.50,.61);
        if(sun<.5){ c*=vec3(.64,.62,.78); air=vec3(.37,.22,.34); }
        if(sun<-.5){ c*=vec3(.37,.46,.66); air=vec3(.044,.054,.102); }
        gl_FragColor=vec4(mix(c,air,1.-exp(-.000006*d*d)),1.);
        #include <colorspace_fragment>
      }`,
  })
  mat.addEventListener('dispose', () => grit.dispose())
  attach(batch, 'Upper Felter cut and grass', geo, mat)
}
