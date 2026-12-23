import * as T from 'three'
import type { Batches } from './batch'
import { yaw } from './sportsSolar'

// One small local atlas and one mesh. Nothing fetched, no additional
// reflection pass, and no exposed interior behind the glass.
export const pools = [
  [-0.12, 41.46, 13.56, 25, 6],
  [23.06, 41.15, 22.86, 13.42, 6],
  [26, 26.7, 12, 5.7, 0],
]

export function sportsFinish(batch: Batches, base: number, day: boolean) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 512
  const ctx = canvas.getContext('2d')!
  const positions: number[] = [],
    uv: number[] = []
  function vertex(x: number, y: number, z: number, u: number, v: number) {
    positions.push(x, y, z)
    uv.push(u / 512, 1 - v / 512)
  }
  function face(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    top: number,
    bottom: number,
    flat = false,
  ) {
    for (const [i, j] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [0, 1],
      [1, 0],
      [1, 1],
    ]) {
      const offset = h * (j - 0.5)
      vertex(
        x + w * (0.5 - i),
        y - (flat ? 0 : offset),
        z + (flat ? offset : 0),
        2 + 508 * i,
        top + (bottom - top) * j,
      )
    }
  }

  // Small gold inscription on the blue header in the city's entry photograph.
  ctx.font = '75px Georgia, serif'
  ctx.textAlign = 'center'
  ctx.shadowColor = '#161e33'
  ctx.shadowBlur = 3
  ctx.shadowOffsetY = 4
  ctx.fillStyle = day ? '#e9d9b4' : '#ffdf9f'
  ctx.fillText('Sports Center', 256, 70, 488)
  ctx.shadowColor = 'transparent'
  face(43, 3.005, -7.548, 2.12, 0.38, 0, 92)

  // Broken tree and sky reflections. Door rails, reveals and pulls are solids.
  let seed = 1325
  const random = () => (seed = Math.imul(16807, seed) >>> 0) / 4294967296
  const glass = ctx.createLinearGradient(0, 104, 0, 332)
  glass.addColorStop(0, day ? '#293240' : '#1c2131')
  glass.addColorStop(0.37, day ? '#7993a2' : '#354059')
  glass.addColorStop(0.64, day ? '#515d60' : '#5e4a43')
  glass.addColorStop(1, day ? '#31343b' : '#211f2e')
  ctx.fillStyle = glass
  ctx.fillRect(0, 100, 512, 234)
  for (const x of [5, 138, 353, 503]) {
    ctx.fillStyle = '#17253097'
    ctx.fillRect(x, 121, 8, 117)
    for (let j = 0; j < 100; j++) {
      const r = 8 + random() * 16
      ctx.fillStyle = j % 3 ? '#172b3377' : '#4c564830'
      ctx.beginPath()
      ctx.arc(x + random() * 158 - 79, 129 + random() * 61, r, 0, 2 * Math.PI)
      ctx.fill()
    }
  }
  for (const x of [123, 377]) {
    const glow = ctx.createRadialGradient(x, 195, 2, x, 195, 89)
    glow.addColorStop(0, day ? '#f7d493bb' : '#fff0bd')
    glow.addColorStop(0.2, day ? '#fcc68344' : '#fcbd68bc')
    glow.addColorStop(1, '#ffc05f00')
    ctx.fillStyle = glow
    ctx.fillRect(x - 90, 106, 180, 177)
  }
  face(43.04, 1.42, -5.582, 5.67, 2.54, 105, 329)

  const water = ctx.createLinearGradient(0, 338, 0, 512)
  water.addColorStop(0, day ? '#29768b' : '#104057')
  water.addColorStop(0.58, day ? '#58bec6' : '#1a7882')
  water.addColorStop(1, day ? '#368998' : '#124661')
  ctx.fillStyle = water
  ctx.fillRect(0, 338, 512, 174)
  for (let i = 0; i < 1800; i++) {
    ctx.fillStyle = i % 3 ? '#d9ffff30' : '#08425d39'
    ctx.fillRect(random() * 512, 339 + random() * 172, 1 + random() * 10, 1)
  }
  for (const [u, v, w, d] of pools) face(u, 0.535, v, w, d, 357, 510, true)

  // Blue and white backstroke flags on the outdoor lap pools.
  for (const [u, v, w, d] of pools.slice(0, 2))
    for (const end of [-1, 1]) {
      const long = d > w,
        edge = end * (Math.max(w, d) / 2 - 5),
        half = Math.min(w, d) / 2 + 0.5
      const flag = (x: number, y: number, blue: boolean) => {
        vertex(
          u + (long ? x : edge),
          y + (0.25 * x * x) / (half * half),
          v + (long ? edge : x),
          blue ? 12 : 42,
          348,
        )
      }
      for (let i = 0; i < 24; i++) {
        const x = half * ((i + 0.5) / 12 - 1),
          blue = i % 2 === 0
        flag(x - 0.257, 2.54, blue)
        flag(x + 0.257, 2.54, blue)
        flag(x, 2.21, blue)
      }
    }
  ctx.fillStyle = '#254da2'
  ctx.fillRect(0, 343, 19, 10)
  ctx.fillStyle = '#fcf3db'
  ctx.fillRect(34, 343, 16, 10)
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  const mesh = new T.Mesh(geo, new T.MeshBasicMaterial({ map, alphaTest: 0.24, side: T.DoubleSide }))
  mesh.position.set(47.38, base, -270.65)
  mesh.rotation.y = yaw
  mesh.userData.release = () => {
    map.dispose()
    mesh.material.dispose()
  }
  batch.attach(mesh)
}
