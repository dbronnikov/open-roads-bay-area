#!/usr/bin/env python3
# /// script
# requires-python = ">=3.10"
# dependencies = ["laspy==2.7.0","lazrs==0.8.2","numpy==2.2.6","pyshp==3.1.14","pyproj==3.7.1","shapely==2.1.2"]
# ///
"""Infer representative tree crowns from the roof importer's cached NOAA tiles.

Run after lidar.py with uv run scripts/canopy.py --cache /path/to/cache.
No network access. All measurements in metres.
"""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import laspy
import numpy as np
import shapely as geo

from lidar import ROOT, GENERATED, PROJECT, UNPROJECT, projection, sources, write_json


def extract(path, output):
    """Reduce each tile's class 5 returns to a sparse one-metre maximum raster."""
    selection = laspy.DecompressionSelection.base().decompress_z().decompress_classification().decompress_flags()
    cloud = laspy.read(path, decompression_selection=selection)
    crs = cloud.header.parse_crs()
    if not crs or [c.to_epsg() for c in crs.sub_crs_list] != [6339, 5703]:
        raise ValueError(f'Expected UTM 10N and NAVD88 in {path}')
    keep = np.flatnonzero((cloud.classification == 5) & (cloud.withheld == 0))
    corner = np.floor(cloud.header.mins[:2]).astype(int) - 1
    dims = np.floor(cloud.header.maxs[:2]).astype(int) + 2 - corner
    if not (np.all(0 < dims) and np.all(dims < 1400)):
        raise ValueError('Unexpected tile size')
    x, y = [np.floor(raw[keep] * cloud.header.scales[i] + cloud.header.offsets[i]).astype(np.int32) - corner[i]
            for i, raw in enumerate([cloud.X, cloud.Y])]
    heights = cloud.Z[keep] * cloud.header.scales[2] + cloud.header.offsets[2]
    grid = np.full(dims[::-1], -np.inf, np.float32)
    np.maximum.at(grid, (y, x), heights)
    v, u = np.where(np.isfinite(grid))
    target = output / (path.name + '.npz')
    partial = target.with_suffix('.tmp.npz')
    np.savez(partial, x=(u + corner[0]).astype(np.int32), y=(v + corner[1]).astype(np.int32),
             z=grid[v, u], count=len(keep), sha=sha256(path.read_bytes()).hexdigest())
    partial.replace(target)


def maxima(cache, records):
    # Merge by UTM cell before looking for peaks so crowns can span tile edges.
    bounds = []
    total = 0
    for name, record in records.items():
        with np.load(cache / (name + '.npz')) as a:
            if str(a['sha']) != record['sha256']:
                raise ValueError(f'Unexpected raw tile hash for {name}')
            total += int(a['count'])
            x, y = a['x'], a['y']
            if len(x):
                bounds.append((x.min(), y.min(), x.max(), y.max()))
    if not bounds:
        raise ValueError('No vegetation returns')
    x0, y0 = np.min(bounds, axis=0)[:2] - 3
    x1, y1 = np.max(bounds, axis=0)[2:] + 4
    raster = np.full((y1 - y0, x1 - x0), -np.inf, np.float32)
    for name in records:
        with np.load(cache / (name + '.npz')) as a:
            x, y = a['x'] - x0, a['y'] - y0
            raster[y, x] = np.maximum(raster[y, x], a['z'])
    # Require neighbouring returns to reject isolated noise. Ties are
    # resolved in the spacing pass after transforming to game coordinates.
    peaks = []
    for start in range(0, len(raster), 256):
        y, x = np.where(np.isfinite(raster[start:start + 256]))
        y += start
        z = raster[y, x]
        top = np.ones(len(z), bool)
        support = np.zeros(len(z), np.uint8)
        for j in range(-2, 3):
            for i in range(-2, 3):
                if 0 < i*i+j*j <= 5:
                    adjacent = raster[y+j, x+i]
                    top &= adjacent <= z
                    support += adjacent >= z-3
        ok = top & (support >= 3)
        peaks.append(np.column_stack([x[ok]+x0+.5, y[ok]+y0+.5, z[ok]]))
    return total, np.concatenate(peaks)


