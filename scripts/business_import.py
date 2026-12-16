"""Refresh public Milpitas places from the same Geofabrik source as the roads.

After roads_clip.py, roads.py and buildings.py run:
    python3 scripts/business_import.py [--source data/roads.osm] [--pbf data/roads-region.osm.pbf]
Requires osmium and Shapely 2. The way crop omits many standalone POI nodes,
so the original PBF is required. No requests or live lookups at runtime.
"""
from argparse import ArgumentParser
from collections import Counter, defaultdict
from hashlib import sha256
import json
from math import cos, hypot, radians, sin
from pathlib import Path
import re
import xml.etree.ElementTree as ET

import osmium
from shapely import STRtree, union_all
from shapely.affinity import affine_transform
from shapely.geometry import LineString, Point, Polygon, shape
from shapely.ops import polygonize
from shapely.prepared import prep

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "src/generated"
CITY = ROOT / "data/roads-city.json"
AMENITIES = set("""
restaurant fast_food cafe dentist place_of_worship school bank fuel kindergarten
clinic prep_school post_office dojo childcare pharmacy ice_cream fire_station
doctors car_wash veterinary money_transfer bar music_school social_facility library
events_venue police studio cinema animal_boarding food_court pub animal_shelter
nightclub bureau_de_change training conference_centre marketplace community_centre
townhall theatre college hospital university arts_centre barbershop car_rental
courthouse language_school public_building driving_school gambling casino
""".split())
LEISURE = set("""
fitness_centre sports_centre amusement_arcade dance golf_course bowling_alley
miniature_golf indoor_play sports_hall tanning_salon trampoline_park escape_game
swimming_pool water_park ice_rink adult_gaming_centre
""".split())
HOMES = {"detached", "house", "semidetached_house", "terrace", "static_caravan",
         "bungalow", "residential", "garages", "garage", "shed"}
LANDUSE = {"retail", "commercial"}
# Only verified public facilities when an OSM name has no business tag.
# Avoid a generic fallback for 'building=yes': many labels are private homes,
# room numbers or other names unrelated to a venue.
PUBLIC = {
    "n368171163": "civic_centre", "n368173517": "community_centre",
    "n8526248039": "restaurant", "n14019047862": "place_of_worship",
    "n2123503967": "office", "n2123503985": "office",
    "w299388896": "data_centre", "w402323311": "industrial",
    "w667352068": "sports_centre", "w919056454": "college",
    "w39041853": "school", "w157809688": "school", "w174700553": "kindergarten",
    "r12226592": "medical_centre", "r12500043": "school",
}
# Some centers have only a building label, or their outline is an unnamed
# landuse enclosing that building. Keep the original outline's own ID.
CENTER_BUILDINGS = {
    "w39041312", "w39041322", "w157809667", "w157809697", "w174668194",
    "w202376788", "w314942708", "w315255689", "w505907836", "w505907852",
    "w828242365", "r12226592",
}

