"""Extract the Sierra loop from the identical Geofabrik snapshot used in the city.

python3 scripts/sierra_roads.py --out ../inputs/roads
Pass --pbf /path/to/norcal-261211.osm.pbf to refresh the raw subset (osmium 4.4).
Append --buildings for the lower corridor building layer (Shapely 2).
Offline regeneration from the cached subset uses only the standard library.
"""
import argparse
from collections import defaultdict, deque
import hashlib
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REGION = 'sierra-loop'
SPLIT = 65447190   # E Calaveras × Piedmont
EXIT = 65548827    # final original Calaveras node
ENTRY = 4170405705 # southernmost original Piedmont node
LEGS = [
    ('East Calaveras Boulevard', SPLIT, 65548748),
    ('Calaveras Road', 65548748, EXIT),
    ('Calaveras Road', EXIT, 65548834),
    ('Felter Road', 65548834, 65652879),
    ('Sierra Road', 65652879, 1111269601),
    ('Piedmont Road', 1111269601, ENTRY),
    ('Piedmont Road', ENTRY, SPLIT),
]
# Different public carriageway when travelling the other way at Sierra × Piedmont.
RETURN_LEGS = [('Piedmont Road', ENTRY, 65603182), ('Sierra Road', 65603182, 1111269601)]
MX, MY = 88501.40025591839, 110985.82300890304
SHA = '82d13d4448b86ef0dce47ea91364256b0cceb4c680aaa296e2627902d6e34ad4'
CREDIT = '© OpenStreetMap contributors, ODbL 1.0 https://www.openstreetmap.org/copyright'
URL = 'https://download.geofabrik.de/north-america/us/california/norcal/norcal-261211.osm.pbf'


