"""Prepare the Sierra Loop map jurisdictions and audit public road alignment.

Requires Shapely >= 2.1 with GEOS >= 3.12, NumPy and, for --refresh, requests.
Run after sierra_roads.py. No network is used unless --refresh is passed.
The official geometry and audit are build inputs, never runtime services.
"""
from argparse import ArgumentParser
from collections import defaultdict
from hashlib import sha256
import json
from pathlib import Path

import numpy as np
import shapely as shp
from shapely.affinity import scale
from shapely.geometry import MultiPolygon, box, mapping, shape

ROOT = Path(__file__).resolve().parents[1]
PLANNING = ('https://services2.arcgis.com/tcv2cMrq63AgvbHF/ArcGIS/rest/services/'
            'PlanningOfficeDataService2/FeatureServer')
CENTERLINES = 'https://maps.santaclaracounty.gov/server/rest/services/opendata/SCCGISHUB/MapServer/21'
BBOX = (-121.94, 37.34, -121.74, 37.48)
AREAS = {'MILPITAS': 'Milpitas', 'SAN JOSE': 'San José',
         'UNINCORPORATED': 'Unincorporated Santa Clara County'}
ROAD_NAMES = {'East Calaveras Boulevard': 'CALAVERAS', 'Calaveras Road': 'CALAVERAS',
              'Felter Road': 'FELTER', 'Sierra Road': 'SIERRA', 'Piedmont Road': 'PIEDMONT'}
MX, MY = 88501.40025591839, 110985.8  # Same local metres/degree as roads.py.


def dump(path, obj, *, summary=False):
    path.write_text(json.dumps(obj, indent=2 if summary else None, ensure_ascii=False,
                               separators=None if summary else (',', ':')) + '\n')


def sources():
    common = dict(geometryType='esriGeometryEnvelope', inSR=4326, outSR=4326,
                  geometryPrecision=7, f='geojson')
    for layer in [2, 36]:
        yield f'scc-{layer}.geojson', f'{PLANNING}/{layer}', {
            **common, 'geometry': ','.join(map(str, BBOX)), 'outFields': '*'}
    yield 'centerlines.geojson', CENTERLINES, {
        **common, 'where': "UPPER(ST_NAME) IN ('SIERRA','FELTER','PIEDMONT','CALAVERAS')",
        'geometry': '-121.90,37.38,-121.74,37.48',
        'outFields': 'OBJECTID,FULLRDNAME,ST_NAME,ST_POSTYP,OWNER,ROADCLASS,ONEWAY,INCMUNI_L,INCMUNI_R'}


def get_sources(out, refresh):
    metadata = {}
    for name, layer, params in sources():
        file = out / name
        if refresh:
            import requests
            r = requests.get(layer + '/query', params=params, timeout=90)
            r.raise_for_status()
            response = r.json()
            if not response.get('features') or response.get('exceededTransferLimit'):
                raise ValueError(f'Incomplete response from {layer}')
            file.write_bytes(r.content)
        metadata[name] = dict(layer=layer, sha256=sha256(file.read_bytes()).hexdigest())
    return metadata


def areas(out):
    # Layer 36 is the actual unincorporated geometry. Do not infer it from
    # a rectangle minus two cities, which would mislabel neighboring cities.
    grouped = defaultdict(list)
    ids = defaultdict(list)
    for layer in (2, 36):
        for f in json.loads((out / f'scc-{layer}.geojson').read_text())['features']:
            name = f['properties']['NAME']
            if name in AREAS:
                grouped[name].append(shape(f['geometry']).intersection(box(*BBOX)))
                ids[name].append(f['properties']['OBJECTID'])
    raw = [shp.union_all(grouped[name]) for name in AREAS]
    # Heal sub-centimetre vertex rounding between ArcGIS layers, then reduce
    # shared outlines together so enclave holes and coincident edges survive.
    aligned = [*raw[:2], shp.snap(raw[2], shp.union_all(raw[:2]), 1e-7)]
    if not shp.coverage_is_valid(aligned):
        raise ValueError('Check for new overlaps in city and county layers')
    reduced = shp.coverage_simplify(aligned, 0.000023)
    if not shp.coverage_is_valid(reduced):
        raise ValueError('Map jurisdiction simplification failed')
    features = []
    for name, geom in zip(AREAS, reduced):
        poly = MultiPolygon(shp.get_parts(geom))
        if not poly.is_valid or poly.is_empty:
            raise ValueError(name)
        attrs = dict(name=AREAS[name], layer=36 if name == 'UNINCORPORATED' else 2,
                     objectIds=sorted(ids[name]))
        features.append(dict(type='Feature', properties=attrs, geometry=mapping(poly)))
    dump(out / 'areas.geojson', dict(type='FeatureCollection', features=features))
    return {name: metric(g) for name, g in zip(AREAS.values(), raw)}


def metric(geom):
    return scale(geom, MX, MY, origin=(-121.8, 37.4))


def ll(point):
    return [round((point.x + 121.8) / MX - 121.8, 7),
            round((point.y - 37.4) / MY + 37.4, 7)]


