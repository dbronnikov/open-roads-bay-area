"""Build the full Milpitas public street layer from the shared Geofabrik crop.

With osmium and shapely installed, run scripts/roads_clip.py once and then
python3 scripts/roads.py. Use --source /path/to/map.osm for a cached local
XML crop. All game builds use bundled layers and require no Python or network.
"""
from argparse import ArgumentParser
from collections import defaultdict, Counter
from datetime import date
from hashlib import sha256
from pathlib import Path
import json
import xml.etree.ElementTree as ET

import shapely as shp
from shapely.affinity import scale
from shapely.geometry import LineString, shape


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'src' / 'generated' / 'roads.json'
MANIFEST = ROOT / 'data' / 'roads-manifest.json'
CITY = ROOT / 'data' / 'roads-city.json'
CITY_URL = ('https://nominatim.openstreetmap.org/search?city=Milpitas&state=California'
            '&country=USA&format=jsonv2&polygon_geojson=1&limit=1')
BOUNDS = [-121.936, 37.392, -121.833, 37.471]
SPAWN_STREET_NODE = 5372825612  # Ayer Street
FREEWAYS = {'motorway', 'motorway_link'}
CLASSES = FREEWAYS | {'trunk', 'primary', 'secondary', 'tertiary', 'trunk_link', 'primary_link',
           'secondary_link', 'tertiary_link', 'unclassified', 'residential',
           'living_street', 'road'}
KEYS = {'highway', 'name', 'access', 'vehicle', 'motor_vehicle', 'motorcar',
        'bridge', 'tunnel', 'layer', 'surface', 'oneway', 'junction', 'lanes',
        'maxspeed', 'width', 'ref', 'service', 'expressway'}
FREEWAY_KEYS = KEYS | {'destination', 'destination:ref', 'destination:street',
                       'destination:lanes', 'destination:ref:lanes', 'junction:ref',
                       'hov', 'hov:lanes', 'hov:lanes:conditional', 'toll:lanes',
                       'turn:lanes', 'change:lanes', 'placement', 'maxspeed:advisory'}
# WGS84 local longitude and latitude degree lengths at Park Victoria.
MX, MY = 88501.40025591839, 110985.8
BUFFER_M = 300


def tags(elem):
    return {tag.attrib['k']: tag.attrib['v'] for tag in elem.findall('tag')}


def allowed(t):
    permission = next((t[k] for k in ['motorcar', 'motor_vehicle', 'vehicle', 'access'] if k in t), 'yes')
    return permission in ('yes','designated','permissive','destination')


def selection(t):
    if t.get('area') == 'yes':
        return 'area'
    if not allowed(t):
        return 'restricted'
    if t.get('highway') in CLASSES:
        return 'street'
    if t.get('highway') == 'service':
        if t.get('service') == 'alley':
            return 'named service' if t.get('name') else 'alley'
        if not t.get('service') and t.get('name'):
            return 'named service'
        # Both are street-named, through-access connectors in the source.
        if t.get('service') == 'parking_aisle' and t.get('name') in {
                'Coyote Creek Way', 'Park Victoria Road'}:
            return 'named service'
    return 'other'


def components(adj):
    left = set(adj)
    while left:
        queue = [SPAWN_STREET_NODE if SPAWN_STREET_NODE in left else min(left)]
        seen = set()
        while queue:
            head = queue.pop()
            if head not in seen:
                seen.add(head)
                queue.extend(adj[head] - seen)
        left -= seen
        yield seen


