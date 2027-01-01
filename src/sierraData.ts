// Derived cover probabilities and transverse ground profiles. Positions are
// local metres. The cover is a set of classes, with no source image pixels.
import * as T from 'three'
import { bucket, local, put } from './map.ts'
import { sierraClear } from './sierraLandmarks.ts'
import { clearFields } from './sierraFields.ts'

export const clearVerge = (x: number, z: number, r = 0) => sierraClear(x, z, r) || clearFields(x, z, r)
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export function randomAt(seed: number) {
  let n = (Math.imul(seed ^ 0x239d8af, 0x5913b) ^ (seed >>> 5)) | 0
  return () => {
    n = (Math.imul(n ^ (n >>> 16), 0x45d9f3b) + 0x5f356495) | 0
    return (n >>> 0) / 4294967296
  }
}
export type Section = {
  x: number
  z: number
  nx: number
  nz: number
  half: number
  s: number
  side: { cut: number; channel: number; drop: number; pitch: number }[]
}
export type Cover = { trees: number; scrub: number; soil: number; weight: number }
export type Habitat = {
  sections: Section[]
  bins: Map<number, Section[]>
  at: (x: number, z: number) => Cover
  uniforms: Record<string, T.IUniform>
}
function blankTexture(a: number) {
  const tex = new T.DataTexture(new Uint8Array([0, 0, 0, a]), 1, 1, T.RGBAFormat)
  tex.magFilter = tex.minFilter = T.LinearFilter
  tex.needsUpdate = true
  return tex
}

const defaultUniforms: Record<string, T.IUniform> = {
  svCover: { value: blankTexture(0) },
  svShadows: { value: blankTexture(255) },
  svRect: { value: new T.Vector4(0, 0, 0, 0) },
  svCenter: { value: new T.Vector2(-1e5, -1e5) },
  svDay: { value: typeof location !== 'undefined' && location.search.includes('daylight') ? 1 : 0 },
}

export let habitat: Habitat = {
  sections: [],
  bins: new Map<number, Section[]>(),
  at: () => ({ trees: 0, scrub: 0, soil: 0, weight: 0 }),
  uniforms: defaultUniforms,
}

let habitatLoaded = false
export const isHabitatLoaded = () => habitatLoaded

