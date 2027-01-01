// Pure Node 24 verification for road/verge surfaces, hydroplaning, and brake thermal fade.
import assert from 'node:assert/strict'
import { Car, dt } from '../src/drive.ts'
import { surfaceModifiers, stepBrakeThermal, BRAKE_FADE_ONSET } from '../src/surfacePhysics.ts'
import { vehicles, mph } from '../src/vehicles.ts'

const idle = { gas: false, brake: false, hand: false, steer: 0 }
const brake = { ...idle, brake: true }
const right = { ...idle, steer: 1 }

// 1. Dry asphalt baseline = 1.0 unchanged across speeds & drivetrains.
for (const v of [0, 12, 24, 35, 55]) {
  for (const awd of [false, true]) {
    const m = surfaceModifiers('dry', 0, v, awd)
    assert.equal(m.gripScale, 1)
    assert.equal(m.peakAngleScale, 1)
    assert.equal(m.stiffnessScale, 1)
    assert.equal(m.rollingDrag, 0)
    assert.equal(m.hydroplane, 0)
    assert.equal(m.kind, 'asphalt')
  }
}

// 2. Wet / rain stopping distance increases realistically (60 -> 0 mph, sim mode).
const s2000 = vehicles.find((v) => v.id === 's2000')
const evo9 = vehicles.find((v) => v.id === 'evo9')
const r1s = vehicles.find((v) => v.id === 'r1s')
const crown = vehicles.find((v) => v.id === 'crown')
assert(s2000 && evo9 && r1s && crown)

function stopDistance(spec, weather, startMph = 60) {
  const car = new Car(spec, 'sim')
  car.weather = weather
  car.reset({ x: 0, z: 0, yaw: 0 })
  car.speed = startMph / mph
  let ticks = 0
  while (car.speed > 0 && ++ticks < 2400) car.step(brake, 0, 0)
  assert.equal(car.speed, 0, `${spec.id} failed to stop in ${weather}`)
  return { meters: -car.z, ticks, frontTemp: car.brakeTempFront, rearTemp: car.brakeTempRear, fade: car.brakeFade }
}

const stopDry = stopDistance(s2000, 'dry')
const stopWet = stopDistance(s2000, 'wet')
const stopRain = stopDistance(s2000, 'rain')
assert(stopWet.meters > stopDry.meters * 1.1, `wet stop ${stopWet.meters} should exceed dry ${stopDry.meters}`)
assert(stopRain.meters > stopWet.meters * 1.05, `rain stop ${stopRain.meters} should exceed wet ${stopWet.meters}`)

// 3. Rain hydroplaning reduces high-speed cornering grip vs low-speed rain.
const rainLowMod = surfaceModifiers('rain', 0, 18, false)
const rainHighMod = surfaceModifiers('rain', 0, 38, false)
assert.equal(rainLowMod.hydroplane, 0)
assert(rainHighMod.hydroplane > 0.5 && rainHighMod.hydroplane <= 1)
assert(rainHighMod.gripScale < rainLowMod.gripScale - 0.1)

function lateralG(spec, weather, speedMs) {
  const car = new Car(spec, 'sim')
  car.weather = weather
  car.reset({ x: 0, z: 0, yaw: 0 })
  car.speed = speedMs
  for (let i = 0; i < 90; i++) car.step({ ...right, gas: true, throttle: 0.25 }, 0, 0)
  return { g: Math.abs(car.lateral) / 9.81, hydro: car.hydroplane }
}
const cornerRainLow = lateralG(s2000, 'rain', 18)
const cornerRainHigh = lateralG(s2000, 'rain', 38)
assert.equal(cornerRainLow.hydro, 0)
assert(cornerRainHigh.hydro > 0.5)
assert(cornerRainHigh.g < cornerRainLow.g, `high-speed rain lateralG ${cornerRainHigh.g} >= low-speed ${cornerRainLow.g}`)

// 4. Gravel & dirt: AWD retains higher grip than RWD.
const rwdGravel = surfaceModifiers('dry', 0.5, 20, false)
const awdGravel = surfaceModifiers('dry', 0.5, 20, true)
const rwdDirt = surfaceModifiers('dry', 0.9, 20, false)
const awdDirt = surfaceModifiers('dry', 0.9, 20, true)
assert.equal(rwdGravel.kind, 'gravel')
assert.equal(awdGravel.kind, 'gravel')
assert.equal(rwdDirt.kind, 'dirt')
assert.equal(awdDirt.kind, 'dirt')
assert(awdGravel.gripScale > rwdGravel.gripScale)
assert(awdDirt.gripScale > rwdDirt.gripScale)
assert(rwdGravel.rollingDrag > 0 && awdDirt.rollingDrag > 0)

// 5. Single 60 -> 0 mph stop leaves brakeFade === 1 for every vehicle.
const singleStopTemps = {}
for (const spec of vehicles) {
  const res = stopDistance(spec, 'dry', 60)
  assert.equal(res.fade, 1, `${spec.id} faded on a single 60->0 stop (temp=${res.frontTemp.toFixed(3)})`)
  assert(res.frontTemp < BRAKE_FADE_ONSET, `${spec.id} frontTemp ${res.frontTemp} >= ${BRAKE_FADE_ONSET}`)
  singleStopTemps[spec.id] = Number(res.frontTemp.toFixed(3))
}

