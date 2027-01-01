// Forges ALL 20 Wave 3A Verified CC-BY-4.0 Hero Cars (exteriors + bespoke interactive 3D cockpits):
//   Hypercars & Supercars (6): bugatti_chiron, pagani_zonda, ferrari_288gto, ford_gt, audi_etron_vgt, lambo_urus
//   Euro Legends, Hot Hatches, Wagons, Luxury & Classic (14): merc_190e_evo, bmw_e24, alfa_4c,
//     VW Golf GTI (Mk8), 1963 VW Beetle, BMW Z4 GT3, Audi A4 Avant, Audi RS Q8, Volvo S60 R,
//     Porsche 911 GT2 RS (991.2), Rolls-Royce Cullinan, 1965 Ford Mustang GT 289 Convertible
//
// Usage:
//   node scripts/car-forge/build-wave3a.mjs [carId...]

import { statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createForgeIO, processCarJob, writeCompressedGlb } from './process-raw-cars.mjs'
import { packGlb } from './glb-writer.mjs'
import { buildCockpitScene } from './cockpit-builder.mjs'

const OUT_ROOT = resolve('/Users/dbronnik/projects/milpitas/MilpitasAfterHours/public/models/cars')

// =========================================================================
// 1. ALL 20 WAVE 3A VERIFIED CC-BY-4.0 EXTERIOR JOBS
// =========================================================================
export const WAVE3A_RAW_JOBS = [
  // --- Hypercars & Supercars (6) ---
  {
    id: 'bugatti_chiron',
    rawDir: 'bugatti-chiron',
    yawDeg: -90,
    targetLength: 4.544,
    targetTris: 32000,
    maxPaintTris: 18000,
    maxExteriorKB: 495,
    dropDeepInteriorOnHeavy: true,
    // Skip alpha=0 duplicate clearcoat overlay shells (Meshpart6Mtl & Meshpart71Mtl) + shadow plane (Sombra1Mtl)
    skipMaterials: ['Meshpart6Mtl', 'Meshpart71Mtl', 'Sombra1Mtl', 'Meshpart203Mtl', 'Eje1Mtl'],
    splitWheelsBySlot: true,
    rules: {
      Meshpart70Mtl: 'paint',
      Meshpart5Mtl: 'paint_secondary',
      Meshpart128Mtl: 'carbon',
      Meshpart228Mtl: 'interior',
      Meshpart61Mtl: 'interior',
      Meshpart120Mtl: 'interior',
      Meshpart110Mtl: 'trim',
      Meshpart1Mtl: 'trim',
      Meshpart160Mtl: 'trim',
      Meshpart189Mtl: 'glass',
      Meshpart168Mtl: 'glass',
      Meshpart220Mtl: 'glass_clear',
      Meshpart256Mtl: 'light_head',
      Meshpart150Mtl: 'light_tail',
      Neumatico1Mtl: 'tire',
      Rin1Mtl: 'rim',
      Color1Mtl: 'rim',
    },
  },
  {
    id: 'pagani_zonda',
    rawDir: 'pagani-zonda-cinque',
    forward: '+z',
    targetLength: 4.435,
    targetTris: 26000,
    splitWheelsBySlot: true,
    splitTireFromRimRatio: 0.68,
    forgeSpokedWheels: { design: 'multi10', rimRatio: 0.70, widthFront: 0.255, widthRear: 0.335, dish: 0.045 },
    rules: {
      Material: 'paint',
      Details: 'carbon',
      windows: 'glass',
      wheels: 'rim',
      PGNI_Breaks: 'brake_disc',
    },
  },
  {
    id: 'ferrari_288gto',
    rawDir: 'ferrari-288-gto',
    forward: '-z',
    targetLength: 4.29,
    targetTris: 34000,
    dropDeepInteriorOnHeavy: true,
    skipMaterials: ['Gto84steer0071Mtl', 'Gto84steer1Mtl', 'Gto84body0151Mtl'],
    manualWheelHubs: {
      fl: { x: -0.812, z: -1.251, R: 0.322 },
      fr: { x:  0.812, z: -1.251, R: 0.322 },
      rl: { x: -0.812, z:  1.330, R: 0.328 },
      rr: { x:  0.812, z:  1.330, R: 0.328 },
    },
    manualWheelPurgeScale: 1.08,
    manualWheelPurgeHalfW: 0.25,
    forgeSpokedWheels: { design: 'star5', rimRatio: 0.65, widthFront: 0.235, widthRear: 0.275, dish: 0.044 },
    rules: {
      Gto84headlightframer0031Mtl: 'paint',
      Gto84fenderr1Mtl: 'trim',
      Gto84steer0081Mtl: 'trim',
      Gto84seatl0021Mtl: 'interior',
      Gto84body0011Mtl: 'interior',
      Gto84headlightframer0011Mtl: 'trim',
      Gto84headlightframer1Mtl: 'light_head',
      Gto84headlightframer0021Mtl: 'light_head',
      Gto84taillightr0041Mtl: 'light_tail',
      Gto84nosecone0081Mtl: 'light_amber',
      Gto84windshield1Mtl: 'glass',
      Gto84doorglassr1Mtl: 'glass',
      Gto84doorr0041Mtl: 'trim',
      Gto84nosecone0041Mtl: 'trim',
      Gto84body0121Mtl: 'trim',
    },
  },
  {
    id: 'ford_gt',
    rawDir: 'ford-gt',
    inputFile: 'scene.gltf',
    forward: '+z',
    targetLength: 4.779,
    targetTris: 32000,
    splitWheelsBySlot: true,
    nodeRules: [
      { match: /^Object_(24|30|36|42)$/i, slot: 'tire' },
      { match: /^Object_(26|32|38|44)$/i, slot: 'rim' },
    ],
    rules: {
      Material_55: 'paint',
      '07_-_Default': 'glass',
      Material_28: 'light_tail',
      Material_25: 'carbon',
      Material_26: 'trim',
    },
  },
  {
    id: 'audi_etron_vgt',
    rawDir: 'audi-etron-vgt',
    yawDeg: 90,
    targetLength: 4.78,
    targetTris: 36000,
    maxPaintTris: 24000,
    dropDeepInteriorOnHeavy: true,
    skipMaterials: ['BOTTOM_BADGING'],
    splitWheelsBySlot: true,
    splitLightsByZ: ['light_head'],
    forgeSpokedWheels: { design: 'yspoke', rimRatio: 0.72, widthFront: 0.28, widthRear: 0.31, dish: 0.036 },
    rules: {
      HEADLIGHTGLASS_SKIN2: 'paint',
      HEADLIGHTGLASS: 'glass',
      HEADLIGHTGLASS_RIM: 'rim',
      RUBBER_TIRE: 'tire',
      BOTTOM: 'brake_disc',
      HEADLIGHTREFLECTOR_SIDELIGHT: 'light_head',
      HEADLIGHTGLASS_TREAD: 'carbon',
      ALUMINUM_ENGINE: 'trim',
      DULLPLASTIC: 'trim',
      INTERIOR_INTERIOR: 'interior',
      ALUMINUM_MISC: 'chrome',
      ALUMINUM_TREAD: 'trim',
      CHROME: 'chrome',
    },
  },
  {
    id: 'lambo_urus',
    rawDir: 'lamborghini-urus',
    forward: '-z',
    targetLength: 5.112,
    targetTris: 36000,
    splitWheelsBySlot: true,
    splitTireFromRimRatio: 0.70,
    splitLightsByZ: ['light_head'],
    nodeRules: [
      { match: /^yellow_body_0$/i, slot: 'paint' },
      { match: /^silver_body_0$/i, slot: 'chrome' },
      { match: /^(gloss_black|matt_black)_body_0$/i, slot: 'trim' },
      { match: /^glass_glass_0$/i, slot: 'glass' },
      { match: /^lights_wheel/i, slot: 'light_head' },
      { match: /^wheel/i, slot: 'rim' },
    ],
    rules: {
      body: 'paint',
      glass: 'glass',
      wheellight: 'rim',
    },
  },

  // --- Euro Legends, Hot Hatches, Wagons, Luxury & Classic (14) ---
  {
    id: 'merc_190e_evo',
    rawDir: 'mercedes-190e-evo',
    forward: '+z',
    targetLength: 4.441,
    targetTris: 32000,
    maxExteriorKB: 500,
    dropDeepInteriorOnHeavy: true,
    skipMaterialPatterns: [/^bump_leather/i, /^cloth$/i, /^reflector$/i],
    splitWheelsBySlot: true,
    rules: {
      Car_body_color: 'paint',
      Tyre: 'tire',
      material_43: 'rim',
      caliper: 'caliper',
      Car_backlight_glass_red: 'light_tail',
      head_light: 'light_head',
      intlighty: 'light_head',
      Car_backlight_glass: 'glass_clear',
      Car_exterior_metal: 'chrome',
      chrome: 'chrome',
      emblem: 'chrome',
      black: 'trim',
      Car_Plastic_Detail: 'trim',
      Car_Plastic_Detail_Ext_Door: 'trim',
      'rubber_trim.001': 'trim',
      undercarriage: 'undercarriage',
      plastic: 'interior',
      matte_colors: 'exhaust',
    },
  },
  {
    id: 'bmw_e24',
    rawDir: 'bmw-e24-635csi',
    yawDeg: -90,
    targetLength: 4.755,
    targetTris: 36000,
    dropDeepInteriorOnHeavy: true,
    // Skip 74k-tri tiny 2cm roundel badges (.001) + interior + engine
    skipMaterials: ['.001', 'etki_interior', 'etki_engine', 'm635csi_interior', 'm635csi_interior.001', 'M635CSi84_gauges_night.0'],
    splitWheelsBySlot: true,
    rules: {
      m635csi: 'paint',
      'Scene_-_Root.002': 'tire',
      ARm4_common_black: 'rim',
      'amdb11_brake.002': 'brake_disc',
      'amdb11_caliper.002': 'caliper',
      'amdb11_misc_chrome.002': 'chrome',
      'amdb11_misc.002': 'trim',
      gavril_lights: 'light_tail',
      m635csi_lightglass_alt: 'light_tail',
      m635csi_lightglass: 'light_head',
      m635csi_signal_L: 'light_amber',
      '.002': 'chrome',
      '.004': 'trim',
      etk800: 'trim',
      etki: 'trim',
      material: 'rim',
    },
  },
  {
    id: 'alfa_4c',
    rawDir: 'alfa-romeo-4c',
    yawDeg: 90,
    targetLength: 3.989,
    targetTris: 24000,
    splitWheelsBySlot: true,
    splitLightsByZ: ['light_head'],
    rules: {
      CARBON_FIBER: 'paint',
      CAR_BODY_PAINT: 'paint',
      MATT: 'trim',
      WINDOW_GLASS: 'glass',
      LIGHTS_GLASS: 'glass_clear',
      LIGHTS_SATIN: 'light_head',
      LIGHTS_POD: 'trim',
      TARMAC_WHEEL: 'rim',
      TARMAC_TYRE_WALL: 'tire',
      TARMAC_TYRE_TREAD: 'tire',
      DISCS: 'brake_disc',
      CALIPER: 'caliper',
      SHINY_METAL: 'chrome',
      CABIN: 'interior',
      SUSPENSION: 'undercarriage',
      GRILLS: 'trim',
    },
  },
  {
    id: 'clio_williams',
    rawDir: 'renault-clio-williams',
    forward: '+z',
    targetLength: 3.709,
    targetTris: 36000,
    dropDeepInteriorOnHeavy: true,
    skipMaterials: ['Interior', 'M_Dashboard', 'logo'],
    splitWheelsBySlot: true,
    splitLightsByZ: ['light_head'],
    rules: {
      Carroserie: 'paint',
      Plastic_Noir: 'trim',
      jante: 'rim',
      M_Tire: 'tire',
      frein: 'brake_disc',
      Vitres: 'glass',
      Phares: 'light_head',
      Phares_AV: 'light_head',
      Bassines: 'chrome',
      Dessous_de_caisse: 'undercarriage',
      'Dessous_-_Pot_Echappement': 'exhaust',
    },
  },
  {
    id: 'abarth_500',
    rawDir: 'fiat-abarth-500',
    forward: '+z',
    targetLength: 3.657,
    targetTris: 32000,
    dropDeepInteriorOnHeavy: true,
    skipMaterials: ['CAR_Cerchione_BLUR', 'DAMAGE_GLASS', 'INT_LR', 'INT_cuciture_NM'],
    skipMaterialPatterns: [/^INT_/i],
    splitWheelsBySlot: true,
    rules: {
      CAR_Livrea: 'paint',
      CAR_Vetro: 'glass',
      CAR_Vetro_Fanali_POSTERIORI: 'light_tail',
      CAR_Vetro_Fanali_ANTERIORI: 'glass_clear',
      CAR_FariAnteriori: 'light_head',
      CAR_GommaBattistrada: 'tire',
      CAR_Cerchione: 'rim',
      CAR_DiscoFreni: 'brake_disc',
      CAR_PinzaFreni: 'caliper',
      CAR_Loghi: 'chrome',
      CAR_PLASTICA: 'trim',
      CAR_Sottoscocca: 'undercarriage',
    },
  },
  {
    id: 'golf_gti_mk8',
    rawDir: 'vw-golf-gti-mk8',
    forward: '-z',
    targetLength: 4.287,
    targetTris: 36000,
    dropDeepInteriorOnHeavy: true,
    skipMaterials: ['Meshesuntitleduniqueid1500171Mtl', 'Meshesuntitleduniqueid1500161Mtl'],
    splitWheelsBySlot: true,
    rules: {
      Meshesuntitleduniqueid1500011Mtl: 'paint',
      Meshesuntitleduniqueid1500121Mtl: 'trim',
      Meshesuntitleduniqueid1500081Mtl: 'glass',
      Meshesuntitleduniqueid1500021Mtl: 'glass_clear',
      Meshesuntitleduniqueid1500191Mtl: 'light_tail',
      Meshesuntitleduniqueid1500201Mtl: 'light_tail',
      Meshesuntitleduniqueid1500211Mtl: 'light_head',
      Meshesuntitleduniqueid10560011Mtl: 'tire',
      Meshesuntitleduniqueid10560021Mtl: 'rim',
      Meshesuntitleduniqueid10560041Mtl: 'brake_disc',
      Meshesuntitleduniqueid10560001Mtl: 'caliper',
      Meshesuntitleduniqueid1500071Mtl: 'interior',
      Meshesuntitleduniqueid1500131Mtl: 'interior',
      Meshesuntitleduniqueid1500051Mtl: 'trim',
      Meshesuntitleduniqueid1500101Mtl: 'trim',
      Meshesuntitleduniqueid1500151Mtl: 'trim',
      Meshesuntitleduniqueid1500091Mtl: 'chrome',
      Meshesuntitleduniqueid1500181Mtl: 'exhaust',
    },
  },
  {
    id: 'vw_beetle_63',
    rawDir: 'vw-beetle-1963',
    forward: '+z',
    targetLength: 4.07,
    targetTris: 24000,
    splitWheelsBySlot: true,
    splitTireFromRimRatio: 0.62,
    nodeRules: [
      { match: /^wheel_lp/i, slot: 'rim' },
      { match: /^glass_lp/i, slot: 'glass' },
      { match: /^base_lp/i, slot: 'paint' },
      { match: /^det_(16|17|06|07|09|22)/i, slot: 'chrome' },
      { match: /^surf_lp/i, slot: 'paint_secondary' },
      { match: /^(st_wheel|bag_|det_)/i, slot: 'trim' },
    ],
    rules: {
      lambert1: 'trim',
      lambert3: 'glass',
    },
  },
  {
    id: 'bmw_z4_gt3',
    rawDir: 'bmw-z4-gt3',
    yawDeg: 90,
    targetLength: 4.387,
    targetTris: 24000,
    skipMaterials: ['21Mtl', 'Meshpart5Mtl', 'Meshpart7Mtl', 'Meshpart8Mtl'],
    manualWheelHubs: {
      fl: { x: -0.825, z: -1.261, R: 0.318 },
      fr: { x:  0.825, z: -1.261, R: 0.318 },
      rl: { x: -0.835, z:  1.249, R: 0.326 },
      rr: { x:  0.835, z:  1.249, R: 0.326 },
    },
    manualWheelPurgeScale: 0.01,
    splitLightsByZ: ['light_head'],
    forgeSpokedWheels: { design: 'mesh', rimRatio: 0.72, widthFront: 0.295, widthRear: 0.325, dish: 0.044 },
    rules: {
      Body1Mtl: 'paint',
      Lights1Mtl: 'light_head',
      Meshpart3Mtl: 'glass',
      Meshpart1Mtl: 'glass_clear',
      Meshpart2Mtl: 'chrome',
      Chassis1Mtl: 'carbon',
      Miscellaneous1Mtl: 'trim',
      Interior1Mtl: 'interior',
    },
  },
  {
    id: 'audi_a4_avant',
    rawDir: 'audi-a4-avant',
    forward: '+z',
    targetLength: 4.488,
    targetTris: 24000,
    splitWheelsBySlot: true,
    splitLightsByZ: ['light_head'],
    rules: {
      'hull.001': 'paint',
      'Car_Rim.001': 'rim',
      'wheel.001': 'tire',
      'Glass.001': 'glass',
      'Interior.001': 'interior',
      'Car_extra_parts.001': 'trim',
    },
  },
  {
    id: 'audi_rsq8',
    rawDir: 'audi-rs-q8',
    forward: '-z',
    targetLength: 5.012,
    targetTris: 36000,
    dropDeepInteriorOnHeavy: true,
    splitWheelsBySlot: true,
    splitTireFromRimRatio: 0.68,
    forgeSpokedWheels: { design: 'yspoke', rimRatio: 0.72, widthFront: 0.285, widthRear: 0.285, dish: 0.034 },
    rules: {
      Metallic: 'paint',
      Translucent: 'glass',
      material_3: 'rim',
      material_5: 'trim',
      material_0: 'trim',
      material_1: 'interior',
      material_2: 'interior',
      material_4: 'chrome',
    },
  },
  {
    id: 'volvo_s60r',
    rawDir: 'volvo-s60-r',
    forward: '+z',
    targetLength: 4.606,
    targetTris: 32000,
    maxExteriorKB: 505,
    dropDeepInteriorOnHeavy: true,
    skipMaterials: ['blur_rim', 'gauge_emissive', 'bump_stitching', 'leather', 'plastic', 'bump_plastic'],
    splitWheelsBySlot: true,
    rules: {
      body: 'paint',
      Tyre: 'tire',
      material: 'rim',
      disk: 'brake_disc',
      caliper: 'caliper',
      window: 'glass',
      windows_int: 'glass',
      black_glass: 'glass',
      lglass: 'glass_clear',
      hlight: 'light_head',
      TLIGHT: 'light_tail',
      chrome: 'chrome',
      metal: 'chrome',
      rubber: 'trim',
      black: 'trim',
      plasticext: 'trim',
    },
  },
  {
    id: 'porsche_gt2rs',
    rawDir: 'porsche-911-gt2-rs',
    forward: '+z',
    targetLength: 4.549,
    targetTris: 30000,
    maxPaintTris: 18000,
    maxExteriorKB: 495,
    dropDeepInteriorOnHeavy: true,
    skipMaterials: ['interior', 'interior_o', 'color2_o', 'wire_141007058'],
    splitWheelsBySlot: true,
    splitLightsByZ: ['light_head'],
    rules: {
      Paint: 'paint',
      Carbon1: 'carbon',
      Coloured: 'trim',
      ColouredMtl: 'trim',
      Base: 'undercarriage',
      Wheel1A: 'tire',
      'Rims.FL': 'rim',
      brakes: 'brake_disc',
      paint1Mtl: 'caliper',
      GlassMtl: 'glass',
      GlassDarkMtl: 'glass',
      GlassRedMtl: 'light_tail',
      Achterlichten: 'light_tail',
      Lights: 'light_head',
      kentekenlicht: 'light_head',
      Angle_eye_binnen: 'trim',
      knipperlichten: 'light_amber',
      Spiegels: 'chrome',
      Grille1A: 'trim',
      Grille2A: 'trim',
      Grille3A: 'trim',
      Grille4A: 'trim',
    },
  },
  {
    id: 'rr_cullinan',
    rawDir: 'rolls-royce-cullinan',
    forward: '+z',
    targetLength: 5.341,
    targetTris: 26000,
    splitWheelsBySlot: true,
    splitTireFromRimRatio: 0.68,
    forgeSpokedWheels: { design: 'multi10', rimRatio: 0.68, widthFront: 0.265, widthRear: 0.285, dish: 0.034 },
    nodeRules: [
      { match: /^(main_col|mirrors)_colored/i, slot: 'paint' },
      { match: /^wheel_/i, slot: 'rim' },
      { match: /^glass_/i, slot: 'glass' },
      { match: /^(kuz_cr|dver_cr|statue|ruk)_/i, slot: 'chrome' },
      { match: /^kuz_bl_/i, slot: 'trim' },
      { match: /Dash/i, slot: 'interior' },
    ],
    rules: {
      colored: 'paint',
      material: 'trim',
      material_3: 'glass',
      wheel: 'rim',
      Dash: 'interior',
    },
  },
  {
    id: 'mustang_65',
    rawDir: 'ford-mustang-1965',
    forward: '+z',
    targetLength: 4.613,
    targetTris: 34000,
    manualWheelHubs: {
      fl: { x: -0.75, z: -1.489, R: 0.335 },
      fr: { x:  0.75, z: -1.489, R: 0.335 },
      rl: { x: -0.78, z:  1.231, R: 0.335 },
      rr: { x:  0.78, z:  1.231, R: 0.335 },
    },
    manualWheelPurgeScale: 1.07,
    manualWheelPurgeHalfW: 0.22,
    splitLightsByZ: ['light_tail'],
    forgeSpokedWheels: { design: 'star5', rimRatio: 0.60, widthFront: 0.215, widthRear: 0.225, dish: 0.038 },
    rules: {
      surfaceShader9SG: 'paint',
      surfaceShader10SG: 'chrome',
      surfaceShader11SG: 'glass',
      surfaceShader12SG: 'light_tail',
    },
  },
]

