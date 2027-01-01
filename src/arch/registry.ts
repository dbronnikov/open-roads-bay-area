import type { Lot } from '../map.ts'
import type { ArchetypeId, BuildingArchetype, BuildingMetrics } from './contract.ts'
import { californiaRanchArchetype } from './archetypes/californiaRanch.ts'
import { civicCampusArchetype } from './archetypes/civicCampus.ts'
import { gardenApartmentsArchetype } from './archetypes/gardenApartments.ts'
import { mobileHomeArchetype } from './archetypes/mobileHome.ts'
import { stripRetailArchetype } from './archetypes/stripRetail.ts'
import { tiltUpIndustrialArchetype } from './archetypes/tiltUpIndustrial.ts'

const CIVIC_TYPES = new Set([
  'school',
  'kindergarten',
  'church',
  'temple',
  'civic',
  'public',
  'hospital',
  'college',
  'university',
  'grandstand',
])
const APARTMENT_TYPES = new Set(['apartments', 'dormitory'])
const INDUSTRIAL_TYPES = new Set(['industrial', 'warehouse', 'factory', 'manufacture', 'service', 'storage_tank'])
const RETAIL_TYPES = new Set(['retail', 'commercial', 'restaurant', 'supermarket', 'shop'])

const registry = new Map<ArchetypeId, BuildingArchetype>([
  // Step 2a Cohesive Pilot Archetypes
  ['california-ranch', californiaRanchArchetype],
  ['strip-retail', stripRetailArchetype],
  // Step 2b Specialized California Archetypes
  ['tilt-up-industrial', tiltUpIndustrialArchetype],
  ['garden-apartments', gardenApartmentsArchetype],
  ['civic-campus', civicCampusArchetype],
  ['mobile-home', mobileHomeArchetype],
])

/**
 * Deterministic architectural archetype classifier driven purely by existing
 * OSM footprints/types, LiDAR roof geometry, and business directory manifests.
 */
export function classifyBuilding(lot: Lot, metrics: BuildingMetrics): ArchetypeId {
  if (lot.type === 'static_caravan') return 'mobile-home'
  if (metrics.isHome) return 'california-ranch'
  if (metrics.hasSuites) {
    if (metrics.isOfficeSuite && metrics.absArea > 1400) return 'tilt-up-industrial'
    return 'strip-retail'
  }
  if (CIVIC_TYPES.has(lot.type)) return 'civic-campus'
  if (APARTMENT_TYPES.has(lot.type)) return 'garden-apartments'
  if (INDUSTRIAL_TYPES.has(lot.type)) return 'tilt-up-industrial'
  if (RETAIL_TYPES.has(lot.type)) return 'strip-retail'
  if (lot.type === 'office' || lot.type === 'hotel') {
    return metrics.absArea > 1100 ? 'tilt-up-industrial' : 'strip-retail'
  }
  // Unclassified non-home footprints (type === 'yes'): distinguish Silicon Valley
  // big-box / tilt-up industrial slabs from neighborhood commercial strip buildings.
  if (metrics.absArea > 1350 && metrics.isFlatRoof) return 'tilt-up-industrial'
  return 'strip-retail'
}

export function getArchetype(id: ArchetypeId): BuildingArchetype {
  return registry.get(id) ?? stripRetailArchetype
}

/** Extension hook for Step 2b parallel archetype modules. */
export function registerArchetype(archetype: BuildingArchetype): void {
  registry.set(archetype.id, archetype)
}

export function listRegisteredArchetypes(): ArchetypeId[] {
  return [...registry.keys()]
}
