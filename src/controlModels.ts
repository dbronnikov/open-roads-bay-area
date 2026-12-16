import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Batches } from './batch'
import { signalHeads, signalState, type TrafficControl } from './controls'

const pi = Math.PI

// Use a solid octagon. Only the face carries lettering; the rolled edge and
// back sample a strip of galvanized metal beneath the artwork.
function stopPanel(plaque: boolean) {
  const canvas = document.createElement('canvas')
  const h = plaque ? 164 : 512
  canvas.width = 512
  canvas.height = h + 64
  const g = canvas.getContext('2d')!
  const red = g.createLinearGradient(0, 0, 0, h)
  red.addColorStop(0, '#f12632')
  red.addColorStop(1, '#c60822')
  g.fillStyle = red
  g.fillRect(0, 0, 512, h + 8)
  g.fillStyle = '#938da1'
  g.fillRect(0, h + 8, 512, 56)
  g.lineJoin = 'round'
  g.strokeStyle = g.fillStyle = '#fff9ef'
  g.lineWidth = plaque ? 9 : 17
  g.beginPath()
  if (plaque) g.roundRect(12, 12, 488, h - 24, 12)
  else {
    const radius = 237 / Math.cos(pi / 8)
    for (let i = 0; i < 8; i++) {
      const a = ((i + 0.5) * pi) / 4
      g.lineTo(256 + radius * Math.cos(a), 256 + radius * Math.sin(a))
    }
    g.closePath()
  }
  g.stroke()
  const text = plaque ? 'ALL WAY' : 'STOP'
  g.font = '700 ' + (plaque ? 130 : 182) + 'px Barlow, Arial, sans-serif'
  g.textAlign = 'center'
  const m = g.measureText(text)
  g.fillText(text, 256, (h + m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2, 434)
  if (!plaque)
    for (const y of [54, 458]) {
      g.fillStyle = '#b5acaf'
      g.beginPath()
      g.arc(256, y, 4, 0, 2 * pi)
      g.fill()
    }
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 4
  const r = 0.5 / Math.cos(pi / 8)
  const geo = plaque
    ? new T.BoxGeometry(1, 1, 1)
    : new T.CylinderGeometry(r, r, 1, 8, 1, false, pi / 8).rotateX(pi / 2)
  const { position, normal, uv } = geo.attributes
  for (let i = 0; i < position.count; i++) {
    if (normal.getZ(i) > 0.99)
      uv.setXY(i, 0.5 + position.getX(i), 1 - ((0.5 - position.getY(i)) * h) / canvas.height)
    else uv.setXY(i, 0.5, 28 / canvas.height)
  }
  return { geo, mat: new T.MeshBasicMaterial({ map }) }
}

const spacing = 0.43

// Backplate, reflective rim, unlit glass and open-bottom sun visors share
// one opaque mesh per head. Ramp meters omit the middle (amber) section.
function housing(meter: boolean) {
  const pieces: T.BufferGeometry[] = []
  function paint(geo: T.BufferGeometry, hex: number) {
    const color = new T.Color(hex)
    const rgb = new T.BufferAttribute(new Float32Array(geo.attributes.position.count * 3), 3)
    for (let i = 0; i < rgb.count; i++) rgb.setXYZ(i, color.r, color.g, color.b)
    geo.setAttribute('color', rgb)
    pieces.push(geo)
  }
  const height = meter ? 0.87 : 1.3
  paint(new T.BoxGeometry(0.68, height + 0.22, 0.04).translate(0, 0, 0.12), 0x252339)
  paint(new T.BoxGeometry(0.654, height + 0.194, 0.016).translate(0, 0, 0.141), 0xf9c35d)
  paint(new T.BoxGeometry(0.604, height + 0.144, 0.016).translate(0, 0, 0.152), 0x191927)
  paint(new T.BoxGeometry(0.44, height, 0.27).translate(0, 0, 0.23), 0x343342)
  for (const offset of meter ? [0.5, -0.5] : [1, 0, -1]) {
    const y = offset * spacing
    paint(new T.CircleGeometry(0.192, 16).translate(0, y, 0.37), 0x131321)
    paint(
      new T.CircleGeometry(0.156, 16).translate(0, y, 0.374),
      offset > 0 ? 0x502432 : offset < 0 ? 0x163535 : 0x4c3826,
    )
    const visor = new T.CylinderGeometry(0.18, 0.187, 0.245, 12, 1, true, 0.37 * pi, 1.26 * pi)
    paint(visor.rotateX(pi / 2).translate(0, y, 0.49), 0x222332)
  }
  return {
    geo: mergeGeometries(pieces),
    mat: new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }),
  }
}

