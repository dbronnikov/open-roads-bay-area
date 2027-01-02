# Open Roads: Bay Area — Playtest Card

## Run It
`npm run dev` (append `?daylight`, `?night`, `?weather=wet|rain`, `?place=Sierra+Vista`, or `?postfx=0` to disable HDR bloom/scatter)

## What's New
- **Botanical Sierra / Calaveras canyon flora** (`src/sierraFlora.ts`, `src/sierraVerges.ts`): replaced faceted icosahedron crowns on `oak0`, `oak1`, `leaf0`, `leaf1`, `bendOak`, and `sage` with alpha-cutout leaf-sprig cards, soft shaded inner canopy cores, outward canopy-transferred normals, wind sway, backlit leaf SSS, and day/dusk/night/overcast haze parity (-29% to -40% tris on `bendOak`/`leaf0`).
- **Asymmetric headlights, wet puddles & sodium pools** (`src/ground.ts`, `src/roadLighting.ts`): US dual-beam projector cones (~38 m left / ~44 m right + shoulder spill), specular wet-road sodium streetlight streaks, dual wheel-path asphalt wear & intersection tire/oil toning, Fresnel rain-puddle sky reflections (`0.08–0.13` roughness), and animated rain ripples (`uWetness > 0.6`), keeping tar-sealant cracks matte.
- **California Botts' dots & CVC 22514 red hydrant curbs** (`src/arch/microProps.ts`, `src/arch/streetClutter.ts`, `src/lookdev.ts`): retro-reflective amber centerline & white lane-divider studs (`kitRoadMarker`, 10 tris) across two-way arterials and Calaveras Rd, plus red no-parking curb tinting within `4.6 m` of placed hydrants.

## Visual Proof
- `/Users/dbronnik/projects/milpitas/verification/step5-canyon-roads/`: `calaveras-bendoak-daylight.png`, `calaveras-bendoak-dusk.png`, `calaveras-east-night.png`, `rain-dusk-park-victoria.png`, `rain-daylight-ayer.png`, `wet-dusk-south-main.png`, `dusk-red-curb-hydrant-south-main.png`, `daylight-botts-dots-park-victoria.png`, `night-botts-dots-ayer.png`

## Rough Edges
- Live production (`drive.dbronnik.com`) serves Step 4 + Park Victoria pin & Calaveras wall fixes (`a3b9828`, Version ID `b6740d29-85d9-49c9-bc37-9f2063276191`) until Step 5 is deployed.
- Next recommended polish: **Step 6** (traffic turn signals/brake flare/oncoming canyon glare, rain tire spray & foothill dust FX, glowing hot brake rotors, ambient soundscape).
