# Offline handling lab

Run with Node 24.11.1 or another Node 24 release with native TypeScript stripping and synchronous module hooks. The lab uses Node built-ins and the game's actual classes. No npm install, Vite server, browser, rendering, network calls, saved preferences or ranking API. Supply trusted local source trees.

The A side is a separate, unmodified v19 Git root at `887be30bfa3511cacf576391e578f1a800938f8a`. The runner checks the commit and clean `src` and `public/data` directories. Keep that checkout intact. The B side can be an exported tree. Both sides use the same v19 replay driver, Player Garage geometry, map and terrain. Changes to candidate scenery, visual meshes, map data, browser dispatch or backend behavior need their own checks.

## Run from the folder containing scripts

```sh
node scripts/handling-lab/run.mjs --base "$V19" --out "$REPORTS/v19"
node scripts/handling-lab/run.mjs --base "$V19" --cache "$REPORTS/v19/baseline.json" --candidate "$GAME" --out "$REPORTS/comparison"
node scripts/handling-lab/self-test.mjs "$REPORTS/v19/baseline.json"
```

Set V19, GAME and REPORTS to the v19 checkout, the candidate game root and a separate writable report folder. Omit `--cache` to measure both sides from scratch. Cached results must match the machine's Node version, measurement code, loaded TS files, world inputs, ordered keys and payload checksum. Diagnostics go to stderr. Without `--out`, JSON goes to stdout. Use a fresh folder for each experiment. Named report files in that folder are replaced.

- For an ordinary integrated game, the runner instantiates `src/drive.ts`'s `Car(spec, mode)` and uses each tree's `vehicles`, `DriveClock`, `BarrierGrid` and `BarrierContact`.
- For the standalone Sim experiment append `--sim-v2`. This explicitly instantiates `new SimV2(spec)` from the candidate's `preview/simV2.ts` for Sim rows. Arcade controls still use its ordinary `Car`. The experimental module is absent from v19. Read `manifest.sim` and `manifest.engine` to confirm the path and SHA-256. The standalone preview disables Arcade in its experimental UI.
- For body-only changes append `--art-only`. This holds any changed Arcade or Sim test section for an existing ID, or a change to its numeric fields or drive layout. Descriptive text, paint and engine labels are excluded from tuning. A label change is still visible through the identity checks. This mode and `--sim-v2` are mutually exclusive.
- `baseline.json` and, if supplied, `candidate.json` contain full observations in `rows`, ordered by vehicle then Arcade/Sim. A row's key is the stable vehicle ID and mode. `digest` hashes the compact JSON rows. The same row digest can come from different code, so retain the manifests. `checks.json` records thresholds tripped per row. Open `scorecard.html` locally, use the filters and scroll across the table on narrow screens. Figures are rounded for reading. Classification uses full precision.
- A valid run exits 1 for any **HOLD** and 0 otherwise. **REVIEW** requires judgment. Invalid inputs, malformed modules, missing IDs in the source table or duplicate IDs abort with an error. A removed shipped vehicle is a hold, a new ID has no reference and always needs review. Keep new times local through separate ranking tests and owner approval.

## Measurements and hard checks

All steps use the game at 120 Hz. Reset between tests. Start pointing north (−Z) on flat dry pavement unless specified. Positive X points east. The test input is digital except the mile's throttle controller. No real-world handling certification is implied.

