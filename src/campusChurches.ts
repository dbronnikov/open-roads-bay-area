import type { Lot } from './map'
import type { Front, Model } from './campusGeometry'
import { hall, victoria } from './campusSites'

const red = '#bb3635',
  pale = '#f4e4cc',
  bronze = '#624137',
  seam = '#543835'
const glass = ['#8cafca', '#c37248', '#b5c6d4', '#536593', '#d59b70', '#85a3a2']
function cross(f: Front, y: number, h: number, color: string) {
  f.box(0, y, 0, h * 0.071, h, h * 0.068, color)
  f.box(0, y + h * 0.172, 0, h * 0.566, h * 0.075, h * 0.07, color)
}

function lancets(f: Front, w: number, bottom: number, h: number, count: number, arch = 0) {
  const pitch = w / count
  for (let i = 0; i < count; i++) {
    const x = pitch * (i + 0.5 - count / 2)
    const top = h - (arch * Math.abs(x)) / (w / 2)
    const col = glass[(i * 5 + 1) % glass.length]
    f.box(x, (top + bottom) * 0.5, 0.092, pitch - 0.027, top - bottom, 0.17, seam)
    f.pane(x, bottom + 0.12, top - 0.13, 0.19, pitch * 0.73, '#312947', col, true)
    f.pane(x, bottom + 0.28, bottom + (top - bottom) * 0.43, 0.198, pitch * 0.73, col, '#664049', true)
    f.box(x, bottom + (top - bottom) * 0.43, 0.215, pitch - 0.03, 0.065, 0.085, seam)
    f.box(x, top - 0.45, 0.21, pitch - 0.045, 0.051, 0.055, bronze)
  }
}

export function saintJohn(m: Model, lot: Lot, roofs: Uint16Array) {
  m.fitted(lot, roofs, '#e6c599')
  const y = lot.base!,
    p = lot.ring
  const front = m.edge(p[10], p[11], y)
  // Recessed dark paired doors below a comb of coloured lights.
  front.box(0, 3.03, 0.075, 8.35, 6.69, 0.27, '#b37c61')
  for (const u of [-1.42, 1.42]) front.doors(u, 0.26, bronze, true)
  front.canopy(0, 0.18, 8.98, 2.28, 3.09, bronze, '#d2ac7f', 2)
  front.box(0, 3.13, 2.45, 9, 0.29, 0.18, '#a26146')
  front.box(0, 3.04, 2.56, 8.84, 0.05, 0.08, '#ffd094', true)
  front.glow(0, 2.72, 1.8, 3.4)
  const fascia = m.frame(-1930.51, 988.13, 1.799, y)
  const peak = fascia.pt(0, 10.18, 0)
  for (const s of [-1, 1]) {
    const a = fascia.pt(s * 4.24, 6.12, 0)
    for (const point of [a, peak, fascia.pt(0, 6.12, 0)]) m.shell.vertex(point, '#dbb790')
    m.batch.beam(a, peak, 0.24, bronze, 'box')
    const rear = fascia.pt(0, 11.54, -6.19)
    m.shell.quad(a, fascia.pt(s * 4.24, 8.15, -6.19), rear, peak, '#9b8176', '#bc9a7e')
    front.box(3.94 * s, 3.01, 0.21, 0.36, 6.61, 0.57, pale)
    front.box(3.27 * s, 1.21, 0.29, 0.84, 1.31, 0.19, '#382831')
    front.pane(3.27 * s, 0.65, 1.74, 0.4, 0.66, '#ab9475', '#f8dbac')
    front.box(3.43 * s, 0.34, 1.83, 0.62, 0.86, 0.69, '#a65c41')
    m.tree(...front.at(3.43 * s, 1.83), 1.61, 'shrub', 0.77)
  }
  m.batch.beam(peak, fascia.pt(0, 11.54, -6.19), 0.19, bronze, 'box')
  lancets(fascia, 7.98, 3.51, 9.76, 13, 3.44)
  cross(m.frame(-1930.52, 988.2, 1.799, y), 11.45, 3.39, '#e6b855')
  for (const [a, b] of [
    [8, 9],
    [12, 13],
    [3, 4],
    [13, 0],
  ]) {
    const f = m.edge(p[a], p[b], y),
      n = Math.max(1, Math.floor(f.w / 6))
    for (let i = 0; i < n; i++) {
      const x = f.w * ((i + 0.5) / n - 0.5)
      const face = m.frame(...f.at(x, 0), Math.atan2(p[a][1] - p[b][1], p[b][0] - p[a][0]), y)
      face.box(0, 2.65, 0.02, f.w / n - 0.094, 6.22, 0.098, '#bd8063')
      lancets(face, 1.72, 1.25, 5.28, 3)
      face.box((f.w / n) * 0.46, 2.52, 0.15, 0.19, 6.03, 0.44, '#d0a381')
      for (let j = 0; j < 15; j++)
        face.pane(0, 0.38 + j * 0.35, 0.408 + j * 0.35, 0.082, f.w / n - 0.19, '#9a6657')
    }
  }
  // Small skylight row on the southern pitched plane.
  const roof = m.frame(-1953.04, 994.5, 0.219, y)
  for (let i = -2; i <= 2; i++) roof.box(i * 5.12, 10.63, 2.42, 1.34, 0.7, 1.32, '#8392a1')
  front.paving(0, 4.9, 13.4, 9.9, '#b09884')
  front.paving(0, 11.5, 5.1, 23.1, '#c6b4a1')
  for (const s of [-1, 1]) {
    front.paving(s * 8.3, 12.1, 11.56, 18.4, '#4f7055', true)
    front.bed(s * 6.35, 3.12, 3.65)
  }
  const marker = m.frame(-1922, 977.65, 1.39)
  marker.box(0, 0.61, 0, 6.74, 1.97, 0.92, '#ac6d55')
  marker.box(0, 1.64, 0, 6.96, 0.18, 1.13, '#e2ccac')
  marker.lettering(0, 0.99, 0.47, 6.33, 1.18, 'ST. JOHN THE BAPTIST|CATHOLIC CHURCH', '#764233')
  marker.solid(0, 0, 6.79, 0.94)
  marker.bed(0, 1, 6.3, 1.04, 0.5)
  m.tree(-1928, 971, 10.8)
  m.tree(-1914, 998, 8.7)
  m.shade(-1949, 994, 17.5)
}

