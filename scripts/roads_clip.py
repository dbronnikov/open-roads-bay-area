"""One-time Geofabrik crop shared by the road and building importers.

Optional refresh only. Install with python3 -m pip install osmium shapely.
Run python3 scripts/roads_clip.py [--pbf /path/to/norcal.osm.pbf]
then python3 scripts/roads.py and python3 scripts/buildings.py.
"""

from argparse import ArgumentParser
from pathlib import Path
import subprocess
import osmium as osm

ROOT = Path(__file__).resolve().parents[1]
URL = 'https://download.geofabrik.de/north-america/us/california/norcal/norcal-261211.osm.pbf'
BOUNDS = [-121.936, 37.392, -121.833, 37.471]


def crop(src, dest):
    west, south, east, north = BOUNDS
    ways, relations, refs = {}, [], set()
    stream = osm.FileProcessor(src).with_locations('sparse_mem_array')
    stream.with_filter(osm.filter.EntityFilter(osm.osm.WAY | osm.osm.RELATION))
    for obj in stream:
        if obj.is_relation():
            if obj.tags.get('type') == 'multipolygon' and any(
                    m.type == 'w' and m.ref in ways for m in obj.members):
                members = [(m.type, m.ref, m.role) for m in obj.members if m.type == 'w' and m.ref in ways]
                relations.append(osm.osm.mutable.Relation(id=obj.id, tags=dict(obj.tags), members=members))
            continue
        nodes = obj.nodes
        # Full original way geometry, including support nodes outside the
        # coarse crop. The city polygon has a wide margin inside this box.
        if not any(n.location.valid() and west <= n.lon <= east and south <= n.lat <= north for n in nodes):
            continue
        ids = [n.ref for n in nodes]
        ways[obj.id] = osm.osm.mutable.Way(id=obj.id, tags=dict(obj.tags), nodes=ids)
        refs.update(ids)
    if not ways or 5372825612 not in refs:
        raise ValueError('Missing Ayer Street in regional source')
    print(f'Found {len(ways)} ways, {len(refs)} referenced nodes', flush=True)
    header = osm.io.Header().add_box(osm.osm.Box(*BOUNDS))
    header.set('generator','MilpitasAfterHours')
    tmp = dest.with_suffix('.tmp.osm')
    with osm.SimpleWriter(tmp, header=header, overwrite=True) as out:
        for n in osm.FileProcessor(src,osm.osm.NODE).with_filter(osm.filter.IdFilter(refs)):
            out.add_node(n)
        for w in ways.values():
            out.add_way(w)
        for r in relations:
            out.add_relation(r)
    tmp.replace(dest)
    print(f'Wrote {dest}')


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--pbf', type=Path, default=ROOT / 'data' / 'roads-region.osm.pbf')
    parser.add_argument('--output', type=Path, default=ROOT / 'data' / 'roads.osm')
    args = parser.parse_args()
    if not args.pbf.is_file():
        tmp = args.pbf.with_suffix('.part')
        subprocess.run(['curl','-fL','--max-time','1200','-o',str(tmp),URL],check=True)
        tmp.replace(args.pbf)
    crop(args.pbf,args.output)


if __name__ == '__main__':
    main()
