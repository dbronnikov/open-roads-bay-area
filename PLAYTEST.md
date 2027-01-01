# Open Roads: Bay Area — Playtest Card

## Run It
`npm run dev` (append `?daylight`, `?night`, `?weather=wet|rain`, `?postfx=0` to disable HDR bloom/scatter, `?building=1041577151` apartments, `?building=39041662` industrial, `?building=642009803` school, or `?building=1137095336` ranch)

## What's New
- **Alpha-cutout botanical foliage, furrowed bark & dappled shadows** (`lookdev.ts`, `trees.ts`, `batch.ts`, `scenery.ts`, `streetscape/crowns.ts`): deterministic 512×512 2×2 oak/cypress/shrub/bark atlas, shallow-V arched leaf-sprig cards with compact inner cores & canopy-transferred normals, height-weighted wind sway, and `customDepthMaterial` dappled leaf shadows — reducing Lacey Dr to ~1.01M tris desktop / ~764k tris mobile.
- **Single-pass 3D ray-traced parallax windows** (`lookdev.ts`): every building window across all 16,404 structures renders recessed 3D room depth (side walls, wood/carpet floors, back-wall curtain/door silhouettes, venetian blinds, ceiling troffers), rich tungsten-amber dusk/night glow, and crisp daylight Fresnel sky reflections at zero extra geometry.
- **California daylight turf & weathered asphalt** (`ground.ts`): lifts twilight teal lawns toward sun-warmed Bay Area olive-green turf with gentle mow striping & dry mottling, plus subtle matte bitumen tar-sealant cracks and deeper curb-gutter contact AO.
- **Lean WebGL2 selective HDR bloom & mode-synced traffic/parked cars** (`postfx.ts`, `sky.ts`, `foothills.ts`, `parkingProps.ts`, `traffic.ts`): dependency-free HalfFloat MSAA HDR target + dual-Kawase bloom + exact ACESFilmic composite preserving calibrated skies, gentle sun-scatter veil, HDR taillights/signage, and live daylight/dusk/night/overcast reflections across all traffic and parked cars.

## Visual Proof
- `/Users/dbronnik/projects/milpitas/verification/step3-tuned/`: `dusk-spawn.png`, `dusk-wet.png`, `daylight-spawn.png`, `night-industrial-front.png`, `dusk-apartments.png`, `fallback-postfx0-dusk.png`
- `/Users/dbronnik/projects/milpitas/verification/step3-levelup/`: `lookdev/edge-cockpit.png`, `lookdev/edge-mobile.png`, `lookdev/edge-rain-daylight.png`, `lookdev/edge-flyover-rain.png`, `arch/daylight-ranch.png`, `arch/daylight-curbs-yampa.png`, `arch/night-civic-church.png`

## Rough Edges
- Live production (`drive.dbronnik.com`) still serves Step 2b (`9b80f3d`) until explicitly redeployed to Cloudflare prod.
- Legacy `smoke:commerce` / `smoke:parking` scripts retain pre-existing sim-handling launch-distance drift; interactive 60 fps profiling on low-end mobile GPUs with 4-tap bloom & alpha-cutout shadows is recommended.
