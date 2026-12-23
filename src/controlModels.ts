import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Batches } from './batch'
import { signalState, type TrafficControl } from './controls.ts'
import { eligibleHead } from './survey.ts'

const pi = Math.PI,
  spacing = 0.43

// Backplate, reflective rim, unlit glass and open-bottom sun visors share
// one opaque mesh per head. The two-lens variant has no amber section.
function housing(meter: boolean, collector = false) {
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
  paint(
    new T.BoxGeometry(0.654, height + 0.194, 0.016).translate(0, 0, 0.141),
    collector || meter ? 0x272632 : 0xf9c35d,
  )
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

type Lamps = { heads: { c: TrafficControl; lane: number; step: number }[]; mesh?: T.InstancedMesh }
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
      const { c, lane, step } = lamps.heads[i]
      const state = signalState(c, seconds, lane)
      const lift = Math.fround(state === 'yellow' ? 0 : state === 'red' ? step : -step)
      if (values.getX(i) === lift) continue
      values.setX(i, lift)
      values.needsUpdate = true
    }
  }
}

export function drawControl(batch: Batches, c: TrafficControl, y: number) {
  if (!eligibleHead(c) || !c.asset || c.kind !== 'signal') return
  const { x, z, heading } = c
  const cos = Math.cos(heading),
    sin = Math.sin(heading)
  const add = batch.frame(x, y, z, -heading)
  const point = (u: number, h: number, d = 0) =>
    [x + cos * u - sin * d, y + h, z + sin * u + cos * d] as const
  const triple = c.asset === -799 || c.asset === -739
  const two = !!c.meter && !triple
  const key = two ? 'rampMeter' : triple ? 'collectorMeter' : 'signalHead'
  if (!batch.parts.has(key)) batch.parts.set(key, housing(two, triple))
  batch.parts.set('signalGlow', glow)
  const head = (u: number, h: number, lane = c.meterLane ?? 0) => {
    batch.shape(key, ...point(u, h), 1, 1, 1, '#ffffff', -heading)
    if (c.inactive || (c.group === -906 && lane === 2)) return
    const p = point(u, h, 0.421)
    batch.shape('signalGlow', ...p, 1, 1, 1, '#000000', -heading)
    const group = batch.cell(p[0], p[2]).group
    if (!signals.has(group)) {
      signals.set(group, { heads: [] })
      group.userData.release = () => signals.delete(group)
    }
    signals.get(group)!.heads.push({ c, lane, step: two ? spacing * 0.5 : spacing })
  }
  const steel = '#898493',
    dark = '#5c586c'
  const height = c.meter && c.collector !== 'gantry' ? (triple ? 4.78 : 4.16) : c.asset === -799 ? 5.6 : 6.55
  add('cylinder', 0, height / 2, 0, 0.215, height, 0.215, steel)
  add('cylinder', 0, 0.07, 0, 0.51, 0.48, 0.51, '#96919a')
  add('cylinder', 0, 0.49, 0, 0.325, 0.44, 0.325, dark)
  add('cylinder', 0, height, 0, 0.25, 0.075, 0.25, dark)

  if (c.collector === 'gantry') {
    const width = c.asset === -799 ? 3.12 : 3.52
    const end = -c.reach - ((c.lanes - 1) * width) / 2 - 0.38
    const rise = (u: number) => (c.asset === -799 ? 5.35 + 0.8 * (1 - (1 - u / end) ** 2) : 6.22)
    for (let i = 0; i < 7; i++) {
      const a = (end * i) / 7,
        b = (end * (i + 1)) / 7
      batch.beam([...point(a, rise(a))], [...point(b, rise(b))], 0.172, steel)
    }
    for (let i = 0; i < c.lanes; i++) {
      const u = -c.reach + width * (i - (c.lanes - 1) / 2)
      // A third HOV release is not established on the westbound 237 bypass.
      if (c.asset === -906 && i === 2) continue
      head(u, rise(u), i)
      if (c.asset === -799) add('box', u - 0.551, rise(u) - 0.076, 0.077, 0.52, 0.62, 0.12, '#252638')
    }
    return
  }
  if (c.meter) {
    const u = triple ? (c.from === 0 ? 0.204 : -0.204) : 0
    if (u) for (const y of [2.18, 4.12]) add('box', u / 2, y, 0, 0.326, 0.083, 0.091, steel)
    head(u, triple ? 4.12 : 3.64)
    if (triple) head(u, 2.18)
    return
  }
  // One representative signal per recorded mast. No inferred per-lane array.
  batch.beam([...point(0, 6.3)], [...point(-c.reach - 0.3, 6.3)], 0.172, steel)
  batch.beam([...point(0, 5.37)], [...point(-1.6, 6.3)], 0.105, dark)
  head(-c.reach, 6.3)
}

// Read the values actually bound to the lamp meshes for the ?test harness.
export function signalInspection() {
  const visible = []
  for (const [group, lamps] of signals) {
    const buffer = lamps.mesh?.instanceColor
    if (!group.visible || !buffer) continue
    for (const [i, { c, lane }] of lamps.heads.entries()) {
      const y = buffer.getX(i)
      visible.push({ asset: c.asset, lane, state: y > 0 ? 'red' : y < 0 ? 'green' : 'yellow' })
    }
  }
  return visible
}