// 6. Sustained downhill braking heats brakeTempFront > 0.72 with fade < 1.0, then cools down.
const dhCar = new Car(crown, 'sim')
dhCar.reset({ x: 0, z: 0, yaw: 0 })
dhCar.speed = 60 / mph
let peakTemp = 0
let minFade = 1
for (let cycle = 0; cycle < 4; cycle++) {
  // Drive back up to ~60 mph down a -9% grade (like Sierra Summit Descent).
  for (let i = 0; i < 600 && dhCar.speed < 60 / mph; i++) {
    dhCar.step({ ...idle, gas: true }, 0, -0.09)
  }
  // Hard downhill braking zone down to ~20 mph.
  for (let i = 0; i < 600 && dhCar.speed > 20 / mph; i++) {
    dhCar.step({ ...idle, brake: true, pressure: 0.95 }, 0, -0.09)
    peakTemp = Math.max(peakTemp, dhCar.brakeTempFront)
    minFade = Math.min(minFade, dhCar.brakeFade)
  }
}
assert(peakTemp > BRAKE_FADE_ONSET, `downhill peakTemp ${peakTemp.toFixed(3)} should exceed ${BRAKE_FADE_ONSET}`)
assert(minFade < 1 && minFade >= 0.72, `downhill minFade ${minFade.toFixed(3)} should be in [0.72, 1)`)

const hotBeforeCool = dhCar.brakeTempFront
dhCar.speed = 30
for (let i = 0; i < 1800; i++) dhCar.step(idle, 0, 0) // 15s airflow coasting
const cooledTemp = dhCar.brakeTempFront
assert(cooledTemp < hotBeforeCool - 0.12, `brakes did not cool enough: ${hotBeforeCool.toFixed(3)} -> ${cooledTemp.toFixed(3)}`)

// 7. EV regen reduces friction-brake heating compared with zero-regen heavy stop at identical deceleration.
const evThermal = stepBrakeThermal(0, 0, 80000, 40000, 25, 1, r1s)
const fullFriction = stepBrakeThermal(0, 0, 220000, 110000, 25, 1, r1s)
assert(evThermal.frontTemp < fullFriction.frontTemp)

// 8. Sports rotor class cools/resists heating better than heavy chassis per watt/kg.
const gt3 = vehicles.find((v) => v.id === 'gt310')
assert(gt3)
const sportHeat = stepBrakeThermal(0, 0, 200 * gt3.mass, 100 * gt3.mass, 25, 1, gt3)
const heavyHeat = stepBrakeThermal(0, 0, 200 * crown.mass, 100 * crown.mass, 25, 1, crown)
assert(sportHeat.frontTemp < heavyHeat.frontTemp)

// 9. Weather persists across reset() and select(), while thermal/surface/hydroplane reset.
const persist = new Car(s2000, 'sim')
persist.weather = 'rain'
persist.speed = 35
persist.step(idle, 0.8, 0)
assert(persist.surfaceKind === 'dirt')
persist.brakeTempFront = 0.85
persist.brakeFade = 0.87
persist.reset({ x: 0, z: 0, yaw: 0 })
assert.equal(persist.weather, 'rain')
assert.equal(persist.surfaceKind, 'asphalt')
assert.equal(persist.brakeTempFront, 0)
assert.equal(persist.brakeTempRear, 0)
assert.equal(persist.brakeFade, 1)
assert.equal(persist.hydroplane, 0)
persist.select(evo9, 'sim')
assert.equal(persist.weather, 'rain')

// Report concise metrics for verification logs.
console.log(
  JSON.stringify(
    {
      s2000Stop60M: {
        dry: Number(stopDry.meters.toFixed(2)),
        wet: Number(stopWet.meters.toFixed(2)),
        rain: Number(stopRain.meters.toFixed(2)),
      },
      s2000RainCornerG: {
        low18ms: { g: Number(cornerRainLow.g.toFixed(3)), hydro: Number(cornerRainLow.hydro.toFixed(3)) },
        high38ms: { g: Number(cornerRainHigh.g.toFixed(3)), hydro: Number(cornerRainHigh.hydro.toFixed(3)) },
      },
      gravelGrip: { rwd: Number(rwdGravel.gripScale.toFixed(3)), awd: Number(awdGravel.gripScale.toFixed(3)) },
      singleStopFrontTemp: {
        s2000: singleStopTemps.s2000,
        crown: singleStopTemps.crown,
        gt310: singleStopTemps.gt310,
        r1s: singleStopTemps.r1s,
      },
      downhillCrown: {
        peakFrontTemp: Number(peakTemp.toFixed(3)),
        minBrakeFade: Number(minFade.toFixed(3)),
        beforeCool: Number(hotBeforeCool.toFixed(3)),
        after15sCool: Number(cooledTemp.toFixed(3)),
      },
    },
    null,
    2,
  ),
)
