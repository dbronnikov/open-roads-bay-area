// Exterior elevations in the v17 lot grid. The two fallback roofs flatten
// several distinct heights into one. See the lane's class 6 survey and
// the Noll & Tam and Milpitas Beat entrance photographs.
import * as T from 'three'
import type { Batches } from './batch'
import type { Lot } from './map'
import type { Vertex } from './roof'

type Surface = {
  tri(a: Vertex, b: Vertex, c: Vertex, color: T.Color): void
  quad(a: Vertex, b: Vertex, c: Vertex, d: Vertex, color: T.Color, top?: T.Color): void
}
type Point = [number, number]
type Block = (x: number, z: number, w: number, d: number, yaw: number) => void
const cream = '#ede5d7',
  chalk = '#fff4e0',
  iron = '#514e50',
  clay = '#c16850'
const tint = (color: string) => new T.Color(color)

export function communityCenters(
  lot: Lot,
  batch: Batches,
  shell: Surface,
  glass: Surface,
  block: Block,
  points: Vertex[],
  foot: number,
  roof: T.Color,
) {
  const senior = lot.osmId === 174701541
  if (!senior && lot.osmId !== 174702114) return
  const base = lot.base!
  const ring: Point[] = senior ? lot.ring : points.map(([x, , z]) => [x, z])
  const at = ([x, z]: Point, y: number): Vertex => [x, base + y, z]
  const slab = (plan: Point[], level: number, color: T.Color) => {
    const faces = T.ShapeUtils.triangulateShape(
      plan.map(([x, z]) => new T.Vector2(x, z)),
      [],
    )
    for (const [a, b, c] of faces) shell.tri(at(plan[a], level), at(plan[b], level), at(plan[c], level), color)
  }
  const wall = (a: Point, b: Point, low: number, high: number, color: string) => {
    const top = tint(color)
    shell.quad(at(b, low), at(a, low), at(a, high), at(b, high), top.clone().multiplyScalar(0.64), top)
  }
  // U runs to the viewer's right from the end of a clockwise footprint
  // edge. Depth increases toward the viewer. Use the baked wall contacts.
  function edge(i: number) {
    const [a, b] = ring[i],
      [x, z] = ring[(i + 1) % ring.length]
    const yaw = Math.atan2(z - b, a - x),
      s = Math.sin(yaw),
      c = Math.cos(yaw)
    const width = Math.hypot(a - x, b - z)
    const pos = (u: number, h: number, d: number): Vertex => [x + c * u + s * d, base + h, z - s * u + c * d]
    const add = batch.frame(x, base, z, yaw)
    function contact(u: number, v: number, w: number, d: number) {
      const [px, , pz] = pos(u, 0, v)
      block(px, pz, w, d, yaw)
    }
    function panel(
      u: number,
      y: number,
      d: number,
      w: number,
      h: number,
      color: string,
      glow = false,
      shade = 1,
    ) {
      const col = tint(color),
        l = u - w / 2,
        r = u + w / 2,
        lo = y - h / 2,
        hi = y + h / 2
      const surface = glow ? glass : shell
      surface.quad(
        pos(l, lo, d),
        pos(r, lo, d),
        pos(r, hi, d),
        pos(l, hi, d),
        col.clone().multiplyScalar(shade),
        col,
      )
    }
    function panes(l: number, r: number, sill: number, head: number, n: number, warm = false) {
      const w = (r - l) / n,
        h = head - sill
      panel((l + r) / 2, sill + h / 2, 0.033, r - l + 0.14, h + 0.15, iron)
      for (let j = 0; j < n; j++) {
        const u = l + w * (j + 0.5)
        const color = (
          warm ? ['#ac795d', '#ce9063', '#efb682', '#dfa66c', '#aa7059'] : ['#566b85', '#748795', '#6c8196']
        )[j % 3]
        panel(u, sill + h / 2, 0.057, w - 0.077, h, color, true, warm ? 0.35 : 0.17)
        // Glints at the edges of the panes and dark aluminium transoms.
        panel(u - w / 2 + 0.056, sill + h / 2, 0.067, 0.027, h, warm ? '#ffe0b5' : '#90aabd', true, 0.31)
        if (h > 1.3) panel(u, head - 0.48, 0.077, w - 0.06, 0.056, iron)
        if (h > 2.1) {
          panel(u, head - 0.21, 0.068, w - 0.092, 0.38, warm ? '#f2c38a' : '#7b8fa1', true, 0.55)
          panel(u, sill + 0.17, 0.069, w - 0.092, 0.31, warm ? '#624b42' : '#2f3848', true, 0.6)
        }
      }
    }
    // Draw the two photographed names directly on their backing walls.
    // No signboard behind the glyphs. Release the canvas with its district.
    function letters(
      u: number,
      h: number,
      d: number,
      w: number,
      height: number,
      lines: string[],
      color: string,
    ) {
      const canvas = document.createElement('canvas')
      canvas.width = 768
      canvas.height = Math.round((768 * height) / w)
      const g = canvas.getContext('2d')!,
        pitch = canvas.height / lines.length
      g.fillStyle = color
      g.font = 'bold ' + pitch + 'px Arial'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.shadowColor = '#221817aa'
      g.shadowOffsetY = 3
      g.shadowBlur = 3
      lines.forEach((line, j) => g.fillText(line, 384, (j + 0.53) * pitch, 760))
      const map = new T.CanvasTexture(canvas)
      map.colorSpace = T.SRGBColorSpace
      map.anisotropy = 4
      const material = new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false })
      const mesh = new T.Mesh(new T.PlaneGeometry(w, height), material)
      mesh.position.set(...pos(u, h, d))
      mesh.rotation.y = yaw
      mesh.userData.release = () => {
        map.dispose()
        material.dispose()
      }
      batch.attach(mesh)
    }
    // Sloping metal or clay skirt, recessed below the parapet. The seams
    // follow the pitch and are part of the same streamed shell.
    function skirt(l: number, r: number, tile: boolean) {
      const lo = tile ? 3.48 : 3.27,
        hi = tile ? 4.96 : 5.07
      const eave = tile ? 0.38 : 0.61
      add('box', (l + r) / 2, lo - 0.16, 0.12, r - l, 0.37, 0.54, cream)
      add('box', (l + r) / 2, hi + 0.19, -0.31, r - l, 0.44, 0.75, chalk)
      add('box', (l + r) / 2, hi + 0.412, -0.31, r - l, 0.052, 0.81, '#a68c7b')
      add('box', (l + r) / 2, lo - 0.36, 0.146, r - l, 0.069, 0.58, '#a59a91')
      panel((l + r) / 2, lo - 0.552, 0.022, r - l, 0.34, '#897a72', false, 1.95)
      add('box', (l + r) / 2, lo, eave, r - l, 0.095, 0.12, tile ? '#974e40' : iron)
      const strip = (u: number, v: number, d: number, col: string) =>
        shell.quad(pos(u, lo, eave + d), pos(v, lo, eave + d), pos(v, hi, d), pos(u, hi, d), tint(col))
      // Close both exposed ends of the rake and the back of the fascia.
      for (const u of [l, r]) shell.tri(pos(u, lo, 0), pos(u, lo, eave), pos(u, hi, 0), tint(cream))
      panel((l + r) / 2, (lo + hi) / 2, -0.04, r - l, hi - lo, cream)
      strip(l, r, 0, tile ? '#ad6452' : '#706466')
      const step = tile ? 0.23 : 0.53
      for (let k = l + 0.12; k < r - 0.09; k += step) {
        strip(k, k + 0.042, 0.032, tile ? '#834239' : '#433d43')
        strip(k + 0.042, k + 0.073, 0.034, tile ? '#d59873' : '#a99a8f')
      }
    }
    return { add, pos, width, contact, panel, panes, letters, skirt }
  }

  if (senior) {
    // Low west roof, taller L-shaped wings and the rising curved east end.
    slab(ring, 3.96, roof)
    ring.forEach((p, i) => {
      wall(p, ring[(i + 1) % ring.length], foot - base, 3.96, cream)
      const { add, width: w } = edge(i)
      add('box', w / 2, 3.92, 0, w, 0.16, 0.21, '#c5bdb4')
    })
    const upper: Point[] = [...ring.slice(5, 26), [-1314.3, 208.8], [-1316.2, 199.1], [-1300.5, 194.8]]
    slab(upper, 5.43, roof)
    upper.forEach((p, i) => wall(p, upper[(i + 1) % upper.length], 3.96, 5.43, i === 14 ? '#ac5746' : cream))
    const crown = ring.slice(9, 19)
    const rise = ([x, z]: Point) => 6.42 + 0.094 * ((x + 1287.31) * 0.966 - (z - 173.18) * 0.259)
    const fan = T.ShapeUtils.triangulateShape(
      crown.map(([x, z]) => new T.Vector2(x, z)),
      [],
    )
    const peak = crown.map((p) => at(p, rise(p)))
    for (const [a, b, c] of fan) shell.tri(peak[a], peak[b], peak[c], roof)
    crown.forEach((a, i) => {
      const b = crown[(i + 1) % crown.length],
        p = at(a, rise(a)),
        q = at(b, rise(b))
      shell.quad(at(b, 5.43), at(a, 5.43), p, q, tint(cream))
      shell.quad(p, q, at(b, rise(b) + 0.17), at(a, rise(a) + 0.17), tint(iron))
    })
    const { add, width, contact, panes, panel, letters, skirt } = edge(0)
    skirt(0, 6.95, false)
    skirt(13.42, width, false)
    wall(ring[1], ring[2], 3.96, 5.49, cream)
    const north = edge(2)
    north.skirt(0, north.width, false)
    for (let j = 0; j < 4; j++) panes(15.27 + 2.92 * j, 17.55 + 2.92 * j, 0.58, 2.66, 2)
    add('box', 20.9, 3.04, 0.49, 11.82, 0.22, 1.04, '#827571')
    add('box', 20.9, 2.91, 0.47, 11.65, 0.065, 1.03, iron)
    // Tall fin stands proud of the transom and continues above the cap.
    add('box', 10.21, 5.13, -2.47, 6.5, 2.4, 4.97, cream)
    add('box', 10.19, 6.27, -2.14, 6.65, 0.38, 5.77, iron)
    add('box', 10.19, 6.24, -2.14, 6.69, 0.034, 5.81, '#322f32')
    add('box', 7.06, 3.15, -1.76, 0.79, 8.32, 6.08, '#bc5640')
    add('box', 7.06, 7.29, -1.76, 0.88, 0.105, 6.16, '#944939')
    panel(7.38, 3.64, 1.302, 0.033, 7.22, '#ffd5b8')
    contact(7.06, 0.65, 0.81, 1.3)
    panes(7.51, 13.22, 3.28, 5.31, 6)
    panes(7.51, 13.22, 0.06, 3.16, 6, true)
    panel(10.37, 4.54, 0.081, 5.74, 0.075, '#aea18e')
    for (const u of [9.35, 11.39]) add('box', u, 1.27, 0.15, 0.073, 2.66, 0.22, '#ab9986')
    for (const u of [10.25, 10.47]) add('box', u, 1.09, 0.176, 0.047, 0.67, 0.085, chalk)
    add('box', 10.38, 2.29, 0.122, 3.09, 0.15, 0.21, '#af9a82')
    // Flush entrance sill and jointed landing under the canopy only.
    for (let i = 0; i < 4; i++) add('box', 8.27 + 1.39 * i, -0.075, 2.12, 1.382, 0.34, 4.31, '#ceb39a')
    for (const v of [1.26, 2.88, 4.16]) add('box', 10.35, 0.096, v, 5.57, 0.008, 0.024, '#816f60')
    add('box', 10.4, 0.11, 0.22, 3, 0.04, 0.46, iron)
    for (const u of [7.57, 8.46, 12.27, 13.15]) add('box', u, 2.7, 0.106, 0.063, 5.32, 0.14, '#ab9986')
    letters(10.36, 5.69, 0.104, 3.75, 0.64, ['BARBARA LEE', 'SENIOR CENTER'], '#8d3221')
    // Timber underside, slender glazed edge and freestanding round posts.
    add('box', 10.29, 3.28, 2.18, 5.35, 0.26, 4.48, '#887767')
    add('box', 10.29, 3.45, 2.18, 5.42, 0.09, 4.54, '#779898')
    add('box', 10.29, 3.51, 2.18, 5.43, 0.027, 4.56, '#c7e1e1')
    for (let j = 0; j < 21; j++) add('box', 7.89 + 0.24 * j, 3.126, 2.18, 0.195, 0.056, 4.26, '#b58256')
    for (const v of [1.03, 3.75])
      for (const u of [9.02, 11.56]) {
        add('cylinder', u, 1.23, v, 0.32, 3.8, 0.32, '#aa997e')
        add('cylinder', u, 3.03, v, 0.36, 0.18, 0.36, iron)
        contact(u, v, 0.33, 0.33)
      }
    for (const u of [8.42, 10.29, 12.16]) add('box', u, 3.066, 2.42, 0.17, 0.04, 0.17, '#ffdfac', 0, true)
    // Glazed bays and inset stucco piers on the garden-facing wall.
    const rear = edge(19)
    for (let j = 0; j < 4; j++) {
      const l = 3.35 + j * 6.32
      rear.panes(l, l + 5.72, 0.18, 3.24, 5, true)
      rear.panel(l - 0.33, 2.69, 0.082, 0.55, 5.38, '#b05643')
      rear.panel(l - 0.33, 4.48, 0.094, 0.043, 1.83, '#f4d1ab')
    }
    rear.add('box', 15.67, 3.44, 0.39, 25.35, 0.21, 0.96, iron)
    edge(17).panes(6.7, 10.21, 0.12, 4.26, 3, true)
    const flank = edge(24)
    flank.skirt(0, flank.width, false)
    for (const i of [3, 6, 10, 14, 15, 16, 20, 23, 24, 25]) {
      const side = edge(i)
      const n = Math.max(1, Math.floor(side.width / 5.2)),
        pitch = side.width / n
      for (let j = 0; j < n; j++) {
        side.panes(j * pitch + 0.89, (j + 1) * pitch - 0.89, 0.76, 2.89, 3)
        side.add('box', (j + 0.5) * pitch, 0.66, 0.057, pitch - 1.58, 0.09, 0.26, '#b69c88')
      }
      if (i === 23 || i === 25) {
        const top = i === 23 ? 5.43 : 4.03
        side.add('box', side.width / 2, top, 0.02, side.width, 0.17, 0.38, iron)
        if (i === 23) side.add('box', 19.05, 5.72, -0.73, 7.97, 1.37, 1.89, '#b95642')
      }
    }
    return { complete: true, owns: () => true }
  }

  // Leave the west wall, garden corner and its high roof plane alone.
  // Cut down only the approach side, keeping the high hall behind it.
  const ridge: Point[] = [
    [-1242.9, 193.75],
    [-1236.4, 219.78],
    [-1244.1, 222.2],
    [-1240.5, 229.7],
    [-1258.1, 264.5],
  ]
  const seam = [...ridge, ring[13]]
  slab([...ring.slice(0, 10), ...seam], lot.survey!, roof)
  slab([...ring.slice(9), ...ridge.slice().reverse()], 3.64, roof)
  for (let i = 1; i < seam.length; i++) wall(seam[i - 1], seam[i], 3.64, lot.survey!, cream)
  wall(ring[9], ridge[0], 3.64, lot.survey!, cream)
  for (let i = 9; i <= 12; i++) wall(ring[i], ring[i + 1], foot - base, 3.64, cream)
  const east = edge(10)
  east.skirt(0, 6.67, true)
  east.skirt(13.75, east.width, true)
  for (const [l, r] of [
    [0.68, 5.87],
    [14.52, 19.27],
    [20.2, 25.81],
    [27.1, 32.45],
    [33.6, 38.6],
  ])
    east.panes(l, r, 2.13, 2.8, 3)
  // Squared terracotta portal around an open arch. The two intrados
  // edges are connected in depth, so the arch reads from either approach.
  const { add, contact, pos, panel, panes, letters } = east
  const u = 10.17,
    radius = 2.89,
    spring = 3.54,
    front = 1.21
  panes(u - radius, u + radius, 0.08, 3.46, 6, true)
  add('box', u, 0.013, 0.57, 5.81, 0.11, 1.34, '#d7c5b1')
  add('box', u, 0.073, 0.36, 2.95, 0.04, 0.59, iron)
  add('box', u, 2.33, 0.12, 5.82, 0.108, 0.16, iron)
  panel(u, 2.516, 0.094, 2.07, 0.275, '#352c29')
  letters(u, 2.516, 0.12, 1.76, 0.166, ['457 E Calaveras Blvd'], '#ffecce')
  for (const k of [-1, 1]) {
    add('box', u + k * 0.078, 1.18, 0.136, 0.044, 0.55, 0.086, iron)
    panel(u + k * 1.938, 0.99, 0.092, 1.86, 0.068, iron)
  }
  for (const k of [-1, 1]) {
    add('box', u + 3.22 * k, 2.93, 0.45, 0.68, 8.35, 1.55, clay)
    contact(u + 3.22 * k, 0.62, 0.68, 1.24)
    add('box', u + 1.02 * k, 1.25, 0.14, 0.089, 2.55, 0.16, iron)
    add('box', u + 2.45 * k, 2.801, 0.56, 0.16, 0.04, 0.16, '#ffe5a3', 0, true)
  }
  const curve = (i: number, d: number) =>
    pos(u - radius * Math.cos((Math.PI * i) / 24), spring + radius * Math.sin((Math.PI * i) / 24), d)
  for (let j = 0; j < 24; j++) {
    const a = curve(j, front),
      b = curve(j + 1, front)
    const cap = ([x, , z]: Vertex): Vertex => [x, base + 7.1, z]
    shell.quad(a, b, cap(b), cap(a), tint(clay))
    shell.quad(curve(j, 0), curve(j + 1, 0), b, a, tint('#9c4b32'), tint('#e49359'))
  }
  add('box', u, 3.2, 0.58, 5.88, 0.74, 1.24, clay)
  add('box', u, 4.98, 0.65, 0.29, 3.04, 1.04, clay)
  add('box', u, 7.09, -1.16, 7.14, 0.12, 4.78, '#a95340')
  // Close the back of the portal above the low roof.
  add('box', u, 5.29, -1.76, 7.06, 3.56, 3.52, '#a6533d')
  panel(u, 5.34, 0.04, 5.81, 3.55, '#774634')
  for (let j = -11; j <= 11; j++) {
    const dx = j * 0.246,
      h = Math.sqrt(radius * radius - dx * dx)
    panel(u + dx, spring + h * 0.5, 0.077, 0.185, h, '#aa693b', true, 2.1)
    add('box', u + dx, spring + h * 0.5, 0.14, 0.076, h, 0.2, '#69412b')
    add('box', u + dx, 2.806, 0.57, 0.074, 0.091, 1.13, '#9d6341')
  }
  panel(u, 3.2, 1.226, 5.78, 0.72, '#b45f45', true, 0.81)
  letters(u, 3.21, 1.247, 4.88, 0.4, ['MILPITAS COMMUNITY CENTER'], '#231e21')
  const south = edge(12)
  // Low covered bay on the diagonal wing. The survey shows a roof
  // extending six metres out, roughly three metres above the lot.
  south.skirt(8.75, south.width, true)
  south.add('box', 4.38, 4.51, -0.43, 8.78, 1.77, 0.89, cream)
  south.add('box', 4.38, 5.39, -0.43, 8.85, 0.12, 1.06, '#a68c7b')
  south.add('box', 8.55, 2.17, 0.17, 0.53, 6.5, 0.65, cream)
  south.contact(8.55, 0.25, 0.53, 0.5)
  south.panes(1.35, 6.97, 0.56, 2.98, 5)
  south.panes(10.15, 15.97, 0.11, 2.78, 6, true)
  for (let i = 0; i < 5; i++) {
    const start = 17.31 + i * 5.33
    south.panes(start, start + 4.21, 2.12, 2.72, 3)
    south.panel(start - 0.61, 1.55, 0.025, 0.035, 3.1, '#958675')
  }
  south.add('box', 13.03, 2.93, 3.11, 6.48, 0.19, 6.42, '#8f5746')
  south.add('box', 13.03, 3.035, 3.11, 6.52, 0.067, 6.47, '#c4ad94')
  south.add('box', 13.03, 2.8, 6.11, 6.49, 0.26, 0.39, cream)
  for (const k of [-1, 1]) {
    const post = 13.03 + k * 2.98
    south.add('box', post, 1.01, 5.78, 0.35, 3.65, 0.37, cream)
    south.add('box', post, -0.04, 5.78, 0.44, 1.32, 0.46, '#ae7457')
    south.contact(post, 5.78, 0.44, 0.46)
    south.add('box', post, 2.77, 3.1, 0.31, 0.28, 6.33, cream)
  }
  for (let j = 0; j < 15; j++) south.add('box', 10.51 + j * 0.36, 2.785, 3.03, 0.082, 0.112, 5.83, '#ae7357')
  edge(11).skirt(0, edge(11).width, true)
  return { complete: false, owns: (i: number) => i >= 9 && i <= 12 }
}
