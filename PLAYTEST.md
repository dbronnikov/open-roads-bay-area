# Open Roads: Bay Area — Playtest Card

## Run It
`npm run dev` (append `?daylight`, `?night`, `?weather=wet|rain`, `?traffic=heavy`, `?handling=sim`, `?place=Sierra+Vista`, or `?car=evo9`)

## What's New
- **Fixed canyon traffic pile-up at E Calaveras Blvd & Piedmont Rd** (`src/traffic.ts`): corrected the reverse-direction `buildCanyonRoutes()` modulo bug that collapsed all 4,131 reverse loop rows onto node `65447190` (`(1032.7, -297.4)`), added smooth `dirClearance` fade-out before one-way divided Piedmont segments, and switched canyon height probes to `tryRoadHeight()` with finite checks.
- **Anti-pileup traffic regression checks** (`scripts/traffic-check.mjs`): verifies zero stuck vehicles across freeway, arterial, and canyon loops, both canyon directions spanning the foothills, >=95% paved placement, and zero stacked rendered vehicles at the reported intersection.
- **Living traffic lighting cues & Step 6 FX** (`src/traffic.ts`, `src/effects.ts`, `src/sound.ts`): staggered amber turn signals, CHMSL center stop bar + brake flare, rain tire spray, dirt-shoulder dust, hot brake rotor glow, and ambient canyon/rain audio.

## Visual Proof
- `/Users/dbronnik/projects/milpitas/verification/canyon-traffic-fix/`: `calaveras-piedmont-t0.png`, `calaveras-piedmont-t3.png`, `calaveras-piedmont-t6.png`
- `/Users/dbronnik/projects/milpitas/verification/step6-living-fx/`: `traffic-i880-night-lanes.png`, `rain-spray-dusk-side34.png`, `calaveras-dirt-dust-chase.png`

## Rough Edges
- Live production (`drive.dbronnik.com`) currently serves Step 5 (`7bb843c`, Version ID `29dd1411-df34-45ac-9921-8abde4555940`) until Step 6 is deployed.
- Pre-existing `r34gtr.glb` wheel asset includes an opaque gray rotor disc that partially occludes the glowing brake rotor ring (works cleanly on `evo9` and procedural `s2000`).
