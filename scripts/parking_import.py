"""Optional refresh of the ground-level Milpitas parking data, in local metres.

After roads_clip.py and roads.py, run python3 scripts/parking_import.py
with Shapely 2 and osmium. Use the same PBF as roads_clip.py: the XML
crop intentionally omits unattached POI nodes. Network access is not used.
"""
from argparse import ArgumentParser
from collections import Counter
from hashlib import sha256
import json
from math import cos, radians, sin
from pathlib import Path
import xml.etree.ElementTree as ET

import osmium
from shapely.affinity import affine_transform
from shapely.geometry import LineString, Point, Polygon, shape
from shapely.prepared import prep

ROOT = Path(__file__).resolve().parents[1]
LAYERS = ROOT / "src/generated"
BUFFER = 300
ACCESS = ("motorcar", "motor_vehicle", "vehicle", "access")
ALLOWED = {"yes", "permissive", "designated", "customers", "destination", "public"}
TAGS = {*ACCESS, "name", "oneway", "service", "junction", "lanes", "width",
        "parking", "surface", "fee", "capacity", "park_ride"}
SHOPS = {"supermarket", "mall", "department_store", "wholesale", "hardware",
         "doityourself", "variety_store", "electronics", "furniture"}
AMENITIES = {"cinema", "fuel"}
BARRIERS = {"block", "bollard", "chain", "jersey_barrier", "fence", "stile"}
GATES = {"gate", "swing_gate", "lift_gate", "sliding_gate", "sliding_beam"}


def accessible(tags):
    return next((tags[k] for k in ACCESS if k in tags), "yes") in ALLOWED


def ground(tags):
    return (accessible(tags) and tags.get("layer", "0") == "0"
            and tags.get("bridge", "no") == tags.get("tunnel", "no") == "no"
            and tags.get("surface") not in {"ground", "unpaved", "gravel", "dirt"})


def keep(tags):
    return {k: v for k, v in tags.items() if k in TAGS}


def place_type(tags):
    if tags.get("name"):
        if tags.get("shop") in SHOPS:
            return tags["shop"]
        if tags.get("amenity") in AMENITIES:
            return tags["amenity"]
        if tags.get("landuse") == "retail":
            return "retail"
    return None


