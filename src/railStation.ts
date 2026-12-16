import * as T from 'three'
import type { Terrain } from './map'
import type { RailLine } from './railTypes'

// OSM station hall, six-level garage and pedestrian overcrossing landing.
// The two VTA shelter outlines are tagged as roofs rather than buildings.
export const stationBuildings = new Set([394227414, 394227415, 593355340, 593355332, 593355333])

type V = [number, number, number]
const pi = Math.PI,
  ivory = 0xeee2cd,
  silver = 0xb1b6bd,
  slate = 0x474961,
  steel = 0x737989
const white = 0xfff8de,
  blue = 0x1557a8,
  windowBlue = 0x477284,
  gold = 0xf7bf35
const bart = [-575.05, 2853.54],
  yaw = Math.atan2(0.40546, 0.91411)
const hall = 16.45,
  platform = 7.79
const world = (u: number, t: number) =>
  [bart[0] + Math.cos(yaw) * u + Math.sin(yaw) * t, bart[1] - Math.sin(yaw) * u + Math.cos(yaw) * t] as const

// Station coordinates are metres right and along the two platform axes.
// Keep the fine details instanced and all text in one generated sign atlas.
function model(scene: T.Scene, x: number, z: number, rotation: number, compact = false) {
  const group = new T.Group()
  group.position.set(x, 0, z)
  group.rotation.y = rotation
  scene.add(group)
  const shapes = [new T.BoxGeometry(), new T.CylinderGeometry(0.5, 0.5, 1, 12), new T.DodecahedronGeometry(0.5, 0)]
  const batches = shapes.map(() => [] as { m: T.Matrix4; c: number }[])
  const obj = new T.Object3D(),
    up = new T.Vector3(0, 1, 0)
  function push(kind: number, c: number) {
    obj.updateMatrix()
    batches[kind].push({ m: obj.matrix.clone(), c })
  }
  function box(x: number, y: number, z: number, w: number, h: number, d: number, c: number, r = 0, round = false) {
    obj.position.set(x, y, z)
    obj.scale.set(w, h, d)
    obj.rotation.set(0, r, 0)
    push(+round, c)
  }
  function foliage(x: number, y: number, z: number, w: number, h: number, d: number, c: number) {
    obj.position.set(x, y, z)
    obj.scale.set(w, h, d)
    obj.rotation.set(0, x * 3, z * 0.014)
    push(2, c)
  }
  function bar(a: V, b: V, size: number, c: number, round = false) {
    const v = new T.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2])
    obj.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2)
    obj.scale.set(size, v.length(), size)
    obj.quaternion.setFromUnitVectors(up, v.normalize())
    push(+round, c)
  }
  const sets = Array.from({ length: 3 }, () => ({
    pos: [] as number[],
    colors: [] as number[],
    uv: [] as number[],
    idx: [] as number[],
  }))
  const tint = new T.Color()
  function quad(a: V, b: V, c: V, d: V, color: number, mode = 0, uv = [0, 0, 1, 1]) {
    const g = sets[mode],
      start = g.pos.length / 3
    tint.setHex(color)
    for (const p of [a, b, c, d]) {
      g.pos.push(...p)
      g.colors.push(tint.r, tint.g, tint.b)
    }
    const [x, y, u, v] = uv
    g.uv.push(x, y, u, y, u, v, x, v)
    g.idx.push(start, start + 1, start + 2, start, start + 2, start + 3)
  }
  const atlas = document.createElement('canvas')
  atlas.width = 2048
  atlas.height = compact ? 256 : 2048
  const ink = atlas.getContext('2d')!,
    labels = new Map<string, number>()
  function label(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    r: number,
    txt: string,
    bg = '#192131',
    fg = '#fff9ed',
  ) {
    const key = [txt, bg, fg].join('|')
    const i = labels.get(key) ?? labels.size
    const u = (i % 4) * 512,
      v = Math.floor(i / 4) * 128
    if (!labels.has(key)) {
      labels.set(key, i)
      ink.fillStyle = bg
      ink.fillRect(u, v, 512, 128)
      ink.textBaseline = 'middle'
      ink.textAlign = 'center'
      ink.fillStyle = fg
      if (txt === 'BART') {
        ink.save()
        ink.translate(u + 256, v)
        ink.scale(2.28, 1)
        ink.font = '900 29px Arial'
        ink.fillText('B  A  R  T', 0, 18, 197)
        ink.font = '900 148px Arial'
        ink.fillText('b', -42, 73)
        ink.fillStyle = '#008ccb'
        ink.fillText('a', 41, 73)
        ink.restore()
      } else {
        const rows = txt.split('|')
        rows.forEach((line, j) => {
          ink.font = 'bold ' + 96 / rows.length + 'px Barlow, Arial'
          ink.fillText(line, u + 256, v + ((j + 0.5) * 128) / rows.length - 1, 479)
        })
      }
    }
    const cx = w * 0.5 * Math.cos(r),
      cz = -w * 0.5 * Math.sin(r)
    quad(
      [x - cx, y + h * 0.5, z - cz],
      [x + cx, y + h * 0.5, z + cz],
      [x + cx, y - h * 0.5, z + cz],
      [x - cx, y - h * 0.5, z - cz],
      0xffffff,
      2,
      [(u + 3) / 2048, (v + 3) / atlas.height, (u + 509) / 2048, (v + 125) / atlas.height],
    )
  }
  // Repeating strips occupy the bottom row of the same sign texture.
  function pattern(id: number, draw: (ctx: CanvasRenderingContext2D) => void) {
    ink.save()
    ink.translate(id * 512, 1920)
    ink.beginPath()
    ink.rect(0, 0, 512, 128)
    ink.clip()
    draw(ink)
    ink.restore()
    return [id * 0.25 + 0.001, 0.9385, id * 0.25 + 0.249, 0.9985]
  }
  function finish() {
    const solid = new T.MeshLambertMaterial()
    batches.forEach((list, k) => {
      if (!list.length) return
      const mesh = new T.InstancedMesh(shapes[k], solid, list.length)
      list.forEach(({ m, c }, i) => {
        mesh.setMatrixAt(i, m)
        mesh.setColorAt(i, tint.setHex(c))
      })
      group.add(mesh)
    })
    sets.forEach(({ pos, colors, idx, uv }, i) => {
      if (!idx.length) return
      const geo = new T.BufferGeometry()
      geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
      geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
      geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
      geo.setIndex(idx)
      const mat = new T.MeshBasicMaterial({
        side: T.DoubleSide,
        vertexColors: true,
        transparent: i === 1,
        depthWrite: i !== 1,
        opacity: i === 1 ? 0.48 : 1,
        forceSinglePass: true,
      })
      if (i === 2) {
        const map = new T.CanvasTexture(atlas)
        map.flipY = false
        map.anisotropy = 4
        map.colorSpace = T.SRGBColorSpace
        mat.map = map
      }
      group.add(new T.Mesh(geo, mat))
    })
    group.updateMatrixWorld(true)
    group.matrixWorldAutoUpdate = false
  }
  return { box, bar, quad, label, pattern, foliage, finish }
}
type Kit = ReturnType<typeof model>

