"""Optional refresh of the frozen drive and stall geometry (Shapely 2).

Run after parking_import.py and an ordinary bake. Input streets and adjusted
building footprints are independent of this layer. No aerial imagery needed.
"""
from collections import defaultdict
from itertools import pairwise
import json
from math import atan2, floor
from pathlib import Path

from shapely import STRtree, buffer, get_parts, union_all
from shapely.geometry import LineString, Polygon

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / 'src/generated'
BAKED = ROOT / 'public/data'
data = json.loads((RAW / 'parking.json').read_text())
coords = {int(k): v for k, v in data['nodes'].items()}
streets = json.loads((BAKED / 'streets.json').read_text())
points = streets['points']
street_ids = {p[3] for p in points if len(p) == 4}
# A bridge baked into the terrain has no independent surface underneath it.
# Keep service lanes out of those abutments. Separate decks have clearance.
abutments = STRtree([LineString([points[i][:2] for i in r['chain']]).buffer(r['width']/2 + 7)
                     for r in streets['profiles'] if r.get('bridge') not in (None, 'no')
                     and not r.get('deck')])
buildings = json.loads((BAKED / 'lots.json').read_text())['buildings']
garage = 117914878
walls = STRtree([Polygon(b.get('plan', b['ring'])).buffer(0) for b in buildings
                 if not b.get('omitted') and b['osmId'] != garage])
lots = [Polygon(p['ring'], p.get('holes', [])).buffer(0) for p in data['lots']]
# Fill gaps in partial outlines using apron limits estimated from 2022 USDA
# NAIP and mapped aisle endpoints. Boundaries follow the edge of pavement.
aprons = [
    [(25, 8), (67, -3), (99, 113), (48, 127), (24, 38)],  # Ocean
    [(-1547, 119), (-1483, 93), (-1395, 293), (-1459, 325)],  # Marina
    [(-198, -27), (-47, -58), (-53, -7), (-184, 21)],  # Victorian Square
    [(-113, 56), (-32, 36), (-26, 58), (-107, 76)],  # Dempsey
    [(-1211, 124), (-1156, 33), (-1125, 25), (-1007, 91), (-1053, 153), (-1139, 164)],
]
lots.extend(Polygon(p) for p in aprons)
lots.append(Polygon(next(b['ring'] for b in buildings if b['osmId'] == garage)))
lot_index = STRtree(lots)
# Only drives with a real, connected street entrance are routable. Group
# without crossing a street node so a nearby driveway does not become part
# of the lot just because both exit on the same boulevard.
edges = []
links = defaultdict(list)
for w in data['ways']:
    tags = w['tags']
    oneway = tags.get('oneway')
    path = list(reversed(w['nodes'])) if oneway == '-1' else w['nodes']
    aisle = tags.get('service') == 'parking_aisle'
    directed = oneway in ('yes', '1', 'true', '-1') or tags.get('junction') == 'roundabout'
    for a, b in pairwise(path):
        line = LineString([coords[a], coords[b]])
        if (line.length < .05 or walls.query(line, 'dwithin', distance=2.05).size
                or abutments.query(line, 'intersects').size):
            continue
        i = len(edges)
        edges.append((a, b, w['id'], int(aisle) + 2 * int(directed), line))
        links[a].append(i)
        links[b].append(i)

seen, keep = set(), set()
for i in range(len(edges)):
    if i in seen:
        continue
    stack, group, attached, parking = [i], [], False, False
    while stack:
        j = stack.pop()
        if j in seen:
            continue
        seen.add(j)
        group.append(j)
        a, b, way, flags, line = edges[j]
        parking |= bool(flags & 1 or lot_index.query(line, 'dwithin', distance=4).size)
        for node in (a, b):
            if node in street_ids:
                attached = True
            else:
                stack.extend(links[node])
    if attached and (parking or len(group) >= 4):
        keep.update(group)

# Retain directed paths that have both an entrance and a way back out.
def reachable(reverse):
    graph = defaultdict(list)
    for i in keep:
        a, b, _, flags, _ = edges[i]
        if reverse:
            a, b = b, a
        graph[a].append(b)
        if not flags & 2:
            graph[b].append(a)
    reached, todo = set(street_ids), list(street_ids)
    while todo:
        for b in graph[todo.pop()]:
            if b not in reached:
                todo.append(b)
                reached.add(b)
    return reached


