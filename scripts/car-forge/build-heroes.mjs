// Forges:
//  1) 3 Bay Area Local Hero CAD-Precision GLB exteriors (where 0 CC-BY models exist:
//     Rivian R1T, Waymo Jaguar I-PACE, Lucid Air Sapphire)
//  2) All 30 bespoke interactive 3D cockpit.glb files (for all 27 CC-BY + 3 CAD-Forge Hero Wave 1 cars!)
// Compresses every output GLB with Meshopt so cockpits are ~22-55 KB and exteriors ~90-220 KB.

import { mkdirSync, writeFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { packGlb } from './glb-writer.mjs'
import { buildExteriorScene } from './body-builder.mjs'
import { buildCockpitScene } from './cockpit-builder.mjs'

const OPT_NODE_MODULES =
  process.env.CAR_FORGE_OPT_MODULES ||
  '/Users/dbronnik/.gemini/antigravity/brain/c304017a-74c7-4132-bfde-e4e072d08c8a/scratch/opt-tools/node_modules'

const req = createRequire(import.meta.url)
const { NodeIO } = req(join(OPT_NODE_MODULES, '@gltf-transform/core'))
const { ALL_EXTENSIONS } = req(join(OPT_NODE_MODULES, '@gltf-transform/extensions'))
const { dedup, prune, quantize, meshopt } = req(join(OPT_NODE_MODULES, '@gltf-transform/functions'))
const { MeshoptDecoder, MeshoptEncoder } = req(join(OPT_NODE_MODULES, 'meshoptimizer'))
await MeshoptDecoder.ready
await MeshoptEncoder.ready

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder })

const OUT_ROOT = resolve('/Users/dbronnik/projects/milpitas/MilpitasAfterHours/public/models/cars')

