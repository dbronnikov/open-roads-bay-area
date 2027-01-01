# Open Roads: Bay Area — Playtest Card

## Run It
`npm run dev` (append `?daylight`, `?night`, `?weather=wet|rain`, `?building=1137095336` for suburban ranch, or `?building=314942708` for strip-retail plaza)

## What's New
- Shared procedural architectural grammar, material/instancing/LOD contract (`Batches.updateLOD`), and 19-part instanced micro-prop kit (recessed 3D windows, stepped parapets, sloped awnings & metal blade canopies, rooftop HVAC RTUs & vents, unlettered backlit fascia/blade signage, beveled 3D street curbs, parking wheel stops, bollards, hydrants, utility cabinets, mailboxes, planters, trash bins, downspouts).
- Pilot Archetype 1 (`california-ranch`, ~14.7k homes): deep recessed windows with mullions/shades/shutters, sculpted garage portals with coach lanterns, porch planters, gable & roof vents, corner downspouts, side AC units, and curbside mailboxes.
- Pilot Archetype 2 (`strip-retail`, ~800 commercial/plaza lots): sunken stepped parapets with coping, LiDAR-sampled rooftop HVAC clusters, unified pilaster & masonry wainscot bays, fabric/metal storefront canopies, time-of-day backlit sign cabinets, rear service doors, and sidewalk/lot micro-clutter.
- Frozen archetype registry & automated contract audit (`scripts/arch-check.mjs` wired into `npm test`) ready for Step 2b parallel expansion of the remaining 4 California building archetypes.

## Visual Proof
- `/Users/dbronnik/projects/milpitas/verification/step2a-arch/daylight-ranch.png` & `dusk-ranch.png` & `night-ranch.png`
- `/Users/dbronnik/projects/milpitas/verification/step2a-arch/daylight-retail-abel.png` & `night-retail-abel.png` & `dusk-retail-town.png`
- `/Users/dbronnik/projects/milpitas/verification/step2a-arch/daylight-rooftops-abel.png` & `daylight-retail-calaveras.png`

## Rough Edges
- Remaining 4 archetype slots (`tilt-up-industrial`, `garden-apartments`, `civic-campus`, `mobile-home`) currently run on the shared Step 2a base fallback grammar pending Step 2b specialized modules.
- Residential triangle count on dense Lacey Drive rose from ~806k (Step 1) to ~1.12M due to 3D recessed window casing depth; legacy `smoke:commerce` / `smoke:parking` scripts retain pre-existing sim-handling launch-distance drift.
