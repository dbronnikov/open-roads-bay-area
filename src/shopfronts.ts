import { food, type Merchant, type Center } from './commerce'
import type { Batches } from './batch'
import type { Terrain, Lot } from './map'
import type { Flat } from './ground'
import { glazing } from './storefronts'
import { sign } from './signs'

type Block = (x: number, z: number, w: number, d: number, yaw?: number) => void
const ink = '#343446',
  ivory = '#fff0d2',
  sand = '#dfc3a5',
  gold = '#ffcc75'
const finishes = [
  ['#c89d7c', '#794847', '#ecd6bb'],
  ['#b98a77', '#53374a', '#ead0a6'],
  ['#e1c4a5', '#9d5141', '#ece1cb'],
  ['#8b8382', '#404756', '#cac6bd'],
  ['#dbb391', '#3e5d65', '#ffe3bb'],
  ['#bd9988', '#66524d', '#dfd2c2'],
]
const brands: [RegExp, string, string?][] = [
  [/starbucks|whole foods|o.?reilly|subway|dollar tree/i, '#13624b'],
  [/fedex|planet fitness|metro by/i, '#41286c'],
  [
    /chase|bank of america|old navy|ross|pet.?smart|citi(bank)?|credit union|goodwill|us bank|ihop/i,
    '#184d91',
  ],
  [/shell|mcdonald|in-n-out|wendy|el pollo|denny/i, '#ab2837', '#ffdb6c'],
  [/panda express|staples|chick-fil|cvs|kfc|michael.s|chipotle|five guys/i, '#b12639'],
  [/t-mobile|baskin/i, '#b21c69'],
  [/at&t|ice cream|jamba/i, '#127998'],
  [/peet|panera|coffee|bagel/i, '#4b3831', '#f6d298'],
  [/ace hardware|trader joe|walgreens|daiso/i, '#ffedce', '#a32537'],
]
function hash(s: string) {
  let k = 3
  for (const l of s) k = (Math.imul(k, 31) + l.charCodeAt(0)) | 0
  return k >>> 0
}
function paint(m: Merchant, k: number) {
  for (const [test, bg, fg] of brands) if (test.test(m.name)) return [bg, fg ?? ivory]
  const warm = food.has(m.kind)
  const options = warm
    ? ['#a83637', '#732333', '#146260', '#994322', '#49302e', '#315045', '#632a36']
    : ['#25586d', '#343553', '#206071', '#754459', '#e8d7b4', '#31537b', '#704256']
  const bg = options[k % options.length]
  return [bg, bg === '#e8d7b4' ? ink : warm && k % 4 === 0 ? gold : ivory]
}
function lines(name: string, limit: number) {
  const words = name.replaceAll('|', ' ').trim()
  if (words.length < limit || !words.includes(' ')) return words
  const half = words.length / 2
  const split = [...words.matchAll(/ /g)].sort(
    (a, b) => Math.abs(a.index! - half) - Math.abs(b.index! - half),
  )[0].index!
  return words.slice(0, split) + '|' + words.slice(split + 1)
}