async function writeCompressedGlb(outPath, rawGlbBuf, keepAttributes = false, normBits = 10) {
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

// =========================================================================
// 3 BAY AREA LOCAL HERO CAD-FORGE EXTERIOR BLUEPRINTS
// =========================================================================
const CAD_EXTERIORS = [
  {
    id: 'r1t',
    length: 5.514, width: 2.078, height: 1.986, wheelbase: 3.45, track: 1.72, tireRadius: 0.417,
    frontAxleZ: -1.78, rearAxleZ: 1.67,
    sillY: 0.32, noseY: 1.24, cowlY: 1.32, beltY: 1.34, rearDeckY: 1.34,
    cowlZ: -1.32, headerZ: -0.58, roofEndZ: 0.88, rearGlassEndZ: 0.98, rearDeckStartZ: 1.0,
    noseTaper: 0.05, rearTaper: 0.04, haunchBulge: 0.02, doorTuck: 0.018,
    archClearance: 0.082, hoodCrown: 0.058, roofCrown: 0.044, bodyCreaseDeg: 48,
    roofWidthFrac: 0.78, greenhouseBeltFrac: 0.88,
    blackFenderFlares: true, fenderFlareOut: 0.032, fourDoor: true, glassRoof: true,
    pickupBed: { startZ: 1.04, endZ: 2.66, floorY: 0.88 },
    frontStyle: 'ev_clean', headlightStyle: 'rivian_stadium', headlightY: 1.08,
    taillightStyle: 'full_lightbar', taillightY: 1.22, exhaustStyle: 'none',
    hasDiffuserFins: false, hasSplitter: false,
    defaultHex: '#365848', paintFinish: 'metallic', caliperHex: '#e8b818', rimHex: '#252932',
    wheelStyle: { design: 'twin5', widthFront: 0.275, widthRear: 0.275, rimRatio: 0.67, dish: 0.035 },
    drivetrainKind: 'ev',
  },
  {
    id: 'waymo_ipace',
    length: 4.682, width: 1.895, height: 1.565, wheelbase: 2.99, track: 1.643, tireRadius: 0.365,
    frontAxleZ: -1.5, rearAxleZ: 1.49,
    sillY: 0.22, noseY: 0.86, cowlY: 1.02, beltY: 1.07, rearDeckY: 1.14,
    cowlZ: -1.16, headerZ: -0.34, roofEndZ: 1.36, rearGlassEndZ: 2.12, rearDeckStartZ: 2.08,
    noseTaper: 0.11, rearTaper: 0.09, haunchBulge: 0.036, doorTuck: 0.028,
    archClearance: 0.058, hoodCrown: 0.055, roofCrown: 0.042, bodyCreaseDeg: 50,
    roofWidthFrac: 0.73, greenhouseBeltFrac: 0.87,
    blackFenderFlares: false, fenderFlareOut: 0.022, fourDoor: true, glassRoof: true,
    frontStyle: 'mustang_grille', headlightStyle: 'blade', headlightY: 0.78,
    taillightStyle: 'jdm_blade', taillightY: 1.0, exhaustStyle: 'none',
    waymoSensors: true, wingStyle: 'lip',
    defaultHex: '#f2f4f6', paintFinish: 'gloss', caliperHex: '#323640', rimHex: '#cfd4dc',
    wheelStyle: { design: 'twin5', widthFront: 0.245, widthRear: 0.245, rimRatio: 0.68, dish: 0.03 },
    drivetrainKind: 'ev',
  },
  {
    id: 'lucid_air',
    length: 4.975, width: 1.939, height: 1.41, wheelbase: 2.96, track: 1.67, tireRadius: 0.352,
    frontAxleZ: -1.48, rearAxleZ: 1.48,
    sillY: 0.145, noseY: 0.68, cowlY: 0.88, beltY: 0.92, rearDeckY: 0.98,
    cowlZ: -1.24, headerZ: -0.28, roofEndZ: 1.08, rearGlassEndZ: 1.96, rearDeckStartZ: 1.98,
    noseTaper: 0.13, rearTaper: 0.11, haunchBulge: 0.044, doorTuck: 0.032,
    archClearance: 0.042, hoodCrown: 0.048, roofCrown: 0.040, bodyCreaseDeg: 50,
    roofWidthFrac: 0.7, greenhouseBeltFrac: 0.86,
    fourDoor: true, glassRoof: true, carbonAero: true, blackCPillar: true,
    frontStyle: 'ev_clean', headlightStyle: 'lucid_blade', headlightY: 0.65,
    taillightStyle: 'full_lightbar', taillightY: 0.89, exhaustStyle: 'none', wingStyle: 'lip',
    defaultHex: '#1c4287', paintFinish: 'metallic', caliperHex: '#2568c9', rimHex: '#2c313b',
    wheelStyle: { design: 'multi10', widthFront: 0.265, widthRear: 0.295, rimRatio: 0.71, dish: 0.038 },
    drivetrainKind: 'ev',
  },
]

// =========================================================================
// ALL 30 HERO WAVE 1 BESPOKE COCKPIT SPECS (27 CC-BY + 3 CAD-FORGE!)
// =========================================================================
// Seat format: { left, height, aft, reach, drop, diameter, cluster, tilt }
const seat = (left, height, aft, reach, drop, diameter, cluster, tilt) =>
  ({ left, height, aft, reach, drop, diameter, cluster, tilt })

export const COCKPIT_BLUEPRINTS = [
  // --- BAY AREA EVs ---
  { id: 'model3p',       width: 1.85,  height: 1.431, length: 4.724, cowlZ: -1.05, headerZ: -0.35, cowlY: 0.91, beltY: 0.93, noseY: 0.70, drivetrainKind: 'ev',  cockpitArchetype: 'tesla-minimalist',    defaultHex: '#b81d28', seat: seat(0.37, 1.15, 0.14, 0.52, 0.32, 0.355, 0.74, 0.25) },
  { id: 'modely',        width: 1.921, height: 1.624, length: 4.751, cowlZ: -1.05, headerZ: -0.32, cowlY: 1.06, beltY: 1.08, noseY: 0.82, drivetrainKind: 'ev',  cockpitArchetype: 'tesla-minimalist',    defaultHex: '#edf0f4', seat: seat(0.38, 1.32, 0.10, 0.54, 0.34, 0.355, 0.76, 0.28) },
  { id: 'cybertruck',    width: 2.032, height: 1.791, length: 5.683, cowlZ: -1.55, headerZ: -0.45, cowlY: 1.18, beltY: 1.24, noseY: 0.96, drivetrainKind: 'ev',  cockpitArchetype: 'tesla-cybertruck',    defaultHex: '#c4c8ce', seat: seat(0.42, 1.48, -0.05, 0.56, 0.35, 0.36, 0.84, 0.30) },
  { id: 'r1t',           width: 2.078, height: 1.986, length: 5.514, cowlZ: -1.32, headerZ: -0.58, cowlY: 1.32, beltY: 1.34, noseY: 1.24, drivetrainKind: 'ev',  cockpitArchetype: 'rivian-dual-wood',    defaultHex: '#365848', seat: seat(0.415, 1.56, -0.08, 0.57, 0.36, 0.373, 0.82, 0.31) },
  { id: 'waymo_ipace',   width: 1.895, height: 1.565, length: 4.682, cowlZ: -1.16, headerZ: -0.34, cowlY: 1.02, beltY: 1.07, noseY: 0.86, drivetrainKind: 'ev',  cockpitArchetype: 'waymo-autonomous',    defaultHex: '#f2f4f6', seat: seat(0.38, 1.30, 0.04, 0.54, 0.34, 0.37, 0.78, 0.28) },
  { id: 'lucid_air',     width: 1.939, height: 1.41,  length: 4.975, cowlZ: -1.24, headerZ: -0.28, cowlY: 0.88, beltY: 0.92, noseY: 0.68, drivetrainKind: 'ev',  cockpitArchetype: 'lucid-glass-cockpit', defaultHex: '#1c4287', seat: seat(0.385, 1.16, 0.06, 0.53, 0.32, 0.36, 0.76, 0.25) },

  // --- UPGRADED EXISTING CARS (in-place 1:1 CC-BY GLB + bespoke GLB cockpit!) ---
  { id: 'e46',           width: 1.78,  height: 1.37,  length: 4.49,  cowlZ: -0.99, headerZ: -0.36, cowlY: 0.88, beltY: 0.88, noseY: 0.73, drivetrainKind: 'ice', cockpitArchetype: 'euro-driver-cockpit', defaultHex: '#468cff', seat: seat(0.37, 1.157, 0.166, 0.533, 0.337, 0.373, 0.757, 0.266) },
  { id: 'evo9',          width: 1.77,  height: 1.45,  length: 4.534, cowlZ: -1.17, headerZ: -0.45, cowlY: 0.90, beltY: 0.90, noseY: 0.78, drivetrainKind: 'ice', cockpitArchetype: 'jdm-sport-analog',    defaultHex: '#2254c6', seat: seat(0.359, 1.202, 0.105, 0.529, 0.338, 0.355, 0.749, 0.264) },
  { id: 'sti04',         width: 1.74,  height: 1.43,  length: 4.415, cowlZ: -1.11, headerZ: -0.40, cowlY: 0.91, beltY: 0.91, noseY: 0.75, drivetrainKind: 'ice', cockpitArchetype: 'jdm-sport-analog',    defaultHex: '#155cce', seat: seat(0.361, 1.206, 0.111, 0.546, 0.336, 0.375, 0.76, 0.245) },
  { id: 'miata',         width: 1.74,  height: 1.23,  length: 3.92,  cowlZ: -0.62, headerZ: -0.06, cowlY: 0.75, beltY: 0.75, noseY: 0.62, drivetrainKind: 'ice', cockpitArchetype: 'jdm-sport-analog',    defaultHex: '#fb375d', seat: seat(0.346, 1.049, 0.285, 0.503, 0.32, 0.354, 0.702, 0.217) },
  { id: 'prius',         width: 1.75,  height: 1.49,  length: 4.48,  cowlZ: -1.35, headerZ: -0.44, cowlY: 0.86, beltY: 0.86, noseY: 0.75, drivetrainKind: 'hybrid', cockpitArchetype: 'commuter-practical', defaultHex: '#92cbd8', seat: seat(0.365, 1.236, 0.027, 0.534, 0.349, 0.37, 0.81, 0.34) },

  // --- JDM / TOUGE HEROES ---
  { id: 'r34gtr',        width: 1.785, height: 1.36,  length: 4.60,  cowlZ: -1.04, headerZ: -0.36, cowlY: 0.89, beltY: 0.90, noseY: 0.72, drivetrainKind: 'ice', cockpitArchetype: 'r34-mfd-cockpit',     defaultHex: '#165ec9', seat: seat(0.365, 1.13, 0.14, 0.52, 0.33, 0.36, 0.74, 0.25) },
  { id: 'gtr_r35',       width: 1.895, height: 1.37,  length: 4.69,  cowlZ: -1.08, headerZ: -0.35, cowlY: 0.92, beltY: 0.94, noseY: 0.72, drivetrainKind: 'ice', cockpitArchetype: 'r34-mfd-cockpit',     defaultHex: '#b4bac4', seat: seat(0.38, 1.14, 0.16, 0.53, 0.33, 0.36, 0.75, 0.24) },
  { id: 'rx7fd',         width: 1.76,  height: 1.23,  length: 4.285, cowlZ: -0.84, headerZ: -0.18, cowlY: 0.79, beltY: 0.80, noseY: 0.60, drivetrainKind: 'ice', cockpitArchetype: 'jdm-rotary-cockpit',  defaultHex: '#c91f2a', seat: seat(0.355, 1.02, 0.24, 0.50, 0.315, 0.355, 0.72, 0.22) },
  { id: 'datsun_280z',   width: 1.63,  height: 1.285, length: 4.42,  cowlZ: -0.68, headerZ: -0.10, cowlY: 0.82, beltY: 0.83, noseY: 0.62, drivetrainKind: 'ice', cockpitArchetype: 'jdm-rotary-cockpit',  defaultHex: '#c95c16', seat: seat(0.345, 1.05, 0.32, 0.51, 0.32, 0.365, 0.72, 0.23) },
  { id: 'civic_eg6',     width: 1.695, height: 1.345, length: 4.07,  cowlZ: -0.96, headerZ: -0.32, cowlY: 0.84, beltY: 0.85, noseY: 0.68, drivetrainKind: 'ice', cockpitArchetype: 'honda-type-r-cockpit',defaultHex: '#efede4', seat: seat(0.35, 1.12, 0.12, 0.52, 0.33, 0.355, 0.73, 0.26) },

  // --- EURO / SUPERCARS / MUSCLE ---
  { id: 'ferrari_458',   width: 1.937, height: 1.213, length: 4.527, cowlZ: -1.14, headerZ: -0.26, cowlY: 0.76, beltY: 0.82, noseY: 0.54, drivetrainKind: 'ice', cockpitArchetype: 'c8-fighter-cockpit',  defaultHex: '#d4131c', seat: seat(0.38, 1.00, 0.08, 0.51, 0.31, 0.355, 0.73, 0.21) },
  { id: 'porsche_911gt3',width: 1.852, height: 1.279, length: 4.557, cowlZ: -0.88, headerZ: -0.16, cowlY: 0.84, beltY: 0.86, noseY: 0.60, drivetrainKind: 'ice', cockpitArchetype: 'porsche-5dial',       defaultHex: '#eceee9', seat: seat(0.36, 1.06, 0.22, 0.51, 0.325, 0.36, 0.73, 0.22) },
  { id: 'countach',      width: 2.00,  height: 1.07,  length: 4.14,  cowlZ: -1.16, headerZ: -0.20, cowlY: 0.70, beltY: 0.75, noseY: 0.48, drivetrainKind: 'ice', cockpitArchetype: 'lambo-wedge-cockpit', defaultHex: '#f0f1ee', seat: seat(0.38, 0.92, 0.08, 0.51, 0.295, 0.355, 0.71, 0.20) },
  { id: 'integra_itr',   width: 1.695, height: 1.32,  length: 4.38,  cowlZ: -0.98, headerZ: -0.32, cowlY: 0.84, beltY: 0.86, noseY: 0.68, drivetrainKind: 'ice', cockpitArchetype: 'honda-type-r-cockpit',defaultHex: '#f0be16', seat: seat(0.355, 1.11, 0.16, 0.52, 0.325, 0.355, 0.73, 0.25) },
  { id: 'porsche_930',   width: 1.775, height: 1.31,  length: 4.291, cowlZ: -0.84, headerZ: -0.18, cowlY: 0.84, beltY: 0.86, noseY: 0.62, drivetrainKind: 'ice', cockpitArchetype: 'porsche-5dial',       defaultHex: '#cc1e24', seat: seat(0.355, 1.08, 0.20, 0.51, 0.325, 0.365, 0.73, 0.23) },
  { id: 'mustang_gt',    width: 1.916, height: 1.381, length: 4.78,  cowlZ: -0.88, headerZ: -0.22, cowlY: 0.90, beltY: 0.93, noseY: 0.76, drivetrainKind: 'ice', cockpitArchetype: 'mustang-dual-screen', defaultHex: '#cf1e25', seat: seat(0.38, 1.13, 0.22, 0.53, 0.33, 0.365, 0.75, 0.24) },
  { id: 'delorean_dmc12',width: 1.857, height: 1.14,  length: 4.216, cowlZ: -0.98, headerZ: -0.20, cowlY: 0.74, beltY: 0.77, noseY: 0.54, drivetrainKind: 'ice', cockpitArchetype: 'lambo-wedge-cockpit', defaultHex: '#c4c9cf', seat: seat(0.365, 0.96, 0.16, 0.51, 0.305, 0.36, 0.72, 0.22) },

  // --- BAY AREA QUIRKY / UTILITY / EMERGENCY (Upgraded to 1:1 CC-BY-4.0!) ---
  { id: 'charger_police', width: 1.91, height: 1.49,  length: 5.04,  cowlZ: -1.02, headerZ: -0.40, cowlY: 0.92, beltY: 0.94, noseY: 0.80, drivetrainKind: 'ice', cockpitArchetype: 'police-interceptor',  defaultHex: '#161920', seat: seat(0.39, 1.21, 0.04, 0.55, 0.35, 0.38, 0.79, 0.29) },
  { id: 'suzuki_carry',   width: 1.48, height: 1.87,  length: 3.395, cowlZ: -1.50, headerZ: -1.16, cowlY: 1.12, beltY: 1.10, noseY: 1.02, drivetrainKind: 'ice', cockpitArchetype: 'kei-retro',           defaultHex: '#efeee7', seat: seat(0.34, 1.45, -0.74, 0.45, 0.32, 0.35, 0.66, 0.34) },

  // --- BONUS WAVE 1 CC-BY ICONS & BAY AREA COMMUTERS ---
  { id: 'corvette_c8',   width: 2.025, height: 1.234, length: 4.688, cowlZ: -1.10, headerZ: -0.24, cowlY: 0.78, beltY: 0.84, noseY: 0.56, drivetrainKind: 'ice', cockpitArchetype: 'c8-fighter-cockpit',  defaultHex: '#d61c22', seat: seat(0.38, 1.01, 0.14, 0.51, 0.31, 0.355, 0.73, 0.21) },
  { id: 'supra_a80',     width: 1.81,  height: 1.275, length: 4.515, cowlZ: -0.76, headerZ: -0.14, cowlY: 0.82, beltY: 0.84, noseY: 0.64, drivetrainKind: 'ice', cockpitArchetype: 'supra-wrap-cockpit',  defaultHex: '#ce2027', seat: seat(0.36, 1.05, 0.26, 0.51, 0.32, 0.36, 0.73, 0.23) },
  { id: 'civic_ek9',     width: 1.695, height: 1.36,  length: 4.185, cowlZ: -0.96, headerZ: -0.32, cowlY: 0.85, beltY: 0.86, noseY: 0.70, drivetrainKind: 'ice', cockpitArchetype: 'honda-type-r-cockpit',defaultHex: '#efede4', seat: seat(0.355, 1.13, 0.14, 0.52, 0.33, 0.355, 0.73, 0.26) },
  { id: 'camry_xse',     width: 1.84,  height: 1.445, length: 4.885, cowlZ: -1.12, headerZ: -0.40, cowlY: 0.90, beltY: 0.92, noseY: 0.74, drivetrainKind: 'hybrid', cockpitArchetype: 'commuter-practical', defaultHex: '#eff1f3', seat: seat(0.375, 1.19, 0.08, 0.54, 0.34, 0.37, 0.77, 0.28) },
  { id: 'crv_hybrid',    width: 1.867, height: 1.692, length: 4.694, cowlZ: -1.16, headerZ: -0.42, cowlY: 1.06, beltY: 1.09, noseY: 0.90, drivetrainKind: 'hybrid', cockpitArchetype: 'commuter-practical', defaultHex: '#1f375e', seat: seat(0.385, 1.38, 0.04, 0.55, 0.35, 0.375, 0.79, 0.31) },
]

async function main() {
  console.log(`=== Forging ${CAD_EXTERIORS.length} Bay Area Local Hero CAD Exteriors ===`)
  for (const hero of CAD_EXTERIORS) {
    const { rootNodes, materialOverrides } = buildExteriorScene(hero)
    const packed = packGlb(rootNodes, materialOverrides)
    const outPath = join(OUT_ROOT, hero.id, 'exterior.glb')
    const kb = await writeCompressedGlb(outPath, packed.glb)
    console.log(`  [CAD-EXT] ${hero.id.padEnd(16)} ${String(kb).padStart(6)} KB | tris:${packed.totalTris.toLocaleString().padStart(6)} | wheels:4/4`)
  }

  console.log(`\n=== Forging ${COCKPIT_BLUEPRINTS.length} Bespoke Interactive 3D Cockpits ===`)
  let maxTotal = 0
  for (const cp of COCKPIT_BLUEPRINTS) {
    const { rootNodes, materialOverrides } = buildCockpitScene(cp)
    const packed = packGlb(rootNodes, materialOverrides)
    const outPath = join(OUT_ROOT, cp.id, 'cockpit.glb')
    const kb = await writeCompressedGlb(outPath, packed.glb, true, 8)
    const extPath = join(OUT_ROOT, cp.id, 'exterior.glb')
    const extKb = +(statSync(extPath).size / 1024).toFixed(1)
    const totalKb = +(extKb + kb).toFixed(1)
    if (totalKb > maxTotal) maxTotal = totalKb
    console.log(
      `  [COCKPIT] ${cp.id.padEnd(16)} cockpit:${String(kb).padStart(5)} KB | ext:${String(extKb).padStart(5)} KB | TOTAL:${String(totalKb).padStart(5)} KB / 600 KB ${totalKb <= 600 ? 'PASS' : 'OVER!'} (${cp.cockpitArchetype})`,
    )
  }
  console.log(`\nDone! Forged ${CAD_EXTERIORS.length} CAD exteriors + ${COCKPIT_BLUEPRINTS.length} bespoke cockpits. Max combined car size: ${maxTotal} KB / 600 KB.`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