function tower(m: Model, x: number, z: number, yaw: number) {
  const t = m.frame(x, z, yaw),
    y = m.ground(x, z)
  const r = 1.74
  t.box(0, 4.59, 0, r * 2, 10.61, r * 2, pale)
  t.box(0, 0.23, 0, 3.82, 1.19, 3.82, '#ae8567')
  t.solid(0, 0, 3.84, 3.84)
  // Four open, chamfered lights. Corner piers carry the cap above them.
  for (let i = 0; i < 4; i++) {
    const f = m.frame(x, z, yaw + (i * Math.PI) / 2, y)
    f.box(0, 5.07, r, 0.93, 8.66, 0.14, red)
    f.box(0, 5.13, r + 0.081, 0.48, 8.4, 0.075, '#912b34')
    f.box(1.37, 11.75, 1.37, 0.74, 3.88, 0.74, pale)
    for (const s of [-1, 1]) {
      f.box(s, 11.75, 1.56, 0.12, 2.33, 0.39, red)
      for (const k of [-1, 1]) {
        const a = f.pt(s * 0.32, 11.75 + k * 1.78, 1.76),
          b = f.pt(s * 1.01, 11.75 + k * 1.1, 1.76)
        m.batch.beam(a, b, 0.16, red, 'box')
        const c = f.pt(s * 1.01, 11.75 + k * 1.79, 1.75)
        for (const p of [a, b, c]) m.shell.vertex(p, pale)
      }
      f.box(0, 11.75 + s * 1.82, 1.76, 0.7, 0.13, 0.14, red)
    }
  }
  for (const h of [9.8, 13.72]) {
    t.box(0, h, 0, 3.79, 0.29, 3.79, pale)
    t.box(0, h + 0.17, 0, 3.88, 0.096, 3.88, red)
  }
  t.box(0, 13.96, 0, 3.39, 0.22, 3.39, '#a98573')
  cross(t, 15.78, 3.91, '#d92e31')
  m.shade(x, z, 3)
}

