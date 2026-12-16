"""Extract traffic controls from the same OSM crop used by roads.py.

Run after the street and parking imports. Only control tags are retained.
The XML contains all referenced nodes. The regional PBF was also checked
for detached stop signs and signals in the original survey.
"""
from argparse import ArgumentParser
from collections import Counter
from hashlib import sha256
import json
from math import atan2
from pathlib import Path
import xml.etree.ElementTree as ET

import shapely as shp
from shapely.affinity import scale
from shapely.geometry import Point, shape

from roads import ROOT, MX, MY, BUFFER_M, tags


def extract(path):
    layers = ROOT / 'src/generated'
    streets = json.loads((layers / 'roads.json').read_text())
    parking = json.loads((layers / 'parking-plan.json').read_text())
    playable = set(map(int, streets['nodes'])) | {i for a,b,*_ in parking['edges'] for i in (a,b)}
    polygon = shape(json.loads((ROOT / 'data/roads-city.json').read_text())[0]['geojson'])
    city = scale(polygon, MX, MY, origin=(0, 0))
    region = city.buffer(BUFFER_M)
    shp.prepare(city)
    shp.prepare(region)
    coords, records, detached = {}, {}, set()
    for _, item in ET.iterparse(path):
        if item.tag == 'node':
            ident = int(item.get('id'))
            x, y = coords[ident] = float(item.get('lon')), float(item.get('lat'))
            t = tags(item)
            k = t.get('highway')
            if k == 'traffic_signals':
                kind = 'meter' if t.get('traffic_signals') == 'ramp_meter' else 'signal'
            elif k in ('stop', 'give_way', 'mini_roundabout'):
                kind = k
            elif k == 'crossing' and (t.get('crossing:signals') == 'yes' or
                                      t.get('crossing') in ('traffic_signals', 'traffic_lights')):
                kind = 'crossing'
            elif k == 'crossing' and (t.get('crossing:markings') not in (None, 'no') or
                                      t.get('crossing') in ('marked', 'zebra', 'uncontrolled')):
                kind = 'marked'
            else:
                item.clear()
                continue
            pt = Point(x * MX, y * MY)
            if not region.covers(pt) or (ident not in playable and kind not in ('signal', 'meter', 'stop')):
                continue
            rec = records[ident] = dict(kind=kind, city=city.covers(pt))
            if ident not in playable:
                detached.add(ident)
            if direction := t.get('traffic_signals:direction', t.get('direction')):
                rec['direction'] = direction
            if 'stop' in t:
                rec['stop'] = t['stop']
            if t.get('crossing') == 'traffic_signals':
                rec['crosswalk'] = True
        elif item.tag == 'way':
            if tags(item).get('highway') == 'service':
                ids = [int(nd.get('ref')) for nd in item.findall('nd')]
                # Even a private service drive omitted from the playable
                # graph can carry a roadside sign visible from the street.
                for i in detached.intersection(ids):
                    rec = records[i]
                    j = ids.index(i)
                    a, b = coords[ids[max(0, j-1)]], coords[ids[min(j+1, len(ids)-1)]]
                    if rec.get('direction') == 'backward':
                        a,b = b,a
                    rec['service'] = [*coords[i], round(atan2((b[0]-a[0])*MX, (b[1]-a[1])*MY), 6)]
            item.clear()
            continue
        elif item.tag != 'relation':
            continue
        item.clear()
    # An out-of-town cycleway marker falls outside the playable street network.
    for i in detached:
        if 'service' not in records[i]:
            assert not records[i]['city'], f'Review unconnected control {i}'
            del records[i]
    digest = sha256(path.read_bytes()).hexdigest()
    assert digest == json.loads((ROOT/'data/roads-manifest.json').read_text())['sha256'], 'Use the roads XML crop'
    result = dict(cropSha256=digest, nodes=records)
    (layers/'controls.json').write_text(json.dumps(result, separators=(',', ':'))+'\n')
    print('Control records', Counter(r['kind'] for r in records.values()))


if __name__ == '__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, default=ROOT/'data/roads.osm')
    extract(parser.parse_args().source)