def import_osm(path):
    city_data = json.loads(CITY.read_text())[0]
    assert city_data['osm_id'] == 112134 and city_data['name'] == 'Milpitas'
    rings = city_data['geojson']['coordinates']
    city = scale(shape(city_data['geojson']), MX, MY, origin=(0,0))
    assert city.is_valid and city.area > 34e6
    buffered = city.buffer(BUFFER_M)
    shp.prepare(city)
    shp.prepare(buffered)
    tree = ET.parse(path)
    coords, blocked, exits = {}, set(), {}
    for node in tree.findall('node'):
        nid = int(node.attrib['id'])
        coords[nid] = [float(node.attrib['lon']), float(node.attrib['lat'])]
        t = tags(node)
        if t.get('highway') == 'motorway_junction':
            exits[nid] = {k:v for k,v in t.items() if k in {'highway','ref','noref','unsigned_ref'}}
        if t.get('barrier') in ('gate','lift_gate','block','bollard','chain') and (
                t.get('locked') == 'yes' or not allowed(t) or t.get('barrier') in ('block','bollard')):
            blocked.add(nid)

    candidates, omitted = [], Counter()
    graph = defaultdict(set)
    interior, cut, named, city_ids = set(), set(), set(), set()
    city_edges = set()
    city_distance = 0
    source_ways, public_nodes = [], set()
    for way in tree.findall('way'):
        t = tags(way)
        if t.get('highway') not in CLASSES | {'service'}:
            continue
        ids = [int(nd.attrib['ref']) for nd in way.findall('nd')]
        why = selection(t)
        if why in ('street','named service'):
            public_nodes.update(ids)
        source_ways.append((int(way.attrib['id']),ids,t,why))
    for wid,ids,t,why in source_ways:
        xy = [(coords[n][0]*MX,coords[n][1]*MY) for n in ids]
        if why not in ('street','named service') and not (
                why == 'alley' and public_nodes.intersection(ids)):
            if city.intersects(LineString(xy)):
                omitted[why] += 1
            continue
        keys = FREEWAY_KEYS if t['highway'] in FREEWAYS else KEYS
        data = {k:v for k,v in t.items() if k in keys}
        data.setdefault('name','')
        nodes = []
        bollards = [j for j,n in enumerate(ids) if n in blocked]
        for i,(a,b) in enumerate(zip(ids,ids[1:])):
            line = LineString(xy[i:i+2])
            # A public cul-de-sac up to a terminal gate remains drivable.
            # The centre of Coyote Creek Way has no motor access from either
            # end because OSM places motor_vehicle=no bollards across it.
            if wid == 502164430 and len(bollards)==2:
                closed = bollards[0] <= i < bollards[1]
            else:
                closed = (a in blocked and i>0) or (b in blocked and i<len(ids)-2)
            if closed:
                if city.intersects(line):
                    omitted['blocked segments'] += 1
                nodes = []
                continue
            real = city.intersects(line)
            if real:
                interior.update((a,b))
                city_ids.add(wid)
                city_edges.add((wid,a,b))
                city_distance += city.intersection(line).length
                if data['name']:
                    named.add(data['name'])
            # Keep adjacent pairs only. Never reconnect runs separated by a
            # gate, restricted segment or excursions beyond the crop.
            if not real and not buffered.covers(line):
                cut.update((a,b))
                nodes = []
                continue
            if not nodes or nodes[-1] != a:
                nodes = [a]
                candidates.append(dict(id=wid,nodes=nodes,tags=data))
            nodes.append(b)
            graph[a].add(b)
            graph[b].add(a)
    groups = [g for g in components(graph) if g & interior]
    retained = set().union(*groups)
    ways = [w for w in candidates if w['nodes'][0] in retained]
    names = defaultdict(set)
    for way in ways:
        for node in way['nodes']:
            names[node].add(way['tags']['name'])
    if 'Ayer Street' not in names[SPAWN_STREET_NODE]:
        raise ValueError('Ayer Street spawn missing. Check OSM changes before rebaking.')
    # Verify the crossing using the actual street names on shared OSM nodes.
    victoria = {'North Park Victoria Drive', 'South Park Victoria Drive'}
    junction = sorted(n for n, ns in names.items()
                      if 'East Calaveras Boulevard' in ns and ns & victoria)
    if not junction:
        raise ValueError('Park Victoria × East Calaveras has no shared OSM node')
    origin = min(junction, key=lambda n: coords[n][1])  # SW corner
    streets = dict(origin=coords[origin], nodes={n: coords[n] for n in sorted(retained)},
                   ways=ways, exits={n:exits[n] for n in sorted(exits.keys() & retained)},
                   boundary=rings[0], boundaryHoles=rings[1:], boundsCuts=sorted(cut & retained))
    proof = [dict(node=n, lonlat=coords[n], names=sorted(names[n])) for n in junction]
    records = [(w['id'],a,b) for w in ways for a,b in zip(w['nodes'],w['nodes'][1:])]
    assert not city_edges.difference(records)
    assert len({(min(a,b),max(a,b)) for _,a,b in records}) == len(records)
    assert all(BOUNDS[0] <= x <= BOUNDS[2] and BOUNDS[1] <= y <= BOUNDS[3]
               for x,y in streets['nodes'].values())
    # Spatially audit every crossing independently of the ID graph.
    geometries = [LineString([coords[a],coords[b]]) for _,a,b in records]
    crossings = []
    for i,j in zip(*shp.STRtree(geometries).query(geometries, predicate='intersects')):
        if i>=j:
            continue
        first,a,b = records[i]
        second,c,d = records[j]
        if {a,b}.isdisjoint({c,d}):
            crossings.append([first,second])
    tags_by_id = {w['id']:w['tags'] for w in ways}
    assert all(tags_by_id[a].get('layer','0') != tags_by_id[b].get('layer','0')
               for a,b in crossings), 'Review an unjoined same-level crossing before building.'
    audit = dict(inCityEligibleWays=len(city_ids), inCityEligibleSegments=len(city_edges),
                 inCityEligibleNames=len(named), inCityMissingSegments=len(city_edges.difference(records)),
                 inCityCenterlineKm=round(city_distance / 1000,3), inCityNames=sorted(named),
                 gradeSeparatedCrossingWayPairs=sorted(crossings), componentCount=len(groups),
                 outsideSpawnComponents=[dict(seed=min(g),nodeCount=len(g),
                                  streets=sorted({name for n in g for name in names[n] if name}))
                             for g in groups[1:]],
                 bufferedEdgeCount=len(records), bufferedCenterlineKm=round(sum(
                     ((MX*(coords[a][0]-coords[b][0]))**2+(MY*(coords[a][1]-coords[b][1]))**2)**.5
                     for _,a,b in records)/1000,3),
                 fromSpawnNodes=len(groups[0]), outsideSpawnNodes=len(retained - groups[0]),
                 omitted=dict(omitted))
    return streets, proof, audit


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, default=ROOT / 'data' / 'roads.osm')
    path = parser.parse_args().source
    if not path.is_file():
        raise SystemExit('Run python3 scripts/roads_clip.py or specify a cached --source XML.')
    streets, proof, audit = import_osm(path)
    digest = sha256(path.read_bytes()).hexdigest()
    metadata = {
        'source': 'OpenStreetMap via Geofabrik, Northern California regional PBF',
        'url': 'https://download.geofabrik.de/north-america/us/california/norcal/norcal-261211.osm.pbf',
        'regionalIndex': 'https://download.geofabrik.de/north-america/us/california/norcal/',
        'snapshotDate': '2026-12-11',
        'acquired': date.fromtimestamp(path.stat().st_mtime).isoformat(),
        'sha256': digest,
        'checksumScope': 'shared OSM XML city crop generated by scripts/roads_clip.py',
        'attribution': '© OpenStreetMap contributors',
        'copyright': 'https://www.openstreetmap.org/copyright',
        'license': 'Open Data Commons Open Database License (ODbL) 1.0',
        'license_url': 'https://opendatacommons.org/licenses/odbl/1-0/',
        'license_scope': 'OpenStreetMap data and derived street and boundary databases',
        'layer': str(OUTPUT.relative_to(ROOT)),
        'projection': 'WGS 84 (EPSG:4326), [longitude, latitude] degrees. Local audit uses '
                      '88,501.4 m per longitude degree and 110,985.8 m per latitude degree.',
        'bbox_wsen': BOUNDS,
        'municipalBoundary': {
            'name': 'Milpitas, Santa Clara County, California',
            'relation': 'https://www.openstreetmap.org/relation/112134',
            'url': CITY_URL,
            'acquired': '2026-12-12',
            'layer': 'data/roads-city.json',
            'sha256': sha256(CITY.read_bytes()).hexdigest(),
            'bufferM': BUFFER_M,
            'crop': 'Keep every eligible segment intersecting the OSM municipal polygon '
                    'and adjacent segments fully inside the buffer. Ignore components '
                    'entirely outside the municipal boundary. No invented edge links.',
        },
        'selection': 'Local streets through motorways and ramps, including unsigned segments. '
                     'Public or destination access assumed unless OSM limits motor vehicles. '
                     'Includes named service streets and directly connected alleys, including '
                     'Coyote Creek Way and Park Victoria Road through-access parking connectors. '
                     'Excludes driveways, most parking aisles, private or '
                     'restricted roads and carriageways blocked by mapped bollards or locked gates.',
        'approximation': 'OSM centreline connectivity by shared node ID, including split carriageways. '
                         'Turn restrictions and lane-level geometry are not simulated. '
                         'Partial streets across the city limit end at original nodes in boundsCuts. '
                         'Names and public access reflect mapped tags, not an official street inventory.',
        'component_seed': SPAWN_STREET_NODE,
        'intersection': proof,
        'origin_lonlat': streets['origin'],
        'ways': len(streets['ways']),
        'nodes': len(streets['nodes']),
        'uniqueNames': len({w['tags']['name'] for w in streets['ways']} - {''}),
        'gradeTaggedWays': len({w['id'] for w in streets['ways'] if {'layer','bridge','tunnel'} & w['tags'].keys()}),
        'coverage': audit,
    }
    if digest == '769fc4abd8ac253bb47f28d023d9bda7f1a2fbd0e1c6ec4da327662a14d1897d':
        metadata['pbfSha256'] = '82d13d4448b86ef0dce47ea91364256b0cceb4c680aaa296e2627902d6e34ad4'
    OUTPUT.parent.mkdir(exist_ok=True, parents=True)
    OUTPUT.write_text(json.dumps(streets, separators=(',', ':')) + '\n')
    MANIFEST.write_text(json.dumps(metadata, ensure_ascii=False, indent=2) + '\n')
    print(f"Imported {metadata['ways']} way runs, {metadata['nodes']} nodes, {metadata['uniqueNames']} street names")
    print("Park Victoria × East Calaveras:", proof)
    print({k:v for k,v in audit.items() if k != 'inCityNames'})


if __name__ == '__main__':
    main()
