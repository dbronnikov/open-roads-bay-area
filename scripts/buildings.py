#!/usr/bin/env python3
"""Extract buildings and open grounds from the same OSM XML clip as the streets.

After roads_clip.py and roads.py, run python3 scripts/buildings.py. Supply a
different cached clip with --source. Requires Shapely 2.x for the city buffer.
No network access. Street addresses and private labels are discarded.
"""

from argparse import ArgumentParser
from collections import Counter
from datetime import date
from hashlib import sha256
import json
from math import cos, radians, sin
from pathlib import Path
import re
import xml.etree.ElementTree as ET

from shapely.affinity import affine_transform
from shapely.geometry import Polygon, shape
from shapely.prepared import prep

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "src/generated/buildings.json"
MANIFEST = ROOT / "data/buildings.manifest.json"
BOUNDARY = ROOT / "data/roads-city.json"
PBF = "https://download.geofabrik.de/north-america/us/california/norcal/norcal-261211.osm.pbf"
CROP = [-121.936, 37.392, -121.833, 37.471]
BUFFER = 360

# Restrict displayed labels to the original custom models. Shopping centers can
# encompass multiple buildings and individual retail tenants.
LABELS = {
    39041820: "Victorian Square",
    39041817: "Ocean Supermarket",    # OSM node 6682154727
    1098086912: "Milpitas Sports Center",  # OSM way 544277309
    95777763: "Calaveras Dempsey Retail",
    549067943: "José María Alviso Adobe",
}
REFERENCES = {
    "Victorian Square": "https://images3.loopnet.com/d2/pOPNDWesXzE-BpD2fFj8ZO2lEAFAcYbuT0ft6FhNPpk/document.pdf",
    "Ocean Supermarket": "https://www.loopnet.com/Listing/20-60-S-Park-Victoria-Dr-Milpitas-CA/41504489/",
    "Calaveras Dempsey Retail": "https://www.loopnet.com/Listing/49-91-Dempsey-Rd-Milpitas-CA/40218457/",
    "Cardoza Park and Milpitas Sports Center": "https://www.milpitas.gov/Facilities/Facility/Details/Cardoza-Park-10",
    "Milpitas Transit Center": "https://www.bart.gov/stations/mlpt",
    "Ed R. Levin County Park at Downing Road": "https://files.santaclaracounty.gov/exjcpb1516/2025-09/ed-r-levin-brochure-cover.pdf",
    "Great Mall": "https://www.milpitas.gov/DocumentCenter/View/1173/Metro-Specific-Plan-Adopted-February-7-2023-PDF",
    "Milpitas City Hall": "https://www.milpitas.gov/Facilities/Facility/Details/Milpitas-Community-Center-74",
    "Milpitas Square": "https://www.milpitas.gov/DocumentCenter/View/5665/Milpitas-Final-Citywide-Travel-Safety-Plan_03282024-PDF",
}
LANDMARKS = {158925764, 157811593, 26448796, 39226211, 252248586, 40479316, 38097161,
             546665040, 158914044, 39226029, 197883817, 394227414, 39041820}
GROUNDS = {"park", "sports_centre", "pitch", "school", "playground", "parking",
           "college", "university", "golf_course", "nature_reserve", "stadium"}
KEEP = {"name", "building", "height", "building:levels", "sport", "leisure", "amenity", "type"}


def parse(path):
    nodes, ways, outer_tags = {}, {}, {}
    for _, obj in ET.iterparse(path):
        if obj.tag not in {"node", "way", "relation"}:
            continue
        osm_id = int(obj.get("id"))
        if obj.tag == "node":
            nodes[osm_id] = (float(obj.get("lon")), float(obj.get("lat")))
        else:
            attrs = {t.get("k"): t.get("v") for t in obj.findall("tag") if t.get("k") in KEEP}
            if obj.tag == "way":
                ids = [int(n.get("ref")) for n in obj.findall("nd")]
                if len(ids) > 3 and ids[0] == ids[-1]:
                    ways[osm_id] = (ids[:-1], attrs)
            elif attrs.get("type") == "multipolygon" and (attrs.get("building") or
                    attrs.get("leisure") in GROUNDS or attrs.get("amenity") in GROUNDS):
                for member in obj.findall("member"):
                    if member.get("type") == "way" and member.get("role") == "outer":
                        outer_tags[int(member.get("ref"))] = attrs
        obj.clear()
    for osm_id, (ids, attrs) in sorted(ways.items()):
        if all(i in nodes for i in ids):
            yield osm_id, [nodes[i] for i in ids], {**attrs, **outer_tags.get(osm_id, {})}