export function parkVictoria(m: Model, lots: Map<number, Lot>, roofs: Uint16Array) {
  const lot = lots.get(victoria)!,
    p = lot.ring,
    y = lot.base!
  m.fitted(lot, roofs, '#f3dac3')
  const annex = lots.get(hall)!
  m.fitted(annex, roofs, '#dbcab8')
  const wing = m.edge(annex.ring[2], annex.ring[3], annex.base!)
  for (const h of [0, 2.39]) wing.glass(0, 10.56, 0.68 + h, 2.26 + h, 7, '#623539')
  wing.box(0, 2.68, 0.19, 11.9, 0.22, 0.42, red)
  const side = m.edge(annex.ring[1], annex.ring[2], annex.base!)
  for (let i = -2; i <= 2; i++) side.glass(i * 8, 6.6, 0.91, 2.83, 4, bronze)
  for (const [a, b] of [
    [5, 4],
    [6, 5],
    [10, 9],
    [11, 10],
    [12, 11],
    [4, 3],
    [1, 0],
    [0, 16],
  ]) {
    const f = m.edge(p[a], p[b], y)
    const n = Math.ceil(f.w / 5.7),
      pitch = f.w / n
    f.box(0, 0.34, 0.05, f.w, 1.35, 0.22, '#a88775')
    for (let i = 0; i < n; i++) {
      const x = pitch * (i + 0.5) - f.w / 2
      f.box(x, 3.01, 0.069, pitch * 0.69, 4.02, 0.195, '#98403e')
      f.glass(x, pitch * 0.54, 1.37, 4.34, 3, '#5c3936', 0.21, 4)
      f.box(x, 4.75, 0.283, pitch * 0.73, 0.14, 0.62, pale)
    }
  }
  const entry = m.edge(p[8], p[7], y)
  entry.doors(0, 0.17, red)
  entry.canopy(0, 0, 5.1, 1.5, 3.11, red, pale)
  entry.lettering(0, 3.79, 0.18, 4.49, 0.76, 'PARK VICTORIA', red)
  entry.glow(0, 2.7, 1.27)
  entry.paving(0, 5.3, 6.4, 11.8)
  entry.paving(0, 10, 2.6, 10.9)
  entry.bed(-4.06, 3, 2.93)
  // Approximate the small front tower and diagonal stone-faced sign in NAIP.
  tower(m, 596, 1394.3, 1.8)
  const marker = m.frame(595.16, 1380.9, 1.76)
  marker.box(0, 0.89, 0, 5.38, 2.81, 1.02, '#a98368')
  for (let i = 0; i < 8; i++)
    for (let j = 0; j < 7; j++) {
      const tone = ['#b69275', '#a98769', '#c5a981', '#d6b493'][(i * 3 + j * j + i * j) % 4]
      marker.box((i - 3.5) * 0.672, 0.16 + 0.33 * j, 0, 0.65, 0.312, 1.1, tone)
    }
  marker.box(0, 2.34, 0, 5.67, 0.2, 1.31, pale)
  marker.box(0, 1.33, 0.56, 4.46, 1.74, 0.19, '#4b3e42')
  marker.lettering(0, 1.83, 0.67, 4.31, 0.57, 'PARK VICTORIA BAPTIST CHURCH', '#e9d3b6', '#711c24')
  marker.lettering(0, 1.03, 0.67, 4.31, 0.91, 'W E L C O M E', '#301f33', '#ffd073')
  marker.solid(0, 0, 5.45, 1.12)
  marker.bed(0, 0.97, 5.77, 1.15, 0.49)
  const lawn = m.frame(588, 1371, 0.16)
  lawn.paving(0, 0, 32, 23.84, '#577554', true)
  lawn.paving(-2, -2, 32, 2.4, '#c9bbaa')
  lawn.paving(-9.6, 3, 1.91, 10.5, '#c9bbaa')
  const apron = m.frame(603.8, 1399, 0.16)
  apron.paving(0, 0, 34, 7.1, '#565465')
  apron.paving(1, -5.4, 11.8, 5, '#565465')
  for (let i = -1; i <= 2; i++) apron.paving(i * 2.85, -5.4, 0.14, 4.81, '#c9c5c0')
  m.shade(578, 1392, 16.2)
  entry.bed(-6.3, 0.29, 3.44, 1.36)
  m.frame(593.6, 1396.1, 1.41).bed(0, 0.86, 4.28)
  m.frame(580, 1373, 0.14).bed(0, 0, 12.5)
}
