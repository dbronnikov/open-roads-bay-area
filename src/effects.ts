import * as T from 'three'
import type { Car } from './drive'
import { axleFit } from './cars/axles'
import type { Terrain, Road } from './map'

// One fixed pool of instanced quads for rubber, one for smoke. The shader
// advances each puff from its birth time, including when rendering skips ticks.
export function effects(scene: T.Scene, map: Terrain) {
  let ticks = 0,
    lastSmoke = -4,
    lastSpray = -3,
    lastMark = -1,
    seed = 493
  const lastMarks = [-1, -1, -1, -1]
  const time = { value: 0 }
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const quad = new T.PlaneGeometry(1, 1)
  function batch(capacity: number, life: number, names: string[], material: T.ShaderMaterial) {
    const geometry = new T.InstancedBufferGeometry()
    geometry.setIndex(quad.index)
    geometry.setAttribute('position', quad.attributes.position)
    geometry.setAttribute('uv', quad.attributes.uv)
    const attrs = names.map((name) => {
      const attr = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
      attr.setUsage(T.DynamicDrawUsage)
      geometry.setAttribute(name, attr)
      return attr
    })
    const mesh = new T.Mesh(geometry, material)
    mesh.frustumCulled = false
    mesh.renderOrder = material.polygonOffset ? 1 : 2
    scene.add(mesh)
    let head = 0,
      until = 0,
      dirty = false
    geometry.instanceCount = 0
    function clear() {
      head = geometry.instanceCount = until = 0
    }
    function take() {
      if (time.value >= until) clear()
      until = time.value + life
      dirty = true
      geometry.instanceCount = Math.min(capacity, geometry.instanceCount + 1)
      return head++ % capacity
    }
    function draw() {
      if (time.value >= until) clear()
      if (dirty) for (const attr of attrs) attr.needsUpdate = true
      dirty = false
    }
    return { attrs, take, draw, clear }
  }

  const marks = batch(
    2048,
    7,
    ['a0', 'a1', 'b0', 'b1'],
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      forceSinglePass: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
      uniforms: { clock: time },
      vertexShader: `
      attribute vec4 a0, a1, b0, b1;
      uniform float clock;
      varying vec2 tread;
      void main() {
        vec4 a = mix(a0, a1, uv.x), b = mix(b0, b1, uv.x);
        float life = 1. - smoothstep(4., 7., clock - b.w);
        tread = vec2(uv.x, life * a.w);
        gl_Position = projectionMatrix * viewMatrix * vec4(mix(a.xyz, b.xyz, uv.y), 1.);
      }`,
      fragmentShader: `
      varying vec2 tread;
      void main() {
        float edge = smoothstep(0., .16, min(tread.x, 1. - tread.x));
        float grooves = .9 - .1 * cos(25.133 * tread.x);
        gl_FragColor = vec4(.005, .004, .014, .69 * tread.y * edge * grooves);
        #include <colorspace_fragment>
      }`,
    }),
  )

  // Camera-facing, softly scalloped billows. Fade before they reach the lens.
  const smoke = batch(
    96,
    1.3,
    ['origin', 'motion'],
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { clock: time },
      vertexShader: `
      attribute vec4 origin, motion;
      uniform float clock;
      varying vec2 p;
      varying float opacity;
      void main() {
        float age = min(1.3, clock - origin.w);
        float spread = 1. - exp(-2.4 * age);
        vec3 world = origin.xyz + motion.xyz * spread * .42;
        world.y += age * .72;
        vec4 center = viewMatrix * vec4(world, 1.);
        float angle = origin.w * 61. + 1.8 * age;
        float c = cos(angle), s = sin(angle);
        p = mat2(c, s, -s, c) * position.xy * 2.;
        opacity = motion.w * smoothstep(0., .045, age) * (1. - smoothstep(.08, 1.3, age));
        opacity *= smoothstep(.8, 2.4, -center.z);
        center.xy += position.xy * (.48 + 1.95 * spread) * step(.001, opacity);
        gl_Position = projectionMatrix * center;
      }`,
      fragmentShader: `
      varying vec2 p;
      varying float opacity;
      void main() {
        vec2 q = p + .085 * sin(p.yx * 6. + p * 3.) + .03 * cos(p * 14.);
        float soft = 1. - smoothstep(.01, .83, dot(q,q));
        vec3 tint = mix(vec3(.61,.53,.8), vec3(1.,.77,.63), soft);
        gl_FragColor = vec4(tint, .36 * opacity * soft * soft);
        #include <colorspace_fragment>
      }`,
    }),
  )

  // Translucent water-spray mist in wet/rain and warm dust plumes off-road.
  const spray = batch(
    128,
    0.85,
    ['origin', 'motion', 'tint'],
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { clock: time },
      vertexShader: `
      attribute vec4 origin, motion, tint;
      uniform float clock;
      varying vec2 p;
      varying vec4 vTint;
      varying float opacity;
      void main() {
        float age = min(.85, clock - origin.w);
        float spread = 1. - exp(-3.4 * age);
        vec3 world = origin.xyz + motion.xyz * spread * .48;
        world.y += age * (.55 + tint.w * .35);
        vec4 center = viewMatrix * vec4(world, 1.);
        float angle = origin.w * 43. + 2.1 * age;
        float c = cos(angle), s = sin(angle);
        p = mat2(c, s, -s, c) * position.xy * 2.;
        vTint = tint;
        opacity = motion.w * smoothstep(0., .04, age) * (1. - smoothstep(.08, .85, age));
        opacity *= smoothstep(.7, 2.2, -center.z);
        center.xy += position.xy * (.42 + 1.45 * spread) * step(.001, opacity);
        gl_Position = projectionMatrix * center;
      }`,
      fragmentShader: `
      varying vec2 p;
      varying vec4 vTint;
      varying float opacity;
      void main() {
        vec2 q = p + .07 * sin(p.yx * 5. + p * 2.5);
        float soft = 1. - smoothstep(.01, .86, dot(q,q));
        gl_FragColor = vec4(vTint.rgb, .3 * opacity * soft * soft);
        #include <colorspace_fragment>
      }`,
    }),
  )

  const ends = Array.from({ length: 8 }, () => new T.Vector3())
  function step(car: Car, road: Road, off = 0) {
    time.value = ++ticks / 120
    const s = Math.sin(car.yaw),
      c = Math.cos(car.yaw)
    const puff = ticks - lastSmoke >= 4
    const sprayPuff = ticks - lastSpray >= 3
    const speedAbs = Math.abs(car.speed)
    const isWetWeather = car.weather === 'wet' || car.weather === 'rain'
    const wetAsphalt = isWetWeather && car.surfaceKind === 'asphalt'
    const offRoadDust = off > 0.2 || car.surfaceKind !== 'asphalt'
    const markScale = wetAsphalt ? (car.weather === 'rain' ? 0.35 : 0.55) : 1

    if (sprayPuff && (wetAsphalt || offRoadDust)) {
      const peakSlip = car.handling === 'sim' ? Math.max(...car.wheels.map((w) => w.skid)) : car.drift
      const wantSpray = wetAsphalt && (speedAbs > 10 || peakSlip > 0.14)
      const wantDust = offRoadDust && (speedAbs > 4 || peakSlip > 0.12)
      if (wantSpray || wantDust) {
        const rear = axleFit(car.spec, false)
        const emitIntensity = wantDust
          ? Math.min(1, 0.28 + speedAbs / 24 + peakSlip * 0.65)
          : Math.min(1, (car.weather === 'rain' ? 0.42 : 0.22) + (speedAbs - 10) / 36 + peakSlip * 0.45)
        const r = wantDust ? (isWetWeather ? 0.46 : 0.68) : 0.78
        const g = wantDust ? (isWetWeather ? 0.39 : 0.56) : 0.85
        const b = wantDust ? (isWetWeather ? 0.32 : 0.41) : 0.94
        const driftFlag = wantDust ? 1 : 0.2
        for (let wheel = 0; wheel < 2; wheel++) {
          const side = wheel * 2 - 1
          const axle = rear.z,
            offset = (side * rear.track) / 2
          const x = car.x - axle * s + offset * c,
            z = car.z + axle * c + offset * s
          const slot = spray.take()
          const outward = side * (0.7 + random() * 1.4)
          const back = -car.speed * (0.14 + 0.12 * random())
          spray.attrs[0].setXYZW(slot, x, map.roadHeight(x, z, road) + 0.1, z, time.value)
          spray.attrs[1].setXYZW(
            slot,
            outward * c + back * Math.sin(car.course),
            0.55 + random() * (wantDust ? 0.9 : 1.15),
            outward * s - back * Math.cos(car.course),
            emitIntensity,
          )
          spray.attrs[2].setXYZW(slot, r, g, b, driftFlag)
        }
        lastSpray = ticks
      }
    }

    if (car.handling === 'sim') {
      let emittedPuff = false
      for (let i = 0; i < 4; i++) {
        const skid = car.wheels[i].skid
        if (skid <= 0.14) {
          lastMarks[i] = -1
          continue
        }
        const fit = axleFit(car.spec, i < 2)
        const side = i % 2 === 0 ? -1 : 1
        const axle = fit.z,
          offset = (side * fit.track) / 2
        const x = car.x - axle * s + offset * c,
          z = car.z + axle * c + offset * s
        const intensity = Math.sqrt(skid) * markScale
        const mark = lastMarks[i] < 0 || car.odometer - lastMarks[i] >= 0.32
        if (mark) {
          const slot = lastMarks[i] < 0 ? -1 : marks.take()
          for (let edge = 0; edge < 2; edge++) {
            const point = ends[i * 2 + edge],
              u = (edge - 0.5) * 0.28
            if (slot >= 0) marks.attrs[edge].setXYZW(slot, point.x, point.y, point.z, intensity)
            point.set(x + u * c, map.roadHeight(x + u * c, z + u * s, road) + 0.008, z + u * s)
            if (slot >= 0) marks.attrs[2 + edge].setXYZW(slot, point.x, point.y, point.z, time.value)
          }
          lastMarks[i] = car.odometer
        }
        if (puff && !wetAsphalt && !offRoadDust) {
          const slot = smoke.take(),
            outward = side * (1.1 + random() * 1.8)
          const carry = car.speed * (0.13 + 0.13 * random())
          smoke.attrs[0].setXYZW(slot, x, map.roadHeight(x, z, road) + 0.12, z, time.value)
          smoke.attrs[1].setXYZW(
            slot,
            outward * c + carry * Math.sin(car.course),
            0.8 + random(),
            outward * s - carry * Math.cos(car.course),
            Math.sqrt(skid),
          )
          emittedPuff = true
        }
      }
      if (emittedPuff) lastSmoke = ticks
      return
    }
    if (car.drift < 0.055) {
      lastMark = -1
      return
    }
    const mark = lastMark < 0 || car.odometer - lastMark >= 0.32
    if (!mark && !puff) return
    const intensity = Math.sqrt(car.drift) * markScale
    const rear = axleFit(car.spec, false)
    for (let wheel = 0; wheel < 2; wheel++) {
      const side = wheel * 2 - 1
      const axle = rear.z,
        offset = (side * rear.track) / 2
      const x = car.x - axle * s + offset * c,
        z = car.z + axle * c + offset * s
      if (mark) {
        const slot = lastMark < 0 ? -1 : marks.take()
        for (let edge = 0; edge < 2; edge++) {
          const point = ends[wheel * 2 + edge],
            u = (edge - 0.5) * 0.28
          if (slot >= 0) marks.attrs[edge].setXYZW(slot, point.x, point.y, point.z, intensity)
          point.set(x + u * c, map.roadHeight(x + u * c, z + u * s, road) + 0.008, z + u * s)
          if (slot >= 0) marks.attrs[2 + edge].setXYZW(slot, point.x, point.y, point.z, time.value)
        }
      }
      if (puff && !wetAsphalt && !offRoadDust) {
        const slot = smoke.take(),
          outward = side * (1.1 + random() * 1.8)
        const carry = car.speed * (0.13 + 0.13 * random())
        smoke.attrs[0].setXYZW(slot, x, map.roadHeight(x, z, road) + 0.12, z, time.value)
        smoke.attrs[1].setXYZW(
          slot,
          outward * c + carry * Math.sin(car.course),
          0.8 + random(),
          outward * s - carry * Math.cos(car.course),
          Math.sqrt(car.drift),
        )
      }
    }
    if (mark) lastMark = car.odometer
    if (puff) lastSmoke = ticks
  }
  function draw() {
    marks.draw()
    smoke.draw()
    spray.draw()
  }
  function reset() {
    marks.clear()
    smoke.clear()
    spray.clear()
    ticks = time.value = 0
    lastMark = -1
    lastMarks.fill(-1)
    lastSmoke = -4
    lastSpray = -3
    seed = 493
  }
  return { step, draw, reset }
}
