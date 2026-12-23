import * as T from 'three'
import type { Batches } from './batch'
import type { Lot, Terrain } from './map'
import { shopArt } from './squareArt'

// X east / Z south. This survey frame follows the long axis of Barber Court.
export const yaw = 0.43
export const west = yaw - Math.PI / 2
export function site(u: number, v: number): [number, number] {
  return [-2955 + Math.cos(yaw) * u + Math.sin(yaw) * v, 1316 - Math.sin(yaw) * u + Math.cos(yaw) * v]
}
export const plaster = '#f4e7d4',
  coping = '#59474a',
  clay = '#ab5242',
  base = '#887774'
export const cap = '#fff1db',
  iron = '#383742',
  trim = '#c8b3a0'
const tile = '#815451'

// Project light onto the plaster in site metres. A single shader for the
// instanced walls and spandrels avoids per-tenant scene lights or extra passes.
function arcadeFinish() {
  const mat = new T.MeshLambertMaterial({ side: T.DoubleSide })
  mat.onBeforeCompile = (shader) => {
    const varying = 'varying vec3 barber;\n'
    shader.vertexShader =
      varying +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      vec3 site = (instanceMatrix*vec4(position,1.)).xyz - vec3(-2955.,7.69,1316.);
      barber.xz=mat2(.908966,.416871,-.416871,.908966)*site.xz;
      barber.y=site.y;
    `,
      )
    shader.fragmentShader =
      varying +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      vec3 p=barber;
      float grain=fract(52.982*fract(dot(floor(p*51.),vec3(.06711,.00584,.07181))));
      float grade=mix(.59,1.,smoothstep(.04,1.14,p.y));
      float eave=1.-.14*smoothstep(2.8,3.24,p.y)*(1.-smoothstep(3.25,3.54,p.y));
      outgoingLight*=grade*eave*(.971+.058*grain);
      #ifdef TONE_MAPPING
        float along=p.x>6.?p.z:p.x;
        float lamps=(.5+.5*cos(1.67*along))*exp(-abs(p.y-3.2)*1.22);
        float front=exp(-abs(p.y-4.5)*.79)*(.24+.2*max(0.,cos(along*.71)));
        float anchor=exp(-length((p-vec3(13.,6.86,122.4))*vec3(.6,.59,.096))) * (1.-smoothstep(7.26,7.65,p.y));
        float island=exp(-length((p-vec3(-87.,3.2,128.45))*vec3(.28,.36,.31)));
        outgoingLight+=diffuseColor.rgb*(vec3(1.,.63,.32)*(.67*lamps+front+.94*island)+vec3(.68,.38,.26)*anchor);
      #endif
      #include <opaque_fragment>
    `,
      )
  }
  return mat
}

