import * as T from 'three'
import { sierraDescent } from './sierraDescent.ts'
import type { Batches } from './batch'
import { STRIDE, type Terrain } from './map.ts'

// Sierra Road, north side of the bend ~1 km west of the crest. The May
// 2022 waterline and the 2020 bare-earth shelf differ slightly. Keep the
// water flat, let the high bank mask the edges and leave physics alone.
// Geographic evidence and dates in ../../inputs/COVER.md.
const cx = 6464,
  cz = 2611,
  level = 524.63
const pond = [
  [6451, 2594.5],
  [6460, 2594.9],
  [6471.5, 2595.8],
  [6477, 2599.2],
  [6484.2, 2605.1],
  [6487.5, 2611.3],
  [6486.4, 2618.1],
  [6481.1, 2621.8],
  [6474.5, 2623.5],
  [6466.4, 2625.6],
  [6459, 2626.6],
  [6451, 2630.6],
  [6447.8, 2630.8],
  [6444.5, 2627],
  [6442.1, 2616.3],
  [6442.2, 2610.7],
  [6443.7, 2605.1],
  [6447.1, 2599.3],
]
const outline = new T.CatmullRomCurve3(
  pond.map(([x, z]) => new T.Vector3(x - cx, 0, z - cz)),
  true,
)
const rim = outline.getSpacedPoints(112).slice(0, -1)

// Bright field boundaries traced in the north-up 384 × 288 NAIP windows.
// Stop before obscured ends. Spacing and cross-sections are illustrative.
const fences = [
  {
    x: 4338.23,
    z: 3154.79,
    pixels: [
      [99, 105],
      [111, 111],
      [124, 118],
      [134, 123],
      [144, 128],
      [153, 132],
      [163, 134],
      [172, 132],
      [181, 128],
      [190, 123],
      [196, 116],
    ],
  },
  {
    x: 5871.51,
    z: 130.01,
    pixels: [
      [46, 182],
      [65, 167],
      [96, 143],
      [120, 123],
    ],
  },
].map(({ x, z, pixels }) => ({
  key: Math.floor(x / 192) + STRIDE * Math.floor(z / 192),
  path: pixels.map(([u, v]) => [x + (u - 192) * 0.625, z + (v - 144) * 0.625]),
}))

function fieldFence(batch: Batches, map: Terrain, path: number[][]) {
  let last: number[] | undefined
  for (let i = 1; i < path.length; i++) {
    const [u, v] = path[i - 1],
      dx = path[i][0] - u,
      dz = path[i][1] - v
    const spans = Math.ceil(Math.hypot(dx, dz) / 3.35)
    for (let j = i === 1 ? 0 : 1; j <= spans; j++) {
      const x = u + (dx * j) / spans,
        z = v + (dz * j) / spans,
        y = map.height(x, z)
      batch.shape('box', x, y + 0.48, z, 0.14, 1.36, 0.14, '#c8bc9e', Math.atan2(-dz, dx))
      if (last)
        for (const h of [0.47, 0.97]) {
          const [a, b, c] = last
          batch.beam([a, b + h, c], [x, y + h, z], 0.105, '#d3c9ad', 'box')
        }
      last = [x, y, z]
    }
  }
}

// Keep existing cover outside the pond, including the large tree group
// along the western embankment. Exclude generic grass from the wet margin.
export function clearFields(x: number, z: number, r = 0): boolean {
  if (Math.abs(x - cx) > 27 + r || Math.abs(z - cz) > 24 + r) return false
  let inside = false
  for (let i = 0, j = pond.length - 1; i < pond.length; j = i++) {
    const [a, b] = pond[j],
      [u, v] = pond[i]
    if (b > z !== v > z && x < a + ((z - b) * (u - a)) / (v - b)) inside = !inside
    const dx = u - a,
      dz = v - b
    const t = Math.min(1, Math.max(0, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz)))
    if ((x - a - dx * t) ** 2 + (z - b - dz * t) ** 2 < (r + 2.4) ** 2) return true
  }
  return inside
}

export function paintFields(ctx: CanvasRenderingContext2D, x: number, z: number, size: number) {
  if (x > cx + 30 || x + size < cx - 30 || z > cz + 26 || z + size < cz - 26) return
  ctx.save()
  ctx.translate(cx, cz)
  ctx.lineJoin = 'round'
  ctx.beginPath()
  for (const p of rim) ctx.lineTo(p.x, p.z)
  ctx.closePath()
  ctx.strokeStyle = 'rgba(76,81,54,.59)'
  ctx.lineWidth = 7.2
  ctx.stroke()
  ctx.strokeStyle = '#786345'
  ctx.lineWidth = 3.8
  ctx.stroke()
  ctx.strokeStyle = '#695636'
  ctx.lineWidth = 1.8
  ctx.stroke()
  // Only the steepest slivers of the pond bed rise through
  // the water plane. They read as damp, olive-brown silt.
  ctx.fillStyle = '#645936'
  ctx.fill()
  ctx.restore()
}