# These large tracts cross streets and include multiple independent centers.
# Retain the original parcel, but group tenants by the smaller real footprints
# instead of assigning every business in the area to one shopping center.
SUBCENTERS = {
    315255689, 315255693, 315255694, 550367729,  # N Milpitas and Dixon
    39041752, 39041754, 39041756, 95777763,      # Park Victoria and Dempsey
}
GUIDE = "https://gomilpitas.com/business-shopping/shops/shopping-centers-in-milpitas/"
FOOTHILL = "https://shapell.com/portfolio/foothill-square/"
SUNNYHILLS = "https://theeconiccompany.com/wp-content/uploads/2022/06/Milpitas_Sunnyhills-Center_Brochure.pdf#page=3"
# Primary name, alternate search names, reference. Address suffixes distinguish
# separate wings where OSM only has individual building footprints.
LABELS = {
    "w345175220": ("Abel Plaza", "Abel Square Shopping Center", GUIDE),
    "w252248569": ("Beresford Square Shopping Center", "Beresford Square", GUIDE),
    "w252248581": ("Beresford Square North", "",
                   "https://images4.loopnet.com/d2/xhKNwbp8WLgR4XSfdf7gPHFiAVKx0gvK9lGktYrGjJ8/document.pdf#page=8"),
    "w345175221": ("Calaveras Plaza Shopping Center", "Calaveras Plaza", GUIDE),
    "w39041752": ("Fiesta Shopping Center", "Fiesta Center", GUIDE),
    "w95777763": ("Calaveras Dempsey Retail", "Dempsey Retail Plaza",
                  "https://www.loopnet.com/Listing/49-91-Dempsey-Rd-Milpitas-CA/40218457/"),
    "w157811628": ("Foothill Square", "Foot Hill Square", FOOTHILL),
    "w39226276": ("Foothill Square · Jacklin Road", "Foot Hill Square", FOOTHILL),
    "w58169222": ("Great Mall", "Great Mall of the Bay Area", GUIDE),
    "w40479264": ("McCarthy Ranch Marketplace", "McCarthy Ranch Shopping Center", GUIDE),
    "w39041328": ("Seasons Marketplace", "Milpitas Mall Shopping Center, Seasons Shopping Mall", GUIDE),
    "w235487310": ("Milpitas Center", "Milpitas Center Shops & Restaurants", GUIDE),
    "w26448796": ("Milpitas Square", "", GUIDE),
    "w252248586": ("Milpitas Town Center", "", GUIDE),
    "w174702117": ("Milpitas Town Center · 481–497", "", "https://www.theeconiccompany.com/brochure/7725/#page=8"),
    "w1103151626": ("Park Victoria Shopping Center", "Ocean Market", GUIDE),
    "w1010104143": ("Park Victoria Plaza", "",
                    "https://images1.showcase.com/d2/LPyBlVFrIpp41gxKEWs1LcZqx091Q6kl6u0rSqD2If0/document.pdf#page=7"),
    "w943445011": ("Park Town Plaza", "Parktown Plaza", GUIDE),
    "w345175244": ("Serra Center", "", GUIDE),
    "w315255689": ("City Square Center", "City Square", GUIDE),
    "w315255694": ("Sunnyhills Center", "Sunnyhills Shopping Center, Sunny Hills", SUNNYHILLS),
    "w315255693": ("Sunnyhills Center · 42–62", "Sunnyhills Shopping Center, Sunny Hills", SUNNYHILLS),
    "w550367729": ("Crescent Square Shopping Center", "Crescent Square",
                   "https://www.asianmall.com/guides/crescent-square-shopping-center"),
    "w1307993418": ("Ulferts Center", "Milpitas Ulferts Center", GUIDE),
    "w557057039": ("Victorian Square Shopping Center", "Victorian Square", GUIDE),
    "w978665113": ("The Fields", "", "https://www.livethefields.com/"),
}
STREETS = {
    "w1384454876": "California Circle",
    "w26448836": "SanDisk Drive",
    "w345175245": "West Calaveras Boulevard & Butler Street",
    "w550367730": "North Milpitas Boulevard & Dixon Road",
    "w557057041": "Dempsey Road & South Park Victoria Drive",
}


def street_label(members):
    """Address range from mapped tenants only, never an invented plaza name."""
    numbers = defaultdict(list)
    for b in members:
        m = re.match(r"^(\d+) (.+?)(?: *#.+)?$", b.get("address", ""))
        if m:
            street = m[2].replace("S hillview drive", "South Hillview Drive")
            numbers[re.sub(r"\bBlvd\.?$", "Boulevard", street)].append(int(m[1]))
    if numbers:
        street = max(numbers, key=lambda k: len(numbers[k]))
        lo, hi = min(numbers[street]), max(numbers[street])
        return (f"{lo}–{hi}" if lo < hi else str(lo)) + " " + street
    return None


