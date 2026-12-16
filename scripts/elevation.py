"""Optional online import of the game's USGS elevation layer.

Requires Python 3.9+, curl and Pillow (tested with 10.4.0). From the game root
run python3 scripts/elevation.py. Playing and building use the saved grid.
"""
from datetime import date
from hashlib import sha256
from io import BytesIO
import json
import math
from pathlib import Path
import subprocess
import time
from urllib.parse import urlencode

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
SERVER = 'https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer'
SANTA_CLARA = 'CA_SantaClaraCounty_2020_A20'
ALAMEDA = 'CA_AlamedaCounty_2021_B21'
BBOX = (-121.950, 37.380, -121.820, 37.482)  # outer pixel edges, W S E N
SPLIT = 3
SIZE = (548, 539)  # each of nine adjoining windows, about 7 m/sample
BOX_TEXT = ','.join(map(str, BBOX))


def fetch(url):
    # Some curl versions report a gateway timeout as a receive error.
    for attempt in range(4):
        try:
            return subprocess.check_output([
                'curl', '--silent', '--show-error', '--fail', '--location',
                '--max-time', '90', url,
            ])
        except subprocess.CalledProcessError:
            if attempt == 3:
                raise
            time.sleep(2 ** attempt)


def compact(value):
    return json.dumps(value, separators=(',', ':'), allow_nan=False)


def catalog():
    # ImageServer object IDs can change on refresh. Select only the six
    # expected 1 m project tiles, excluding older and coarser products.
    url = SERVER + '/query?' + urlencode(dict(
        geometry=BOX_TEXT, geometryType='esriGeometryEnvelope', inSR=4326,
        spatialRel='esriSpatialRelIntersects', returnGeometry='false',
        outFields='*', f='json',
    ))
    query = json.loads(fetch(url))
    if 'features' not in query:
        raise ValueError(query.get('error'))
    tiles = []
    for item in query['features']:
        row = item['attributes']
        if row['Name'] in (SANTA_CLARA, ALAMEDA) and row['Category'] == 1:
            if (row['ProductName'] != 'USGS_3DEP' or row['LowPS'] != 1
                    or 'NAVD 88' not in row['VerticalDatum']):
                raise ValueError(f"Unexpected DEM resolution or vertical datum: {row}")
            tiles.append({k: row[k] for k in (
                'OBJECTID', 'title', 'URL', 'StartDate', 'EndDate', 'pubdate',
                'LowPS', 'VerticalDatum',
            )})
    expected = [f'USGS 1 Meter 10 x{x}y{y} {region}'
                for region in (SANTA_CLARA, ALAMEDA) for x in (59, 60)
                for y in ((414, 415) if region == SANTA_CLARA else (415,))]
    if sorted(t['title'] for t in tiles) != sorted(expected):
        raise ValueError(f'Unexpected 3DEP source tiles: {tiles}')
    return url, sorted(tiles, key=lambda t: expected.index(t['title']))


def export_url(tiles, bbox):
    # Specify the raw function explicitly: the service also serves hillshades.
    return SERVER + '/exportImage?' + urlencode(dict(
        bbox=','.join(map(str, bbox)), bboxSR=4326, imageSR=4326,
        size=','.join(map(str, SIZE)), adjustAspectRatio='false',
        renderingRule=compact({'rasterFunction': 'None'}),
        mosaicRule=compact({
            'mosaicMethod': 'esriMosaicLockRaster',
            'lockRasterIds': [t['OBJECTID'] for t in tiles],
        }),
        pixelType='F32', format='tiff', noData=-9999,
        interpolation='RSP_BilinearInterpolation', f='image',
    ))


def decode(raw, bbox):
    with Image.open(BytesIO(raw)) as image:
        if image.mode != 'F' or image.size != SIZE:
            raise ValueError('Expected a single Float32 elevation band at requested size')
        tags = image.tag_v2
        keys = tags[34735]
        geo = {keys[i]: keys[i + 3] for i in range(4, len(keys), 4)}
        if geo.get(2048) != 4326 or geo.get(1025) != 1:
            raise ValueError('Expected EPSG:4326 and PixelIsArea')
        west, north = tags[33922][3:5]
        dx, dy = tags[33550][:2]
        cols, rows = image.size
        edges = (west, north - rows * dy, west + cols * dx, north)
        if max(abs(a-b) for a, b in zip(edges, bbox)) > 1e-9:
            raise ValueError(f'Unexpected GeoTIFF extent {edges}')
        nodata = float(tags[42113])
        heights = [round(float(h), 2) for h in image.getdata()]
        # The western wetlands and drainage canals include negative NAVD88 heights.
        gaps = sum(h == nodata or not math.isfinite(h) or not -30 < h < 1100 for h in heights)
        if gaps:
            raise ValueError(f'{gaps} missing or out-of-range samples in this Milpitas crop')
        return heights