// =========================================================================
// 2. ALL 20 WAVE 3A BESPOKE INTERACTIVE 3D COCKPIT BLUEPRINTS
// =========================================================================
const seat = (left, height, aft, reach, drop, diameter, cluster, tilt) =>
  ({ left, height, aft, reach, drop, diameter, cluster, tilt })

export const WAVE3A_COCKPITS = [
  // Hypercars & Supercars (6)
  { id: 'bugatti_chiron',  width: 2.038, height: 1.212, length: 4.544, cowlZ: -1.10, headerZ: -0.22, cowlY: 0.77, beltY: 0.82, noseY: 0.56, drivetrainKind: 'ice',    cockpitArchetype: 'hypercar-analog',      defaultHex: '#18428c', seat: seat(0.39, 1.00, 0.12, 0.51, 0.31,  0.355, 0.73, 0.21) },
  { id: 'pagani_zonda',    width: 2.055, height: 1.151, length: 4.435, cowlZ: -1.14, headerZ: -0.22, cowlY: 0.74, beltY: 0.79, noseY: 0.52, drivetrainKind: 'ice',    cockpitArchetype: 'hypercar-analog',      defaultHex: '#eef0f2', seat: seat(0.39, 0.96, 0.08, 0.51, 0.305, 0.352, 0.72, 0.21) },
  { id: 'ferrari_288gto',  width: 1.91,  height: 1.12,  length: 4.29,  cowlZ: -1.04, headerZ: -0.20, cowlY: 0.72, beltY: 0.76, noseY: 0.50, drivetrainKind: 'ice',    cockpitArchetype: 'hypercar-analog',      defaultHex: '#d4131c', seat: seat(0.37, 0.94, 0.14, 0.50, 0.305, 0.355, 0.71, 0.21) },
  { id: 'ford_gt',         width: 2.003, height: 1.11,  length: 4.779, cowlZ: -1.18, headerZ: -0.24, cowlY: 0.71, beltY: 0.77, noseY: 0.48, drivetrainKind: 'ice',    cockpitArchetype: 'supercar-f1-tft',      defaultHex: '#184ea8', seat: seat(0.38, 0.94, 0.10, 0.51, 0.30,  0.35,  0.72, 0.20) },
  { id: 'audi_etron_vgt',  width: 2.08,  height: 1.15,  length: 4.78,  cowlZ: -1.16, headerZ: -0.24, cowlY: 0.74, beltY: 0.80, noseY: 0.52, drivetrainKind: 'ev',     cockpitArchetype: 'supercar-f1-tft',      defaultHex: '#d4d8df', seat: seat(0.39, 0.97, 0.10, 0.51, 0.305, 0.352, 0.72, 0.21) },
  { id: 'lambo_urus',      width: 2.016, height: 1.638, length: 5.112, cowlZ: -1.16, headerZ: -0.38, cowlY: 1.06, beltY: 1.09, noseY: 0.86, drivetrainKind: 'ice',    cockpitArchetype: 'supercar-f1-tft',      defaultHex: '#f2be14', seat: seat(0.40, 1.36, 0.04, 0.55, 0.345, 0.368, 0.78, 0.28) },

  // Euro Legends, Hot Hatches, Wagons, Luxury & Classic (14)
  { id: 'merc_190e_evo',   width: 1.78,  height: 1.36,  length: 4.441, cowlZ: -0.96, headerZ: -0.32, cowlY: 0.87, beltY: 0.89, noseY: 0.72, drivetrainKind: 'ice',    cockpitArchetype: 'euro-driver-cockpit',  defaultHex: '#1b1e24', seat: seat(0.365, 1.13, 0.16, 0.52, 0.33,  0.37,  0.74, 0.25) },
  { id: 'bmw_e24',         width: 1.725, height: 1.365, length: 4.755, cowlZ: -0.90, headerZ: -0.26, cowlY: 0.86, beltY: 0.88, noseY: 0.70, drivetrainKind: 'ice',    cockpitArchetype: 'euro-driver-cockpit',  defaultHex: '#8c2026', seat: seat(0.36,  1.12, 0.22, 0.52, 0.33,  0.372, 0.74, 0.25) },
  { id: 'alfa_4c',         width: 1.864, height: 1.183, length: 3.989, cowlZ: -0.98, headerZ: -0.22, cowlY: 0.75, beltY: 0.79, noseY: 0.54, drivetrainKind: 'ice',    cockpitArchetype: 'supercar-f1-tft',      defaultHex: '#c81c24', seat: seat(0.37,  0.98, 0.14, 0.50, 0.305, 0.352, 0.72, 0.21) },
  { id: 'clio_williams',   width: 1.64,  height: 1.39,  length: 3.709, cowlZ: -0.96, headerZ: -0.36, cowlY: 0.88, beltY: 0.90, noseY: 0.74, drivetrainKind: 'ice',    cockpitArchetype: 'euro-driver-cockpit',  defaultHex: '#183c8c', seat: seat(0.35,  1.15, 0.08, 0.52, 0.33,  0.358, 0.73, 0.26) },
  { id: 'abarth_500',      width: 1.627, height: 1.485, length: 3.657, cowlZ: -1.04, headerZ: -0.42, cowlY: 0.96, beltY: 0.98, noseY: 0.80, drivetrainKind: 'ice',    cockpitArchetype: 'honda-type-r-cockpit', defaultHex: '#c8c4bc', seat: seat(0.345, 1.24, 0.02, 0.52, 0.335, 0.355, 0.74, 0.28) },
  { id: 'golf_gti_mk8',    width: 1.789, height: 1.463, length: 4.287, cowlZ: -1.10, headerZ: -0.40, cowlY: 0.92, beltY: 0.95, noseY: 0.76, drivetrainKind: 'ice',    cockpitArchetype: 'euro-driver-cockpit',  defaultHex: '#d41c24', seat: seat(0.365, 1.20, 0.06, 0.53, 0.335, 0.362, 0.75, 0.26) },
  { id: 'vw_beetle_63',    width: 1.54,  height: 1.50,  length: 4.07,  cowlZ: -0.84, headerZ: -0.30, cowlY: 0.95, beltY: 0.96, noseY: 0.76, drivetrainKind: 'ice',    cockpitArchetype: 'classic-gt-wood',      defaultHex: '#5ea4b8', seat: seat(0.33,  1.22, 0.14, 0.52, 0.335, 0.375, 0.74, 0.29) },
  { id: 'bmw_z4_gt3',      width: 2.01,  height: 1.21,  length: 4.387, cowlZ: -0.94, headerZ: -0.20, cowlY: 0.77, beltY: 0.81, noseY: 0.58, drivetrainKind: 'ice',    cockpitArchetype: 'supercar-f1-tft',      defaultHex: '#eef0f4', seat: seat(0.37,  0.99, 0.22, 0.51, 0.305, 0.348, 0.72, 0.21) },
  { id: 'audi_a4_avant',   width: 1.733, height: 1.44,  length: 4.488, cowlZ: -1.04, headerZ: -0.36, cowlY: 0.91, beltY: 0.93, noseY: 0.76, drivetrainKind: 'ice',    cockpitArchetype: 'euro-driver-cockpit',  defaultHex: '#203c68', seat: seat(0.365, 1.18, 0.10, 0.53, 0.335, 0.368, 0.75, 0.26) },
  { id: 'audi_rsq8',       width: 1.998, height: 1.694, length: 5.012, cowlZ: -1.16, headerZ: -0.40, cowlY: 1.09, beltY: 1.12, noseY: 0.90, drivetrainKind: 'ice',    cockpitArchetype: 'luxury-suv-wide',      defaultHex: '#2a8a38', seat: seat(0.40,  1.40, 0.04, 0.55, 0.35,  0.372, 0.79, 0.29) },
  { id: 'volvo_s60r',      width: 1.804, height: 1.428, length: 4.606, cowlZ: -1.02, headerZ: -0.36, cowlY: 0.90, beltY: 0.92, noseY: 0.74, drivetrainKind: 'ice',    cockpitArchetype: 'euro-driver-cockpit',  defaultHex: '#6cb2a8', seat: seat(0.37,  1.17, 0.12, 0.53, 0.335, 0.37,  0.75, 0.26) },
  { id: 'porsche_gt2rs',   width: 1.88,  height: 1.297, length: 4.549, cowlZ: -1.04, headerZ: -0.26, cowlY: 0.82, beltY: 0.85, noseY: 0.62, drivetrainKind: 'ice',    cockpitArchetype: 'porsche-5dial',        defaultHex: '#bcc2cc', seat: seat(0.365, 1.07, 0.14, 0.51, 0.315, 0.358, 0.74, 0.23) },
  { id: 'rr_cullinan',     width: 2.00,  height: 1.835, length: 5.341, cowlZ: -1.10, headerZ: -0.40, cowlY: 1.22, beltY: 1.26, noseY: 1.08, drivetrainKind: 'ice',    cockpitArchetype: 'rolls-luxury-wood',    defaultHex: '#1c2438', seat: seat(0.41,  1.52, 0.06, 0.56, 0.355, 0.382, 0.81, 0.30) },
  { id: 'mustang_65',      width: 1.732, height: 1.298, length: 4.613, cowlZ: -0.78, headerZ: -0.18, cowlY: 0.84, beltY: 0.86, noseY: 0.70, drivetrainKind: 'ice',    cockpitArchetype: 'muscle-retro-chrome',  defaultHex: '#c82026', seat: seat(0.36,  1.09, 0.26, 0.52, 0.325, 0.375, 0.74, 0.24) },
]