// One front-facing card per head. The signed vertical displacement selects
// both the lit lens and its color. Taper the bloom when seen from the side.
const glow = {
  geo: new T.PlaneGeometry(1.9, 1.9),
  mat: new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `
      varying vec2 local;
      varying vec4 lamp;
      void main() {
        float lift = instanceColor.x;
        mat4 pose = modelMatrix * instanceMatrix;
        vec3 eye = cameraPosition - pose[3].xyz;
        float beam = smoothstep(.13,.87,dot(normalize(eye),pose[2].xyz));
        vec3 color = lift > .1 ? vec3(1.,.013,.006) :
                     lift < -.1 ? vec3(.006,1.,.41) : vec3(1.,.50,.012);
        lamp = vec4(color, beam * (1. - smoothstep(120.,420.,length(eye))));
        local = position.xy;
        // Avoid multiplying the long world translation into the projection
        // first. Precision matters at the far edges of the city.
        vec4 world = pose * vec4(position.x,position.y+lift,0.,1.);
        gl_Position = projectionMatrix * (viewMatrix * world);
      }`,
    fragmentShader: `
      varying vec2 local;
      varying vec4 lamp;
      void main() {
        float d = length(local);
        float lens = 1. - smoothstep(.145,.163,d);
        float halo = .76 * exp(-4.2*d) * (1. - smoothstep(.74,.95,d));
        vec3 color = lamp.rgb + vec3(.12) * lens;
        gl_FragColor = vec4(color, lamp.a * min(1., lens+halo));
        #include <colorspace_fragment>
      }`,
  }),
}

type Lamps = { heads: TrafficControl[]; mesh?: T.InstancedMesh }
const signals = new Map<T.Group, Lamps>()

export function updateSignals(seconds: number) {
  for (const [group, lamps] of signals) {
    if (!group.visible) continue
    // Batches.finish creates the mesh in insertion order after the district
    // is complete. Bind once and upload only when a signal actually changes.
    const mesh = (lamps.mesh ??= group.children.find(
      (o): o is T.InstancedMesh => o instanceof T.InstancedMesh && o.geometry === glow.geo,
    ))
    if (!mesh) continue
    const values = mesh.instanceColor!
    for (let i = 0; i < lamps.heads.length; i++) {
      const c = lamps.heads[i]
      const state = signalState(c, seconds)
      const lift = Math.fround(
        (state === 'yellow' ? 0 : state === 'red' ? spacing : -spacing) * (c.meter ? 0.5 : 1),
      )
      if (values.getX(i) === lift) continue
      values.setX(i, lift)
      values.needsUpdate = true
    }
  }
}

export function drawControl(batch: Batches, c: TrafficControl, y: number) {
  const { x, z, heading } = c
  const cos = Math.cos(heading),
    sin = Math.sin(heading)
  const add = batch.frame(x, y, z, -heading)
  const point = (u: number, h: number, d = 0) =>
    [x + cos * u - sin * d, y + h, z + sin * u + cos * d] as const
  if (c.kind === 'stop') {
    if (!batch.parts.has('stop')) batch.parts.set('stop', stopPanel(false))
    add('cylinder', 0, 1.36, 0, 0.09, 3.08, 0.09, '#aca6ad')
    add('cylinder', 0, 0.07, 0, 0.175, 0.19, 0.175, '#736d7a')
    for (const h of [2.2, 2.9]) add('box', 0, h, 0.029, 0.22, 0.044, 0.077, '#6b6576')
    batch.shape('stop', ...point(0, 2.55, 0.08), 0.92, 0.92, 0.025, '#ffffff', -heading)
    if (c.allWay) {
      if (!batch.parts.has('allWay')) batch.parts.set('allWay', stopPanel(true))
      batch.shape('allWay', ...point(0, 1.93, 0.06), 0.69, 0.22, 0.024, '#ffffff', -heading)
    }
    return
  }

  const key = c.meter ? 'rampMeter' : 'signalHead'
  if (!batch.parts.has(key)) batch.parts.set(key, housing(!!c.meter))
  batch.parts.set('signalGlow', glow)
  const head = (u: number, h: number) => {
    batch.shape(key, ...point(u, h), 1, 1, 1, '#ffffff', -heading)
    const p = point(u, h, 0.421)
    batch.shape('signalGlow', ...p, 1, 1, 1, '#000000', -heading)
    const group = batch.cell(p[0], p[2]).group
    if (!signals.has(group)) {
      signals.set(group, { heads: [] })
      group.userData.release = () => signals.delete(group)
    }
    signals.get(group)!.heads.push(c)
  }
  const steel = '#898493',
    dark = '#5c586c'
  const height = c.meter ? 4.16 : 6.55
  add('cylinder', 0, height / 2, 0, 0.215, height, 0.215, steel)
  add('cylinder', 0, 0.07, 0, 0.51, 0.48, 0.51, '#96919a')
  add('cylinder', 0, 0.49, 0, 0.325, 0.44, 0.325, dark)
  add('cylinder', 0, height, 0, 0.25, 0.075, 0.25, dark)
  if (c.meter) {
    head(0, 3.64)
    head(0, 1.74)
    return
  }
  const count = signalHeads(c) - 1
  const spread = count === 1 ? 0 : Math.min(3.5, Math.max(0, c.reach - 1.8))
  const end = -c.reach - spread - 0.49
  batch.beam([...point(0, 6.3)], [...point(end, 6.3)], 0.172, steel)
  batch.beam([...point(0, 5.37)], [...point(-1.6, 6.3)], 0.105, dark)
  add('cylinder', 0, 6.3, 0, 0.29, 0.34, 0.29, dark)
  for (let i = 0; i < count; i++)
    head(-c.reach + ((i - (count - 1) / 2) * spread * 2) / Math.max(1, count - 1), 6.3)
  head(0, 3.65)
}