def dump(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n')


def public(t):
    keys = ('access','vehicle','motor_vehicle','motorcar')
    return (all(t.get(k, 'yes') in ('yes','designated') for k in keys)
            and not any(k.split(':')[0] in keys and ':' in k for k in t)
            and 'barrier' not in t and 'construction' not in t)


def find(ways, nodes, leg):
    name, start, end = leg
    links = defaultdict(list)
    for wid, way in ways.items():
        tags = way['tags']
        if (tags['name'] != name or tags['highway'] not in ('tertiary', 'secondary')
                or not public(tags) or tags.get('oneway','no') not in ('no','yes','-1')):
            continue
        for a,b in zip(way['nodes'], way['nodes'][1:]):
            if not public(nodes[a][2]) or not public(nodes[b][2]):
                continue
            if tags.get('oneway') != '-1':
                links[a].append((b, wid, False))
            if tags.get('oneway') != 'yes':
                links[b].append((a, wid, True))
    q = deque([start])
    prev = {start:None}
    while q:
        a = q.popleft()
        if a == end:
            break
        for b,wid,rev in links[a]:
            if b not in prev:
                prev[b] = (a,wid,rev)
                q.append(b)
    if end not in prev:
        raise ValueError(f'No directed public path for {leg}')
    path = []
    while end != start:
        a,wid,rev = prev[end]
        path.append((wid, rev, a, end))
        end = a
    return path[::-1]


def features(ways,nodes,path):
    result = []
    for wid,rev,a,b in path:
        if result and result[-1]['properties']['nodes'][-1] != a:
            raise ValueError(f'Unjoined OSM node {a}')
        if not result or result[-1]['properties']['id'] != wid:
            result.append(dict(type='Feature',
                properties=dict(id=wid,nodes=[a],tags=ways[wid]['tags'],reversed=rev),
                geometry=dict(type='LineString',coordinates=[nodes[a][:2]])))
        result[-1]['properties']['nodes'].append(b)
        result[-1]['geometry']['coordinates'].append(nodes[b][:2])
    return dict(type='FeatureCollection',region=REGION,attribution=CREDIT,features=result)


def length(nodes,path):
    return round(sum(math.hypot((nodes[b][0]-nodes[a][0])*MX, (nodes[b][1]-nodes[a][1])*MY)
                     for _,_,a,b in path),2)


def digest(path):
    h = hashlib.sha256()
    with path.open('rb') as reader:
        for chunk in iter(lambda:reader.read(1<<20), b''):
            h.update(chunk)
    return h.hexdigest()


def extract(src,raw):
    import osmium as osm

    if digest(src) != SHA:
        raise ValueError('Use the city snapshot. Other snapshots require reviewing the anchor IDs.')
    # Limit to the exact highway names. Match the complete loop and opposite
    # carriageways by direction, then keep complete original ways and nodes.
    names = sorted({name for name,_,_ in LEGS})
    candidates = osm.FileProcessor(src,osm.osm.WAY).with_filter(
        osm.filter.TagFilter(*[('name',name) for name in names]))
    ways = {w.id: dict(tags=dict(w.tags),nodes=[n.ref for n in w.nodes],version=w.version)
            for w in candidates if w.tags.get('highway') in ('tertiary','secondary')}
    refs = {n for w in ways.values() for n in w['nodes']}
    nodes = {n.id:[n.lon,n.lat,dict(n.tags)] for n in
             osm.FileProcessor(src,osm.osm.NODE).with_filter(osm.filter.IdFilter(refs))}
    active = {wid for leg in LEGS+RETURN_LEGS for wid,_,_,_ in find(ways,nodes,leg)}
    ways = {wid:w for wid,w in ways.items() if wid in active}
    refs = {n for w in ways.values() for n in w['nodes']}
    nodes = {n:v for n,v in nodes.items() if n in refs}
    relations = osm.FileProcessor(src,osm.osm.RELATION).with_filter(
        osm.filter.TagFilter(('type','restriction')))
    restrictions = {r.id:dict(tags=dict(r.tags),members=[(m.type,m.ref,m.role) for m in r.members])
                    for r in relations if any(m.type=='w' and m.ref in active for m in r.members)}
    # Store only intersection evidence for the preserve. No geometry off-road.
    witness = osm.FileProcessor(src,osm.osm.WAY).with_filter(
        osm.filter.IdFilter([309845049,1346957091,302313910,8968598]))
    excluded = {w.id:dict(tags=dict(w.tags),touches=[n.ref for n in w.nodes if n.ref in refs])
                for w in witness}
    dump(raw,dict(source=URL,pbfSha256=SHA,attribution=CREDIT,ways=ways,nodes=nodes,
                  restrictions=restrictions,excludedWitnesses=excluded))


def check_turns(restrictions,path):
    # Fail closed for unknown restriction patterns. These relations are
    # evidence at joins only, not a replacement for a general router.
    for rel in restrictions.values():
        members = {role:(typ,ref) for typ,ref,role in rel['members']}
        turn = rel['tags']['restriction']
        assert turn in ('no_u_turn','no_right_turn','no_left_turn')
        assert len(rel['members']) == 3 and members['via'][0] == 'n'
        for (w1,_,a,b),(w2,_,c,d) in zip(path,path[1:]):
            if (w1,b,w2) == (members['from'][1],members['via'][1],members['to'][1]):
                assert b == c and turn == 'no_u_turn' and w1 == w2 and a != d, rel


def report(out, data, nodes, ways, legs, reverse):
    loop = sum(legs,[])
    route = sum(legs[2:6],[])
    check_turns(data['restrictions'],loop+loop[:1])
    check_turns(data['restrictions'],reverse+[(wid,not rev,b,a) for wid,rev,a,b in legs[4][::-1]])
    assert data['pbfSha256'] == SHA
    assert len(set(a for _,_,a,b in loop)) == len(loop)
    assert data['excludedWitnesses']['309845049']['touches'] == [3151837509,3151837517]
    assert data['excludedWitnesses']['1346957091']['touches'] == [3065771774]
    assert data['excludedWitnesses']['8968598']['touches'] == [65652879]
    joins = []
    for i,(name,_,n) in enumerate(LEGS):
        following = (i+1) % len(LEGS)
        before,after = legs[i][-1][0],legs[following][0][0]
        assert n in ways[before]['nodes'] and n in ways[after]['nodes']
        joins.append(dict(node=n,lonlat=nodes[n][:2],incoming=[name,before],outgoing=[LEGS[following][0],after],
                          priorLegMetres=length(nodes,legs[i]),existingTieIn=n in (EXIT,ENTRY),
                          link=f'https://www.openstreetmap.org/node/{n}'))
    buildings_path = out/'buildings.geojson'
    extras = {}
    if buildings_path.exists():
        footprints = json.loads(buildings_path.read_text())['features']
        extras = dict(exteriorWays=len(footprints),
                      taggedHeight=sum('height' in f['properties'] for f in footprints),
                      taggedLevels=sum('levels' in f['properties'] for f in footprints),
                      selection='Complete closed building ways strictly within 100 m of the directed new Piedmont and lower Sierra (from node 10142276690). Omit tiny/invalid, shed, roof-only, ruins, construction, and duplicate base way IDs or outlines. Exterior only, no addresses, labels, or guessed heights.')
    details = dict(region=REGION,source=URL,pbfSha256=SHA,attribution=CREDIT,
                   license='https://opendatacommons.org/licenses/odbl/1-0/',
                   snapshotUTC='2026-12-11T21:21:20Z',coordinates='WGS84 longitude, latitude',
                   metresPerDegree=[MX,MY],loopMetres=length(nodes,loop),extensionMetres=length(nodes,route),
                   loopEdges=len(loop),newEdges=len(route),joins=joins,
                   files={'route.geojson':'Ordered additive Calaveras to northbound Piedmont, including both original tie-in nodes.',
                          'loop.geojson':'Full ordered circuit. Includes existing streets. Do not add these a second time.',
                          'piedmont-south.geojson':'Optional southbound path from Piedmont tie-in to Sierra. Two-way segments duplicate route.geojson in reverse. Use only new way IDs for complementary carriageways.',
                          'source.json':'Raw complete way tags and node arrays with mapped turn restrictions, plus off-route witness tags and shared nodes only.'},
                   review=dict(directedTurnRelations=len(data['restrictions']),
                               access='Only named secondary/tertiary roads with no mapped barrier or restricted car access. No prohibited transition in mapped restrictions. This checks the snapshot, not live traffic or closures.',
                               roadDirection='Coordinates and node IDs are in driving order. Tags remain in original way orientation. reversed=true indicates traversal opposite to source on a two-way road.',
                               preserve='Sierra Road at public preserve frontage. OSM way 309845049 touches 3151837509 (in) and 3151837517 (out), Aquila Loop Trail touches 3065771774. No side access in this import. No roadside parking.',
                               authority='https://www.openspaceauthority.org/preserve/sierra-vista',
                               piedmontIntersection='https://www.sanjoseca.gov/home/showpublisheddocument/118033/638754945253200000#page=20'),
                   buildings=extras,sha256={f.name:digest(f) for f in sorted(out.iterdir())
                                          if f.name=='source.json' or f.suffix=='.geojson'})
    (out/'manifest.json').write_text(json.dumps(details,ensure_ascii=False,indent=2)+'\n')


def check_geometry(city, route, nodes):
    # Audit all geometric intersections, independent of the ID graph.
    from shapely import STRtree
    from shapely.geometry import LineString

    additions = [LineString([nodes[a][:2], nodes[b][:2]]) for _,_,a,b in route]
    line = LineString([nodes[EXIT][:2]] + [nodes[b][:2] for _,_,a,b in route])
    assert line.is_simple
    previous = [(a,b) for w in city['ways'] for a,b in zip(w['nodes'], w['nodes'][1:])]
    index = STRtree([LineString([city['nodes'][str(a)], city['nodes'][str(b)]])
                     for a,b in previous])
    hits = list(zip(*index.query(additions, predicate='intersects')))
    assert len(hits) == 2
    assert {node for i,j in hits for node in route[i][2:] if node in previous[j]} == {EXIT,ENTRY}


def buildings(src, out, route, nodes):
    """Only OSM closed building ways by new Piedmont & developed lower Sierra."""
    import osmium as osm
    from shapely.geometry import LineString, Polygon, mapping
    from shapely.geometry.polygon import orient
    from buildings import number

    # First 35 mph Sierra segment downhill. No rural and preserve buildings.
    start = next(i for i,e in enumerate(route) if e[2] == 10142276690)
    ids = [route[start][2]] + [b for _,_,_,b in route[start:]]
    lon,lat = nodes[ids[0]][:2]
    def xy(coord):
        return ((coord[0]-lon)*MX, (coord[1]-lat)*MY)
    centerline = LineString([xy(nodes[i]) for i in ids])
    buffer = centerline.buffer(100)
    base = json.loads((ROOT / 'src/generated/buildings.json').read_text())['buildings']
    existing = {b['osmId'] for b in base}
    def key(ring):
        return frozenset(tuple(p) for p in ring)
    rings = {key(b['ring']) for b in base}
    result = []
    minx,miny,maxx,maxy = centerline.bounds
    keep = {'building','building:levels','height'}
    skipped = {'duplicate':0, 'invalid':0, 'outside':0}
    # The large coarse margin allows crossing ways. Final test uses each
    # complete ring, not its bounding box or first point.
    def near(w):
        if len(w.nodes) < 4 or not w.nodes[0].location.valid():
            return False
        x,y = xy((w.nodes[0].lon,w.nodes[0].lat))
        return minx-800 < x < maxx+800 and miny-800 < y < maxy+800
    stream = osm.FileProcessor(src).with_locations('sparse_mem_array')
    stream.with_filter(osm.filter.EntityFilter(osm.osm.WAY))
    stream.with_filter(osm.filter.KeyFilter('building'))
    for w in stream:
        if not near(w) or not w.is_closed() or w.tags['building'] in {'no','roof','construction','ruins','shed'}:
            continue
        ring = [(n.lon,n.lat) for n in w.nodes]
        poly = Polygon([xy(p) for p in ring])
        if poly.distance(centerline) > 100:
            continue
        if w.id in existing or key(ring) in rings:
            skipped['duplicate'] += 1
            continue
        if not poly.is_valid or poly.area < 1:
            skipped['invalid'] += 1
            continue
        if not poly.within(buffer):
            skipped['outside'] += 1
            continue
        rings.add(key(ring))
        props = dict(id=w.id,tags={k:v for k,v in w.tags if k in keep})
        if levels := number(w.tags.get('building:levels'),30):
            props['levels'] = levels
        if height := number(w.tags.get('height'),120,True):
            props['height'] = height
        result.append(dict(type='Feature',properties=props,geometry=mapping(orient(Polygon(ring)))))
    if not result:
        raise ValueError('Missing building footprints')
    dump(out/'buildings.geojson', dict(type='FeatureCollection',region=REGION,attribution=CREDIT,
                                       features=result))
    print('Additional closed building outlines',len(result),'skipped',skipped)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--out',type=Path,default=ROOT.parent / 'inputs' / 'roads')
    p.add_argument('--pbf',type=Path)
    p.add_argument('--buildings',action='store_true',help='Also refresh the closed building ways, requires Shapely 2 and --pbf')
    args = p.parse_args()
    if args.buildings and not args.pbf:
        p.error('The optional --buildings refresh requires --pbf')
    out = args.out
    out.mkdir(exist_ok=True,parents=True)
    raw = out / 'source.json'
    if args.pbf:
        extract(args.pbf,raw)
    data = json.loads(raw.read_text())
    ways = {int(k):v for k,v in data['ways'].items()}
    nodes = {int(k):v for k,v in data['nodes'].items()}
    city = json.loads((ROOT / 'src/generated/roads.json').read_text())
    legs = [find(ways,nodes,leg) for leg in LEGS]
    loop = sum(legs,[])
    route = sum(legs[2:6],[])
    reverse = sum([find(ways,nodes,leg) for leg in RETURN_LEGS],[])
    active = {wid for wid,*_ in loop+reverse}
    assert not any(way in active for way in [8968598,79430576])
    assert {EXIT,ENTRY}.issubset(city['boundsCuts'])
    assert {n for _,_,a,b in route for n in (a,b) if str(n) in city['nodes']} == {EXIT,ENTRY}
    city_edges = {(w['id'],a,b) for w in city['ways'] for a,b in zip(w['nodes'],w['nodes'][1:])}
    for wid,rev,a,b in legs[0]+legs[1]+legs[-1]:
        edge = (wid,b,a) if rev else (wid,a,b)
        assert edge in city_edges
        assert all(city['nodes'][str(n)] == nodes[n][:2] for n in [a,b])
    if args.buildings:
        check_geometry(city, route, nodes)
    for name,path in [('route',route), ('loop',loop), ('piedmont-south',reverse)]:
        dump(out / (name+'.geojson'),features(ways,nodes,path))
    if args.buildings:
        buildings(args.pbf,out,route,nodes)
    report(out,data,nodes,ways,legs,reverse)
    print('Extension',length(nodes,route),'m. Loop',length(nodes,loop),'m.')
    for leg,path in zip(LEGS,legs):
        print(leg,length(nodes,path),'m',nodes[leg[2]][:2])


if __name__ == '__main__':
    main()