// OSM way 394227414, sampled along the station axis. The roof swells over
// the fare lobby and narrows toward the equipment block at the north end.
const outline = [
  [-116, -11.1, 12],
  [-97, -10.9, 12.45],
  [-96.5, -15.9, 16.3],
  [-75, -17.2, 18.6],
  [-52, -20.5, 21.55],
  [-34, -24.33, 23.7],
  [-33.7, -26.67, 23.8],
  [-26, -27.3, 24.06],
  [-16, -28.06, 23.1],
  [-4, -25.75, 21.96],
  [2, -20, 20.1],
  [17, -14.68, 15.38],
]
function extent(t: number, i: number) {
  const n = outline.findIndex((p) => p[0] >= t)
  if (n <= 0) return outline[n === 0 ? 0 : outline.length - 1][i]
  const a = outline[n - 1],
    b = outline[n]
  return a[i] + ((b[i] - a[i]) * (t - a[0])) / (b[0] - a[0])
}
function crown(u: number, t: number) {
  const arch = 3.7 * Math.exp(-(((t + 26) / 24) ** 2)) + 1.28 * Math.exp(-(((t + 79) / 17) ** 2))
  return hall + 8.8 + arch - 0.0031 * u * u
}
function canopy({ bar, box, quad, label }: Kit) {
  const lights = [
    [-83, 6.8],
    [-54, 8.9],
    [-25, 11.2],
  ]
  const samples = new Set(outline.map((p) => p[0]))
  for (let t = -116; t <= 17; t += 2) samples.add(t)
  for (const [t, r] of lights) for (let i = 0; i <= 30; i++) samples.add(t + r * Math.cos((i * pi) / 30))
  const rows = [...samples].sort((a, b) => a - b)
  const hole = (t: number) => Math.sqrt(Math.max(0, ...lights.map(([m, r]) => r * r - (t - m) ** 2)))
  for (const dir of [-1, 1]) {
    const edge = (t: number) => extent(t, dir === -1 ? 1 : 2)
    function p(t: number, f: number, down = 0): V {
      const u = dir * hole(t) * (1 - f) + edge(t) * f
      return [u, crown(u, t) - down, t]
    }
    for (let i = 1; i < rows.length; i++) {
      const a = rows[i - 1],
        b = rows[i]
      for (let n = 0; n < 8; n++) {
        const f = n / 8,
          g = (n + 1) / 8
        quad(p(a, f), p(b, f), p(b, g), p(a, g), n % 2 ? 0x8cae9d : 0x90b3a7)
        quad(p(a, f, 0.51), p(b, f, 0.51), p(b, g, 0.51), p(a, g, 0.51), 0xc0b7ad)
      }
      for (const f of [0, 1]) quad(p(a, f), p(b, f), p(b, f, 0.51), p(a, f, 0.51), 0xe6e2dc)
      bar(p(a, 1, 0.53), p(b, 1, 0.53), 0.136, silver)
      if (hole(a) + hole(b) > 0.01) bar(p(a, 0), p(b, 0), 0.29, ivory)
    }
    for (let t = -96; t < 14; t += 4) {
      const u = edge(t),
        inside = dir * hole(t)
      for (let i = 0; i < 5; i++) {
        const a = inside + ((u - inside) * i) / 5,
          b = inside + ((u - inside) * (i + 1)) / 5
        bar([a, crown(a, t) + 0.022, t], [b, crown(b, t) + 0.022, t], 0.063, 0x7a9b90)
      }
    }
    // The entrances are on the east plaza and the bus-bay side.
    for (let t = -95; t < 14; t += 2) {
      const u = edge(t) - dir * 3.45,
        v = edge(t + 2) - dir * 3.45
      const top = crown(u, t) - 0.54,
        upper = crown(v, t + 2) - 0.54
      const gate = Math.abs(t + 26) < 8
      const sill = gate ? hall + 4.5 : hall + 0.15
      box(u, (top + hall) / 2, t, 0.17, top - hall, 0.17, silver)
      const hues = [0x10789b, 0x73b4c0, 0x319fb3, 0x8fc4af, 0xedb767, 0x57a99a]
      quad([u, sill, t], [v, sill, t + 2], [v, upper, t + 2], [u, top, t], hues[Math.abs(t) % hues.length], 1)
      bar([u, sill, t], [v, sill, t + 2], 0.125, steel)
      bar([u, top - 1.52, t], [v, upper - 1.52, t + 2], 0.097, silver)
      if (!gate) bar([u, hall + 3, t], [v, hall + 3, t + 2], 0.092, ivory)
    }
    for (let t = -92; t < 10; t += 8) {
      const u = edge(t) - dir * 2.85,
        h = crown(u, t) - hall - 0.49
      box(u, hall + h * 0.5, t, 0.51, h, 0.51, ivory, 0, true)
      bar([u, hall + h * 0.63, t], [u + dir * 1.5, hall + h - 0.23, t + 2.6], 0.24, ivory, true)
    }
    const u = dir > 0 ? 22.09 : -25.22
    box(u, hall + 5.72, -26, 1.4, 2.53, 21.6, silver)
    box(u, hall + 4.38, -26, 4.3, 0.32, 21.9, ivory)
    label(u + dir * 0.76, hall + 5.74, -26, 15.75, 2.36, (dir * pi) / 2, 'M I L P I T A S', '#e8eff2', '#0c55a6')
    for (const t of [-35.38, -16.62])
      label(u + dir * 0.76, hall + 5.74, t, 2.38, 2.32, (dir * pi) / 2, 'BART', '#f0f4f2', '#182233')
  }
  // True roof openings with translucent lenses and radial mullions.
  for (const [t, r] of lights) {
    const lens = (i: number, k: number): V => {
      const a = (i * 2 * pi) / 60,
        x = k * r * Math.sin(a),
        z = t + k * r * Math.cos(a)
      return [x, crown(x, z) + 1.1 * (1 - k * k), z]
    }
    for (let i = 0; i < 60; i++) {
      for (const k of [0.33, 0.66, 1]) {
        quad(
          lens(i, k),
          lens(i + 1, k),
          lens(i + 1, Math.max(0, k - 0.34)),
          lens(i, Math.max(0, k - 0.34)),
          0x90d6de,
          1,
        )
        bar(lens(i, k), lens(i + 1, k), k === 1 ? 0.23 : 0.085, ivory)
        if (i % 5 === 0) bar(lens(i, k), lens(i, Math.max(0, k - 0.34)), 0.115, silver)
      }
    }
  }
  for (let t = -114; t <= 16; t += 6) {
    for (const dir of [-1, 1]) {
      const edge = extent(t, dir < 0 ? 1 : 2)
      for (let j = 0; j < 4; j++) {
        const a = dir * hole(t) + ((edge - dir * hole(t)) * j) / 4,
          b = a + (edge - dir * hole(t)) / 4
        bar([a, crown(a, t) - 0.68, t], [b, crown(b, t) - 0.68, t], 0.32, ivory)
      }
    }
  }
  box(0, hall + 4, -105, 21.8, 8, 20, steel)
  for (let u = -12; u <= 12; u += 2) {
    const h = crown(u, 14) - hall - 0.52
    box(u, hall + h / 2, 14, 0.15, h, 0.15, silver)
    quad([u, hall, 14], [u + 2, hall, 14], [u + 2, hall + h, 14], [u, hall + h, 14], u % 4 ? 0x68abbd : 0x3c789a, 1)
  }
  box(0, hall + 4.82, 14.26, 17, 2, 0.4, silver)
  label(0, hall + 4.82, 14.5, 16.96, 1.98, 0, 'M I L P I T A S', '#d9e3ec', '#134d93')
}

