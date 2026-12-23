import * as T from 'three'
import type { Batches } from './batch'

// Handmade S-tile courses. The long rolls catch a narrow highlight on the
// convex half, the concave half is darker, and each row casts a short lip.
function clay() {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')!
  const colors = ['#ad593e', '#974733', '#b6664b', '#8f453b', '#b25e40', '#c07356', '#99503d']
  for (let i = 0; i < 12; ++i)
    for (let j = 0; j < 8; ++j) {
      const x = (256 * i) / 12,
        y = j * 32
      g.fillStyle = colors[(i * i + 19 * j + i * j) % colors.length]
      g.fillRect(x, y, 22.5, 33)
      const roll = g.createLinearGradient(x, 0, x + 256 / 12, 0)
      for (const [k, tint] of [
        [0, '#3114179e'],
        [0.15, '#431b1c55'],
        [0.41, '#ffe7c225'],
        [0.61, '#ffcc894d'],
        [0.77, '#41181133'],
        [1, '#3215168c'],
      ] as const)
        roll.addColorStop(k, tint)
      g.fillStyle = roll
      g.fillRect(x, y, 22, 32)
      g.fillStyle = '#3d161b91'
      g.fillRect(x, y, 22, 3)
      g.fillStyle = '#ffd18d72'
      g.fillRect(x, y + 30, 22, 1.5)
    }
  const texture = new T.CanvasTexture(c)
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

// Distinct eave-to-parapet sections measured on the 3DEP return cloud,
// not a hipped roof over the whole L. The middle of the roof is open.
export function bankRoof(batch: Batches, x: number, y: number, z: number, yaw: number) {
  const positions: number[] = [],
    uv: number[] = [],
    tint: number[] = []
  const frame = batch.frame(x, y, z, yaw)
  const c = Math.cos(yaw),
    s = Math.sin(yaw)
  const plaster = '#efe3cc',
    clayEdge = '#834837',
    metal = '#71625f'
  function section(u: number, v: number, a: number, w: number, low: number, run: number, top: number) {
    const cs = Math.cos(a),
      sn = Math.sin(a)
    const add = batch.frame(x + c * u + s * v, y, z - s * u + c * v, yaw + a)
    function vertex(k: number, t: number, tile: boolean, h: number) {
      const p = (k * w) / 2,
        d = -run * t
      positions.push(u + p * cs + d * sn, h, v - p * sn + d * cs)
      uv.push((p + w / 2) / 2.67, (t * Math.hypot(run, top - low)) / 3.04)
      const color = tile ? 1 : 0.52
      tint.push(color, color, color)
    }
    for (const [k, t] of [
      [-1, 0],
      [1, 0],
      [1, 1],
      [-1, 0],
      [1, 1],
      [-1, 1],
    ])
      vertex(k, t, true, low + t * (top - low))
    add('box', 0, low - 0.165, -run / 2, w, 0.24, run + 0.07, '#857365')
    add('box', 0, low - 0.135, -0.02, w + 0.1, 0.284, 0.21, plaster)
    add('box', 0, low + 0.017, 0.038, w + 0.09, 0.084, 0.13, clayEdge)
    add('box', 0, top - 0.29, -run, w, 0.56, 0.17, plaster)
    add('box', 0, top + 0.014, -run, w + 0.04, 0.098, 0.212, metal)
    for (const side of [-1, 1]) {
      vertex(side, 0, false, low)
      vertex(side, 1, false, low)
      vertex(side, 1, false, top)
      const at = (t: number) => {
        const p = (w / 2) * side,
          d = -run * t
        return [
          x + c * u + s * v + Math.cos(a + yaw) * p + Math.sin(a + yaw) * d,
          y + low + (top - low) * t,
          z - s * u + c * v - Math.sin(a + yaw) * p + Math.cos(a + yaw) * d,
        ]
      }
      batch.beam(at(0), at(1), 0.137, plaster, 'box')
    }
  }
  // (u,v) is the midpoint of the lower lip. NE wing and inner elbow
  // have separate high points, with a short exposed parapet in between.
  section(-5.62, 12.08, 0, 18.38, 2.96, 4.45, 6.4)
  section(3.61, 1.93, Math.PI / 2, 11.4, 3.55, 3.21, 6.42)
  section(18.11, -8.24, Math.PI / 2, 10.26, 3.13, 4.51, 6.36)
  section(-5.87, -17.78, Math.PI, 20.22, 2.82, 4.54, 6.34)
  section(-16.02, -0.78, -Math.PI / 2, 25.81, 3.65, 3.43, 6.4)
  frame('box', 9.08, 5.47, -3.68, 9.59, 1.74, 0.35, plaster)
  frame('box', 9.08, 5.47, -13.22, 9.59, 1.74, 0.35, plaster)
  for (const v of [-3.68, -13.22]) frame('box', 9.08, 6.36, v, 9.68, 0.087, 0.41, metal)
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.setAttribute('color', new T.Float32BufferAttribute(tint, 3))
  geo.computeVertexNormals()
  const mesh = new T.Mesh(
    geo,
    new T.MeshLambertMaterial({ map: clay(), side: T.DoubleSide, vertexColors: true }),
  )
  mesh.position.set(x, y, z)
  mesh.rotation.y = yaw
  batch.attach(mesh)
}
