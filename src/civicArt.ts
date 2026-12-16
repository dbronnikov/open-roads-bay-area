import * as T from 'three'
import type { Batches } from './batch'

// Local +Z faces the walk. All bronze sections share a single faceted mesh.
export function civicStatue(batch: Batches, x: number, y: number, z: number, yaw: number) {
  const add = batch.frame(x, y, z, yaw)
  add('box', 0, 0.55, 0, 1.35, 1.5, 1.35, '#e6d6b9')
  add('box', 0, 1.31, 0, 1.37, 0.08, 1.37, '#f2e2c9')
  add('box', 0, 1.37, 0, 1.22, 0.045, 1.16, '#61483d')
  add('box', 0, 0.73, 0.69, 0.57, 0.65, 0.04, '#594436')
  add('box', 0, 0.73, 0.715, 0.52, 0.6, 0.012, '#373033')
  for (let i = 0; i < 7; i++)
    add('box', 0, 0.925 - i * 0.065, 0.723, i % 6 ? 0.38 : 0.24, i ? 0.012 : 0.026, 0.01, '#b79369')

  const pos: number[] = [],
    rgb: number[] = [],
    faces: number[] = []
  const bronze = new T.Color('#946748'),
    recess = new T.Color('#533c35'),
    edge = new T.Color('#bd9265')
  // Each section gives height, horizontal radii, and the offset of its centre.
  type Section = [number, number, number, number, number]
  function cast(rows: Section[], color = bronze, folds = 0, n = 10) {
    const start = pos.length / 3
    rows.forEach(([h, w, d, u, v], row) => {
      const ring = start + row * n
      for (let i = 0; i < n; i++) {
        const a = (i * 2 * Math.PI) / n
        const r = 1 + folds * Math.cos(5 * a + h * 2.4)
        pos.push(u + r * w * Math.sin(a), h, v + r * d * Math.cos(a))
        rgb.push(color.r, color.g, color.b)
        const j = ring + i,
          k = ring + ((i + 1) % n)
        if (row) faces.push(j - n, k - n, j, j, k - n, k)
        if (i && i < n - 1) {
          if (!row) faces.push(ring, k, j)
          if (row === rows.length - 1) faces.push(ring, j, k)
        }
      }
    })
  }
  for (const side of [-1, 1]) {
    const foot = 0.19 * side,
      stride = -side * 0.13
    cast(
      [
        [0, 0.105, 0.21, foot, stride + 0.095],
        [0.085, 0.115, 0.225, foot, stride + 0.095],
        [0.19, 0.091, 0.113, foot, stride],
        [0.3, 0.084, 0.089, foot, stride],
        [0.56, 0.116, 0.122, foot, stride * 0.87 - 0.03],
        [0.71, 0.11, 0.11, foot, stride * 0.8],
      ],
      recess,
    )
    cast(
      [
        [0.67, 0.12, 0.12, foot, stride * 0.8],
        [0.77, 0.104, 0.11, foot, stride * 0.74],
        [0.88, 0.13, 0.127, foot, stride * 0.7 + 0.02],
        [1.23, 0.153, 0.176, foot * 0.83, stride * 0.31],
        [1.56, 0.162, 0.185, foot * 0.75, 0],
      ],
      bronze,
      0.05,
    )
    const arm = side * 0.43
    // Hands, forearms, and rolled sleeves.
    cast([
      [1.31, 0.046, 0.045, arm, 0.11],
      [1.44, 0.062, 0.1, arm, 0.1],
      [1.54, 0.066, 0.062, arm, 0.077],
      [1.76, 0.094, 0.096, arm * 1.06, -0.02],
      [1.92, 0.079, 0.092, arm * 1.04, -0.064],
    ])
    cast(
      [
        [1.83, 0.12, 0.14, arm * 1.03, -0.047],
        [1.94, 0.132, 0.156, arm, -0.04],
        [1.98, 0.103, 0.115, arm, -0.033],
        [2.24, 0.135, 0.14, arm * 0.81, 0],
        [2.34, 0.071, 0.078, arm * 0.67, 0],
      ],
      bronze,
      0.09,
      14,
    )
  }
  cast(
    [
      [1.36, 0.34, 0.234, 0, 0],
      [1.45, 0.36, 0.24, 0, 0],
      [1.66, 0.29, 0.204, 0, 0],
      [1.76, 0.31, 0.209, 0, 0.023],
      [2.1, 0.341, 0.226, 0, 0.017],
      [2.28, 0.366, 0.194, 0, 0.016],
      [2.39, 0.136, 0.151, 0, 0],
      [2.57, 0.108, 0.111, 0, 0],
    ],
    bronze,
    0.095,
    18,
  )
  cast(
    [
      [2.17, 0.052, 0.05, -0.06, 0.229],
      [2.315, 0.15, 0.1, 0, 0.155],
      [2.43, 0.183, 0.16, 0, 0.028],
    ],
    recess,
    0.12,
    14,
  )
  // Jaw, cheekbones, brows and tied hair.
  cast(
    [
      [2.47, 0.073, 0.074, 0, 0.125],
      [2.54, 0.132, 0.129, 0, 0.06],
      [2.66, 0.15, 0.165, 0, 0.029],
      [2.7, 0.148, 0.14, 0, 0.023],
      [2.73, 0.155, 0.17, 0, 0.03],
      [2.86, 0.149, 0.17, 0, 0],
    ],
    edge,
    0,
    12,
  )
  cast(
    [
      [2.59, 0.034, 0.044, 0, 0.198],
      [2.72, 0.017, 0.022, 0, 0.17],
    ],
    bronze,
    0,
    5,
  )
  cast(
    [
      [2.25, 0.088, 0.084, 0, -0.227],
      [2.5, 0.06, 0.068, 0, -0.166],
      [2.58, 0.174, 0.117, 0, -0.091],
      [2.82, 0.18, 0.14, 0, -0.061],
    ],
    recess,
    0.1,
    14,
  )
  // Cocked hat. Turn up the middle of each of the three sides.
  const offset = pos.length
  cast(
    [
      [2.77, 0.17, 0.19, 0, 0],
      [2.79, 0.307, 0.32, 0, 0],
      [2.82, 0.299, 0.317, 0, 0],
      [2.96, 0.125, 0.141, 0, 0],
    ],
    bronze,
    0,
    24,
  )
  for (let i = 24; i < 72; i++) {
    const f = Math.cos((i * Math.PI) / 4)
    pos[offset + i * 3] *= 1 + 0.2 * f
    pos[offset + i * 3 + 2] *= 1 + 0.2 * f
    pos[offset + i * 3 + 1] += 0.075 * (1 - f)
  }
  // Folded coat behind the figure.
  cast(
    [
      [0, 0.196, 0.186, 0.39, -0.34],
      [0.52, 0.197, 0.166, 0.41, -0.36],
      [0.92, 0.232, 0.156, 0.413, -0.36],
      [1.05, 0.197, 0.084, 0.425, -0.37],
    ],
    bronze,
    0.23,
    18,
  )
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  geo.setIndex(faces)
  geo.computeVertexNormals()
  const mat = new T.MeshPhongMaterial({
    flatShading: true,
    vertexColors: true,
    specular: 0xb1946a,
    shininess: 19,
  })
  const mesh = new T.Mesh(geo, mat)
  mesh.position.set(x, y + 1.39, z)
  mesh.rotation.y = yaw
  mesh.userData.release = () => mat.dispose()
  batch.attach(mesh)
}

