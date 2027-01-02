import * as T from 'three'
import type { Car } from './drive'
import { axleFit } from './cars/axles'
import { lookdevUniforms } from './lookdev'
import type { Terrain, Road } from './map'

// One fixed pool of instanced quads for rubber, one for smoke, one for
// water-spray/dust, plus 4 thermal brake-rotor glow discs. Shaders advance
// each puff from its birth time, including when rendering skips ticks.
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

  // Camera-facing, softly scalloped tire-smoke billows, tinted across time of day.
  const smoke = batch(
    96,
    1.3,
    ['origin', 'motion'],
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        clock: time,
        uDaylight: lookdevUniforms.uDaylight,
        uNight: lookdevUniforms.uNight,
      },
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
      uniform float uDaylight;
      uniform float uNight;
      varying vec2 p;
      varying float opacity;
      void main() {
        vec2 q = p + .085 * sin(p.yx * 6. + p * 3.) + .03 * cos(p * 14.);
        float soft = 1. - smoothstep(.01, .83, dot(q, q));
        vec3 duskTint = mix(vec3(.48, .41, .64), vec3(.92, .72, .58), soft);
        vec3 dayTint = mix(vec3(.66, .69, .75), vec3(.96, .95, .96), soft);
        vec3 nightTint = mix(vec3(.10, .12, .19), vec3(.25, .28, .39), soft);
        vec3 tint = mix(duskTint, dayTint, uDaylight);
        tint = mix(tint, nightTint, uNight);
        float alpha = mix(.36, .32, uNight) * opacity * soft * soft;
        gl_FragColor = vec4(tint, alpha);
        #include <colorspace_fragment>
      }`,
    }),
  )

  // Translucent 4-wheel water spray rooster tails (wet/rain) and golden-ochre
  // California foothill dust plumes. Capacity 384 keeps trailing rear rooster
  // tails intact at 40 Hz bursts across all 4 wheels plus extra rain wake puffs.
  // tint.w encodes kind: 0.0 front splash, 0.5 rear rooster tail, 0.88..1.0 dirt dust.
  const spray = batch(
    384,
    0.95,
    ['origin', 'motion', 'tint'],
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        clock: time,
        uDaylight: lookdevUniforms.uDaylight,
        uNight: lookdevUniforms.uNight,
      },
      vertexShader: `
      attribute vec4 origin, motion, tint;
      uniform float clock;
      varying vec2 p;
      varying vec4 vTint;
      varying float opacity;
      void main() {
        float age = min(.95, clock - origin.w);
        float isDust = smoothstep(.72, .92, tint.w);
        float isTail = smoothstep(.18, .48, tint.w) * (1. - isDust);
        float isFront = clamp(1. - isTail - isDust, 0., 1.);
        float rate = mix(3.6, 2.7, isDust);
        float spread = 1. - exp(-rate * age);
        float reach = mix(.48, .58, isTail);
        reach = mix(reach, .54, isDust);
        vec3 world = origin.xyz + motion.xyz * spread * reach;
        float frontLift = .52 * age - .34 * age * age;
        float tailLift = (1.18 + .52 * clamp(motion.w, 0., 1.)) * age - .62 * age * age;
        float dustLift = (.92 + .52 * spread) * age;
        world.y += max(0., frontLift * isFront + tailLift * isTail + dustLift * isDust);
        vec4 center = viewMatrix * vec4(world, 1.);
        float angle = origin.w * 43. + (2.0 + isDust * .4) * age;
        float c = cos(angle), s = sin(angle);
        p = mat2(c, s, -s, c) * position.xy * 2.;
        vTint = tint;
        float fadeIn = smoothstep(0., .035, age);
        float fadeOut = 1. - smoothstep(mix(.08, .12, isDust), .95, age);
        opacity = motion.w * fadeIn * fadeOut;
        opacity *= smoothstep(.65, 2.1, -center.z);
        float baseSize = .26 * isFront + .38 * isTail + .44 * isDust;
        float growSize = .96 * isFront + 1.58 * isTail + 1.98 * isDust;
        center.xy += position.xy * (baseSize + growSize * spread) * step(.001, opacity);
        gl_Position = projectionMatrix * center;
      }`,
      fragmentShader: `
      uniform float uDaylight;
      uniform float uNight;
      varying vec2 p;
      varying vec4 vTint;
      varying float opacity;
      void main() {
        vec2 q = p + .075 * sin(p.yx * 5. + p * 2.5) + .025 * cos(p * 11.);
        float soft = 1. - smoothstep(.01, .86, dot(q, q));
        float isDust = smoothstep(.72, .92, vTint.w);
        float isTail = smoothstep(.18, .48, vTint.w) * (1. - isDust);
        // Time-of-day lighting multiplier so spray & dust never glow neon-white at night.
        vec3 dayLight = mix(vec3(.78, .80, .84), vec3(1.04, 1.02, .98), soft);
        vec3 duskMist = mix(vec3(.56, .50, .68), vec3(.94, .76, .68), soft);
        vec3 duskDust = mix(vec3(.56, .45, .48), vec3(.96, .76, .56), soft);
        vec3 duskLight = mix(duskMist, duskDust, isDust);
        vec3 nightMist = mix(vec3(.16, .19, .30), vec3(.31, .36, .50), soft);
        vec3 nightDust = mix(vec3(.12, .12, .18), vec3(.25, .22, .25), soft);
        vec3 nightLight = mix(nightMist, nightDust, isDust);
        vec3 lightTint = mix(duskLight, dayLight, uDaylight);
        lightTint = mix(lightTint, nightLight, uNight);
        vec3 col = vTint.rgb * lightTint;
        float baseAlpha = mix(.29, .37, max(isTail, isDust));
        baseAlpha = mix(baseAlpha, baseAlpha * .92, uNight);
        gl_FragColor = vec4(col, baseAlpha * opacity * soft * soft);
        #include <colorspace_fragment>
      }`,
    }),
  )

  // Glowing hot brake-rotor discs (4-wheel pool: FL, FR, RL, RR). Oriented
  // vertical facing outward along each axle in wheel-local space so spokes
  // and calipers naturally occlude the incandescent iron friction ring.
  const rotorGeo = new T.PlaneGeometry(1, 1)
  rotorGeo.rotateY(Math.PI / 2)
  function makeRotorMaterial() {
    return new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: T.DoubleSide,
      blending: T.AdditiveBlending,
      uniforms: {
        uTemp: { value: 0 },
        uDaylight: lookdevUniforms.uDaylight,
        uNight: lookdevUniforms.uNight,
      },
      vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
      fragmentShader: `
      uniform float uTemp;
      uniform float uDaylight;
      uniform float uNight;
      varying vec2 vUv;
      void main() {
        // Normalized radius across the rotor quad (r=0.84 -> outer rotor edge).
        float r = length(vUv - 0.5) * 2.0;
        if (r > 1.0 || uTemp < 0.42) discard;

        // Swept cast-iron friction band (dark center hat + subtle heat corona).
        float ring = smoothstep(0.42, 0.50, r) * (1.0 - smoothstep(0.80, 0.88, r));
        float corona = (1.0 - smoothstep(0.76, 1.0, r)) * smoothstep(0.38, 0.72, r) * 0.24;
        float grain = 0.90 + 0.10 * cos(r * 42.0);
        float outerHot = 0.82 + 0.28 * smoothstep(0.48, 0.80, r);

        // Smooth blackbody ramp: hidden (<0.42) -> dark cherry-red (~0.50) ->
        // glowing incandescent orange-amber (>=0.80).
        float heat = clamp((uTemp - 0.42) / 0.50, 0.0, 1.0);
        float alpha = smoothstep(0.42, 0.52, uTemp);
        vec3 cherry = vec3(0.72, 0.06, 0.01);
        vec3 crimson = vec3(1.32, 0.18, 0.025);
        vec3 orange = vec3(2.15, 0.58, 0.07);
        vec3 amber = vec3(2.55, 1.06, 0.22);

        vec3 blackbody = mix(cherry, crimson, smoothstep(0.0, 0.34, heat));
        blackbody = mix(blackbody, orange, smoothstep(0.34, 0.72, heat));
        blackbody = mix(blackbody, amber, smoothstep(0.72, 1.0, heat));

        // Subtle hot-band boost toward the outer rotor edge under heavy fade.
        float rimGlow = pow(max(smoothstep(0.55, 0.84, r), 0.0), 1.6) * heat;
        blackbody += vec3(0.35, 0.20, 0.04) * rimGlow;

        float todScale = mix(1.0, 1.24, uDaylight) * mix(1.0, 0.82, uNight);
        float intensity = alpha * (ring * grain * outerHot + corona * heat) * todScale * 0.92;
        gl_FragColor = vec4(blackbody * intensity, clamp(intensity, 0.0, 1.0));
        #include <colorspace_fragment>
      }`,
    })
  }
  const frontRotorMat = makeRotorMaterial()
  const rearRotorMat = makeRotorMaterial()
  const rotorMeshes = Array.from({ length: 4 }, (_, i) => {
    const mesh = new T.Mesh(rotorGeo, i < 2 ? frontRotorMat : rearRotorMat)
    mesh.visible = false
    mesh.frustumCulled = false
    mesh.renderOrder = 3
    scene.add(mesh)
    return mesh
  })

  const ends = Array.from({ length: 8 }, () => new T.Vector3())
  const upAxis = new T.Vector3(0, 1, 0)
  const rootEuler = new T.Euler(0, 0, 0, 'YXZ')
  const rootQuat = new T.Quaternion()
  const steerQuat = new T.Quaternion()
  const wheelPos = new T.Vector3()
  const localOut = new T.Vector3()

  function emitSprayPuff(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    intensity: number,
    r: number,
    g: number,
    b: number,
    kind: number,
  ) {
    const slot = spray.take()
    spray.attrs[0].setXYZW(slot, x, y, z, time.value)
    spray.attrs[1].setXYZW(slot, vx, vy, vz, intensity)
    spray.attrs[2].setXYZW(slot, r, g, b, kind)
  }

  function updateRotors(car: Car, road: Road, s: number, c: number) {
    const tFront = car.brakeTempFront
    const tRear = car.brakeTempRear
    frontRotorMat.uniforms.uTemp.value = tFront
    rearRotorMat.uniforms.uTemp.value = tRear
    const hotFront = tFront >= 0.42
    const hotRear = tRear >= 0.42
    if (!hotFront && !hotRear) {
      for (const m of rotorMeshes) m.visible = false
      return
    }
    // Approximate road grade & cross-slope to keep discs flush with the hubs.
    const hF = map.roadHeight(car.x + s * 1.2, car.z - c * 1.2, road)
    const hR = map.roadHeight(car.x - s * 1.2, car.z + c * 1.2, road)
    const hL = map.roadHeight(car.x - c * 0.8, car.z - s * 0.8, road)
    const hRi = map.roadHeight(car.x + c * 0.8, car.z + s * 0.8, road)
    const roadPitch = Math.atan((hF - hR) / 2.4)
    const roadBank = Math.atan((hRi - hL) / 1.6)
    const rootY = map.roadHeight(car.x, car.z, road) + 0.018
    rootQuat.setFromEuler(rootEuler.set(roadPitch, -car.yaw, roadBank, 'YXZ'))

    for (let i = 0; i < 4; i++) {
      const mesh = rotorMeshes[i]
      const front = i < 2
      const hot = front ? hotFront : hotRear
      mesh.visible = hot
      if (!hot) continue

      const fit = axleFit(car.spec, front)
      const side = i % 2 === 0 ? -1 : 1
      const suspOffset = car.handling === 'sim' ? T.MathUtils.clamp(car.wheels[i].offset, -0.1, 0.1) : 0
      const steerAngle = front ? (car.handling === 'sim' ? car.wheels[i].steer : car.wheel) : 0

      // Seat disc between the physical rotor face and the spoke backs across all 18 cars.
      const maxHalf = (car.spec.width - fit.track) * 0.5 - 0.008
      const outboard = T.MathUtils.clamp(Math.min(maxHalf - 0.056, fit.radius * 0.2), 0.032, 0.088)
      const size = fit.radius * 1.18

      wheelPos.set(side * fit.track * 0.5, fit.radius + suspOffset, fit.z).applyQuaternion(rootQuat)
      steerQuat.setFromAxisAngle(upAxis, -steerAngle)
      mesh.quaternion.copy(rootQuat).multiply(steerQuat)
      localOut.set(side * outboard, 0, 0).applyQuaternion(mesh.quaternion)
      mesh.position.set(car.x + wheelPos.x + localOut.x, rootY + wheelPos.y + localOut.y, car.z + wheelPos.z + localOut.z)
      mesh.scale.set(size, size, size)
    }
  }

  function step(car: Car, road: Road, off = 0) {
    time.value = ++ticks / 120
    const s = Math.sin(car.yaw),
      c = Math.cos(car.yaw)
    const courseSin = Math.sin(car.course),
      courseCos = Math.cos(car.course)
    const puff = ticks - lastSmoke >= 4
    const sprayPuff = ticks - lastSpray >= 3
    const speedAbs = Math.abs(car.speed)
    const isRain = car.weather === 'rain'
    const isWetWeather = car.weather === 'wet' || isRain
    const wetAsphalt = isWetWeather && car.surfaceKind === 'asphalt'
    const offRoadDust = off > 0.2 || car.surfaceKind !== 'asphalt'
    const markScale = wetAsphalt ? (isRain ? 0.35 : 0.55) : 1

    updateRotors(car, road, s, c)

    if (sprayPuff && (wetAsphalt || offRoadDust)) {
      const peakSlip = car.handling === 'sim' ? Math.max(...car.wheels.map((w) => w.skid)) : car.drift
      const sprayMinSpeed = isRain ? 7 : 10
      const wantSpray = wetAsphalt && (speedAbs > sprayMinSpeed || peakSlip > 0.14)
      const wantDust = offRoadDust && (speedAbs > 3 || peakSlip > 0.12)
      if (wantSpray || wantDust) {
        const frontFit = axleFit(car.spec, true)
        const rearFit = axleFit(car.spec, false)
        const speedSign = car.speed >= 0 ? 1 : -1

        if (wantSpray) {
          const speedFactor = T.MathUtils.clamp((speedAbs - sprayMinSpeed) / (isRain ? 28 : 34), 0, 1)
          const baseIntensity = T.MathUtils.clamp(
            (isRain ? 0.36 : 0.2) + speedFactor * (isRain ? 0.62 : 0.5) + peakSlip * 0.42,
            0,
            1,
          )
          // Front splash (emit before rear tails so rear tails are never evicted first).
          for (let wheel = 0; wheel < 2; wheel++) {
            const side = wheel * 2 - 1
            const axle = frontFit.z
            const offset = (side * frontFit.track) / 2 + side * 0.08
            const x = car.x - axle * s + offset * c
            const z = car.z + axle * c + offset * s
            const y = map.roadHeight(x, z, road) + 0.09
            const outward = side * (1.25 + random() * 1.45)
            const back = -car.speed * (0.09 + 0.08 * random())
            emitSprayPuff(
              x,
              y,
              z,
              outward * c + back * courseSin,
              0.42 + random() * 0.55,
              outward * s - back * courseCos,
              baseIntensity * 0.72,
              0.76,
              0.83,
              0.93,
              0.0,
            )
          }
          // Rear rooster tails: taller trailing plumes behind the rear tires.
          const extraTail = isRain && speedAbs > 11
          for (let wheel = 0; wheel < 2; wheel++) {
            const side = wheel * 2 - 1
            const axle = rearFit.z
            const offset = (side * rearFit.track) / 2
            const trailOff = rearFit.radius * 0.55 * speedSign
            const x = car.x - (axle + trailOff) * s + offset * c
            const z = car.z + (axle + trailOff) * c + offset * s
            const y = map.roadHeight(x, z, road) + 0.14
            const outward = side * (0.55 + random() * 1.1)
            const back = -car.speed * (0.16 + 0.13 * random())
            emitSprayPuff(
              x,
              y,
              z,
              outward * c + back * courseSin,
              0.85 + random() * (isRain ? 1.15 : 0.8),
              outward * s - back * courseCos,
              baseIntensity,
              0.78,
              0.85,
              0.95,
              0.5,
            )
            if (extraTail) {
              const out2 = side * (0.35 + random() * 0.75)
              const back2 = -car.speed * (0.24 + 0.14 * random())
              emitSprayPuff(
                x - rearFit.radius * 0.35 * speedSign * s,
                y + 0.1,
                z + rearFit.radius * 0.35 * speedSign * c,
                out2 * c + back2 * courseSin,
                1.25 + random() * 1.05,
                out2 * s - back2 * courseCos,
                Math.min(1, baseIntensity * 0.9),
                0.81,
                0.87,
                0.96,
                0.58,
              )
            }
          }
        } else {
          // Foothill dirt/gravel dust plumes from all 4 wheels above ~3 m/s.
          const isGravel = car.surfaceKind === 'gravel'
          const emitIntensity = Math.min(1, 0.3 + speedAbs / 21 + peakSlip * 0.65)
          for (let i = 0; i < 4; i++) {
            const front = i < 2
            const fit = front ? frontFit : rearFit
            const side = i % 2 === 0 ? -1 : 1
            const trailOff = (front ? 0.15 : 0.48) * fit.radius * speedSign
            const x = car.x - (fit.z + trailOff) * s + ((side * fit.track) / 2) * c
            const z = car.z + (fit.z + trailOff) * c + ((side * fit.track) / 2) * s
            const y = map.roadHeight(x, z, road) + (front ? 0.1 : 0.13)
            const outward = side * ((front ? 1.05 : 0.8) + random() * 1.45)
            const back = -car.speed * ((front ? 0.1 : 0.15) + 0.12 * random())
            const v = (random() - 0.5) * 0.08
            // Rich golden-ochre California dirt (darker damp umber when wet, warmer limestone-tan on gravel).
            const r = isWetWeather ? 0.47 + v : isGravel ? 0.74 + v : 0.73 + v
            const g = isWetWeather ? 0.37 + v * 0.8 : isGravel ? 0.64 + v * 0.85 : 0.54 + v * 0.8
            const b = isWetWeather ? 0.25 + v * 0.6 : isGravel ? 0.47 + v * 0.7 : 0.30 + v * 0.6
            emitSprayPuff(
              x,
              y,
              z,
              outward * c + back * courseSin,
              (front ? 0.55 : 0.78) + random() * (front ? 0.75 : 1.05),
              outward * s - back * courseCos,
              emitIntensity * (front ? 0.76 : 1.0),
              r,
              g,
              b,
              front ? 0.88 : 1.0,
            )
          }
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
            outward * c + carry * courseSin,
            0.8 + random(),
            outward * s - carry * courseCos,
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
          outward * c + carry * courseSin,
          0.8 + random(),
          outward * s - carry * courseCos,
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
    frontRotorMat.uniforms.uTemp.value = 0
    rearRotorMat.uniforms.uTemp.value = 0
    for (const m of rotorMeshes) m.visible = false
    ticks = time.value = 0
    lastMark = -1
    lastMarks.fill(-1)
    lastSmoke = -4
    lastSpray = -3
    seed = 493
  }
  return { step, draw, reset }
}