// Two small meshes in one visibility cell. No extra textures or frame
// updates. The smooth inner basin picks up a grazing reflection of the sky.
const water = new T.ShaderMaterial({
  side: T.DoubleSide,
  uniforms: T.UniformsUtils.clone(T.UniformsLib.fog),
  fog: true,
  vertexShader: `
    attribute float bank;
    varying float margin;
    varying vec3 wp;
    #include <fog_pars_vertex>
    void main() {
      margin=bank;
      vec4 world=modelMatrix*vec4(position,1.);
      wp=world.xyz;
      vec4 mvPosition=viewMatrix*world;
      gl_Position=projectionMatrix*mvPosition;
      #include <fog_vertex>
    }`,
  fragmentShader: `
    varying float margin;
    varying vec3 wp;
    #include <fog_pars_fragment>
    void main() {
      vec3 eye=normalize(cameraPosition-wp);
      vec2 p=wp.xz-vec2(6464.,2611.);
      float chop=sin(2.12*p.x+1.1*p.y+sin(p.x*.84-.53*p.y));
      float ripple=.71*sin(p.y*5.9+p.x*.81+1.75*sin(p.x*.81+p.y*.46)+chop)
                   +.42*sin(p.y*10.2-p.x*.68+sin(p.y*.9))+.35*chop;
      float graz=pow(1.-clamp(abs(eye.y)+.044*ripple,0.,1.),3.);
      float warm=smoothstep(-.55,.95,-eye.x);
      vec3 sky=mix(vec3(.29,.22,.32),vec3(.68,.35,.25),warm);
      float shore=smoothstep(.52,1.,margin+.013*ripple);
      vec3 pool=mix(vec3(.042,.085,.071),vec3(.109,.126,.053),shore);
      float shadow=smoothstep(14.,22.,-p.x+.35*p.y);
      pool=mix(pool,sky,graz*(.76-.47*shore)*(1.-shadow*.74));
      pool+=vec3(.182,.113,.074)*smoothstep(1.07,1.43,ripple)*graz;
      vec3 earth=mix(vec3(.079,.072,.046),vec3(.236,.178,.105),smoothstep(1.,1.92,margin));
      vec3 col=mix(pool,earth,smoothstep(.997,1.012,margin));
      gl_FragColor=vec4(col,1.);
      #include <colorspace_fragment>
      #include <fog_fragment>
    }`,
})
const reed = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })

export function sierraFields(batch: Batches, map: Terrain, key: number) {
  if (key === 30 + 13 * STRIDE) sierraDescent(batch, map)
  for (const fence of fences) if (fence.key === key) fieldFence(batch, map, fence.path)
  if (key !== Math.floor(cx / 192) + Math.floor(cz / 192) * STRIDE) return
  const pos = [0, 0, 0],
    bank = [0],
    index: number[] = []
  const blades: number[] = [],
    colors: number[] = []
  const attach = (geo: T.BufferGeometry, mat: T.Material) => {
    const mesh = new T.Mesh(geo, mat)
    mesh.position.set(cx, level, cz)
    batch.attach(mesh)
  }
  let seed = 11525
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const height = (u: number, v: number) => map.height(u + cx, v + cz) - level
  const count = rim.length
  for (let i = 0; i < count; i++) {
    const { x, z } = rim[i],
      k = 1 + 3 * i,
      next = 1 + 3 * ((i + 1) % count)
    const swell = 1 + 0.009 * Math.sin(i * 0.72) + 0.006 * Math.cos(i * 2.6)
    const a = x * swell,
      b = z * swell,
      scale = 1 + 1 / Math.hypot(a, b)
    const u = a * scale,
      v = b * scale
    // A narrow raised lip ties the horizontal pool to its sloping
    // surroundings. The last strip terminates below the terrain.
    pos.push(
      a,
      0,
      b,
      u,
      Math.max(0.035, height(u, v) + 0.025),
      v,
      a * 1.13,
      height(a * 1.13, b * 1.13) - 0.12,
      b * 1.13,
    )
    bank.push(1, 1.47, 2)
    index.push(
      0,
      next,
      k,
      k,
      next,
      next + 1,
      k,
      next + 1,
      k + 1,
      k + 1,
      next + 1,
      next + 2,
      k + 1,
      next + 2,
      k + 2,
    )

    // Broken, low clumps at the waterline, sparse on the open north bank.
    if (random() > (z < -9 ? 0.13 : x > 9 || x < -13 ? 0.75 : 0.39)) continue
    const stem = 0.22 + 0.49 * random()
    for (let j = 0; j < 13; j++) {
      const px = u + random() - 0.5,
        pz = v + random() - 0.5
      const y = Math.max(0, height(px, pz)),
        theta = random() * 2 * Math.PI
      const dx = Math.sin(theta),
        dz = Math.cos(theta),
        h = stem * (0.56 + 0.63 * random()),
        w = 0.032 + 0.044 * random()
      blades.push(
        px - dx * w,
        y - 0.18,
        pz - dz * w,
        px + dx * w,
        y - 0.18,
        pz + dz * w,
        px + dz * h * 0.52,
        y + h,
        pz - dx * h * 0.52,
      )
      const t = 0.54 + random() * 0.51
      colors.push(0.041, 0.035, 0.016, 0.036, 0.043, 0.021, 0.43 * t, 0.39 * t, 0.119 * t)
    }
  }
  const pondGeo = new T.BufferGeometry()
  pondGeo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  pondGeo.setAttribute('bank', new T.Float32BufferAttribute(bank, 1))
  pondGeo.setIndex(index)
  attach(pondGeo, water)
  const grasses = new T.BufferGeometry()
  grasses.setAttribute('position', new T.Float32BufferAttribute(blades, 3))
  grasses.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  attach(grasses, reed)
}
