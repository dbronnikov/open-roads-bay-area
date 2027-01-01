# Open Roads: Bay Area — Playtest Card

## Run It
`npm run dev` (append `?daylight`, `?night`, `?weather=wet|rain`, `?postfx=0` to disable HDR bloom/scatter, `?building=314942708` Abel Plaza signs, or `?building=174702118` Town Center signs)

## What's New
- **Wooden utility poles, transformers & catenary power lines** (`src/arch/microProps.ts`, `src/arch/streetClutter.ts`): creosote PG&E distribution poles (`kitUtilityPole` + `lowGeo`, behind sidewalks `margin >= 2.02`), pole-mounted oil-cooled transformers (~25%), and 4 merged catenary wire ribbons per span (3 top + 1 telecom, `>= 7.3 m` primary / `>= 5.9 m` telecom clearance). Only poles with `>= 1` connected span are emitted (zero orphan bare poles).
- **Flush storm-drain grates & manhole covers** (`src/arch/microProps.ts`, `src/arch/streetClutter.ts`): dark cast-iron curb-gutter grates (`kitDrainGrate`) and travel-lane manhole covers (`kitManholeCover`), grade-pitched flush to road slope across all curbed streets.
- **Real OSM backlit business fascia signage** (`src/arch/signAtlas.ts`, `src/shopfronts.ts`, `src/lookdev.ts`): packs real `directory.json` `m.name` records into per-192m-cell power-of-two `CanvasTexture` atlases with category-harmonized palettes and time-of-day backlit HDR glow inside `kitSignBox` cabinets. (Pedestrians intentionally excluded.)

## Visual Proof
- `/Users/dbronnik/projects/milpitas/verification/step4-living/`: `daylight-sign-abel-north.png`, `daylight-sign-abel-east.png`, `daylight-sign-town-center.png`, `dusk-sign-abel-north.png`, `night-sign-abel-north.png`, `dusk-sign-town-center.png`, `daylight-poles-dixon-landing.png`, `daylight-drains-manhole-south-main.png`, `daylight-drains-manhole-ayer.png`

## Rough Edges
- Live production (`drive.dbronnik.com`) currently serves Step 3 (`a9c7963`, Version ID `b78761c6-e6c1-4cc8-9d1f-a97bfefd5fc7`) until Step 4 is deployed to Cloudflare prod.
- Catenary spans chain within each 192m cell boundary, so single poles straddling cell edges are pruned to avoid orphan wire-less poles.