async function main() {
  const io = await createForgeIO()
  const filterIds = process.argv.slice(2)
  const want = (id) => filterIds.length === 0 || filterIds.includes(id)

  console.log('=== 1. Forging Wave 3A CC-BY-4.0 Exteriors ===')
  const extResults = []
  for (const job of WAVE3A_RAW_JOBS.filter((j) => want(j.id))) {
    const res = await processCarJob(job, io)
    if (res) extResults.push(res)
  }

  console.log('\n=== 2. Forging Wave 3A Bespoke Interactive 3D Cockpits ===')
  let maxTotal = 0
  const overBudget = []
  for (const cp of WAVE3A_COCKPITS.filter((c) => want(c.id))) {
    const { rootNodes, materialOverrides } = buildCockpitScene(cp)
    const packed = packGlb(rootNodes, materialOverrides)
    const outPath = join(OUT_ROOT, cp.id, 'cockpit.glb')
    const kb = await writeCompressedGlb(outPath, packed.glb, io, true, 8)
    const extPath = join(OUT_ROOT, cp.id, 'exterior.glb')
    const extKb = +(statSync(extPath).size / 1024).toFixed(1)
    const totalKb = +(extKb + kb).toFixed(1)
    if (totalKb > maxTotal) maxTotal = totalKb
    if (totalKb > 600) overBudget.push({ id: cp.id, extKb, kb, totalKb })
    console.log(
      `  [COCKPIT] ${cp.id.padEnd(16)} cockpit:${String(kb).padStart(5)} KB | ext:${String(extKb).padStart(5)} KB | TOTAL:${String(totalKb).padStart(5)} KB / 600 KB ${totalKb <= 600 ? 'PASS' : 'OVER!'} (${cp.cockpitArchetype})`,
    )
  }

  const badExt = extResults.filter((r) => !r.hasPaint || r.wheelCount < 4)
  console.log(`\nDone Wave 3A! Max combined size: ${maxTotal} KB / 600 KB | Over600: ${overBudget.length} | BadExt: ${badExt.length}`)
  if (badExt.length) console.log('Bad exteriors:', badExt)
  if (overBudget.length) console.log('Over budget:', overBudget)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err)
    process.exit(1)
  })
}