def near_buildings(peaks, footprints):
    dem = json.loads((GENERATED / 'elevation.json').read_text())
    lon, lat, mx, mz = projection()
    east, north, top = peaks.T
    u, v = UNPROJECT.transform(east, north)
    x, z = np.round((u - lon)*mx, 1), np.round((lat - v)*mz, 1)
    a = (u - dem['west']) * (dem['cols']-1) / (dem['east'] - dem['west'])
    b = (dem['north'] - v) * (dem['rows']-1) / (dem['north'] - dem['south'])
    grid = np.reshape(dem['heights'], (dem['rows'], dem['cols']))
    valid = (a >= 0) & (b >= 0) & (a < dem['cols']-1) & (b < dem['rows']-1)
    i, j = a[valid].astype(int), b[valid].astype(int)
    f, g = a[valid] - i, b[valid] - j
    ground = ((1-g) * ((1-f)*grid[j, i] + f*grid[j, i+1])
              + g * ((1-f)*grid[j+1, i] + f*grid[j+1, i+1]))
    h = top[valid] - ground
    tall = (h >= 3) & (h <= 30)
    indices = np.flatnonzero(valid)[tall]
    tree = geo.STRtree(list(footprints.values()))
    # Test wall clearance after quantizing the rendered positions.
    points = geo.points(*PROJECT.transform(lon + x[indices]/mx, lat - z[indices]/mz))
    pairs, d = tree.query_nearest(points, max_distance=40, all_matches=False, return_distance=True)
    # Avoid trunks inside the building mesh or immediately against a wall.
    keep = pairs[0, d >= .8]
    positions = np.column_stack((x[indices], z[indices], h[tall]))
    return np.round(positions[keep], 1)


def suppress(positions, spacing):
    # Tallest first, stable on equal heights, in a sparse 2D spatial hash.
    bins = {}
    kept = []
    radius2 = spacing**2
    for x, z, height in positions:
        a, b = int(x//spacing), int(z//spacing)
        if any((x-u)**2 + (z-v)**2 < radius2
               for j in range(b-1, b+2) for i in range(a-1, a+2)
               for u, v in bins.get((i, j), ())):
            continue
        bins.setdefault((a, b), []).append((x, z))
        kept.append([x, z, height])
    return kept


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache', required=True, type=Path, help="The lidar.py working directory")
    args = parser.parse_args()
    manifest = json.loads((ROOT / 'data/lidar-manifest.json').read_text())
    records = manifest['tilesByFilename']
    footprints, targets = sources(args.cache / 'tiles.zip')
    if set(records) != set(targets):
        raise ValueError('Run lidar.py first to refresh the footprint and tile selection')
    output = args.cache / 'canopies'
    output.mkdir(exist_ok=True)
    for i, name in enumerate(targets, 1):
        if not (output / (name + '.npz')).is_file():
            extract(args.cache / 'raw' / name, output)
            print(f'{i}/{len(targets)} {name}', flush=True)
    total, peaks = maxima(output, records)
    locations = near_buildings(peaks, footprints)
    candidates = locations[np.argsort(-locations[:, 2], kind='stable')].tolist()
    spacing = 5.
    trees = suppress(candidates, spacing)
    while len(trees) > 60000:
        spacing += .25
        trees = suppress(candidates, spacing)
    if not trees:
        raise ValueError('No valid tree peaks')
    path = GENERATED / 'canopy.json'
    write_json(path, {'trees': trees})
    report = {
        'source': '2020 USGS 3DEP Santa Clara County class 5 high vegetation, via NOAA Digital Coast',
        'pointCatalog': manifest['pointCatalog'],
        'license': manifest['sourceLicense'],
        'footprints': manifest['footprints'],
        'sourceTilesAndHashes': 'data/lidar-manifest.json',
        'ground': 'public/data/elevation.manifest.json',
        'groundSHA256': sha256((GENERATED / 'elevation.json').read_bytes()).hexdigest(),
        'processing': [
            'Combine each 1 m UTM cell across cached roof tiles and take its highest non-withheld class 5 return.',
            'Keep local maxima within a radius of sqrt(5) m with at least three neighbours within 3 m of the maximum elevation.',
            'Project cell centers to local east/south metres. Subtract bilinear bare-earth DEM elevation at that location.',
            'Keep peaks 3–30 m above ground and 0.8–40 m from the nearest OSM building perimeter outside all footprints.',
            'Round to decimetres, then greedily keep tallest peaks first. Start at 5 m spacing and increase spacing by 0.25 m as needed to keep at most 60,000 instances.',
        ],
        'limitations': 'Points approximate canopy peaks. Trunk positions, species, individual trees and present-day conditions are uncertain. The outer 40 m search radius ends at the edges of the roof survey tiles.',
        'tileCount': len(records),
        'class5Returns': total,
        'localPeaks': len(peaks),
        'nearbyCandidates': len(candidates),
        'minimumSpacing': spacing,
        'treeCount': len(trees),
        'medianHeight': float(np.median(np.array(trees)[:, 2])),
        'fields': ['xEast', 'zSouth', 'heightAboveGround'],
        'output': 'src/generated/canopy.json',
        'outputSHA256': sha256(path.read_bytes()).hexdigest(),
        'importer': 'scripts/canopy.py',
    }
    write_json(ROOT / 'data/canopy-manifest.json', report, pretty=True)
    print(f'{total:,} class 5 points, {len(peaks):,} peaks, {len(candidates):,} near buildings, {len(trees):,} crowns.')


if __name__ == '__main__':
    main()
