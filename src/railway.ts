import * as T from 'three'
import { Batches } from './batch'
import { bucket, segDist, type Terrain } from './map'
import { sign } from './signs'
import { offset, section, platformAt, type RailPlan, type Row } from './railPlan'
import type { RailLine, RailPoint, RailKind } from './railTypes'

// The ballast and tie plate pattern repeats in metres, independent of the
// spacing of OSM nodes. Both steel rails, the third rail and the sides of
// the ballast bed have real relief even when looking along a track.
function ballast(kind: RailKind) {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 512
  const g = canvas.getContext('2d')!
  const timber = kind === 'freight'
  g.fillStyle = timber ? '#655651' : '#6e6972'
  g.fillRect(0, 0, 512, 512)
  let seed = 5671
  const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  for (let i = 0; i < 19000; i++) {
    const x = rand() * 512,
      z = rand() * 512,
      b = 60 + Math.floor(rand() * 99)
    g.fillStyle = 'rgb(' + b + ',' + (b - 6) + ',' + (b + (timber ? -12 : 5)) + ')'
    g.fillRect(x, z, 1 + rand() * 5, 1 + rand() * 4)
  }
  const gauge = kind === 'bart' ? 1.676 : 1.435
  for (let i = 0; i < 8; i++) {
    const a = 256 - (timber ? 165 : 163) + rand() * 4,
      y = i * 64 + 20
    g.fillStyle = '#312d3a'
    g.fillRect(a - 3, y - 4, 518 - a * 2, 31)
    g.fillStyle = timber ? '#614d43' : '#a19da1'
    g.fillRect(a, y, 512 - 2 * a, 21)
    g.fillStyle = timber ? '#8b7360' : '#bdb7ab'
    g.fillRect(a, y, 512 - a * 2, 3)
    for (const s of [-1, 1]) {
      const x = 256 + s * gauge * 64
      g.fillStyle = '#39313c'
      g.fillRect(x - 19, y - 3, 38, 26)
      g.fillStyle = timber ? '#8c7061' : '#777884'
      g.fillRect(x - 16, y - 1, 32, 22)
      for (const side of [-1, 1]) {
        g.fillStyle = '#393643'
        g.fillRect(x + side * 12 - 4, y + 6, 8, 9)
        g.fillStyle = '#ae9b80'
        g.fillRect(x + side * 12 - 3, y + 5, 6, 6)
      }
    }
  }
  for (const s of [-1, 1]) {
    const x = 256 + s * gauge * 64
    g.fillStyle = '#211c29a6'
    g.fillRect(x - 6, 0, 15, 512)
    g.fillStyle = '#362e43aa'
    g.fillRect(x - 11, 0, 21, 512)
    const edge = g.createLinearGradient(256 + s * 140, 0, 256 + s * 256, 0)
    edge.addColorStop(0, '#201d2a00')
    edge.addColorStop(1, '#201d2a75')
    g.fillStyle = edge
    g.fillRect(s > 0 ? 395 : 0, 0, 117, 512)
  }
  const tex = new T.CanvasTexture(canvas)
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 8
  return tex
}

// Static track ribbons grouped by cell. A local frame at each endpoint
// miters rail heads, walls and deck flanges through the same curves.
class Panels {
  pos: number[] = []
  col: number[] = []
  uv: number[] = []
  index: number[] = []
  color = new T.Color()
  quad(a: RailPoint, b: RailPoint, c: RailPoint, d: RailPoint, tint: number, u = 0, v = 0, w = 1, k = 1) {
    const i = this.pos.length / 3
    this.color.setHex(tint)
    this.pos.push(...a, ...b, ...c, ...d)
    for (let n = 0; n < 4; n++) this.col.push(this.color.r, this.color.g, this.color.b)
    this.uv.push(u, v, w, v, w, k, u, k)
    this.index.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }
  finish(material: T.Material) {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(this.col, 3))
    geo.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2))
    geo.setIndex(this.index)
    return new T.Mesh(geo, material)
  }
}