def mosaic(tiles):
    # Small exports avoid ImageServer gateway timeouts. Split pixel edges
    # exactly, then concatenate rows so shared borders have no duplicate cells.
    west, south, east, north = BBOX
    cols, rows = (n * SPLIT for n in SIZE)
    dx, dy = (east - west) / cols, (north - south) / rows
    xs = [round(west + i * SIZE[0] * dx, 12) for i in range(SPLIT + 1)]
    ys = [round(north - j * SIZE[1] * dy, 12) for j in range(SPLIT + 1)]
    heights, urls = [], []
    for j in range(SPLIT):
        strip = []
        for i in range(SPLIT):
            bbox = (xs[i], ys[j + 1], xs[i + 1], ys[j])
            url = export_url(tiles, bbox)
            urls.append(url)
            print(f'3DEP window {len(urls)}/{SPLIT**2} {bbox}', flush=True)
            strip.append(decode(fetch(url), bbox))
        for r in range(SIZE[1]):
            for window in strip:
                heights.extend(window[r * SIZE[0]:(r + 1) * SIZE[0]])
    if len(heights) != cols * rows:
        raise ValueError('Incomplete 3DEP mosaic')
    # The consumer interpolates over the sample centers from the northwest.
    return urls, dict(
        west=west + dx/2, south=south + dy/2, east=east - dx/2, north=north - dy/2,
        cols=cols, rows=rows, heights=heights,
    )


def main():
    query, tiles = catalog()
    urls, grid = mosaic(tiles)
    grid_bytes = (compact(grid) + '\n').encode()
    samples = grid['heights']
    manifest = {
        'credit': 'U.S. Geological Survey, The National Map, 3D Elevation Program (3DEP)',
        'license': 'Public domain',
        'productDocumentation': 'https://data.usgs.gov/datacatalog/data/USGS%3A77ae0551-c61e-4979-aedd-d797abdcde0e',
        'retrieved': date.today().isoformat(),
        'service': SERVER,
        'catalogQuery': query,
        'export': urls,
        'sourceTiles': tiles,
        'source': 'Santa Clara County 2020 and adjoining Alameda County 2021 bare-earth DEMs. Native 1 m UTM zone 10N tiles via the USGS EPSG:3857 image service.',
        'vertical': 'NAVD88 orthometric metres, 1x. No vertical exaggeration.',
        'cropEdgesWestSouthEastNorth': BBOX,
        'gridCRS': 'WGS 84 (EPSG:4326), longitude and latitude in degrees',
        'gridSampleCenters': {k: v for k, v in grid.items() if k != 'heights'},
        'sampling': 'Nine adjacent bilinear exports at about 7 m spacing, rounded to 0.01 m for storage. Flat array ordered west to east, then north to south. The stored precision does not imply centimetre accuracy.',
        'sampleCount': len(samples),
        'missingOrOutOfRange': 0,
        'negativeNAVD88Samples': sum(h < 0 for h in samples),
        'heightRangeM': [min(samples), max(samples)],
        'gridFile': 'src/generated/elevation.json',
        'gridSHA256': sha256(grid_bytes).hexdigest(),
        'importer': 'scripts/elevation.py',
    }
    output = ROOT / manifest['gridFile']
    metadata = ROOT / 'public/data/elevation.manifest.json'
    output.parent.mkdir(parents=True, exist_ok=True)
    metadata.parent.mkdir(parents=True, exist_ok=True)
    output.write_bytes(grid_bytes)
    metadata.write_text(json.dumps(manifest, indent=2) + '\n')
    print(f'Wrote {len(samples):,} valid elevations, {min(samples)} to {max(samples)} m NAVD88')


if __name__ == '__main__':
    main()
