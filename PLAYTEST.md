# Open Roads: Bay Area — Playtest Card

## Run It
`npm run dev` (append `?daylight`, `?night`, or `?weather=wet|rain` to test lighting & wet roads)

## What's New
- Player-following texel-snapped directional shadows (`2048px` desktop, `1024px` mobile) across cars, buildings, decks, traffic, and trees.
- Driving-mode PMREM IBL reflections and unified `ACESFilmicToneMapping` calibrated across dusk, daylight (with a new California daylight sky & horizon haze), and night.
- Procedural PBR asphalt, concrete sidewalk slab joints, curb/gutter contact AO, wet puddle sheen, California stucco/roof-shingle micro-normals, and reactive reflective/emissive house glass.
- Layered multi-tier organic oak, cypress, palm, and shrub canopies with smooth canopy normals and backlit leaf glow replacing faceted cylinders and icosahedrons.

## Visual Proof
- `/Users/dbronnik/projects/milpitas/verification/step1-lookdev/after/dusk-spawn.png` (vs `before/dusk-spawn.png`)
- `/Users/dbronnik/projects/milpitas/verification/step1-lookdev/after/daylight-residential.png` (vs `before/daylight-residential.png`)
- `/Users/dbronnik/projects/milpitas/verification/step1-lookdev/after/night-spawn.png` (and `dusk-wet.png` / `edge-rain.png`)

## Rough Edges
- Dense residential oak/shrub scenes increased total triangle count (e.g. Lacey Drive ~2.6M vs ~1.0M baseline); monitor FPS on older integrated GPUs.
- Legacy `smoke:mobile` and `smoke:city-hall` scripts still have pre-existing sim-handling / map-selection assertion drift from the pre-lookdev baseline.
