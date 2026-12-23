// Parked, enclosed auto carriers. Local +Z runs along the track, Y=0 is railhead.
// Nominal 89'4" flat, 93'10" over coupler faces, 66' pivot spacing, 28" wheels.
// Reference dimensions from Greenbrier's 89' low-level flat and BNSF tri-level
// drawing. The panels, paint masks and weathering are generated below.
import * as T from 'three'

export const yardCarLength = 28.6
export const yardCarWidth = 3.2512
export const yardCarHeight = 5.7912
export const yardTruckSpacing = 20.1168
export type YardCar = {
  x: number
  y: number
  z: number
  yaw: number
  pitch?: number // positive uphill in the +Z direction
  seed?: number
}

const atlasWidth = 1536,
  atlasHeight = 768,
  sheetHeight = 248,
  bays = 12
type Point = [number, number, number]
type Rect = [number, number, number, number]
const sheet: Rect = [2, 2, 1532, 244],
  roof: Rect = [2, 500, 1532, 164],
  door: Rect = [2, 672, 228, 92]
const plain: Rect = [1490, 720, 0, 0],
  frame: Rect = [1390, 720, 0, 0]
const steel = 0xffffff,
  iron = 0x393741,
  dark = 0x282933,
  brass = 0xf9cb66
const wheelRadius = 0.3556,
  eave = 5.32,
  length = 13.39
const colors = [
  0xe1a444, 0xcf9242, 0xe3b04a, 0xe2a23b, 0xcd8034, 0xc66039, 0x983e36, 0x545c70, 0x4c7489, 0x967158,
]

// A linear mask keeps the seams legible even at the last mip. Channels give
// frame paint, bare zinc, reflectors and unweathered fraction respectively.
// Both LODs sample exactly the same sheet, including the painted uprights.
function finishAtlas() {
  const data = new Uint8Array(atlasWidth * atlasHeight * 4)
  function rect(x: number, y: number, w: number, h: number, r: number, g: number, b = 0, a = 255) {
    const x0 = Math.max(0, Math.round(x)),
      x1 = Math.min(atlasWidth, Math.round(x + w))
    const y1 = Math.min(atlasHeight, Math.round(y + h))
    for (let j = Math.max(0, Math.round(y)); j < y1; j++) {
      let k = (j * atlasWidth + x0) * 4
      for (let i = x0; i < x1; i++) {
        data[k++] = r
        data[k++] = g
        data[k++] = b
        data[k++] = a
      }
    }
  }
  let rng = 16057
  const random = () => ((rng = Math.imul(rng, 1664525) + 1013904223) >>> 0) / 4294967296
  rect(0, 0, atlasWidth, atlasHeight, 0, 255)
  rect(1340, 680, 100, 88, 255, 0)
  for (let model = 0; model < 2; model++) {
    const y0 = model * sheetHeight,
      levels = 2 + model
    rect(0, y0, atlasWidth, sheetHeight, 82, 0)
    for (let i = 0; i < bays; i++) {
      const x0 = 128 * i
      for (let j = 0; j < levels; j++) {
        const lo = y0 + 5 + Math.round((j * 238) / levels),
          hi = y0 + Math.round(((j + 1) * 238) / levels)
        const zinc = 176 + Math.floor(random() * 45)
        rect(x0 + 4, lo, 120, hi - lo, 0, zinc)
        // Alternating folded sheet lips and a staggered punched-hole pattern.
        for (let y = lo + 1; y < hi - 1; y += 10) {
          rect(x0 + 4, y, 120, 1, 0, 111)
          rect(x0 + 4, y + 1, 120, 1, 0, 246)
          for (let k = 0; k < 2; k++) {
            if (y + 4 + 3 * k >= hi - 1) break
            for (let x = x0 + 9 + 2 * k; x < x0 + 120; x += 4) rect(x, y + 4 + 3 * k, 2, 1, 0, 30)
          }
        }
        rect(x0 + 4, lo, 4, hi - lo, 0, 106)
        rect(x0 + 120, lo, 4, hi - lo, 0, 149)
        rect(x0 + 4, hi - 2, 120, 2, 0, 103)
        rect(x0 + 2, hi, 124, 3, 220, 0)
        rect(x0 + 3, hi + 3, 122, 1, 105, 0)
        if (i % 3 === 0) {
          rect(x0 + 17, lo + 6, 19, 7, 0, 48)
          for (let t = 0; t < 6; t++) rect(x0 + 19 + t * 2.6, lo + 8, 1, 2 + random() * 2, 0, 218)
        }
      }
      rect(x0, y0, 4, 248, 244, 0)
      rect(x0 + 124, y0, 4, 248, 179, 0)
      for (let k = 0; k < 8; k++) {
        const x = x0 + Math.floor(random() * 123)
        const h = 4 + Math.floor(random() * 32)
        for (let j = 0; j < h; j++) {
          const m = ((y0 + 238 - j) * atlasWidth + x) * 4
          data[m + 3] = Math.floor(50 + (205 * j) / h)
          data[m + 7] = Math.floor(165 + (90 * j) / h)
        }
      }
      rect(x0 + 35, y0 + 2, 26, 3, 0, 0, 240)
    }
  }
  // Transverse roof corrugations, seams, and streaks along the eaves.
  rect(0, 496, atlasWidth, 172, 0, 205)
  for (let x = 0; x < atlasWidth; x += 9) {
    rect(x, 496, 2, 172, 0, 150)
    rect(x + 2, 496, 1, 172, 0, 253)
    if (x % 108 === 0) rect(x, 496, 2, 172, 0, 90)
  }
  for (let i = 0; i < 140; i++) {
    const x = Math.floor(random() * atlasWidth),
      h = 5 + random() * 13
    rect(x, i % 2 ? 500 : 665 - h, 1 + random() * 3, h, 0, 145, 0, 100 + random() * 120)
  }
  // Radial end doors. Allocate the atlas horizontally along the car height.
  rect(0, 669, 236, 99, 0, 181)
  for (let x = 4; x < 230; x += 7) {
    rect(x, 669, 2, 99, 0, 107)
    rect(x + 2, 669, 1, 99, 0, 221)
  }
  for (const y of [674, 689, 714, 721, 747, 760]) rect(1, y, 230, 2, 217, 0)
  for (const y of [680, 734]) {
    rect(172, y, 24, 16, 0, 46)
    rect(174, y + 1, 19, 2, 0, 214)
    rect(174, y + 5, 15, 1, 0, 184)
    rect(176, y + 10, 8, 4, 0, 0, 202)
  }
  const tex = new T.DataTexture(data, atlasWidth, atlasHeight)
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.anisotropy = 4
  tex.generateMipmaps = tex.needsUpdate = true
  return tex
}