// Twenty glazed tile pillars, with original bands based on the warm
// yellows and oranges of the station's Ikat-inspired public art.
function stationLevel({ box, bar, quad, pattern, label }: Kit) {
  const tactile = pattern(0, (g) => {
    g.fillStyle = '#f8be29'
    g.fillRect(0, 0, 512, 128)
    for (let y = 9; y < 128; y += 12)
      for (let x = 6; x < 512; x += 10) {
        g.fillStyle = '#c58715'
        g.beginPath()
        g.arc(x, y, 2.85, 0, 2 * pi)
        g.fill()
        g.fillStyle = '#ffe175'
        g.beginPath()
        g.arc(x, y - 1.8, 2.38, 0, 2 * pi)
        g.fill()
      }
  })
  const tile = pattern(1, (g) => {
    g.fillStyle = '#9c9086'
    g.fillRect(0, 0, 512, 128)
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 32; x++) {
        g.fillStyle = ['#ccc1b4', '#d6cabe', '#cec5bb', '#d3c9c2'][(x * 17 + y * y * 7 + x * y) % 4]
        g.fillRect(x * 16 + 0.33, y * 16 + 0.33, 15.34, 15.34)
      }
  })
  const mosaic = pattern(2, (g) => {
    g.fillStyle = '#ffe4bd'
    g.fillRect(0, 0, 512, 128)
    for (let y = 0; y < 32; y++)
      for (let x = 0; x < 32; x++) {
        const wave = Math.sin(y * 0.97 + x * 0.65) + Math.cos(y * 0.4 - x * 0.79) + Math.sin(x * 4 + y * 3) * 0.58
        g.fillStyle =
          wave > 1.6
            ? '#a8503a'
            : wave > 1
              ? '#ed7629'
              : wave > 0.1
                ? '#ffb01b'
                : wave > -0.5
                  ? '#e8922c'
                  : wave > -1.22
                    ? '#fed980'
                    : '#f8eed4'
        g.fillRect(x * 16 + 0.27, y * 4 + 0.18, 15.43, 3.69)
      }
  })
  const y = platform
  for (const side of [-1, 1]) {
    const a = side * 4.54,
      b = side * 5.21,
      c = side * 9.09
    const dest = side < 0 ? 'Berryessa / North San José' : 'Richmond  ·  Daly City'
    box(side * 6.81, y - 0.7, 0, 4.54, 1.39, 212.95, 0x696477)
    box(side * 4.56, y - 0.136, 0, 0.08, 0.23, 212.94, 0xaca8ac)
    for (let i = 0; i < 50; i++) {
      const t = -106.475 + i * 4.259,
        z = t + 4.259
      quad([a, y, t], [a, y, z], [b, y, z], [b, y, t], 0xffffff, 2, tactile)
      for (let l = 0; l < 4; l++) {
        const x = b + ((c - b) * l) / 4,
          x2 = x + (c - b) / 4
        quad([x, y, t], [x, y, z], [x2, y, z], [x2, y, t], l === 3 ? 0xc6b8b2 : 0xffffff, 2, tile)
      }
    }
    for (let i = -14; i <= 14; i++) {
      const t = i * 7.112
      // Open-ended pair of platform boarding marks.
      for (const d of [-1, 1]) {
        box(side * 5.46, y + 0.006, t + d * 0.78, 0.49, 0.012, 0.105, slate)
        box(side * 5.25, y + 0.006, t + d * 0.68, 0.081, 0.012, 0.2, slate)
      }
    }
    for (let j = 0; j < 10; j++) {
      const t = [-98, -81, -68, -45, -30, -20, 2, 22, 43, 63][j]
      const x = side * 7.52
      box(x, y + 3.71, t, 0.94, 7.39, 1.18, 0xe1d8c8)
      box(x, y + 0.18, t, 1.13, 0.36, 1.35, steel)
      box(x, y + 6.62, t, 1.37, 0.59, 1.58, silver)
      for (const dir of [-1, 1]) {
        const u = x + 0.48 * dir,
          z = t + 0.6 * dir
        quad(
          [u, y + 0.35, t - 0.59],
          [u, y + 6.33, t - 0.59],
          [u, y + 6.33, t + 0.59],
          [u, y + 0.35, t + 0.59],
          0xffffff,
          2,
          mosaic,
        )
        quad(
          [x - 0.47, y + 0.35, z],
          [x - 0.47, y + 6.33, z],
          [x + 0.47, y + 6.33, z],
          [x + 0.47, y + 0.35, z],
          0xffffff,
          2,
          mosaic,
        )
      }
    }
    for (let t = -102; t < 70; t += 6) {
      const x = side * 5.68
      box(x, 13.07, t, 0.09, 1.93, 0.095, steel)
      box(x, 12.19, t, 0.57, 0.28, 5.98, slate)
      quad(
        [x - 0.21, 12.04, t - 2.8],
        [x + 0.21, 12.04, t - 2.8],
        [x + 0.21, 12.04, t + 2.8],
        [x - 0.21, 12.04, t + 2.8],
        white,
      )
      box(side * 8.92, 10.07, t, 0.18, 4.55, 6, 0xaba9ac)
      box(side * 8.89, 8, t, 0.28, 0.41, 6, steel)
      for (let j = 0; j < 4; j++) {
        const z = t - 2.24 + j * 1.5
        box(side * 8.825, 10.11, z, 0.06, 3.74, 1.47, j % 2 ? 0xd3d1c5 : 0xd1cbc4)
      }
    }
    for (const t of [-89, -38, -3, 14, 37, 56]) {
      const x = side * 5.9
      // Suspended black wayfinding bands and amber passenger displays.
      for (const d of [-1, 1]) box(x + d * 1.38, 12.89, t, 0.073, 3.12, 0.073, steel)
      box(x, 11.08, t, 3.02, 1.23, 0.19, 0x181b24)
      for (const d of [-1, 1]) {
        const r = d < 0 ? pi : 0
        label(
          x,
          11.33,
          t + d * 0.11,
          2.97,
          0.63,
          r,
          side < 0 ? '1     Berryessa / North San José' : '2     Richmond   ·   Daly City',
        )
        label(x, 10.77, t + d * 0.11, 2.97, 0.44, r, 'MILPITAS     •     BART', '#100f18', '#ffc455')
      }
      label(side * 8.773, 10.12, t, 5.02, 0.91, (-side * pi) / 2, 'Milpitas')
    }
    for (const t of [-91, -35, -25, 7, 29, 50, 66]) {
      const x = side * 8.08
      box(x, 8.29, t, 0.55, 0.107, 3.35, steel)
      box(x + side * 0.25, 8.58, t, 0.112, 0.64, 3.35, silver)
      for (const k of [-1, 0, 1]) {
        box(x, 8.06, t + k * 1.39, 0.38, 0.46, 0.12, slate)
        box(x, 8.43, t + k * 1.39, 0.52, 0.1, 0.095, silver)
      }
      if (t === 7 || t === 50 || t === -35) {
        const u = side * 7.9
        box(u, 9.13, t + 2.48, 0.23, 2.67, 0.98, slate)
        label(u - side * 0.129, 9.5, t + 2.48, 0.85, 0.43, (-side * pi) / 2, 'BART', '#fdfbf3', '#1b2430')
        label(u - side * 0.129, 8.95, t + 2.48, 0.92, 0.53, (-side * pi) / 2, dest)
      }
    }
    // Southernmost 32 metres beyond the cut-and-cover box are open.
    for (let i = 0; i < 4; i++) {
      const z = 75 + i * 9.7
      box(side * 8.47, 9.74, z, 0.149, 3.9, 0.16, steel)
      box(side * 7.71, 11.66, z, 1.69, 0.16, 0.25, silver)
      box(side * 7.12, 11.55, z, 0.83, 0.11, 0.24, white)
    }
    for (const t of [-106, 106]) {
      box(side * 6.76, y + 1.2, t, 4.43, 0.08, 0.09, silver)
      for (let i = 0; i <= 10; i++) box(side * (4.65 + 0.42 * i), y + 0.62, t, 0.072, 1.24, 0.08, silver)
    }
  }
  for (let t = -103; t < 70; t += 6) {
    // Keep the stair wells open through the underside of the upper deck.
    const stair = (t >= -69 && t <= -43) || (t >= -21 && t <= 4)
    box(0, 14.26, t, stair ? 13.21 : 18.1, 0.69, 0.96, 0x918b91)
    for (const s of [-1, 1]) {
      if (!stair) box(s * 7.42, 14.56, t, 3.33, 0.65, 6, 0x88848b)
      box(s * 4.41, 14.33, t, 0.4, 0.86, 6, 0x827e83)
    }
  }
  box(0, 14.92, 41, 18.14, 0.74, 54, 0x7e7c85)
}