type Flag = 'state' | 'city' | 'us'
function colors(kind: Flag) {
  const c = document.createElement('canvas')
  c.width = 384
  c.height = 240
  const g = c.getContext('2d')!
  g.fillStyle = '#fffaf0'
  g.fillRect(0, 0, c.width, c.height)
  const red = '#c02e42',
    blue = '#2a406e'
  function star(x: number, y: number, r: number) {
    g.beginPath()
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI) / 5,
        size = i % 2 ? r * 0.4 : r
      g.lineTo(x + size * Math.sin(a), y - size * Math.cos(a))
    }
    g.fill()
  }
  g.textAlign = 'center'
  g.font = 'bold 23px Georgia'
  if (kind === 'us') {
    const h = 240 / 13
    g.fillStyle = red
    for (let i = 0; i < 13; i += 2) g.fillRect(0, h * i, 384, h)
    g.fillStyle = blue
    g.fillRect(228, 0, 156, h * 7)
    g.fillStyle = '#fff'
    for (let i = 0; i < 9; i++)
      for (let j = 0; j < 6 - (i % 2); j++) star(241 + j * 26 + (i % 2) * 13, 13 + i * 13, 6)
  } else if (kind === 'state') {
    g.fillStyle = red
    star(42, 42, 24)
    g.fillRect(0, 200, 384, 40)
    g.fillStyle = '#4c784b'
    g.fillRect(84, 145, 216, 9)
    g.fillStyle = '#624232'
    g.fill(
      new Path2D(
        'M88 115L105 94L109 80L118 83Q155 42 213 66Q280 51 272 105L281 145H251L234 116L215 145H194L201 118L169 119L158 145H137L142 109L108 124Z',
      ),
    )
    g.fillText('CALIFORNIA REPUBLIC', 192, 185)
  } else {
    g.fillStyle = blue
    g.fillText('CITY OF MILPITAS', 192, 39)
    g.fillText('CALIFORNIA', 192, 222)
    g.strokeStyle = blue
    g.lineWidth = 6
    g.beginPath()
    g.arc(192, 120, 68, 0, 2 * Math.PI)
    g.stroke()
    g.fillStyle = '#eba451'
    g.beginPath()
    g.arc(192, 101, 31, 0, 2 * Math.PI)
    g.fill()
    g.fillStyle = '#467162'
    g.fill(new Path2D('M132 131L176 98L205 129L225 111L252 133Q194 224 132 131'))
  }
  const texture = new T.CanvasTexture(c)
  texture.colorSpace = T.SRGBColorSpace
  return texture
}

