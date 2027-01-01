// Batch-processes verified CC-BY-4.0 / CC0 raw 3D car models from data/raw-cars/
// into normalized, wheel-rigged, AutomotiveSlot-bound, Meshopt-compressed web GLBs
// under public/models/cars/<id>/exterior.glb (<520 KB each!).
//
// Usage:
//   NODE_PATH=<scratch>/opt-tools/node_modules node scripts/car-forge/process-raw-cars.mjs [carId...]

import { existsSync, mkdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'
import { buildWheelNodes } from './wheels.mjs'

const OPT_NODE_MODULES =
  process.env.CAR_FORGE_OPT_MODULES ||
  '/Users/dbronnik/.gemini/antigravity/brain/c304017a-74c7-4132-bfde-e4e072d08c8a/scratch/opt-tools/node_modules'

const { Document, NodeIO, getBounds } = await import(join(OPT_NODE_MODULES, '@gltf-transform/core/dist/index.modern.js')).catch(
  async () => {
    const req = createRequire(import.meta.url)
    return req(join(OPT_NODE_MODULES, '@gltf-transform/core'))
  },
)
const { ALL_EXTENSIONS, EXTMeshoptCompression } = await (async () => {
  const req = createRequire(import.meta.url)
  return req(join(OPT_NODE_MODULES, '@gltf-transform/extensions'))
})()
const { dedup, prune, weld, simplify, quantize, meshopt, flatten, join: joinMeshes, unpartition } = await (async () => {
  const req = createRequire(import.meta.url)
  return req(join(OPT_NODE_MODULES, '@gltf-transform/functions'))
})()
const { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } = await (async () => {
  const req = createRequire(import.meta.url)
  return req(join(OPT_NODE_MODULES, 'meshoptimizer'))
})()
const req = createRequire(import.meta.url)
const draco3d = req(join(OPT_NODE_MODULES, 'draco3dgltf'))

await MeshoptDecoder.ready
await MeshoptEncoder.ready
await MeshoptSimplifier.ready

const REPO_ROOT = resolve('/Users/dbronnik/projects/milpitas/MilpitasAfterHours')
const RAW_ROOT = join(REPO_ROOT, 'data/raw-cars')
const OUT_ROOT = join(REPO_ROOT, 'public/models/cars')

// Canonical PBR fallback colors (runtime automotiveShader replaces these dynamically by slot name!)
export const SLOT_PBR = {
  paint:           { color: [0.82, 0.14, 0.16, 1], met: 0.45, rgh: 0.2 },
  paint_secondary: { color: [0.14, 0.15, 0.18, 1], met: 0.35, rgh: 0.24 },
  glass:           { color: [0.06, 0.09, 0.13, 0.78], met: 0.1, rgh: 0.05, alpha: 'BLEND' },
  glass_clear:     { color: [0.88, 0.94, 1.0, 0.32], met: 0.05, rgh: 0.04, alpha: 'BLEND' },
  chrome:          { color: [0.92, 0.94, 0.97, 1], met: 1.0, rgh: 0.08 },
  trim:            { color: [0.1, 0.11, 0.13, 1], met: 0.12, rgh: 0.56 },
  carbon:          { color: [0.13, 0.14, 0.16, 1], met: 0.22, rgh: 0.3 },
  tire:            { color: [0.08, 0.085, 0.095, 1], met: 0.02, rgh: 0.86 },
  rim:             { color: [0.78, 0.8, 0.84, 1], met: 0.88, rgh: 0.2 },
  brake_disc:      { color: [0.58, 0.6, 0.64, 1], met: 0.9, rgh: 0.34 },
  caliper:         { color: [0.84, 0.12, 0.12, 1], met: 0.35, rgh: 0.28 },
  light_head:      { color: [1.0, 0.98, 0.94, 1], met: 0.1, rgh: 0.1, emissive: [1.0, 0.96, 0.88] },
  light_tail:      { color: [0.86, 0.06, 0.05, 1], met: 0.1, rgh: 0.14, emissive: [0.95, 0.07, 0.04] },
  light_amber:     { color: [1.0, 0.58, 0.06, 1], met: 0.1, rgh: 0.15, emissive: [1.0, 0.55, 0.04] },
  light_reverse:   { color: [0.92, 0.95, 1.0, 1], met: 0.1, rgh: 0.14, emissive: [0.45, 0.48, 0.52] },
  interior:        { color: [0.1, 0.105, 0.12, 1], met: 0.05, rgh: 0.78 },
  undercarriage:   { color: [0.05, 0.055, 0.065, 1], met: 0.08, rgh: 0.9 },
  exhaust:         { color: [0.72, 0.74, 0.78, 1], met: 0.92, rgh: 0.24 },
}

// Generic smart material classifier + optional per-car explicit rules
export function defaultClassify(name) {
  const k = name.toLowerCase()
  if (/paint|carpaint|car_paint|bodymetal|body_color|natural_clearcoat|^body$|^coat$|^color\./.test(k)) {
    if (/caliper/.test(k)) return 'caliper'
    if (/trim.*carbon|carbon/.test(k)) return 'carbon'
    if (/trim.*plastic|black/.test(k)) return 'trim'
    return 'paint'
  }
  if (/caliper|calliper|calip_1/.test(k)) return 'caliper'
  if (/brakedisc|brake_disc|rotor|ccm__disc|280z_brakes/.test(k)) return 'brake_disc'
  if (/headlight.*glass|headlamp.*glass|projector_glass|bi-xenon|280z_lens|light_glass|lightglass.*clear|glass.*clear|glass-clear/.test(k))
    return 'glass_clear'
  if (/taillight|brakelight|brake_lamp|brake\.005|light0041|rosso_led|led_core|red_glass|glass.*red|lightglass.*red|signallights|warninglights/.test(k))
    return 'light_tail'
  if (/turn_signal|turnsignal|amber|orange_glass|blinker|lightglass.*orange/.test(k)) return 'light_amber'
  if (/reverse/.test(k)) return 'light_reverse'
  if (/headlight|headlamp|head_light|led_bianco|reflector|lighta_material|^lights$|light1|lampu|930_lights/.test(k))
    return 'light_head'
  if (/tire|tyre|rubber|neuma|p_zero|wheel1mtl|wheel0021/.test(k)) return 'tire'
  if (/rim|velg|magsilver|wheelmetal|wheel_cap|diamond_cut|anthracite|wheel1a|3dwheel|stainlesssteelbrushed|alu_ext|aluminum/.test(k))
    return 'rim'
  if (/carbon/.test(k)) return 'carbon'
  if (/exhaust|muffler/.test(k)) return 'exhaust'
  if (/chrome|nickel|mirror|badge|logo|emblem|guong/.test(k)) return 'chrome'
  if (/glass|window|windshield|rear_screen|laminated|optical/.test(k)) return 'glass'
  if (/interior|cabin|seat|leather|momo|steering|dash|kevlar|v8__|engine|carpet|fabric|internals|gauge/.test(k))
    return 'interior'
  if (/chassis|undermetal|base_material|undercarriage/.test(k)) return 'undercarriage'
  return 'trim'
}

// Per-car processing specs for all 27 verified CC-BY-4.0 / CC0 Wave 1 raw models
export const JOBS = [
  {
    id: 'model3p',
    rawDir: 'tesla-model-3',
    forward: '+z',
    targetLength: 4.724,
    targetTris: 36000,
    rules: { Paint1Mtl: 'paint', GlassMtl: 'glass', GlassDarkMtl: 'glass', TireMtl: 'tire', RimMtl: 'rim', BrakeMtl: 'brake_disc', CaliperMtl: 'caliper', HeadlightMtl: 'light_head', TaillightMtl: 'light_tail', TrimBlackMtl: 'trim', ChromeMtl: 'chrome', InteriorDarkMtl: 'interior', InteriorWoodMtl: 'interior' },
  },
  {
    id: 'modely',
    rawDir: 'tesla-model-y',
    forward: '+z',
    targetLength: 4.751,
    targetTris: 44000,
    dropDeepInteriorOnHeavy: true,
    rules: { Paint1Mtl: 'paint', GlassMtl: 'glass', GlassDarkMtl: 'glass', TireMtl: 'tire', RimMtl: 'rim', BrakeMtl: 'brake_disc', CaliperMtl: 'caliper', HeadlightMtl: 'light_head', TaillightMtl: 'light_tail', TrimBlackMtl: 'trim', ChromeMtl: 'chrome', InteriorDarkMtl: 'interior' },
  },
  {
    id: 'cybertruck',
    rawDir: 'tesla-cybertruck',
    forward: '+z',
    targetLength: 5.683,
    targetTris: 20000,
    skipMaterials: ['shader'],
    rules: { body: 'paint', glass: 'glass', glassframes: 'trim', black: 'trim', gray: 'interior', lights: 'light_head', warninglights: 'light_tail', tires: 'tire', rims: 'rim' },
    splitWheelsBySlot: true,
  },
  {
    id: 'e46',
    rawDir: 'bmw-e46-m3',
    forward: '+z',
    targetLength: 4.49,
    targetTris: 40000,
    maxExteriorKB: 520,
    protectPaintFromSimplify: true,
    dropDeepInteriorOnHeavy: true,
    rules: {
      'Car_Paint_-_All_Colors': 'paint',
      'Car_Paint_-_All_Colors_-_Calipers.001': 'caliper',
      'Glass_ext-tinted': 'glass',
      'glass-simple': 'glass',
      'Glass_-_Clear': 'glass_clear',
      'Glass-clear': 'glass_clear',
      'Glass_-_Clear_-_Bumps': 'glass_clear',
      'Glass_-_Clear_-_Ridged_-_UV': 'glass_clear',
      'Glass_-_Red_-_Bump': 'light_tail',
      'Glass_ext-red': 'light_tail',
      'Glass_-_Red_-_Rough_0.4': 'light_tail',
      'Headlamp_bulb': 'light_head',
      'Headlight_Metal': 'chrome',
      'tire-low': 'tire',
      'Rubber_-_Black': 'trim',
      'Brake_Disc': 'brake_disc',
      'Alu_ext': 'rim',
      'MetalStainlessSteelBrushedElongated005_2K.001': 'rim',
      'MetalStainlessSteelBrushedElongated005_2K.002': 'rim',
      'MetalStainlessSteelBrushedElongated005_2K.003': 'rim',
    },
  },
  {
    id: 'r34gtr',
    rawDir: 'nissan-skyline-gtr-r34',
    forward: '+z',
    targetLength: 4.6,
    targetTris: 30000,
  },
  {
    id: 'gtr_r35',
    rawDir: 'nissan-gtr-r35',
    forward: '+z',
    targetLength: 4.69,
    targetTris: 32000,
  },
  {
    id: 'evo9',
    rawDir: 'mitsubishi-evo-9',
    forward: '+z',
    targetLength: 4.534,
    targetTris: 30000,
  },
  {
    id: 'sti04',
    rawDir: 'subaru-wrx-sti-04',
    forward: '+z',
    targetLength: 4.415,
    targetTris: 36000,
    protectPaintFromSimplify: true,
    nodeRules: [
      { match: /Stock HL w\/ Reflector_Chrome|Foglights_Chrome \(Textured\)/i, slot: 'light_head' },
    ],
    rules: {
      Car_Paint: 'paint',
      Window: 'glass',
      Clear: 'glass_clear',
      Clear_Side_Signal_Glass: 'glass_clear',
      Turn_Signals: 'light_amber',
      Reflector: 'light_amber',
      material: 'light_tail',
      Tire: 'tire',
      material_20: 'rim',
      Exhaust: 'exhaust',
      Chrome: 'chrome',
      Chrome_Rough: 'chrome',
      Chrome_Textured: 'chrome',
      Dark_Chrome: 'chrome',
      Tow_Hook: 'trim',
      Bottom: 'undercarriage',
      Matte_Shiny: 'trim',
      Matte_Rough: 'trim',
      Grill: 'trim',
      Cooler: 'chrome',
      Horns: 'trim',
    },
    splitWheelsBySlot: true,
  },
  {
    id: 'miata',
    rawDir: 'mazda-mx5-miata-nd',
    forward: '-z',
    targetLength: 3.92,
    targetTris: 36000,
    rules: {
      M_LightBucket_Max: 'light_head',
      M_LightGlassNormal_Clear_Low: 'glass_clear',
    },
  },
  {
    id: 'mustang_gt',
    rawDir: 'ford-mustang-gt',
    forward: '+z',
    targetLength: 4.78,
    targetTris: 30000,
  },
  {
    id: 'datsun_280z',
    rawDir: 'datsun-280z',
    forward: '+z',
    targetLength: 4.42,
    targetTris: 36000,
  },
  {
    id: 'ferrari_458',
    rawDir: 'ferrari-458-pbr',
    forward: '+z',
    targetLength: 4.527,
    targetTris: 24000,
    maxPaintTris: 12000,
    dropDeepInteriorOnHeavy: true,
    skipMaterials: ['Tyres__lettering', 'Rubber__P_Zero', 'Rubber__Pirelli', 'V8__graphite', 'V8__cast_aluminium', 'V8__textured_enamel', 'Lens__machined_trim', 'Decal__rim_black', 'Anodised_mesh'],
    rules: {
      V8__rubber: 'trim',
      Tires: 'trim',
      '01__Wheel_cap': 'trim',
    },
    splitWheelsBySlot: false,
  },
  {
    id: 'porsche_911gt3',
    rawDir: 'porsche-911-gt3',
    forward: '+z',
    targetLength: 4.557,
    targetTris: 34000,
    rules: {
      'EXT_Carpaint.004': 'paint',
      'EXT_Glass_Windows.001': 'glass',
      'INT_Windows.001': 'glass',
      'INT_Glass.001': 'glass',
      'EXT_Glass_light_EXT.001': 'glass_clear',
      'EXT_Front_Light.001': 'light_head',
      'EXT_Front_Light_chrome.001': 'chrome',
      'EXT_Glass_Light_INT.001': 'light_tail',
      'EXT_Tyre.004': 'tire',
      'EXT_Rim.004': 'rim',
      'EXT_Disc.001': 'brake_disc',
      'Brake_Caliper.001': 'caliper',
      'EXT_caliper_AT.001': 'caliper',
      'EXT_Mechanics_aluminium.001': 'exhaust',
      'EXT_Logos.001': 'chrome',
      'MIRROR.001': 'chrome',
      'INT_Carbon.001': 'carbon',
    },
    splitWheelsBySlot: true,
    dropDeepInteriorOnHeavy: true,
  },
  {
    id: 'countach',
    rawDir: 'lamborghini-countach',
    forward: '+z',
    targetLength: 4.14,
    targetTris: 36000,
    splitWheelsBySlot: true,
    splitLightsByZ: ['light_head'],
  },
  {
    id: 'integra_itr',
    rawDir: 'honda-integra-type-r',
    forward: '+z',
    targetLength: 4.38,
    targetTris: 24000,
    skipMaterials: ['logo_tex'],
    rules: {
      paint: 'paint',
      glass: 'glass',
      glasslight: 'glass_clear',
      chromelight: 'light_head',
      taillights: 'light_tail',
      rubber: 'tire',
      'rubber.001': 'tire',
      'rubber.002': 'tire',
      wheel_metal: 'rim',
      'wheel_metal.001': 'rim',
      brake_disc: 'brake_disc',
      brake_disc1: 'brake_disc',
      'brake_disc1.001': 'brake_disc',
      'Material.010': 'caliper',
      'Material.011': 'caliper',
      chrome: 'chrome',
      mirror: 'chrome',
      logo_red: 'caliper',
      plastic: 'trim',
      glass_frame: 'trim',
      'nothing.': 'trim',
    },
    splitWheelsBySlot: true,
  },
  {
    id: 'porsche_930',
    rawDir: 'porsche-911-turbo-930',
    forward: '+z',
    targetLength: 4.291,
    targetTris: 36000,
    maxPaintTris: 22000,
    skipMaterials: ['material_0', 'coat'],
    protectPaintFromSimplify: true,
    splitWheelsBySlot: true,
    splitLightsByZ: ['light_head'],
  },
  {
    id: 'delorean_dmc12',
    rawDir: 'delorean-dmc12',
    forward: '+z',
    targetLength: 4.216,
    targetTris: 36000,
    rules: {
      Material: 'paint',
      'Material.009': 'rim',
      'Material.010': 'tire',
      Glass: 'glass',
      'Material.007': 'light_tail',
      'Material.011': 'light_tail',
      'Material.012': 'light_amber',
      'Material.013': 'light_tail',
      'Material.008': 'light_reverse',
      Light1: 'light_head',
      'Material.015': 'light_head',
      'Material.005': 'light_head',
      'Material.004': 'light_amber',
      'Material.001': 'trim',
      'Material.002': 'trim',
      'Material.003': 'undercarriage',
      'Material.006': 'trim',
    },
  },
  {
    id: 'civic_eg6',
    rawDir: 'honda-civic-eg6',
    forward: '+z',
    targetLength: 4.07,
    targetTris: 25000,
    rules: {
      Car_Paint: 'paint',
      velg: 'rim',
      'Material.005': 'tire',
      Window_Glass: 'glass',
      lampu: 'light_head',
      'Material.003': 'exhaust',
      'Material.001': 'chrome',
      'Material.002': 'trim',
      'Material.004': 'trim',
      tepian: 'trim',
      plate: 'trim',
    },
    splitWheelsBySlot: true,
    splitLightsByZ: ['light_head'],
  },
  {
    id: 'rx7fd',
    rawDir: 'mazda-rx7-fd',
    forward: '+z',
    targetLength: 4.285,
    targetTris: 36000,
    rules: {
      'Material.007': 'paint',
      'Material.014': 'rim',
      'Material.011': 'tire',
      'Material.015': 'brake_disc',
      'Material.003': 'glass',
      'Material.002': 'light_head',
      'Material.008': 'glass_clear',
      'Material.016': 'light_tail',
      'Material.017': 'light_tail',
      'Material.009': 'chrome',
      'Material.018': 'chrome',
      'Material.006': 'trim',
      'Material.001': 'trim',
      'Material.019': 'interior',
      Material: 'trim',
      'Material.005': 'trim',
    },
    splitWheelsBySlot: true,
  },
  {
    id: 'prius',
    rawDir: 'toyota-prius-2012',
    forward: '-z',
    targetLength: 4.48,
    targetTris: 24000,
    splitWheelsBySlot: true,
  },
  {
    id: 'corvette_c8',
    rawDir: 'corvette-c8',
    forward: '-z',
    targetLength: 4.688,
    targetTris: 34000,
    maxPaintTris: 20000,
    rules: {
      Body_Color: 'paint',
      Windshield: 'glass',
      Other_Glasses_than_Windshield: 'glass',
      Dark_Engine_View_Glass: 'glass_clear',
      Carbon_Fiber: 'carbon',
      Headlights: 'light_head',
      Day_Lights: 'light_head',
      Lights: 'light_head',
      License_Plate_Lights: 'light_reverse',
      Tire_Treads: 'tire',
      Tire_Sidewall: 'tire',
      Brake_Disc: 'brake_disc',
      Aluminium: 'rim',
      Chrome: 'chrome',
      Mirror: 'chrome',
      Badges: 'chrome',
      Black: 'trim',
    },
    splitWheelsBySlot: true,
    splitLightsByZ: ['light_head'],
    dropDeepInteriorOnHeavy: true,
  },
  {
    id: 'supra_a80',
    rawDir: 'toyota-supra-mk4',
    forward: '+z',
    targetLength: 4.515,
    targetTris: 36000,
    dropDeepInteriorOnHeavy: true,
    rules: {
      esta80: 'paint',
      'esta80_coupe.001': 'paint',
      '.002': 'paint',
      esta80_carbon: 'carbon',
      esta80_glass: 'glass',
      esta80_glass_dark: 'glass',
      esta80_glass_clear: 'glass_clear',
      'esta80_taillight.001': 'light_tail',
      esta80_taillight: 'light_tail',
      esta80_brake: 'light_tail',
      esta80_running: 'light_tail',
      'esta80_running.002': 'light_tail',
      esta80_reverse: 'light_reverse',
      esta80_blinker_l: 'light_amber',
      esta80_signal_R: 'light_amber',
      headlight_matte: 'light_head',
      esta80_chargespeed_wheel: 'rim',
      '1disk.001': 'brake_disc',
      'tormoz2.001': 'caliper',
      'tormoz1.001': 'brake_disc',
      RRpbrChrome: 'chrome',
      esta80_chrome: 'chrome',
      mirror: 'chrome',
      RRpbrMatteBlack: 'trim',
      RRpbrGlossBlack: 'trim',
      esta80_plastic: 'trim',
      esta80_black2: 'trim',
      'esta80_rubber.002': 'tire',
    },
    splitWheelsBySlot: true,
    splitTireFromRimRatio: 0.72,
  },
  {
    id: 'civic_ek9',
    rawDir: 'honda-civic-type-r-ek9',
    forward: '+z',
    targetLength: 4.185,
    targetTris: 36000,
    rules: {
      Body_MAT: 'paint',
      Glass_MAT: 'glass',
      Glass_02_MAT: 'light_tail',
      Tire_MAT: 'tire',
      Silver_MAT: 'rim',
      Mirror_MAT: 'chrome',
      Black_MAT: 'trim',
    },
    splitWheelsBySlot: true,
  },
  {
    id: 'camry_xse',
    rawDir: 'toyota-camry',
    forward: '+z',
    targetLength: 4.885,
    targetTris: 24000,
    rules: {
      CAMRY: 'paint',
      vidrios: 'glass',
      CAMRY_luz: 'light_head',
      CAMRY_luz2: 'light_tail',
      CAMRY_rin: 'rim',
      'Mold-Tech-8017': 'tire',
      disk: 'brake_disc',
      cromo: 'chrome',
      CAMRY_int: 'interior',
      CAMRY_plast: 'trim',
      bajo: 'undercarriage',
    },
    splitWheelsBySlot: true,
  },
  {
    id: 'crv_hybrid',
    rawDir: 'honda-crv',
    forward: '+z',
    targetLength: 4.694,
    targetTris: 34000,
    rules: {
      paintBlue: 'paint',
      'blue.001': 'paint',
      Grey_paint: 'paint',
      winshield: 'glass',
      GlassClear: 'glass',
      chromeLamp: 'light_head',
      'chromeLamp.001': 'light_head',
      'chromeLamp.003': 'light_head',
      redLamp: 'light_tail',
      Red_paint: 'light_tail',
      'chromeRim.Turbo': 'rim',
      blackRim: 'rim',
      'Tyre.001': 'tire',
      'Tyre.003': 'trim',
      'Tyre.004': 'trim',
      chromeGrille: 'chrome',
      paintBlack: 'trim',
      black100: 'trim',
      blackBlinn: 'trim',
      blackDoff: 'trim',
      'blackDoff.001': 'trim',
      'blackDoff.002': 'trim',
    },
    splitWheelsBySlot: true,
  },
  {
    id: 'charger_police',
    rawDir: 'dodge-charger-police',
    forward: '+z',
    targetLength: 5.04,
    targetTris: 24000,
    rules: {
      Body: 'paint',
      Body_Ar: 'paint',
      Body_Av: 'paint',
      Body_coffre: 'paint',
      Body_cot__D: 'paint',
      Body_cot__G: 'paint',
      Vitre: 'glass',
      Vitre_noir: 'glass',
      Phare_vitre: 'glass_clear',
      Phare: 'light_head',
      Feux_chrome_blanc: 'light_reverse',
      Feux_rouge: 'light_tail',
      Feux_rouge_stop: 'light_tail',
      Giro_rouge: 'light_tail',
      Giro_glass: 'light_head',
      Flash_orange: 'light_amber',
      Phare_orange: 'light_amber',
      Pneus: 'tire',
      Jante: 'rim',
      Disk: 'brake_disc',
      Frein: 'caliper',
      Chrome: 'chrome',
      Giro_chrome: 'chrome',
      Miroir: 'chrome',
      Feux_chrome: 'chrome',
      Dessous: 'undercarriage',
      Interieur: 'interior',
      Interieur_alu: 'interior',
      Interieur_sol: 'interior',
      Siege: 'interior',
      Grille: 'trim',
      Partie_noir: 'trim',
      Plastique_noir: 'trim',
      Plaque_ar: 'chrome',
      Plaque_av: 'chrome',
    },
    splitWheelsBySlot: true,
  },
  {
    id: 'suzuki_carry',
    rawDir: 'suzuki-carry-minivan',
    forward: '-z',
    yawDeg: -135,
    targetLength: 3.395,
    targetTris: 34000,
    skipMaterials: ['Zemin'],
    skipNodes: ['Object_140', 'Object_141'],
    protectPaintFromSimplify: true,
    rules: {
      S_Boya: 'paint',
      Black: 'trim',
      Gray: 'trim',
      '13_-_Default': 'glass',
      Material_326: 'glass',
      mirror: 'chrome',
      Chrome: 'chrome',
      Lights: 'light_head',
      Stop: 'light_tail',
      Signal: 'light_amber',
      material: 'light_tail',
      '10_-_Default': 'light_amber',
      Tires: 'tire',
      Rims: 'rim',
      Rims_Gray: 'rim',
    },
    splitWheelsBySlot: true,
  },
]

// Compute exact 3x3 cofactor / inverse-transpose normal matrix from column-major 4x4 world matrix `m`.
// Handles arbitrary rotations, non-uniform scaling, AND negative-determinant mirrored panels cleanly!
function computeNormalMatrix3(m) {
  const a00 = m[0], a01 = m[4], a02 = m[8]
  const a10 = m[1], a11 = m[5], a12 = m[9]
  const a20 = m[2], a21 = m[6], a22 = m[10]
  const c00 =  (a11 * a22 - a12 * a21)
  const c01 = -(a10 * a22 - a12 * a20)
  const c02 =  (a10 * a21 - a11 * a20)
  const c10 = -(a01 * a22 - a02 * a21)
  const c11 =  (a00 * a22 - a02 * a20)
  const c12 = -(a00 * a21 - a01 * a20)
  const c20 =  (a01 * a12 - a02 * a11)
  const c21 = -(a00 * a12 - a02 * a10)
  const c22 =  (a00 * a11 - a01 * a10)
  const det = a00 * c00 + a01 * c01 + a02 * c02
  const invDet = Math.abs(det) > 1e-12 ? 1 / det : 1
  return {
    det,
    m: [
      c00 * invDet, c01 * invDet, c02 * invDet,
      c10 * invDet, c11 * invDet, c12 * invDet,
      c20 * invDet, c21 * invDet, c22 * invDet,
    ],
  }
}

// Recompute clean area-weighted crease-angle-split vertex normals on raw unindexed triangle arrays.
// Smooths curved panels across edges <= creaseDeg while keeping hard shutlines/panel creases razor sharp!
function recomputeCreaseNormals(pos, creaseDeg = 42) {
  const triCount = Math.floor(pos.length / 9)
  const outNorm = new Float32Array(pos.length)
  if (triCount === 0) return outNorm
  const creaseCos = Math.cos((creaseDeg * Math.PI) / 180)
  const faceNorm = new Float32Array(triCount * 3)
  const faceArea = new Float32Array(triCount)
  const posMap = new Map()
  const qKey = (x, y, z) => `${Math.round(x * 2000)},${Math.round(y * 2000)},${Math.round(z * 2000)}`

  for (let t = 0; t < triCount; t++) {
    const o = t * 9
    const ax = pos[o + 3] - pos[o], ay = pos[o + 4] - pos[o + 1], az = pos[o + 5] - pos[o + 2]
    const bx = pos[o + 6] - pos[o], by = pos[o + 7] - pos[o + 1], bz = pos[o + 8] - pos[o + 2]
    const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx
    const area2 = Math.hypot(nx, ny, nz)
    const inv = area2 > 1e-10 ? 1 / area2 : 0
    faceNorm[t * 3] = nx * inv
    faceNorm[t * 3 + 1] = ny * inv
    faceNorm[t * 3 + 2] = nz * inv
    faceArea[t] = area2
    for (let c = 0; c < 3; c++) {
      const vo = o + c * 3
      const key = qKey(pos[vo], pos[vo + 1], pos[vo + 2])
      let list = posMap.get(key)
      if (!list) { list = []; posMap.set(key, list) }
      list.push(t)
    }
  }

  for (let t = 0; t < triCount; t++) {
    const fnx = faceNorm[t * 3], fny = faceNorm[t * 3 + 1], fnz = faceNorm[t * 3 + 2]
    const o = t * 9
    for (let c = 0; c < 3; c++) {
      const vo = o + c * 3
      const neighbors = posMap.get(qKey(pos[vo], pos[vo + 1], pos[vo + 2]))
      let sx = 0, sy = 0, sz = 0
      for (let k = 0; k < neighbors.length; k++) {
        const nt = neighbors[k]
        const nfx = faceNorm[nt * 3], nfy = faceNorm[nt * 3 + 1], nfz = faceNorm[nt * 3 + 2]
        if (fnx * nfx + fny * nfy + fnz * nfz >= creaseCos) {
          const w = faceArea[nt] || 1e-6
          sx += nfx * w; sy += nfy * w; sz += nfz * w
        }
      }
      const l = Math.hypot(sx, sy, sz)
      if (l > 1e-10) {
        outNorm[vo] = sx / l; outNorm[vo + 1] = sy / l; outNorm[vo + 2] = sz / l
      } else {
        outNorm[vo] = fnx; outNorm[vo + 1] = fny; outNorm[vo + 2] = fnz
      }
    }
  }
  return outNorm
}

// Recompute crease normals directly on an indexed glTF Primitive (used after gentle paint simplification)
function recomputePrimitiveCreaseNormals(doc, prim, buf, creaseDeg = 42) {
  const posAcc = prim.getAttribute('POSITION')
  const idxAcc = prim.getIndices()
  if (!posAcc) return
  const cnt = idxAcc ? idxAcc.getCount() : posAcc.getCount()
  const rawPos = new Float32Array(cnt * 3)
  const tmp = [0, 0, 0]
  for (let i = 0; i < cnt; i++) {
    posAcc.getElement(idxAcc ? idxAcc.getScalar(i) : i, tmp)
    rawPos[i * 3] = tmp[0]; rawPos[i * 3 + 1] = tmp[1]; rawPos[i * 3 + 2] = tmp[2]
  }
  const rawNorm = recomputeCreaseNormals(rawPos, creaseDeg)
  const { posArr, normArr, idxArr } = indexByPosNorm(rawPos, rawNorm, false)
  prim.setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(posArr).setBuffer(buf))
  prim.setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(normArr).setBuffer(buf))
  prim.setIndices(doc.createAccessor().setType('SCALAR').setArray(idxArr).setBuffer(buf))
}