def number(raw, limit, allow_feet=False):
    match = re.fullmatch(r"(\d+(?:\.\d+)?)\s*(m|ft|')?", raw or "")
    if not match:
        return None
    value = float(match[1])
    if match[2] in ("ft", "'"):
        if not allow_feet:
            return None
        value *= .3048
    return round(value, 3) if 0 < value <= limit else None


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=ROOT / "data/roads.osm")
    xml = parser.parse_args().source
    if not xml.is_file():
        parser.error(f"Missing {xml}. Run the street importer first or pass --source /path/to/map.osm.")
    city = json.loads(BOUNDARY.read_text())[0]
    roads = json.loads((ROOT / "src/generated/roads.json").read_text())
    lon, lat = roads["origin"]
    # WGS84 metre grid shared with scripts/bake.mjs, X east and Z south.
    e2 = .00669437999014
    k = 1 - e2*sin(radians(lat))**2
    mx = radians(6378137)*cos(radians(lat))/k**.5
    mz = radians(6378137)*(1-e2)/k**1.5
    boundary = affine_transform(shape(city["geojson"]), [mx, 0, 0, -mz, -lon*mx, lat*mz])
    inside, nearby = prep(boundary), prep(boundary.buffer(BUFFER))
    buildings, grounds, landmarks = [], [], []
    in_city = 0
    for osm_id, ring, attrs in parse(xml):
        kind = attrs.get("building")
        use = attrs.get("leisure") or attrs.get("amenity")
        if kind in {"no", "roof", "construction", "ruins", "shed"}:
            continue
        if not kind and use not in GROUNDS and osm_id not in LANDMARKS:
            continue
        outline = Polygon([((x-lon)*mx, (lat-y)*mz) for x, y in ring])
        if outline.area < 1 or not nearby.intersects(outline):
            continue
        feature = {"osmId": osm_id, "ring": ring}
        if not kind and use in GROUNDS:
            feature["type"] = use
            if attrs.get("sport"):
                feature["sport"] = attrs["sport"]
            if use in {"park", "sports_centre"} and "name" in attrs:
                feature["name"] = attrs["name"]
            grounds.append(feature)
        elif kind:
            in_city += int(inside.intersects(outline))
            feature["type"] = kind
            if height := number(attrs.get("height"), 120, True):
                feature["height"] = height
            if levels := number(attrs.get("building:levels"), 30):
                feature["levels"] = levels
            if osm_id in LABELS:
                feature["name"] = LABELS[osm_id]
            buildings.append(feature)
        if osm_id in LANDMARKS:
            center = outline.centroid
            name = attrs.get("name") or LABELS.get(osm_id)
            if osm_id == 394227414 and kind == "train_station":
                # The adjacent VTA stop nodes carry the complex's public name.
                name = "Milpitas Transit Center"
            if not name:
                continue
            landmarks.append({"name": name, "way": osm_id,
                              "centerXZ": [round(center.x, 2), round(center.y, 2)],
                              "boundsXZ": [round(c, 2) for c in outline.bounds]})
    if "65548770" in roads["nodes"]:
        x, y = roads["nodes"]["65548770"]
        landmarks.append({"name": "Ed R. Levin County Park at Downing Road", "node": 65548770,
                          "centerXZ": [round((x-lon)*mx, 2), round((lat-y)*mz, 2)]})
    if not buildings:
        parser.error("No Milpitas building outlines in this OSM extract.")
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps({"buildings": buildings, "grounds": grounds}, ensure_ascii=False,
                                 separators=(",", ":")) + "\n", encoding="utf-8")
    manifest = {
        "layer": "OpenStreetMap building exteriors and grounds",
        "source": PBF,
        "acquired": date.fromtimestamp(xml.stat().st_mtime).isoformat(),
        "sourceSha256": sha256(xml.read_bytes()).hexdigest(),
        "sourceDigestScope": "OSM XML subset from scripts/roads_clip.py",
        "cropWestSouthEastNorth": CROP,
        "cityBoundary": f"https://www.openstreetmap.org/relation/{city['osm_id']}",
        "cityBoundaryFile": str(BOUNDARY.relative_to(ROOT)),
        "selection": f"Exterior rings intersecting Milpitas with a {BUFFER} m scenery buffer.",
        "projection": "WGS 84 in longitude, latitude degrees. The crop and game share a local east/south metre grid.",
        "originLongitudeLatitude": [lon, lat],
        "attribution": "© OpenStreetMap contributors",
        "notice": "https://www.openstreetmap.org/copyright",
        "databaseLicense": "Open Database License 1.0 https://opendatacommons.org/licenses/odbl/1-0/",
        "output": str(OUTPUT.relative_to(ROOT)),
        "outputSha256": sha256(OUTPUT.read_bytes()).hexdigest(),
        "counts": {"buildings": len(buildings), "intersectCity": in_city, "bufferOnly": len(buildings)-in_city,
                   "grounds": len(grounds), "groundsByType": dict(Counter(b["type"] for b in grounds)),
                   "measuredOrTaggedHeight": sum("height" in b for b in buildings),
                   "taggedLevels": sum("levels" in b for b in buildings)},
        "publicLandmarkReferences": REFERENCES,
        "publicLandmarkGeometry": landmarks,
        "approximations": [
            "Only complete closed exterior ways. Courtyards, multipart rings split across several ways, roof-only covers and sheds omitted.",
            "Rings omit the repeated closing point. osmId identifies the exterior way, including for multipolygons.",
            "Five public venue labels attached to representative outlines. Tenant names may refer to part of a strip.",
            "Original stylized models and inferred heights where source tags are absent. No facade imagery or street addresses.",
        ],
    }
    MANIFEST.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(OUTPUT, manifest["counts"])


if __name__ == "__main__":
    main()
