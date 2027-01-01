# Open Roads: Bay Area

Drive freely through the Bay Area starting from Ayer Street near Park Victoria and East Calaveras in Milpitas. There are no mandatory turns, laps or timers in free roam, plus 8 time-trial courses when you press **B**. Press **M** to [see the whole city](city-map.png).

## Play

From the project folder, install dependencies, build, and start the local server, then open the printed localhost URL.

```sh
npm ci && npm run build && npm start
```

For local development with hot reload, run `npm run dev` instead. The build and server need Node 24+ with npm, and the game needs a WebGL 2 browser with gzip decompression support. Tested on macOS with Node 24/25 and Chrome. Once built, `npm start` uses only Node built-ins with no account or data download needed, binds to 127.0.0.1 and tries port 4173 first. Stop it with Control-C.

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

The [gameplay inventory](public/data/controls.manifest.json) retains 1,235 stop approaches inside Milpitas and 1,347 in the playable area. Physical signs require a separate installation record. The [sign inventory](public/data/sign-survey.json) includes 217 STOP assemblies, 239 speed limits, 78 street names and 384 other regulatory, warning and ramp records. The city survey omits some roads and many records have no usable legend. Signs can be missing or out of date.

The visible signals use 106 located supports at 41 ordinary intersections and crossings. One head represents each documented mast. Open the map to pause them. Each ordinary phase keeps 21.5 seconds of green, 3.5 seconds of yellow and 2 seconds of all red. The [21 ramp meter sites](public/data/ramp-survey.json) use a separate simulation. Each enabled metered lane gets a brief green every six seconds. Look for the overhead “1 CAR PER GREEN / EACH LANE” panel between the northbound heads at I-680 and East Calaveras. The player controls braking.

