#!/usr/bin/env python3
# /// script
# requires-python = ">=3.10"
# dependencies = ["laspy==2.7.0","lazrs==0.8.2","numpy==2.2.6","pyshp==3.1.14","pyproj==3.7.1","shapely==2.1.2"]
# ///
"""Optional citywide roof import. Run with uv run scripts/lidar.py --cache /path/to/cache.

NOAA's public 2020 COPC files are large. Download just tiles covering the
game's OSM buildings. Keep per-building roof samples outside the web build.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from hashlib import sha256
import json
import math
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory
import time

import laspy
import numpy as np
import pyproj
import shapefile
import shapely as geo

ROOT = Path(__file__).resolve().parents[1]
GENERATED = ROOT / 'src/generated'
BASE = 'https://noaa-nos-coastal-lidar-pds.s3.amazonaws.com/laz/geoid18/9329/'
INDEX = BASE + 'tileindex_ca2020_santa_clara_m9329.zip'
PROJECT = pyproj.Transformer.from_crs(4326, 6339, always_xy=True)
UNPROJECT = pyproj.Transformer.from_crs(6339, 4326, always_xy=True)
ROOF_STEP = .4
GROUND_STEP = 1.
BUFFER = .8
RADIUS = 4.
LACEY = 1137095335


def write_json(path, data, pretty=False):
    tmp = path.with_suffix('.tmp')
    tmp.write_text(json.dumps(data, indent=2 if pretty else None,
                              separators=None if pretty else (',', ':'), allow_nan=False) + '\n')
    tmp.replace(path)


def projection():
    lon, lat = json.loads((GENERATED / 'roads.json').read_text())['origin']
    e2 = .00669437999014
    k = 1 - e2 * math.sin(math.radians(lat))**2
    return (lon, lat, math.radians(6378137) * math.cos(math.radians(lat)) / k**.5,
            math.radians(6378137) * (1 - e2) / k**1.5)


def sources(index):
    buildings = json.loads((GENERATED / 'buildings.json').read_text())['buildings']
    polys = geo.transform([geo.Polygon(b['ring']) for b in buildings],
                          PROJECT.transform, interleaved=False)
    polys = np.array([g if g.is_valid else g.buffer(0) for g in polys])
    footprints = {b['osmId']: p for b, p in zip(buildings, polys)}
    tree = geo.STRtree(polys)
    extent = geo.box(*geo.total_bounds(polys)).buffer(RADIUS)
    targets = {}
    with shapefile.Reader(str(index)) as reader:
        for shape in reader.iterShapes(bbox=extent.bounds):
            tile = geo.geometry.shape(shape.__geo_interface__)
            ids = tree.query(tile.buffer(RADIUS), predicate='intersects')
            if not len(ids):
                continue
            row = reader.record(shape.oid)
            if row['srs'] != 'EPSG:6339' or not row['url'].startswith(BASE):
                raise ValueError('Unexpected tile source or horizontal reference')
            fname = Path(row['url']).name
            if fname != row['filename'] or not fname.endswith('.copc.laz'):
                raise ValueError('Unexpected NOAA tile filename')
            targets[fname] = [buildings[i]['osmId'] for i in ids]
    if set(footprints) != {bid for bids in targets.values() for bid in bids}:
        raise ValueError('NOAA tile index does not cover all imported footprints')
    # Deliver the reference neighbourhood first, then high-density tiles.
    center = footprints.get(LACEY, extent).centroid
    def priority(f):
        ids = targets[f]
        d = min(footprints[i].distance(center) for i in ids)
        return (LACEY not in ids, d > 1200, -len(ids))
    return footprints, {f: targets[f] for f in sorted(targets, key=priority)}


class Samples:
    """An index into the actual returns, retaining one per occupied UTM cell."""
    def __init__(self, cloud, labels, code, size):
        self.size = size
        # At exact cell boundaries rounded LAS header extents and decoded
        # integer coordinates can fall one cell apart. Pad on both edges.
        self.corner = np.floor(cloud.header.mins[:2] / size).astype(int) - 1
        dims = np.floor(cloud.header.maxs[:2] / size).astype(int) - self.corner + 2
        if not (np.all(0 < dims) and np.all(dims < 3200)):
            raise ValueError('Unexpected tile bounds')
        self.grid = np.full(dims[::-1], -1, np.int32)
        keep = np.flatnonzero(labels == code).astype(np.int32)
        self.count = len(keep)
        coords = []
        for j, raw in enumerate([cloud.X, cloud.Y]):
            cells = np.floor((raw[keep] * cloud.header.scales[j] + cloud.header.offsets[j]) / size)
            offset = cells.astype(np.int32) - self.corner[j]
            if np.any(offset < 0) or np.any(offset >= dims[j]):
                raise ValueError('Point outside expected NOAA tile extent')
            coords.append(offset)
        self.grid[coords[1], coords[0]] = keep
        self.cloud = cloud

    def within(self, polygon):
        low = np.floor(np.array(polygon.bounds[:2]) / self.size).astype(int)
        high = np.floor(np.array(polygon.bounds[2:]) / self.size).astype(int) + 1
        left, bottom = np.maximum(0, low - self.corner)
        right, top = np.maximum(0, high - self.corner)
        ids = self.grid[bottom:top, left:right]
        ids = ids[ids >= 0]
        f = self.cloud
        xyz = np.column_stack([f.X[ids], f.Y[ids], f.Z[ids]]) * f.header.scales + f.header.offsets
        return xyz[geo.contains_xy(polygon, xyz[:, 0], xyz[:, 1])]


def coverage(poly, pts):
    inner = poly.buffer(-BUFFER)
    if inner.area < 4:
        inner = poly
    x0, y0, x1, y1 = inner.bounds
    xx = np.arange(math.floor(x0), math.ceil(x1)) + .5
    yy = np.arange(math.floor(y0), math.ceil(y1)) + .5
    mask = geo.contains_xy(inner, xx[None, :], yy[:, None])
    if not mask.any():
        return 0.
    # Keep the grid of 1 m cells independent of the UTM tile boundaries.
    ix, iy = np.floor(pts[:, :2]).astype(int).T
    u, v = ix - math.floor(x0), iy - math.floor(y0)
    valid = (u >= 0) & (u < len(xx)) & (v >= 0) & (v < len(yy))
    hits = np.zeros(mask.shape, bool)
    hits[v[valid], u[valid]] = True
    return round(float(hits[mask].mean()), 3)


def reference(dem, center):
    lon, lat = UNPROJECT.transform(center.x, center.y)
    u = (lon - dem['west']) / (dem['east'] - dem['west']) * (dem['cols'] - 1)
    v = (dem['north'] - lat) / (dem['north'] - dem['south']) * (dem['rows'] - 1)
    i, j = math.floor(u), math.floor(v)
    if not (0 <= i < dem['cols'] - 1 and 0 <= j < dem['rows'] - 1):
        raise ValueError('Footprint outside imported ground DEM')
    return sum(dem['heights'][(j+y)*dem['cols']+i+x]*a*b
               for x, a in enumerate([1-u+i, u-i]) for y, b in enumerate([1-v+j, v-j]))


def finish(folder, poly, osm_id, roofs, ground, dem, local):
    if len(roofs) < 8:
        return None
    inside = roofs[geo.contains_xy(poly, roofs[:, 0], roofs[:, 1])]
    if len(inside) < 8:
        return None
    lon, lat, mx, mz = local
    u, v = UNPROJECT.transform(*roofs[:, :2].T)
    samples = np.column_stack(((u - lon) * mx, (lat - v) * mz, roofs[:, 2]))
    np.save(folder / f'{osm_id}.npy', samples.astype(np.float32))
    g = np.median(ground) if len(ground) >= 5 else reference(dem, poly.centroid)
    q = np.percentile(inside[:, 2], [10, 50, 95, 99])
    return [round(float(a), 2) for a in [g, *q]] + [coverage(poly, roofs), len(inside), len(ground)]


def process(path, ids, footprints, owners, cache, dem, local, parts=None):
    sel = laspy.DecompressionSelection.base().decompress_z().decompress_classification().decompress_flags()
    cloud = laspy.read(path, decompression_selection=sel)
    crs = cloud.header.parse_crs()
    if not crs or [c.to_epsg() for c in crs.sub_crs_list] != [6339, 5703]:
        raise ValueError(f'Expected NAD83(2011) UTM 10N and NAVD88 metres in {path}, got {crs}')
    labels = np.array(cloud.classification)
    labels[np.asarray(cloud.withheld) != 0] = 0
    roofs = Samples(cloud, labels, 6, ROOF_STEP)
    ground = Samples(cloud, labels, 2, GROUND_STEP)
    result = {}
    for bid in ids:
        poly = footprints[bid]
        roof = roofs.within(poly.buffer(BUFFER))
        base = ground.within(poly.buffer(RADIUS).difference(poly.buffer(.5)))[:, 2]
        if len(owners[bid]) > 1:
            # Complete crossing footprints only after all adjacent tiles are read.
            paths = [(parts or cache / 'parts') / f'{bid}-{s}.npz' for s in owners[bid]]
            np.savez(paths[owners[bid].index(path.name)], roof=roof, base=base)
            if not all(p.is_file() for p in paths):
                continue
            rs, bs = [], []
            for filename in paths:
                with np.load(filename) as arrays:
                    rs.append(arrays['roof'])
                    bs.append(arrays['base'])
            roof = np.concatenate(rs)
            base = np.concatenate(bs)
        row = finish(cache / 'roofs', poly, bid, roof, base, dem, local)
        if row:
            result[bid] = row
    return dict(bytes=path.stat().st_size, points=len(labels), buildingPoints=roofs.count,
                groundPoints=ground.count, sha256=sha256(path.read_bytes()).hexdigest(), buildings=result)


def fetch(source, output):
    """Reuse a valid local file. Stage partial responses under another name."""
    if output.is_file():
        return output
    part = output.with_suffix('.part')
    if not source.startswith(BASE):
        raise ValueError('Expected NOAA Digital Coast USGS 2020 dataset')
    for attempt in range(4):
        if shutil.disk_usage(output.parent).free < 6e9:
            raise OSError('Not enough free space for the LiDAR cache')
        response = subprocess.run(['curl', '--silent', '--show-error', '--fail',
                                   '--max-time', '210', '--connect-timeout', '18',
                                   '--max-filesize', '300000000', source, '-o', str(part)])
        if not response.returncode:
            with part.open('rb') as f:
                if f.read(4) == (b'PK\x03\x04' if source == INDEX else b'LASF'):
                    return part.replace(output)
        time.sleep(2 ** attempt)
    raise OSError('No valid response from ' + source)


def save(index, total, targets, stats):
    if set(stats) != set(targets):
        raise ValueError('Incomplete LiDAR batch')
    rows = {}
    metadata = {}
    for name, record in sorted(stats.items()):
        for osm_id, row in record['buildings'].items():
            rows[int(osm_id)] = row
        metadata[name] = {k: v for k, v in record.items() if k != 'buildings'}
    if not rows or len(rows) > total:
        raise ValueError('Unexpected building coverage')
    table = dict(sorted(rows.items()))
    fields = ['ground', 'p10', 'p50', 'p95', 'p99', 'coverageFraction', 'nInside', 'nGround']
    values = np.array(list(table.values()))
    if not np.all(np.isfinite(values)) or np.any(np.diff(values[:, 1:5], axis=1) < 0):
        raise ValueError('Invalid roof statistics')
    result = GENERATED / 'lidar.json'
    write_json(result, {'fields': fields, 'buildings': table})
    manifest = {
        'retrieved': date.today().isoformat(),
        'project': '2020 Lidar Santa Clara County CA, USGS 3DEP CA_SantaClaraCounty_2020_A20',
        'credit': 'Sanborn Map Company, Inc., U.S. Geological Survey and NOAA Office for Coastal Management',
        'acquisition': ['2020-04-03', '2020-04-22'],
        'selectedTileDatePrefixes': sorted(set(name[:8] for name in metadata)),
        'metadata': 'https://www.fisheries.noaa.gov/inport/item/64802',
        'pointCatalog': BASE + 'index.html',
        'tileIndex': INDEX,
        'tileIndexSHA256': sha256(index.read_bytes()).hexdigest(),
        'pointBaseURL': BASE,
        'classificationReport': BASE + 'supplemental/312020310_SantaClara_County_CA_2020_LidarReport.pdf',
        'sourceLicense': 'USGS 3DEP public domain. NOAA access constraints none. Terrain and buildings can change over time.',
        'sourceLicenseReference': 'https://data.usgs.gov/datacatalog/data/USGS%3Ab7e353d2-325f-4fc6-8d95-01254705638a',
        'footprints': {
            'file': 'src/generated/buildings.json',
            'sha256': sha256((GENERATED / 'buildings.json').read_bytes()).hexdigest(),
            'license': '© OpenStreetMap contributors, Open Database License 1.0. The building-linked database is distributed under ODbL 1.0.',
            'attribution': 'https://www.openstreetmap.org/copyright',
            'details': 'data/buildings.manifest.json',
        },
        'selection': 'NOAA index polygons within 4 m of any imported building, including the buffered municipal edge. Every intersecting tile is aggregated before summarizing a footprint.',
        'projection': 'NAD83(2011) UTM zone 10N (EPSG:6339), NAVD88 metres (EPSG:5703). Reprojected via pyproj to WGS84 then local east/south metres as in scripts/bake.mjs. No local survey control adjustment.',
        'horizontalOperation': UNPROJECT.description,
        'nominalOperationAccuracyMetres': UNPROJECT.accuracy,
        'localGridOriginLonLat': list(projection()[:2]),
        'processing': [
            'Drop withheld points. Retain one actual class 6 return per occupied 0.4 m square and one actual class 2 return per occupied 1 m square in each tile.',
            'Store class 6 samples in original game X,Z order with absolute NAVD88 elevation for optional roof fitting. These samples include a 0.8 m perimeter buffer and are excluded from the runtime bundle.',
            'Summarize only footprints with at least eight retained class 6 points inside the outline. Percentiles use absolute metres inside the footprint without the perimeter buffer.',
            'Ground is median class 2 elevation in the 0.5–4 m exterior ring or bilinearly sampled 3DEP elevation at footprint centroid if fewer than five ground points. See public/data/elevation.manifest.json.',
            'Coverage is the fraction of UTM 1 m cells centered inside a 0.8 m inset touched by the retained class 6 samples. Use the full polygon if the inset is less than 4 m².',
        ],
        'limitations': 'Survey and footprint dates differ. Buildings may be absent, rebuilt, merged or split. Class 6 can miss roof edges or include nearby structures. Heights summarize sampled returns, including some rooftop equipment. No facade imagery or addresses used.',
        'tileStatistics': 'Points count all returns across complete source tiles. Class 6 and class 2 counts exclude withheld returns and precede thinning and clipping.',
        'tileCount': len(metadata),
        'totals': {key: sum(t[key] for t in metadata.values())
                   for key in ['bytes', 'points', 'buildingPoints', 'groundPoints']},
        'footprintCount': total,
        'buildingSummaries': len(table),
        'retainedInteriorSamplesAcrossFootprints': int(values[:, 6].sum()),
        'insufficientReturns': total - len(table),
        'groundFallbacks': int(np.count_nonzero(values[:, 7] < 5)),
        'coverageAtLeast90Percent': int(np.count_nonzero(values[:, 5] >= .90)),
        'coverageMedian': float(np.median(values[:, 5])),
        'summaries': 'src/generated/lidar.json',
        'summariesSHA256': sha256(result.read_bytes()).hexdigest(),
        'summaryColumns': fields,
        'importer': 'scripts/lidar.py',
        'tilesByFilename': metadata,
    }
    write_json(ROOT / 'data/lidar-manifest.json', manifest, pretty=True)
    print(f"Validated {len(metadata)} NOAA tiles and {len(table):,}/{total:,} building summaries.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache', type=Path, required=True,
                        help='Dedicated working directory for ~12 GB of public source data, roof samples and boundary fragments')
    parser.add_argument('--jobs', type=int, choices=range(1, 6), default=4,
                        help='Number of simultaneous NOAA transfers')
    args = parser.parse_args()
    for name in ['raw', 'roofs']:
        (args.cache / name).mkdir(parents=True, exist_ok=True)
    index = fetch(INDEX, args.cache / 'tiles.zip')
    footprints, targets = sources(index)
    owners = {bid: [] for bid in footprints}
    for name, ids in targets.items():
        for bid in ids:
            owners[bid].append(name)
    dem = json.loads((GENERATED / 'elevation.json').read_text())
    local = projection()
    stats = {}
    # Read one tile's returns at a time. Fetch remaining files concurrently.
    # Exclude stale fragments from earlier or interrupted runs.
    with TemporaryDirectory(dir=args.cache) as parts, ThreadPoolExecutor(args.jobs) as pool:
        pending = {name: pool.submit(fetch, BASE + name, args.cache / 'raw' / name)
                   for name in targets}
        for name, task in pending.items():
            stats[name] = process(task.result(), targets[name], footprints, owners,
                                  args.cache, dem, local, Path(parts))
            print(f'{len(stats)}/{len(targets)} {name}', flush=True)
    save(index, len(footprints), targets, stats)


if __name__ == '__main__':
    main()
