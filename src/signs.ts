import * as T from 'three'
import { Batches } from './batch'
import { hazeTexture } from './roadster'
const glow = hazeTexture()
const users = new Map<string, number>()
const m = new Map<string, T.MeshBasicMaterial>()
export function halo(
  batch: Batches,
  x: number,
  y: number,
  z: number,
  size: number,
  col = '#ffbb66',
  amount = 0.63,
) {
  const sprite = new T.Sprite(
    new T.SpriteMaterial({
      map: glow,
      color: col,
      opacity: amount,
      blending: T.AdditiveBlending,
      depthWrite: false,
    }),
  )
  sprite.scale.setScalar(size)
  sprite.position.set(x, y, z)
  batch.attach(sprite)
}
export function sign(
  batch: Batches,
  x: number,
  y: number,
  z: number,
  yaw: number,
  w: number,
  h: number,
  text: string,
  bg = '#11625c',
  fg = '#ffffe7',
  font = 'bold',
  border = true,
) {
  const key = [w, h, text, bg, fg, font, border].join('/')
  if (!m.has(key)) {
    const c = document.createElement('canvas')
    c.width = 512
    c.height = Math.round((c.width * h) / w)
    const g = c.getContext('2d')!
    g.fillStyle = bg
    g.fillRect(0, 0, c.width, c.height)
    if (border) {
      g.strokeStyle = fg
      g.lineWidth = c.height * 0.035
      g.strokeRect(c.height * 0.071, c.height * 0.071, c.width - c.height * 0.142, c.height * 0.858)
    }
    g.fillStyle = fg
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    const lines = text.split('|')
    lines.forEach((line, i) => {
      const sz = (c.height * (border ? 0.72 : 0.86)) / lines.length
      g.font = font + ' ' + sz + 'px Barlow, Arial'
      g.fillText(
        line,
        c.width / 2,
        c.height * (0.5 + ((i - (lines.length - 1) / 2) * 0.85) / lines.length) - sz * 0.04,
        c.width * 0.91,
      )
    })
    const map = new T.CanvasTexture(c)
    map.colorSpace = T.SRGBColorSpace
    map.anisotropy = 4
    m.set(key, new T.MeshBasicMaterial({ map }))
  }
  const o = new T.Mesh(new T.PlaneGeometry(w, h), m.get(key))
  users.set(key, (users.get(key) ?? 0) + 1)
  o.userData.release = () => {
    const n = users.get(key)! - 1
    if (n) users.set(key, n)
    else {
      users.delete(key)
      o.material.map?.dispose()
      o.material.dispose()
      m.delete(key)
    }
  }
  o.position.set(x, y, z)
  o.rotation.y = yaw
  batch.attach(o)
  return o
}
export function streetName(name: string) {
  return name
    .replace('North ', 'N ')
    .replace('South ', 'S ')
    .replace('East ', 'E ')
    .replace(' Boulevard', ' Blvd')
    .replace(' Avenue', ' Ave')
    .replace(' Street', ' St')
    .replace(' Drive', ' Dr')
    .replace(' Road', ' Rd')
    .replace(' Court', ' Ct')
    .replace(' Lane', ' Ln')
}
