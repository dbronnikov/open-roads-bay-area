import type { Vehicle } from '../vehicles'

// Visual wheel centres in the body frame. The handling model continues to
// use its own wheelbase, average track and collision shape.
export const coupeFront = -1.2175
export const coupeRear = 1.2415
export function axleFit(spec: Vehicle, front: boolean) {
  const { id, wheelbase, tireRadius } = spec
  const z = (front ? -0.5 : 0.5) * wheelbase
  // Longitudinal offsets centre each body between its bumpers. Nominal
  // unloaded tire radii share the wheel opening and contact patch datum.
  if (id === 's2000')
    return { z: z - 0.05, radius: front ? 0.31265 : 0.3139, track: front ? 1.47 : 1.51 }
  if (id === 'frs')
    return { z: z + 0.01, radius: 0.31265, track: front ? 1.52 : 1.54 }
  if (id === 'miata')
    return { z: z - 0.0425, radius: 0.30815, track: front ? 1.495 : 1.505 }
  if (id === 'z3m' || id === 'z3m99')
    return { z: front ? coupeFront : coupeRear, radius: front ? 0.31715 : 0.3139, track: front ? 1.422 : 1.492 }
  if (id === 'sti04') return { z: front ? -1.2675 : 1.2725, radius: tireRadius, track: front ? 1.49 : 1.485 }
  if (id === 'gt310') return { z: front ? -1.1905 : 1.1645, radius: front ? 0.32355 : 0.3328, track: front ? 1.497 : 1.524 }
  if (id === 'e90')
    return { z: front ? -1.485 : 1.276, radius: front ? 0.32705 : 0.33405, track: front ? 1.54 : 1.539 }
  if (id === 'etron')
    return { z: front ? -1.5225 : 1.4055, radius: 0.3815, track: front ? 1.655 : 1.652 }
  if (id === 'r1s')
    return { z: front ? -1.66 : 1.415, radius: front ? 0.4169 : 0.41665, track: front ? 1.72 : 1.7 }
  if (id === 'z06')
    return { z: z + 0.081, radius: front ? tireRadius : 0.3388, track: front ? spec.track : 1.588 }
  if (id === 'prius') return { z: z + 0.035, radius: tireRadius, track: front ? 1.525 : 1.52 }
  if (id === 'tundra') return { z: z - 0.162, radius: tireRadius, track: 1.725 }
  if (id === 'nsx91')
    return { z: z + 0.0125, radius: front ? 0.293 : 0.3157, track: front ? 1.51 : 1.53 }
  if (id === 'crown')
    return { z: z - 0.21, radius: tireRadius, track: front ? spec.track : 1.666 }
  return { z: id === 'evo9' ? z - 0.025 : z, radius: tireRadius, track: spec.track }
}
