// Lazy GLB bespoke cockpit runtime: loads per-car cockpit.glb with accurate 3D
// dash/console/pillars/mirrors/steering wheel, live steering wheel rotation,
// live high-res CanvasTexture instrument clusters (14 real-world styles with
// tach, speedo, gear, shift lights, G-meter, EV power/regen, hybrid eco, kei
// telltales, commercial bus air-brake dash & hypercar milled chronometers),
// live center infotainment navigation radar, and LHD/RHD/Center live mirrors.
import * as T from 'three'
import type { Car } from '../drive'
import { mph, type Vehicle } from '../vehicles'
import { gearLabel, shaftRPM, voiceFor } from '../powertrain'
import { getProfile } from '../drivetrain'
import { applyPaintSwatch, getAutomotiveEnvMap } from '../cars/automotiveShader'
import { getSharedGltfLoader } from '../cars/glbLoader'
import {
  onPaintChange,
  resolveCarPaint,
  resolveCarPaintSwatch,
  type CockpitConfig,
  type GaugeStyle,
} from '../cars/registry'
import type { Seat } from './fit'
import type { CockpitInstance, MirrorPass } from './hood'
import { driverMirror } from './rearview'

const cockpitCache = new Map<string, T.Group>()
const cockpitInflight = new Map<string, Promise<T.Group>>()

export function isGlbCockpitLoaded(carId: string): boolean {
  return cockpitCache.has(carId)
}

export function preloadGlbCockpit(carId: string, glbUrl: string): Promise<T.Group> {
  const hit = cockpitCache.get(carId)
  if (hit) return Promise.resolve(hit)
  let pending = cockpitInflight.get(carId)
  if (!pending) {
    const loader = getSharedGltfLoader()
    pending = loader
      .loadAsync(glbUrl)
      .then((gltf) => {
        const group = new T.Group()
        group.name = `glb-cockpit-tpl-${carId}`
        group.add(gltf.scene)
        group.traverse((obj) => {
          if (obj instanceof T.Mesh) {
            const geom = obj.geometry as T.BufferGeometry
            if (!geom.attributes.normal) geom.computeVertexNormals()
            geom.userData.sharedTemplate = true
            const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
            for (const m of mats) {
              const std = m as T.MeshStandardMaterial | undefined
              if (std?.map) std.map.userData.sharedTexture = true
              if (std?.normalMap) std.normalMap.userData.sharedTexture = true
              if (std?.emissiveMap) std.emissiveMap.userData.sharedTexture = true
            }
          }
        })
        cockpitCache.set(carId, group)
        return group
      })
      .finally(() => {
        cockpitInflight.delete(carId)
      })
    cockpitInflight.set(carId, pending)
  }
  return pending
}

function findNode(root: T.Object3D, explicit: string | undefined, pattern: RegExp): T.Object3D | undefined {
  if (explicit) {
    const exact = root.getObjectByName(explicit)
    if (exact) return exact
    const low = explicit.toLowerCase()
    let ci: T.Object3D | undefined
    root.traverse((o) => {
      if (!ci && o.name.toLowerCase() === low) ci = o
    })
    if (ci) return ci
  }
  let match: T.Object3D | undefined
  root.traverse((o) => {
    if (!match && o !== root && o.name && pattern.test(o.name)) match = o
  })
  return match
}

function findMesh(root: T.Object3D, explicit: string | undefined, pattern: RegExp): T.Mesh | undefined {
  const node = findNode(root, explicit, pattern)
  if (!node) return undefined
  if (node instanceof T.Mesh) return node
  let inner: T.Mesh | undefined
  node.traverse((o) => {
    if (!inner && o instanceof T.Mesh) inner = o
  })
  return inner
}

function createInteriorMaterials(accentHex: string, spec: Vehicle) {
  const envMap = getAutomotiveEnvMap('sunset')
  const bodyPaint = new T.MeshPhysicalMaterial({ envMap })
  const initialPaint = resolveCarPaint(spec)
  applyPaintSwatch(bodyPaint, initialPaint, resolveCarPaintSwatch(spec, initialPaint))
  const leather = new T.MeshStandardMaterial({
    color: '#1b1d24',
    roughness: 0.72,
    metalness: 0.06,
    envMap,
    envMapIntensity: 0.45,
  })
  const dashUpper = new T.MeshStandardMaterial({
    color: '#23252f',
    roughness: 0.76,
    metalness: 0.05,
    envMap,
    envMapIntensity: 0.4,
  })
  const alcantara = new T.MeshStandardMaterial({
    color: '#181920',
    roughness: 0.94,
    metalness: 0.02,
    envMap,
    envMapIntensity: 0.2,
  })
  const piano = new T.MeshPhysicalMaterial({
    color: '#0e0f15',
    roughness: 0.09,
    metalness: 0.1,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    envMap,
    envMapIntensity: 1.2,
  })
  const metal = new T.MeshStandardMaterial({
    color: '#bcc2ce',
    roughness: 0.26,
    metalness: 0.86,
    envMap,
    envMapIntensity: 1.15,
  })
  const darkMetal = new T.MeshStandardMaterial({
    color: '#4c5160',
    roughness: 0.34,
    metalness: 0.72,
    envMap,
    envMapIntensity: 0.9,
  })
  const wood = new T.MeshPhysicalMaterial({
    color: '#5b4031',
    roughness: 0.56,
    metalness: 0.04,
    clearcoat: 0.18,
    clearcoatRoughness: 0.4,
    envMap,
    envMapIntensity: 0.5,
  })
  const carbon = new T.MeshPhysicalMaterial({
    color: '#1f222b',
    roughness: 0.28,
    metalness: 0.28,
    clearcoat: 0.85,
    clearcoatRoughness: 0.1,
    envMap,
    envMapIntensity: 1.05,
  })
  const accent = new T.MeshStandardMaterial({
    color: accentHex,
    roughness: 0.42,
    metalness: 0.18,
    envMap,
    envMapIntensity: 0.65,
  })
  const led = new T.MeshBasicMaterial({ color: accentHex, toneMapped: false })
  const gap = new T.MeshBasicMaterial({ color: '#07080d' })
  const mirrorGlass = new T.MeshPhysicalMaterial({
    color: '#6e7b8e',
    metalness: 0.92,
    roughness: 0.05,
    envMap,
    envMapIntensity: 1.4,
  })

  return {
    bodyPaint,
    leather,
    dashUpper,
    alcantara,
    piano,
    metal,
    darkMetal,
    wood,
    carbon,
    accent,
    led,
    gap,
    mirrorGlass,
    all: [bodyPaint, leather, dashUpper, alcantara, piano, metal, darkMetal, wood, carbon, accent, led, gap, mirrorGlass],
  }
}

function classifyInteriorMat(
  matName: string,
  meshName: string,
  mats: ReturnType<typeof createInteriorMaterials>,
  explicitMap?: Record<string, string>,
): T.Material | null {
  const mapped = explicitMap?.[matName] ?? explicitMap?.[meshName]
  const key = (mapped ?? `${matName} ${meshName}`).toLowerCase()
  if (/(?:^|[\s._-])(?:wood|walnut|ash|oak|timber)(?:$|[\s._-])|wood_trim|woodgrain|interiorwood/.test(key)) return mats.wood
  if (/alcantara|suede|headliner|pillar_fabric/.test(key)) return mats.alcantara
  if (/carbon|cf_/.test(key)) return mats.carbon
  if (/piano|gloss_black|bezel_gloss|screen_bezel/.test(key)) return mats.piano
  if (/(?:^|[\s._-])led(?:$|[\s._-])|ambient|emissive|backlight|strip_light|hazard/.test(key)) return mats.led
  if (/stitch|accent|stripe|marker_12|red_ring|start_button/.test(key)) return mats.accent
  if (/mirror_glass|mirror_lens/.test(key)) return mats.mirrorGlass
  if (/(?:^|[\s._-])paint(?:$|[\s._-])|body_paint|mirror_cap|mirror_housing|door_paint|exterior_paint/.test(key))
    return mats.bodyPaint
  if (/steel|gunmetal|dark_metal|stalk|column|vent_slat/.test(key)) return mats.darkMetal
  if (/chrome|aluminum|aluminium|brushed|metal|paddle|badge|emblem|dial_ring|silver/.test(key)) return mats.metal
  if (/gap|recess|cavity|vent_back|black_void/.test(key)) return mats.gap
  if (/dash|cowl|top_pad|binnacle/.test(key)) return mats.dashUpper
  if (/leather|wheel|grip|seat|door|console|trim|plastic|armrest|pillar/.test(key)) return mats.leather
  return null
}

// --- Live High-Res Dynamic Instrument Cluster Renderer ---

interface ClusterTelemetry {
  speedMph: number
  rpm: number
  redline: number
  gear: string
  throttle: number
  brake: number
  braking: boolean
  regenActive: boolean
  lateralG: number
  longG: number
  odometerMiles: number
  isEv: boolean
  isHybrid: boolean
  shiftCut: boolean
  revLimiter: boolean
}

