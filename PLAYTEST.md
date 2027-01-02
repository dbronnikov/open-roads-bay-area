# Open Roads: Bay Area — Playtest Card

## Run It
`npm run dev` (append `?daylight`, `?night`, `?weather=wet|rain`, `?traffic=heavy`, `?handling=sim`, `?place=Sierra+Vista`, or `?car=evo9`)

## What's New
- **Living traffic lighting cues** (`src/traffic.ts`): staggered 1.45 Hz amber turn-signal blinkers, silhouette-aware CHMSL center stop bar + brake-light flare, oncoming canyon/dusk/night headlight glare streaks, and ground-projected twin-beam headlight pools across all traffic in zero extra draw calls.
- **Rain rooster tails, foothill dust & glowing brake rotors** (`src/effects.ts`): time-of-day tinted 4-wheel rain tire spray (`384`-puff pool), golden-ochre California dirt-shoulder dust plumes, and additive blackbody thermal brake rotor glow seated inside wheel hubs during `BRAKE HOT` descents (tested on `evo9` & `s2000`).
- **Ambient soundscape & cockpit-damped rain** (`src/sound.ts`, `src/main.ts`): smooth crossfade from subtle Milpitas urban hum to LFO-modulated foothill canyon wind + dusk/night cricket shimmer, plus richer rain droplet patter muffled inside the cockpit.

## Visual Proof
- `/Users/dbronnik/projects/milpitas/verification/step6-living-fx/`: `traffic-i880-night-lanes.png`, `traffic-i880-dusk.png`, `traffic-calaveras-night-oncoming.png`, `rain-spray-dusk-side34.png`, `rain-spray-daylight-side34.png`, `calaveras-dirt-dust-chase.png`, `hot-rotors-evo9-dusk-closeup.png`, `hot-rotors-s2000-dusk-closeup.png`

## Rough Edges
- Live production (`drive.dbronnik.com`) currently serves Step 5 (`7bb843c`, Version ID `29dd1411-df34-45ac-9921-8abde4555940`) until Step 6 is deployed.
- Pre-existing `r34gtr.glb` wheel asset includes an opaque gray rotor disc that partially occludes the glowing brake rotor ring (works cleanly on `evo9` and procedural `s2000`).