// Two banks of stairs and paired glazed elevator shafts connect both
// boarding sides to the upper fare lobby without crossing either track.
function concourse(k: Kit) {
  const { box, bar, quad, label } = k
  const y = hall
  const paving = k.pattern(3, (g) => {
    g.fillStyle = '#90817f'
    g.fillRect(0, 0, 512, 128)
    for (let j = 0; j < 3; j++)
      for (let i = 0; i < 12; i++) {
        g.fillStyle = ['#b2a8a2', '#baaea7', '#b8aca8', '#b6aaa2'][(i * i + 8 + j * 3 + i * j) % 4]
        g.fillRect(i * 42.6667 + 0.38, j * 42.6667 + 0.38, 41.9, 41.9)
      }
  })
  const openings = [
    [-93, -73],
    [-66, -46],
    [-37, -22],
    [-18, 1],
  ]
  let start = -110
  for (const [a, b] of [...openings, [15, 15]]) {
    box(0, y - 0.73, (a + start) / 2, 18.44, 1.46, a - start, 0xd3c4b1)
    start = b
    if (a === b) continue
    const steps = a === -66 || a === -18
    for (const side of [-1, 1]) {
      const edge = steps ? 6.8 : 4.55
      const len = b - a
      if (!steps) box(side * 7, y - 0.73, (a + b) / 2, 4.97, 1.46, len, 0xd6c3ad)
      const x = side * (steps ? 8.85 : 4.65)
      box(x, y + 1.18, (a + b) / 2, 0.109, 0.11, len, steel)
      quad([x, y, a], [x, y, b], [x, y + 1.15, b], [x, y + 1.15, a], 0x8fcad0, 1)
      for (let t = a; t < b; t += 2) box(x, y + 0.56, t, 0.06, 1.18, 0.062, steel)
      if (!steps) continue
      for (let i = 0; i < 49; i++) {
        const h = platform + ((i + 0.5) * (y - platform)) / 49
        box(side * 7.72, h - 0.17, a + ((i + 0.5) * len) / 49, 1.89, 0.34, len / 49 + 0.011, steel)
      }
      for (const u of [edge, 8.66]) {
        bar([side * u, platform + 1.07, a], [side * u, y + 1.07, b], 0.112, slate)
        bar([side * u, platform + 0.22, a], [side * u, y + 0.22, b], 0.29, silver)
        quad(
          [side * u, platform + 0.18, a],
          [side * u, y + 0.18, b],
          [side * u, y + 1.08, b],
          [side * u, platform + 1.08, a],
          0x78baca,
          1,
        )
      }
    }
    for (const t of [a, b]) {
      box(0, y + 1.16, t, 9.2, 0.084, 0.095, steel)
      quad([-4.58, y, t], [4.58, y, t], [4.58, y + 1.12, t], [-4.58, y + 1.12, t], 0x90c4c8, 1)
    }
  }
  for (const s of [-1, 1]) {
    for (let i = 1; i < outline.length; i++) {
      const a = outline[i - 1],
        b = outline[i],
        u = a[s < 0 ? 1 : 2],
        v = b[s < 0 ? 1 : 2]
      quad([s * 9.15, y, a[0]], [u, y, a[0]], [v, y, b[0]], [s * 9.15, y, b[0]], 0xb4a8a3)
      quad([u, y, a[0]], [u, y - 1.1, a[0]], [v, y - 1.1, b[0]], [v, y, b[0]], 0x8a807d)
    }
    for (let t = -46; t < 0; t += 2) {
      const u = s * 9.22,
        v = s * 17.22
      quad([u, y + 0.02, t], [v, y + 0.02, t], [v, y + 0.02, t + 2], [u, y + 0.02, t + 2], 0xffffff, 2, paving)
      if (t >= -32 && t < -20) {
        const w = s * 23.2
        quad([v, y + 0.02, t], [w, y + 0.02, t], [w, y + 0.02, t + 2], [v, y + 0.02, t + 2], 0xffffff, 2, paving)
      }
    }
    box(s * 12.12, y + 0.03, -26, 0.31, 0.024, 35.83, 0xb9894c)
    for (const t of [-77, -40, -7]) {
      const x = s * 13.3
      box(x, y + 4.35, t, 0.58, 8.7, 0.58, ivory, 0, true)
    }
    for (let i = -4; i <= 4; i++) {
      const x = s * 15.42,
        z = -27 + i * 1.35
      box(x, y + 0.51, z, 1.94, 1.02, 0.37, silver)
      box(x, y + 1.05, z, 1.93, 0.109, 0.377, slate)
      box(x + s * 0.72, y + 1.12, z, 0.31, 0.054, 0.286, blue)
      box(x + s * 0.72, y + 1.154, z, 0.151, 0.016, 0.151, 0x65f8ea, 0, true)
      box(x + s * 0.992, y + 0.76, z, 0.056, 0.31, 0.308, 0x1a2531)
      label(x + s * 1.025, y + 0.76, z, 0.28, 0.238, (s * pi) / 2, '↑', '#102027', '#6cffbb')
      box(x + s * 0.995, y + 0.32, z, 0.032, 0.32, 0.266, steel)
      box(x, y + 0.114, z, 2.01, 0.17, 0.405, slate)
      box(x, y + 0.91, z, 1.98, 0.076, 0.398, ivory)
      if (i !== 4)
        quad(
          [x, y + 0.16, z + 0.19],
          [x, y + 0.16, z + 1.16],
          [x, y + 1.33, z + 1.16],
          [x, y + 1.33, z + 0.19],
          0x65adb9,
          1,
        )
    }
    box(s * 15.42, y + 3.48, -27, 0.31, 0.87, 8.75, slate)
    for (const t of [-30.68, -23.32]) {
      const h = crown(s * 15.42, t) - y - 4.37
      box(s * 15.42, y + 3.91 + h / 2, t, 0.077, h, 0.077, steel)
    }
    label(s * 15.42 + s * 0.177, y + 3.48, -27, 8.68, 0.81, (s * pi) / 2, 'BART      Tickets  ·  Trains    ↓')
    label(
      s * 15.42 - s * 0.177,
      y + 3.48,
      -27,
      8.68,
      0.81,
      (-s * pi) / 2,
      s < 0 ? 'Exit    ·    VTA Light Rail    ·    Buses' : 'Exit    ·    Parking    ·    Milpitas Blvd',
    )
    for (const t of [-29, -24]) {
      for (const d of [-1, 1]) box(s * 7.86 + d * 0.94, 14.26, t, 0.17, 13.13, 0.17, silver)
    }
    box(s * 7.86, 20.64, -26.5, 2.16, 0.5, 5.23, silver)
    box(s * 7.86, 14.07, -26.5, 1.85, 12.6, 4.85, windowBlue)
    for (const t of [-28.77, -26.5, -24.23]) box(s * 8.82, 18.65, t, 0.092, 4.3, 0.108, silver)
    for (const h of [17.2, 19.95]) box(s * 8.84, h, -26.5, 0.111, 0.109, 4.96, silver)
    label(
      s * 8.93,
      18.54,
      -26.5,
      3.62,
      0.82,
      (s * pi) / 2,
      s < 0 ? '1    Berryessa / North San José' : '2    Richmond  ·  Daly City',
    )
    label(s * 8.93, 19.3, -26.5, 3.62, 0.58, (s * pi) / 2, 'Elevator to trains   ↓', '#23588c')
    for (const f of [platform, hall]) {
      for (const d of [-1, 1]) box(s * 6.917, f + 1.16, -26.5 + d * 0.57, 0.08, 2.32, 1.09, silver)
      label(
        s * 6.822,
        f + 2.72,
        -26.5,
        3.16,
        0.58,
        (-s * pi) / 2,
        f === hall ? (s < 0 ? '1   Berryessa' : '2   Richmond') : '↑     Elevator to Exit',
      )
    }
  }
}

