import * as T from 'three'
import type { Car } from './drive'
import { clamp, lerp } from './drive.ts'
import { projection, type Road, type Segment, type Terrain } from './map.ts'
import { models, vehicle, finishes, paints } from './parkingProps.ts'

type Driver = {
  model: number
  color: T.Color
  start: number
  at: number
  speed: number
  braking: boolean
}
type Lane = { offset: number; cruise: number; drivers: Driver[] }
type Row = { x: number; z: number; rx: number; rz: number; offset: number; road: Road }
type Route = { rows: Row[]; length: number; lanes: Lane[] }

// Follow actual shared graph vertices through the changes in OSM way, bridge
// and lane count. A ramp or the opposite carriageway never continues a path.
function routes(map: Terrain) {
  const main = map.segments.filter((s) => s.road.freeway === 'main')
  const next = new Map(main.map((s) => [s.a, s]))
  const byRoad = new Map<Road, Route>()
  const paths: Route[] = []
  let seed = 237680880
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  for (const start of main) {
    if (start.road.station !== 0 || start.at !== 0) continue
    const chain: Segment[] = []
    let length = 0
    for (let s: Segment | undefined = start; s && next.delete(s.a); s = next.get(s.b)) {
      chain.push(s)
      length += s.l
    }
    // Filter out the sub-degree corners at map vertices. Use three through
    // lanes, sliding half a lane over ~60 m when the road gains a lane.
    const count = Math.ceil(length / 4)
    let k = 0,
      from = 0
    const samples = Array.from({ length: count + 1 }, (_, i) => {
      const d = (i / count) * length
      while (k + 1 < chain.length && from + chain[k].l < d) from += chain[k++].l
      const s = chain[k],
        t = (d - from) / s.l
      const shift = s.clover ? lerp(s.clover[0].shift, s.clover[1].shift, t) : 0
      return { x: s.a[0] + t * s.dx, z: s.a[1] + t * s.dz, road: s.road, shift }
    })
    const sample = (i: number) => samples[clamp(i, 0, count)]
    const rows = samples.map(({ road }, i) => {
      let x = 0,
        z = 0,
        offset = 0
      for (let j = -8; j <= 8; ++j) {
        const point = sample(i + j)
        offset += ((point.shift + (point.road.lanes % 2 === 0 ? 1.8 : 0)) * (9 - Math.abs(j))) / 81
        const w = Math.max(0, 3 - Math.abs(j)) / 9
        x += w * point.x
        z += w * point.z
      }
      const a = sample(i - 3),
        b = sample(i + 3)
      const d = Math.hypot(b.x - a.x, b.z - a.z)
      return { x, z, rx: (a.z - b.z) / d, rz: (b.x - a.x) / d, offset, road }
    })
    const lanes = [29.2, 26.6, 23.8].map((cruise, index) => {
      const n = Math.max(2, Math.round(length / (index === 1 ? 149 : 179)))
      const phase = random()
      const drivers = Array.from({ length: n }, (_, i) => {
        const start = (((i + phase + random() * 0.55) / n) * length) % length
        const choice = random()
        const model = choice < 0.51 ? 0 : choice < 0.88 || index === 0 ? 1 : 2
        const color = new T.Color(paints[Math.floor(random() * paints.length)])
        return { start, at: start, model, color, speed: cruise, braking: false }
      })
      return { offset: (index - 1) * 3.6, cruise, drivers }
    })
    const route = { rows, length, lanes }
    for (const s of chain) byRoad.set(s.road, route)
    paths.push(route)
  }
  return { paths, byRoad }
}

// Evaluate lateral position and heading on the same smooth path. Sampling
// on either side of a car keeps its nose tangent through a width transition.
function sample(route: Route, at: number, offset: number, out: T.Vector2) {
  const { rows, length } = route
  const p = clamp(at / length, 0, 1) * (rows.length - 1)
  const i = Math.min(rows.length - 2, Math.floor(p)),
    a = rows[i],
    b = rows[i + 1]
  const u = offset + a.offset,
    v = offset + b.offset
  out.set(lerp(a.x + a.rx * u, b.x + b.rx * v, p - i), lerp(a.z + a.rz * u, b.z + b.rz * v, p - i))
  return p - i < 0.5 ? a.road : b.road
}

