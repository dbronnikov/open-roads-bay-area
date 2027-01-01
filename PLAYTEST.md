# Open Roads: Bay Area — Playtest Card

## Run It
`npm run dev` (append `?daylight`, `?night`, or `?weather=wet|rain` to test lighting, overcast rain & wet roads)

## What's New
- Mobile viewport zoom lock: `16px` touch inputs/selects in Garage, Safari `gesture*` and multi-touch `touchmove` zoom guards, viewport scale cap, `touch-action` baseline, and `visualViewport.scale` guard in map keyboard detection.
- Player-following texel-snapped directional shadows (`2048px` desktop, `1024px` mobile) with shadow-UV frustum fade across cars, buildings, elevated decks, traffic, and trees.
- Driving-mode PMREM IBL reflections, `ACESFilmicToneMapping`, California daylight sky, overcast rain/wet sky & foothills, and seamless Sierra Vista high-altitude horizon blending.
- Procedural PBR asphalt, wet puddles (surface roads & elevated freeways), sidewalk slab joints, curb/eave contact AO, California stucco/shingle micro-normals, and night streetlight glow.
- Indexed layered organic foliage canopies + desktop distance LODs replacing faceted cylinders while reducing residential triangle load below baseline (Lacey Dr ~806k vs 1.03M baseline).

## Visual Proof
- `/Users/dbronnik/projects/milpitas/verification/step1-lookdev/after/dusk-spawn.png` (vs `before/dusk-spawn.png`)
- `/Users/dbronnik/projects/milpitas/verification/step1-lookdev/after/edge-rain-daylight.png` & `edge-flyover-rain.png`
- `/Users/dbronnik/projects/milpitas/verification/step1-lookdev/after/edge-sierra-overlook-daylight.png` & `daylight-residential.png`

## Rough Edges
- Legacy `smoke:mobile`, `smoke:city-hall`, `smoke:cockpit`, `smoke:controls`, and `smoke:handbrake` scripts still have pre-existing baseline fleet/sim-handling/streaming assertion drift.
- Custom `ShaderMaterial` side landmarks (`lagunaWalk`, `milmontChannel`) do not yet receive live directional shadows.
