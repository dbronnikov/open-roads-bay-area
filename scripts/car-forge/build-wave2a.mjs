// Forges ALL 23 Wave 2A Hero Cars (exteriors + bespoke interactive 3D cockpits):
//   - 3 Legacy procedural cars upgraded in-place to 1:1 GLB + bespoke cockpit:
//       nsx91 (CC-BY-4.0), crown (CC-BY-4.0), r1s (CC0 CAD-Forge Quad-Motor SUV)
//   - 20 Brand-new verified CC-BY-4.0 Hero GLB cars + bespoke cockpits
//       (including center-seat McLaren F1 LM with dual live mirrors!)
//
// Usage:
//   node scripts/car-forge/build-wave2a.mjs [carId...]

import { statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createForgeIO, processCarJob, writeCompressedGlb } from './process-raw-cars.mjs'
import { packGlb } from './glb-writer.mjs'
import { buildExteriorScene } from './body-builder.mjs'
import { buildCockpitScene } from './cockpit-builder.mjs'

const OUT_ROOT = resolve('/Users/dbronnik/projects/milpitas/MilpitasAfterHours/public/models/cars')

// =========================================================================
// 1. CAD-FORGE LEGACY UPGRADE: Rivian R1S Quad-Motor (Full 3-Row SUV, CC0)
// =========================================================================
export const WAVE2A_CAD_EXTERIORS = [
  {
    id: 'r1s',
    length: 5.10, width: 2.078, height: 1.963, wheelbase: 3.075, track: 1.72, tireRadius: 0.415,
    frontAxleZ: -1.56, rearAxleZ: 1.515,
    sillY: 0.31, noseY: 1.24, cowlY: 1.32, beltY: 1.34, rearDeckY: 1.35,
    cowlZ: -1.16, headerZ: -0.44, roofEndZ: 2.02, rearGlassEndZ: 2.38, rearDeckStartZ: 2.40,
    noseTaper: 0.05, rearTaper: 0.04, haunchBulge: 0.02, doorTuck: 0.016,
    archClearance: 0.078, hoodCrown: 0.056, roofCrown: 0.042, bodyCreaseDeg: 48,
    roofWidthFrac: 0.79, greenhouseBeltFrac: 0.89,
    blackFenderFlares: true, fenderFlareOut: 0.032, fourDoor: true, glassRoof: true, blackCPillar: true,
    frontStyle: 'ev_clean', headlightStyle: 'rivian_stadium', headlightY: 1.08,
    taillightStyle: 'full_lightbar', taillightY: 1.22, exhaustStyle: 'none',
    hasDiffuserFins: false, hasSplitter: false, wingStyle: 'lip',
    defaultHex: '#467d68', paintFinish: 'metallic', caliperHex: '#e8b818', rimHex: '#252932',
    wheelStyle: { design: 'twin5', widthFront: 0.275, widthRear: 0.275, rimRatio: 0.68, dish: 0.034 },
    drivetrainKind: 'ev',
  },
]