export function railway(scene: T.Scene, map: Terrain, plan: RailPlan) {
  const cells = new Map<number, { track: Panels; bed: Map<RailKind, Panels> }>()
  const materials = new Map<RailKind, T.Material>()
  const base = new T.MeshBasicMaterial({ side: T.DoubleSide, vertexColors: true })
  const fittings = new Batches()
  const { lines, stations } = plan.data
  const signals = new Set<string>()
  for (const [i, line] of lines.entries()) {
    const rows = plan.rows[i]
    if (rows.length < 2) continue
    const { kind } = line,
      bart = kind === 'bart',
      vta = kind === 'vta',
      freight = kind === 'freight'
    const outer = i === 0 ? -1 : 1
    const main = line.role === 'main'
    if (!materials.has(kind))
      materials.set(
        kind,
        new T.MeshBasicMaterial({ map: ballast(kind), side: T.DoubleSide, vertexColors: true }),
      )
    let lastPier = -16,
      lastPole = -40,
      lastFence = -5
    for (let j = 1; j < rows.length; j++) {
      const a = rows[j - 1],
        b = rows[j],
        m = section(a, b, 0.5)
      const key = bucket(m.x, m.z, 240)
      if (!cells.has(key)) cells.set(key, { track: new Panels(), bed: new Map() })
      const { track, bed } = cells.get(key)!
      if (!bed.has(kind)) bed.set(kind, new Panels())
      const strip = (
        u: number,
        h: number,
        v: number,
        k: number,
        tint: number,
        du = u,
        dh = h,
        dv = v,
        dk = k,
      ) => {
        track.quad(offset(a, u, h), offset(a, v, k), offset(b, dv, dk), offset(b, du, dh), tint)
      }
      const terrain = map.height(m.x, m.z),
        rise = m.y - terrain
      const t = platformAt(m.x, m.z)
      const station = bart && Math.abs(t) < 109
      const bridge = a.bridge && (rise > 0.72 || !vta)
      const under = !bridge && rise < -4.8 && !station && (a.cover || !bart)
      const elevated = bridge && vta
      const level = a.level || b.level
      const breadth = bart ? 1.98 : 1.84
      const y = level ? -0.055 : -0.145
      if (line.role !== 'crossover' || !bart) {
        if (level) strip(-breadth, y, breadth, y, 0x55505c)
        else
          bed
            .get(kind)!
            .quad(
              offset(a, -breadth, y),
              offset(a, breadth, y),
              offset(b, breadth, y),
              offset(b, -breadth, y),
              under ? 0x918995 : station ? 0xb4afb6 : 0xffffff,
              0.5 - breadth / 4,
              a.at / 5.12,
              0.5 + breadth / 4,
              b.at / 5.12,
            )
      }
      for (const s of [-1, 1]) {
        const u = s * ((line.gauge || (bart ? 1.676 : 1.435)) + 0.071) * 0.5
        const rail = freight ? 0x77544a : 0x675b60
        strip(u - 0.042, 0, u + 0.042, 0, under ? 0x9694a0 : 0xd2c9bf)
        strip(u - 0.042, -0.014, u - 0.042, 0, 0x9b8c84)
        strip(u + 0.042, 0, u + 0.042, -0.014, 0x9b8c84)
        strip(u - 0.014, y, u - 0.014, -0.012, rail)
        strip(u + 0.014, -0.012, u + 0.014, y, rail)
        if (line.role === 'crossover' && bart) continue
        if (bridge) {
          const w = vta ? 2.16 : 2.26
          strip(s * breadth, y, s * w, -0.17, 0x8e8890)
          strip(s * w, -0.17, s * w, -0.72, 0xaaa0a0)
          strip(s * w, -0.72, s * (w - 0.43), -0.82, 0x766c7a)
          strip(s * (w - 0.43), -0.82, s * (w - 0.85), -1.46, 0x8e8590)
          strip(s * (w - 0.85), -1.46, 0, -1.46, 0x544b60)
          // Clear the edge of each island station for level boarding.
          if (!stations.some((p) => p.kind === kind && Math.hypot(p.x - m.x, p.z - m.z) < p.length / 2 + 3)) {
            strip(s * w, -0.2, s * w, 0.35, 0xbeb6b1)
            strip(s * w, 0.35, s * (w - 0.16), 0.35, 0xe1d8ce)
            strip(s * (w - 0.16), 0.35, s * (w - 0.16), -0.17, 0x8b8391)
          }
        } else if (!level) {
          const edge = s * a.width,
            end = s * b.width
          strip(s * breadth, y, edge, -0.32, freight ? 0x665657 : 0x726873, s * breadth, y, end, -0.32)
          const A = offset(a, edge),
            B = offset(b, end)
          const ha = map.height(A[0], A[2]) - a.y,
            hb = map.height(B[0], B[2]) - b.y
          // Ballast shoulders turn into a retained embankment or a bridge
          // abutment at a change in level. Never close the space between tracks.
          if (!bart || !main || s === outer) {
            if (bart || Math.max(ha, hb) < 1.15) {
              const overRoad = bart && (under || station || a.cover)
              const pa = overRoad ? (station ? 8 : 5.48) : ha + 0.04
              const pb = overRoad ? (station ? 8 : 5.48) : hb + 0.04
              strip(edge, -0.32, edge, pa, 0x807888, end, -0.32, end, pb)
              strip(edge, -0.32, edge, -0.76, 0x5d5360, end, -0.32, end, -0.76)
              if (bart && main && !(outer === 1 && m.z >= 520 && m.z <= 1004)) {
                const topA = Math.max(0.32, pa + 0.33),
                  topB = Math.max(0.32, pb + 0.33)
                const deep = Math.max(ha, hb) > 0.65
                const side = edge - 0.22 * s,
                  sideB = end - 0.22 * s
                strip(
                  side,
                  -0.33,
                  side,
                  topA,
                  deep ? (j % 2 ? 0x99929a : 0x9e969b) : 0xada1a1,
                  sideB,
                  -0.33,
                  sideB,
                  topB,
                )
                strip(side, topA, edge + 0.28 * s, topA, 0xd3c9be, sideB, topB, end + 0.28 * s, topB)
                strip(
                  edge + 0.28 * s,
                  topA,
                  edge + 0.28 * s,
                  Math.min(-0.35, ha - 0.35),
                  0x716776,
                  end + 0.28 * s,
                  topB,
                  end + 0.28 * s,
                  Math.min(-0.35, hb - 0.35),
                )
                if (!station) {
                  // Cast panel joints, drainage conduit and the horizontal
                  // coping make both the depth and the grade of the cut legible.
                  if (deep) {
                    const joint = side - s * 0.016
                    const P = (h: number, dl: number): RailPoint => [
                      a.x + joint * a.nx - dl * a.nz,
                      a.y + h,
                      a.z + joint * a.nz + dl * a.nx,
                    ]
                    track.quad(P(0, 0), P(0, 0.048), P(topA, 0.048), P(topA, 0), 0x685d6e)
                  }
                  strip(
                    side - s * 0.012,
                    0.19,
                    side - s * 0.012,
                    0.33,
                    0x615664,
                    sideB - s * 0.012,
                    0.19,
                    sideB - s * 0.012,
                    0.33,
                  )
                  if (deep) {
                    strip(
                      side - s * 0.012,
                      1.1,
                      side - s * 0.012,
                      1.17,
                      0x514859,
                      sideB - s * 0.012,
                      1.1,
                      sideB - s * 0.012,
                      1.17,
                    )
                    strip(
                      side - s * 0.013,
                      1.22,
                      side - s * 0.013,
                      1.28,
                      0xd2c4aa,
                      sideB - s * 0.013,
                      1.22,
                      sideB - s * 0.013,
                      1.28,
                    )
                  }
                  if (!overRoad) {
                    for (const h of [0.6, 1.48])
                      strip(
                        edge,
                        topA + h,
                        edge,
                        topA + h + 0.048,
                        0x514759,
                        end,
                        topB + h,
                        end,
                        topB + h + 0.048,
                      )
                    if (a.at - lastFence >= 3) {
                      lastFence = a.at
                      fittings.shape('box', A[0], A[1] + topA + 0.76, A[2], 0.079, 1.58, 0.079, '#463e51')
                    }
                  }
                }
              }
            }
          }
        }
      }
      if (bart && main) {
        // The foundation continues across the gap between the two ballast
        // shoulders, including the wider track centres at the station.
        strip(-outer * 1.92, -0.28, -outer * 4.8, -0.38, station ? 0x484352 : 0x564f59)
        strip(
          outer * 1.94,
          -0.24,
          outer * (a.width + 0.78),
          -0.5,
          0x645966,
          outer * 1.94,
          -0.24,
          outer * (b.width + 0.78),
          -0.5,
        )
        // Third rail with a pale protective cover, on the side away from
        // the side platforms. Omit interruptions at the crossovers.
        const u = -outer * 1.42
        if (
          !lines.some((l, k) => l.kind === 'bart' && l.role === 'crossover' && nearEnd(plan.rows[k], m, 15))
        ) {
          strip(u - 0.1, 0.22, u + 0.1, 0.22, 0xd4c8aa)
          strip(u - 0.1, 0.22, u - 0.1, 0.12, 0x8c7871)
          strip(u + 0.1, 0.22, u + 0.1, 0.12, 0x8c7871)
          strip(u - 0.045, 0.14, u - 0.045, -0.115, 0x484156)
        }
        if ((under || a.cover) && !station) {
          const h = 5.16
          strip(-3.24, h, 3.24, h, 0x655e71)
          strip(-2.54, h - 0.02, -2.32, h - 0.02, 0x484057)
          strip(2.32, h - 0.02, 2.54, h - 0.02, 0x484057)
          if (j % 3 === 0) {
            const add = fittings.frame(a.x, a.y, a.z, Math.atan2(-a.nz, a.nx))
            add('box', 0, h - 0.085, 0, 6.62, 0.23, 0.42, '#5a5667')
            add('box', outer * 2.06, h - 0.22, 0, 0.9, 0.081, 0.31, '#ffe3ad', 0, true)
          }
          strip(-3.24, h, -3.24, h + 1.04, 0x918a93)
          strip(3.24, h, 3.24, h + 1.04, 0x918a93)
          if (!rows[j - 2]?.cover || !b.cover || j % 5 === 0) {
            track.quad(
              offset(a, -3.24, h),
              offset(a, 3.24, h),
              offset(a, 3.24, h + 1),
              offset(a, -3.24, h + 1),
              0x948a93,
            )
          }
        }
      }
      if (bridge && rise > 2.25 && m.at - lastPier > (vta ? 26 : 27)) {
        const clear = map.near(m.x, m.z).every((s) => segDist(s, m.x, m.z) > s.road.width / 2 + 1.4)
        if (clear && !plan.occupied(m.x, m.z, -0.27, terrain, line)) {
          lastPier = m.at
          const yaw = Math.atan2(-m.nz, m.nx)
          const add = fittings.frame(m.x, m.y, m.z, yaw)
          add('box', 0, -1.62, 0, 3.98, 0.49, 1.62, '#b4aba6')
          add('box', 0, -2.05, 0, 2.68, 0.54, 1.48, '#b1a5a5')
          add('cylinder', 0, -(rise + 2.35) / 2, 0, 1.64, rise - 1.55, 1.64, '#bdb4ad')
          add('cylinder', 0, -rise + 0.24, 0, 2.1, 0.65, 2.1, '#938790')
        }
      }
      if (vta && main) {
        const s = i === 2 ? -1 : 1
        strip(-0.015, 5.16, 0.015, 5.19, 0x392f40)
        strip(-0.015, 5.94, 0.015, 5.97, 0x534859)
        if (a.at - lastPole > 29 && !level) {
          lastPole = a.at
          const pole = s * 1.99
          const yaw = Math.atan2(-a.nz, a.nx)
          const add = fittings.frame(a.x, a.y, a.z, yaw)
          add('cylinder', pole, 2.82, 0, 0.155, 7.12, 0.155, '#807988')
          add('box', pole * 0.37, 5.94, 0, 2.62, 0.096, 0.093, '#77727d')
          add('cylinder', 0, 5.58, 0, 0.049, 0.81, 0.049, '#544a56')
          add('box', pole, 0, 0, 0.38, 0.63, 0.38, '#c1b4ab')
          fittings.beam(offset(a, pole, 4.9), offset(a, pole * 0.36, 5.94), 0.063, '#7b7279')
        }
      }
    }
  }
  // Narrow maintenance strips between groups of freight tracks.
  for (let i = 0; i < 9; i++) {
    const z = 536 + 76 * i,
      x = -1671 + (z - 560) * 0.448
    let u = x
    while (u > x - 40 && plan.occupied(u, z, 0.9)) u -= 1
    if (u <= x - 40 || map.closest(u, z, 0).margin < 3) continue
    const add = fittings.frame(u, map.height(u, z), z, 0.418)
    add('box', 0, 0.02, 0, 1.62, 0.39, 2.31, '#867e7d')
    add('cylinder', 0, 6.9, 0, 0.189, 13.94, 0.189, '#807878')
    add('box', 0, 13.16, 0, 2, 0.13, 0.19, '#64606b')
    for (const d of [-1, 1]) {
      add('box', d * 0.69, 13.28, 0, 0.56, 0.41, 0.42, '#554d57')
      add('box', d * 0.69, 13.28, 0.22, 0.51, 0.32, 0.051, '#ffd197', 0, true)
      add('box', d * 0.69, 13.28, -0.22, 0.51, 0.32, 0.051, '#ffcb81', 0, true)
    }
    add('box', 0, 0.87, 0.54, 0.8, 1.49, 0.68, '#918b83')
    add('box', 0, 1.67, 0.54, 0.86, 0.11, 0.72, '#b5b2a6')
    add('box', 0, 0.98, 0.886, 0.69, 1.12, 0.03, '#737180')
  }
  for (const stop of stations) {
    if (stop.kind !== 'vta' || Math.hypot(stop.x + 589, stop.z - 2972) < 70) continue
    const add = fittings.frame(stop.x, stop.y, stop.z, Math.PI - stop.yaw)
    const w = Math.min(6.95, stop.width),
      l = stop.length
    add('box', 0, -0.32, 0, w, 0.96, l, '#978c94')
    add('box', 0, 0.17, 0, w, 0.07, l, '#b8aca6')
    for (const s of [-1, 1]) add('box', s * (w / 2 - 0.25), 0.216, 0, 0.45, 0.032, l, '#f7c156')
    for (let q = -l * 0.3; q <= l * 0.3; q += 6.4) {
      add('box', 0, 2.06, q, 0.23, 3.92, 0.22, '#336c79')
      add('box', 0, 4, q, w * 0.86, 0.23, 6.47, '#387782')
      add('box', 0, 3.82, q, 0.21, 0.08, 4.4, '#ffe9ab', 0, true)
      add('box', 0, 0.48, q, 0.92, 0.4, 2.72, '#566277')
    }
    for (const s of [-1, 1])
      sign(
        fittings,
        stop.x + s * Math.cos(stop.yaw) * 0.18,
        stop.y + 2.5,
        stop.z + s * Math.sin(stop.yaw) * 0.18,
        Math.PI * 1.5 - stop.yaw + (s > 0 ? Math.PI : 0),
        4,
        0.68,
        stop.name,
        '#1b5282',
      )
  }
  for (const crossing of plan.data.crossings) {
    if (crossing.type !== 'level') continue
    const { x, z, way } = crossing
    const s = map.near(x, z).find((s) => s.road.way === way && segDist(s, x, z) < 0.5)
    if (!s) continue
    for (const dir of s.road.dir ? [1] : [1, -1]) {
      const nx = s.dz / s.l,
        nz = -s.dx / s.l
      const u = x - dir * (nx * (s.road.width / 2 + 1.45) + (s.dx / s.l) * 9)
      const v = z - dir * (nz * (s.road.width / 2 + 1.45) + (s.dz / s.l) * 9)
      const k = Math.round(u / 8) + ' ' + Math.round(v / 8)
      if (signals.has(k) || map.closest(u, v).margin < 0.25 || plan.occupied(u, v, 0.1)) continue
      signals.add(k)
      const yaw = -s.heading + (dir < 0 ? Math.PI : 0)
      const add = fittings.frame(u, map.height(u, v), v, yaw)
      add('cylinder', 0, 2.17, 0, 0.124, 4.48, 0.124, '#b8b2b2')
      add('box', 0, 2.97, 0, 1.33, 0.12, 0.18, '#48414a')
      for (const d of [-1, 1]) {
        add('box', 0.34 * d, 2.94, 0.124, 0.41, 0.4, 0.24, '#221f30')
        add('box', 0.34 * d, 2.94, 0.255, 0.24, 0.23, 0.04, '#932f33')
        fittings.beam(
          [u - 0.65 * Math.cos(yaw), map.height(u, v) + 3.94 + 0.39 * d, v + 0.65 * Math.sin(yaw)],
          [u + 0.65 * Math.cos(yaw), map.height(u, v) + 3.94 - 0.39 * d, v - 0.65 * Math.sin(yaw)],
          0.18,
          '#f4efdc',
          'box',
        )
      }
      add('box', 0.68, 0.79, 0, 0.4, 1.42, 0.49, '#aaa3a8')
      if (way !== 393499246)
        for (let p = 0; p < 12; p++)
          add('box', 0.68, 1.62 + 0.36 * p, 0, 0.11, 0.361, 0.115, p % 2 ? '#f5eedd' : '#db342d')
    }
  }
  const groups: T.Group[] = []
  for (const { track, bed } of cells.values()) {
    const group = new T.Group()
    group.add(track.finish(base))
    for (const [k, surface] of bed) if (surface.index.length) group.add(surface.finish(materials.get(k)!))
    scene.add(group)
    groups.push(group)
  }
  fittings.finish(scene)
  const bounds = groups.map((g) => new T.Box3().setFromObject(g).getBoundingSphere(new T.Sphere()))
  return (x: number, z: number) => {
    fittings.update(x, z)
    for (const [i, g] of groups.entries()) {
      const { center, radius } = bounds[i]
      g.visible = Math.hypot(x - center.x, z - center.z) < 610 + radius
    }
  }
}
function nearEnd(rows: Row[], p: Row, r: number) {
  return [rows[0], rows[rows.length - 1]].some((q) => Math.hypot(q.x - p.x, q.z - p.z) < r)
}
