import * as T from 'three'
import type { Car } from './drive'
import { axleFit } from './cars/axles'
import type { Terrain, Road } from './map'

// One fixed pool of instanced quads for rubber, one for smoke. The shader
// advances each puff from its birth time, including when rendering skips ticks.
export function effects(scene: T.Scene, map: Terrain) {
  let ticks = 0,
    lastSmoke = -4,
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

  const ends = Array.from({ length: 8 }, () => new T.Vector3())
  function step(car: Car, road: Road) {
    time.value = ++ticks / 120
    const s = Math.sin(car.yaw),
      c = Math.cos(car.yaw)
    const puff = ticks - lastSmoke >= 4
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
        const intensity = Math.sqrt(skid)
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
        if (puff) {
          const slot = smoke.take(),
            outward = side * (1.1 + random() * 1.8)
          const carry = car.speed * (0.13 + 0.13 * random())
          smoke.attrs[0].setXYZW(slot, x, map.roadHeight(x, z, road) + 0.12, z, time.value)
          smoke.attrs[1].setXYZW(
            slot,
            outward * c + carry * Math.sin(car.course),
            0.8 + random(),
            outward * s - carry * Math.cos(car.course),
            intensity,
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
    const intensity = Math.sqrt(car.drift)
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
      if (puff) {
        const slot = smoke.take(),
          outward = side * (1.1 + random() * 1.8)
        const carry = car.speed * (0.13 + 0.13 * random())
        smoke.attrs[0].setXYZW(slot, x, map.roadHeight(x, z, road) + 0.12, z, time.value)
        smoke.attrs[1].setXYZW(
          slot,
          outward * c + carry * Math.sin(car.course),
          0.8 + random(),
          outward * s - carry * Math.cos(car.course),
          intensity,
        )
      }
    }
    if (mark) lastMark = car.odometer
    if (puff) lastSmoke = ticks
  }
  function draw() {
    marks.draw()
    smoke.draw()
  }
  function reset() {
    marks.clear()
    smoke.clear()
    ticks = time.value = 0
    lastMark = -1
    lastMarks.fill(-1)
    lastSmoke = -4
    seed = 493
  }
  return { step, draw, reset }
}