// =========================================================================
// 2. ALL 22 WAVE 2A VERIFIED CC-BY-4.0 EXTERIOR JOBS
// =========================================================================
export const WAVE2A_RAW_JOBS = [
  // --- Legacy Upgrade #1: 1991 Acura NSX (NA1) ---
  {
    id: 'nsx91',
    rawDir: 'acura-nsx-na1',
    forward: '+z',
    targetLength: 4.425,
    targetTris: 32000,
    splitWheelsBySlot: true,
    rules: {
      'Material.003': 'paint',
      'Material.011': 'tire',
      'Material.023': 'rim',
      'Material.021': 'brake_disc',
      'Material.018': 'caliper',
      'Material.004': 'glass',
      'Material.007': 'glass_clear',
      'Material.014': 'glass_clear',
      'Material.013': 'light_head',
      'Material.009': 'light_tail',
      'Material.008': 'chrome',
      'Material.001': 'chrome',
      'Material.017': 'exhaust',
      'Material.005': 'trim',
      'Material.006': 'trim',
      'Material.010': 'trim',
      'Material.012': 'trim',
      'Material.002': 'trim',
      'Material.016': 'trim',
      material_0: 'chrome',
    },
  },

  // --- Legacy Upgrade #2: 1998 Ford Crown Victoria LX (civilian — taxi sign removed!) ---
  {
    id: 'crown',
    rawDir: 'ford-crown-victoria',
    forward: '+z',
    targetLength: 5.385,
    targetTris: 30000,
    skipMaterials: ['taxi_sign'],
    splitWheelsBySlot: true,
    splitTireFromRimRatio: 0.68,
    splitLightsByZ: ['light_head'],
    bodyShellRemap: { rim: 'trim' },
    rules: {
      main_frame: 'paint',
      wheels_and_parts: 'rim',
      glass_window: 'glass',
      glass: 'light_head',
      plate: 'chrome',
      interior_bottom: 'interior',
      interior2: 'interior',
    },
  },

  // --- JDM / Touge Legends ---
  {
    id: 'ae86_trueno',
    rawDir: 'toyota-ae86-trueno',
    forward: '+z',
    targetLength: 4.205,
    targetTris: 26000,
    skipMaterials: ['tofu_shop.002', 'fpostersmallwall_textureproduct750x1000'],
    splitWheelsBySlot: true,
    rules: {
      'Material.001': 'paint',
      'Material.002': 'trim',
      'Material.004': 'tire',
      'Material.020': 'tire',
      'Material.003': 'rim',
      'Material.011': 'glass',
      'Material.007': 'light_amber',
      'Material.006': 'light_tail',
      'Material.014': 'light_tail',
      'Material.012': 'light_head',
      'Material.005': 'chrome',
      'Material.013': 'trim',
      'Material.010': 'trim',
      'Material.034': 'trim',
    },
  },
  {
    id: 'gr_yaris',
    rawDir: 'toyota-gr-yaris',
    forward: '-z',
    targetLength: 3.995,
    targetTris: 24000,
    skipMaterials: ['Numberplate0021Mtl', 'Puncheffnuminnernalphaalphaita0171Mtl', 'Puncheffnuminnernaddlightaddita0011Mtl'],
    splitWheelsBySlot: true,
    splitTireFromRimRatio: 0.65,
    forgeSpokedWheels: { design: 'multi10', rimRatio: 0.67, widthFront: 0.235, widthRear: 0.235, dish: 0.032 },
    rules: {
      Intbodyunrefunblendbodyunrefunblend1Mtl: 'paint',
      Bonnetunrefunblend1Mtl: 'paint',
      Whbodyunrefunblend1004bodyunrefunblend10041Mtl: 'rim',
      Glass1Mtl: 'glass',
    },
  },
  {
    id: 'mr2_sw20',
    rawDir: 'toyota-mr2-w20',
    yawDeg: -90,
    targetLength: 4.17,
    targetTris: 26000,
    skipMaterials: ['material_0'],
    splitWheelsBySlot: true,
    rules: {
      body_paint: 'paint',
      'Material.016': 'tire',
      'Material.014': 'rim',
      'Material.005': 'rim',
      'Material.019': 'brake_disc',
      'Material.001': 'glass',
      'Material.004': 'glass_clear',
      'Material.007': 'light_tail',
      'Material.006': 'light_head',
      'Material.010': 'chrome',
      'Material.003': 'trim',
      'Material.017': 'trim',
      'Material.002': 'trim',
      'Material.015': 'trim',
      'Material.018': 'trim',
    },
  },
  {
    id: 'miata_na',
    rawDir: 'mazda-mx5-miata-na',
    forward: '+z',
    targetLength: 3.95,
    targetTris: 34000,
    splitWheelsBySlot: true,
    rules: {
      'Material.002': 'paint',
      'Material.014': 'tire',
      'Material.015': 'rim',
      'Material.017': 'brake_disc',
      'Material.010': 'glass',
      'Material.004': 'glass',
      'Material.008': 'glass_clear',
      'Material.009': 'light_head',
      'Material.013': 'light_tail',
      'Material.001': 'trim',
      'Material.005': 'trim',
      'Material.012': 'trim',
    },
  },
  {
    id: 'nissan_z',
    rawDir: 'nissan-z-proto',
    forward: '+z',
    targetLength: 4.379,
    targetTris: 36000,
    skipMaterials: ['4909024830658970136_1'],
    splitWheelsBySlot: true,
    rules: {
      'Material.001': 'paint',
      'Material.002': 'tire',
      'Material.004': 'rim',
      'Material.003': 'brake_disc',
      'Material.005': 'glass',
      'Material.011': 'glass',
      'Material.009': 'glass_clear',
      'Material.012': 'light_tail',
      'Material.008': 'chrome',
      'Material.010': 'light_head',
      'Material.007': 'trim',
      'Material.006': 'trim',
    },
  },
  {
    id: 'wrx_sti_hatch',
    rawDir: 'subaru-wrx-sti',
    forward: '-z',
    targetLength: 4.415,
    targetTris: 36000,
    dropDeepInteriorOnHeavy: true,
    skipMaterials: ['M_Badge_Max', 'M_Engine_Max'],
    splitWheelsBySlot: true,
    splitLightsByZ: ['light_head'],
    rules: {
      M_CarPaint_Max: 'paint',
      M_CarPaint_Trim_CarbonA_Max: 'carbon',
      M_Rim_Main_Max: 'rim',
      'M_Rim_Main_Max.001': 'rim',
      'M_Rim_Main_Max.002': 'rim',
      'M_Rim_Main_Max.003': 'rim',
      M_Tire_Max: 'tire',
      'M_Tire_Max.001': 'tire',
      'M_Tire_Max.002': 'tire',
      'M_Tire_Max.003': 'tire',
      M_Glass_WindowFront_Low: 'glass',
      M_LightGlassNormal_Clear_Low: 'glass_clear',
      M_LightGlass_Clear_Low: 'glass_clear',
      M_LightGlass_Red_Low: 'light_tail',
      M_LightBucket_Max: 'light_head',
      M_Opaque_NickelSmooth_Max: 'exhaust',
      M_Opaque_NickelRough_Max: 'exhaust',
      M_Opaque_ChromeSmooth_Max: 'chrome',
      M_Opaque_PlasticSmoothSilver_Max: 'chrome',
      M_Chassis_Max: 'undercarriage',
      M_Interior_Max: 'interior',
    },
  },

  // --- Euro Icons & Supercars ---
  {
    id: 'bmw_e92_m3',
    rawDir: 'bmw-e92-m3',
    forward: '+z',
    targetLength: 4.615,
    targetTris: 36000,
    dropDeepInteriorOnHeavy: true,
    skipMaterialPatterns: [/^etk_engine/i, /^e92_symbols/i, /^e92_stitching/i, /^e92_carpet/i, /^e92_leather/i, /^e92_plastic_interior/i, /^e92_chrome_interior/i],
    splitWheelsBySlot: true,
    rules: {
      e92_paint: 'paint',
      'Scene_-_Root.002': 'tire',
      e92_wheel_05a: 'rim',
      'amdb11_brake.002': 'brake_disc',
      'amdb11_caliper.002': 'caliper',
      'amdb11_misc_chrome.002': 'chrome',
      e92_glass: 'glass',
      e92_lights: 'light_head',
      e92_runninglight: 'light_head',
      e92_signal_R_alt: 'light_tail',
      e92_chrome_exterior: 'chrome',
      e92_plastic_exterior: 'trim',
      e92_plastic_exterior_glossy: 'trim',
      e92_misc: 'trim',
      e92_frame: 'undercarriage',
      'e92_frame.001': 'undercarriage',
    },
  },
  {
    id: 'porsche_911c4s',
    rawDir: 'porsche-911-c4s',
    forward: '+z',
    targetLength: 4.519,
    targetTris: 36000,
    maxPaintTris: 22000,
    dropDeepInteriorOnHeavy: true,
    splitWheelsBySlot: true,
    splitTireFromRimRatio: 0.72,
    nodeRules: [
      { match: /^Object_(8|28)$/i, slot: 'paint' },
      { match: /^Object_10$/i, slot: 'rim' },
      { match: /^Object_16$/i, slot: 'interior' },
      { match: /^Object_(18|32)$/i, slot: 'glass' },
      { match: /^Object_14$/i, slot: 'light_head' },
      { match: /^Object_(4|6|12|20|22|24|26|30)$/i, slot: 'trim' },
    ],
    boxSlotRules: [
      // 992 signature thin full-width rear LED lightbar band (trim-only, zero spill onto painted bumper!)
      { min: [-0.79, 0.70, 2.13], max: [0.79, 0.79, 2.35], fromSlots: ['trim'], slot: 'light_tail' },
    ],
    rules: {
      glass: 'glass',
      Porsche_911_C4S_2020_Aerokit: 'trim',
    },
  },
  {
    id: 'porsche_918',
    rawDir: 'porsche-918-spyder',
    inputFile: 'body.glb',
    extraFiles: ['glass.glb'],
    forward: '+z',
    targetLength: 4.643,
    targetTris: 36000,
    rules: {
      Bodyunrefunblend1Mtl: 'paint',
      Bonnetmatteunblend21Mtl: 'carbon',
      glass_mat: 'glass',
    },
    wheelTemplates: {
      frontFile: 'wheel.glb',
      rearFile: 'wheelR.glb',
      frontFaceSign: -1,
      rearFaceSign: -1,
      splitTireFromRimRatio: 0.73,
      wheelRules: { Bodyunrefunblend0011Mtl: 'rim' },
      placements: {
        fl: [-0.86, 0.308, 1.28],
        fr: [ 0.86, 0.308, 1.28],
        rl: [-0.85, 0.310, -1.46],
        rr: [ 0.85, 0.310, -1.46],
      },
    },
  },
  {
    id: 'mclaren_f1lm',
    rawDir: 'mclaren-f1-lm',
    forward: '+z',
    targetLength: 4.288,
    targetTris: 36000,
    maxPaintTris: 24000,
    dropDeepInteriorOnHeavy: true,
    splitWheelsBySlot: true,
    splitTireFromRimRatio: 0.70,
    forgeSpokedWheels: { design: 'star5', rimRatio: 0.67, widthFront: 0.265, widthRear: 0.325, dish: 0.048 },
    rules: {
      '11Mtl': 'paint',
      Wheel1Mtl: 'rim',
      Meshpart11Mtl: 'glass',
      Meshpart1Mtl: 'light_tail',
      R2Mtl: 'light_reverse',
      F1Mtl: 'light_head',
      Meshpart7Mtl: 'carbon',
      Meshpart13Mtl: 'trim',
      Meshpart19Mtl: 'trim',
      Meshpart22Mtl: 'carbon',
      Meshpart2Mtl: 'interior',
      Meshpart4Mtl: 'interior',
      Meshpart18Mtl: 'interior',
      Meshpart15Mtl: 'trim',
      Meshpart24Mtl: 'trim',
      Meshpart30Mtl: 'trim',
      Meshpart3Mtl: 'chrome',
    },
  },
  {
    id: 'mclaren_720s',
    rawDir: 'mclaren-720s',
    yawDeg: -90,
    targetLength: 4.544,
    targetTris: 26000,
    skipMaterials: ['badges', 'interior_A'],
    splitWheelsBySlot: true,
    splitLightsByZ: ['light_head'],
    forgeSpokedWheels: { design: 'yspoke', rimRatio: 0.72, widthFront: 0.255, widthRear: 0.305, dish: 0.036 },
    rules: {
      body: 'paint',
      carbon_fibre: 'carbon',
      black_metallic: 'trim',
      tyres: 'tire',
      rims: 'rim',
      brake_dics_and_caps: 'brake_disc',
      glass: 'glass',
      lights: 'light_head',
      silver: 'exhaust',
      mirror: 'chrome',
      mesh: 'trim',
      interior: 'interior',
    },
  },
  {
    id: 'aventador',
    rawDir: 'lamborghini-aventador-lp700',
    forward: '+z',
    targetLength: 4.78,
    targetTris: 26000,
    skipNodes: ['Object_20', 'Object_22'],
    skipMaterials: ['carbon_fibre', 'font'],
    splitWheelsBySlot: true,
    splitLightsByZ: ['light_head'],
    forgeSpokedWheels: { design: 'spider', rimRatio: 0.72, widthFront: 0.265, widthRear: 0.335, dish: 0.044 },
    rules: {
      body: 'paint',
      'carbon_fibre.001': 'carbon',
      tyres: 'tire',
      rims: 'rim',
      brakes_and_capilers: 'brake_disc',
      glass: 'glass',
      glass1: 'glass',
      lights: 'light_head',
      exhaust: 'exhaust',
      black: 'trim',
      mesh: 'trim',
      'Material.001': 'interior',
    },
  },
  {
    id: 'audi_r8',
    rawDir: 'audi-r8-v10',
    yawDeg: 90,
    targetLength: 4.426,
    targetTris: 36000,
    maxPaintTris: 22000,
    dropDeepInteriorOnHeavy: true,
    skipMaterials: ['material_9'],
    splitWheelsBySlot: true,
    rules: {
      Metallic_3: 'paint',
      Metallic_2: 'tire',
      material_12: 'rim',
      material_11: 'brake_disc',
      Translucent: 'glass',
      material_1: 'glass',
      Drl1Mtl: 'light_head',
      Drl2Mtl: 'light_tail',
      R1Mtl: 'light_tail',
      Exhaust2Mtl: 'exhaust',
      DoorHandles1Mtl: 'chrome',
      FrontBumperBadge1Mtl: 'chrome',
      black_gloss: 'carbon',
      Mid1Mtl: 'trim',
      material_0: 'interior',
      SideSeatPanels1Mtl: 'interior',
      Actires1Mtl: 'trim',
      material_3: 'trim',
    },
  },
  {
    id: 'rimac_nevera',
    rawDir: 'rimac-nevera',
    inputFile: 'body.glb',
    extraFiles: ['glass.glb'],
    forward: '+z',
    targetLength: 4.75,
    targetTris: 36000,
    skipMaterials: ['image_5', 'nevera'],
    rules: {
      'Material.003': 'paint',
      bumper: 'carbon',
      BrakeDisk_Mat: 'caliper',
      glass: 'glass',
      glass_mat: 'glass',
      headlamp: 'light_head',
      smallhedlamp: 'light_head',
      'Material.001': 'light_tail',
      'Material.002': 'light_tail',
      'Material.006': 'chrome',
      'Material.015': 'chrome',
    },
    wheelTemplates: {
      frontFile: 'wheel.glb',
      rearFile: 'wheelR.glb',
      frontFaceSign: -1,
      rearFaceSign: -1,
      wheelRules: {
        tyre: 'tire',
        'Material.017': 'rim',
        'Material.018': 'rim',
        BrakeDisk_Mat1: 'brake_disc',
        BrakeDisk_Mat: 'caliper',
        bumper: 'trim',
      },
      placements: {
        fl: [-0.93, 0.363, 1.32],
        fr: [ 0.93, 0.363, 1.32],
        rl: [-0.94, 0.363, -1.72],
        rr: [ 0.94, 0.363, -1.72],
      },
    },
  },

  // --- American Muscle ---
  {
    id: 'mustang_gt500',
    rawDir: 'ford-mustang-gt500',
    forward: '+z',
    targetLength: 4.813,
    targetTris: 36000,
    maxPaintTris: 24000,
    dropDeepInteriorOnHeavy: true,
    skipMaterials: ['leather', 'seat', 'roll'],
    splitWheelsBySlot: true,
    rules: {
      carpaint: 'paint',
      tire: 'tire',
      lambert1: 'rim',
      brake: 'caliper',
      tinted_glass: 'glass',
      light: 'light_head',
      rearlight: 'light_tail',
      orange: 'light_amber',
      mirror: 'chrome',
      glossblack: 'trim',
      plate: 'undercarriage',
      white_gloss: 'chrome',
    },
  },

  // --- Bay Area Everyday SUVs, Trucks & Kei ---
  {
    id: 'rav4_hybrid',
    rawDir: 'toyota-rav4-hybrid',
    forward: '+z',
    targetLength: 4.595,
    targetTris: 36000,
    maxPaintTris: 24000,
    skipMaterials: ['Philippine_License_Plate_Recovered'],
    splitWheelsBySlot: true,
    forgeSpokedWheels: { design: 'twin5', rimRatio: 0.66, widthFront: 0.235, widthRear: 0.235, dish: 0.030 },
    rules: {
      Silver_Sky_Metallic: 'paint',
      Tires: 'tire',
      Color_M04: 'rim',
      Lights_Glass: 'glass',
      Color_M09: 'glass',
      Color_A08: 'light_tail',
      Color_A06: 'light_tail',
      Color_A07: 'light_tail',
      Color_C05: 'light_amber',
      Color_M02: 'chrome',
      Color_M03: 'light_head',
      Color_I05: 'chrome',
      BlackTrim: 'trim',
      Color_M08: 'trim',
      UnderCarrier: 'undercarriage',
    },
  },
  {
    id: 'lexus_rx350',
    rawDir: 'lexus-rx350',
    forward: '+z',
    targetLength: 4.77,
    targetTris: 34000,
    dropDeepInteriorOnHeavy: true,
    skipMaterialPatterns: [/^RX_Interior/i, /^rx330_newseat/i, /^RX_salon/i, /^RX_Carpet/i, /^RX_engine/i, /^RX_steer/i, /^RX_wood/i],
    splitLightsByZ: ['light_head'],
    rules: {
      RX_paint: 'paint',
      RX_wheel: 'rim',
      RX_tire: 'tire',
      RX_tire2: 'tire',
      RX_tintedglass: 'glass',
      RX_clearglass: 'glass',
      RX_chrome: 'chrome',
      RX_headlighttextrure: 'light_head',
      rx330_runninglight: 'light_head',
      rx330_lowbeam: 'light_head',
      rx330_signal_L: 'light_amber',
      rx330_signal_R: 'light_amber',
      RX_red: 'light_tail',
      rx330_taillight_L: 'light_tail',
      rx330_taillight_R: 'light_tail',
      rx330_chmsl: 'light_tail',
      rx330_reverselight: 'light_reverse',
      RX_black: 'trim',
      RX_Grey: 'trim',
      RX_extras: 'trim',
      RX_Under: 'undercarriage',
    },
    cloneOriginWheelToPlacements: {
      matNames: ['RX_wheel', 'RX_tire', 'RX_tire2'],
      faceSign: 1,
      placements: {
        fl: [-0.81, 0.34, 1.28],
        fr: [ 0.81, 0.34, 1.28],
        rl: [-0.81, 0.34, -1.24],
        rr: [ 0.81, 0.34, -1.24],
      },
    },
  },
  {
    id: 'toyota_hilux',
    rawDir: 'toyota-hilux',
    forward: '+z',
    targetLength: 5.325,
    targetTris: 38000,
    maxPaintTris: 24000,
    dropDeepInteriorOnHeavy: true,
    splitWheelsBySlot: true,
    forgeSpokedWheels: { design: 'forged6', rimRatio: 0.60, widthFront: 0.265, widthRear: 0.265, dish: 0.036 },
    rules: {
      vpc_v1_006_carpaint_1: 'paint',
      vpc_v1_006_27: 'tire',
      vpc_v1_006_25: 'rim',
      vpc_v1_006_15: 'brake_disc',
      vpc_v1_006_22: 'tire',
      vpc_v1_006_13: 'glass',
      vpc_v1_006_03: 'glass_clear',
      vpc_v1_006_09: 'light_tail',
      vpc_v1_006_12: 'light_amber',
      vpc_v1_006_18: 'light_head',
      vpc_v1_006_19: 'chrome',
      vpc_v1_006_08: 'chrome',
      vpc_v1_006_14: 'chrome',
      vpc_v1_006_23: 'chrome',
      vpc_v1_006_04: 'interior',
      vpc_v1_006_07: 'trim',
      vpc_v1_006_06: 'trim',
      vpc_v1_006_16: 'trim',
      vpc_v1_006_10: 'trim',
      vpc_v1_006_17: 'trim',
      vpc_v1_006_05: 'undercarriage',
      Color_M07: 'trim',
    },
  },
  {
    id: 'carry_pickup',
    rawDir: 'suzuki-carry-kei',
    inputFile: 'body.lod1.glb',
    extraFiles: ['glass.glb'],
    forward: '+z',
    targetLength: 3.395,
    targetTris: 24000,
    boxSlotRules: [
      // Turn the entire opaque white front windshield pane inside blinn3 into glossy tinted automotive glass!
      { min: [-0.64, 0.94, -1.72], max: [0.64, 1.56, -1.04], fromSlots: ['paint'], slot: 'glass' },
    ],
    rules: {
      blinn4: 'paint',
      blinn3: 'paint',
      blinn2: 'trim',
      blinn1: 'undercarriage',
      lambert2: 'light_amber',
      glass_mat: 'glass',
    },
    wheelTemplates: {
      frontFile: 'wheel.glb',
      rearFile: 'wheelR.glb',
      frontFaceSign: -1,
      rearFaceSign: -1,
      splitTireFromRimRatio: 0.64,
      wheelRules: { blinn1: 'rim' },
      placements: {
        fl: [-0.63, 0.255, 0.92],
        fr: [ 0.63, 0.255, 0.92],
        rl: [-0.63, 0.255, -0.90],
        rr: [ 0.63, 0.255, -0.90],
      },
    },
  },
]