def classify(ident, t):
    for k in ("shop", "amenity", "tourism", "healthcare", "office", "craft", "leisure",
              "club", "industrial", "man_made", "building:use"):
        v = t.get(k)
        if not v or v in {"no", "vacant", "closed", "disused", "construction"}:
            continue
        if k == "amenity" and v not in AMENITIES:
            continue
        if k == "tourism" and v not in {"hotel", "hostel", "motel", "gallery", "museum", "theme_park"}:
            continue
        if k == "leisure" and v not in LEISURE:
            continue
        if k == "man_made" and v != "works":
            continue
        return k, v if v != "yes" else k
    if ident in PUBLIC:
        return "venue", PUBLIC[ident]
    if t.get("building") in {"commercial", "industrial", "office", "warehouse", "restaurant"}:
        return "building", t["building"]
    if t.get("landuse") == "industrial":
        return "landuse", "industrial"
    return None


def geometry(xml, pbf, project):
    """Keep individual source IDs for nodes, closed ways and multipolygons."""
    nodes, ways = {}, {}
    for _, element in ET.iterparse(xml):
        if element.tag not in {"node", "way", "relation"}:
            continue
        oid = int(element.get("id"))
        if element.tag == "node":
            nodes[oid] = project(float(element.get("lon")), float(element.get("lat")))
        if element.tag == "way":
            refs = [int(n.get("ref")) for n in element.findall("nd")]
            ways[oid] = [nodes[i] for i in refs]
            if len(refs) >= 4 and refs[0] == refs[-1]:
                tags = {t.get("k"): t.get("v") for t in element.findall("tag")}
                if "name" in tags or tags.get("landuse") in LANDUSE | {"residential"}:
                    yield "w" + str(oid), tags, Polygon(ways[oid]).buffer(0)
        element.clear()

    stream = osmium.FileProcessor(pbf, osmium.osm.NODE | osmium.osm.RELATION)
    stream.with_filter(osmium.filter.KeyFilter("name", "landuse"))
    for obj in stream:
        if obj.is_node():
            if -121.936 <= obj.lon <= -121.833 and 37.392 <= obj.lat <= 37.471:
                yield "n" + str(obj.id), dict(obj.tags), Point(project(obj.lon, obj.lat))
        elif obj.tags.get("type") in {"multipolygon", "site"}:
            rings = defaultdict(list)
            for member in obj.members:
                if member.type == "w" and member.ref in ways:
                    rings[member.role].append(LineString(ways[member.ref]))
            outer = rings["outer"] + rings[""]
            if outer:
                area = union_all(list(polygonize(outer)))
                if rings["inner"]:
                    area = area.difference(union_all(list(polygonize(rings["inner"]))))
                if not area.is_empty:
                    yield "r" + str(obj.id), dict(obj.tags), area


def location(geom):
    p = geom.centroid
    return p if geom.covers(p) else geom.representative_point()


def normalize(name):
    return re.sub(r"[^\w]", "", re.sub(r"\b(inc|llc|ltd|corp)\.?$", "", name.casefold()))


def deduplicate(records):
    # One label for the store and its same-name in-house pharmacy, service
    # counter, etc. Different street or unit numbers preserve separate branches.
    def preference(b):
        return (b["kind"] not in {"supermarket", "fuel", "car", "bowling_alley"},
                "building" not in b, b["category"] in {"building", "landuse", "venue"},
                "address" not in b, b["id"][0] != "n", b["id"])

    groups = defaultdict(list)
    for item in sorted(records, key=preference):
        group = groups[normalize(item["name"])]
        for current in group:
            d = hypot(item["x"] - current["x"], item["z"] - current["z"])
            same = item.get("building") and item.get("building") == current.get("building")
            tagged = "address" in item and "address" in current
            if tagged and item["address"] != current["address"] and not (same and d < 12):
                continue
            if (same and d < 95) or (tagged and d < 60) or d < 32:
                current.setdefault("also", []).append(item["id"])
                if item["kind"] != current["kind"]:
                    services = current.setdefault("services", [])
                    if item["kind"] not in services:
                        services.append(item["kind"])
                for key in ("address", "brand"):
                    if key in item:
                        current.setdefault(key, item[key])
                break
        else:
            group.append(item)
    return sorted((p for group in groups.values() for p in group), key=lambda r: r["id"])


