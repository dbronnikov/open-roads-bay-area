# Open Roads: Bay Area — Playtest Card

## Run It
`npm run dev` (append `?daylight`, `?night`, `?weather=wet|rain`, `?building=1137095336` for suburban ranch, `?building=314942708` for strip-retail plaza, or `?building=1137090659` for sloped foothill curbs)

## What's New
- Shared procedural architectural grammar, PBR material/instancing/LOD contract (`Batches.updateLOD` + `shapeOriented`), and 19-part instanced micro-prop kit (Z-fight-free recessed 3D windows, closed-cap stepped parapets, proportional awnings & modular metal canopies, rooftop HVAC RTUs & vents, backlit fascia/blade signage, grade-pitched 3D street curbs, parking wheel stops, bollards, hydrants, sidewalk-clear PG&E cabinets, mailboxes, planters, trash bins, downspouts).
- Pilot Archetype 1 (`california-ranch`, ~14.7k homes): recessed windows with mullions/shades/shutters, sculpted garage portals with coach lanterns, porch planters, gable & roof vents, deduplicated corner downspouts, rear/side AC units, and curbside mailboxes.
- Pilot Archetype 2 (`strip-retail`, ~800 commercial/plaza lots): geometrically matched front pediments with closed end-caps, LiDAR-sampled rooftop HVAC clusters, unified pilaster/wainscot bays (with clean rear service-door cutouts), proportional canopies & sign cabinets, and door-clear storefront micro-clutter.
- Frozen Step 2b-ready archetype registry (`src/arch/contract.ts`, `src/arch/registry.ts`), office-suite ground-floor parity, and strengthened automated contract audit (`scripts/arch-check.mjs` wired into `npm test`).

## Visual Proof
- `/Users/dbronnik/projects/milpitas/verification/step2a-arch/daylight-ranch.png`, `daylight-spawn.png`, `daylight-retail-abel.png`, `dusk-retail-town.png`, `daylight-rooftops-abel.png`
- `/Users/dbronnik/projects/milpitas/verification/step2a-review-fixed/hill-seacliff.png`, `office-hpe.png`, `fallback-industrial.png`, `center-crescent.png`

## Rough Edges
- Remaining 4 archetype slots (`tilt-up-industrial`, `garden-apartments`, `civic-campus`, `mobile-home`) run on the aligned Step 2a base fallback grammar pending dedicated Step 2b specialized modules.
- Legacy `smoke:commerce` / `smoke:parking` scripts retain pre-existing sim-handling launch-distance drift; dense residential Lacey Drive renders ~1.09M tris desktop / ~861k mobile.