// =========================================================================
// 3. ALL 23 WAVE 2A BESPOKE INTERACTIVE 3D COCKPIT BLUEPRINTS
// =========================================================================
const seat = (left, height, aft, reach, drop, diameter, cluster, tilt) =>
  ({ left, height, aft, reach, drop, diameter, cluster, tilt })

export const WAVE2A_COCKPITS = [
  // --- 3 Legacy Upgrades ---
  { id: 'nsx91',         width: 1.81,  height: 1.17,  length: 4.425, cowlZ: -0.94, headerZ: -0.20, cowlY: 0.74, beltY: 0.76, noseY: 0.56, drivetrainKind: 'ice',    cockpitArchetype: 'jdm-80s-analog',       defaultHex: '#ed2121', seat: seat(0.36, 0.99, 0.14, 0.50, 0.31, 0.355, 0.72, 0.21) },
  { id: 'crown',         width: 1.976, height: 1.443, length: 5.385, cowlZ: -1.04, headerZ: -0.40, cowlY: 0.92, beltY: 0.94, noseY: 0.80, drivetrainKind: 'ice',    cockpitArchetype: 'muscle-retro-chrome',  defaultHex: '#2c3d58', seat: seat(0.395, 1.21, 0.08, 0.55, 0.35, 0.38, 0.78, 0.29) },
  { id: 'r1s',           width: 2.078, height: 1.963, length: 5.10,  cowlZ: -1.16, headerZ: -0.44, cowlY: 1.32, beltY: 1.34, noseY: 1.24, drivetrainKind: 'ev',     cockpitArchetype: 'rivian-dual-wood',     defaultHex: '#467d68', seat: seat(0.415, 1.56, -0.04, 0.57, 0.36, 0.373, 0.82, 0.31) },

  // --- JDM / Touge ---
  { id: 'ae86_trueno',   width: 1.625, height: 1.335, length: 4.205, cowlZ: -0.84, headerZ: -0.26, cowlY: 0.84, beltY: 0.85, noseY: 0.66, drivetrainKind: 'ice',    cockpitArchetype: 'jdm-80s-analog',       defaultHex: '#f4f4ef', seat: seat(0.34, 1.11, 0.18, 0.51, 0.325, 0.355, 0.72, 0.25) },
  { id: 'gr_yaris',      width: 1.805, height: 1.455, length: 3.995, cowlZ: -1.06, headerZ: -0.42, cowlY: 0.92, beltY: 0.95, noseY: 0.76, drivetrainKind: 'ice',    cockpitArchetype: 'honda-type-r-cockpit', defaultHex: '#f1f3f5', seat: seat(0.365, 1.21, 0.04, 0.53, 0.335, 0.358, 0.75, 0.26) },
  { id: 'mr2_sw20',      width: 1.695, height: 1.235, length: 4.17,  cowlZ: -0.92, headerZ: -0.22, cowlY: 0.77, beltY: 0.79, noseY: 0.58, drivetrainKind: 'ice',    cockpitArchetype: 'jdm-80s-analog',       defaultHex: '#124e8a', seat: seat(0.345, 1.03, 0.14, 0.50, 0.315, 0.355, 0.71, 0.22) },
  { id: 'miata_na',      width: 1.676, height: 1.234, length: 3.95,  cowlZ: -0.66, headerZ: -0.08, cowlY: 0.75, beltY: 0.76, noseY: 0.60, drivetrainKind: 'ice',    cockpitArchetype: 'jdm-80s-analog',       defaultHex: '#d91f26', seat: seat(0.34, 1.04, 0.26, 0.50, 0.32, 0.355, 0.70, 0.22) },
  { id: 'nissan_z',      width: 1.845, height: 1.315, length: 4.379, cowlZ: -0.78, headerZ: -0.14, cowlY: 0.84, beltY: 0.86, noseY: 0.66, drivetrainKind: 'ice',    cockpitArchetype: 'r34-mfd-cockpit',      defaultHex: '#f0b812', seat: seat(0.37, 1.08, 0.24, 0.52, 0.325, 0.36, 0.74, 0.23) },
  { id: 'wrx_sti_hatch', width: 1.795, height: 1.475, length: 4.415, cowlZ: -1.10, headerZ: -0.40, cowlY: 0.92, beltY: 0.94, noseY: 0.76, drivetrainKind: 'ice',    cockpitArchetype: 'jdm-sport-analog',     defaultHex: '#1458cc', seat: seat(0.365, 1.21, 0.08, 0.54, 0.335, 0.365, 0.75, 0.25) },

  // --- Euro Icons & Supercars ---
  { id: 'bmw_e92_m3',    width: 1.804, height: 1.418, length: 4.615, cowlZ: -0.96, headerZ: -0.32, cowlY: 0.89, beltY: 0.91, noseY: 0.72, drivetrainKind: 'ice',    cockpitArchetype: 'euro-driver-cockpit',  defaultHex: '#e6e8ec', seat: seat(0.37, 1.15, 0.16, 0.53, 0.335, 0.37, 0.75, 0.25) },
  { id: 'porsche_911c4s',width: 1.852, height: 1.30,  length: 4.519, cowlZ: -0.88, headerZ: -0.18, cowlY: 0.84, beltY: 0.86, noseY: 0.62, drivetrainKind: 'ice',    cockpitArchetype: 'porsche-5dial',        defaultHex: '#2d75ba', seat: seat(0.365, 1.07, 0.20, 0.51, 0.325, 0.36, 0.73, 0.22) },
  { id: 'porsche_918',   width: 1.94,  height: 1.167, length: 4.643, cowlZ: -1.12, headerZ: -0.22, cowlY: 0.74, beltY: 0.80, noseY: 0.52, drivetrainKind: 'hybrid', cockpitArchetype: 'supercar-f1-tft',      defaultHex: '#c6cbd2', seat: seat(0.38, 0.97, 0.12, 0.51, 0.305, 0.355, 0.73, 0.21) },
  // ICONIC CENTER-SEAT McLaren F1 LM (`seat.left = 0`, dual live mirrors!)
  { id: 'mclaren_f1lm',  width: 1.82,  height: 1.14,  length: 4.288, cowlZ: -1.12, headerZ: -0.22, cowlY: 0.73, beltY: 0.77, noseY: 0.50, drivetrainKind: 'ice',    cockpitArchetype: 'mclaren-f1-center',    defaultHex: '#f56812', seat: seat(0.0,  0.96, 0.04, 0.50, 0.305, 0.35,  0.71, 0.21) },
  { id: 'mclaren_720s',  width: 1.93,  height: 1.196, length: 4.544, cowlZ: -1.12, headerZ: -0.24, cowlY: 0.75, beltY: 0.80, noseY: 0.52, drivetrainKind: 'ice',    cockpitArchetype: 'supercar-f1-tft',      defaultHex: '#f26b14', seat: seat(0.38, 0.99, 0.10, 0.51, 0.305, 0.352, 0.72, 0.21) },
  { id: 'aventador',     width: 2.03,  height: 1.136, length: 4.78,  cowlZ: -1.24, headerZ: -0.24, cowlY: 0.73, beltY: 0.79, noseY: 0.50, drivetrainKind: 'ice',    cockpitArchetype: 'supercar-f1-tft',      defaultHex: '#f07814', seat: seat(0.39, 0.95, 0.10, 0.51, 0.30,  0.355, 0.72, 0.20) },
  { id: 'audi_r8',       width: 1.94,  height: 1.24,  length: 4.426, cowlZ: -1.04, headerZ: -0.24, cowlY: 0.79, beltY: 0.82, noseY: 0.58, drivetrainKind: 'ice',    cockpitArchetype: 'supercar-f1-tft',      defaultHex: '#cc1c24', seat: seat(0.375, 1.02, 0.14, 0.51, 0.315, 0.355, 0.73, 0.22) },
  { id: 'rimac_nevera',  width: 1.986, height: 1.219, length: 4.75,  cowlZ: -1.14, headerZ: -0.24, cowlY: 0.76, beltY: 0.82, noseY: 0.54, drivetrainKind: 'ev',     cockpitArchetype: 'supercar-f1-tft',      defaultHex: '#254a8e', seat: seat(0.385, 1.00, 0.10, 0.51, 0.31,  0.355, 0.73, 0.21) },

  // --- Muscle ---
  { id: 'mustang_gt500', width: 1.945, height: 1.379, length: 4.813, cowlZ: -0.88, headerZ: -0.20, cowlY: 0.90, beltY: 0.93, noseY: 0.76, drivetrainKind: 'ice',    cockpitArchetype: 'mustang-dual-screen',  defaultHex: '#184ea8', seat: seat(0.38, 1.13, 0.22, 0.53, 0.33,  0.365, 0.75, 0.24) },

  // --- Everyday SUVs, Trucks & Kei ---
  { id: 'rav4_hybrid',   width: 1.855, height: 1.70,  length: 4.595, cowlZ: -1.16, headerZ: -0.44, cowlY: 1.06, beltY: 1.09, noseY: 0.90, drivetrainKind: 'hybrid', cockpitArchetype: 'luxury-suv-wide',      defaultHex: '#bcc2cc', seat: seat(0.385, 1.38, 0.04, 0.55, 0.35,  0.375, 0.79, 0.30) },
  { id: 'lexus_rx350',   width: 1.895, height: 1.71,  length: 4.77,  cowlZ: -1.16, headerZ: -0.40, cowlY: 1.06, beltY: 1.09, noseY: 0.88, drivetrainKind: 'ice',    cockpitArchetype: 'luxury-suv-wide',      defaultHex: '#ebeef2', seat: seat(0.39, 1.38, 0.06, 0.55, 0.35,  0.375, 0.79, 0.30) },
  { id: 'toyota_hilux',  width: 1.855, height: 1.815, length: 5.325, cowlZ: -1.18, headerZ: -0.50, cowlY: 1.22, beltY: 1.25, noseY: 1.08, drivetrainKind: 'ice',    cockpitArchetype: 'luxury-suv-wide',      defaultHex: '#c4cad2', seat: seat(0.395, 1.48, -0.06, 0.56, 0.355, 0.38, 0.80, 0.31) },
  { id: 'carry_pickup',  width: 1.475, height: 1.765, length: 3.395, cowlZ: -1.48, headerZ: -1.12, cowlY: 1.08, beltY: 1.06, noseY: 0.96, drivetrainKind: 'ice',    cockpitArchetype: 'kei-pickup-util',      defaultHex: '#f1efe8', seat: seat(0.34, 1.40, -0.74, 0.45, 0.32,  0.35,  0.66, 0.34) },
]