export function squareModel(batch: Batches, map: Terrain) {
  const art = shopArt(batch)
  // The intrados is open all the way through. Scale a single unit spandrel
  // and a separate roof prism per bay within the city's existing cell batches.
  if (!batch.parts.has('squareArch')) {
    const mat = arcadeFinish()
    batch.parts.set('squareWall', { geo: batch.parts.get('box')!.geo, mat })
    const arch = new T.Shape()
    arch.moveTo(-0.5, 0)
    arch.quadraticCurveTo(0, 2, 0.5, 0)
    arch.lineTo(0.5, 1.06)
    arch.lineTo(-0.5, 1.06)
    arch.closePath()
    batch.parts.set('squareArch', {
      geo: new T.ExtrudeGeometry(arch, { depth: 1, bevelEnabled: false, curveSegments: 9 }),
      mat,
    })
    batch.parts.set('squareCone', { geo: new T.ConeGeometry(0.5, 1, 8).toNonIndexed(), mat })
    batch.parts.get('squareCone')!.geo.computeVertexNormals()
  }
  function frame(x: number, z: number, a: number, y = map.height(x, z)) {
    const c = Math.cos(a),
      s = Math.sin(a)
    const pos = (u: number, d: number): [number, number] => [x + c * u + s * d, z - s * u + c * d]
    const add = batch.frame(x, y, z, a)
    const box = (
      u: number,
      h: number,
      d: number,
      w: number,
      rise: number,
      depth: number,
      color: string,
      lit = false,
    ) => {
      if (lit) add('box', u, h, d, w, rise, depth, color, 0, true)
      else shape('squareWall', u, h, d, w, rise, depth, color)
    }
    const turn = (u: number, d: number, angle = 0) => frame(...pos(u, d), a + angle, y)
    const shape = (
      name: string,
      u: number,
      h: number,
      d: number,
      w: number,
      rise: number,
      depth: number,
      color: string,
    ) => {
      const [X, Z] = pos(u, d)
      batch.shape(name, X, y + h, Z, w, rise, depth, color, a)
    }
    function panel(
      cell: Parameters<typeof art.panel>[0],
      u: number,
      h: number,
      d: number,
      w: number,
      rise: number,
    ) {
      const [X, Z] = pos(u, d)
      art.panel(cell, X, y + h, Z, a, w, rise)
    }
    function rake(u: number, h: number, d: number, w: number, rise: number, thick: number, color: string) {
      for (const k of [-1, 1]) {
        const [X, Z] = pos(u + (k * w) / 2, d),
          [A, B] = pos(u, d)
        batch.beam([X, y + h, Z], [A, y + h + rise, B], thick, color, 'box')
      }
    }
    // Existing gable primitive has its ridge along X. Rotate into the depth.
    function gable(
      u: number,
      width: number,
      eave: number,
      peak: number,
      depth: number,
      face: number,
      color = plaster,
      start = 4.3,
    ) {
      const rise = peak - eave
      box(u, (start + eave) / 2, face - depth / 2, width, eave - start, depth, color)
      add('gable', u, eave, face - depth / 2, depth, rise, width, color, Math.PI / 2)
      add('gable', u, eave - 0.01, face - depth / 2, depth + 0.41, rise + 0.16, width + 0.55, tile, Math.PI / 2)
      // Open the front of the tile cap by projecting a second, shallow tympanum.
      add('gable', u, eave, face + 0.21, 0.15, rise, width, color, Math.PI / 2)
      box(u, eave - 0.08, face + 0.13, width + 0.36, 0.18, 0.43, cap)
      rake(u, eave - 0.02, face + 0.35, width + 0.54, rise + 0.16, 0.22, coping)
      rake(u, eave - 0.09, face + 0.33, width + 0.18, rise - 0.03, 0.13, cap)
    }
    function arch(u: number, w: number, bottom: number, rise: number, d: number, color = plaster) {
      shape('squareArch', u, bottom, d - 0.44, w, rise, 0.44, color)
    }
    function pier(u: number, d = 1.22, tall = false) {
      const w = tall ? 0.93 : 0.72,
        h = tall ? 4.14 : 3.25,
        skirt = tall ? 2.44 : 0.98
      box(u, h / 2, d, w, h, 0.73, plaster)
      box(u, 0.06, d, w + 0.13, 0.44, 0.85, base)
      box(u, (skirt + 0.26) / 2, d, w + 0.04, skirt - 0.26, 0.79, clay)
      box(u, skirt + 0.04, d, w + 0.1, 0.1, 0.86, cap)
      box(u, h - 0.14, d, w + 0.19, 0.23, 0.87, cap)
      // Narrow grout cuts visible on the return faces from a passing car.
      const n = tall ? 7 : 3
      for (let j = 1; j < n; j++) box(u, 0.26 + ((skirt - 0.26) * j) / n, d, w + 0.054, 0.022, 0.801, '#733a35')
      for (const k of [-1, 1])
        box(u + (k * w) / 6, (skirt + 0.26) / 2, d + 0.399, 0.018, skirt - 0.26, 0.012, '#77362e')
    }
    function walk(start: number, end: number, depth = 1.84) {
      const n = Math.ceil((end - start) / 3.25),
        pitch = (end - start) / n
      for (let i = 0; i < n; i++) {
        const u = start + (i + 0.5) * pitch
        const h = map.height(...pos(u, depth)) - y
        box(u, h - 0.14, depth / 2, pitch - 0.017, 0.49, depth, '#bfafa0')
        box(u, h + 0.04, depth, pitch - 0.012, 0.136, 0.08, '#a94f46')
      }
    }
    return { x, z, a, y, turn, box, pos, add, shape, panel, gable, arch, pier, walk, rake }
  }
  // Preserve every OSM setback. Deck, wall courses and grade shading share
  // one draw per footprint. NAIP RGB belongs on the horizontal surface only.
  const finish = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })
  function shell({ ring, rgb }: Lot) {
    const x = ring.reduce((r, p) => r + p[0], 0) / ring.length
    const z = ring.reduce((r, p) => r + p[1], 0) / ring.length
    const y = map.height(x, z)
    const pts = ring.map(([u, v]) => new T.Vector2(u - x, v - z))
    const verts: number[] = [],
      colors: number[] = []
    function vertex(i: number, h: number, color: T.Color) {
      const p = pts[i % pts.length]
      verts.push(p.x, h, p.y)
      colors.push(color.r, color.g, color.b)
    }
    for (const [lo, hi, bottom, top] of [
      [-1.2, 0.45, '#775953', '#b7917c'],
      [0.45, 3.78, '#d6b79b', '#e2c9af'],
      [3.78, 4.51, '#ccb29d', '#c4a995'],
      [4.51, 4.67, '#7e6b62', '#887468'],
    ] as const) {
      const a = new T.Color(bottom),
        b = new T.Color(top)
      for (let i = 0; i < pts.length; i++) {
        vertex(i, lo, a)
        vertex(i + 1, lo, a)
        vertex(i, hi, b)
        vertex(i + 1, lo, a)
        vertex(i + 1, hi, b)
        vertex(i, hi, b)
      }
    }
    const deck = new T.Color(rgb ?? 0xbabdc2)
    for (const t of T.ShapeUtils.triangulateShape(pts, [])) for (const i of t) vertex(i, 4.67, deck)
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(verts, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    geo.computeVertexNormals()
    const mesh = new T.Mesh(geo, finish)
    mesh.position.set(x, y, z)
    batch.attach(mesh)
  }
  return { frame, shell, finish: art.finish }
}
export type Face = ReturnType<ReturnType<typeof squareModel>['frame']>