Records are point observations, with nominal drawing sizes and estimated aiming. The [City inventory](https://www.arcgis.com/home/item.html?id=aa3a0a0661544c46b12b5907121cc67e), county aerials, OpenStreetMap, Caltrans and historical KartaView observations do not establish today's full sign inventory, exact dimensions or live signal timing. Run `node scripts/signs-check.mjs` for the hardware audit and `node scripts/signs-smoke.mjs` after the build for Chrome drives.

### Freeway drives

Press **M**, search for one of these places and choose **Start here**. Each link opens the local game on port 4173. If the server prints another port, use that port instead.

[Aerial view of I-880 and CA-237](freeway-interchange.png) · [Southbound beneath the flyovers](freeway-underpass.png)

| Start | What to try |
|---|---|
| [I-880 North](http://127.0.0.1:4173/?place=I-880+North) | Set a route to Ayer Street and follow the route toward exit 8B. [View](freeway-880.png) |
| [I-880 Flyover](http://127.0.0.1:4173/?place=I-880+Flyover) | Follow the elevated connector over the interchange toward westbound CA-237. [View](freeway-flyover.png) |
| [Calaveras Loop Ramp](http://127.0.0.1:4173/?place=Calaveras+Loop+Ramp) | Take the tight loop onto southbound I-880. |
| [I-680 South](http://127.0.0.1:4173/?place=I-680+South) | Drive past the foothills and take Jacklin Road back into town. |
| [CA-237 East](http://127.0.0.1:4173/?place=CA-237+East) | Follow the interchange into Milpitas. [View](freeway-237.png) |

The map also lists **I-680 North**, **I-880 South** and **CA-237 West**. Four mainline ends at the map edge reset you on the opposite carriageway. Directions follow the one-way network and never use these resets. The western map boundary cuts off the next CA-237 interchange, so you can't route from Ayer Street to the eastbound start or back to town from the westbound start or flyover.

The map includes 28.75 km of freeway carriageways and 39.01 km of ramps. Directions, lane counts and destinations come from OpenStreetMap where available. Travel lanes use a nominal width of 3.6 m. Bridge heights follow reconstructed approaches. Paint, structures and lighting are approximations. Passing traffic slows behind your car and has no collision physics.

### Choose a car

Press **G** or tap **Garage** from the road or map. Pick a car with the arrows or the list and drag the preview to rotate it. **Enter** or **Drive** confirms. **Esc** or **Back** cancels. Switching cars stops you in place and keeps your route. The game starts with the S2000 and remembers your last choice when browser storage is available.

The garage has 18 cars, including the Scion FR-S, Honda S2000, BMW 135i Convertible, E46 M3, E90 M3, 2026 Rivian R1S Quad Motor, 1999 & 2002 BMW Z3 M Coupe, Toyota Prius, Audi e-tron SUV, Mazda MX-5 Miata, Toyota Tundra CrewMax, Chevrolet Corvette Z06, Mitsubishi Lancer Evolution IX, and Ford Crown Victoria LX. Press **B** to try any of the 8 time-trial courses.

Press **C** or tap the camera button to cycle through chase, wide chase, hood and cockpit. The [model gallery](../review.html) shows the refreshed cars. The [body profiles](src/cars/shape.ts), [wheels](src/cars/wheels.ts) and [finishes](src/cars/finish.ts) can be adjusted independently of the handling settings.

Try a U-turn in the Miata and the Tundra, then accelerate and lift off in the Prius and the R1S. The [vehicle settings](src/vehicles.ts) control power, drag, braking, weight, grip, steering and body roll. Models and tuning are stylized approximations. The garage times 0–60 mph with the game's physics on flat pavement. Turning radius refers to the outside front tire at full lock.

The Garage supports **Arcade** and **Sim** handling (defaulting to **Sim**). Press **Drive** to save your choice in browser storage. Open **Pause (P)** to switch **Camera feel** (**Classic** / **Road**, or `?feel=road` / `?feel=classic`), **Transmission** (**Auto** / **Manual**), **Weather** (**Dry** / **Wet** / **Rain**; time trials stay Dry), **Telemetry** (**U**, or `?telemetry=1` / `?telemetry=0`), and **Cockpit mirrors** (desktop). Press **X** during driving to toggle driving assists (Sport / Off), and press **Space** or hold **Handbrake** in either mode.

### Touch controls

Open the local server URL on a phone or tablet in either orientation. Use a browser with WebGL 2 and gzip decompression support.

- Steer with the left arrows. Hold **Gas** on the right. Slide a thumb between buttons to switch direction or pedal. Hold **Brake** after stopping to reverse. Hold **Handbrake** while turning to slide. Release it to regain grip.
- Tap **Map** to pause. Drag, pinch to zoom and tap a road or building. Search for a street or store, then choose **Set route** for directions or **Start here** to move there.
- Use the speaker and camera buttons to mute and change the driving view. Tap the circular arrow to reset on the current road or hold it for a second and release to return to Ayer Street.

### Keyboard controls

| Controls | Action |
|---|---|
| W / ↑, A / ←, D / → | Accelerate and steer |
| S / ↓ | Brake, then hold at rest to reverse |
| G | Open the garage |
| Space | Handbrake. Release and countersteer to recover a slide. |
| E / Q | Shift up / down (Manual transmission) |
| Left Shift | Clutch (Manual transmission) |
| R / Shift-R | Reset on the current road / return to Ayer Street |
| C / H / F / X | Cycle driving views / driving HUD / sound / driving assists |
| U / O | Toggle live Telemetry HUD / cycle Weather (Dry, Wet, Rain) |
| B | Open time trials (8 courses) |
| T | Visit Milpitas Station or switch train cameras |
| M / P or Esc | Open the map / pause & sim settings (camera feel, transmission, weather, telemetry, cockpit mirrors) / resume. Esc also exits while typing. |

Standard gamepads are also supported (left stick steer, RT gas, LT brake/reverse, A/B handbrake, Y camera, LB/RB shift down/up in Manual mode, X clutch, D-pad ↑ assists, Select reset, Start map).

Click the minimap or press **M**. Drag to pan, scroll to zoom and click any road, including unnamed stretches. Search by street, shopping center or store name. **Start here** moves the car there. **Set route** keeps you where you are and adds directions. Use **Clear active route** to go back to free driving. Zoom in for one-way arrows and building outlines.

### Find a business or gas station

Press **M**, then choose **Fuel**, **Centers**, **Food**, **Shops** or **More**. Search by name or address. Select a center to browse its tenants, or zoom in and click a business label. For a direct start, append `?place=Home%20Depot`, `?place=Koi%20Palace` or `?place=gas-12` to the server URL.

Try the [Home Depot entrance](commerce-depot.jpg), [Ulferts Center](commerce-koi.jpg) or [Marathon pump lane](commerce-marathon.jpg). The [commerce audit](data/commerce-audit.md) documents the 1,196 venues, 82 commercial groups and 18 public stations. The [fuel notes](data/fuel-audit.md) list each location. Business names and placements may differ from current signage. LED prices are fictional.

### Shopping centers and parking

Open **Map** and search for [Great Mall](parking-mall.png), [Ocean Supermarket](parking-ocean.png), [Hashi Market, formerly Marina Grocery](parking-marina.png) or [Safeway](parking-safeway.png). Choose **Set route** to drive in from the street, or **Start here** to begin in the lot facing the storefront. Zoom in on the [map](parking-map.png) to see aisles and individual spaces. Click an aisle to choose your own destination.

Follow the arrows, turn into an empty stall, brake to a stop and hold **S** or **Brake** to back out. **R** returns you to a nearby lane. Parked cars, columns, cart returns and planted islands are solid. Try **Great Mall South** for another entrance or **Great Mall Garage** to drive under the [east garage](parking-garage.png). Only the ground floor is playable.

There are 17 curated shopping destinations with in-lot starts, including **99 Ranch Market**, **Target**, **Seafood City**, **The Home Depot**, **Walmart Supercenter** and **Best Buy**. To start in a lot when loading the game, append `?place=Great%20Mall` or `?place=Ocean%20Supermarket` to the server URL.

### Neighborhood parking and street views

- **Residential driveways.** From Map, search for Poplarwood Way and choose Start here. Look for concrete with a curb cut. Park fully inside the slab to see **Parked · Driveway** and reverse out with S or Brake. These approaches are generated from housing geometry. Obstructions, grade and length can limit which cars fit. Garage doors stay closed.
- **Sierra Vista.** Start at [Sierra Road Summit](?place=Sierra%20Road%20Summit&view=hood&daylight). Use the west entrance, follow the aisle east and stop inside a free angled bay to see **Parked · Sierra Vista**. Back out and rejoin Sierra Road at the east exit. The map routes to the aisle when you search for Sierra Vista parking.
- **Park Victoria.** Visit [Ocean](?place=Ocean%20Supermarket&view=cockpit), [76](?place=gas-27&daylight) and [Marathon](?place=gas-12&daylight). The location markers are game labels. The market entrance follows a photographed west facade. The historic pylon text, globe lettering and unconfirmed station artwork are omitted. The pump layouts and finishes are estimates.
- **Stratford.** Search for Stratford and choose **View building** to see [Beresford Square](?building=39041853&daylight) or [Great Mall Parkway](?building=157809688&daylight) from two public road views. [Beresford sources](data/stratford-beresford.json) and [Great Mall sources](data/stratford-greatmall.json) explain the estimates. The map labels identify the two exteriors. Sign positions are unverified.

### See a building

Click a teal outline on the [zoomed map](building-map.png) and choose **View building**. The swatch shows the estimated roof color before dusk lighting. **See the block** switches to an elevated view. **M** returns to the map nearby. **Drive from here** or W starts driving on the adjoining street. Selecting a preview moves the car and clears the current route.

Try the [Lacey Drive house](http://127.0.0.1:4173/?building=1137095336). If npm printed a different port, append `?building=1137095336` to the printed URL. [Street screenshot](Lacey-Drive.png) · [Block screenshot](Lacey-Drive-block.png)

Try **McCarthy Boulevard** for a drive over West Calaveras, **East Tasman Drive** via Great Mall Parkway, or **Ed Levin County Park** for the foothills. For the 24.78 km **Sierra Vista Loop**, press **M**, search for the loop and choose **Start here**. Follow East Calaveras uphill to Felter, cross the Sierra Road crest near the preserve and turn north onto Piedmont to return. **Sierra Road Summit** places you on the through road.

## Sierra Vista Loop region

The [corridor manifest](public/data/regions/sierra-loop.manifest.json) records the real road joins, high point and source data. The map distinguishes Milpitas, San José and unincorporated county land. This expansion includes only the through route and its surroundings. Scenery is illustrative. The base city data remains unchanged on disk. The regional overlay replaces its former turnaround in play.

## Original city coverage and limits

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

Run `node scripts/sierra-check.mjs` with the kit inputs next to the project for the merged graph and ground tests. Build with `npm run build`, then run `node scripts/sierra-drive.mjs loop` for the continuous Chrome drive. Use `npm run smoke` for the updated city and through-road tests. The results below describe the original city before the overlay was added.

Run `npm run smoke:handbrake` to check the keyboard, touch targets and cancellation. Run `node scripts/release-browser.mjs` to open the normal entry, disconnect after loading, drive, and visit the summit. Run `npm run smoke:interchange` for all twelve movements at Calaveras and I-680.

The earlier 52 reviewed stops remain a regression fixture. The game reads the broader sign and meter surveys. To verify the frozen placements and signal cycles, run `node scripts/signs-check.mjs`. To inspect the lamps and cockpit in motion, run `npm run smoke:signs` and `npm run smoke:cockpit` after building. The optional survey importer requires local agency evidence stored separately from this distribution. It rejects unresolved legends, conflicting street names and sign positions that would have to move to clear pavement.

### Original city checks

`npm test` checks the [rail inventory](data/rail-manifest.json), track joins, grades and 128 road crossings. After building, `npm run smoke:rail` repeats the [Chrome trip to the station](data/rail-browser.json), visits seven rail views, checks the ride controls at five screen sizes and drives away. To regenerate the track data after the road bake, run `uv run scripts/rail_import.py --source data/roads.osm --pbf data/roads-region.osm.pbf` using the same XML extract and regional PBF as the streets.

Run `npm test` to check control sources, approach directions, pole clearance and signal cycles. After building, `npm run smoke:controls` repeats the [Chrome test](data/controls-browser.json) at Ayer, Kennedy, East Calaveras and [Jacklin](signal-jacklin.png). It checks the three light states, pausing, a trip across town and a [portrait phone view](stop-phone.png).

[Freeway checks](data/freeway-check.json) sample all six carriageways lane by lane at intervals of 50 cm or less and exercise all four map-edge returns. Run `npm run smoke:freeway` after building to repeat the [Chrome drives](data/freeway-test.json). These cover eight starts, map search, exit directions and five drives to Ayer Street.

[Parking drives in Chrome](data/parking-browser.json) cover routes from Ayer Street to all 17 shopping destinations. At Safeway and Great Mall Garage the test also steers into a marked stall, brakes, waits more than four seconds and reverses into the aisle. Run `npm run smoke:parking` after building to repeat these checks.

Run `npm test` for handling checks across the fleet. After a build, `npm run smoke:garage` tests switching, saved choices, acceleration, and keyboard and touch controls in Chrome.

[Chrome test](data/browser-test.json) · [Driving screenshot](gameplay.png) · [Geometry and heights](data/verification.json)

The 1440 × 900 test selected the Lacey Drive footprint, switched between both views and drove away. It also accelerated in real time, then used controlled time for keyboard braking, reverse, handbrake drift, camera, off-road resets, automatic recovery, map selection and fast travel. Three accelerated browser drives used digital control inputs without repositioning the car mid-drive.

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