export function civicFlag(batch: Batches, x: number, y: number, z: number, yaw: number, kind: Flag) {
  const h = kind === 'us' ? 14.5 : 13.3
  const add = batch.frame(x, y, z, yaw)
  add('cylinder', 0, h / 2 - 0.1, 0, 0.117, h + 0.1, 0.117, '#d5d6db')
  add('cylinder', 0, 0.077, 0, 0.37, 0.16, 0.37, '#a8a4a2')
  add('cylinder', 0, h, 0, 0.175, 0.165, 0.175, '#dbab60')
  const geo = new T.PlaneGeometry(1, 1, 24, 12)
  const { position, uv } = geo.attributes
  const phase = kind === 'us' ? 0 : kind === 'state' ? 1.8 : 4.1
  // Anchor the hoist to the pole and let the outer corners hang at different heights.
  for (let i = 0; i < position.count; i++) {
    const u = 1 - uv.getX(i),
      v = 1 - uv.getY(i)
    const t = 8 * u + 4 * v + phase
    position.setXYZ(
      i,
      -0.065 - u * (1.49 - 0.6 * v + 0.12 * Math.cos(t)),
      -0.16 - 1.45 * v - u * (1.51 + 0.15 * Math.sin(t)),
      u * (0.225 * Math.sin(t) + 0.08 * Math.cos(2 * t)),
    )
  }
  geo.computeVertexNormals()
  const map = colors(kind)
  const mat = new T.MeshLambertMaterial({ map, side: T.DoubleSide })
  const mesh = new T.Mesh(geo, mat)
  mesh.position.set(x, y + h, z)
  mesh.rotation.y = yaw
  mesh.userData.release = () => {
    mat.dispose()
    map.dispose()
  }
  batch.attach(mesh)
}
