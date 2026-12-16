# Open Roads: Bay Area

Open Roads: Bay Area is an open-world driving game built from public Bay Area data.

This project is open to contributions. See [CONTRIBUTING.md](CONTRIBUTING.md) for the PR workflow, [AGENTS.md](AGENTS.md) for the map/data pipeline and privacy rules, and [LICENSE-DATA.md](LICENSE-DATA.md) for source-specific licensing. The original software code is MIT-licensed.

Drive freely from Ayer Street near Park Victoria and East Calaveras. There are no mandatory turns, laps or timers. Press **M** to [see the whole city](city-map.png).

## Play

From the project folder, run this command and open the printed localhost URL.

```sh
npm start
```

The local server needs Node with npm. The game needs a WebGL 2 browser with gzip decompression support. Tested on macOS with Node 25 and Chrome. No install, build, account or data download is needed to play. The server uses only Node built-ins, binds to 127.0.0.1 and tries port 4173 first. Stop it with Control-C.

### Milpitas City Hall

[Open City Hall](http://127.0.0.1:4173/?building=157811593) on the local server, or press **M**, search for **City Hall** or **455 E Calaveras Blvd**, select **Milpitas City Hall** and choose **View building**. If the server uses a different port, use the port it prints.

From the [street](city-hall.png), use **C**, **←** or **→** to see the [fountain](city-hall-plaza.png), [whole block](city-hall-block.png) and [water garden](city-hall-garden.png). On a [phone](city-hall-phone.png), tap the button with the next view’s name. Drag to look around or orbit the block, scroll to zoom, and double-click to reset. Press **H** to hide the controls. **Drive from here** returns you to the adjacent access road.

The roof, curved wings, entrance plaza and shoreline follow [2020 Santa Clara County lidar](https://www.fisheries.noaa.gov/inport/item/64802). The screen above the rotunda rises about 23 m over the landing. Compare the [facade at dusk](https://studios.imgix.net/img/hero-images/assets/uploads/Milpitas_Hero_Desktop_Facade.jpg?q=80&w=1400), [pedestrian approach](https://studios.imgix.net/img/gallery-images/assets/uploads/Milpitas_Half_Width_main_pedestrian_way.jpg?q=85) and [spillway](https://studios.imgix.net/img/gallery-images/assets/uploads/Milpitas_Half_Width_Water_feature.jpg?q=85) in the STUDIOS photographs. The photographs are visual references only. The building is an exterior model. The visible lobby, rear glazing, lighting and planting are estimates. The statue, plaque and flags are simplified.

After a build, run `npm run smoke:city-hall` to check the map, previews and return to driving in Chrome.

### Milpitas Station and the trains

Press **T** to visit [Milpitas Station](rail-station.png). To drive there from Ayer Street, press **M**, search for **BART** and choose **Set route**. The route ends on South Milpitas Boulevard. The map also lists **Milpitas Light Rail** and **Milpitas Freight Yard**. Blue lines show BART, orange lines show light rail and dashed gray lines show freight tracks.

Explore the [concourse](rail-hall.png) and [side platforms](rail-platform.png), then choose **Follow BART** to follow a southbound train or **Track view** to see the entire run from the front. The slider moves along the ride. Try [the approach to the station](http://127.0.0.1:4173/?rail=follow&time=218) to see a [Berryessa-bound train](rail-stop.png) pull in. Replace 4173 with the port printed by the server if needed.

Drag to look around, scroll to zoom and double-click to reset the view. Use **←** and **→** to switch cameras, **H** to hide the controls and **Pause** to freeze the trains. **Drive** or **Esc** puts you on the street near the selected site. Opening a rail view replaces your driving route.

The ride covers the part of the line inside the game and loops at the map edge. Each of the two BART main tracks runs about 6.96 km. The model also includes three crossovers, a storage siding, 9.18 km of [VTA light rail track](rail-vta.png) and 44.29 km of Union Pacific track, including 31 [yard tracks](rail-yard.png). Track lengths count parallel tracks separately.

Track and platform outlines use [OpenStreetMap](https://www.openstreetmap.org/copyright). Elevations interpolate terrain and the [VTA grade separations](https://www.vta.org/projects/bart-sv/phase-i/building-benefits). The station draws on [VTA’s description](https://www.vta.org/projects/bart-sv/phase-i/milpitas), [station art](https://www.vta.org/public-art-bart-silicon-valley-phase-i-stations) and [BART platform information](https://www.bart.gov/stations/mlpt). The vertical profiles, architecture and finishes are estimates. BART and light rail use compressed schedules. Freight trains stay parked. The game does not simulate collisions between cars and trains.

### Stop signs and traffic lights

Look for the [stop sign on Ayer Street](stop-ayer.png), then head north on Park Victoria. At East Calaveras, watch the lights change from [green](signal-green.png) to [yellow](signal-yellow.png) to [red](signal-red.png). Continue to the [all-way stop at Kennedy](stop-kennedy.png). The lights pause when you open the map. You decide when to brake.

| Modeled feature | Inside Milpitas | Including the playable buffer |
|---|---:|---:|
| Stop signs | 1,235 | 1,347 |
| ALL WAY plaques | 116 | 121 |
| Signalized intersections and crossings | 106 | 116 |
| Incoming approaches with signals | 359 | 407 |
| Signal heads, including pole-mounted repeaters | 1,104 | 1,257 |
| Separate ramp meter sites | 5 | 7 |

The [coverage report](data/controls-check.json) separates the sources. Inside Milpitas, 233 stop signs use OpenStreetMap tags and two use city records. Another 181 rely on aerial pavement markings and 819 are estimates based on the road layout. Faded paint, shadows and parked cars can obscure markings. Some signs may be missing or misplaced.

The [signal inventory](public/data/controls.manifest.json) matches all 72 signal entries in the [June 2026 City Council project list](https://cities-index.com/milpitas/2026-06-16-city-council/agenda-packet-part-8.html), Exhibit A, Table 1. Some driveway names, the repeated Ranch label and the Barber Lane crossing required approximate matches. Other sites come from mapped signals, signalized crossings and aerial review. Where a Ranch Drive exit had conflicting stop and signal tags, the game uses the signal. The number of heads, pole positions and timing are simulated. Each phase includes yellow and a two-second interval with all lights red. Ramp meters alternate red and green.

### Freeway drives

Press **M**, search for one of these places and choose **Start here**. Each link opens the local game on port 4173. If the server prints another port, use that port instead.

[Aerial view of I-880 and CA-237](freeway-interchange.png) · [Southbound beneath the flyovers](freeway-underpass.png)

| Start | What to try |
|---|---|
| [I-880 North](http://127.0.0.1:4173/?place=I-880+North) | Set a route to Ayer Street and follow the overhead signs toward exit 8B. [View](freeway-880.png) |
| [I-880 Flyover](http://127.0.0.1:4173/?place=I-880+Flyover) | Follow the elevated connector over the interchange toward westbound CA-237. [View](freeway-flyover.png) |
| [Calaveras Loop Ramp](http://127.0.0.1:4173/?place=Calaveras+Loop+Ramp) | Take the tight loop onto southbound I-880. |
| [I-680 South](http://127.0.0.1:4173/?place=I-680+South) | Drive past the foothills and take Jacklin Road back into town. |
| [CA-237 East](http://127.0.0.1:4173/?place=CA-237+East) | Follow the interchange into Milpitas. [View](freeway-237.png) |

The map also lists **I-680 North**, **I-880 South** and **CA-237 West**. Four mainline ends at the map edge reset you on the opposite carriageway. Directions follow the one-way network and never use these resets. The western map boundary cuts off the next CA-237 interchange, so you can't route from Ayer Street to the eastbound start or back to town from the westbound start or flyover.

The map includes 28.75 km of freeway carriageways and 39.01 km of ramps. Directions, lane counts and destinations come from OpenStreetMap where available. Travel lanes use a nominal width of 3.6 m. Bridge heights follow reconstructed approaches. Paint, signs, structures and lighting are approximations. Passing traffic slows behind your car and has no collision physics.

### Choose a car

Press **G** or tap **Garage** from the road or map. Pick a car with the arrows or the list and drag the preview to rotate it. **Enter** or **Drive** confirms. **Esc** or **Back** cancels. Switching cars stops you in place and keeps your route. The game starts with the S2000 and remembers your last choice when browser storage is available.

The [garage](garage.png) includes the Scion FR-S, Honda S2000, BMW 135i Convertible, E46 M3, E90 M3, 2026 Rivian R1S Quad Motor, BMW Z3 M Coupe, Toyota Prius, Audi e-tron SUV, Mazda MX-5 Miata and Toyota Tundra CrewMax.

The [front and rear gallery](lineup.png) shows the models used in both the garage and the chase camera. After a build, run `node scripts/vehicle-preview.mjs` to regenerate the gallery in Chrome. The [body profiles](src/cars/shape.ts), [wheels](src/cars/wheels.ts) and [finishes](src/cars/finish.ts) can be adjusted independently of the handling settings.

Try a U-turn in the Miata and the Tundra, then accelerate and lift off in the Prius and the R1S. The [vehicle settings](src/vehicles.ts) control power, drag, braking, weight, grip, steering and body roll. Models and tuning are stylized approximations. The garage times 0–60 mph with the game's physics on flat pavement. Turning radius refers to the outside front tire at full lock.

### Touch controls

Open [Milpitas After Hours](https://milpitas-after-hours.neighborlyfolio130.chatgpt.site/) on a phone or tablet in either orientation. Use a browser with WebGL 2 and gzip decompression support.

- Steer with the left arrows. Hold **Gas** on the right. Slide a thumb between buttons to switch direction or pedal. Hold **Brake** after stopping to reverse. Tap **Drift** while turning to slide.
- Tap **Map** to pause. Drag, pinch to zoom and tap a road or building. Search for a street or store, then choose **Set route** for directions or **Start here** to move there.
- Use the speaker and camera buttons to mute and change the chase view. Tap the circular arrow to reset on the current road or hold it for a second and release to return to Ayer Street.

### Keyboard controls

| Controls | Action |
|---|---|
| W / ↑, A / ←, D / → | Accelerate and steer |
| S / ↓ | Brake, then hold at rest to reverse |
| G | Open the garage |
| Space | Handbrake. Release and countersteer to recover a slide. |
| R / Shift-R | Reset on the current road / return to Ayer Street |
| C / H / F | Chase distance / driving HUD / sound |
| T | Visit Milpitas Station or switch train cameras |
| M or Esc | Open the map or resume. Esc also exits while typing. |

Click the minimap or press **M**. Drag to pan, scroll to zoom and click any road, including unnamed stretches. Search by street, shopping center or store name. **Start here** moves the car there. **Set route** keeps you where you are and adds directions. Use **Clear active route** to go back to free driving. Zoom in for one-way arrows and building outlines.

### Find a business or gas station

Press **M**, then choose **Fuel**, **Centers**, **Food**, **Shops** or **More**. Search by name or address. Select a center to browse its tenants, or zoom in and click a business label. For a direct start, append `?place=Home%20Depot`, `?place=Koi%20Palace` or `?place=gas-12` to the server URL.

Try the [Home Depot entrance](commerce-depot.jpg), [Ulferts Center](commerce-koi.jpg) or [Marathon pump lane](commerce-marathon.jpg). The [commerce audit](data/commerce-audit.md) documents the 1,196 venues, 82 commercial groups and 18 public stations. The [fuel notes](data/fuel-audit.md) list each location. Business names and placements may differ from current signage. LED prices are fictional.

### Shopping centers and parking

Open **Map** and search for [Great Mall](parking-mall.png), [Ocean Supermarket](parking-ocean.png), [Hashi Market, formerly Marina Grocery](parking-marina.png) or [Safeway](parking-safeway.png). Choose **Set route** to drive in from the street, or **Start here** to begin in the lot facing the storefront. Zoom in on the [map](parking-map.png) to see aisles and individual spaces. Click an aisle to choose your own destination.

Follow the arrows, turn into an empty stall, brake to a stop and hold **S** or **Brake** to back out. **R** returns you to a nearby lane. Parked cars, columns, cart returns and planted islands are solid. Try **Great Mall South** for another entrance or **Great Mall Garage** to drive under the [east garage](parking-garage.png). Only the ground floor is playable.

There are 17 curated shopping destinations with in-lot starts, including **99 Ranch Market**, **Target**, **Seafood City**, **The Home Depot**, **Walmart Supercenter** and **Best Buy**. To start in a lot when loading the game, append `?place=Great%20Mall` or `?place=Ocean%20Supermarket` to the server URL.

### See a building

Click a teal outline on the [zoomed map](building-map.png) and choose **View building**. The swatch shows the estimated roof color before dusk lighting. **See the block** switches to an elevated view. **M** returns to the map nearby. **Drive from here** or W starts driving on the adjoining street. Selecting a preview moves the car and clears the current route.

Try **McCarthy Boulevard** for a drive over West Calaveras, **East Tasman Drive** via Great Mall Parkway, or **Ed Levin County Park** for the foothills. The uphill road continues past Downing to a signed, fictional turnaround. Press R there to face downhill.

## Coverage and limits

- [Parking data](public/data/parking.json) · [Parking checks](data/parking-check.json). The parking layer links 286.28 km of service drives and aisles to streets at 1,198 shared map nodes. It combines 187 mapped parking outlines, drive aisles and estimated pavement at selected centers. Stall spacing, occupancy, planting, lighting, entrances and signs are interpretations. Access depends on the mapped connections and vehicle access tags. Some service links beneath bridges without separate decks are omitted.

- [Street audit](data/coverage.json) · [OSM selection and in-city names](public/data/roads.manifest.json). The December 11, 2026 Geofabrik Northern California extract covers 12,144 eligible segments intersecting the Milpitas boundary, with 369.82 km of centerlines inside it. The 300 m buffer brings the playable total to 914 searchable street names and 419.28 km. Divided carriageways count separately in distances.
- The street inventory includes residential streets, arterials, freeways, ramps, named service roads and connected alleys. The separate parking layer adds customer access drives and aisles. Street-to-street directions stay on public roads. Coverage reflects OpenStreetMap tags. Roads crossing the map edge terminate at original nodes.
- The search points for 815 in-city streets have routes both ways from spawn. **Boetcher Lane, Sobeck Lane and Warner Lane** are isolated in the source. Use **Start here** to visit. At the outside edge, the one-way network also prevents some trips to Kruse Drive or back from Fremont Boulevard, Seely Avenue and Southbay Freeway. Directions honor one-way segments. Turn restrictions and traffic laws are not simulated.
- [Source manifest](public/data/manifest.json) · [Elevation](public/data/elevation.manifest.json) · [Buildings](public/data/buildings.manifest.json). Four shared OSM nodes verify the divided Park Victoria × East Calaveras junction. Node 3707882184 anchors the WGS84 local meter grid. USGS 3DEP 1 m bare-earth tiles from Santa Clara County (2020) and Alameda County (2021) were sampled on a roughly 7 m grid, then smoothed along roads and blended into 2 m terrain triangles at 1× vertical scale. The car samples those triangles or the appropriate elevated bridge deck. Deck heights are reconstructed from approaches.
- The game streams nearby scenery in 192 m cells. Collisions, road widths, lane markings and distant hills are approximate. Longer jumps can pause briefly while scenery loads.

### Building detail

[Building audit](data/building-check.json) · [Lidar](data/lidar-manifest.json) · [Roof geometry](data/roof-shapes-manifest.json) · [Color](data/roof-colors-manifest.json) · [Trees](data/canopy-manifest.json)

| Feature | Inside Milpitas | Including 360 m scenery buffer |
|---|---:|---:|
| OSM footprints | 14,012 | 16,432 |
| Rendered buildings | 14,001 | 16,421 |
| Lidar-derived height | 13,942 | 16,311 |
| Fitted roof geometry | 13,386 | 15,524 |
| Sampled roof color | 13,990 | 16,344 |
| Street previews from the street layer | 13,016 | 14,585 |

Height is the 99th percentile of 2020 roof returns above estimated local ground. The game anchors each model to its terrain. Fitted roofs preserve measured ridges, slopes and height steps. Inside the city, 598 buildings use simpler roofs and 17 retain custom landmark models. The bake compressed 514 outlines near road edges and skipped 11 that would overlap roads or the custom gas station. The map retains their original outlines. Previews require a ground-level road or aisle within 45 m of the mean of the outline vertices. The table counts street access alone.

Roof color is a filtered median of 2022 aerial pixels inside each outline. Walls, garage placement, doors, windows, landscaping and lighting are inferred. Trees use 26,482 possible canopy positions across the buffered area, culled around driveways and supplemented by decorative plantings. Species and trunks are illustrative. The different survey dates, coordinate alignment, obstructions and remodeling can all affect resemblance. No Google or street-level imagery, address list or raw aerial photographs are included.

## Verification

`npm test` checks the [rail inventory](data/rail-manifest.json), track joins, grades and 128 road crossings. After building, `npm run smoke:rail` repeats the [Chrome trip to the station](data/rail-browser.json), visits seven rail views, checks the ride controls at five screen sizes and drives away. To regenerate the track data after the road bake, run `uv run scripts/rail_import.py --source data/roads.osm --pbf data/roads-region.osm.pbf` using the same XML extract and regional PBF as the streets.

Run `npm test` to check control sources, approach directions, pole clearance and signal cycles. After building, `npm run smoke:controls` repeats the [Chrome test](data/controls-browser.json) at Ayer, Kennedy, East Calaveras and [Jacklin](signal-jacklin.png). It checks the three light states, pausing, a trip across town and a [portrait phone view](stop-phone.png).

[Freeway checks](data/freeway-check.json) sample all six carriageways lane by lane at intervals of 50 cm or less and exercise all four map-edge returns. Run `npm run smoke:freeway` after building to repeat the [Chrome drives](data/freeway-test.json). These cover eight starts, map search, exit directions and five drives to Ayer Street.

[Parking drives in Chrome](data/parking-browser.json) cover routes from Ayer Street to all 17 shopping destinations. At Safeway and Great Mall Garage the test also steers into a marked stall, brakes, waits more than four seconds and reverses into the aisle. Run `npm run smoke:parking` after building to repeat these checks.

Run `npm test` for handling checks across the fleet. After a build, `npm run smoke:garage` tests switching, saved choices, acceleration, and keyboard and touch controls in Chrome.

[Chrome test](data/browser-test.json) · [Driving screenshot](gameplay.png) · [Geometry and heights](data/verification.json)

The 1440 × 900 test selects a representative residential footprint, switches between both views and drives away. It also accelerates in real time, then uses controlled time for keyboard braking, reverse, handbrake drift, camera, off-road resets, automatic recovery, map selection and fast travel. Three accelerated browser drives use digital control inputs without repositioning the car mid-drive.

| Drive from Ayer Street | Distance driven | Result |
|---|---:|---|
| McCarthy Boulevard via West Calaveras | 5.09 km | Crossed the overpass and stopped at the selected street |
| East Tasman via Abel, Machado, Thompson and Great Mall Parkway | 5.53 km | Crossed both Calaveras and Tasman decks and stopped at the destination |
| Park Victoria, Kennedy, Evans, East Calaveras, back to Evans and up Calaveras Road | 9.10 km | Completed the old neighborhood route in 3 min 16 s and continued to the turnaround |

All three finished without impacts or resets. A separate test hit the turnaround barrier, reset and departed downhill. No console errors, failed loads or external requests were observed. Automated checks covered all 914 search placements, 1,828 route attempts, 1,717 junctions, 96 grade-separated crossings, 523 dead-end resets and 164,748 terrain triangle comparisons. The main climb peaks at 14.09%. Individual streets were checked by data and geometry, with sample drives in Chrome. Safari and sustained frame rate were not tested.

| Location | USGS (m) | Game (m) |
|---|---:|---:|
| Ayer Street spawn node | 15.42 | 15.45 |
| North Park Victoria × East Calaveras | 17.47 | 17.44 |
| Great Mall Drive × Great Mall Parkway | 11.34 | 11.31 |
| Dixon Landing × North Milpitas | 10.32 | 10.30 |
| East Tasman × McCarthy | 8.38 | 8.39 |
| Evans × East Calaveras | 39.41 | 39.37 |
| Calaveras × Downing | 123.58 | 123.68 |
| Game turnaround | 228.85 | 228.52 |
| **Net climb from Evans** | **189.44** | **189.15** |

Heights are meters NAVD88. The full report includes 11 sample locations and the unrounded climb calculation.

## Development and credits

With Node 24 or 25, use `npm ci`, then `npm run bake && npm run build && npm test`. The bake reads separate frozen layers from `src/generated/`. Use `npm run dev` for Vite. With Chrome installed, `npm run smoke` regenerates the browser report and screenshots.

Optional online reimport uses Python with osmium, Shapely 2, Pillow and curl. Run `python3 scripts/roads_clip.py` (or supply `--pbf /path/to/norcal.osm.pbf`), then `python3 scripts/roads.py`, `python3 scripts/buildings.py` and `python3 scripts/elevation.py`. The saved city boundary is in `data/roads-city.json`. The release omits raw PBF and XML caches. Newer snapshots may require rechecking OSM IDs, bridge profiles and landmark positions.

For a parking refresh, use the same XML crop and regional PBF as the street import. Run `python3 scripts/parking_import.py --source /path/to/roads.osm --pbf /path/to/norcal.osm.pbf`. Run `npm run bake` for the current street and building geometry, then `python3 scripts/parking_plan.py` with Shapely 2 and Python 3.10 or newer. Rebuild with `npm run bake && npm run build && npm test`. The normal offline build already contains both frozen parking files.

To refresh traffic controls, run `python3 scripts/controls_import.py --source /path/to/roads.osm` with the same XML crop as the streets. Run `python3 scripts/stop_evidence.py --cache /path/to/naip` with the roof color dependencies to estimate pavement markings from 2022 USDA NAIP imagery. Review [street and driveway matches](scripts/signal-sites.mjs) if OSM node IDs have changed. Then run `npm run bake && npm run build && npm test`. The frozen inputs contain tags and scores, so the normal build works offline.

The building upgrade uses frozen inputs. To refresh them, run `python3 scripts/roof_colors.py` with NumPy, Pillow, Shapely 2 and curl. For the lidar pass use [uv](https://docs.astral.sh/uv/) and a shared cache outside the project. The 93 public tiles alone total about 10.8 GB.

```sh
uv run scripts/lidar.py --cache ../milpitas-lidar
uv run scripts/fit_roofs.py --cache ../milpitas-lidar
uv run scripts/canopy.py --cache ../milpitas-lidar
npm run bake && npm run build && npm test
```

The [2020 Santa Clara County lidar](https://www.fisheries.noaa.gov/inport/item/64802) comes from Sanborn Map Company, Inc., USGS 3DEP and NOAA Digital Coast. The [2022 USDA NAIP imagery](https://data.ca.gov/@california-department-of-fish-and-wildlife/naip-2022-60cm-california) comes via the California Department of Fish and Wildlife. The California catalog lists Creative Commons Attribution. The color importer reduces the imagery to numeric estimates per footprint. The same survey informed the estimated edges of several parking lots.

Street, parking and building data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), via [Geofabrik](https://download.geofabrik.de/north-america/us/california/norcal.html). The OSM data and adapted databases are supplied under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/) with source layers and transformation scripts. Elevation credit goes to the U.S. Geological Survey, The National Map, [3D Elevation Program](https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer), public domain. [Bundled notices](public/licenses/) cover Three.js, Barlow, Barlow Condensed and IBM Plex Mono.
