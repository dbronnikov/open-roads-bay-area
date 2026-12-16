import * as T from 'three'
import type { RailLine } from './railTypes.ts'
import { trainFinish, coach, truck, articulation, autoRack, locomotive } from './trainModels.ts'

const clamp = (x: number) => Math.min(1, Math.max(x, 0))
const mod = (x: number, n: number) => x - n * Math.floor(x / n)

// Each route has its own distance coordinate, increasing in its operating
// direction. Wheel contacts and the camera read exactly the same rail path.
function track(line: RailLine, reverse = false) {
  const p = reverse ? [...line.points].reverse() : line.points
  let length = 0
  const station = p.map(([x, y, z], i) => {
    if (i) length += Math.hypot(x - p[i - 1][0], z - p[i - 1][2])
    return length
  })
  function at(s: number, out: T.Vector3) {
    let i = 0,
      j = p.length - 1
    while (j - i > 1) {
      const k = (j + i) >>> 1
      if (station[k] < s) i = k
      else j = k
    }
    const t = (s - station[i]) / (station[j] - station[i] || 1),
      a = p[i],
      b = p[j]
    return out.set(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t)
  }
  function project(x: number, z: number) {
    let best = Infinity,
      s = 0
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1],
        b = p[i],
        dx = b[0] - a[0],
        dz = b[2] - a[2]
      const t = clamp(((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1))
      const d = (x - a[0] - dx * t) ** 2 + (z - a[2] - dz * t) ** 2
      if (d < best) {
        best = d
        s = station[i - 1] + t * (station[i] - station[i - 1])
      }
    }
    return s
  }
  return { at, project, length }
}
type Track = ReturnType<typeof track>

// Integrate cruise with a constant-acceleration approach or departure.
// Signed time is relative to the instant of arrival at the stopping mark.
function travel(t: number, v: number, accel: number) {
  const ramp = Math.min(t, v / accel)
  return 0.5 * accel * ramp * ramp + v * (t - ramp)
}
function doors(t: number, dwell: number) {
  const u = clamp(Math.min(t - 0.7, dwell - 1.2 - t) / 1.65)
  return u * u * (3 - 2 * u)
}

// Times are deliberately compressed for the game. More than one train can
// be visible on a corridor. Both ends of every six-car D-E-E-E-E-D set
// have cabs. Each car is 70 ft over couplers and 10 ft 6 in wide.
const coachLength = 21.336,
  headway = 58,
  dwell = 17
const bartPosition = (mark: number, t: number) =>
  t < 0 ? mark - travel(-t, 28.5, 1.07) : mark + travel(Math.max(0, t - dwell), 18.9, 1)

// Kinki Sharyo LRVs stop at the other three stations as well. Integrate
// three phases for each interstation run, shortening cruise on short links.
function lightRail(path: Track) {
  const stops = [
    path.project(-3924.23, 2556.55),
    path.project(-2927.91, 2462.87),
    path.project(-1543.66, 2373.02),
    path.project(-588.72, 2971.98),
  ]
  const milpitas = stops[3]
  stops.sort((a, b) => a - b)
  const v = 16,
    accel = 1.25,
    pause = 14
  const times = [0]
  for (let i = 1; i < stops.length; i++)
    times[i] = times[i - 1] + pause + (stops[i] - stops[i - 1]) / v + v / accel
  const origin = times[stops.indexOf(milpitas)]
  return (seconds: number) => {
    const t = seconds + origin
    for (let i = 0; i < stops.length; i++) {
      const arrival = times[i]
      if (t < arrival) {
        const outgoing = i === 0 ? Infinity : t - (times[i - 1] + pause)
        const s =
          outgoing < arrival - t
            ? stops[i - 1] + travel(outgoing, v, accel)
            : stops[i] - travel(arrival - t, v, accel)
        return { s, open: 0 }
      }
      if (t < arrival + pause) return { s: stops[i], open: doors(t - arrival, pause) }
    }
    return { s: stops.at(-1)! + travel(t - times.at(-1)! - pause, v, accel), open: 0 }
  }
}

