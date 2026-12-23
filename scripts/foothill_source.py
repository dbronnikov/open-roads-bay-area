"""Cache a georeferenced USGS window for the skyline bake and separate line-of-sight tests.
Usage: python scripts/foothill_source.py /path/to/cache
Online only on first run. The cache is not a game asset.
"""
import hashlib
import json
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image
import rasterio
from rasterio.windows import Window

URL = 'https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/13/TIFF/current/n38w122/USGS_13_n38w122.tif'
ETAG = 'be7a6b16737d758939cb58f47c98c8ce-96'
CATALOG = 'https://data.usgs.gov/datacatalog/data/USGS%3A3a81321b-c153-416f-98b7-cc8e5f0e17c3'
COVER_URL = 'https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N36W123_Map.tif'
COVER_SHA = 'cd255268fb81c7073bf10e5325e1d11c601dde5dc5ccd9c1f0b40a8bcb8a9b29'
# Offline survey extends well beyond the delivered geometry to catch distant occluders.
WINDOW = Window(512, 2048, 5632, 8192)
def get(start, end):
    chunk = subprocess.check_output(['curl', '--retry','3','--max-time','120','-sSfL',
          '-H', f'If-Match: "{ETAG}"', '--range', f'{start}-{end-1}', URL])
    if len(chunk) != end-start:
        raise ValueError('Unexpected byte range. Check USGS revision and ETag.')
    return chunk

def fetch(root):
    root.mkdir(exist_ok=True, parents=True)
    tif = root / 'window.sparse.tif'
    if not tif.exists():
        header = get(0,32768)
        tmp = tif.with_suffix('.partial')
        tmp.write_bytes(header)
        # Trusted public GeoTIFF, no PIL full raster decode. Query COG tile byte offsets.
        Image.MAX_IMAGE_PIXELS = 120000000
        with Image.open(tmp) as im:
            assert im.size == (10812, 10812) and im.tag_v2[322] == im.tag_v2[323] == 512
            offsets, counts = im.tag_v2[324], im.tag_v2[325]
        ranges = []
        for j in range(WINDOW.row_off//512, (WINDOW.row_off+WINDOW.height)//512):
            i = j*22+WINDOW.col_off//512
            k = i+WINDOW.width//512-1
            ranges.append((offsets[i]-4, offsets[k]+counts[k]+4))
        def request(pair):
            return pair[0], get(*pair)
        with ThreadPoolExecutor(4) as pool, tmp.open('r+b') as out:
            for start, data in pool.map(request, ranges):
                out.seek(start)
                out.write(data)
                print('3DEP block row', start, len(data), flush=True)
        tmp.rename(tif)
    with rasterio.open(tif) as src:
        assert src.crs.to_epsg() == 4269 and src.dtypes == ('float32',)
        assert src.tags()['AREA_OR_POINT'] == 'Area'
        t = src.window_transform(WINDOW)
        assert abs(t.a-1/10800) < 1e-11 and abs(t.e+1/10800) < 1e-11 and not (t.b or t.d)
        heights = src.read(1, window=WINDOW)
        assert np.isfinite(heights).all() and -30 < heights.min() and heights.max() < 1400
        checksum = hashlib.sha256(heights.astype('<f4',copy=False)).hexdigest()
        meta = dict(url=URL,etag=ETAG,product=CATALOG,crs='EPSG:4269 (NAD83)',
                    vertical='NAVD88 orthometric metres per 3DEP documentation, unscaled',
                    window=list(WINDOW.flatten()), affine=list(t)[:6], float32LE_SHA256=checksum)
        (root/'survey.json').write_text(json.dumps(meta,indent=2)+'\n')
        print(meta)
    cover = root/'cover.tif'
    if not cover.exists():
        tmp = cover.with_suffix('.partial')
        subprocess.run(['curl','--retry','2','--max-time','180','-sSfL','-o',str(tmp),COVER_URL],check=True)
        if hashlib.sha256(tmp.read_bytes()).hexdigest() != COVER_SHA:
            raise ValueError('Unexpected ESA WorldCover revision')
        tmp.rename(cover)
if __name__=='__main__':
    fetch(Path(sys.argv[1]))