// A low octagonal planter with three leaping koi, on the existing 1.86 m
// apron. Compress the fore-aft dimension to keep the market approach clear.
export function koiBasin(batch: Batches, f: Face) {
  type Pt = [number, number, number]
  const vertices: number[] = [],
    colors: number[] = []
  function tri(a: Pt, b: Pt, c: Pt, color: string) {
    const rgb = new T.Color(color)
    vertices.push(...a, ...b, ...c)
    for (let i = 0; i < 3; i++) colors.push(rgb.r, rgb.g, rgb.b)
  }
  function skin(lo: Pt[], hi: Pt[], color: string, fleck = false) {
    for (let j = 0; j < 8; j++) {
      const k = (j + 1) % 8
      tri(lo[j], hi[j], lo[k], fleck && j % 3 === 1 ? cap : color)
      tri(lo[k], hi[j], hi[k], color)
    }
  }
  const ring = (x: number, h: number, z: number, w: number, d: number): Pt[] =>
    Array.from({ length: 8 }, (_, j) => [
      x + Math.sin((j * Math.PI) / 4 + Math.PI / 8) * w,
      h,
      z + Math.cos((j * Math.PI) / 4 + Math.PI / 8) * d,
    ])
  const rim = ring(0, 0.52, 0, 2.31, 0.75)
  skin(ring(0, 0.12, 0, 2.12, 0.69), ring(0, 0.45, 0, 2.12, 0.69), base)
  skin(ring(0, 0.43, 0, 2.31, 0.75), rim, trim)
  skin(rim, ring(0, 0.52, 0, 2.06, 0.6), cap)
  skin(ring(0, 0.5, 0, 2.12, 0.64), ring(0, 0.5, 0, 0, 0), '#518993')
  for (const [u, k, h, color] of [
    [-1, 1, 0.86, '#ffb945'],
    [0, -1, 1.17, '#f14b26'],
    [0.94, 1, 0.98, '#fff5da'],
  ] as const) {
    const profile = [
      [0, 0, 0.03],
      [-0.08, 0.18, 0.08],
      [-0.11, 0.36, 0.164],
      [-0.09, 0.57, 0.21],
      [0.018, 0.77, 0.18],
      [0.17, 0.91, 0.136],
      [0.27, 1, 0.045],
    ]
    let last: Pt[] = []
    for (const [i, [x, y, r]] of profile.entries()) {
      const next = ring(u + x * k, 0.5 + h * y, 0, r, r * 0.78)
      if (i) skin(last, next, color, i === 3 || i === 5)
      last = next
    }
    for (const side of [-1, 1]) {
      tri([u, 0.56, 0], [u + side * 0.29, 0.62, 0.07], [u - 0.07 * k, 0.76, 0], color)
      tri(
        [u, 0.5 + h * 0.61, side * 0.1],
        [u - 0.3 * k, 0.5 + h * 0.42, side * 0.35],
        [u + k * 0.07, 0.5 + h * 0.7, 0.09 * side],
        clay,
      )
    }
    tri(
      [u - 0.19 * k, 0.5 + 0.8 * h, 0],
      [u - 0.46 * k, 0.5 + 0.64 * h, 0],
      [u - 0.24 * k, 0.5 + 0.48 * h, 0],
      clay,
    )
    tri(
      [u + 0.108 * k, 0.5 + 0.88 * h, 0.121],
      [u + 0.163 * k, 0.5 + 0.9 * h, 0.122],
      [u + 0.161 * k, 0.5 + 0.841 * h, 0.121],
      iron,
    )
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.computeVertexNormals()
  const mat = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide, emissive: '#372321' })
  const obj = new T.Mesh(geo, mat)
  const [x, z] = f.pos(0, 1.1)
  obj.position.set(x, f.y, z)
  obj.rotation.y = f.a
  obj.userData.release = () => mat.dispose()
  batch.attach(obj)
}
