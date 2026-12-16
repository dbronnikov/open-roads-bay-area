# Project guide for contributors and coding agents

## Architecture

The app is a Vite/TypeScript/WebGL game. Runtime code lives in `src/`; offline import and validation tools live in `scripts/`; frozen intermediate inputs and audit reports live in `data/`; browser-served generated assets live in `public/data/`.

## Map expansion workflow

The current map was assembled as a reproducible offline pipeline:

1. Clip public OpenStreetMap extracts to the city and playable buffer (`roads_clip.py`).
2. Import roads, paths, bridges, rails, and place metadata (`roads.py`, `rail_import.py`, `business_import.py`).
3. Add elevation from USGS 3DEP and derive terrain (`elevation.py`).
4. Import parking geometry and produce parking plans (`parking_import.py`, `parking_plan.py`).
5. Import traffic controls from OSM and supplement them with documented public city records and visual evidence (`controls_import.py`, `stop_evidence.py`).
6. Derive building heights, roofs, canopy, and colors from the documented lidar/aerial inputs (`lidar.py`, `fit_roofs.py`, `canopy.py`, `roof_colors.py`).
7. Run `npm run bake` to produce the frozen runtime data, then validate with `npm test`.

The exact source hashes, counts, attribution, and limitations belong in the relevant manifest under `data/`. Do not commit raw PBF/XML/lidar/imagery downloads; use a local cache outside the repository.

## Source-of-truth rules

- Edit import scripts or frozen input/edit files for data corrections; do not hand-edit large generated runtime JSON unless the pipeline explicitly treats it as an input.
- Keep public venue and street labels approximate and sourced. Avoid publishing private residential details.
- Use stable IDs and preserve existing coordinate/projection conventions.
- For custom landmarks, put geometry in a focused `src/*` module and add a check or smoke path if it affects navigation or interaction.

## Validation

At minimum, run `npm run build` and the narrowest relevant check. For map/data changes, run `npm test`; for interaction changes, run the relevant `npm run smoke:*` command. Report commands and results in the PR.

## Privacy and provenance

This is a public repository. Never add a contributor's address, home, face, vehicle plate, private photo, private scan, secret, or personal metadata. Public map data must retain its required attribution and license notices. When uncertain, stop and ask a maintainer before importing it.