// Losslessly deduplicate/index vertices by (quantizedPos, quantizedNormal) so smooth vertices share
// indices cleanly while hard creases NEVER smear across panel seams!
function indexByPosNorm(pos, norm, addBoxUv = false) {
  const vertCount = Math.floor(pos.length / 3)
  const outPos = []
  const outNorm = []
  const outUv = addBoxUv ? [] : null
  const indices = new Uint32Array(vertCount)
  const cache = new Map()
  for (let i = 0; i < vertCount; i++) {
    const o = i * 3
    const x = pos[o], y = pos[o + 1], z = pos[o + 2]
    const nx = norm[o], ny = norm[o + 1], nz = norm[o + 2]
    const key = `${Math.round(x * 5000)},${Math.round(y * 5000)},${Math.round(z * 5000)}|${Math.round(nx * 250)},${Math.round(ny * 250)},${Math.round(nz * 250)}`
    let idx = cache.get(key)
    if (idx === undefined) {
      idx = outPos.length / 3
      cache.set(key, idx)
      outPos.push(x, y, z)
      outNorm.push(nx, ny, nz)
      if (outUv) {
        const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz)
        const wrap = (v) => v - Math.floor(v)
        if (ay >= ax && ay >= az) outUv.push(wrap(x), wrap(z))
        else if (ax >= ay && ax >= az) outUv.push(wrap(z), wrap(y))
        else outUv.push(wrap(x), wrap(y))
      }
    }
    indices[i] = idx
  }
  const uniqueVerts = outPos.length / 3
  return {
    posArr: new Float32Array(outPos),
    normArr: new Float32Array(outNorm),
    uvArr: outUv ? new Float32Array(outUv) : null,
    idxArr: uniqueVerts < 65535 ? new Uint16Array(indices) : indices,
  }
}