export function trains(scene: T.Scene, lines: RailLine[]) {
  const main = (kind: RailLine['kind']) =>
    lines.filter((l) => l.kind === kind && l.role === 'main').map((l, i) => track(l, i === 1))
  const bart = main('bart'),
    vta = main('vta')
  const marks = bart.map((path) => path.project(-575.055, 2853.562))
  const timetable = vta.map(lightRail)
  // Long parallel tracks in the Milpitas yard. Keep both consists clear
  // of their approach switches and never dispatch them over road crossings.
  const yard = [792733917, 792733912].flatMap((id) => {
    const line = lines.find((l) => l.kind === 'freight' && l.role === 'yard' && l.ways.includes(id))
    return line ? [track(line)] : []
  })
  const material = trainFinish()
  const batches: T.InstancedMesh[] = []
  function batch(name: string, geo: T.BufferGeometry, capacity: number) {
    const mesh = new T.InstancedMesh(geo, material, capacity)
    mesh.name = name
    mesh.count = 0
    mesh.frustumCulled = false
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    const state = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(
      T.DynamicDrawUsage,
    )
    geo.setAttribute('state', state)
    scene.add(mesh)
    batches.push(mesh)
    return { mesh, state }
  }
  type Group = ReturnType<typeof batch>
  const cab = batch('BART · D car', coach(true), 36)
  const intermediate = batch('BART · E car', coach(false), 72)
  const broad = batch('BART · trucks', truck(1.676, 0.381, 1.06), 216)
  const lrv = batch('VTA · 900 series', coach(true, false), 48)
  const bellows = batch('VTA · articulation', articulation(5.16), 24)
  const standard = batch('VTA · trucks', truck(1.435, 0.33, 0.95), 72)
  const diesel = batch('Union Pacific · locomotive', locomotive(), 2)
  const racks = [
    batch('Auto rack · gold', autoRack('#d49a39'), 32),
    batch('Auto rack · red', autoRack('#ae4f36'), 32),
  ]
  const heavy = batch('Freight · trucks', truck(1.435, 0.449, 0.91), 68)
  const pose = new T.Object3D(),
    a = new T.Vector3(),
    b = new T.Vector3(),
    mid = new T.Vector3()
  const view = new T.Frustum(),
    clip = new T.Matrix4(),
    bounds = new T.Sphere(mid)
  function align(path: Track, s: number, half: number, reverse = false) {
    path.at(s - half, a)
    path.at(s + half, b)
    pose.position.addVectors(a, b).multiplyScalar(0.5)
    if (reverse) b.subVectors(a, b)
    else b.sub(a)
    pose.rotation.set(-Math.atan2(b.y, Math.hypot(b.x, b.z)), Math.atan2(b.x, b.z), 0, 'YXZ')
    pose.updateMatrix()
  }
  function put(group: Group, open = 0, route = 0, id = 0, rear = false) {
    const i = group.mesh.count++
    group.mesh.setMatrixAt(i, pose.matrix)
    group.state.setXYZW(i, open, route, id, rear ? 1 : 0)
  }
  function bogie(type: Group, path: Track, s: number, radius: number) {
    align(path, s, radius)
    put(type)
  }

  function update(seconds: number, camera: T.Camera) {
    let level = 0,
      pitch = 0,
      door = 0,
      rolling = 0
    const listen = (path: Track, s: number, speed: number, opening: number) => {
      if (s < 0 || s > path.length) return
      const d = path.at(s, mid).distanceTo(camera.position)
      if (d >= 100) return
      const amount = (1 - d / 100) ** 2
      const sound = amount * (0.1 + 0.9 * Math.min(speed / 20, 1))
      if (sound > level) {
        pitch = speed
        level = sound
      }
      rolling = Math.max(rolling, amount * Math.min(1, speed / 12))
      door = Math.max(door, amount * 4 * opening * (1 - opening))
    }
    for (const batch of batches) batch.count = 0
    camera.updateMatrixWorld()
    view.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    const near = (path: Track, s: number, margin: number) => {
      if (s < 0 || s > path.length) return false
      path.at(s, mid)
      bounds.radius = margin + 2
      return mid.distanceToSquared(camera.position) < (670 + margin) ** 2 && view.intersectsSphere(bounds)
    }
    for (const [i, path] of bart.entries()) {
      const clock = seconds + (i ? -17 : 6)
      for (let j = -5; j <= 7; j++) {
        const t = mod(clock, headway) + j * headway
        const center = bartPosition(marks[i], t)
        if (center < -64 || center > path.length + 64) continue
        const open = doors(t, dwell)
        // Southbound Green and Orange trains share Berryessa as their
        // terminus. Northbound service alternates Richmond and Daly City.
        const alternate = mod(Math.floor(clock / headway) - j, 2)
        const route = i ? (alternate ? 2 : 1) : alternate ? 3 : 0
        for (let k = 0; k < 6; k++) {
          const s = center + coachLength * (2.5 - k)
          listen(path, s, t < 0 ? Math.min(-t * 1.07, 28.5) : Math.min(18.9, Math.max(0, t - dwell)), open)
          if (!near(path, s, 12)) continue
          const rear = k === 5
          align(path, s, 7.62, rear)
          put(k === 0 || rear ? cab : intermediate, rear ? open : -open, route, k + 6 * i, rear)
          for (const sign of [-1, 1]) bogie(broad, path, s + sign * 7.62, 1.06)
        }
      }
    }
    for (const [i, path] of vta.entries()) {
      for (let j = -5; j <= 5; j++) {
        const t = mod(seconds + (i ? -31 : 5), 119) + j * 119
        const { s, open } = timetable[i](t)
        const speed = (timetable[i](t + 0.05).s - s) * 20
        for (const sign of [-1, 1]) {
          const center = s + 13.716 * sign
          listen(path, center, speed, open)
          if (!near(path, center, 15)) continue
          align(path, center, 1.04)
          put(bellows)
          bogie(standard, path, center, 0.9)
          for (const end of [-1, 1]) {
            const half = center + 7.31 * end
            align(path, half, 4.41, end < 0)
            put(lrv, end * open, 4 + i, 0, sign === end && end < 0)
            bogie(standard, path, center + 10.217 * end, 0.95)
          }
        }
      }
    }
    for (const [idx, path] of yard.entries()) {
      const lead = path.length * 0.825
      for (let i = 0; i <= 15; i++) {
        const s = lead - (i > 0 ? 23 + (i - 1) * 27.16 : 0)
        if (!near(path, s, 15)) continue
        const pivot = i > 0 ? 10.04 : 5.57
        align(path, s, pivot)
        put(i === 0 ? diesel : racks[(i + idx) % 4 === 0 ? 1 : 0])
        for (const sign of [-1, 1]) bogie(heavy, path, s + sign * pivot, 0.91)
      }
    }
    for (const mesh of batches) {
      mesh.visible = mesh.count > 0
      if (!mesh.visible) continue
      mesh.instanceMatrix.needsUpdate = true
      mesh.geometry.getAttribute('state').needsUpdate = true
    }
    return { level, pitch, rolling, door }
  }
  function follow(seconds: number) {
    // Follow a particular southbound D car until the southern crop, then
    // switch to the set five headways behind it, just inside the north cut.
    const t = mod(seconds, headway * 5) - headway * 4 + 6
    const s = bartPosition(marks[0], t) + 2.5 * coachLength
    align(bart[0], s, 7.62)
    const { x, y, z } = pose.position
    return { x, y, z, yaw: Math.atan2(b.x, -b.z) }
  }
  return Object.assign(update, { follow })
}