function flow(lane: Lane, length: number, time: number, elapsed: number, player: number, speed: number) {
  const { drivers, cruise } = lane
  if (elapsed === 0) return
  // Replays can seek several minutes between draws. Rebuild distant traffic
  // from absolute simulation time instead of stepping an unobserved queue.
  if (elapsed < 0 || elapsed > 1) {
    for (const d of drivers) {
      d.at = (d.start + time * cruise) % length
      d.speed = cruise
      d.braking = false
    }
    return
  }
  // Each circular stream retains its order, including across the crop.
  // Braking distance is relative to the leading vehicle's stopping distance.
  for (let i = 0; i < drivers.length; i++) {
    const d = drivers[i],
      ahead = drivers[(i + 1) % drivers.length]
    let gap = ahead.at - d.at,
      lead = ahead.speed
    if (gap <= 0) gap += length
    if (player > d.at && player - d.at < gap) {
      gap = player - d.at
      lead = speed
    }
    // Solve v²/(2a) + reaction*v = gap - 13 + lead²/(2a)
    // for a = 4 m/s² and a 0.85 s reaction time, even while crawling.
    const target = Math.sqrt(3.4 ** 2 + Math.max(0, lead * lead + 8 * (gap - 13))) - 3.4
    d.braking = target < 0.5 || target < d.speed - 0.02
    d.speed = Math.min(cruise, d.speed + elapsed * 2.6, target)
  }
  for (const d of drivers) d.at = (d.at + elapsed * d.speed) % length
}