def collect(xml, pbf):
    roads = json.loads((LAYERS / "roads.json").read_text())
    streets = {w["id"] for w in roads["ways"]}
    lon, lat = roads["origin"]
    # Same WGS84 east/south grid as bake.mjs.
    e2 = 0.00669437999014
    k = 1 - e2 * sin(radians(lat)) ** 2
    mx = radians(6378137) * cos(radians(lat)) / k**0.5
    mz = radians(6378137) * (1 - e2) / k**1.5

    def project(u, v):
        return (round((u - lon) * mx, 2), round((lat - v) * mz, 2))

    city = json.loads((ROOT / "data/roads-city.json").read_text())[0]
    boundary = affine_transform(shape(city["geojson"]), [mx, 0, 0, -mz, -lon * mx, lat * mz])
    nearby = prep(boundary.buffer(BUFFER))
    coords, blocked, ways, places = {}, set(), [], []
    rings, areas, holes = {}, {}, {}
    for _, item in ET.iterparse(xml):
        if item.tag not in {"node", "way", "relation"}:
            continue
        ident = int(item.get("id"))
        t = {tag.get("k"): tag.get("v") for tag in item.findall("tag")}
        if item.tag == "node":
            coords[ident] = project(float(item.get("lon")), float(item.get("lat")))
            barrier = t.get("barrier")
            if (barrier in BARRIERS or not accessible(t)
                    or (barrier in GATES and t.get("locked") == "yes")):
                blocked.add(ident)
        elif item.tag == "way":
            refs = [int(nd.get("ref")) for nd in item.findall("nd")]
            if (ident not in streets and t.get("highway") == "service"
                    and t.get("area") != "yes" and ground(t)):
                # End each run at the crop or a barrier. Never rejoin
                # separated runs by skipping a node inside a chain.
                run = []
                for a, b in zip(refs, refs[1:]):
                    if (a in blocked or b in blocked or coords[a] == coords[b]
                            or not nearby.covers(LineString([coords[a], coords[b]]))):
                        run = []
                        continue
                    if not run:
                        run = [a]
                        ways.append({"id": ident, "nodes": run, "tags": keep(t)})
                    run.append(b)
            if len(refs) > 3 and refs[0] == refs[-1]:
                rings[ident] = refs[:-1]
                if t.get("amenity") == "parking":
                    areas[ident] = t
                if kind := place_type(t):
                    center = Polygon([coords[i] for i in refs]).centroid
                    if nearby.covers(center):
                        places.append(dict(osmId=ident, osmType="way", name=t["name"],
                                           x=round(center.x, 2), z=round(center.y, 2), kind=kind))
        elif t.get("type") == "multipolygon" and t.get("amenity") == "parking":
            # Every parking outer in the frozen extract is a complete way.
            members = [(int(m.get("ref")), m.get("role")) for m in item.findall("member")
                       if m.get("type") == "way" and int(m.get("ref")) in rings]
            for ref, role in members:
                if role == "outer":
                    areas[ref] = t
                    holes[ref] = [i for i, r in members if r == "inner"]
        item.clear()

    lots = []
    for ident, t in sorted(areas.items()):
        if not ground(t) or t.get("building") or t.get("parking", "surface") != "surface":
            continue
        ring = [coords[i] for i in rings[ident]]
        outline = Polygon(ring)
        if not nearby.intersects(outline) or outline.area < 1:
            continue
        rec = dict(osmId=ident, ring=ring, tags=keep(t))
        inners = [[coords[i] for i in rings[r]] for r in holes.get(ident, [])]
        voids = [h for h in inners if outline.covers(Polygon(h))]
        if voids:
            rec["holes"] = voids
        lots.append(rec)

    # Read only named, public-facing retailers from the original PBF. No
    # addresses, contact details, or other raw POI tags are persisted.
    filters = [("shop", v) for v in sorted(SHOPS)] + [("amenity", v) for v in sorted(AMENITIES)]
    stream = osmium.FileProcessor(pbf, osmium.osm.NODE).with_filter(osmium.filter.TagFilter(*filters))
    for node in stream:
        if not (-121.936 <= node.lon <= -121.833 and 37.392 <= node.lat <= 37.471):
            continue
        x, z = project(node.lon, node.lat)
        if (kind := place_type(node.tags)) and nearby.covers(Point(x, z)):
            places.append(dict(osmId=node.id, osmType="node", name=node.tags["name"],
                               x=x, z=z, kind=kind))

    nodes = {i: coords[i] for i in sorted({n for way in ways for n in way["nodes"]})}
    assert nodes and lots and ways and places
    metadata = dict(source="OpenStreetMap via Geofabrik Northern California",
                    attribution="© OpenStreetMap contributors",
                    notice="https://www.openstreetmap.org/copyright",
                    license="Open Database License 1.0 https://opendatacommons.org/licenses/odbl/1-0/",
                    cropSha256=sha256(xml.read_bytes()).hexdigest(),
                    projection="Local east/south metres, rounded to centimetres",
                    originLongitudeLatitude=[lon, lat], bufferM=BUFFER)
    return dict(nodes=nodes, ways=ways, lots=lots, places=places, meta=metadata)


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=ROOT / "data/roads.osm")
    parser.add_argument("--pbf", type=Path, default=ROOT / "data/roads-region.osm.pbf")
    args = parser.parse_args()
    data = collect(args.source, args.pbf)
    out = LAYERS / "parking.json"
    out.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(out, {k: len(data[k]) for k in ("nodes", "ways", "lots", "places")})
    print(Counter(w["tags"].get("service", "service") for w in data["ways"]))


if __name__ == "__main__":
    main()