// Helper: bake all world transforms directly into normalized meters (-Z forward, X/Z centered, yMin=0),
// isolate all 4 wheels strictly by ground-contact tire hubs (auto-straightening any pre-steered front wheels!),
// and preserve/reconstruct crisp automotive clearcoat normals with zero crease smearing!
// Supports:
//  - extraDocs: additional glTF Documents in the same raw frame (e.g. sibling glass.glb)
//  - wheelTemplateDocs: { frontDoc, rearDoc } stamped to job.wheelTemplates.placements (fl/fr/rl/rr)
//  - job.cloneOriginWheelToPlacements: clones a single origin-centered wheel inside srcDoc to 4 placements
//  - job.skipMaterialPatterns / job.skipNodePatterns / job.bodyShellRemap
export function buildCleanNormalizedDoc(srcDoc, job, extraDocs = [], wheelTemplateDocs = null) {
  const allSrcDocs = [srcDoc, ...extraDocs]
  const skipSet = new Set(job.skipMaterials || [])
  const skipNodeSet = new Set(job.skipNodes || [])
  const skipMatPats = job.skipMaterialPatterns || []
  const skipNodePats = job.skipNodePatterns || []
  const isSkippedMat = (mn) => skipSet.has(mn) || skipMatPats.some((re) => re.test(mn))
  const isSkippedNode = (nm) => skipNodeSet.has(nm) || skipNodePats.some((re) => re.test(nm))
  const originWheelSpec = job.cloneOriginWheelToPlacements || null
  const originWheelMatSet = originWheelSpec ? new Set(originWheelSpec.matNames) : null

  // Arbitrary Y rotation (supports yawDeg OR '+z'/'-x'/'+x' forward)
  const yawRad =
    job.yawDeg !== undefined
      ? (job.yawDeg * Math.PI) / 180
      : job.forward === '+z'
        ? Math.PI
        : job.forward === '-x'
          ? -Math.PI * 0.5
          : job.forward === '+x'
            ? Math.PI * 0.5
            : 0
  const cosY = Math.cos(yawRad), sinY = Math.sin(yawRad)
  const rotPt = ([x, y, z]) => [x * cosY + z * sinY, y, -x * sinY + z * cosY]
  const rotNorm = ([x, y, z]) => [x * cosY + z * sinY, y, -x * sinY + z * cosY]

  // Helper to iterate triangles of a wheel template doc placed at raw [tx, ty, tz] with optional 180° Y-flip
  const collectTemplateWheelRawTris = (doc, placement, faceSign, wScale = 1) => {
    const out = []
    if (!doc) return out
    const [tx, ty, tz] = placement
    const flip180 = (tx >= 0 && faceSign < 0) || (tx < 0 && faceSign > 0)
    const sx = flip180 ? -1 : 1
    const sz = flip180 ? -1 : 1
    const tmpP0 = [0, 0, 0], tmpP1 = [0, 0, 0], tmpP2 = [0, 0, 0]
    const tmpN0 = [0, 1, 0], tmpN1 = [0, 1, 0], tmpN2 = [0, 1, 0]
    for (const node of doc.getRoot().listNodes()) {
      const mesh = node.getMesh()
      if (!mesh) continue
      const wm = node.getWorldMatrix()
      const { det, m: nm3 } = computeNormalMatrix3(wm)
      const flipWinding = det < 0
      const xfP = (v) => {
        const wx = (wm[0] * v[0] + wm[4] * v[1] + wm[8] * v[2] + wm[12]) * wScale
        const wy = (wm[1] * v[0] + wm[5] * v[1] + wm[9] * v[2] + wm[13]) * wScale
        const wz = (wm[2] * v[0] + wm[6] * v[1] + wm[10] * v[2] + wm[14]) * wScale
        return [wx * sx + tx, wy + ty, wz * sz + tz]
      }
      const xfN = (v) => {
        const wx = (nm3[0] * v[0] + nm3[1] * v[1] + nm3[2] * v[2]) * sx
        const wy = nm3[3] * v[0] + nm3[4] * v[1] + nm3[5] * v[2]
        const wz = (nm3[6] * v[0] + nm3[7] * v[1] + nm3[8] * v[2]) * sz
        const l = Math.hypot(wx, wy, wz) || 1
        return [wx / l, wy / l, wz / l]
      }
      for (const prim of mesh.listPrimitives()) {
        if (prim.getMode() !== 4) continue
        const posAcc = prim.getAttribute('POSITION')
        if (!posAcc) continue
        const normAcc = prim.getAttribute('NORMAL')
        const idxAcc = prim.getIndices()
        const matName = prim.getMaterial()?.getName() || ''
        if (isSkippedMat(matName)) continue
        const wRules = job.wheelTemplates?.wheelRules || job.rules
        let slot = (wRules && wRules[matName]) || defaultClassify(matName)
        if (!['tire', 'rim', 'brake_disc', 'caliper', 'trim'].includes(slot)) slot = 'rim'
        const count = idxAcc ? idxAcc.getCount() : posAcc.getCount()
        for (let i = 0; i + 2 < count; i += 3) {
          const i0 = idxAcc ? idxAcc.getScalar(i) : i
          const i1 = idxAcc ? idxAcc.getScalar(i + 1) : i + 1
          const i2 = idxAcc ? idxAcc.getScalar(i + 2) : i + 2
          posAcc.getElement(i0, tmpP0); posAcc.getElement(i1, tmpP1); posAcc.getElement(i2, tmpP2)
          let p0 = xfP(tmpP0), p1 = xfP(tmpP1), p2 = xfP(tmpP2)
          let n0, n1, n2
          if (normAcc) {
            normAcc.getElement(i0, tmpN0); normAcc.getElement(i1, tmpN1); normAcc.getElement(i2, tmpN2)
            n0 = xfN(tmpN0); n1 = xfN(tmpN1); n2 = xfN(tmpN2)
          } else {
            const ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2]
            const bx = p2[0] - p0[0], by = p2[1] - p0[1], bz = p2[2] - p0[2]
            const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx
            const l = Math.hypot(nx, ny, nz) || 1
            const s = flipWinding ? -1 : 1
            n0 = n1 = n2 = [(nx / l) * s, (ny / l) * s, (nz / l) * s]
          }
          if (flipWinding) {
            const tp = p1; p1 = p2; p2 = tp
            const tn = n1; n1 = n2; n2 = tn
          }
          out.push({ p0, p1, p2, n0, n1, n2, slot })
        }
      }
    }
    return out
  }

  // Gather template-wheel raw triangles (if configured) so bounds include wheels accurately!
  const stampedWheelRaw = []
  if (wheelTemplateDocs && job.wheelTemplates?.placements) {
    const wt = job.wheelTemplates
    const placements = wt.placements
    const frontFace = wt.frontFaceSign ?? -1
    const rearFace = wt.rearFaceSign ?? frontFace
    const wScale = wt.scale ?? 1
    for (const [corner, pos] of Object.entries(placements)) {
      const isRear = corner.startsWith('r')
      const doc = isRear && wheelTemplateDocs.rearDoc ? wheelTemplateDocs.rearDoc : wheelTemplateDocs.frontDoc
      const tris = collectTemplateWheelRawTris(doc, pos, isRear ? rearFace : frontFace, wScale)
      // Assign exact final corner name after car rotation!
      const [rtx, , rtz] = rotPt(pos)
      const finalCorner = `${rtz < 0 ? 'f' : 'r'}${rtx < 0 ? 'l' : 'r'}`
      stampedWheelRaw.push({ corner: `wheel_${finalCorner}`, tris })
    }
  }

  // Gather origin-wheel raw triangles (e.g. lexus-rx350 where 1 wheel sits at origin inside srcDoc)
  if (originWheelSpec && originWheelMatSet) {
    const originTris = []
    const tmpP0 = [0, 0, 0], tmpP1 = [0, 0, 0], tmpP2 = [0, 0, 0]
    const tmpN0 = [0, 1, 0], tmpN1 = [0, 1, 0], tmpN2 = [0, 1, 0]
    for (const node of srcDoc.getRoot().listNodes()) {
      const mesh = node.getMesh()
      if (!mesh || isSkippedNode(node.getName() || '')) continue
      const wm = node.getWorldMatrix()
      const { det, m: nm3 } = computeNormalMatrix3(wm)
      const flipWinding = det < 0
      const xfP = (v) => [
        wm[0] * v[0] + wm[4] * v[1] + wm[8] * v[2] + wm[12],
        wm[1] * v[0] + wm[5] * v[1] + wm[9] * v[2] + wm[13],
        wm[2] * v[0] + wm[6] * v[1] + wm[10] * v[2] + wm[14],
      ]
      const xfN = (v) => {
        const wx = nm3[0] * v[0] + nm3[1] * v[1] + nm3[2] * v[2]
        const wy = nm3[3] * v[0] + nm3[4] * v[1] + nm3[5] * v[2]
        const wz = nm3[6] * v[0] + nm3[7] * v[1] + nm3[8] * v[2]
        const l = Math.hypot(wx, wy, wz) || 1
        return [wx / l, wy / l, wz / l]
      }
      for (const prim of mesh.listPrimitives()) {
        if (prim.getMode() !== 4) continue
        const matName = prim.getMaterial()?.getName() || ''
        if (!originWheelMatSet.has(matName)) continue
        const posAcc = prim.getAttribute('POSITION')
        if (!posAcc) continue
        const normAcc = prim.getAttribute('NORMAL')
        const idxAcc = prim.getIndices()
        const slot = (job.rules && job.rules[matName]) || defaultClassify(matName)
        const count = idxAcc ? idxAcc.getCount() : posAcc.getCount()
        for (let i = 0; i + 2 < count; i += 3) {
          const i0 = idxAcc ? idxAcc.getScalar(i) : i
          const i1 = idxAcc ? idxAcc.getScalar(i + 1) : i + 1
          const i2 = idxAcc ? idxAcc.getScalar(i + 2) : i + 2
          posAcc.getElement(i0, tmpP0); posAcc.getElement(i1, tmpP1); posAcc.getElement(i2, tmpP2)
          let p0 = xfP(tmpP0), p1 = xfP(tmpP1), p2 = xfP(tmpP2)
          let n0, n1, n2
          if (normAcc) {
            normAcc.getElement(i0, tmpN0); normAcc.getElement(i1, tmpN1); normAcc.getElement(i2, tmpN2)
            n0 = xfN(tmpN0); n1 = xfN(tmpN1); n2 = xfN(tmpN2)
          } else {
            const ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2]
            const bx = p2[0] - p0[0], by = p2[1] - p0[1], bz = p2[2] - p0[2]
            const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx
            const l = Math.hypot(nx, ny, nz) || 1
            const s = flipWinding ? -1 : 1
            n0 = n1 = n2 = [(nx / l) * s, (ny / l) * s, (nz / l) * s]
          }
          if (flipWinding) {
            const tp = p1; p1 = p2; p2 = tp
            const tn = n1; n1 = n2; n2 = tn
          }
          originTris.push({ p0, p1, p2, n0, n1, n2, slot })
        }
      }
    }
    const faceSign = originWheelSpec.faceSign ?? 1
    for (const [, pos] of Object.entries(originWheelSpec.placements)) {
      const [tx, ty, tz] = pos
      const flip180 = (tx >= 0 && faceSign < 0) || (tx < 0 && faceSign > 0)
      const sx = flip180 ? -1 : 1
      const sz = flip180 ? -1 : 1
      const [rtx, , rtz] = rotPt(pos)
      const finalCorner = `${rtz < 0 ? 'f' : 'r'}${rtx < 0 ? 'l' : 'r'}`
      const placed = originTris.map((t) => ({
        p0: [t.p0[0] * sx + tx, t.p0[1] + ty, t.p0[2] * sz + tz],
        p1: [t.p1[0] * sx + tx, t.p1[1] + ty, t.p1[2] * sz + tz],
        p2: [t.p2[0] * sx + tx, t.p2[1] + ty, t.p2[2] * sz + tz],
        n0: [t.n0[0] * sx, t.n0[1], t.n0[2] * sz],
        n1: [t.n1[0] * sx, t.n1[1], t.n1[2] * sz],
        n2: [t.n2[0] * sx, t.n2[1], t.n2[2] * sz],
        slot: t.slot,
      }))
      stampedWheelRaw.push({ corner: `wheel_${finalCorner}`, tris: placed })
    }
  }

  // Compute exact rotated bounds EXCLUDING skipped floor/rug meshes, out-of-clip-box diorama props, and unplaced origin wheels so scale & yMin=0 are 100% true!
  const clip = job.rawClipBox || null
  const inRawClip = (x, y, z) =>
    !clip ||
    (x >= clip.min[0] && x <= clip.max[0] && y >= clip.min[1] && y <= clip.max[1] && z >= clip.min[2] && z <= clip.max[2])
  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  const tmpP = [0, 0, 0]
  const expandBounds = ([rx, ry, rz]) => {
    if (rx < min[0]) min[0] = rx; if (ry < min[1]) min[1] = ry; if (rz < min[2]) min[2] = rz
    if (rx > max[0]) max[0] = rx; if (ry > max[1]) max[1] = ry; if (rz > max[2]) max[2] = rz
  }
  for (const sDoc of allSrcDocs) {
    for (const node of sDoc.getRoot().listNodes()) {
      const mesh = node.getMesh()
      if (!mesh) continue
      if (isSkippedNode(node.getName() || '')) continue
      const wm = node.getWorldMatrix()
      for (const prim of mesh.listPrimitives()) {
        if (prim.getMode() !== 4) continue
        const mn = prim.getMaterial()?.getName() || ''
        if (isSkippedMat(mn)) continue
        if (originWheelMatSet && originWheelMatSet.has(mn)) continue
        const posAcc = prim.getAttribute('POSITION')
        if (!posAcc) continue
        for (let i = 0; i < posAcc.getCount(); i++) {
          posAcc.getElement(i, tmpP)
          const wx = wm[0] * tmpP[0] + wm[4] * tmpP[1] + wm[8] * tmpP[2] + wm[12]
          const wy = wm[1] * tmpP[0] + wm[5] * tmpP[1] + wm[9] * tmpP[2] + wm[13]
          const wz = wm[2] * tmpP[0] + wm[6] * tmpP[1] + wm[10] * tmpP[2] + wm[14]
          if (!inRawClip(wx, wy, wz)) continue
          expandBounds(rotPt([wx, wy, wz]))
        }
      }
    }
  }
  for (const sw of stampedWheelRaw) {
    for (const t of sw.tris) {
      expandBounds(rotPt(t.p0))
      expandBounds(rotPt(t.p1))
      expandBounds(rotPt(t.p2))
    }
  }
  const sizeZ = max[2] - min[2]
  const scale = sizeZ > 1e-6 ? job.targetLength / sizeZ : 1
  const cx = ((min[0] + max[0]) * 0.5) * scale
  const cz = ((min[2] + max[2]) * 0.5) * scale
  const minY = min[1] * scale

  const transformPos = (wm, x, y, z) => {
    const wx = wm[0] * x + wm[4] * y + wm[8] * z + wm[12]
    const wy = wm[1] * x + wm[5] * y + wm[9] * z + wm[13]
    const wz = wm[2] * x + wm[6] * y + wm[10] * z + wm[14]
    const [rx, ry, rz] = rotPt([wx, wy, wz])
    return [rx * scale - cx, ry * scale - minY, rz * scale - cz]
  }
  const transformNorm = (nm3, nx, ny, nz) => {
    const wx = nm3[0] * nx + nm3[1] * ny + nm3[2] * nz
    const wy = nm3[3] * nx + nm3[4] * ny + nm3[5] * nz
    const wz = nm3[6] * nx + nm3[7] * ny + nm3[8] * nz
    const [rx, ry, rz] = rotNorm([wx, wy, wz])
    const len = Math.hypot(rx, ry, rz)
    return len > 1e-8 ? [rx / len, ry / len, rz / len] : [0, 1, 0]
  }

  const nodeTag = (node) => {
    let cur = node
    let isWheel = false
    let isCaliper = false
    while (cur) {
      const nm = cur.getName() || ''
      if (/caliper|calliper/i.test(nm)) isCaliper = true
      else if (/(?:wheel|tire|tyre|rim|steer|spin)/i.test(nm) && !/steering/i.test(nm)) isWheel = true
      cur = cur.getParentNode()
    }
    return { isWheel, isCaliper }
  }

  const WHEEL_SLOTS = new Set(['tire', 'rim', 'brake_disc'])
  const halfLen = job.targetLength * 0.5

  // PASS 1: Extract all normalized, winding-fixed triangles into flat list so we can discover exact 4 wheel hubs!
  const allTris = []
  for (const sDoc of allSrcDocs) {
    for (const node of sDoc.getRoot().listNodes()) {
      const mesh = node.getMesh()
      if (!mesh) continue
      const nodeName = node.getName() || ''
      if (isSkippedNode(nodeName)) continue
      const wm = node.getWorldMatrix()
      const { det, m: nm3 } = computeNormalMatrix3(wm)
      const flipWinding = det < 0
      const { isWheel: nodeIsWheel, isCaliper: nodeIsCaliper } = nodeTag(node)

      for (const prim of mesh.listPrimitives()) {
        if (prim.getMode() !== 4) continue
        const posAcc = prim.getAttribute('POSITION')
        if (!posAcc) continue
        const normAcc = prim.getAttribute('NORMAL')
        const idxAcc = prim.getIndices()
        const matName = prim.getMaterial()?.getName() || ''
        if (isSkippedMat(matName)) continue
        if (originWheelMatSet && originWheelMatSet.has(matName)) continue
        let slot = (job.rules && job.rules[matName]) || defaultClassify(matName)
        if (job.nodeRules) {
          for (const nr of job.nodeRules) {
            if (nr.match.test(nodeName)) {
              slot = nr.slot
              break
            }
          }
        }
        if (job.dropDeepInteriorOnHeavy && (slot === 'interior' || /Momo|Gauge|Plastic_int|Int_glossy|Leather_BK|Internals/i.test(matName))) {
          continue
        }

        const count = idxAcc ? idxAcc.getCount() : posAcc.getCount()
        const v0 = [0, 0, 0], v1 = [0, 0, 0], v2 = [0, 0, 0]
        const nv0 = [0, 1, 0], nv1 = [0, 1, 0], nv2 = [0, 1, 0]

        for (let i = 0; i + 2 < count; i += 3) {
          const i0 = idxAcc ? idxAcc.getScalar(i) : i
          const i1 = idxAcc ? idxAcc.getScalar(i + 1) : i + 1
          const i2 = idxAcc ? idxAcc.getScalar(i + 2) : i + 2

          posAcc.getElement(i0, v0)
          posAcc.getElement(i1, v1)
          posAcc.getElement(i2, v2)
          if (clip) {
            const c0x = wm[0] * v0[0] + wm[4] * v0[1] + wm[8] * v0[2] + wm[12]
            const c0y = wm[1] * v0[0] + wm[5] * v0[1] + wm[9] * v0[2] + wm[13]
            const c0z = wm[2] * v0[0] + wm[6] * v0[1] + wm[10] * v0[2] + wm[14]
            const c1x = wm[0] * v1[0] + wm[4] * v1[1] + wm[8] * v1[2] + wm[12]
            const c1y = wm[1] * v1[0] + wm[5] * v1[1] + wm[9] * v1[2] + wm[13]
            const c1z = wm[2] * v1[0] + wm[6] * v1[1] + wm[10] * v1[2] + wm[14]
            const c2x = wm[0] * v2[0] + wm[4] * v2[1] + wm[8] * v2[2] + wm[12]
            const c2y = wm[1] * v2[0] + wm[5] * v2[1] + wm[9] * v2[2] + wm[13]
            const c2z = wm[2] * v2[0] + wm[6] * v2[1] + wm[10] * v2[2] + wm[14]
            if (!inRawClip(c0x, c0y, c0z) || !inRawClip(c1x, c1y, c1z) || !inRawClip(c2x, c2y, c2z)) continue
          }
          let p0 = transformPos(wm, v0[0], v0[1], v0[2])
          let p1 = transformPos(wm, v1[0], v1[1], v1[2])
          let p2 = transformPos(wm, v2[0], v2[1], v2[2])

          let n0, n1, n2
          if (normAcc) {
            normAcc.getElement(i0, nv0)
            normAcc.getElement(i1, nv1)
            normAcc.getElement(i2, nv2)
            n0 = transformNorm(nm3, nv0[0], nv0[1], nv0[2])
            n1 = transformNorm(nm3, nv1[0], nv1[1], nv1[2])
            n2 = transformNorm(nm3, nv2[0], nv2[1], nv2[2])
          } else {
            const ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2]
            const bx = p2[0] - p0[0], by = p2[1] - p0[1], bz = p2[2] - p0[2]
            const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx
            const l = Math.hypot(nx, ny, nz) || 1
            const s = flipWinding ? -1 : 1
            n0 = n1 = n2 = [(nx / l) * s, (ny / l) * s, (nz / l) * s]
          }

          if (flipWinding) {
            const tp = p1; p1 = p2; p2 = tp
            const tn = n1; n1 = n2; n2 = tn
          }

          // Ensure geometric winding agrees with outward artist normals (eliminates flipped double-sided faces!)
          const ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2]
          const bx = p2[0] - p0[0], by = p2[1] - p0[1], bz = p2[2] - p0[2]
          const fnx = ay * bz - az * by, fny = az * bx - ax * bz, fnz = ax * by - ay * bx
          const fl = Math.hypot(fnx, fny, fnz)
          if (fl < 1e-10) continue
          const anx = n0[0] + n1[0] + n2[0], any = n0[1] + n1[1] + n2[1], anz = n0[2] + n1[2] + n2[2]
          if (fnx * anx + fny * any + fnz * anz < -0.25 * fl * Math.hypot(anx, any, anz)) {
            const tp = p1; p1 = p2; p2 = tp
            const tn = n1; n1 = n2; n2 = tn
          }

          const triCx = (p0[0] + p1[0] + p2[0]) / 3
          const triCy = (p0[1] + p1[1] + p2[1]) / 3
          const triCz = (p0[2] + p1[2] + p2[2]) / 3

          let triSlot = slot
          if (job.splitLightsByZ && job.splitLightsByZ.includes(slot)) {
            triSlot = triCz > 0 ? 'light_tail' : 'light_head'
          }
          if (job.boxSlotRules) {
            for (const br of job.boxSlotRules) {
              if (
                triCx >= br.min[0] && triCx <= br.max[0] &&
                triCy >= br.min[1] && triCy <= br.max[1] &&
                triCz >= br.min[2] && triCz <= br.max[2] &&
                (!br.fromSlots || br.fromSlots.includes(triSlot))
              ) {
                triSlot = br.slot
                break
              }
            }
          }

          if (job.reclassifyTri) {
            const nextSlot = job.reclassifyTri(triSlot, matName, triCx, triCy, triCz, fnx / fl, fny / fl, fnz / fl, nodeName)
            if (nextSlot === null) continue
            if (nextSlot) triSlot = nextSlot
          }

          allTris.push({ p0, p1, p2, n0, n1, n2, cx: triCx, cy: triCy, cz: triCz, slot: triSlot, nodeIsWheel, nodeIsCaliper })
        }
      }
    }
  }

  // Optional synthetic opaque interior/bulkhead boxes (e.g. prevents hollow-cabin taillight bleed-through)
  if (job.extraBoxes) {
    const pushQuad = (a, b, c, d, n, slot) => {
      const addT = (p0, p1, p2) => allTris.push({
        p0, p1, p2, n0: n, n1: n, n2: n,
        cx: (p0[0] + p1[0] + p2[0]) / 3, cy: (p0[1] + p1[1] + p2[1]) / 3, cz: (p0[2] + p1[2] + p2[2]) / 3,
        slot, nodeIsWheel: false, nodeIsCaliper: false,
      })
      addT(a, b, c); addT(a, c, d)
    }
    for (const bx of job.extraBoxes) {
      const [x0, y0, z0] = bx.min, [x1, y1, z1] = bx.max, sl = bx.slot || 'interior'
      pushQuad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], sl)
      pushQuad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], sl)
      pushQuad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], sl)
      pushQuad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], sl)
      pushQuad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], sl)
      pushQuad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], sl)
    }
  }

  // PASS 2: Discover exact 4 ground-contact tire hubs (fl, fr, rl, rr) resistant to stray wipers/mirrors/exhausts!
  const QUADS = ['fl', 'fr', 'rl', 'rr']
  const quadOf = (x, z) => `${z < 0 ? 'f' : 'r'}${x < 0 ? 'l' : 'r'}`
  const median = (arr) => {
    if (!arr.length) return 0
    const s = [...arr].sort((a, b) => a - b)
    return s[Math.floor(s.length / 2)]
  }

  const maxWheelD = job.maxWheelDiameter ?? 0.96
  const quadTireTris = { fl: [], fr: [], rl: [], rr: [] }
  const quadFallbackTris = { fl: [], fr: [], rl: [], rr: [] }
  for (const t of allTris) {
    if (Math.abs(t.cx) < 0.24 || Math.abs(t.cz) < halfLen * 0.22 || t.cy > maxWheelD + 0.04) continue
    const q = quadOf(t.cx, t.cz)
    if (job.splitTireFromRimRatio) {
      if (t.slot === 'rim' || t.slot === 'tire') quadTireTris[q].push(t)
    } else {
      if (t.slot === 'tire') quadTireTris[q].push(t)
      else if (t.nodeIsWheel && t.slot === 'rim') quadFallbackTris[q].push(t)
    }
  }

  const hubs = {}
  for (const q of QUADS) {
    const src = quadTireTris[q].length >= 20 ? quadTireTris[q] : quadFallbackTris[q]
    if (src.length < 6) continue
    let yFloor = Infinity
    for (const t of src) {
      const m = Math.min(t.p0[1], t.p1[1], t.p2[1])
      if (m < yFloor) yFloor = m
    }
    // Ground-contact tread band (strictly rejects elevated wipers, mirrors, steering wheels, exhausts!)
    const tread = src.filter((t) => t.cy <= yFloor + 0.16)
    const core = tread.length >= 4 ? tread : src
    const hx0 = median(core.map((t) => t.cx))
    const hz0 = median(core.map((t) => t.cz))

    // Gather tire triangles within 0.56m horizontally of tread core and y <= yFloor + maxWheelD
    const cluster = src.filter((t) => Math.hypot(t.cx - hx0, t.cz - hz0) <= Math.max(0.50, maxWheelD * 0.56) && t.cy <= yFloor + maxWheelD)
    let mnX = Infinity, mxX = -Infinity, mnY = Infinity, mxY = -Infinity, mnZ = Infinity, mxZ = -Infinity
    for (const t of cluster) {
      for (const p of [t.p0, t.p1, t.p2]) {
        if (p[0] < mnX) mnX = p[0]; if (p[0] > mxX) mxX = p[0]
        if (p[1] < mnY) mnY = p[1]; if (p[1] > mxY) mxY = p[1]
        if (p[2] < mnZ) mnZ = p[2]; if (p[2] > mxZ) mxZ = p[2]
      }
    }
    const D = Math.min(maxWheelD, Math.max(0.42, mxY - mnY))
    hubs[q] = { cx: (mnX + mxX) * 0.5, cy: mnY + D * 0.5, cz: (mnZ + mxZ) * 0.5, minY: mnY, D, R: D * 0.5, src }
  }

  // Cross-check outer tire diameters across all 4 corners: no real car has one wheel >16% taller than another!
  const validDs = QUADS.map((q) => hubs[q]?.D).filter((d) => d && d >= 0.42 && d <= maxWheelD)
  if (validDs.length >= 2) {
    const refD = Math.min(...validDs)
    for (const q of QUADS) {
      const h = hubs[q]
      if (!h || h.D <= refD * 1.16) continue
      const capped = h.src.filter((t) => Math.hypot(t.cx - h.cx, t.cz - h.cz) <= refD * 0.62 && t.cy <= h.minY + refD * 1.12)
      if (capped.length >= 6) {
        let mnX = Infinity, mxX = -Infinity, mnY = Infinity, mxY = -Infinity, mnZ = Infinity, mxZ = -Infinity
        for (const t of capped) {
          for (const p of [t.p0, t.p1, t.p2]) {
            if (p[0] < mnX) mnX = p[0]; if (p[0] > mxX) mxX = p[0]
            if (p[1] < mnY) mnY = p[1]; if (p[1] > mxY) mxY = p[1]
            if (p[2] < mnZ) mnZ = p[2]; if (p[2] > mxZ) mxZ = p[2]
          }
        }
        const D = Math.min(refD * 1.14, Math.max(0.42, mxY - mnY))
        hubs[q] = { cx: (mnX + mxX) * 0.5, cy: mnY + D * 0.5, cz: (mnZ + mxZ) * 0.5, minY: mnY, D, R: D * 0.5, src: h.src }
      }
    }
  }

  // Optional manual wheel hubs (in normalized -Z forward meters) for single-material meshes where tires aren't separate slots
  if (job.manualWheelHubs) {
    for (const q of QUADS) {
      const mh = job.manualWheelHubs[q]
      if (!mh) continue
      const R = mh.R
      hubs[q] = { cx: mh.x, cy: mh.y ?? R, cz: mh.z, minY: (mh.y ?? R) - R, D: R * 2, R, src: [] }
    }
  }

  // PASS 3: Strict tight-sphere routing into body_shell, wheel_{fl,fr,rl,rr}, and caliper_{fl,fr,rl,rr}
  const buckets = new Map()
  const addTriToBucket = (group, slot, p0, p1, p2, n0, n1, n2) => {
    const key = `${group}|${slot}`
    let b = buckets.get(key)
    if (!b) {
      b = { group, slot, pos: [], norm: [] }
      buckets.set(key, b)
    }
    b.pos.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2])
    b.norm.push(n0[0], n0[1], n0[2], n1[0], n1[1], n1[2], n2[0], n2[1], n2[2])
  }

  for (const t of allTris) {
    let group = 'body_shell'
    const q = quadOf(t.cx, t.cz)
    const hub = hubs[q]
    if (hub) {
      const dC = Math.hypot(t.cx - hub.cx, t.cy - hub.cy, t.cz - hub.cz)
      const maxVertD = Math.max(
        Math.hypot(t.p0[0] - hub.cx, t.p0[1] - hub.cy, t.p0[2] - hub.cz),
        Math.hypot(t.p1[0] - hub.cx, t.p1[1] - hub.cy, t.p1[2] - hub.cz),
        Math.hypot(t.p2[0] - hub.cx, t.p2[1] - hub.cy, t.p2[2] - hub.cz),
      )
      const maxVertY = Math.max(t.p0[1], t.p1[1], t.p2[1])
      const maxR2D = Math.max(
        Math.hypot(t.p0[1] - hub.cy, t.p0[2] - hub.cz),
        Math.hypot(t.p1[1] - hub.cy, t.p1[2] - hub.cz),
        Math.hypot(t.p2[1] - hub.cy, t.p2[2] - hub.cz),
      )
      const r2dLimit = job.wheelMaxR2D ?? (hub.R * 1.07)
      const inWheelSphere =
        dC <= hub.R * 1.12 &&
        maxVertD <= hub.R * 1.22 &&
        maxR2D <= r2dLimit &&
        maxVertY <= hub.minY + hub.D + 0.035

      if (job.manualWheelHubs && dC <= hub.R * (job.manualWheelPurgeScale ?? 1.06) && maxVertY <= hub.minY + hub.D * 1.03 && Math.abs(t.cx - hub.cx) <= (job.manualWheelPurgeHalfW ?? 0.22)) {
        // Purge raw merged wheel geometry inside the manual wheel cylinder so forgeSpokedWheels replaces it cleanly!
        group = `wheel_${q}`
      } else if ((t.nodeIsCaliper || t.slot === 'caliper') && dC <= hub.R * 0.88 && maxVertD <= hub.R * 0.96) {
        group = `caliper_${q}`
      } else if (
        inWheelSphere &&
        ((t.nodeIsWheel && (WHEEL_SLOTS.has(t.slot) || t.slot === 'trim' || t.slot === 'chrome')) ||
          (job.splitWheelsBySlot && WHEEL_SLOTS.has(t.slot)))
      ) {
        group = `wheel_${q}`
      }
    }
    // Remap non-wheel 'rubber'/'rim' materials that stayed on body_shell cleanly (e.g. Integra wipers, EK9 muffler, Crown Vic trim)
    let finalSlot = t.slot
    if (group === 'body_shell') {
      if (job.bodyShellRemap && job.bodyShellRemap[finalSlot]) {
        finalSlot = job.bodyShellRemap[finalSlot]
      } else if (finalSlot === 'tire') finalSlot = 'trim'
      else if (finalSlot === 'rim' && (job.id === 'civic_ek9' || job.id === 'ferrari_458')) finalSlot = 'trim'
      else if (finalSlot === 'caliper' && job.id === 'ferrari_458') finalSlot = 'light_amber'
    }
    addTriToBucket(group, finalSlot, t.p0, t.p1, t.p2, t.n0, t.n1, t.n2)
  }

  // Inject explicitly stamped template/origin wheels directly into their normalized wheel_{fl,fr,rl,rr} buckets!
  const normPt = (p) => {
    const [rx, ry, rz] = rotPt(p)
    return [rx * scale - cx, ry * scale - minY, rz * scale - cz]
  }
  const normN = (n) => {
    const [rx, ry, rz] = rotNorm(n)
    const l = Math.hypot(rx, ry, rz) || 1
    return [rx / l, ry / l, rz / l]
  }
  for (const sw of stampedWheelRaw) {
    for (const t of sw.tris) {
      addTriToBucket(sw.corner, t.slot, normPt(t.p0), normPt(t.p1), normPt(t.p2), normN(t.n0), normN(t.n1), normN(t.n2))
    }
  }

  // Optional geometric tire/rim separation for single-material wheel models (e.g. Supra A80, Crown Vic, 918, Carry Kei)
  const tireSplitRatio = job.splitTireFromRimRatio ?? job.wheelTemplates?.splitTireFromRimRatio
  if (tireSplitRatio) {
    const ratio = tireSplitRatio
    for (const corner of ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr']) {
      const key = `${corner}|rim`
      const b = buckets.get(key)
      if (!b || b.pos.length < 9) continue
      let minY = 1e9, maxY = -1e9, minZ = 1e9, maxZ = -1e9
      for (let i = 0; i < b.pos.length; i += 3) {
        const y = b.pos[i + 1], z = b.pos[i + 2]
        if (y < minY) minY = y; if (y > maxY) maxY = y
        if (z < minZ) minZ = z; if (z > maxZ) maxZ = z
      }
      const cy = (minY + maxY) * 0.5, cz = (minZ + maxZ) * 0.5
      const rad = Math.max(maxY - minY, maxZ - minZ) * 0.5
      const rThresh = rad * ratio
      const tireB = { group: corner, slot: 'tire', pos: [], norm: [] }
      const rimB = { group: corner, slot: 'rim', pos: [], norm: [] }
      for (let i = 0; i < b.pos.length; i += 9) {
        const ty = (b.pos[i + 1] + b.pos[i + 4] + b.pos[i + 7]) / 3
        const tz = (b.pos[i + 2] + b.pos[i + 5] + b.pos[i + 8]) / 3
        const dst = Math.hypot(ty - cy, tz - cz) > rThresh ? tireB : rimB
        for (let k = 0; k < 9; k++) {
          dst.pos.push(b.pos[i + k])
          dst.norm.push(b.norm[i + k])
        }
      }
      buckets.delete(key)
      if (tireB.pos.length) buckets.set(`${corner}|tire`, tireB)
      if (rimB.pos.length) buckets.set(`${corner}|rim`, rimB)
    }
  }

  // Optional: replace flat/alpha-disc/low-poly raw wheels with real 3D spoked CC0 alloy wheels + rotors + calipers
  // anchored cleanly at the exact discovered ground-contact axle hubs!
  if (job.forgeSpokedWheels && hubs.fl && hubs.fr && hubs.rl && hubs.rr) {
    for (const k of [...buckets.keys()]) {
      if (/^(wheel|caliper)_/.test(k)) buckets.delete(k)
    }
    const fz = (hubs.fl.cz + hubs.fr.cz) * 0.5
    const rz = (hubs.rl.cz + hubs.rr.cz) * 0.5
    const trackF = Math.abs(hubs.fr.cx - hubs.fl.cx)
    const trackR = Math.abs(hubs.rr.cx - hubs.rl.cx)
    const track = job.forgeSpokedWheels.track ?? ((trackF + trackR) * 0.5)
    const tireR = job.forgeSpokedWheels.tireRadius ?? ((hubs.fl.R + hubs.fr.R + hubs.rl.R + hubs.rr.R) * 0.25)
    const wNodes = buildWheelNodes(
      { wheelbase: rz - fz, track, tireRadius: tireR, frontAxleZ: fz, rearAxleZ: rz },
      job.forgeSpokedWheels,
    )
    for (const wn of wNodes) {
      const [tx, ty, tz] = wn.translation
      for (const part of wn.parts.values()) {
        const c = part.compile()
        if (!c) continue
        const pos = c.positions, norm = c.normals, idx = c.indices
        for (let i = 0; i + 2 < idx.length; i += 3) {
          const i0 = idx[i] * 3, i1 = idx[i + 1] * 3, i2 = idx[i + 2] * 3
          addTriToBucket(
            wn.name,
            c.material,
            [pos[i0] + tx, pos[i0 + 1] + ty, pos[i0 + 2] + tz],
            [pos[i1] + tx, pos[i1 + 1] + ty, pos[i1 + 2] + tz],
            [pos[i2] + tx, pos[i2 + 1] + ty, pos[i2 + 2] + tz],
            [norm[i0], norm[i0 + 1], norm[i0 + 2]],
            [norm[i1], norm[i1 + 1], norm[i1 + 2]],
            [norm[i2], norm[i2 + 1], norm[i2 + 2]],
          )
        }
      }
    }
  }

  // PASS 4: Auto-straighten any pre-steered FRONT wheels ONLY (e.g. Suzuki Carry ~35°, Datsun 280Z ~25°, Porsche 930 ~19°)
  // so every front wheel sits at exact 0.0° straight-ahead and rolls cleanly around +X with ZERO wobble!
  for (const q of ['fl', 'fr']) {
    const wGroup = `wheel_${q}`
    const hub = hubs[q]
    if (!hub) continue
    const tireB = buckets.get(`${wGroup}|tire`)
    const sampleBuckets = tireB && tireB.pos.length >= 60 ? [tireB] : [...buckets.values()].filter((b) => b.group === wGroup)
    if (!sampleBuckets.length) continue
    const pts = []
    for (const sb of sampleBuckets) {
      const step = Math.max(3, Math.floor(sb.pos.length / 1800) * 3)
      for (let i = 0; i < sb.pos.length; i += step) {
        pts.push([sb.pos[i] - hub.cx, sb.pos[i + 2] - hub.cz])
      }
    }
    if (pts.length < 12) continue
    const widthAt = (deg) => {
      const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r)
      let mnX = Infinity, mxX = -Infinity
      for (let i = 0; i < pts.length; i++) {
        const rx = pts[i][0] * c + pts[i][1] * s
        if (rx < mnX) mnX = rx
        if (rx > mxX) mxX = rx
      }
      return mxX - mnX
    }
    const origW = widthAt(0)
    let bestDeg = 0, bestW = origW
    for (let deg = -48; deg <= 48; deg += 0.5) {
      const w = widthAt(deg)
      if (w < bestW) { bestW = w; bestDeg = deg }
    }
    if (Math.abs(bestDeg) > 2.5 && bestW < origW * 0.92) {
      const r = (bestDeg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r)
      for (const b of buckets.values()) {
        if (b.group !== wGroup && b.group !== `caliper_${q}`) continue
        for (let i = 0; i < b.pos.length; i += 3) {
          const dx = b.pos[i] - hub.cx, dz = b.pos[i + 2] - hub.cz
          b.pos[i] = hub.cx + dx * c + dz * s
          b.pos[i + 2] = hub.cz - dx * s + dz * c
          const nx = b.norm[i], nz = b.norm[i + 2]
          b.norm[i] = nx * c + nz * s
          b.norm[i + 2] = -nx * s + nz * c
        }
      }
      console.log(`  [STRAIGHTEN] ${job.id} ${wGroup}: un-steered ${bestDeg.toFixed(1)}° (w: ${origW.toFixed(2)}m -> ${bestW.toFixed(2)}m)`)
    }
  }

  // Construct fresh super-clean Document with exact canonical materials, crease-clean normals & indexed vertices
  const outDoc = new Document()
  const buf = outDoc.createBuffer()
  const outScene = outDoc.createScene('CarScene')
  const rootNode = outDoc.createNode('car_root')
  outScene.addChild(rootNode)

  const matCache = new Map()
  const getMat = (slot) => {
    if (matCache.has(slot)) return matCache.get(slot)
    const spec = SLOT_PBR[slot] || SLOT_PBR.trim
    const m = outDoc.createMaterial(slot)
      .setBaseColorFactor(spec.color)
      .setMetallicFactor(spec.met)
      .setRoughnessFactor(spec.rgh)
    if (spec.emissive) m.setEmissiveFactor(spec.emissive)
    if (spec.alpha) m.setAlphaMode(spec.alpha)
    matCache.set(slot, m)
    return m
  }

  const byGroup = new Map()
  for (const b of buckets.values()) {
    if (b.pos.length < 9) continue
    let list = byGroup.get(b.group)
    if (!list) { list = []; byGroup.set(b.group, list) }
    list.push(b)
  }

  for (const [groupName, list] of byGroup.entries()) {
    const mesh = outDoc.createMesh(groupName)
    for (const b of list) {
      let rawNorm = new Float32Array(b.norm)
      const rawPos = new Float32Array(b.pos)

      // Check paint/glass/chrome for broken artist smoothing across hard creases (>8% >45° corner spread)
      // and reconstruct crisp 42° area-weighted crease-angle normals when needed!
      if (b.slot === 'paint' || b.slot === 'paint_secondary') {
        const triN = Math.floor(rawPos.length / 9)
        let sharp = 0
        for (let i = 0; i < rawNorm.length; i += 9) {
          const d01 = rawNorm[i] * rawNorm[i + 3] + rawNorm[i + 1] * rawNorm[i + 4] + rawNorm[i + 2] * rawNorm[i + 5]
          const d12 = rawNorm[i + 3] * rawNorm[i + 6] + rawNorm[i + 4] * rawNorm[i + 7] + rawNorm[i + 5] * rawNorm[i + 8]
          const d20 = rawNorm[i + 6] * rawNorm[i] + rawNorm[i + 7] * rawNorm[i + 1] + rawNorm[i + 8] * rawNorm[i + 2]
          if (Math.min(d01, d12, d20) < 0.72) sharp++
        }
        if (triN > 0 && sharp / triN > 0.08) {
          rawNorm = recomputeCreaseNormals(rawPos, job.paintCreaseDeg ?? 42)
        }
      }

      const addBoxUv = b.slot === 'carbon'
      const { posArr, normArr, uvArr, idxArr } = indexByPosNorm(rawPos, rawNorm, addBoxUv)
      const prim = outDoc.createPrimitive()
        .setAttribute('POSITION', outDoc.createAccessor().setType('VEC3').setArray(posArr).setBuffer(buf))
        .setAttribute('NORMAL', outDoc.createAccessor().setType('VEC3').setArray(normArr).setBuffer(buf))
        .setIndices(outDoc.createAccessor().setType('SCALAR').setArray(idxArr).setBuffer(buf))
        .setMaterial(getMat(b.slot))
      if (uvArr) {
        prim.setAttribute('TEXCOORD_0', outDoc.createAccessor().setType('VEC2').setArray(uvArr).setBuffer(buf))
      }
      mesh.addPrimitive(prim)
    }
    const n = outDoc.createNode(groupName).setMesh(mesh)
    rootNode.addChild(n)
  }

  return outDoc
}

