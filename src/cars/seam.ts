import type { BodySpec } from './shape'

// Where the trunk cut meets the upper edge, in fractions of half-width.
// Bodywork continues this same line forwards across the deck.
// prettier-ignore
export const cuts = {
  frs:[.526,.023], s2000:[.464,.045], '135i':[.531,.028], e46:[.55,.033], e90:[.638,.025],
  r1s:[.771,.029], z3m:[.506,.045], prius:[.741,.031], etron:[.764,.034], miata:[.503,.024],
  tundra:[.748,.023],
  z06:[.83,.024],
  evo9:[.532,.031],
  crown:[.681,.033],
} as const

export function seamX(id: BodySpec['id']) {
  if (id === 'nsx91') return 0.736
  return id in cuts ? cuts[id as keyof typeof cuts][0] : 0
}