async function main() {
  const io = await createForgeIO()
  const filterIds = process.argv.slice(2)
  const want = (id) => filterIds.length === 0 || filterIds.includes(id)

  console.log('=== 1. Forging Wave 2A CAD-Forge Exteriors ===')
  for (const hero of WAVE2A_CAD_EXTERIORS.filter((h) => want(h.id))) {
    const { rootNodes, materialOverrides } = buildExteriorScene(hero)
    const packed = packGlb(rootNodes, materialOverrides)
    const outPath = join(OUT_ROOT, hero.id, 'exterior.glb')
    const kb = await writeCompressedGlb(outPath, packed.glb, io)
    console.log(`  [CAD-EXT] ${hero.id.padEnd(16)} ${String(kb).padStart(6)} KB | tris:${packed.totalTris.toLocaleString().padStart(6)} | wheels:4/4`)
  }

  console.log('\n=== 2. Forging Wave 2A CC-BY-4.0 Exteriors ===')
  const extResults = []
  for (const job of WAVE2A_RAW_JOBS.filter((j) => want(j.id))) {
    const res = await processCarJob(job, io)
    if (res) extResults.push(res)
  }

  console.log('\n=== 3. Forging Wave 2A Bespoke Interactive 3D Cockpits ===')
  let maxTotal = 0
  const overBudget = []
  for (const cp of WAVE2A_COCKPITS.filter((c) => want(c.id))) {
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
  console.log(`\nDone Wave 2A! Max combined size: ${maxTotal} KB / 600 KB | Over600: ${overBudget.length} | BadExt: ${badExt.length}`)
  if (badExt.length) console.log('Bad exteriors:', badExt)
  if (overBudget.length) console.log('Over budget:', overBudget)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err)
    process.exit(1)
  })
}