// The Orange Line is on a second axis above East Capitol. Its footbridge
// lands one level lower than the island and turns at OSM way 593355324.
function lightRail(scene: T.Scene) {
  const { box, bar, quad, label, finish } = model(scene, -588.715, 2971.98, Math.atan2(0.85753, 0.51444), true)
  const y = 28.56,
    mezz = 22.42
  box(0, y - 0.74, 0, 7.3, 1.46, 81.71, 0xaca198)
  box(0, y - 1.65, 0, 5.38, 0.44, 81.71, steel)
  for (const s of [-1, 1]) {
    box(s * 3.3, y, 0, 0.57, 0.055, 81.7, gold)
    box(s * 3.63, y - 0.22, 0, 0.06, 0.46, 81.7, 0xe6dbbf)
  }
  for (let t = -40; t < 41; t += 2) box(0, y, t, 6.04, 0.02, 0.036, steel)
  // The two freestanding shelter roofs use their mapped 17.5 x 3.46 m outlines.
  for (const z of [-14.29, 12.83]) {
    for (const t of [-7.95, -4, 0, 4, 7.95]) {
      box(0, y + 1.84, z + t, 0.26, 3.67, 0.26, 0x4a7081, 0, true)
      for (const s of [-1, 1]) bar([0, y + 2.07, z + t], [s * 1.48, y + 3.21, z + t], 0.112, windowBlue)
    }
    for (const s of [-1, 1]) {
      quad(
        [0, y + 3.79, z - 8.75],
        [s * 1.75, y + 3.2, z - 8.75],
        [s * 1.75, y + 3.2, z + 8.75],
        [0, y + 3.79, z + 8.75],
        0x6c9ba4,
      )
      box(s * 1.75, y + 3.11, z, 0.13, 0.28, 17.5, ivory)
      box(s * 0.47, y + 0.49, z, 0.59, 0.12, 10.5, steel)
      for (const t of [-4, 0, 4]) box(s * 0.47, y + 0.25, z + t, 0.36, 0.5, 0.18, slate)
      box(s * 1.33, y + 2.61, z, 0.11, 0.71, 4.3, slate)
      label(s * 1.4, y + 2.61, z, 4.22, 0.68, (s * pi) / 2, 'Milpitas', '#27678c')
      box(s * 1.33, y + 2.19, z, 0.11, 0.087, 4.3, 0xf3a044)
    }
  }
  for (const z of [-32, 30]) {
    for (const h of [1.4, 3.83]) box(0, y + h, z, 0.17, 2.8, 0.17, steel)
    box(0, y + 5.17, z, 1.92, 0.21, 0.23, ivory)
  }
  for (const s of [-1, 1]) {
    const t = s * 31.8
    for (const u of [-1.28, 1.28]) box(u, y + 1.47, t, 0.127, 2.94, 0.127, steel)
    box(0, y + 2.99, t, 3.07, 0.88, 0.14, slate)
    for (const dir of [-1, 1]) {
      label(0, y + 2.99, t + dir * 0.093, 3, 0.84, dir < 0 ? pi : 0, 'Milpitas', '#1e597e')
    }
    box(0, y + 2.5, t, 3.1, 0.085, 0.16, 0xffae38)
    for (const side of [-1, 1]) {
      box(side * 2.53, y + 0.6, s * 40.8, 0.11, 1.21, 0.13, steel)
      box(side * 2.55, y + 1.22, s * 40.8, 1.93, 0.1, 0.12, silver)
    }
  }
  // Intermediate walkway below the rail beams, with change of direction at
  // the elevator and a stair to each end of the elevated island.
  box(0, mezz - 0.4, -63.9, 4.58, 0.8, 22.3, 0x938697)
  for (const s of [-1, 1]) {
    const start = s * 53
    for (let i = 0; i < 36; i++) {
      const h = mezz + ((i + 1) * (y - mezz)) / 36
      box(0, h - 0.16, start - s * i * 0.35, 2.9, 0.32, 0.36, 0xb8aea5)
    }
    for (const u of [-1.45, 1.45]) {
      bar([u, mezz + 1.05, start], [u, y + 1.05, start - s * 12.25], 0.107, steel)
      bar([u, mezz - 0.3, start], [u, y - 0.3, start - s * 12.25], 0.36, steel)
      for (let i = 0; i < 8; i++) {
        const h = mezz + (i * (y - mezz)) / 7
        box(u, h + 0.37, start - s * 1.75 * i, 0.079, 1.43, 0.079, silver)
      }
      quad(
        [u, mezz, start],
        [u, y, start - s * 12.25],
        [u, y + 0.96, start - s * 12.25],
        [u, mezz + 0.96, start],
        0x7fb3b7,
        1,
      )
    }
  }
  box(0, mezz - 0.4, 58, 3.5, 0.76, 10.7, steel)
  for (let i = 0; i < 42; i++) box(0.08, mezz - 0.31 - i * 0.17, 62 - i * 0.36, 2.98, 0.3, 0.38, ivory)
  box(0.15, 22.33, -73.82, 4.16, 15.16, 4.8, silver)
  box(0.15, 30.04, -73.82, 5.37, 0.47, 6.16, 0x659fac)
  for (const dir of [-1, 1]) {
    box(dir * 2.26, 22.77, -73.82, 0.13, 13.94, 4.19, windowBlue)
    for (let i = 0; i < 6; i++) box(dir * 2.35, 16.4 + 2.39 * i, -73.82, 0.13, 0.15, 4.24, silver)
    label(dir * 2.45, 27.88, -73.82, 3.52, 0.99, (dir * pi) / 2, 'VTA   Light Rail', '#135586')
  }
  // Long glazed overcrossing, its truss and supports. Keep the span over
  // moving road traffic entirely open below the lower chords.
  const t = (x: number) => -58.43 - 0.058 * x
  for (let i = 0; i < 22; i++) {
    const a = 4 * i,
      b = a + 4
    const x = (a + b) / 2,
      z = t(x)
    box(x, mezz - 0.38, z, 4.04, 0.75, 4.62, 0xb9ada5, 0.058)
    if (i > 2) {
      box(x, mezz + 3.25, z, 4.04, 0.21, 5.08, 0x81a6ac, 0.058)
      box(a, mezz + 3.39, t(a), 0.12, 0.093, 5.18, ivory, 0.058)
      for (const d of [-2.36, 2.36]) box(x, mezz + 3.34, z + d, 4.04, 0.176, 0.16, silver, 0.058)
    }
    for (const s of [-1, 1]) {
      const u = t(a) + s * 2.14,
        v = t(b) + s * 2.14
      bar([a, mezz + 0.21, u], [b, mezz + 0.21, v], 0.22, silver)
      bar([a, mezz + 1.19, u], [b, mezz + 1.19, v], 0.096, slate)
      box(a, mezz + 1.61, u, 0.145, 3.26, 0.145, silver)
      if (i > 2) {
        bar([a, mezz + 3.11, u], [b, mezz + 3.11, v], 0.26, ivory)
        bar([a, mezz + (i % 2 ? 0.08 : 3.08), u], [b, mezz + (i % 2 ? 3.08 : 0.08), v], 0.105, ivory)
      }
      quad([a, mezz + 0.21, u], [b, mezz + 0.21, v], [b, mezz + 2.72, v], [a, mezz + 2.72, u], 0x7ca6b8, 1)
    }
  }
  for (const x of [1, 31.8, 60, 85]) {
    box(x, 18.14, t(x), 1.56, 7.22, 1.56, silver, 0, true)
    box(x, 21.21, t(x), 1.81, 0.92, 4.5, steel)
  }
  // Glazed bicycle storage and walk-up, next to the BART doors.
  for (let x = 35; x < 66; x += 4) {
    const z = -77 + 0.48 * (x - 35)
    box(x, 20.44, z, 4.51, 9.84, 8.9, 0x758c98, -0.446)
    box(x, 25.4, z, 5.16, 0.31, 9.72, ivory, -0.446)
    for (const s of [-1, 1]) box(x + s * 1.95, 19.56, z - s * 4.09, 4.57, 4.26, 0.17, windowBlue, -0.446)
  }
  for (let i = 0; i < 35; i++) {
    const f = i / 34
    box(87 + 10 * f, mezz - 0.14 - f * 6, -63.5 - 14 * f, 3.87, 0.274, 0.55, silver, -0.62)
  }
  for (const d of [-1.9, 1.9]) {
    bar([87 + d, mezz + 1, -63.5 + d * 0.69], [97 + d, 17.4, -77.5 + d * 0.69], 0.138, steel)
    bar([87 + d, mezz - 0.27, -63.5 + d * 0.69], [97 + d, 16.1, -77.5 + d * 0.69], 0.42, silver)
  }
  finish()
}