| Test | Procedure and provisional pass criteria |
|---|---|
| Launch | Full throttle from zero without rollout. Log first crossing ticks of 30 and 60 mph. Reach them in order within 30 s. |
| Braking | Fresh 60 mph start. Hold full brake. Reach zero within 10 s, with a stop strictly between 24 and 55 m. No positive speed step above 10⁻⁸ m/s. |
| Steering | From 60 mph, one second of full steering each way on separate runs, then two seconds centered. Positive signed turn and course acceleration. Measure time to 5°/s yaw rate, end heading and final-tick lateral acceleration from course rotation. Sim below 1.18 g at 1 s. Left/right heading magnitudes differ by less than 0.1°. End with absolute spin under 0.03 rad/s and slip under 0.015 rad. Settling time is the first tick after the last sample outside those bounds. |
| Lift | From 60 mph, pedals up with no handbrake for 5 s. Record speed every second. No gain above 10⁻⁸ m/s per tick, no reversal, final speed below 60 mph. |
| Rail | A synthetic straight line of 5 m joints with 0.1 m radius uses the game's capsule solver. Begin at X −1.5 m, 32 m/s and 5° into the face. Hold gas and full right for 5 s. Require ≥40 contacts, >125 m along, >20 m/s minimum during push and >94% first-contact speed retention. Lift and steer left for 1.3 s. Require >0.5 m exit clearance, ≤2 impacts over 1.2 m/s throughout, ≤1 μm penetration and no solver gain over 10⁻⁸ m/s. |
| 100 mph | Initialize speed once at 100 divided by the game's mph conversion. Feed back throttle each tick without pinning speed. At 5, 30, 60 and 144 synthetic frames/s require 4,320 ticks in 36 s, absolute speed error under 0.5 mph and both displacement and odometer within 0.1 m of 1,609.344 m. Cross-cadence spread, lateral drift and displacement vs. odometer each below 1 μm. A vehicle limited below 100 mph requires separate review if it fails this probe. |
| Sierra | Use the v19 digital replay controller from node 3065771774 to 1111269601, 236 graph nodes and 5,959.74 m, descending 558.98 m. Match the game's axle-height grade and off-road factor. Require a stop within 2 m of the goal in 600 s, >5,800 m traveled, no positive center margin, peak absolute slip <25° and yaw rate <100°/s. Sector samples near each 500 m contain odometer, tick, mph and center clearance. No automatic recovery. |
| Reverse parking | Start on the Player Garage apron at local offsets ±1.15 m, −6 m deep, yaw offset ±0.12 rad, moving forward at 1.5 m/s. Brake, hold for reverse after 0.17–0.35 s at rest, steer while backing at about 2.2 m/s, press gas to stop and observe one second of idle. Both trials must steer, reverse >10 m, avoid all bay walls, finish inside with positive side clearance, zero speed and <1 cm idle travel. Allow 35 cm lateral, <60 cm depth error from 4.91 m and <5° heading error. |

Braking distance, steering recovery, the Sim lateral cap and the main rail limits follow the v19 checks in `scripts/handling-check.mjs` and `scripts/barrier-check.mjs`. The new limits are regression screens chosen for this experiment. All scenarios must finish with finite recorded values. Exact Arcade checks compare even unrounded telemetry and sector samples. They cannot detect all possible unsampled code paths.

## When to take another drive

Review any descent with <1 m center clearance, or where a wheel center is estimated outside pavement. Wheel probes use equal half-wheelbase and half-track offsets around the car, sampled when the center is within reach of the pavement boundary. These are chassis estimates. They omit tire width, steering angle at the contact patch, mesh offsets, streaming obstructions and visual clipping.

Review any change to the vehicle settings. For each existing Sim row, the following differences against v19 trigger review. The windows are deliberately independent of the real-car examples. They call attention to changes a driver may feel. Intentional tuning can cross them without a failure.

| Compare | Provisional review window |
|---|---|
| Acceleration, stop, lift speed at 5 s | Absolute change >0.35 s, >3 m or >3 mph |
| Turn onset, heading and lateral acceleration at 1 s | Absolute change >50 ms, >4° or >0.12 g |
| Steering release, rail progress | Settling increase >0.25 s or distance loss >10 m |
| Sierra | Edge clearance loss >0.50 m, slip increase >4° or absolute time change >15 s |
| Parking | Worst lateral error increase >10 cm or absolute reverse-delay change on first approach >50 ms |

For a same-source control, rerun with V19 as GAME. Expect identical row digests and zero changed rows. A pre-existing review flag can persist on both sides. The self-test uses disposable copies of the results to verify detection of missing maneuvers, timing drift, contact faults and vehicle changes.