function createGaugeRenderer(
  spec: Vehicle,
  config: CockpitConfig,
  hasSeparateCenterScreen: boolean,
): { texture: T.CanvasTexture; draw: (t: ClusterTelemetry, radarCanvas: HTMLCanvasElement | null) => void } {
  const profile = getProfile(spec)
  const isEv = profile.kind === 'ev'
  const style: GaugeStyle =
    config.gaugeStyle ?? (isEv ? 'ev-dual' : spec.make === 'Porsche' ? 'porsche-5dial' : 'analog-sport')

  const isWideTablet = style === 'ev-minimal'
  const width = isWideTablet ? 1024 : 1024
  const height = isWideTablet ? 576 : 384

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')!
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.minFilter = T.LinearFilter
  texture.magFilter = T.LinearFilter
  texture.anisotropy = 4
  texture.generateMipmaps = false

  const accent = config.accentColor ?? (isEv ? '#5ee6ff' : '#ff5a36')
  const maxSpeed = config.maxSpeedMph ?? Math.ceil((spec.topSpeed * mph + 15) / 20) * 20
  const maxRpm = Math.ceil((config.redline ?? profile.redline ?? 8000) / 1000) * 1000 + 1000

  function drawAnalogDial(
    cx: number,
    cy: number,
    r: number,
    value: number,
    maxVal: number,
    majorStep: number,
    redStart: number | null,
    label: string,
    sublabel: string,
    faceColor: string,
    inkColor: string,
    needleColor: string,
    div1000 = false,
  ) {
    const start = Math.PI * 0.76
    const sweep = Math.PI * 1.48

    // Face + subtle radial sheen
    const grad = ctx.createRadialGradient(cx, cy - r * 0.25, r * 0.1, cx, cy, r)
    grad.addColorStop(0, faceColor)
    grad.addColorStop(1, '#090b10')
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, Math.PI * 2)
    ctx.fill()

    // Metallic bezel ring
    ctx.lineWidth = Math.max(4, r * 0.045)
    ctx.strokeStyle = '#6f7788'
    ctx.stroke()

    // Redline arc
    if (redStart !== null && redStart < maxVal) {
      const a0 = start + (redStart / maxVal) * sweep
      const a1 = start + sweep
      ctx.beginPath()
      ctx.arc(cx, cy, r * 0.84, a0, a1)
      ctx.strokeStyle = '#f0302a'
      ctx.lineWidth = r * 0.08
      ctx.stroke()
    }

    // Ticks & numerals
    const minorStep = majorStep / 5
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (let v = 0; v <= maxVal + 0.01; v += minorStep) {
      const frac = v / maxVal
      const a = start + frac * sweep
      const major = Math.abs(v % majorStep) < 0.01 || Math.abs((v % majorStep) - majorStep) < 0.01
      const inRed = redStart !== null && v >= redStart
      const rOuter = r * 0.88
      const rInner = r * (major ? 0.74 : 0.81)
      ctx.strokeStyle = inRed ? '#ff4438' : inkColor
      ctx.lineWidth = major ? 3.5 : 1.6
      ctx.beginPath()
      ctx.moveTo(cx + Math.cos(a) * rInner, cy + Math.sin(a) * rInner)
      ctx.lineTo(cx + Math.cos(a) * rOuter, cy + Math.sin(a) * rOuter)
      ctx.stroke()

      if (major) {
        const rText = r * 0.6
        ctx.fillStyle = inRed ? '#ff5448' : inkColor
        ctx.font = `700 ${Math.round(r * 0.16)}px "Barlow Condensed", Arial, sans-serif`
        ctx.fillText(String(div1000 ? Math.round(v / 1000) : Math.round(v)), cx + Math.cos(a) * rText, cy + Math.sin(a) * rText)
      }
    }

    ctx.fillStyle = '#9ea6b8'
    ctx.font = `600 ${Math.round(r * 0.11)}px "IBM Plex Mono", monospace`
    ctx.fillText(label, cx, cy - r * 0.24)
    if (sublabel) {
      ctx.fillStyle = accent
      ctx.font = `700 ${Math.round(r * 0.11)}px "IBM Plex Mono", monospace`
      ctx.fillText(sublabel, cx, cy + r * 0.34)
    }

    // Glowing needle
    const clamped = Math.max(0, Math.min(1, value / maxVal))
    const na = start + clamped * sweep
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate(na)
    ctx.fillStyle = needleColor
    ctx.beginPath()
    ctx.moveTo(-r * 0.16, -4)
    ctx.lineTo(r * 0.84, -1.5)
    ctx.lineTo(r * 0.84, 1.5)
    ctx.lineTo(-r * 0.16, 4)
    ctx.closePath()
    ctx.fill()
    ctx.restore()

    // Center hub cap
    ctx.fillStyle = '#252935'
    ctx.beginPath()
    ctx.arc(cx, cy, r * 0.11, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#7e8699'
    ctx.lineWidth = 2.5
    ctx.stroke()
  }

  function drawShiftLights(rpmFrac: number, y: number) {
    if (config.hasShiftLights === false) return
    const count = 11
    const span = 340
    const startX = width / 2 - span / 2
    const flash = rpmFrac > 0.96 && (Math.floor(performance.now() / 75) & 1) === 0
    for (let i = 0; i < count; i++) {
      const threshold = 0.68 + (i / (count - 1)) * 0.28
      const lit = flash || rpmFrac >= threshold
      const x = startX + (i / (count - 1)) * span
      const col = i < 4 ? '#35e87e' : i < 8 ? '#ffb82e' : '#ff322a'
      ctx.fillStyle = lit ? col : '#1d202b'
      ctx.beginPath()
      ctx.arc(x, y, 7, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  function draw(t: ClusterTelemetry, radarCanvas: HTMLCanvasElement | null) {
    ctx.fillStyle = '#070910'
    ctx.fillRect(0, 0, width, height)

    const rpmFrac = t.redline > 0 ? Math.min(1.02, t.rpm / t.redline) : 0

    if (style === 'ev-minimal') {
      // Tesla minimalist landscape center touchscreen:
      // Left 38%: clean driving panel (MPH, PRND rail, power/regen bar, autopilot lane)
      // Right 62%: live Bay Area navigation map (#radar)
      const splitX = Math.round(width * 0.39)
      ctx.fillStyle = '#10141d'
      ctx.fillRect(0, 0, splitX, height)

      // Top power / regen bidirectional bar
      const barY = 26
      const barW = splitX - 48
      ctx.fillStyle = '#232a38'
      ctx.fillRect(24, barY, barW, 8)
      const midX = 24 + barW * 0.32
      const powerFrac = t.braking || t.regenActive ? -Math.min(1, t.brake * 0.8 + (t.regenActive ? 0.35 : 0)) : t.throttle
      if (powerFrac >= 0) {
        ctx.fillStyle = '#e8eef8'
        ctx.fillRect(midX, barY, barW * 0.68 * powerFrac, 8)
      } else {
        ctx.fillStyle = '#2be37c'
        const rw = barW * 0.32 * Math.abs(powerFrac)
        ctx.fillRect(midX - rw, barY, rw, 8)
      }

      // Huge crisp speed readout
      ctx.textAlign = 'left'
      ctx.textBaseline = 'alphabetic'
      ctx.fillStyle = '#f5f8ff'
      ctx.font = '700 132px "Barlow Condensed", Arial, sans-serif'
      ctx.fillText(String(Math.round(t.speedMph)), 28, 168)
      ctx.fillStyle = '#7e8ba3'
      ctx.font = '600 26px "IBM Plex Mono", monospace'
      ctx.fillText('MPH', 210, 162)

      // Gear rail P R N D
      const gears = ['P', 'R', 'N', 'D']
      const activeGear = t.gear === 'R' ? 'R' : t.speedMph < 0.5 && t.throttle < 0.05 ? 'P' : 'D'
      ctx.font = '700 28px "IBM Plex Mono", monospace'
      gears.forEach((g, idx) => {
        ctx.fillStyle = g === activeGear ? '#ffffff' : '#4a5568'
        ctx.fillText(g, 32 + idx * 42, 224)
      })

      // Subtle perspective lane graphic with stylized ego car chevron
      const laneCx = splitX * 0.5
      ctx.strokeStyle = '#33415c'
      ctx.lineWidth = 4
      ctx.beginPath()
      ctx.moveTo(laneCx - 120, height - 24)
      ctx.lineTo(laneCx - 38, 280)
      ctx.moveTo(laneCx + 120, height - 24)
      ctx.lineTo(laneCx + 38, 280)
      ctx.stroke()

      // Stylized car silhouette on driving visualization
      ctx.fillStyle = '#d6dfee'
      ctx.beginPath()
      ctx.roundRect(laneCx - 34, 370, 68, 134, 18)
      ctx.fill()
      ctx.fillStyle = '#1b2434'
      ctx.beginPath()
      ctx.roundRect(laneCx - 24, 396, 48, 56, 8)
      ctx.fill()
      if (t.braking) {
        ctx.fillStyle = '#ff2a1e'
        ctx.fillRect(laneCx - 30, 496, 60, 7)
      }

      // Odometer & charge bar footer
      ctx.fillStyle = '#7c8ba6'
      ctx.font = '600 20px "IBM Plex Mono", monospace'
      ctx.fillText(`${t.odometerMiles.toFixed(1)} mi  ·  84%`, 28, height - 22)

      // Right pane: live navigation radar or dark Bay Area map card
      ctx.fillStyle = '#141925'
      ctx.fillRect(splitX + 2, 0, width - splitX - 2, height)
      if (!hasSeparateCenterScreen && radarCanvas && radarCanvas.width > 0) {
        ctx.drawImage(radarCanvas, splitX + 12, 12, width - splitX - 24, height - 24)
      } else {
        ctx.fillStyle = '#253147'
        ctx.font = '600 28px "Barlow Condensed", Arial, sans-serif'
        ctx.textAlign = 'center'
        ctx.fillText('BAY AREA NAVIGATION', splitX + (width - splitX) / 2, height / 2)
      }
      ctx.strokeStyle = '#273144'
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.moveTo(splitX, 0)
      ctx.lineTo(splitX, height)
      ctx.stroke()
    } else if (style === 'ev-dual') {
      // Rivian / Lucid / Taycan sleek wide EV binnacle
      const bg = ctx.createLinearGradient(0, 0, 0, height)
      bg.addColorStop(0, '#101826')
      bg.addColorStop(1, '#060a12')
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, width, height)

      // Left arc: Power / Regen meter
      const lx = 220
      const cy = height * 0.54
      const r = 132
      ctx.beginPath()
      ctx.arc(lx, cy, r, Math.PI * 0.75, Math.PI * 2.25)
      ctx.strokeStyle = '#1c273b'
      ctx.lineWidth = 22
      ctx.stroke()
      const powerVal = t.braking || t.regenActive ? -(0.35 + t.brake * 0.65) : t.throttle
      const zeroAngle = Math.PI * 1.15
      ctx.beginPath()
      if (powerVal >= 0) {
        ctx.arc(lx, cy, r, zeroAngle, zeroAngle + powerVal * Math.PI * 1.1)
        ctx.strokeStyle = accent
      } else {
        ctx.arc(lx, cy, r, zeroAngle + powerVal * Math.PI * 0.4, zeroAngle)
        ctx.strokeStyle = '#38e890'
      }
      ctx.lineWidth = 22
      ctx.stroke()
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = powerVal < 0 ? '#4af29b' : '#dfeaff'
      ctx.font = '700 42px "IBM Plex Mono", monospace'
      ctx.fillText(powerVal < 0 ? 'REGEN' : `${Math.round(powerVal * 100)}%`, lx, cy - 8)
      ctx.fillStyle = '#7b8ca8'
      ctx.font = '600 20px "IBM Plex Mono", monospace'
      ctx.fillText('POWER', lx, cy + 32)

      // Center: huge speed + drive mode
      ctx.fillStyle = '#f8fbff'
      ctx.font = '700 156px "Barlow Condensed", Arial, sans-serif'
      ctx.fillText(String(Math.round(t.speedMph)), width / 2, height * 0.46)
      ctx.fillStyle = '#8fa3c4'
      ctx.font = '600 28px "IBM Plex Mono", monospace'
      ctx.fillText('MPH', width / 2, height * 0.72)

      // Right pod: Gear & G-meter
      const rx = width - 220
      ctx.fillStyle = '#111a2b'
      ctx.beginPath()
      ctx.arc(rx, cy, 118, 0, Math.PI * 2)
      ctx.fill()
      ctx.strokeStyle = '#2d3f5e'
      ctx.lineWidth = 4
      ctx.stroke()
      ctx.fillStyle = t.gear === 'R' ? '#ff5740' : accent
      ctx.font = '700 84px "Barlow Condensed", Arial, sans-serif'
      ctx.fillText(t.gear, rx, cy - 12)
      ctx.fillStyle = '#7b8ca8'
      ctx.font = '600 20px "IBM Plex Mono", monospace'
      ctx.fillText(`${t.odometerMiles.toFixed(1)} MI`, rx, cy + 56)
    } else if (style === 'porsche-5dial') {
      // Authentic 5 overlapping Porsche dials with giant center tach
      ctx.fillStyle = '#08090e'
      ctx.fillRect(0, 0, width, height)
      drawShiftLights(rpmFrac, 22)
      // Outer auxiliary pods
      drawAnalogDial(104, 212, 74, 0.55, 1, 0.5, null, 'OIL', 'BAR', '#14161f', '#cbd2e0', '#ff5436')
      drawAnalogDial(width - 104, 212, 74, 0.82, 1, 0.5, null, 'FUEL', 'TEMP', '#14161f', '#cbd2e0', '#ff5436')
      // Left speedo + right digital pod
      drawAnalogDial(286, 206, 120, t.speedMph, maxSpeed, 40, null, 'MPH', '', '#14161f', '#f4f6fa', '#ff4733')
      drawAnalogDial(width - 286, 206, 120, Math.min(1.5, Math.hypot(t.lateralG, t.longG)), 1.5, 0.5, null, 'G-FORCE', t.gear, '#11141d', '#cbd4e6', accent)
      // Hero center yellow-faced or bright tachometer
      drawAnalogDial(
        width / 2,
        204,
        152,
        t.rpm,
        maxRpm,
        1000,
        t.redline,
        '×1000',
        `GT`,
        '#e8e4d4',
        '#141720',
        '#e02820',
        true,
      )
      // Digital speed + gear inset at bottom of center tach
      ctx.fillStyle = '#0c0e14'
      ctx.fillRect(width / 2 - 58, 266, 116, 46)
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = '#ffb538'
      ctx.font = '700 32px "IBM Plex Mono", monospace'
      ctx.fillText(`${Math.round(t.speedMph)} · ${t.gear}`, width / 2, 289)
    } else if (style === 'jdm-digital') {
      // S2000 / Type R / GR86 sweeping segmented LED tach bar + bold digital speed/gear
      ctx.fillStyle = '#07080d'
      ctx.fillRect(0, 0, width, height)
      drawShiftLights(rpmFrac, 28)
      const segs = 42
      const bx0 = 70
      const bw = width - 140
      for (let i = 0; i < segs; i++) {
        const frac = i / (segs - 1)
        const lit = frac <= rpmFrac
        const x = bx0 + frac * bw
        const curveY = 128 - Math.sin(frac * Math.PI * 0.85) * 46
        const h = 36 + frac * 28
        const inRed = frac >= t.redline / maxRpm
        ctx.fillStyle = !lit ? '#1c1f2b' : inRed ? '#ff2a22' : frac > 0.72 ? '#ff9422' : accent
        ctx.fillRect(x, curveY - h / 2, bw / segs - 4, h)
      }
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = '#fff5e4'
      ctx.font = '700 148px "Barlow Condensed", Arial, sans-serif'
      ctx.fillText(String(Math.round(t.speedMph)), width * 0.44, 265)
      ctx.fillStyle = '#9aa3b8'
      ctx.font = '600 28px "IBM Plex Mono", monospace'
      ctx.fillText('MPH', width * 0.44, 344)

      // Giant gear indicator box
      ctx.fillStyle = '#141724'
      ctx.beginPath()
      ctx.roundRect(width * 0.68 - 64, 185, 128, 146, 14)
      ctx.fill()
      ctx.strokeStyle = accent
      ctx.lineWidth = 4
      ctx.stroke()
      ctx.fillStyle = t.gear === 'R' ? '#ff4638' : accent
      ctx.font = '700 108px "Barlow Condensed", Arial, sans-serif'
      ctx.fillText(t.gear, width * 0.68, 258)
    } else if (style === 'digital-sport') {
      // Modern supercar / M-sport digital cluster with bar tach, giant gear, G-meter
      ctx.fillStyle = '#070911'
      ctx.fillRect(0, 0, width, height)
      drawShiftLights(rpmFrac, 26)

      // Tapered horizontal rev bar
      const bars = 36
      for (let i = 0; i < bars; i++) {
        const f = i / (bars - 1)
        const lit = f <= rpmFrac
        const x = 64 + f * (width - 128)
        const bh = 24 + f * 36
        const col = f > 0.86 ? '#ff2c24' : f > 0.68 ? '#ffaa22' : accent
        ctx.fillStyle = lit ? col : '#181c28'
        ctx.fillRect(x, 108 - bh, (width - 128) / bars - 5, bh)
      }

      // Center giant gear + digital MPH
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = t.revLimiter ? '#ff3428' : '#ffffff'
      ctx.font = '700 144px "Barlow Condensed", Arial, sans-serif'
      ctx.fillText(t.gear, width / 2, 212)
      ctx.fillStyle = '#dce6f8'
      ctx.font = '700 58px "IBM Plex Mono", monospace'
      ctx.fillText(`${Math.round(t.speedMph)} MPH`, width / 2, 326)

      // Left RPM numeric readout
      ctx.fillStyle = '#8b99b3'
      ctx.font = '600 22px "IBM Plex Mono", monospace'
      ctx.fillText('RPM', 180, 185)
      ctx.fillStyle = '#f2f6ff'
      ctx.font = '700 56px "IBM Plex Mono", monospace'
      ctx.fillText(String(Math.round(t.rpm / 10) * 10), 180, 240)

      // Right live G-force reticle
      const gx = width - 180
      const gy = 235
      ctx.strokeStyle = '#2a334a'
      ctx.lineWidth = 3
      for (const gr of [36, 72]) {
        ctx.beginPath()
        ctx.arc(gx, gy, gr, 0, Math.PI * 2)
        ctx.stroke()
      }
      ctx.beginPath()
      ctx.moveTo(gx - 78, gy)
      ctx.lineTo(gx + 78, gy)
      ctx.moveTo(gx, gy - 78)
      ctx.lineTo(gx, gy + 78)
      ctx.stroke()
      const dx = Math.max(-1.4, Math.min(1.4, t.lateralG)) * 48
      const dy = Math.max(-1.4, Math.min(1.4, -t.longG)) * 48
      ctx.fillStyle = accent
      ctx.beginPath()
      ctx.arc(gx + dx, gy + dy, 9, 0, Math.PI * 2)
      ctx.fill()
    } else if (style === 'jdm-retro') {
      // 80s/90s JDM amber & green period cluster (AE86 / NSX / RX-7 / MR2 / 280Z / Supra)
      ctx.fillStyle = '#090a0e'
      ctx.fillRect(0, 0, width, height)
      // Subtle period brushed housing frame
      ctx.strokeStyle = '#252832'
      ctx.lineWidth = 6
      ctx.strokeRect(8, 8, width - 16, height - 16)

      // Outboard vintage auxiliary pods: OIL + TEMP left, BOOST/VOLT + FUEL right
      const drawRetroAux = (cx: number, cy: number, r: number, frac: number, title: string, lo: string, hi: string) => {
        ctx.fillStyle = '#111319'
        ctx.beginPath()
        ctx.arc(cx, cy, r, 0, Math.PI * 2)
        ctx.fill()
        ctx.strokeStyle = '#404552'
        ctx.lineWidth = 3
        ctx.stroke()
        const a0 = Math.PI * 0.85
        const a1 = Math.PI * 2.15
        ctx.beginPath()
        ctx.arc(cx, cy, r * 0.74, a0, a1)
        ctx.strokeStyle = '#ffaa48'
        ctx.lineWidth = 2.5
        ctx.stroke()
        for (let i = 0; i <= 6; i++) {
          const a = a0 + (i / 6) * (a1 - a0)
          ctx.beginPath()
          ctx.moveTo(cx + Math.cos(a) * r * 0.6, cy + Math.sin(a) * r * 0.6)
          ctx.lineTo(cx + Math.cos(a) * r * 0.76, cy + Math.sin(a) * r * 0.76)
          ctx.strokeStyle = i === 6 ? '#ff4428' : '#ffb858'
          ctx.lineWidth = i % 3 === 0 ? 3 : 1.5
          ctx.stroke()
        }
        const na = a0 + Math.max(0, Math.min(1, frac)) * (a1 - a0)
        ctx.strokeStyle = '#ff5428'
        ctx.lineWidth = 3.5
        ctx.beginPath()
        ctx.moveTo(cx, cy)
        ctx.lineTo(cx + Math.cos(na) * r * 0.64, cy + Math.sin(na) * r * 0.64)
        ctx.stroke()
        ctx.fillStyle = '#262934'
        ctx.beginPath()
        ctx.arc(cx, cy, 6, 0, Math.PI * 2)
        ctx.fill()
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillStyle = '#ffbc62'
        ctx.font = '700 13px "IBM Plex Mono", monospace'
        ctx.fillText(title, cx, cy + r * 0.42)
        ctx.font = '600 11px "IBM Plex Mono", monospace'
        ctx.fillText(lo, cx - r * 0.42, cy + r * 0.18)
        ctx.fillText(hi, cx + r * 0.42, cy + r * 0.18)
      }

      drawRetroAux(78, 114, 52, 0.54 + t.throttle * 0.18, 'OIL', 'L', 'H')
      drawRetroAux(78, 268, 52, 0.48, 'TEMP', 'C', 'H')
      const boostFrac = 0.25 + Math.min(0.75, t.throttle * (0.35 + rpmFrac * 0.65))
      drawRetroAux(width - 78, 114, 52, boostFrac, 'BOOST', '-', '+')
      drawRetroAux(width - 78, 268, 52, 0.76, 'FUEL', 'E', 'F')

      // Twin primary warm-amber period dials (Speedo Left, Tach Right) with generous center bay
      drawAnalogDial(296, 194, 140, t.speedMph, maxSpeed, 20, null, 'MPH', 'km/h', '#121318', '#ffba5a', '#ff4d22', false)
      drawAnalogDial(width - 296, 194, 140, t.rpm, maxRpm, 1000, t.redline, '×1000 r/min', '', '#121318', '#ffba5a', '#ff4d22', true)

      // Vintage green-phosphor digital gear + 6-digit mechanical odometer strip
      ctx.fillStyle = '#0c1310'
      ctx.beginPath()
      ctx.roundRect(width / 2 - 42, 116, 84, 96, 6)
      ctx.fill()
      ctx.strokeStyle = '#2d4536'
      ctx.lineWidth = 2.5
      ctx.stroke()
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = t.gear === 'R' ? '#ff5538' : '#58f29e'
      ctx.font = '700 66px "IBM Plex Mono", monospace'
      ctx.fillText(t.gear, width / 2, 166)

      // Mechanical rolling odometer drums
      const odoStr = String(Math.floor(t.odometerMiles * 10) % 1000000).padStart(6, '0')
      ctx.fillStyle = '#050608'
      ctx.fillRect(width / 2 - 58, 250, 116, 32)
      ctx.font = '700 19px "IBM Plex Mono", monospace'
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = i === 5 ? '#d8dce4' : '#1b1d24'
        ctx.fillRect(width / 2 - 55 + i * 18.5, 253, 16, 26)
        ctx.fillStyle = i === 5 ? '#101218' : '#f4ecd8'
        ctx.fillText(odoStr[i], width / 2 - 47 + i * 18.5, 267)
      }
    } else if (style === 'muscle-classic') {
      // Deep twin-pod chrome-ring Detroit muscle binnacle + 4 chrome aux gauges
      const bg = ctx.createLinearGradient(0, 0, 0, height)
      bg.addColorStop(0, '#181a20')
      bg.addColorStop(1, '#090a0e')
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, width, height)

      // Chrome horizontal pinstripe bar across instrument housing
      ctx.fillStyle = '#8b93a4'
      ctx.fillRect(24, 18, width - 48, 3)
      ctx.fillRect(24, height - 21, width - 48, 3)

      const drawChromeRing = (cx: number, cy: number, r: number) => {
        ctx.strokeStyle = '#c8d0dc'
        ctx.lineWidth = 8
        ctx.beginPath()
        ctx.arc(cx, cy, r + 4, 0, Math.PI * 2)
        ctx.stroke()
        ctx.strokeStyle = '#383d4a'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.arc(cx, cy, r + 8, 0, Math.PI * 2)
        ctx.stroke()
      }

      // Left Speedometer & Right Tachometer with heavy chrome bezels
      drawAnalogDial(236, 196, 152, t.speedMph, maxSpeed, 20, null, 'MPH', '', '#121319', '#f7efe0', '#ff5a1f', false)
      drawChromeRing(236, 196, 152)
      drawAnalogDial(width - 236, 196, 152, t.rpm, maxRpm, 1000, t.redline, 'RPM ×1000', '', '#121319', '#f7efe0', '#ff5a1f', true)
      drawChromeRing(width - 236, 196, 152)

      // 4 Center stacked chrome-bezel auxiliary gauges (OIL, TEMP, VOLT, FUEL)
      const drawChromeAux = (cx: number, cy: number, r: number, title: string, lo: string, hi: string, frac: number) => {
        const g = ctx.createRadialGradient(cx, cy - r * 0.25, r * 0.1, cx, cy, r)
        g.addColorStop(0, '#181b24')
        g.addColorStop(1, '#08090d')
        ctx.fillStyle = g
        ctx.beginPath()
        ctx.arc(cx, cy, r, 0, Math.PI * 2)
        ctx.fill()
        ctx.strokeStyle = '#c4ccd8'
        ctx.lineWidth = 4.5
        ctx.stroke()

        const a0 = Math.PI * 0.84
        const a1 = Math.PI * 2.16
        for (let i = 0; i <= 4; i++) {
          const a = a0 + (i / 4) * (a1 - a0)
          ctx.beginPath()
          ctx.moveTo(cx + Math.cos(a) * r * 0.58, cy + Math.sin(a) * r * 0.58)
          ctx.lineTo(cx + Math.cos(a) * r * 0.78, cy + Math.sin(a) * r * 0.78)
          ctx.strokeStyle = i === 4 ? '#ff4a2c' : '#f2ead8'
          ctx.lineWidth = i % 2 === 0 ? 3 : 1.8
          ctx.stroke()
        }
        const na = a0 + Math.max(0, Math.min(1, frac)) * (a1 - a0)
        ctx.strokeStyle = '#ff5a1f'
        ctx.lineWidth = 3.5
        ctx.beginPath()
        ctx.moveTo(cx, cy)
        ctx.lineTo(cx + Math.cos(na) * r * 0.66, cy + Math.sin(na) * r * 0.66)
        ctx.stroke()
        ctx.fillStyle = '#323744'
        ctx.beginPath()
        ctx.arc(cx, cy, 6, 0, Math.PI * 2)
        ctx.fill()

        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillStyle = '#f5ede0'
        ctx.font = '700 13px "IBM Plex Mono", monospace'
        ctx.fillText(title, cx, cy + r * 0.44)
        ctx.fillStyle = '#aeb6c6'
        ctx.font = '700 11px "IBM Plex Mono", monospace'
        ctx.fillText(lo, cx - r * 0.42, cy + r * 0.14)
        ctx.fillText(hi, cx + r * 0.42, cy + r * 0.14)
      }

      const auxData: [number, number, string, string, string, number][] = [
        [width / 2 - 58, 102, 'OIL', 'L', 'H', 0.62 + t.throttle * 0.16],
        [width / 2 + 58, 102, 'TEMP', 'C', 'H', 0.48],
        [width / 2 - 58, 222, 'VOLT', '12', '16', 0.66],
        [width / 2 + 58, 222, 'FUEL', 'E', 'F', 0.78],
      ]
      for (const [ax, ay, lbl, lo, hi, val] of auxData) {
        drawChromeAux(ax, ay, 48, lbl, lo, hi, val)
      }

      // Recessed chrome lower gear + odometer plaque
      ctx.fillStyle = '#090b10'
      ctx.beginPath()
      ctx.roundRect(width / 2 - 110, 294, 220, 60, 8)
      ctx.fill()
      ctx.strokeStyle = '#9aa3b4'
      ctx.lineWidth = 3
      ctx.stroke()
      ctx.strokeStyle = '#4a5160'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(width / 2 - 48, 304)
      ctx.lineTo(width / 2 - 48, 344)
      ctx.stroke()
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = t.gear === 'R' ? '#ff4632' : '#ffb838'
      ctx.font = '700 40px "Barlow Condensed", Arial, sans-serif'
      ctx.fillText(t.gear, width / 2 - 78, 325)
      ctx.fillStyle = '#e8e2d2'
      ctx.font = '600 19px "IBM Plex Mono", monospace'
      ctx.fillText(`${t.odometerMiles.toFixed(1)} MI`, width / 2 + 28, 325)
    } else if (style === 'supercar-f1') {
      // McLaren F1 / Aventador / 720S / 918 central motorsport tach + fighter-jet TFT telemetry
      ctx.fillStyle = '#06080f'
      ctx.fillRect(0, 0, width, height)

      // Top 15-LED progressive Formula 1 shift-light bar
      const leds = 15
      const barW = 540
      const lx0 = width / 2 - barW / 2
      const flash = rpmFrac > 0.95 && (Math.floor(performance.now() / 65) & 1) === 0
      for (let i = 0; i < leds; i++) {
        const thresh = 0.58 + (i / (leds - 1)) * 0.38
        const lit = flash || rpmFrac >= thresh
        const col = i < 5 ? '#28f07c' : i < 10 ? '#ffb824' : '#ff2924'
        const x = lx0 + (i / (leds - 1)) * barW
        ctx.fillStyle = lit ? col : '#181c28'
        ctx.beginPath()
        ctx.arc(x, 26, 8, 0, Math.PI * 2)
        ctx.fill()
      }

      // Giant central sweeping motorsport tachometer arc
      const cx = width / 2
      const cy = 224
      const r = 148
      const startA = Math.PI * 0.78
      const sweepA = Math.PI * 1.44

      // Segmented glowing arc background + active fill
      const segs = 48
      for (let i = 0; i < segs; i++) {
        const f0 = i / segs
        const f1 = (i + 0.72) / segs
        const a0 = startA + f0 * sweepA
        const a1 = startA + f1 * sweepA
        const lit = f0 <= rpmFrac
        const inRed = f0 >= t.redline / maxRpm
        ctx.beginPath()
        ctx.arc(cx, cy, r, a0, a1)
        ctx.strokeStyle = !lit ? '#171c2b' : inRed ? '#ff2a24' : f0 > 0.72 ? '#ff9f1e' : accent
        ctx.lineWidth = 22
        ctx.stroke()
      }

      // Scale numerals inside central tach arc
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      const maxK = Math.round(maxRpm / 1000)
      for (let k = 0; k <= maxK; k++) {
        const a = startA + (k / maxK) * sweepA
        const inRed = k * 1000 >= t.redline
        ctx.fillStyle = inRed ? '#ff4438' : '#b8c4db'
        ctx.font = '700 22px "Barlow Condensed", Arial, sans-serif'
        ctx.fillText(String(k), cx + Math.cos(a) * (r - 30), cy + Math.sin(a) * (r - 30))
      }

      // Massive centered gear + crisp MPH
      ctx.fillStyle = t.revLimiter ? '#ff3428' : '#ffffff'
      ctx.font = '700 132px "Barlow Condensed", Arial, sans-serif'
      ctx.fillText(t.gear, cx, cy - 10)
      ctx.fillStyle = '#dce6fa'
      ctx.font = '700 44px "IBM Plex Mono", monospace'
      ctx.fillText(String(Math.round(t.speedMph)), cx, cy + 72)
      ctx.fillStyle = '#7e8ca8'
      ctx.font = '600 16px "IBM Plex Mono", monospace'
      ctx.fillText('MPH', cx, cy + 104)

      // Left fighter-jet wing: RPM + live Throttle / Brake bars
      ctx.fillStyle = '#0d1220'
      ctx.beginPath()
      ctx.roundRect(26, 68, 252, 286, 12)
      ctx.fill()
      ctx.strokeStyle = '#232e47'
      ctx.lineWidth = 2
      ctx.stroke()
      ctx.textAlign = 'left'
      ctx.fillStyle = accent
      ctx.font = '700 18px "IBM Plex Mono", monospace'
      ctx.fillText('TRACK TELEMETRY', 46, 102)
      ctx.fillStyle = '#f2f6ff'
      ctx.font = '700 46px "IBM Plex Mono", monospace'
      ctx.fillText(String(Math.round(t.rpm / 10) * 10), 46, 152)
      ctx.fillStyle = '#7c8ba6'
      ctx.font = '600 16px "IBM Plex Mono", monospace'
      ctx.fillText('ENGINE RPM', 46, 182)

      // Live Throttle (green) & Brake (red) bars
      ctx.fillStyle = '#1b2234'
      ctx.fillRect(46, 214, 212, 18)
      ctx.fillStyle = '#2de680'
      ctx.fillRect(46, 214, 212 * Math.max(0, Math.min(1, t.throttle)), 18)
      ctx.fillStyle = '#8b99b5'
      ctx.font = '600 14px "IBM Plex Mono", monospace'
      ctx.fillText('THR', 46, 248)

      ctx.fillStyle = '#1b2234'
      ctx.fillRect(46, 266, 212, 18)
      ctx.fillStyle = '#ff382c'
      ctx.fillRect(46, 266, 212 * Math.max(0, Math.min(1, t.brake)), 18)
      ctx.fillStyle = '#8b99b5'
      ctx.fillText('BRK', 46, 300)
      ctx.fillStyle = '#6f7e9c'
      ctx.fillText(`${t.odometerMiles.toFixed(1)} MI`, 46, 332)

      // Right fighter-jet wing: Live G-Force Reticle
      const rx = width - 152
      const ry = 204
      ctx.fillStyle = '#0d1220'
      ctx.beginPath()
      ctx.roundRect(width - 278, 68, 252, 286, 12)
      ctx.fill()
      ctx.strokeStyle = '#232e47'
      ctx.lineWidth = 2
      ctx.stroke()
      ctx.textAlign = 'center'
      ctx.fillStyle = '#8b99b5'
      ctx.font = '700 16px "IBM Plex Mono", monospace'
      ctx.fillText('G-VECTOR', rx, 98)
      ctx.strokeStyle = '#2a3650'
      ctx.lineWidth = 2
      for (const gr of [32, 64, 92]) {
        ctx.beginPath()
        ctx.arc(rx, ry, gr, 0, Math.PI * 2)
        ctx.stroke()
      }
      ctx.beginPath()
      ctx.moveTo(rx - 96, ry)
      ctx.lineTo(rx + 96, ry)
      ctx.moveTo(rx, ry - 96)
      ctx.lineTo(rx, ry + 96)
      ctx.stroke()
      const gx = Math.max(-1.5, Math.min(1.5, t.lateralG)) * 56
      const gy = Math.max(-1.5, Math.min(1.5, -t.longG)) * 56
      ctx.fillStyle = accent
      ctx.beginPath()
      ctx.arc(rx + gx, ry + gy, 10, 0, Math.PI * 2)
      ctx.fill()
      const totalG = Math.hypot(t.lateralG, t.longG)
      ctx.fillStyle = '#e8f0ff'
      ctx.font = '700 22px "IBM Plex Mono", monospace'
      ctx.fillText(`${totalG.toFixed(2)} G`, rx, 328)
    } else if (style === 'suv-luxury') {
      // Lexus / RAV4 Hybrid / CR-V / Luxury SUV clean satin-silver dual dials + center TFT
      const bg = ctx.createLinearGradient(0, 0, 0, height)
      bg.addColorStop(0, '#0e1522')
      bg.addColorStop(1, '#070b13')
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, width, height)

      if (t.isHybrid || t.isEv) {
        // Left Hybrid Power / Eco / Charge dial
        const lx = 234
        const cy = 198
        const r = 148
        ctx.fillStyle = '#0c1320'
        ctx.beginPath()
        ctx.arc(lx, cy, r, 0, Math.PI * 2)
        ctx.fill()
        ctx.strokeStyle = '#9aa6b8'
        ctx.lineWidth = 5
        ctx.stroke()
        const a0 = Math.PI * 0.78
        const sweep = Math.PI * 1.44
        // CHG (cyan) -> ECO (green) -> PWR (white/amber)
        const bands: [number, number, string][] = [
          [0, 0.25, '#38c8ff'],
          [0.25, 0.68, '#3ae088'],
          [0.68, 1.0, '#f2f6ff'],
        ]
        for (const [b0, b1, col] of bands) {
          ctx.beginPath()
          ctx.arc(lx, cy, r * 0.8, a0 + b0 * sweep, a0 + b1 * sweep)
          ctx.strokeStyle = col
          ctx.lineWidth = 14
          ctx.stroke()
        }
        const ecoPos = t.braking || t.regenActive ? 0.1 : 0.28 + t.throttle * 0.68
        const na = a0 + ecoPos * sweep
        ctx.strokeStyle = '#ffffff'
        ctx.lineWidth = 5
        ctx.beginPath()
        ctx.moveTo(lx, cy)
        ctx.lineTo(lx + Math.cos(na) * r * 0.72, cy + Math.sin(na) * r * 0.72)
        ctx.stroke()
        ctx.fillStyle = '#253145'
        ctx.beginPath()
        ctx.arc(lx, cy, 14, 0, Math.PI * 2)
        ctx.fill()
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillStyle = '#8fa3c0'
        ctx.font = '700 18px "IBM Plex Mono", monospace'
        ctx.fillText('HYBRID', lx, cy + 56)
        const labelR = r * 0.56
        const chgA = a0 + 0.125 * sweep
        const ecoA = a0 + 0.465 * sweep
        const pwrA = a0 + 0.84 * sweep
        ctx.font = '700 16px "IBM Plex Mono", monospace'
        ctx.fillStyle = '#4ad8ff'
        ctx.fillText('CHG', lx + Math.cos(chgA) * labelR, cy + Math.sin(chgA) * labelR)
        ctx.fillStyle = '#48e692'
        ctx.fillText('ECO', lx + Math.cos(ecoA) * labelR, cy + Math.sin(ecoA) * labelR)
        ctx.fillStyle = '#f2f6ff'
        ctx.fillText('PWR', lx + Math.cos(pwrA) * labelR, cy + Math.sin(pwrA) * labelR)
      } else {
        drawAnalogDial(234, 198, 148, t.rpm, maxRpm, 1000, t.redline, '×1000 RPM', '', '#0d1422', '#e8f0fc', '#6fd4ff', true)
      }

      // Right Satin Speedometer
      drawAnalogDial(width - 234, 198, 148, t.speedMph, maxSpeed, 20, null, 'MPH', '', '#0d1422', '#e8f0fc', '#6fd4ff', false)

      // Center Luxury TFT Info Display
      ctx.fillStyle = '#0d1524'
      ctx.beginPath()
      ctx.roundRect(width / 2 - 102, 54, 204, 282, 14)
      ctx.fill()
      ctx.strokeStyle = '#2e3e5a'
      ctx.lineWidth = 2.5
      ctx.stroke()
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = '#7ea2cc'
      ctx.font = '600 17px "IBM Plex Mono", monospace'
      ctx.fillText(spec.drive + (t.isHybrid ? ' · HYBRID' : ''), width / 2, 88)
      ctx.fillStyle = '#f5f9ff'
      ctx.font = '700 94px "Barlow Condensed", Arial, sans-serif'
      ctx.fillText(String(Math.round(t.speedMph)), width / 2, 168)
      ctx.fillStyle = '#8fa3c0'
      ctx.font = '600 18px "IBM Plex Mono", monospace'
      ctx.fillText('MPH', width / 2, 224)

      // Sleek gear pill
      ctx.fillStyle = '#182438'
      ctx.beginPath()
      ctx.roundRect(width / 2 - 42, 248, 84, 44, 8)
      ctx.fill()
      ctx.fillStyle = t.gear === 'R' ? '#ff5844' : '#70d8ff'
      ctx.font = '700 32px "IBM Plex Mono", monospace'
      ctx.fillText(t.gear, width / 2, 270)
      ctx.fillStyle = '#7385a3'
      ctx.font = '600 16px "IBM Plex Mono", monospace'
      ctx.fillText(`${t.odometerMiles.toFixed(1)} MI`, width / 2, 316)
    } else if (style === 'kei-util') {
      // Minimalist retro Japanese Kei truck / van single large center speedo + telltale lamps
      ctx.fillStyle = '#101218'
      ctx.fillRect(0, 0, width, height)
      ctx.strokeStyle = '#2b2f3a'
      ctx.lineWidth = 6
      ctx.strokeRect(10, 10, width - 20, height - 20)

      // Left compact vertical TEMP + FUEL bar gauges
      const drawKeiBar = (x: number, label: string, lo: string, hi: string, frac: number, col: string) => {
        ctx.fillStyle = '#171a22'
        ctx.beginPath()
        ctx.roundRect(x, 66, 94, 252, 8)
        ctx.fill()
        ctx.strokeStyle = '#363b48'
        ctx.lineWidth = 2
        ctx.stroke()
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillStyle = '#d4d9e4'
        ctx.font = '700 18px "IBM Plex Mono", monospace'
        ctx.fillText(label, x + 47, 94)
        ctx.fillStyle = '#242934'
        ctx.fillRect(x + 36, 122, 22, 152)
        const fh = Math.round(152 * Math.max(0, Math.min(1, frac)))
        ctx.fillStyle = col
        ctx.fillRect(x + 36, 122 + (152 - fh), 22, fh)
        ctx.fillStyle = '#9aa3b4'
        ctx.font = '700 16px "IBM Plex Mono", monospace'
        ctx.fillText(hi, x + 74, 132)
        ctx.fillText(lo, x + 74, 266)
      }
      drawKeiBar(42, 'FUEL', 'E', 'F', 0.78, '#f0b840')
      drawKeiBar(156, 'TEMP', 'C', 'H', 0.46, '#58c8ff')

      // Center huge retro dual-scale Speedometer (0..90 MPH outer + 0..140 km/h inner)
      const keiMax = Math.max(85, Math.min(100, maxSpeed))
      drawAnalogDial(width / 2, 194, 166, t.speedMph, keiMax, 10, null, 'MPH', '140 km/h', '#141720', '#f4f0e4', '#ff4824', false)

      // Classic 6-digit mechanical drum odometer neatly inset between lower scale ends
      const odoStr = String(Math.floor(t.odometerMiles * 10) % 1000000).padStart(6, '0')
      ctx.fillStyle = '#07080b'
      ctx.fillRect(width / 2 - 52, 286, 104, 26)
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = '700 16px "IBM Plex Mono", monospace'
      for (let i = 0; i < 6; i++) {
        ctx.fillStyle = i === 5 ? '#ece9df' : '#1f222b'
        ctx.fillRect(width / 2 - 49.5 + i * 16.5, 288.5, 14, 21)
        ctx.fillStyle = i === 5 ? '#12141a' : '#f4f0e4'
        ctx.fillText(odoStr[i], width / 2 - 42.5 + i * 16.5, 299.5)
      }

      // Right retro indicator telltale lamp bank + Gear readout
      const rx = width - 254
      ctx.fillStyle = '#171a22'
      ctx.beginPath()
      ctx.roundRect(rx, 54, 212, 276, 10)
      ctx.fill()
      ctx.strokeStyle = '#363b48'
      ctx.lineWidth = 2
      ctx.stroke()

      const lamps: [string, boolean, string][] = [
        [spec.drive === '4WD' || spec.drive === 'AWD' ? '4WD' : '2WD', true, '#44e684'],
        ['ECO', t.throttle > 0.02 && t.throttle < 0.55 && rpmFrac < 0.65, '#44e684'],
        ['SHIFT', rpmFrac > 0.85, '#ffaa22'],
        ['BRAKE', t.braking, '#ff3a2c'],
      ]
      lamps.forEach(([txt, lit, col], idx) => {
        const lx = rx + 18 + (idx % 2) * 92
        const ly = 76 + Math.floor(idx / 2) * 56
        ctx.fillStyle = lit ? col : '#20242f'
        ctx.beginPath()
        ctx.roundRect(lx, ly, 84, 42, 6)
        ctx.fill()
        ctx.fillStyle = lit ? '#090b10' : '#4a5264'
        ctx.font = '700 18px "IBM Plex Mono", monospace'
        ctx.fillText(txt, lx + 42, ly + 22)
      })

      // Big gear box below lamps
      ctx.fillStyle = '#0b0d13'
      ctx.beginPath()
      ctx.roundRect(rx + 28, 206, 156, 104, 8)
      ctx.fill()
      ctx.strokeStyle = '#3d4558'
      ctx.lineWidth = 2
      ctx.stroke()
      ctx.fillStyle = t.gear === 'R' ? '#ff4a38' : '#ffb840'
      ctx.font = '700 72px "Barlow Condensed", Arial, sans-serif'
      ctx.fillText(t.gear, rx + 106, 258)
    } else if (style === 'bus-commercial') {
      // Commercial school bus / heavy truck / van flat steel instrument panel:
      // top telltale lamp strip, dual air-brake PSI gauges, large dual-scale MPH/kmh
      // speedo, diesel tach, 4 commercial aux dials (OIL/TEMP/FUEL/VOLT), and gear/odo.
      ctx.fillStyle = '#12151b'
      ctx.fillRect(0, 0, width, height)
      ctx.strokeStyle = '#2e3440'
      ctx.lineWidth = 5
      ctx.strokeRect(8, 8, width - 16, height - 16)

      // Corner panel fastener rivets
      ctx.fillStyle = '#4e5666'
      for (const [fx, fy] of [
        [22, 22],
        [width - 22, 22],
        [22, height - 22],
        [width - 22, height - 22],
      ]) {
        ctx.beginPath()
        ctx.arc(fx, fy, 4.5, 0, Math.PI * 2)
        ctx.fill()
      }

      // Top Commercial Telltale Warning Strip (6 backlit fleet lamps)
      const stopped = t.speedMph < 1.2
      const busLamps: [string, boolean, string][] = [
        ['DOOR OPEN', stopped && !t.braking, '#ffb21e'],
        ['STOP ARM', stopped && t.braking, '#ff3026'],
        ['BRAKE', t.braking, '#ff352a'],
        ['AIR OK', true, '#2be07a'],
        ['LOW AIR', false, '#ff2d24'],
        ['GOVERNOR', t.speedMph >= Math.max(55, maxSpeed - 12) || rpmFrac > 0.88, '#ffb21e'],
      ]
      ctx.fillStyle = '#090b10'
      ctx.beginPath()
      ctx.roundRect(38, 16, width - 76, 46, 8)
      ctx.fill()
      ctx.strokeStyle = '#313847'
      ctx.lineWidth = 2
      ctx.stroke()

      const lampW = 144
      const lampGap = 11
      const lampStartX = 48
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      busLamps.forEach(([txt, lit, col], idx) => {
        const lx = lampStartX + idx * (lampW + lampGap)
        ctx.fillStyle = lit ? col : '#181c26'
        ctx.beginPath()
        ctx.roundRect(lx, 23, lampW, 32, 5)
        ctx.fill()
        ctx.fillStyle = lit ? '#080a0f' : '#4a5366'
        ctx.font = '700 15px "IBM Plex Mono", monospace'
        ctx.fillText(txt, lx + lampW / 2, 40)
      })

      // Left stacked Dual Air-Brake Pressure PSI gauges (PRI AIR & SEC AIR, 0..150 PSI)
      const drawAirGauge = (cx: number, cy: number, r: number, title: string, psi: number) => {
        const g = ctx.createRadialGradient(cx, cy - r * 0.25, r * 0.1, cx, cy, r)
        g.addColorStop(0, '#1a1e28')
        g.addColorStop(1, '#090b10')
        ctx.fillStyle = g
        ctx.beginPath()
        ctx.arc(cx, cy, r, 0, Math.PI * 2)
        ctx.fill()
        ctx.strokeStyle = '#70788a'
        ctx.lineWidth = 3.5
        ctx.stroke()

        const a0 = Math.PI * 0.78
        const sweep = Math.PI * 1.44
        // Low-air danger arc (0..60 PSI) in red, operating green band (90..130 PSI)
        ctx.beginPath()
        ctx.arc(cx, cy, r * 0.8, a0, a0 + (60 / 150) * sweep)
        ctx.strokeStyle = '#ef3228'
        ctx.lineWidth = 6
        ctx.stroke()
        ctx.beginPath()
        ctx.arc(cx, cy, r * 0.8, a0 + (90 / 150) * sweep, a0 + (130 / 150) * sweep)
        ctx.strokeStyle = '#2fd678'
        ctx.lineWidth = 5
        ctx.stroke()

        for (let p = 0; p <= 150; p += 30) {
          const a = a0 + (p / 150) * sweep
          ctx.beginPath()
          ctx.moveTo(cx + Math.cos(a) * r * 0.64, cy + Math.sin(a) * r * 0.64)
          ctx.lineTo(cx + Math.cos(a) * r * 0.84, cy + Math.sin(a) * r * 0.84)
          ctx.strokeStyle = p <= 60 ? '#ff5248' : '#e6ebf5'
          ctx.lineWidth = 2.2
          ctx.stroke()
        }

        const clampedPsi = Math.max(0, Math.min(150, psi))
        const na = a0 + (clampedPsi / 150) * sweep
        ctx.strokeStyle = '#ff6a22'
        ctx.lineWidth = 3.5
        ctx.beginPath()
        ctx.moveTo(cx, cy)
        ctx.lineTo(cx + Math.cos(na) * r * 0.7, cy + Math.sin(na) * r * 0.7)
        ctx.stroke()
        ctx.fillStyle = '#2d3240'
        ctx.beginPath()
        ctx.arc(cx, cy, 6.5, 0, Math.PI * 2)
        ctx.fill()

        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillStyle = '#dbe3f2'
        ctx.font = '700 12px "IBM Plex Mono", monospace'
        ctx.fillText(title, cx, cy + r * 0.42)
        ctx.fillStyle = '#8d98ae'
        ctx.font = '600 11px "IBM Plex Mono", monospace'
        ctx.fillText(`${Math.round(clampedPsi)} PSI`, cx, cy + r * 0.68)
      }

      const priPsi = 122 - t.brake * 14
      const secPsi = 118 - t.brake * 11
      drawAirGauge(94, 150, 58, 'PRI AIR', priPsi)
      drawAirGauge(94, 294, 58, 'SEC AIR', secPsi)

      // Center-Left Hero Commercial Dual-Scale Speedometer (0..85/100 MPH + km/h)
      const busMaxSpeed = Math.max(80, Math.min(120, Math.ceil(maxSpeed / 10) * 10))
      const speedStep = busMaxSpeed >= 100 ? 20 : 10
      drawAnalogDial(
        312,
        222,
        132,
        t.speedMph,
        busMaxSpeed,
        speedStep,
        null,
        'MPH',
        `${Math.round(t.speedMph * 1.609)} km/h`,
        '#151922',
        '#f4f6fa',
        '#ff5a20',
        false,
      )

      // Center-Right Commercial Diesel Tachometer
      const busMaxRpm = Math.max(4000, maxRpm)
      drawAnalogDial(
        594,
        222,
        120,
        t.rpm,
        busMaxRpm,
        1000,
        t.redline,
        'RPM ×1000',
        'DIESEL',
        '#151922',
        '#f4f6fa',
        '#ff5a20',
        true,
      )

      // Right-hand 4 Auxiliary Commercial Dials (OIL, TEMP, FUEL, VOLT)
      const drawBusAux = (cx: number, cy: number, r: number, title: string, lo: string, hi: string, frac: number) => {
        ctx.fillStyle = '#12161f'
        ctx.beginPath()
        ctx.arc(cx, cy, r, 0, Math.PI * 2)
        ctx.fill()
        ctx.strokeStyle = '#687182'
        ctx.lineWidth = 3
        ctx.stroke()
        const a0 = Math.PI * 0.85
        const a1 = Math.PI * 2.15
        for (let i = 0; i <= 4; i++) {
          const a = a0 + (i / 4) * (a1 - a0)
          ctx.beginPath()
          ctx.moveTo(cx + Math.cos(a) * r * 0.56, cy + Math.sin(a) * r * 0.56)
          ctx.lineTo(cx + Math.cos(a) * r * 0.78, cy + Math.sin(a) * r * 0.78)
          ctx.strokeStyle = i === 4 ? '#ff4630' : '#dce3f0'
          ctx.lineWidth = i % 2 === 0 ? 2.5 : 1.5
          ctx.stroke()
        }
        const na = a0 + Math.max(0, Math.min(1, frac)) * (a1 - a0)
        ctx.strokeStyle = '#ff6a22'
        ctx.lineWidth = 3
        ctx.beginPath()
        ctx.moveTo(cx, cy)
        ctx.lineTo(cx + Math.cos(na) * r * 0.65, cy + Math.sin(na) * r * 0.65)
        ctx.stroke()
        ctx.fillStyle = '#2d3240'
        ctx.beginPath()
        ctx.arc(cx, cy, 5.5, 0, Math.PI * 2)
        ctx.fill()
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillStyle = '#e8edf7'
        ctx.font = '700 12px "IBM Plex Mono", monospace'
        ctx.fillText(title, cx, cy + r * 0.46)
        ctx.fillStyle = '#9aa4b8'
        ctx.font = '700 10px "IBM Plex Mono", monospace'
        ctx.fillText(lo, cx - r * 0.44, cy + r * 0.14)
        ctx.fillText(hi, cx + r * 0.44, cy + r * 0.14)
      }

      drawBusAux(806, 134, 46, 'OIL', 'L', 'H', 0.58 + t.throttle * 0.16)
      drawBusAux(926, 134, 46, 'TEMP', 'C', 'H', 0.48)
      drawBusAux(806, 244, 46, 'FUEL', 'E', 'F', 0.74)
      drawBusAux(926, 244, 46, 'VOLT', '12', '15', 0.64)

      // Bottom-Right Fleet Transmission Gear & 6-Digit Odometer Display
      ctx.fillStyle = '#090b10'
      ctx.beginPath()
      ctx.roundRect(756, 306, 222, 54, 7)
      ctx.fill()
      ctx.strokeStyle = '#535c6e'
      ctx.lineWidth = 2.5
      ctx.stroke()
      ctx.strokeStyle = '#2c3240'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(818, 315)
      ctx.lineTo(818, 351)
      ctx.stroke()
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = t.gear === 'R' ? '#ff4634' : '#ffb830'
      ctx.font = '700 38px "Barlow Condensed", Arial, sans-serif'
      ctx.fillText(t.gear, 787, 334)
      ctx.fillStyle = '#e5ecf8'
      ctx.font = '600 18px "IBM Plex Mono", monospace'
      ctx.fillText(`${t.odometerMiles.toFixed(1)} MI`, 898, 334)
    } else if (style === 'hypercar-analog') {
      // Pagani Zonda / Bugatti Chiron / Ferrari 288 GTO milled-aluminum chronometer pods:
      // machined billet bezels, 260-300+ MPH speedo, central hero tach + shift LEDs,
      // and right-hand Power / Boost (HP / BAR) chronometer.
      const bg = ctx.createLinearGradient(0, 0, 0, height)
      bg.addColorStop(0, '#141720')
      bg.addColorStop(0.5, '#0b0d14')
      bg.addColorStop(1, '#13161f')
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, width, height)

      // Subtle milled titanium border frame & corner hex fasteners
      ctx.strokeStyle = '#586070'
      ctx.lineWidth = 4
      ctx.strokeRect(10, 10, width - 20, height - 20)
      ctx.strokeStyle = '#262b38'
      ctx.lineWidth = 2
      ctx.strokeRect(16, 16, width - 32, height - 32)
      for (const [bx, by] of [
        [32, 32],
        [width - 32, 32],
        [32, height - 32],
        [width - 32, height - 32],
      ]) {
        ctx.fillStyle = '#8b93a4'
        ctx.beginPath()
        ctx.arc(bx, by, 7, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = '#262b36'
        ctx.beginPath()
        ctx.arc(bx, by, 3, 0, Math.PI * 2)
        ctx.fill()
      }

      // Top 13-LED progressive motorsport shift strip
      const leds = 13
      const span = 390
      const lx0 = width / 2 - span / 2
      const flash = rpmFrac > 0.96 && (Math.floor(performance.now() / 68) & 1) === 0
      for (let i = 0; i < leds; i++) {
        const thresh = 0.62 + (i / (leds - 1)) * 0.34
        const lit = flash || rpmFrac >= thresh
        const col = i < 5 ? '#35e884' : i < 9 ? '#ffb628' : '#ff2e26'
        const x = lx0 + (i / (leds - 1)) * span
        ctx.fillStyle = lit ? col : '#1d222e'
        ctx.beginPath()
        ctx.arc(x, 26, 6.5, 0, Math.PI * 2)
        ctx.fill()
      }

      const drawMilledBezel = (cx: number, cy: number, r: number) => {
        const ringGrad = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r)
        ringGrad.addColorStop(0, '#eef2f8')
        ringGrad.addColorStop(0.28, '#8d96a6')
        ringGrad.addColorStop(0.55, '#dce2ec')
        ringGrad.addColorStop(0.82, '#5c6474')
        ringGrad.addColorStop(1, '#c4ccd8')
        ctx.strokeStyle = ringGrad
        ctx.lineWidth = 10
        ctx.beginPath()
        ctx.arc(cx, cy, r + 4, 0, Math.PI * 2)
        ctx.stroke()
        ctx.strokeStyle = '#222734'
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.arc(cx, cy, r + 9.5, 0, Math.PI * 2)
        ctx.stroke()
        // 4 machined bezel micro-bolts
        for (const deg of [45, 135, 225, 315]) {
          const rad = (deg * Math.PI) / 180
          const sx = cx + Math.cos(rad) * (r + 4)
          const sy = cy + Math.sin(rad) * (r + 4)
          ctx.fillStyle = '#2d3340'
          ctx.beginPath()
          ctx.arc(sx, sy, 2.5, 0, Math.PI * 2)
          ctx.fill()
        }
      }

      // Left Milled Chronometer: High-Contrast 260-300+ MPH Analog Speedometer
      const hyperMaxSpeed = Math.max(240, Math.ceil(maxSpeed / 40) * 40)
      const hyperStep = hyperMaxSpeed >= 300 ? 50 : 40
      drawAnalogDial(
        204,
        210,
        134,
        t.speedMph,
        hyperMaxSpeed,
        hyperStep,
        null,
        'MPH',
        'CHRONO',
        '#171c28',
        '#f4eee0',
        '#e82c24',
        false,
      )
      drawMilledBezel(204, 210, 134)

      // Center Hero Milled Chronometer: High-Rev Tachometer + Precision Gear/MPH Window
      drawAnalogDial(
        width / 2,
        208,
        150,
        t.rpm,
        maxRpm,
        1000,
        t.redline,
        '×1000 RPM',
        '',
        '#1a1f2c',
        '#f6f0e2',
        '#e82c24',
        true,
      )
      drawMilledBezel(width / 2, 208, 150)

      // Precision recessed milled OLED inset inside lower center tach
      ctx.fillStyle = '#090c14'
      ctx.beginPath()
      ctx.roundRect(width / 2 - 64, 266, 128, 52, 6)
      ctx.fill()
      ctx.strokeStyle = '#9aa4b6'
      ctx.lineWidth = 2
      ctx.stroke()
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = t.revLimiter ? '#ff3428' : '#ffb938'
      ctx.font = '700 38px "Barlow Condensed", Arial, sans-serif'
      ctx.fillText(t.gear, width / 2 - 34, 293)
      ctx.strokeStyle = '#384154'
      ctx.lineWidth = 1.5
      ctx.beginPath()
      ctx.moveTo(width / 2 - 12, 274)
      ctx.lineTo(width / 2 - 12, 310)
      ctx.stroke()
      ctx.fillStyle = '#f4f7ff'
      ctx.font = '700 24px "IBM Plex Mono", monospace'
      ctx.fillText(String(Math.round(t.speedMph)), width / 2 + 26, 286)
      ctx.fillStyle = '#8b96ad'
      ctx.font = '600 11px "IBM Plex Mono", monospace'
      ctx.fillText('MPH', width / 2 + 26, 307)

      // Right Milled Chronometer: Dynamic POWER (HP) / BOOST Chronometer Pod
      const peakHp = Math.max(400, Math.ceil(spec.power / 200) * 200)
      const hpStep = peakHp >= 1200 ? 300 : peakHp >= 800 ? 200 : 100
      const liveHp = Math.max(0, Math.min(peakHp, spec.power * t.throttle * (0.28 + 0.72 * rpmFrac)))
      const totalG = Math.hypot(t.lateralG, t.longG)
      drawAnalogDial(
        width - 204,
        210,
        134,
        liveHp,
        peakHp,
        hpStep,
        peakHp * 0.85,
        'POWER HP',
        `${totalG.toFixed(2)} G`,
        '#171c28',
        '#f4eee0',
        accent,
        false,
      )
      drawMilledBezel(width - 204, 210, 134)
    } else {
      // 'analog-sport' & 'analog-classic': crisp twin backlit analog dials + center MID LCD
      const classic = style === 'analog-classic'
      ctx.fillStyle = '#080a10'
      ctx.fillRect(0, 0, width, height)
      if (!classic) drawShiftLights(rpmFrac, 22)

      drawAnalogDial(
        262,
        204,
        156,
        t.rpm,
        maxRpm,
        1000,
        t.redline,
        '×1000 RPM',
        '',
        classic ? '#16171e' : '#141724',
        classic ? '#ffe7c2' : '#f4f7ff',
        classic ? '#ff7c34' : '#ff3a2c',
        true,
      )
      drawAnalogDial(
        width - 262,
        204,
        156,
        t.speedMph,
        maxSpeed,
        20,
        null,
        'MPH',
        '',
        classic ? '#16171e' : '#141724',
        classic ? '#ffe7c2' : '#f4f7ff',
        classic ? '#ff7c34' : '#ff3a2c',
        false,
      )

      // Center Multi-Information Display (gear + digital speed + odo)
      ctx.fillStyle = '#0d111a'
      ctx.beginPath()
      ctx.roundRect(width / 2 - 84, 96, 168, 212, 12)
      ctx.fill()
      ctx.strokeStyle = '#2e364a'
      ctx.lineWidth = 3
      ctx.stroke()

      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillStyle = t.gear === 'R' ? '#ff4d3c' : accent
      ctx.font = '700 84px "Barlow Condensed", Arial, sans-serif'
      ctx.fillText(t.gear, width / 2, 154)
      ctx.fillStyle = '#f4f7ff'
      ctx.font = '700 44px "IBM Plex Mono", monospace'
      ctx.fillText(String(Math.round(t.speedMph)), width / 2, 232)
      ctx.fillStyle = '#7c88a1'
      ctx.font = '600 18px "IBM Plex Mono", monospace'
      ctx.fillText(`${t.odometerMiles.toFixed(1)} MI`, width / 2, 282)
    }

    texture.needsUpdate = true
  }

  return { texture, draw }
}