export async function loadVerges() {
  if (habitatLoaded) return
  const f = await fetch('./data/regions/sierra-verges.bin')
  if (!f.ok || !f.body) throw Error('Missing Sierra cover')
  const bytes = new Uint8Array(
    await new Response(f.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
  )
  const [a, b, x, z, w, h, n, start] = new Int16Array(bytes.buffer, 0, 8)
  if (a !== 0x5653 || b !== 0x3130 || w < 1 || h < 1 || n < 1 || bytes.length !== 16 + w * h * 2 + n * 16)
    throw Error('Corrupt Sierra cover')
  const field = new Uint8Array(4 * w * h)
  const codes = bytes.subarray(16, 16 + w * h),
    mask = bytes.subarray(16 + w * h, 16 + 2 * w * h)
  for (let i = 0; i < w * h; i++) {
    if (!mask[i]) continue
    const v = codes[i],
      k = i * 4
    field[k] = Math.round(((v >> 5) * 255) / 7)
    field[k + 1] = ((v >> 3) & 3) * 85
    field[k + 2] = Math.round(((v & 7) * 255) / 7)
    field[k + 3] = mask[i]
  }
  const tex = new T.DataTexture(field, w, h, T.RGBAFormat)
  tex.magFilter = tex.minFilter = T.LinearFilter
  tex.needsUpdate = true
  const sections: Section[] = [],
    bins = new Map<number, Section[]>()
  const records = new Uint16Array(bytes.buffer, 16 + 2 * w * h)
  for (let i = 0; i < n; i++) {
    const j = i * 8,
      yaw = (records[j + 2] * 2 * Math.PI) / 65535 - Math.PI
    const side = [j + 4, j + 6].map((k) => ({
      cut: (records[k] & 255) / 255,
      channel: (records[k] >> 8) / 255,
      drop: (records[k + 1] & 255) / 255,
      pitch: ((records[k + 1] >> 8) / 255 - 0.5) * 2.8,
    }))
    const q = {
      x: x + records[j] / 6,
      z: z + records[j + 1] / 6,
      nx: Math.cos(yaw),
      nz: Math.sin(yaw),
      half: records[j + 3] / 100,
      s: start + i * 4,
      side,
    }
    sections.push(q)
    put(bins, bucket(q.x, q.z), q)
  }
  function at(u: number, v: number) {
    const i = Math.round((u - x) * 0.2),
      j = Math.round((v - z) * 0.2)
    if (i < 0 || j < 0 || i >= w || j >= h) return { trees: 0, scrub: 0, soil: 0, weight: 0 }
    const k = (i + j * w) * 4
    return {
      trees: field[k] / 255,
      scrub: field[k + 1] / 255,
      soil: field[k + 2] / 255,
      weight: field[k + 3] / 255,
    }
  }
  // Mutate shared uniform objects in place so already-compiled shaders pick up
  // the real cover/rect textures without recompiling or losing references.
  defaultUniforms.svCover.value = tex
  ;(defaultUniforms.svRect.value as T.Vector4).set(x - 2.5, z - 2.5, 1 / (w * 5), 1 / (h * 5))
  defaultUniforms.svDay.value = location.search.includes('daylight') ? 1 : 0
  habitat = {
    at,
    bins,
    sections,
    uniforms: defaultUniforms,
  }
  habitatLoaded = true
}

// The canvas already follows the draped pavement. Tie shoulder marks to the
// same local coordinates on every resolution and across the 192 m tile edges.
export function paintVerge(
  ctx: CanvasRenderingContext2D,
  x: number,
  z: number,
  size: number,
  n: number,
  wear = false,
) {
  if (!habitat || x + size < 1150) return
  const close = n / size >= 4
  if (wear && !close) return
  const cells = local(habitat.bins, x + size * 0.5, z + size * 0.5, size * 0.5 + 20)
  if (!cells.length) return
  ctx.save()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const q of cells) {
    if (q.x < x - 19 || q.x > x + size + 19 || q.z < z - 19 || q.z > z + size + 19 || q.x < 1300) continue
    const draw = randomAt(53573 + q.s)
    const { nx, nz } = q
    ctx.setTransform(
      (n / size) * nz,
      (-n / size) * nx,
      (n / size) * nx,
      (n / size) * nz,
      ((q.x - x) * n) / size,
      ((q.z - z) * n) / size,
    )
    for (let i = 0; i < 2; i++) {
      const sign = i * 2 - 1,
        { cut, channel, drop } = q.side[i]
      if (!wear) {
        const bank = sign * q.half
        const earth = (width: number, offset: number, color: string, drift: number) => {
          ctx.strokeStyle = color
          ctx.lineWidth = width
          ctx.beginPath()
          ctx.moveTo(-2.33, bank + offset * sign)
          ctx.lineTo(0, bank + (offset + drift) * sign)
          ctx.lineTo(2.33, bank + offset * sign)
          ctx.stroke()
        }
        earth(1.43 + cut * 0.76 + draw() * 0.65, 0.14, '#976f4b', draw() * 0.29)
        earth(0.55 + draw() * 0.48, 0.13, '#927b54', draw() * 0.22)
        if (channel > 0.06 || cut > 0.16) {
          const k = channel * 0.85 + cut * 0.23
          earth(0.68 + k, 1.52, 'rgba(67,53,43,' + (0.19 + k * 0.35) + ')', 0.15)
          earth(0.18 + k * 0.22, 1.44, 'rgba(47,42,38,' + (0.11 + k * 0.38) + ')', 0.2)
        }
        if (!close) continue
        for (let j = 0; j < 23; j++) {
          ctx.fillStyle = draw() < 0.5 ? '#72523ebe' : '#b69b56af'
          ctx.fillRect(
            4 * draw() - 2,
            bank + sign * (draw() * (1.14 + drop * 0.24)),
            0.04 + draw() * 0.23,
            0.04 + draw() * 0.1,
          )
        }
      } else {
        // Slightly lighter wheel paths, longitudinal patching, fine seal lines.
        for (const offset of [-0.79, 0.77]) {
          ctx.strokeStyle = '#96908416'
          ctx.lineWidth = 0.41 + draw() * 0.12
          ctx.beginPath()
          ctx.moveTo(-2.18, sign * q.half * 0.47 + offset)
          ctx.lineTo(2.18, sign * q.half * 0.47 + offset)
          ctx.stroke()
        }
        if (draw() < 0.46) {
          const side = draw() < 0.64
          let along = draw() * 3 - 1.5,
            lateral = sign * (0.63 + draw() * (q.half - 1.53))
          ctx.strokeStyle = draw() > 0.18 ? '#2723319a' : '#777483a0'
          ctx.lineWidth = 0.037 + draw() * 0.049
          ctx.beginPath()
          ctx.moveTo(along, lateral)
          for (let j = 0; j < 12; j++) {
            along += side ? draw() * 0.43 : draw() * 0.36 - 0.18
            lateral += side ? draw() * 0.28 - 0.14 : -sign * 0.15 * draw()
            if (Math.abs(lateral) > q.half - 0.8 || Math.abs(lateral) < 0.27) break
            ctx.lineTo(along, lateral)
            if (draw() < 0.14) {
              ctx.lineTo(along + 0.15, lateral - 0.1)
              ctx.lineTo(along + 0.39, lateral - 0.13)
              ctx.moveTo(along, lateral)
            }
          }
          ctx.stroke()
        }
      }
    }
  }
  ctx.restore()
}