function garage({ box, label, bar }: Kit) {
  const y = 16.33
  // OSM 394227415. Six open parking levels, contrasting cores, perforated
  // facade screens and a rooftop array over the aisles.
  for (let i = 0; i < 6; i++) {
    const h = y + i * 3.48
    box(95.4, h - 0.21, -53.3, 76.3, 0.41, 75.63, 0x968d8c)
    for (const dir of [-1, 1]) {
      box(95.4, h + 0.27, -53.3 + dir * 37.8, 76.55, 1.24, 0.41, 0xd7beaa)
      box(95.4 + dir * 38.16, h + 0.27, -53.3, 0.42, 1.24, 75.63, 0xd7beaa)
      for (let j = 0; j < 10; j++) {
        const x = 60.55 + j * 7.69,
          z = -87.37 + j * 7.6
        box(x, h + 1.25, -53.3 + dir * 36.96, 0.69, 3.5, 0.84, 0xb79780)
        box(95.4 + dir * 37.38, h + 1.25, z, 0.84, 3.5, 0.69, 0xb79780)
        if (i < 5) {
          box(x, h + 2.83, -53.3 + dir * 31.96, 2.81, 0.114, 0.22, white)
          box(95.4 + dir * 31.86, h + 2.83, z, 0.22, 0.114, 2.81, white)
        }
      }
    }
  }
  for (const x of [76, 95, 114]) for (const z of [-83, -62, -40, -22]) box(x, 27, z, 0.84, 22, 0.96, silver)
  for (const [x, z, w, d] of [
    [74, -13.2, 19.2, 14.4],
    [64, -90, 4.64, 9.37],
    [125, -90, 4.67, 9.4],
    [57, -51.68, 5.22, 6.63],
  ]) {
    box(x, 27.71, z, w, 23.23, d, 0xcdac96)
    box(x, 39.4, z, w + 0.69, 0.34, d + 0.69, ivory)
    box(x, 27.74, z + d / 2, Math.min(4, w * 0.7), 20, 0.17, windowBlue)
  }
  for (const dir of [-1, 1])
    for (let i = 0; i < 45; i++) {
      const p = i * 1.59 - 35
      const h = 10.1 + 3.4 * Math.cos(p * 0.21) + 1.27 * Math.cos(p * 1.7)
      const c = [0x56828c, 0x76a8a6, 0x94b6b8, 0xd0d8c6, 0xa6c0c1][i % 5]
      if (Math.abs(p + 22) > 10) box(95.4 + p, 34.37 - h / 2, -53.3 + dir * 38.13, 1.32, h, 0.17, c)
      if (Math.abs(p) > 4) box(95.4 + dir * 38.45, 34.37 - h / 2, -53.3 + p, 0.14, h, 1.35, c)
    }
  label(73.74, 35.8, -5.93, 15.94, 2.74, 0, 'P    MILPITAS', '#1a5782')
  label(64.24, 34, -13.52, 8.48, 2.19, -pi / 2, 'P   PARKING', '#1a5782')
  for (const x of [65.6, 85.24, 105.46, 125.33]) {
    for (let z = -82; z < -18; z += 10) {
      bar([x, 33.72, z], [x, 37.76, z], 0.22, steel)
      bar([x - 6, 37.68, z], [x + 6, 37.68, z], 0.24, silver)
    }
    for (let i = 0; i < 5; i++)
      for (let j = 0; j < 17; j++) box(x + (i - 2) * 2.36, 37.87, -85 + j * 3.92, 2.29, 0.17, 3.82, 0x354963)
  }
  // Bridge over Montague Expressway, from the garage to the north plaza.
  const d = 76.75,
    r = -0.043
  box(68.4, 23.9, -129.64, 4.11, 0.74, d, silver, r)
  for (const s of [-1, 1]) {
    box(68.4 + s * 1.94, 25.62, -129.64, 0.17, 2.79, d, 0x809aa5, r)
    box(68.4 + s * 1.94, 27.04, -129.64, 0.28, 0.27, d, ivory, r)
  }
  for (let i = 0; i <= 15; i++) {
    const z = -167.46 + 5.02 * i,
      x = 68.4 - 0.043 * (z + 129.64)
    for (const s of [-1, 1]) box(x + s * 1.94, 25.45, z, 0.19, 3, 0.21, ivory)
  }
  box(70.02, 21.42, -167.38, 5.48, 11.26, 5.42, windowBlue)
  box(70.02, 27.11, -167.38, 6.1, 0.34, 6.14, ivory)
}