export function buildGlbCockpit(
  spec: Vehicle,
  config: CockpitConfig,
  seat: Seat,
  liveMirror: () => boolean,
): CockpitInstance {
  const tpl = cockpitCache.get(spec.id)
  if (!tpl) {
    throw new Error(`GLB cockpit for "${spec.id}" is not loaded yet.`)
  }

  const root = new T.Group()
  root.name = `cockpit-glb-${spec.id}`
  const cabin = tpl.clone(true)
  root.add(cabin)
  root.updateMatrixWorld(true)

  const profile = getProfile(spec)
  const isEv = profile.kind === 'ev'
  const isHybrid = profile.kind === 'hybrid'
  const accentHex = config.accentColor ?? (isEv ? '#5ee6ff' : '#ff5a36')
  const interiorMats = createInteriorMaterials(accentHex, spec)
  const unsubPaint = onPaintChange((carId, hex) => {
    if (carId === spec.id) {
      applyPaintSwatch(interiorMats.bodyPaint, hex, resolveCarPaintSwatch(spec, hex))
    }
  })

  // Locate special interactive meshes BEFORE applying generic interior materials
  const gaugeMesh = findMesh(cabin, config.gaugeNode, /gauge|cluster|instrument|dash_screen|speedo|tach/i)
  const centerMeshRaw = findMesh(
    cabin,
    config.centerScreenNode,
    /center_screen|infotainment|nav_screen|touchscreen|mmi|display_center/i,
  )
  const centerMesh = centerMeshRaw && centerMeshRaw !== gaugeMesh ? centerMeshRaw : undefined
  const mirrorLeftMesh = findMesh(cabin, config.mirrorLeftNode, /mirror_left|driver_mirror|mirror_lens_l/i)
  const mirrorRightMesh = findMesh(cabin, config.mirrorRightNode, /mirror_right|passenger_mirror|mirror_lens_r/i)

  const specialMeshes = new Set<T.Object3D>()
  if (gaugeMesh) specialMeshes.add(gaugeMesh)
  if (centerMesh) specialMeshes.add(centerMesh)
  if (mirrorLeftMesh) specialMeshes.add(mirrorLeftMesh)
  if (mirrorRightMesh) specialMeshes.add(mirrorRightMesh)

  // Apply interior PBR material slots while preserving authored textures
  cabin.traverse((obj) => {
    if (!(obj instanceof T.Mesh) || specialMeshes.has(obj)) return
    const orig = Array.isArray(obj.material) ? obj.material[0] : obj.material
    const std = orig as T.MeshStandardMaterial | undefined
    if (std?.map) return
    const slotMat = classifyInteriorMat(orig?.name ?? '', obj.name, interiorMats, config.materialMap)
    if (slotMat) obj.material = slotMat
  })

  // Auto-rig steering wheel around its true geometric hub & column tilt
  const steerNode = findNode(cabin, config.steeringWheelNode, /steering_wheel|steering|wheel_rim|steer_wheel/i)
  let wheelPivot: T.Object3D | undefined
  const steerAxis = config.steeringAxis ?? 'z'
  if (steerNode) {
    const sBox = new T.Box3().setFromObject(steerNode)
    if (!sBox.isEmpty()) {
      const center = sBox.getCenter(new T.Vector3())
      const column = new T.Group()
      column.name = 'glb-steering-column'
      column.position.copy(center)
      // Align spin plane coaxially with the node's world orientation if rotated,
      // or fall back to seat.tilt for meshes whose vertices are baked in world space.
      const worldQ = new T.Quaternion()
      steerNode.getWorldQuaternion(worldQ)
      const hasRotation = Math.abs(worldQ.w) < 0.9995
      if (hasRotation) {
        column.quaternion.copy(worldQ)
      } else {
        column.rotation.x = -seat.tilt
      }
      const spinGroup = new T.Group()
      spinGroup.name = 'glb-steering-spin'
      column.add(spinGroup)
      root.add(column)
      root.updateMatrixWorld(true)
      spinGroup.attach(steerNode)
      wheelPivot = spinGroup
    }
  }

  // Bind live CanvasTexture instrument cluster
  const gaugeRenderer = gaugeMesh ? createGaugeRenderer(spec, config, !!centerMesh) : undefined
  let gaugeMat: T.MeshBasicMaterial | undefined
  if (gaugeMesh && gaugeRenderer) {
    gaugeMat = new T.MeshBasicMaterial({
      map: gaugeRenderer.texture,
      toneMapped: false,
    })
    gaugeMesh.material = gaugeMat
  }

  // Bind crisp 16:9 center infotainment screen compositing 1:1 #radar (never squashed!)
  const radarEl = typeof document !== 'undefined' ? (document.getElementById('radar') as HTMLCanvasElement | null) : null
  let centerCanvas: HTMLCanvasElement | undefined
  let centerCtx: CanvasRenderingContext2D | null = null
  let centerTex: T.CanvasTexture | undefined
  let centerMat: T.MeshBasicMaterial | undefined
  if (centerMesh && typeof document !== 'undefined') {
    centerCanvas = document.createElement('canvas')
    centerCanvas.width = 640
    centerCanvas.height = 360
    centerCtx = centerCanvas.getContext('2d')
    centerTex = new T.CanvasTexture(centerCanvas)
    centerTex.colorSpace = T.SRGBColorSpace
    centerTex.minFilter = T.LinearFilter
    centerTex.magFilter = T.LinearFilter
    centerTex.anisotropy = 2
    centerTex.generateMipmaps = false
    centerMat = new T.MeshBasicMaterial({ map: centerTex, toneMapped: false })
    centerMesh.material = centerMat
  }

  function drawCenterInfotainment(car?: Car) {
    if (!centerCtx || !centerCanvas || !centerTex) return
    const W = centerCanvas.width
    const H = centerCanvas.height
    centerCtx.fillStyle = '#0c1019'
    centerCtx.fillRect(0, 0, W, H)

    // Left 1:1 square navigation radar pane (exact aspect ratio, never oval-squashed)
    const pad = 14
    const mapSize = H - pad * 2 // 332x332 square
    centerCtx.fillStyle = '#121826'
    centerCtx.beginPath()
    centerCtx.roundRect(pad, pad, mapSize, mapSize, 12)
    centerCtx.fill()
    if (radarEl && radarEl.width > 0 && radarEl.height > 0) {
      centerCtx.save()
      centerCtx.beginPath()
      centerCtx.roundRect(pad + 2, pad + 2, mapSize - 4, mapSize - 4, 10)
      centerCtx.clip()
      centerCtx.drawImage(radarEl, pad + 2, pad + 2, mapSize - 4, mapSize - 4)
      centerCtx.restore()
    }
    centerCtx.strokeStyle = '#263147'
    centerCtx.lineWidth = 2
    centerCtx.beginPath()
    centerCtx.roundRect(pad, pad, mapSize, mapSize, 12)
    centerCtx.stroke()

    // Right status & drive telemetry tile
    const rx = pad * 2 + mapSize
    const rw = W - rx - pad
    centerCtx.fillStyle = '#121722'
    centerCtx.beginPath()
    centerCtx.roundRect(rx, pad, rw, mapSize, 12)
    centerCtx.fill()
    centerCtx.strokeStyle = '#222b3e'
    centerCtx.lineWidth = 2
    centerCtx.stroke()

    // Accent header bar
    centerCtx.fillStyle = accentHex
    centerCtx.fillRect(rx + 18, pad + 18, 42, 4)

    centerCtx.textAlign = 'left'
    centerCtx.textBaseline = 'alphabetic'
    centerCtx.fillStyle = '#8b99b5'
    centerCtx.font = '600 16px "IBM Plex Mono", monospace'
    centerCtx.fillText(spec.make.toUpperCase(), rx + 18, pad + 48)
    centerCtx.fillStyle = '#f2f6ff'
    centerCtx.font = '700 28px "Barlow Condensed", Arial, sans-serif'
    const shortModel = spec.model.length > 18 ? spec.model.slice(0, 17) + '…' : spec.model
    centerCtx.fillText(shortModel, rx + 18, pad + 82)

    // Live speed + gear readout
    const spd = car ? Math.round(Math.abs(car.speed) * mph) : 0
    const gTxt = car ? (car.handling === 'sim' ? car.gearText() : lastGear) : 'N'
    centerCtx.fillStyle = '#f5f8ff'
    centerCtx.font = '700 66px "Barlow Condensed", Arial, sans-serif'
    centerCtx.fillText(String(spd), rx + 18, pad + 168)
    centerCtx.fillStyle = '#7e8da8'
    centerCtx.font = '600 18px "IBM Plex Mono", monospace'
    centerCtx.fillText('MPH', rx + 114, pad + 164)

    // Gear pill
    centerCtx.fillStyle = '#1b2232'
    centerCtx.beginPath()
    centerCtx.roundRect(rx + rw - 64, pad + 118, 46, 54, 8)
    centerCtx.fill()
    centerCtx.textAlign = 'center'
    centerCtx.fillStyle = gTxt === 'R' ? '#ff4e3e' : accentHex
    centerCtx.font = '700 34px "Barlow Condensed", Arial, sans-serif'
    centerCtx.fillText(gTxt, rx + rw - 41, pad + 157)

    // Drive mode & Bay Area footer
    centerCtx.textAlign = 'left'
    centerCtx.fillStyle = '#253048'
    centerCtx.fillRect(rx + 18, pad + 204, rw - 36, 1)
    centerCtx.fillStyle = '#9aa8c4'
    centerCtx.font = '600 15px "IBM Plex Mono", monospace'
    const modeLabel = car?.handling === 'sim' ? 'SIM · PACEJKA' : 'ARCADE · SPORT'
    centerCtx.fillText(modeLabel, rx + 18, pad + 236)
    centerCtx.fillStyle = '#6c7b96'
    centerCtx.fillText(`${spec.drive} · ${spec.power} HP`, rx + 18, pad + 264)
    centerCtx.fillStyle = accentHex
    centerCtx.fillText('BAY AREA · DUSK', rx + 18, pad + 306)

    centerTex.needsUpdate = true
  }
  drawCenterInfotainment()

  // Optional live rearview mirror pass(es):
  // - LHD (seat.left > 0): live driver left mirror (reflective glass on right if present)
  // - RHD (seat.left < 0): live driver right mirror (reflective glass on left if present)
  // - Center-Seat (|seat.left| < 0.05, e.g. McLaren F1 LM): BOTH left & right live mirrors!
  const seatLayout = config.seatLayout ?? (Math.abs(seat.left) < 0.05 ? 'center' : seat.left < 0 ? 'rhd' : 'lhd')
  const mirrorMats: T.MeshPhysicalMaterial[] = []
  const mirrorPasses: MirrorPass[] = []

  const bindMirror = (mesh: T.Mesh | undefined, aimYaw: number, live: boolean) => {
    if (!mesh) return
    const mat = interiorMats.mirrorGlass.clone()
    mat.side = T.FrontSide
    mesh.material = mat
    mirrorMats.push(mat)
    if (live) {
      root.updateMatrixWorld(true)
      const mBox = new T.Box3().setFromObject(mesh)
      const origin = mBox.getCenter(new T.Vector3())
      // Preserve mesh world transform cleanly when driverMirror parents it onto root
      root.attach(mesh)
      mirrorPasses.push(driverMirror(root, mesh, origin, aimYaw, liveMirror))
    }
  }

  if (seatLayout === 'center') {
    bindMirror(mirrorLeftMesh, 0.19, true)
    bindMirror(mirrorRightMesh, -0.19, true)
  } else if (seatLayout === 'rhd') {
    bindMirror(mirrorRightMesh, -0.19, true)
    bindMirror(mirrorLeftMesh, 0.19, !mirrorRightMesh)
  } else {
    bindMirror(mirrorLeftMesh, 0.19, true)
    bindMirror(mirrorRightMesh, -0.19, false)
  }

  const reflect: MirrorPass | undefined =
    mirrorPasses.length === 1
      ? mirrorPasses[0]
      : mirrorPasses.length > 1
        ? (renderer, scene, front, sky, mobile, frame) => {
            for (const pass of mirrorPasses) pass(renderer, scene, front, sky, mobile, frame)
          }
        : undefined

  const steerGain = config.steeringMaxRad ?? (spec.height > 1.56 ? 15.9 : 13.72)
  let wheelAngle = 0
  let lastGear = 'N'
  let lastGaugeMs = -Infinity
  let lastRadarMs = -Infinity

  function update(car: Car) {
    wheelAngle = -car.wheel * steerGain
    if (wheelPivot) {
      wheelPivot.rotation[steerAxis] = wheelAngle
    }

    const now = performance.now()
    if (centerTex && now - lastRadarMs > 100) {
      drawCenterInfotainment(car)
      lastRadarMs = now
    }

    if (gaugeRenderer && now - lastGaugeMs >= 32) {
      lastGaugeMs = now
      const v = Math.abs(car.speed)
      const gear = car.handling === 'sim' ? car.gearText() : gearLabel(car.spec, car.speed, lastGear)
      lastGear = gear
      const limit = config.redline ?? voiceFor(car.spec).ice?.limit ?? profile.redline
      const rpm =
        car.handling === 'sim'
          ? Math.max(0, Math.min(car.redline || limit, car.rpm))
          : shaftRPM(car.spec, v, Math.max(0, Number(gear) - 1) || 0)

      gaugeRenderer.draw(
        {
          speedMph: v * mph,
          rpm,
          redline: limit,
          gear,
          throttle: car.throttleLoad,
          brake: car.brakePressure,
          braking: car.braking,
          regenActive: spec.regen > 0.3 && car.throttleLoad < 0.05 && v > 1.5,
          lateralG: car.lateral / 9.81,
          longG: car.longitudinal / 9.81,
          odometerMiles: car.odometer / 1609.344,
          isEv,
          isHybrid,
          shiftCut: car.shiftCut,
          revLimiter: car.revLimiter,
        },
        radarEl,
      )
    }
  }

  function dispose() {
    unsubPaint()
    root.removeFromParent()
    for (const m of interiorMats.all) m.dispose()
    gaugeMat?.dispose()
    gaugeRenderer?.texture.dispose()
    centerMat?.dispose()
    centerTex?.dispose()
    for (const mm of mirrorMats) mm.dispose()
  }

  return {
    root,
    update,
    reflect,
    angle: () => wheelAngle,
    dispose,
  }
}