export function countTris(doc) {
  let tris = 0
  for (const m of doc.getRoot().listMeshes()) {
    for (const p of m.listPrimitives()) {
      const idx = p.getIndices()
      tris += idx ? idx.getCount() / 3 : (p.getAttribute('POSITION')?.getCount() || 0) / 3
    }
  }
  return Math.round(tris)
}

// Create a shared NodeIO configured with Meshopt + Draco decoders/encoders for batch car forging
export async function createForgeIO() {
  return new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({
      'meshopt.decoder': MeshoptDecoder,
      'meshopt.encoder': MeshoptEncoder,
      'draco3d.decoder': await draco3d.createDecoderModule(),
    })
}

// Compress a raw in-memory GLB buffer (e.g. from packGlb() for cockpits or CAD-Forge exteriors) with Meshopt
export async function writeCompressedGlb(outPath, rawGlbBuf, io, keepAttributes = false, normBits = 10) {
  mkdirSync(join(outPath, '..'), { recursive: true })
  const doc = await io.readBinary(new Uint8Array(rawGlbBuf))
  await doc.transform(
    dedup(),
    prune({ keepAttributes }),
    quantize({ quantizePosition: 14, quantizeNormal: normBits, quantizeTexcoord: 12 }),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
  )
  await io.write(outPath, doc)
  return +(statSync(outPath).size / 1024).toFixed(1)
}