function transitCenter(k: Kit, map: Terrain) {
  const { box, bar, quad, label } = k
  const ground = (x: number, t: number) => map.height(...world(x, t))
  const { foliage } = k
  function planter(x: number, t: number, tree: boolean) {
    const y = ground(x, t) + 0.12
    box(x, y + 0.1, t, 2.28, 0.51, 5.41, 0xccb29d)
    box(x, y + 0.38, t, 2.06, 0.11, 5.23, 0x654e4c)
    for (let j = 0; j < 5; j++) {
      foliage(x, y + 0.59, t + j - 2, 1.95, 1.19, 1.65, j % 2 ? 0x577758 : 0x6b875d)
      foliage(x - 0.73, y + 0.78, t + j - 2, 0.44, 0.49, 0.65, j % 2 ? 0xffbf55 : 0xe08039)
    }
    if (tree) {
      const h = 4.74 + 0.93 * Math.cos(x + t)
      box(x, y + h / 2, t, 0.22, h, 0.22, 0x624b4b, 0, true)
      for (const s of [-1, 1]) {
        bar([x, y + 2.7, t], [x + 0.62 * s, y + h, t - 0.83 * s], 0.14, 0x654856)
        foliage(x + 0.66 * s, y + h, t - 0.97 * s, 3.92, 3.64, 4.18, s < 0 ? 0x3a665c : 0x406253)
      }
      foliage(x, y + h + 1.27, t, 4.04, 3.9, 4.2, 0x668459)
    }
  }
  function pave(x0: number, z0: number, x1: number, z1: number, c: number, h = 0.06) {
    const point = (x: number, z: number): V => [x, ground(x, z) + h, z]
    for (let x = x0; x < x1; x += 2)
      for (let z = z0; z < z1; z += 2) {
        const u = Math.min(x + 2, x1),
          t = Math.min(z + 2, z1)
        quad(point(x, z), point(x, t), point(u, t), point(u, z), c)
      }
  }
  pave(-94, -120, -13, 12, 0x504f60)
  pave(-32, -106, -13, 10, 0xbbaea6, 0.126)
  pave(14, -97, 28, 10, 0xc7b59f, 0.119)
  pave(41, -94, 55, -8, 0xc1aca0, 0.116)
  // Contrasting paving bands, directional markings and crossing bars.
  for (const t of [-103, -94, -85, -76, -67, -58, -49, -40, -31, -22, -13, -4, 5]) {
    pave(-31.94, t, -18, t + 0.4, 0x978f91, 0.151)
    pave(19, t, 28, t + 0.4, 0xb2a3a0, 0.16)
    if (t < -20) {
      for (const x of [-60.8, -36.4, -89]) {
        pave(x, t, x + 0.18, t + 3.2, 0xf5e6ce, 0.104)
      }
    }
  }
  for (const t of [-114, -14]) {
    for (let x = -89; x < -32; x += 1.17) pave(x, t, x + 0.48, t + 3.76, 0xe7dfcf, 0.112)
  }
  for (const u of [-77.29, -44.84]) {
    for (const d of [-1, 1]) {
      const x = u + d * 3.85
      pave(x, -106, x + 0.17, -19.6, 0xdfdbd1, 0.105)
      for (let i = 0; i < 5; i++) {
        const t = -105 + 17.41 * i
        pave(x + (d < 0 ? -4 : 0), t, x + (d > 0 ? 4 : 0), t + 0.16, 0xf1ece1, 0.103)
      }
    }
    // OSM passenger islands 743108421 and 743108422.
    pave(u - 3.23, -106.7, u + 3.23, -19.83, 0xd0c2b4, 0.197)
    for (const s of [-1, 1]) pave(u + s * 3.08 - 0.08, -106.7, u + s * 3.08 + 0.08, -19.83, gold, 0.22)
    for (let j = 0; j < 5; j++) {
      const t = -98.3 + 17.4 * j,
        y = ground(u, t) + 0.21
      const index = (u < -60 ? 5 : 0) + j + 1
      pave(u - 2.77, t - 4.91, u + 2.05, t + 5.36, 0x958784, 0.228)
      box(u, y + 3.03, t, 5.22, 0.19, 10.27, 0x779ca7)
      for (let i = -4; i <= 4; i += 2) box(u, y + 3.24, t + i, 5.42, 0.085, 0.087, 0x787f89)
      box(u, y + 3.17, t, 5.37, 0.115, 10.59, ivory)
      for (const s of [-1, 1]) {
        box(u, y + 1.52, t + s * 4.27, 0.16, 3.04, 0.16, steel)
        box(u + s * 0.48, y + 0.51, t, 0.49, 0.14, 3.5, silver)
        box(u + s * 2.36, y + 2.62, t + 2.55, 0.18, 0.77, 1.87, blue)
        label(u + s * 2.465, y + 2.62, t + 2.55, 1.8, 0.72, (s * pi) / 2, 'Bay ' + index, '#17569c')
        box(u + s * 0.46, y + 0.23, t + s * 1.37, 0.21, 0.52, 0.26, slate)
        box(u + s * 0.46, y + 0.23, t - s * 1.37, 0.21, 0.52, 0.26, slate)
      }
      quad(
        [u, y + 0.21, t - 4.21],
        [u, y + 2.9, t - 4.21],
        [u, y + 2.9, t + 4.21],
        [u, y + 0.21, t + 4.21],
        0x74a4b4,
        1,
      )
    }
  }
  for (const [x, t, dir] of [
    [-70.24, -89, 1],
    [-70.24, -41, 1],
    [-51.34, -71, -1],
    [-84.66, -47, -1],
  ]) {
    const y = ground(x, t) + 0.095
    pave(x - 1.66, t - 6.01, x + 1.39, t + 6.34, 0x302f44, 0.131)
    box(x, y + 1.64, t, 2.49, 2.59, 12.03, ivory)
    box(x, y + 2.03, t, 2.53, 1.29, 12.11, 0x203047)
    box(x, y + 3.16, t - 0.46, 2.28, 0.48, 5.67, silver)
    box(x, y + 3.23, t + 0.23, 1.69, 0.4, 3.69, steel)
    for (const s of [-1, 1]) {
      box(x + s * 1.27, y + 0.73, t, 0.08, 0.46, 12, 0x2267a3)
      box(x + s * 1.27, y + 1.09, t, 0.09, 0.136, 12, 0xd34f31)
      for (let i = 0; i < 8; i++) box(x + s * 1.28, y + 2.04, t - 5.27 + 1.46 * i, 0.06, 1.29, 0.091, steel)
      for (const z of [-3.31, 3.91]) {
        bar([x + s * 1.15, y + 0.48, t + z], [x + s * 1.37, y + 0.48, t + z], 0.98, 0x262335, true)
        bar([x + s * 1.36, y + 0.48, t + z], [x + s * 1.39, y + 0.48, t + z], 0.55, silver, true)
      }
      box(x + s * 0.88, y + 0.83, t + dir * 6.05, 0.45, 0.157, 0.093, white)
    }
    label(x, y + 2.48, t + dir * 6.08, 2.23, 0.36, dir < 0 ? pi : 0, 'MILPITAS   BART', '#0e1521', '#ffb850')
  }
  for (const side of [-1, 1]) {
    // Short steel bollards and horizontal bands in the entry paving.
    const x = side < 0 ? -30.14 : 26.2
    for (let j = -6; j <= 6; j++) {
      const t = -26 + 1.82 * j,
        y = ground(x, t)
      box(x, y + 0.63, t, 0.24, 1.04, 0.24, steel, 0, true)
      box(x, y + 1.13, t, 0.248, 0.1, 0.248, ivory, 0, true)
    }
    for (const t of [-43, -11]) {
      const y = ground(x, t)
      box(x, y + 2.67, t, 0.24, 5.63, 0.24, steel)
      box(x, y + 5.49, t, 1.54, 1.54, 1.54, ivory)
      for (let j = 0; j < 4; j++) {
        const r = (j * pi) / 2
        label(x + 0.78 * Math.sin(r), y + 5.49, t + 0.78 * Math.cos(r), 1.48, 1.48, r, 'BART', '#fbfaf5', '#132032')
      }
    }
  }
  for (const t of [-99, -85, -71, -57, -45, -8, 4]) {
    planter(-30.04, t, true)
    planter(50.53, t, true)
  }
  for (const t of [-100, -83, -65, -49, -29, -8]) planter(-92.63, t, true)
  for (const t of [-84, -55, -24, 3]) {
    const u = -88,
      y = ground(u, t)
    box(u, y + 4.68, t, 0.172, 9.39, 0.172, steel)
    box(u + 0.72, y + 9.35, t, 1.56, 0.13, 0.214, silver)
    box(u + 1.37, y + 9.28, t, 0.97, 0.145, 0.47, white)
  }
  // Landscaped approach between the front wall and Milpitas Boulevard.
  pave(-17, 15, 20, 23, 0xb7b0ab, 0.11)
  for (const u of [-15, -10, 10, 15]) planter(u, 19.47, true)
  for (let u = -7; u <= 7; u += 1.75) box(u, 17.12, 22, 0.18, 1.1, 0.18, steel, 0, true)
  // Bike racks below the transfer walk.
  for (let j = 0; j < 13; j++) {
    const x = -38 - 0.86 * j,
      z = 7 + 0.59 * j,
      y = ground(x, z)
    for (const dir of [-1, 1]) box(x, y + 0.54, z + dir * 0.39, 0.073, 1.08, 0.075, silver)
    box(x, y + 1.08, z, 0.085, 0.085, 0.85, steel)
  }
}

export function railStation(scene: T.Scene, map: Terrain, lines: RailLine[]): void {
  if (!lines.some((l) => l.kind === 'bart')) return
  const kit = model(scene, bart[0], bart[1], yaw)
  stationLevel(kit)
  concourse(kit)
  canopy(kit)
  garage(kit)
  transitCenter(kit, map)
  kit.finish()
  if (lines.some((l) => l.kind === 'vta')) lightRail(scene)
}