// A continuous treatment across suites in each strip. Each window, door,
// pier and awning is instanced, leaving just the shop lettering unique.
export function storefronts(batch: Batches, map: Terrain, lots: Lot[], decor: Flat, block: Block) {
  glazing(batch)
  for (const lot of lots)
    for (const m of lot.suites ?? []) {
      if (!m.front) continue
      const [x, z, yaw, w] = m.front
      const k = hash(m.id),
        style = hash(m.center ?? String(lot.osmId)) % finishes.length
      const [stucco, cap, trim] = finishes[style],
        [bg, fg] = paint(m, k)
      const s = Math.sin(yaw),
        c = Math.cos(yaw),
        y = map.height(x, z),
        add = batch.frame(x, y, z, yaw)
      // Two bespoke Milpitas Square galleries already have a deep canopy.
      if (lot.osmId === 129081203 || lot.osmId === 129081204) {
        if (/Sumiya Bento|Classic Guilin|Tasty Pot|99 Ranch/.test(m.name)) continue
        const h = 3.45
        add('box', 0, h, 1.36, w, 0.99, 2.65, bg)
        sign(
          batch,
          x + s * 2.7,
          y + h,
          z + c * 2.7,
          yaw,
          w - 0.07,
          0.94,
          lines(m.name, Math.max(15, w * 2)),
          bg,
          fg,
          'bold',
          false,
        )
        continue
      }
      const height = (lot.base ?? y) - y + (lot.survey ?? lot.height ?? 6)
      const office =
        /company|hotel|office|works|industrial|factory|research|financial|laboratory|engineer|storage|^it$/.test(
          m.kind,
        )
      const major = w > 13 && height > 5.9 && !office
      const h = office ? 3.95 : major ? 5.74 : Math.max(4.35, Math.min(5.2, height - 0.24))
      const span = Math.min(w - 0.36, Math.max(4.2, m.name.length * (major ? 0.91 : 0.63)))
      const tall = major ? 1.66 : office ? 1.02 : Math.min(1.35, h - 3.13)
      const top = office ? Math.min(7.8, Math.max(3.6, height - 1.3)) : h - tall * 0.5 - 0.19
      if (!office) {
        // A solid reveal masks procedural windows behind the shop glass.
        add('box', 0, (h - 1) / 2, 0.12, w, h + 1, 0.34, stucco)
        add('box', 0, 1.33, 0.32, w - 0.22, 2.93, 0.12, ink)
        const bays = Math.max(1, Math.floor((w - 0.26) / 2.7))
        const pitch = (w - 0.26) / bays
        const door = k % 3 === 1 ? Math.floor(bays / 2) : k % 3 === 0 ? 0 : bays - 1
        for (let j = 0; j < bays; j++) {
          const u = (j + 0.5 - bays * 0.5) * pitch
          const entry = door === j
          const display = entry
            ? 3
            : food.has(m.kind)
              ? 8 + ((k + j) % 3)
              : m.kind === 'clothes'
                ? 4 + (j % 2)
                : [0, 1, 6, 2, 7][(k + j) % 5]
          batch.shape(
            'display' + display,
            x + c * u + s * 0.408,
            y + (entry ? 1.3 : 1.51),
            z - s * u + c * 0.408,
            pitch - 0.12,
            entry ? 2.7 : 2.34,
            1,
            '#fff',
            yaw,
          )
          if (!entry) add('box', u, 0.19, 0.44, pitch - 0.06, 0.32, 0.22, trim)
          if (j > 0) add('box', u - pitch * 0.5, 1.41, 0.415, 0.09, 2.85, 0.13, ink)
          add('box', u, 2.83, 0.68, Math.min(1.43, pitch - 0.25), 0.055, 0.22, '#ffe2b8', 0, true)
        }
        for (const f of [-1, 1]) {
          const u = f * (w * 0.5 - 0.094)
          add('box', u, 1.27, 0.38, 0.235, 3.88, 0.58, trim)
          add('box', u, 0.15, 0.41, 0.265, 1.08, 0.65, cap)
        }
        const depth = major ? 1.76 : style % 2 ? 1.23 : 0.96
        add('box', 0, 2.98, depth * 0.5 + 0.26, w, 0.24, depth + 0.17, cap)
        add('box', 0, 2.97, depth + 0.36, w, 0.18, 0.11, k % 2 === 0 ? bg : trim)
        if (food.has(m.kind) && k % 4 === 0)
          for (let j = 0.22; j < w; j += 0.6)
            add('box', j - w / 2, 2.96, depth + 0.43, 0.21, 0.2, 0.04, ivory)
        add('box', 0, h, 0.17, w + 0.04, 0.17, 0.78, cap)
        if (style === 2 || style === 0) {
          add('hip', 0, h + 0.07, -0.23, w, 0.48, 1.79, cap)
          for (const j of [0, 1, 2])
            add('box', 0, h + 0.13 + 0.11 * j, 0.63 - 0.21 * j, w - 0.37 * j, 0.045, 0.067, '#704046')
        }
        if (major) {
          const wide = Math.min(w - 0.6, span + 1.6)
          add('box', 0, h - 0.98, 0.4, wide, 2.4, 0.54, trim)
          add('box', 0, h + 0.2, 0.4, wide + 0.35, 0.22, 0.98, cap)
          for (const f of [-1, 1]) add('box', f * (wide * 0.5 - 0.14), h - 1, 0.73, 0.18, 2.3, 0.15, cap)
        }
        block(x + s * 0.31, z + c * 0.31, w, 0.62, yaw)
        decor.paving.push({ x: x + s * 0.94, z: z + c * 0.94, w, d: 1.9, yaw: -yaw, color: '#ad9d93' })
      }
      const depth = major ? 0.98 : office ? 0.51 : 0.63
      const title = lines(m.name, Math.max(14, span * 1.96))
      add('box', 0, top, depth - 0.16, span + 0.12, tall + 0.1, 0.29, ink)
      sign(
        batch,
        x + s * depth,
        y + top,
        z + c * depth,
        yaw,
        span,
        tall,
        k % 3 === 0 ? title.toUpperCase() : title,
        bg,
        fg,
        'bold',
        k % 4 === 1,
      )
    }
}

// One two-sided monument per suitable site. A single canvas per panel
// keeps all four tenants readable without a separate draw for every name.
export function monuments(batch: Batches, map: Terrain, centers: Center[], decor: Flat, block: Block) {
  for (const a of centers) {
    if (!a.board) continue
    const [x, z, yaw] = a.board
    if (map.parking?.stationAt(x, z)) continue
    const y = map.height(x, z),
      add = batch.frame(x, y, z, yaw)
    const [stone, accent, trim] = finishes[hash(a.id) % finishes.length]
    const w = a.count >= 10 ? 5.6 : 4.45
    const tenants = a.tenants ?? []
    const height = 1.4 + 0.69 * tenants.length
    add('box', 0, 0.18, 0, w + 0.65, 1.24, 1.36, stone)
    add('box', 0, height * 0.5 + 0.77, 0, w + 0.26, height, 0.66, ink)
    for (const f of [-1, 1]) {
      add('box', f * w * 0.5, height * 0.5 + 0.77, 0, 0.35, height + 0.18, 0.98, trim)
      add('box', f * w * 0.5, height + 1, 0, 0.53, 0.24, 1.13, accent)
    }
    add('box', 0, height + 0.83, 0, w + 0.63, 0.2, 1.03, accent)
    add('box', 0, height + 0.7, 0, w - 0.25, 0.072, 0.89, gold, 0, true)
    for (const t of [yaw, yaw + Math.PI]) {
      const panel = (h: number, rise: number, label: string, bg: string, fg: string) =>
        sign(
          batch,
          x + Math.sin(t) * 0.36,
          y + h,
          z + Math.cos(t) * 0.36,
          t,
          w - 0.38,
          rise,
          label,
          bg,
          fg,
          'bold',
          false,
        )
      panel(
        height + 0.04,
        1.22,
        lines(a.name.toUpperCase().replace(' SHOPPING CENTER', ''), 15),
        accent,
        ivory,
      )
      if (tenants.length)
        panel(0.79 + 0.345 * tenants.length, 0.68 * tenants.length, tenants.join('|'), ivory, ink)
    }
    block(x, z, w + 0.65, 1.36, yaw)
    decor.shadows.push([x, z, w * 0.67])
  }
}