def check_preserve(roads, jurisdictions):
    # Page 1 of the georeferenced Open Space Authority map. The overlook
    # icon is a cartographic reference only. Never route to this point.
    corners = np.array([[-121.81838, 37.41762], [-121.81825, 37.3892],
                        [-121.77167, 37.38933], [-121.77178, 37.41774]])
    u = (280.8 - 0.456741617) / (779.978347778 - 0.456741617)
    v = 1 - 413.8 / 595.998682518
    symbol = np.array([(1-u)*(1-v), (1-u)*v, u*v, u*(1-v)]) @ corners
    point = metric(shp.Point(symbol))
    raw = json.loads((roads / 'source.json').read_text())
    witnesses = raw['excludedWitnesses']
    crest_node = 3065771774
    access = witnesses['309845049']['touches']
    way = raw['ways']['8964952']
    order = way['nodes']
    at = order.index(crest_node)
    if not min(map(order.index, access)) < at < max(map(order.index, access)):
        raise ValueError('Recheck road high section against preserve access')
    crest = metric(shp.Point(raw['nodes'][str(crest_node)][:2]))
    city = jurisdictions['San José']
    if not (city.covers(point) and city.covers(crest) and point.distance(crest) < 75):
        raise ValueError('Recheck preserve map against Sierra Road and city limits')
    return dict(officialMap='https://www.openspaceauthority.org/sites/default/files/'
                '2025-10/SVISTrailMap_Georef_2025-10.pdf',
                approximateOverlookSymbol=ll(point), sierraRoadNode=crest_node,
                sierraRoadPoint=ll(crest), difference_m=round(point.distance(crest), 1),
                excludedServiceWay=309845049, excludedAccessNodes=access,
                jurisdiction='San José')


def audit(out, roads, jurisdictions):
    streets = defaultdict(list)
    for f in json.loads((out / 'centerlines.geojson').read_text())['features']:
        p = f['properties']
        if p['OWNER'] == 'PUB' and p['ST_POSTYP'] in ('ROAD', 'BOULEVARD'):
            streets[p['ST_NAME']].append(metric(shape(f['geometry'])))
    public = {k: shp.union_all(v) for k, v in streets.items()}

    def jurisdiction(p):
        return next(k for k, poly in jurisdictions.items() if poly.covers(p))

    result = {}
    for file in ('loop.geojson', 'piedmont-south.geojson'):
        ways = json.loads((roads / file).read_text())['features']
        lines = defaultdict(list)
        joins = []
        prev = ways[-1] if file == 'loop.geojson' else None
        for f in ways:
            name = f['properties']['tags']['name']
            road = ROAD_NAMES[name]
            geom = metric(shape(f['geometry']))
            lines[name].append(geom)
            if prev is not None:
                old = prev['properties']['tags']['name']
                if prev['geometry']['coordinates'][-1] != f['geometry']['coordinates'][0]:
                    raise ValueError(f'OSM break at {old} → {name}')
                if old != name:
                    p = shp.Point(geom.coords[0])
                    if ROAD_NAMES[old] == road:
                        # The county rolls the first OSM Boulevard segment into
                        # Calaveras Rd. Test the split point on the same street.
                        matches = public[road]
                        kind = 'continuous centerline'
                    else:
                        matches = public[ROAD_NAMES[old]].intersection(public[road])
                        kind = 'intersection'
                    if matches.is_empty or p.distance(matches) > 6:
                        raise ValueError(f'No public county match at {old} → {name}')
                    q = shp.Point(shp.shortest_line(p, matches).coords[-1])
                    joins.append(dict(streets=[old, name], kind=kind, osm=ll(p),
                                      county=ll(q), difference_m=round(p.distance(q), 2),
                                      jurisdiction=jurisdiction(p)))
            prev = f
        checks = {}
        for name, chain in lines.items():
            line = shp.union_all(chain)
            points = shp.points(shp.get_coordinates(shp.segmentize(line, 5)))
            dist = shp.distance(points, public[ROAD_NAMES[name]])
            if not np.all(np.isfinite(dist)) or max(dist) > 12:
                raise ValueError(f'Review public road alignment on {name}')
            checks[name] = dict(length_m=round(line.length, 1), samples=len(dist),
                                median_m=round(float(np.median(dist)), 2),
                                p95_m=round(float(np.percentile(dist, 95)), 2),
                                max_m=round(float(max(dist)), 2),
                                jurisdiction_m={k: round(line.intersection(poly).length, 1)
                                                for k, poly in jurisdictions.items()})
        result[file] = dict(sha256=sha256((roads / file).read_bytes()).hexdigest(),
                            joins=joins, nearestPublicCenterline=checks)
    result['preserve'] = check_preserve(roads, jurisdictions)
    return result


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--out', type=Path, default=ROOT.parent / 'inputs' / 'official')
    parser.add_argument('--roads', type=Path)
    parser.add_argument('--refresh', action='store_true', help='Download current public GIS layers')
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    metadata = get_sources(args.out, args.refresh)
    raw = areas(args.out)
    report = audit(args.out, args.roads or args.out.parent / 'roads', raw)
    dump(args.out / 'public-road-audit.json', dict(sources=metadata, results=report), summary=True)
    print('Verified public road alignment and wrote jurisdiction polygons to', args.out)
