# Local courses for v21

Place one JSON object per accepted course at game/src/race/courses/<id>.json. No edits to the catalog, game or backend required. Each lane should deliver its data in its own directory. The framework or publisher copies passing files. Use v21 Terrain after prepareCalaveras, connectCorridor and parking (scripts/race-map.mjs loadRaceMap).

Required fields in each object

- id — unique lowercase semantic slug with single hyphens, never calaveras-climb
- version — positive integer, bump for any change to the path, timing gates, staging or allowed width
- name — display name
- description — one short sentence about the direction and turns
- path — ordered array of [way, from, to] triples. Each triple is one whole directed profile. way is Road.way. from and to are the original graph node IDs (map.data.points[index][3]) of the profile endpoints in driving order. Profiles must be connected in series. Never reverse a one-way profile. No loops, repeated nodes or parking.
- offset — metres along path before the start. Include approach pavement.
- length — timed centreline metres after the offset. Include at least 45 m extra in path after finish.
- checkpoints — strictly increasing metre offsets from grid, excluding grid and finish
- halfWidth — positive metres from centreline

Optional tag — short type of sprint shown above the course name.

No external dependencies. All positions, yaw, gates, route preview, authoritative Y, runout and projection are generated from those profiles using the same makeCourse code as Climb. Include separate test evidence with exact grid, gates including finish, route map and real drive proof. For other already-tested formats please supply the original data plus a path mapping and keep test evidence. No scripts are consumed by the game.