valid = reachable(True) & reachable(False)
drives = [e for i, e in enumerate(edges) if i in keep and e[0] in valid and e[1] in valid]
lanes = [e[-1] for e in drives]
lane_index = STRtree(lanes)
roads = [buffer(LineString([points[r['chain'][0]][:2], points[r['chain'][-1]][:2]]),
                r['width'] / 2 + 1.7, quad_segs=3)
         for r in streets['profiles'] if not r.get('deck')]
road_index = STRtree(roads)
# Widen paired parking aisles out to their stall backs. Close narrow
# seams between rows without filling courtyards or paved-over buildings.
surfaces = list(lots)
stall_lines = []
for a, b, way, flags, line in drives:
    if flags & 1 or way in {500268016, 174702221, 252248565, 500268036, 500268038}:
        surfaces.append(line.buffer(9.65, quad_segs=3, cap_style='flat'))
        if line.length > 11:
            stall_lines.append(line)
# Subtract all modeled walls, keep inner rings. Leave small gaps to walls
# as sidewalks. Aisle centerlines are drawn independently for drive mouths.
paving = []
for p in get_parts(union_all(surfaces).buffer(1.8, quad_segs=2).buffer(-1.8, quad_segs=2)):
    obstacles = [walls.geometries[i].buffer(1.25, quad_segs=2) for i in walls.query(p, 'intersects')]
    obstacles.extend(roads[i] for i in road_index.query(p, 'intersects'))
    if obstacles:
        p = p.difference(union_all(obstacles))
    for part in get_parts(p.simplify(.32)):
        if part.area > 22:
            paving.append(part)
surface_index = STRtree(paving)

# Pack consecutive bays as a single row. Reject an entire stall footprint
# at intersections, opposing rows, street verges and wall setbacks.
pitch = 2.72
stalls = defaultdict(list)
rows = []
def available(corners):
    area = Polygon(corners)
    if not surface_index.query(area, 'within').size:
        return False
    if lane_index.query(area, 'dwithin', distance=3.17).size:
        return False
    x, z = corners[0]
    cx, cz = floor(x / 12), floor(z / 12)
    for i in range(cx - 1, cx + 2):
        for j in range(cz - 1, cz + 2):
            if any(area.intersects(b) for b in stalls.get((i, j), ())):
                return False
    stalls[cx, cz].append(area)
    return True

for line in sorted(stall_lines, key=lambda l: -l.length):
    (u, v), (q, r) = line.coords
    size = line.length
    count = int(size / pitch)
    for side in (1, -1):
        dx, dz = side * (q - u) / size, side * (r - v) / size
        yaw = atan2(dz, dx)
        start = None
        for i in range(count + 1):
            t = (i + .5 - count / 2) * pitch
            x = (q + u) / 2 + t * dx + 6.02 * dz
            z = (r + v) / 2 + t * dz - 6.02 * dx
            rect = [(x + a * dx + b * dz, z + a * dz - b * dx)
                    for a, b in ((-1.30, -2.55), (1.30, -2.55), (1.30, 2.55), (-1.30, 2.55))]
            if i < count and available(rect):
                if start is None:
                    start = i, x, z
            elif start is not None:
                k, x0, z0 = start
                if i - k >= 2:
                    rows.append([round(x0, 2), round(z0, 2), round(yaw, 5), i - k])
                start = None


def ring(path):
    return [[round(x, 2), round(z, 2)] for x, z in path.coords[:-1]]


polygons = [[ring(p.exterior)] + [ring(h) for h in p.interiors if Polygon(h).area > 3] for p in paving]
ids = sorted({n for a, b, *_ in drives for n in (a, b)})
stats = dict(mappedLots=len(data['lots']), driveEdges=len(drives),
             entrances=len(street_ids.intersection(ids)), centerlineKm=round(sum(l.length for l in lanes)/1000, 2),
             pavementHa=round(sum(p.area for p in paving)/10000, 2), rows=len(rows),
             bays=sum(row[-1] for row in rows))
print(stats)
plan = dict(stats=stats, nodes={i: coords[i] for i in ids},
            edges=[e[:4] for e in drives], surfaces=polygons, pitch=pitch, rows=rows)
(RAW / 'parking-plan.json').write_text(json.dumps(plan, separators=(',', ':')) + '\n')