// Process a single raw CC-BY/CC0 car job into public/models/cars/<id>/exterior.glb
export async function processCarJob(job, io) {
  const dir = join(RAW_ROOT, job.rawDir)
  const inputFile =
    job.inputFile ||
    (existsSync(join(dir, 'model.glb'))
      ? 'model.glb'
      : existsSync(join(dir, 'body.glb'))
        ? 'body.glb'
        : existsSync(join(dir, 'body.lod1.glb'))
          ? 'body.lod1.glb'
          : 'scene.gltf')
  const input = join(dir, inputFile)
  if (!existsSync(input)) {
    console.error(`MISSING: ${input}`)
    return null
  }

  const srcDoc = await io.read(input)
  const extraDocs = []
  for (const ef of job.extraFiles || []) {
    const ep = join(dir, ef)
    if (existsSync(ep)) extraDocs.push(await io.read(ep))
  }
  let wheelTemplateDocs = null
  if (job.wheelTemplates) {
    const frontPath = join(dir, job.wheelTemplates.frontFile)
    const rearPath = job.wheelTemplates.rearFile ? join(dir, job.wheelTemplates.rearFile) : null
    wheelTemplateDocs = {
      frontDoc: existsSync(frontPath) ? await io.read(frontPath) : null,
      rearDoc: rearPath && existsSync(rearPath) ? await io.read(rearPath) : null,
    }
  }

  const rawTris = countTris(srcDoc) + extraDocs.reduce((a, d) => a + countTris(d), 0)
  const outDoc = buildCleanNormalizedDoc(srcDoc, job, extraDocs, wheelTemplateDocs)

  // Deduplicate & prune cleanly WITHOUT blind `weld()` so panel crease normals NEVER smear!
  await outDoc.transform(dedup(), prune({ keepAttributes: true }))

  // Protect `paint`, `paint_secondary`, and `glass` from destructive decimation across ALL cars!
  // For heavy non-paint clutter (tires, rims, trim, chrome, undercarriage), strip NORMAL before
  // welding/simplifying so disconnected facets collapse cleanly to budget, then restore crisp crease normals!
  const simplifyProtected = async (doc, targetTris, err, paintCapOverride = null) => {
    const isRetry = paintCapOverride !== null
    const buf = doc.getRoot().listBuffers()[0]
    const saved = []
    let paintTris = 0
    const glassLimit = isRetry ? 4000 : 10000
    const lightLimit = isRetry ? 2500 : 8000
    const rimLimit = isRetry ? 1500 : 3200
    for (const m of doc.getRoot().listMeshes()) {
      const isWheelMesh = /^wheel_/.test(m.getName())
      for (const p of [...m.listPrimitives()]) {
        const nm = p.getMaterial()?.getName() || ''
        const pTris = (p.getIndices()?.getCount() || 0) / 3
        // Protect paint, paint_secondary, glass (<=glassLimit), light_tail/light_head lenses (<=lightLimit),
        // and normal-density wheel rims (<=rimLimit tris/wheel); ultra-dense primitives simplify cleanly so files stay <600 KB!
        if (
          nm === 'paint' ||
          nm === 'paint_secondary' ||
          (nm === 'glass' && pTris <= glassLimit) ||
          ((nm === 'light_tail' || nm === 'light_head') && pTris <= lightLimit) ||
          (isWheelMesh && nm === 'rim' && pTris <= rimLimit) ||
          (isWheelMesh && nm === 'tire' && pTris <= 1600) ||
          (isWheelMesh && nm === 'brake_disc' && pTris <= 800)
        ) {
          m.removePrimitive(p)
          saved.push([m, p, nm])
          if (nm === 'paint' || nm === 'paint_secondary') paintTris += pTris
        }
      }
    }

    const restTris = countTris(doc)
    const restBudget = Math.max(4500, targetTris - Math.min(paintTris, job.maxPaintTris ?? 22000))
    if (restTris > restBudget) {
      const restPrims = []
      for (const m of doc.getRoot().listMeshes()) {
        for (const p of m.listPrimitives()) {
          const nm = p.getMaterial()?.getName() || ''
          p.setAttribute('NORMAL', null)
          restPrims.push([p, nm])
        }
      }
      const ratio = Math.max(job.minRestRatio ?? 0.05, restBudget / restTris)
      await doc.transform(
        weld(),
        simplify({ simplifier: MeshoptSimplifier, ratio, error: Math.max(err, job.restError ?? 0.025), lockBorder: false }),
      )
      for (const [p, nm] of restPrims) {
        recomputePrimitiveCreaseNormals(doc, p, buf, nm === 'tire' || nm === 'rim' ? 50 : 42)
        if (nm === 'carbon') {
          const pos = p.getAttribute('POSITION'), norm = p.getAttribute('NORMAL')
          if (pos && norm) {
            const uvArr = new Float32Array(pos.getCount() * 2)
            const tp = [0, 0, 0], tn = [0, 1, 0]
            const wrap = (v) => v - Math.floor(v)
            for (let i = 0; i < pos.getCount(); i++) {
              pos.getElement(i, tp); norm.getElement(i, tn)
              const ax = Math.abs(tn[0]), ay = Math.abs(tn[1]), az = Math.abs(tn[2])
              uvArr[i * 2] = wrap(ay >= ax && ay >= az ? tp[0] : ax >= ay && ax >= az ? tp[2] : tp[0])
              uvArr[i * 2 + 1] = wrap(ay >= ax && ay >= az ? tp[2] : tp[1])
            }
            p.setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(uvArr).setBuffer(buf))
          }
        }
      }
    }

    const maxPaint = paintCapOverride ?? (job.maxPaintTris ?? 28000)
    for (const [m, p, nm] of saved) {
      m.addPrimitive(p)
      if (nm === 'paint' || (isRetry && nm === 'paint_secondary')) {
        const cap = nm === 'paint_secondary' ? Math.round(maxPaint * 0.6) : maxPaint
        const pTris = (p.getIndices()?.getCount() || 0) / 3
        if (pTris > cap) {
          const others = m.listPrimitives().filter((x) => x !== p)
          for (const o of others) m.removePrimitive(o)
          const otherMeshes = doc.getRoot().listMeshes().filter((x) => x !== m)
          const otherNodes = []
          for (const n of doc.getRoot().listNodes()) {
            if (otherMeshes.includes(n.getMesh())) { otherNodes.push([n, n.getMesh()]); n.setMesh(null) }
          }
          p.setAttribute('NORMAL', null)
          const pRatio = Math.max(job.minPaintRatio ?? 0.20, cap / pTris)
          await doc.transform(
            weld(),
            simplify({ simplifier: MeshoptSimplifier, ratio: pRatio, error: job.paintError ?? 0.008, lockBorder: false }),
          )
          recomputePrimitiveCreaseNormals(doc, p, buf, job.paintCreaseDeg ?? 42)
          for (const [n, om] of otherNodes) n.setMesh(om)
          for (const o of others) m.addPrimitive(o)
        }
      }
    }
    await doc.transform(prune({ keepAttributes: true }))
  }

  let curTris = countTris(outDoc)
  const targetTris = job.targetTris ?? 34000
  if (curTris > targetTris || (job.maxPaintTris && curTris > job.maxPaintTris)) {
    await simplifyProtected(outDoc, targetTris, 0.015)
    curTris = countTris(outDoc)
  }

  await outDoc.transform(
    quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12 }),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
  )

  const outDir = join(OUT_ROOT, job.id)
  mkdirSync(outDir, { recursive: true })
  const outPath = join(outDir, 'exterior.glb')
  await io.write(outPath, outDoc)
  let kb = +(statSync(outPath).size / 1024).toFixed(1)

  const maxKB = job.maxExteriorKB ?? 485
  if (kb > maxKB) {
    const retryDoc = buildCleanNormalizedDoc(srcDoc, job, extraDocs, wheelTemplateDocs)
    await retryDoc.transform(dedup(), prune({ keepAttributes: true }))
    const tightTarget = Math.max(12000, Math.round(curTris * (350 / kb)))
    const tightPaint = Math.max(10000, Math.min(job.maxPaintTris ?? 24000, Math.round(20000 * (maxKB / kb))))
    await simplifyProtected(retryDoc, tightTarget, 0.045, tightPaint)
    await retryDoc.transform(
      quantize({ quantizePosition: 13, quantizeNormal: 10, quantizeTexcoord: 12 }),
      meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
    )
    await io.write(outPath, retryDoc)
    kb = +(statSync(outPath).size / 1024).toFixed(1)
    curTris = countTris(retryDoc)
  }

  const verifyDoc = await io.read(outPath)
  const b = getBounds(verifyDoc.getRoot().listScenes()[0])
  const dims = b.max.map((v, i) => +(v - b.min[i]).toFixed(2))
  const wheelCount = verifyDoc.getRoot().listNodes().filter((n) => /^wheel_(fl|fr|rl|rr)$/.test(n.getName())).length
  const hasPaint = verifyDoc.getRoot().listMaterials().some((m) => m.getName() === 'paint')
  const slots = verifyDoc.getRoot().listMaterials().map((m) => m.getName()).join(',')

  console.log(
    `[OK] ${job.id.padEnd(18)} ${String(kb).padStart(6)} KB | tris:${String(rawTris).padStart(7)} -> ${String(curTris).padStart(6)} | dim:${dims.join('x').padEnd(15)} yMin:${b.min[1].toFixed(3)} | wheels:${wheelCount}/4 | paint:${hasPaint} | slots:[${slots}]`,
  )
  return { id: job.id, kb, rawTris, curTris, dims, wheelCount, hasPaint, slots }
}

async function run() {
  const io = await createForgeIO()
  const filterIds = process.argv.slice(2)
  const selected = filterIds.length ? JOBS.filter((j) => filterIds.includes(j.id)) : JOBS

  const summary = []
  for (const job of selected) {
    const res = await processCarJob(job, io)
    if (res) summary.push(res)
  }

  const bad = summary.filter((s) => s.kb > 540 || !s.hasPaint || s.wheelCount < 4)
  console.log(`\nProcessed ${summary.length} CC-BY models. Average size: ${(summary.reduce((a, s) => a + s.kb, 0) / Math.max(1, summary.length)).toFixed(1)} KB. Over/bad: ${bad.length}`)
  if (bad.length) console.log('Needs attention:', bad)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run().catch((err) => {
    console.error(err)
    process.exit(1)
  })
}