// One instanced ground shadow and four camera-facing lamp halos per vehicle,
// all in a single transparent draw. Lamps face away from the car body.
function lightCards() {
  const geo = new T.BufferGeometry()
  const vertices: number[] = [],
    faces: number[] = []
  for (const id of [0, -1, 1, -2, 2]) {
    const i = vertices.length / 3
    vertices.push(-1, -1, id, 1, -1, id, 1, 1, id, -1, 1, id)
    faces.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }
  geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geo.setIndex(faces)
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    forceSinglePass: true,
    vertexShader: `
      attribute vec4 lights;
      varying vec2 uvLight;
      varying vec4 color;
      void main() {
        uvLight = position.xy;
        vec4 view;
        if (position.z == 0.) {
          vec3 local = vec3(position.x * 1.49, .05, position.y * lights.z * 1.37);
          view = modelViewMatrix * instanceMatrix * vec4(local, 1.);
          color = vec4(.005,.004,.016,.75 * lights.x);
        } else {
          float dir = abs(position.z) == 1. ? -1. : 1.;
          vec3 lamp = vec3(sign(position.z) * .61, lights.y, dir * (lights.z + .065));
          vec4 world = modelMatrix * instanceMatrix * vec4(lamp, 1.);
          vec3 normal = mat3(modelMatrix * instanceMatrix) * vec3(0., 0., dir);
          float beam = smoothstep(.08,.96,dot(normal,normalize(cameraPosition-world.xyz)));
          view = viewMatrix * world;
          float range = 1. - smoothstep(105.,440.,-view.z);
          float size = dir < 0. ? 1.35 : .90;
          view.xy += position.xy * (size + max(0.,-view.z)*.005);
          vec4 tint = dir < 0. ? vec4(1.,.86,.64,.64) : vec4(1.,.012,.008,.46*lights.w);
          color = vec4(tint.rgb, lights.x * beam * range * tint.a);
        }
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `
      varying vec2 uvLight;
      varying vec4 color;
      void main() {
        vec2 p = uvLight * uvLight;
        float weight = color.r < .1 ? 1. - smoothstep(.1,1.,dot(p,p)) : exp(-5.8*length(uvLight));
        gl_FragColor = vec4(color.rgb, color.a * weight);
        #include <colorspace_fragment>
      }`,
  })
  return { geo, material }
}

export function traffic(scene: T.Scene, map: Terrain) {
  const { paths, byRoad } = routes(map)
  const capacity = paths.reduce(
    (sum, path) => sum + path.lanes.reduce((n, lane) => n + lane.drivers.length, 0),
    0,
  )
  function batch(name: string, geo: T.BufferGeometry, material: T.Material, key: string, size: number) {
    const attr = new T.InstancedBufferAttribute(new Float32Array(capacity * size), size)
    geo.setAttribute(key, attr.setUsage(T.DynamicDrawUsage))
    const mesh = new T.InstancedMesh(geo, material, capacity)
    mesh.name = 'Freeway traffic • ' + name
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.frustumCulled = false
    mesh.count = 0
    scene.add(mesh)
    return { mesh, attr }
  }
  const surface = finishes.clone()
  surface.defines = { MOVING: 1 }
  const bodies = models.map((model) => batch(model.name, vehicle(model), surface, 'motion', 3))
  const cards = lightCards(),
    lights = batch('lamps', cards.geo, cards.material, 'lights', 4)
  lights.mesh.renderOrder = 1
  const batches = [...bodies, lights]
  const pose = new T.Object3D(),
    center = new T.Vector2(),
    a = new T.Vector2(),
    b = new T.Vector2()
  let last = 0

  return (seconds: number, car: Car, road: Road) => {
    const elapsed = seconds - last
    last = seconds
    for (const { mesh } of batches) mesh.count = 0

    let energy = 0,
      balance = 0,
      approach = 0
    // Only queue behind the player on their own carriageway and level.
    const route = byRoad.get(road)
    let player = -1,
      playerSpeed = 0
    if (route) {
      let best = Infinity
      for (const s of map.near(car.x, car.z)) {
        if (s.road !== road) continue
        const t = projection(s, car.x, car.z)
        const d = (car.x - s.a[0] - s.dx * t) ** 2 + (car.z - s.a[1] - s.dz * t) ** 2
        if (d >= best) continue
        best = d
        player = road.station! + s.at + t * s.l
        playerSpeed = car.speed * Math.cos(car.course - s.heading)
      }
    }
    const y = map.roadHeight(car.x, car.z, road)
    for (const path of paths)
      for (const lane of path.lanes) {
        let blocker = -1
        if (path === route && player >= 0 && playerSpeed > -2) {
          sample(path, player, lane.offset, center)
          if ((center.x - car.x) ** 2 + (center.y - car.z) ** 2 < 2.3 ** 2) blocker = player
        }
        flow(lane, path.length, seconds, elapsed, blocker, Math.max(0, playerSpeed))
        for (const d of lane.drivers) {
          sample(path, d.at, lane.offset, center)
          const x = center.x,
            z = center.y,
            dx = car.x - x,
            dz = car.z - z
          const range = dx * dx + dz * dz
          if (range > 520 ** 2) continue
          let alpha = clamp(
            Math.min(d.at / 28, (path.length - d.at) / 28, (520 - Math.sqrt(range)) / 100),
            0,
            1,
          )
          const model = models[d.model],
            r = model.axle
          const back = sample(path, d.at - r, lane.offset, a)
          const front = sample(path, d.at + r, lane.offset, b)
          const yaw = Math.atan2(b.x - a.x, a.y - b.y),
            c = Math.cos(yaw),
            s = Math.sin(yaw)
          const h = (p: T.Vector2, road: Road, u: number) => map.roadHeight(p.x + c * u, p.y + s * u, road)
          const fl = h(b, front, -0.8),
            fr = h(b, front, 0.8),
            bl = h(a, back, -0.8),
            br = h(a, back, 0.8)
          const height = (fl + fr + bl + br) / 4
          // Free driving permits a wrong-way pass, a sudden cut across lanes
          // or a map jump. Fade close overlaps without affecting player physics.
          if (range < 15 ** 2 && Math.abs(height - y) < 2.6) {
            const angle = yaw - car.yaw,
              u = Math.abs(Math.cos(angle)),
              v = Math.abs(Math.sin(angle))
            const lateral =
              Math.abs(dx * c + dz * s) - model.halfWidth - (car.spec.width * u + car.spec.length * v) / 2
            const forward =
              Math.abs(dx * s - dz * c) - model.end - (car.spec.length * u + car.spec.width * v) / 2
            alpha *= clamp(Math.max((lateral - 0.2) / 1.15, (forward - 0.6) / 5), 0, 1)
          }
          if (alpha < 0.01) continue
          // Aggregate the audible pass-bys into one stereo field. Include
          // vertical separation so a car on an overpass stays in the distance.
          if (range < 90 * 90) {
            const distance = Math.sqrt(1 + range + 4 * (height - y) ** 2)
            const level =
              (((alpha * d.speed) / 27) * Math.max(0, 1 - distance / 100)) / (1 + 0.018 * distance * distance)
            const side = -dx * Math.cos(car.yaw) - dz * Math.sin(car.yaw)
            const rate =
              ((s * d.speed - Math.sin(car.course) * car.speed) * dx +
                (-c * d.speed + Math.cos(car.course) * car.speed) * dz) /
              distance
            energy += level
            balance += (level * side) / distance
            approach += level * clamp(rate / 45, -1, 1)
          }
          pose.position.set(x, height - 0.007, z)
          pose.rotation.set(
            Math.atan2(fl + fr - bl - br, 4 * r),
            -yaw,
            Math.atan2(fr + br - fl - bl, 3.2),
            'YXZ',
          )
          pose.updateMatrix()
          const body = bodies[d.model],
            index = body.mesh.count++,
            i = lights.mesh.count++
          const brake = d.braking ? 1.75 : 1
          body.mesh.setMatrixAt(index, pose.matrix)
          body.mesh.setColorAt(index, d.color)
          body.attr.setXYZ(index, alpha, d.at / model.tire, brake)
          lights.mesh.setMatrixAt(i, pose.matrix)
          lights.attr.setXYZW(i, alpha, model.sill - 0.28, model.end, brake)
        }
      }
    for (const { mesh, attr } of batches) {
      mesh.visible = mesh.count > 0
      if (!mesh.visible) continue
      for (const buffer of [mesh.instanceMatrix, mesh.instanceColor, attr]) {
        if (!buffer) continue
        buffer.clearUpdateRanges()
        buffer.addUpdateRange(0, mesh.count * buffer.itemSize)
        buffer.needsUpdate = true
      }
    }
    const weight = Math.max(0.01, energy)
    return { level: Math.min(1, energy), pan: balance / weight, approach: approach / weight }
  }
}