// Per-car paint and a level/age code select two or three deck seams, roof
// camber, finish and oxidation without a material group for each livery.
function yardFinish(ambient: number) {
  return new T.ShaderMaterial({
    uniforms: {
      ...T.UniformsUtils.clone(T.UniformsLib.fog),
      finish: { value: finishAtlas() },
      daylight: { value: ambient > 2.3 ? 1 : 0 },
      night: { value: ambient < 1.6 ? 1 : 0 },
    },
    side: T.DoubleSide,
    fog: true,
    vertexShader: `
      #include <fog_pars_vertex>
      attribute vec4 paint;
      attribute vec4 livery;
      varying vec2 tex;
      varying vec3 tint, trim, axis, eye;
      varying float wear;
      void main(){
        wear=fract(livery.w);
        tex=uv;
        vec3 p=position;
        tint=paint.rgb;
        if (paint.w==1.) tex.y+=floor(livery.w)*248./768.;
        if (paint.w==2.) tint*=mix(vec3(1.14,1.14,1.11),vec3(.57,.54,.52),wear);
        if (p.y>5.32){
          float q=(p.y-5.32)/.4712;
          p.y+=(.45-wear)*q*(1.-q)*.86;
        }
        trim=livery.rgb;
        vec4 world=instanceMatrix*vec4(p,1.);
        axis=mat3(instanceMatrix)*normal;
        eye=cameraPosition-world.xyz;
        vec4 mvPosition=viewMatrix*world;
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      #include <common>
      #include <fog_pars_fragment>
      uniform sampler2D finish;
      uniform float daylight,night;
      varying vec2 tex;
      varying vec3 tint, trim, axis, eye;
      varying float wear;
      void main(){
        vec3 V=normalize(eye);
        vec3 N=faceforward(normalize(axis),-V,normalize(axis));
        vec4 ink=texture2D(finish,tex);
        vec3 metal=tint*(ink.r*trim+ink.g*(1.-.16*wear));
        metal=mix(metal,vec3(.23,.091,.041),(1.-ink.a)*(.2+wear*.69));
        vec3 L=normalize(vec3(.9,.6,-.2));
        vec3 hemi=mix(vec3(.22,.20,.31),vec3(.90,.88,.96),N.y*.5+.5);
        vec3 sun=mix(vec3(.58,.41,.29),vec3(.65,.57,.46),daylight);
        sun=mix(sun,vec3(.15,.19,.32),night);
        hemi*=mix(vec3(1.),vec3(.49,.58,.76),night);
        float glare=pow(max(0.,dot(reflect(-V,N),L)),17.);
        vec3 rgb=metal*(hemi+sun*max(0.,dot(L,N))+.20*daylight);
        rgb+=glare*metal*.29+ink.b*vec3(1.,.61,.105);
        gl_FragColor=vec4(rgb,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  })
}

function rack(near: boolean) {
  const xyz: number[] = [],
    tint: number[] = [],
    indices: number[] = [],
    uv: number[] = []
  const color = new T.Color()
  function quad(a: Point, b: Point, c: Point, d: Point, hex: number, tile: Rect = plain, kind = 0) {
    const i = xyz.length / 3
    xyz.push(...a, ...b, ...c, ...d)
    color.setHex(hex)
    for (let k = 0; k < 4; k++) tint.push(color.r, color.g, color.b, kind)
    const x = tile[0] / atlasWidth,
      y = tile[1] / atlasHeight,
      u = (tile[0] + tile[2]) / atlasWidth,
      v = (tile[1] + tile[3]) / atlasHeight
    uv.push(x, y, u, y, u, v, x, v)
    indices.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }
  function box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    l: number,
    hex: number,
    tile: Rect = plain,
  ) {
    const a = x - w / 2,
      b = x + w / 2,
      c = y - h / 2,
      d = y + h / 2,
      e = z - l / 2,
      f = z + l / 2
    for (const k of [a, b]) quad([k, c, e], [k, c, f], [k, d, f], [k, d, e], hex, tile)
    for (const k of [e, f]) quad([a, c, k], [b, c, k], [b, d, k], [a, d, k], hex, tile)
    for (const k of [c, d]) quad([a, k, e], [b, k, e], [b, k, f], [a, k, f], hex, tile)
  }
  const profile = [
    [-1.5, eave],
    [-1.22, 5.62],
    [-0.76, 5.735],
    [0, yardCarHeight],
    [0.76, 5.735],
    [1.22, 5.62],
    [1.5, eave],
  ]
  for (let i = 1; i < profile.length; i++) {
    const [a, y] = profile[i - 1],
      [b, h] = profile[i]
    quad(
      [a, y, -length],
      [a, y, length],
      [b, h, length],
      [b, h, -length],
      0xd7dbe0,
      [roof[0], roof[1] + ((a + 1.5) / 3) * roof[3], roof[2], ((b - a) / 3) * roof[3]],
      2,
    )
    for (const s of [-1, 1]) {
      const t = s * length
      // Triangular and rectangular gable panels under the pitched roof.
      quad([a, eave, t], [a, y, t], [b, h, t], [b, eave, t], 0xbac1c8)
    }
  }
  // A 27.2 m flatcar, ventilated side sheets and enclosing end doors.
  box(0, 0.92, 0, 3.03, 0.28, 27.2, 0x938783)
  for (const side of [-1, 1]) {
    const x = 1.5 * side,
      z = length * side
    quad([x, 1.04, -length], [x, 1.04, length], [x, eave, length], [x, eave, -length], 0xcbd0d1, sheet, 1)
    quad([-1.5, 1.04, z], [-1.5, eave, z], [1.5, eave, z], [1.5, 1.04, z], 0xc6c6c6, door)
    if (!near) {
      box(0, 0.39, (side * yardTruckSpacing) / 2, 1.97, 0.78, 2.34, iron)
      continue
    }
    // Cast side sill and its lower flange, sill reflectors and corner grab irons.
    box(x, 0.94, 0, 0.145, 0.23, 27.16, 0xcac9c1, frame)
    box(x, 0.81, 0, 0.15, 0.054, 27.18, dark)
    box(x, 5.29, 0, 0.128, 0.123, 26.83, steel, frame)
    for (let i = 0; i <= bays; i++) {
      const p = length * ((2 * i) / bays - 1),
        w = i === 0 || i === bays ? 0.095 : 0.064
      const out = side * 1.57
      quad([out, 1.02, p - w], [out, 1.02, p + w], [out, 5.3, p + w], [out, 5.3, p - w], steel, frame)
      for (const t of [p - w, p + w])
        quad([x, 1.02, t], [out, 1.02, t], [out, 5.3, t], [x, 5.3, t], 0x989392, frame)
      if (i < bays) {
        const u = side * 1.579
        quad([u, 0.88, p + 0.47], [u, 0.88, p + 0.885], [u, 0.956, p + 0.885], [u, 0.956, p + 0.47], brass)
      }
    }
    const lx = side * (yardCarWidth / 2 - 0.025)
    for (const p of [-13.25, -12.74]) box(lx, 2.15, p, 0.047, 3.13, 0.043, iron)
    for (let j = 0; j < 11; j++) {
      const h = 0.61 + j * 0.291
      quad([lx, h, -13.26], [lx, h, -12.72], [lx, h + 0.046, -12.72], [lx, h + 0.046, -13.26], 0x969491)
    }
    // Raised door locking bars, split seam, corner wrap, sill and latch.
    box(0, 3.17, z + side * 0.026, 0.084, 4.26, 0.088, dark)
    box(0, 5.291, z + side * 0.046, 2.996, 0.117, 0.102, 0xbbbab5, frame)
    for (const k of [-1, 1]) {
      const t = z + side * 0.01
      quad([k * 1.36, 5.345, t], [k * 0.29, 5.345, t], [k * 0.29, 5.58, t], [k * 1.04, 5.58, t], 0x7f8693)
      quad(
        [k * 0.99, 5.38, t + side * 0.014],
        [k * 0.39, 5.38, t + side * 0.014],
        [k * 0.39, 5.54, t + side * 0.014],
        [k * 0.9, 5.54, t + side * 0.014],
        0xb9c1c9,
      )
      const lip = 13.586 * side
      quad(
        [k * 1.33, 1.083, lip],
        [k * 0.97, 1.083, lip],
        [k * 0.97, 1.148, lip],
        [k * 1.33, 1.148, lip],
        brass,
      )
    }
    for (const k of [-1, 1]) {
      box(k * 0.188, 3.08, z + side * 0.073, 0.055, 4.07, 0.067, 0x86828b)
      box(k * 1.443, 3.17, z + side * 0.035, 0.126, 4.25, 0.115, steel, frame)
      box(k * 0.38, 1.7, z + side * 0.106, 0.527, 0.053, 0.055, iron)
    }
    box(0, 1.11, side * 13.524, 2.88, 0.098, 0.121, iron)
    box(0, 0.858, side * 13.836, 0.265, 0.21, 0.67, iron)
    box(side * 0.037, 0.87, side * (yardCarLength / 2 - 0.103), 0.345, 0.24, 0.206, 0x55505a)
  }
  if (near) {
    // Low floor, center sill and bolsters. The steel treads just touch the
    // railheads at y=0 on standard-gauge track. Hubs sit outside the tread.
    box(0, 0.641, 0, 0.5, 0.29, 27.3, dark)
    for (const end of [-1, 1]) {
      const t = (end * yardTruckSpacing) / 2
      box(0, 0.534, t, 2.046, 0.275, 0.62, iron)
      for (const side of [-1, 1]) {
        const x = 0.915 * side
        box(x, 0.47, t, 0.18, 0.19, 2.15, iron)
        box(x, 0.264, t, 0.17, 0.109, 1.032, dark)
        for (const offset of [-0.207, 0, 0.207]) {
          const a = t + offset
          quad(
            [x * 1.119, 0.302, a - 0.059],
            [x * 1.119, 0.302, a + 0.059],
            [x * 1.119, 0.458, a + 0.059],
            [x * 1.119, 0.458, a - 0.059],
            0x776759,
          )
        }
        for (const sign of [-1, 1]) {
          const z = t + 0.906 * sign
          const disk = (i: number, r: number, d: number): Point => {
            const a = (i * Math.PI) / 5
            return [side * d, wheelRadius + r * Math.cos(a), z + r * Math.sin(a)]
          }
          for (let i = 0; i < 10; i++) {
            quad(
              disk(i, wheelRadius, 0.676),
              disk(i, wheelRadius, 0.817),
              disk(i + 1, wheelRadius, 0.817),
              disk(i + 1, wheelRadius, 0.676),
              0x716e72,
            )
            quad(
              disk(i, wheelRadius, 0.817),
              disk(i, 0.256, 0.836),
              disk(i + 1, 0.256, 0.836),
              disk(i + 1, wheelRadius, 0.817),
              0x514f57,
            )
          }
          for (let i = 1; i <= 7; i += 2)
            quad(
              disk(0, 0.256, 0.836),
              disk(i, 0.256, 0.836),
              disk(i + 1, 0.256, 0.836),
              disk(i + 2, 0.256, 0.836),
              dark,
            )
          box(side * 0.967, 0.357, z, 0.225, 0.242, 0.302, 0x514d54)
          box(side * 1.093, 0.357, z, 0.045, 0.14, 0.147, 0x8a7970)
        }
      }
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setIndex(indices)
  geometry.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
  geometry.setAttribute('paint', new T.Float32BufferAttribute(tint, 4))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geometry.computeVertexNormals()
  return geometry
}

function hash(seed: number) {
  let h = Math.imul(seed ^ (seed >>> 16), 0x7feb352d)
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b)
  return (h ^ (h >>> 16)) >>> 0
}

// All poses are immutable. Compact the visible instances into two batches,
// updating GPU buffers only when the visible list or its detail membership changes.
export function yardCars(scene: T.Scene, cars: readonly YardCar[]): (camera: T.Camera) => void {
  if (!cars.length) return () => {}
  const hemisphere = scene.children.find((o): o is T.HemisphereLight => o instanceof T.HemisphereLight)
  const finish = yardFinish(hemisphere?.intensity ?? 1.91)
  const groups = [false, true].map((near) => {
    const geo = rack(near)
    const livery = new T.InstancedBufferAttribute(new Float32Array(cars.length * 4), 4).setUsage(
      T.DynamicDrawUsage,
    )
    geo.setAttribute('livery', livery)
    const mesh = new T.InstancedMesh(geo, finish, cars.length)
    mesh.name = near ? 'Yard · autoracks · detailed' : 'Yard · autoracks · distant'
    mesh.count = 0
    mesh.frustumCulled = false
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    scene.add(mesh)
    return { mesh, livery, indices: new Int32Array(cars.length).fill(-1), dirty: false }
  })
  const pose = new T.Object3D()
  const parked = cars.map(({ x, y, z, yaw, pitch = 0, seed }, i) => {
    const h = hash((seed ?? i) + 237)
    const color = new T.Color(colors[h % colors.length])
    const wear = 0.04 + (0.91 * ((h >>> 8) & 255)) / 255
    const finishCode = ((h >>> 19) & 1) + wear
    pose.position.set(x, y, z)
    pose.rotation.set(-pitch, yaw, 0, 'YXZ')
    pose.updateMatrix()
    return {
      matrix: pose.matrix.clone(),
      color,
      finishCode,
      near: false,
      bounds: new T.Sphere(new T.Vector3(0, 2.88, 0).applyMatrix4(pose.matrix), 14.9),
    }
  })
  const clip = new T.Matrix4(),
    view = new T.Frustum()
  return (camera: T.Camera) => {
    camera.updateWorldMatrix(true, false)
    view.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    for (const group of groups) {
      group.mesh.count = 0
      group.dirty = false
    }
    for (let i = 0; i < parked.length; i++) {
      const p = parked[i],
        d2 = p.bounds.center.distanceToSquared(camera.position)
      if (d2 > 960 * 960 || !view.intersectsSphere(p.bounds)) continue
      p.near = d2 < (p.near ? 112 * 112 : 96 * 96)
      const group = groups[p.near ? 1 : 0]
      const j = group.mesh.count++
      if (group.indices[j] === i) continue
      group.dirty = true
      group.indices[j] = i
      group.mesh.setMatrixAt(j, p.matrix)
      group.livery.setXYZW(j, p.color.r, p.color.g, p.color.b, p.finishCode)
    }
    for (const { mesh, livery, dirty } of groups) {
      mesh.visible = mesh.count > 0
      if (dirty) mesh.instanceMatrix.needsUpdate = livery.needsUpdate = true
    }
  }
}
