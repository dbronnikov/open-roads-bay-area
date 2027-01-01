# Open Roads: Bay Area — Playtest Card

## Run It
`npm run dev` (append `?daylight`, `?night`, `?weather=wet|rain`, `?building=39041662` tilt-up industrial, `?building=1041577151` garden apartments, `?building=642009803` civic school, `?building=1137119602` church sanctuary, `?building=1137095336` ranch, or `?building=314942708` strip retail)

## What's New
- **All 6 Milpitas architectural archetypes specialized** (`src/arch/registry.ts`, zero fallback usage across 16,404 buildings): added `tilt-up-industrial` (365 lots: precast panels/pilasters, ribbon glazing, pediment crowns, rooftop RTUs, rear roll-up loading docks with rubber bumpers & bollards), `garden-apartments` (148 lots: projecting multi-story balconies, patio sliders, glazed lobby portals, stucco piers), `civic-campus` (166 lots: low-eave schools & church/temple sanctuaries with colonnades, sun-visors & entry portals), and `mobile-home` (254 lots: split skirting, retro sloped window awnings, entry porches & curbside mailboxes).
- **Curved curbs & street/parking micro-clutter** (`microProps.ts`, `streetClutter.ts`, `parkingScene.ts`): 5 new instanced/LOD kit parts (`kitBench`, `kitBikeRack`, `kitNewsRack`, `kitCartCorral`, `kitDumpsterEnclosure`), smooth curved bend & cul-de-sac 3D curbs (Yampa Ct, Rosegarden Ct, Seacliff Dr), sidewalk-clear arterial furniture, and 425 cart corrals + 119 screened CMU dumpster enclosures across Milpitas parking lots.
- **Verification**: `npm run build` + all 11 `npm test` suites (incl. extended `scripts/arch-check.mjs`), 26/26 Step 2b 1440×900 visual QA renders, 7/7 collision-free drive checks (`0 bumps / 0 resets`), and mobile telemetry (`173–237` draw calls, `530k–725k` tris).

## Visual Proof
- `/Users/dbronnik/projects/milpitas/verification/step2b-arch/`: `daylight-industrial-front.png`, `daylight-industrial-docks.png`, `dusk-apartments-balconies.png`, `daylight-apartments-entry.png`, `daylight-civic-school.png`, `daylight-civic-church.png`, `daylight-mobile-home.png`, `daylight-mobile-home-entry.png`
- Curbs, furniture & parking: `daylight-curbs-yampa.png`, `daylight-curbs-rosegarden.png`, `daylight-furniture-south-main.png`, `daylight-furniture-dixon.png`, `daylight-parking-clutter.png` (`telemetry.json` alongside)

## Rough Edges
- Pre-existing async district-load race in `scenery.ts` / `dixonRestaurant.ts` can occasionally fire when cold-loading a deep-link directly inside `west-northwest` before `core-landmarks` finishes registering shared display textures (normal driving/navigation into northwest Milpitas is unaffected).
- Legacy `smoke:commerce` / `smoke:parking` scripts retain pre-existing sim-handling launch-distance drift; dense Amalfi Loop multi-story apartments peak at ~1.22M tris desktop (~725k tris mobile).