def collect(xml, pbf):
    lon, lat = json.loads((SRC / "roads.json").read_text())["origin"]
    e2 = .00669437999014
    k = 1 - e2 * sin(radians(lat))**2
    mx = radians(6378137) * cos(radians(lat)) / k**.5
    mz = radians(6378137) * (1 - e2) / k**1.5

    def project(u, v):
        return (round((u - lon) * mx, 2), round((lat - v) * mz, 2))

    boundary = affine_transform(shape(json.loads(CITY.read_text())[0]["geojson"]),
                                [mx, 0, 0, -mz, -mx * lon, mz * lat])
    city = prep(boundary)
    buildings = json.loads((SRC / "buildings.json").read_text())["buildings"]
    outlines = [Polygon([project(*p) for p in b["ring"]]).buffer(0) for b in buildings]
    index = STRtree(outlines)
    building_ids = {b["osmId"]: i for i, b in enumerate(buildings)}
    centers, labels, candidates, residential = {}, [], [], []

    for ident, t, geom in geometry(xml, pbf, project):
        if geom.is_empty:
            continue
        p = location(geom)
        if not city.covers(p):
            continue
        name = " ".join(t.get("name", "").split())
        land = t.get("landuse")
        if land == "residential" and geom.area:
            residential.append(geom)
        if land in LANDUSE and geom.area:
            centers[ident] = [land, geom, name, ident]
        if not name or t.get("access") in {"private", "no"}:
            continue
        if t.get("building") in HOMES and t.get("shop") != "car_repair":
            continue
        if name != "Milpitas High School" and re.match(
                r"^(Building \d+$|Milpitas High |MHS |\d+ East Calaveras$)", name):
            continue
        if ident in CENTER_BUILDINGS or t.get("shop") == "mall":
            labels.append((ident, name, geom))
            if "shop" not in t:
                continue
        pair = classify(ident, t)
        if pair:
            candidates.append((ident, name, t, pair, p))
    for wid in sorted(SUBCENTERS & building_ids.keys()):
        geom = outlines[building_ids[wid]]
        ident = "w" + str(wid)
        if city.covers(location(geom)):
            centers[ident] = ["building", geom, "", ident]
    for ident, name, geom in labels:
        # Keep an enclosing tract as the center. Do not invent parcel edges.
        containers = [(area.area, cid) for cid, (_, area, _, _) in centers.items()
                      if area.covers(location(geom)) and area.area >= geom.area * .95]
        if containers:
            parent = centers[min(containers)[1]]
            if not parent[2]:
                parent[2:] = [name, ident]
        else:
            centers[ident] = ["building", geom, name, ident]

    businesses = []
    neighborhoods = STRtree(residential)
    for ident, name, t, (category, kind), p in candidates:
        rec = dict(id=ident, name=name, kind=kind, category=category, x=round(p.x, 2), z=round(p.y, 2))
        areas = [(g.area, cid) for cid, (_, g, _, _) in centers.items() if g.covers(p)]
        if areas:
            rec["center"] = min(areas)[1]
        match = building_ids.get(int(ident[1:])) if ident[0] == "w" else None
        if match is not None:
            rec["match"] = "outline"
        elif "food truck" not in name.casefold() and kind != "street_vendor":
            nearby = sorted((outlines[i].distance(p), outlines[i].area, int(i))
                            for i in index.query(p, "dwithin", distance=12))
            if nearby:
                d, _, i = nearby[0]
                if d < .02:
                    match = i
                    rec["match"] = "inside"
                elif d <= 9 and (len(nearby) == 1 or nearby[1][0] >= d + 2):
                    match = i
                    rec.update(match="nearby", distance=round(d, 2))
        home = False
        if match is not None:
            b = buildings[match]
            home = ((b["type"] in HOMES and not (b["type"] == "garages" and kind == "car_repair"))
                    or (b["type"] == "yes" and outlines[match].area < 400 and kind != "fire_station"
                        and not areas and neighborhoods.query(p, "intersects").size > 0))
            if home and rec["match"] != "nearby":
                continue
            if home:
                rec.pop("match")
                rec.pop("distance", None)
            else:
                rec["building"] = b["osmId"]
        if (not areas and neighborhoods.query(p, "intersects").size and match is None
                and ident.startswith("n") and category != "shop"):
            continue
        # Only direct public venue tags. No contact fields, residents' names,
        # home addresses or inferred addresses from neighboring buildings.
        if t.get("brand"):
            rec["brand"] = t["brand"]
        if t.get("addr:housenumber") and t.get("addr:street") and not home:
            rec["address"] = t["addr:housenumber"] + " " + t["addr:street"]
            if t.get("addr:unit"):
                rec["address"] += " #" + t["addr:unit"]
        businesses.append(rec)
    compact = deduplicate(businesses)
    # A few multi-tenant buildings have no mapped retail parcel. Keep the
    # building footprint as a group, distinctly tagged and never a guessed lot.
    tenants = defaultdict(list)
    for b in compact:
        if "building" in b and "center" not in b:
            tenants[b["building"]].append(b)
    for wid, members in tenants.items():
        if len(members) < 3:
            continue
        cid = "w" + str(wid)
        geom = outlines[building_ids[wid]]
        if cid not in centers and city.covers(location(geom)):
            centers[cid] = ["building", geom, "", cid]
            for b in members:
                if b["match"] != "nearby":
                    b["center"] = cid

    grouped = defaultdict(list)
    for b in compact:
        grouped[b.get("center")].append(b)
    center_rows = []
    for ident, (kind, geom, name, label) in sorted(centers.items()):
        assert geom.geom_type == "Polygon", f"Review multipart center {ident}"
        p = location(geom)
        row = dict(id=ident, kind=kind, x=round(p.x, 2), z=round(p.y, 2),
                   ring=list(geom.exterior.coords)[:-1])
        if ident in LABELS:
            name, aliases, source = LABELS[ident]
            row["nameSource"] = source
            if aliases:
                row["aliases"] = aliases
        elif ident in STREETS or not name:
            name = STREETS.get(ident) or street_label(grouped[ident])
            row["nameSource"] = "street"
        elif label != ident:
            row["nameSource"] = label
        if name:
            row["name"] = name
        if geom.interiors:
            row["holes"] = [list(r.coords)[:-1] for r in geom.interiors]
        center_rows.append(row)

    meta = dict(source="OpenStreetMap via Geofabrik, Northern California",
                attribution="© OpenStreetMap contributors", notice="https://www.openstreetmap.org/copyright",
                license="Open Database License 1.0 https://opendatacommons.org/licenses/odbl/1-0/",
                sourceManifest="data/roads-manifest.json", cropSha256=sha256(xml.read_bytes()).hexdigest(),
                cityRelation=112134, originLongitudeLatitude=[lon, lat],
                projection="Local east/south metres rounded to centimetres",
                ids="OSM n = node, w = way, r = relation. Also lists merged duplicate IDs.",
                limits="Mapped public venue names, subject to omissions, moves and closures. "
                       "Polygon points are representative, not surveyed doors. Center membership by containment. "
                       "Building groups preserve multi-tenant outlines where larger centers are unmapped. "
                       "Names sourced to street are location labels, not official center names. "
                       "Nearby building matches are estimates within 9 m, with no competing outline within 2 m of that distance.",
                counts=dict(candidates=len(candidates), merged=len(businesses)-len(compact),
                            businesses=len(compact), centers=len(centers),
                            namedCenters=sum(bool(c.get("name")) for c in center_rows),
                            streetLabels=sum(c.get("nameSource") == "street" for c in center_rows),
                            categories=dict(Counter(b["category"] for b in compact)),
                            buildingMatch=dict(Counter(b.get("match","unmatched") for b in compact)),
                            centerMatches=sum("center" in b for b in compact),
                            addresses=sum("address" in b for b in compact)))
    return dict(businesses=compact, centers=center_rows, meta=meta)


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=ROOT / "data/roads.osm")
    parser.add_argument("--pbf", type=Path, default=ROOT / "data/roads-region.osm.pbf")
    args = parser.parse_args()
    data = collect(args.source, args.pbf)
    print(data["meta"]["counts"])
    (SRC / "businesses.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":"))
                                          + "\n", encoding="utf-8")
