"""Optional offline roof-colour import from California's public NAIP service.

Run from the project root with Python 3.10+, curl, Pillow, numpy and shapely 2.
    python3 scripts/roof_colors.py
A --cache directory outside the project permits resuming the image analysis.
The default temporary cache lasts one run. Only numeric summaries are shipped.
"""
from argparse import ArgumentParser
from collections import defaultdict, Counter
from datetime import date
from hashlib import sha256
from io import BytesIO
from math import ceil, floor, log, pi, radians, tan
from pathlib import Path
import json
import subprocess
import tempfile
from urllib.parse import urlencode

import numpy as np
from PIL import Image
import shapely as shp
from shapely.geometry import Polygon, shape

ROOT = Path(__file__).resolve().parents[1]
FOOTPRINTS = ROOT / 'src/generated/buildings.json'
OUTPUT = ROOT / 'src/generated/roof-colors.json'
MANIFEST = ROOT / 'data/roof-colors-manifest.json'
SERVICE = 'https://gis.wildlife.ca.gov/images/rest/services/Base_Remote_Sensing/NAIP_2022/ImageServer'
REGION = [-121.94,37.39,-121.83,37.475]
# At Milpitas latitude 0.755 Web Mercator metres span about 0.60 ground metres.
RESOLUTION = .755
SIDE = 3000
WEST, NORTH = -13573850, 4504785
CATALOG = SERVICE + '/query?' + urlencode(dict(
    where='Category=1', geometry=','.join(map(str,REGION)), geometryType='esriGeometryEnvelope',
    inSR=4326, outSR=4326, spatialRel='esriSpatialRelIntersects', outFields='Name,LowPS,Category',
    returnGeometry='true', f='json'))


def fetch(cache, url):
    if cache.exists():
        return cache.read_bytes()
    print('Reading', cache.name, flush=True)
    raw = subprocess.check_output(['curl','-fsSL','--retry','2','--max-time','120',url])
    if cache.suffix == '.jpg':
        if not raw.startswith(b'\xff\xd8'):
            raise ValueError(f'Expected RGB export, received {raw[:300]!r}')
    elif 'features' not in json.loads(raw):
        raise ValueError(f'Unexpected source catalog: {raw[:300]!r}')
    cache.write_bytes(raw)
    return raw


def pixel(lon,lat):
    x = radians(lon) * 6378137
    y = log(tan(pi/4 + radians(lat)/2)) * 6378137
    return (x-WEST)/RESOLUTION, (NORTH-y)/RESOLUTION


def batches(buildings):
    groups = defaultdict(list)
    for rec in buildings:
        geom = Polygon([pixel(*p) for p in rec['ring']])
        if not geom.is_valid:
            geom = geom.buffer(0)
        if geom.is_empty:
            raise ValueError(f"Invalid OSM footprint {rec['osmId']}")
        center = geom.centroid
        groups[(int(center.x // SIDE),int(center.y // SIDE))].append((rec['osmId'],geom))
    # Limit requests to the extent of the actual buildings, expanding around
    # batch borders so a large building is always sampled from a single raster.
    return groups


def export(records, ids):
    bounds = np.array([g.bounds for _,g in records])
    left,top = np.floor(bounds[:,:2].min(0)).astype(int)-2
    right,bottom = np.ceil(bounds[:,2:].max(0)).astype(int)+2
    x0,y0 = WEST+RESOLUTION*left,NORTH-RESOLUTION*bottom
    x1,y1 = WEST+RESOLUTION*right,NORTH-RESOLUTION*top
    w,h = int(right-left), int(bottom-top)
    assert w<=15000 and h<=4100
    bb = ','.join(f'{x:.3f}' for x in (x0,y0,x1,y1))
    rule = json.dumps(dict(mosaicMethod='esriMosaicLockRaster',lockRasterIds=ids),separators=(',',':'))
    url = SERVICE + '/exportImage?' + urlencode(dict(
        bbox=bb,bboxSR=3857,imageSR=3857,size=f'{w},{h}',adjustAspectRatio='false',
        mosaicRule=rule,interpolation='RSP_BilinearInterpolation',format='jpg',
        compressionQuality=96,pixelType='U8',f='image'))
    return url, int(left), int(top), w, h


def acquire(groups,cache):
    catalog=json.loads(fetch(cache/'cover.json',CATALOG))
    sources=sorted([r['attributes'] for r in catalog['features']],key=lambda s:s['OBJECTID'])
    assert 0<len(sources)<=20 and not catalog.get('exceededTransferLimit')
    assert all(a['Category']==1 and a['LowPS']==.6 for a in sources)
    requests=[]
    for key,records in sorted(groups.items()):
        url,left,top,w,h=export(records,[a['OBJECTID'] for a in sources])
        name=f"{key[0]}_{key[1]}_{sha256(url.encode()).hexdigest()[:12]}.jpg"
        raw=fetch(cache/name,url)
        with Image.open(BytesIO(raw)) as img:
            assert img.size==(w,h) and img.mode=='RGB'
            img.verify()
        requests.append((name,left,top,w,h,url,sha256(raw).hexdigest(),key))
    return sources,requests


def measure(image, left, top, polygon, diagnostics):
    """Return a robust per-channel observation with heuristic support, or None."""
    # A 1.5 m inward offset limits gutters, eaves, and registration shifts.
    # The smaller offsets prevent deleting narrow or very small footprints.
    for inset in (2.5, 1.5, .75, .35):
        inner = polygon.buffer(-inset,join_style='mitre')
        if inner.area >= 32:
            break
    if inner.is_empty:
        diagnostics['tooSmall'] += 1
        return None
    a,b,c,d=inner.bounds
    cols = np.arange(floor(a),ceil(c))
    rows = np.arange(floor(b),ceil(d))
    iy,ix = np.nonzero(shp.contains_xy(inner,cols[None,:]+.5,rows[:,None]+.5))
    if len(ix)<6:
        diagnostics['tooSmall'] += 1
        return None
    pixels = image[rows[iy]-top,cols[ix]-left].astype(np.float32)
    r,g,b = pixels.T
    luma = .2126*r + .7152*g + .0722*b
    # Natural color contains no near IR. Excess green is a conservative proxy
    # for vegetation, not a vegetation classification. Retain cool blue slate.
    green = (g-r>6) & (g-b>7) & (2*g-r-b>18)
    use = (luma>=48) & (luma<249) & ~green
    values = pixels[use]
    if len(values)<6 or len(values)<len(pixels)*.20:
        diagnostics['insufficientClearPixels'] += 1
        return None
    center=np.median(values,axis=0)
    delta=np.abs(values-center).max(axis=1)
    scatter=float(np.median(delta))
    # Trim distant chromatic / luminance outliers (vents, cars, chimneys,
    # the last edge of an occluding tree) before the final median.
    clear=values[delta<=max(18.,scatter*2.7)]
    if len(clear)<6 or len(clear)<len(pixels)*.20:
        diagnostics['excessiveOutliers'] += 1
        return None
    rgb=np.rint(np.median(clear,axis=0)).astype(int)
    light = rgb @ [.2126,.7152,.0722]
    if light<55:
        diagnostics['deepShadow'] += 1
        return None
    count=min(1.,(len(clear)/64)**.5)
    # Quality scores rank internal evidence only. No inference of a paint
    # swatch, roof material, or present-day condition is made.
    score=(len(clear)/len(pixels))*count * (1/(1+scatter/83))
    score*=min(1.,light/83)*(.72+.28*inset/2.5)
    return [*rgb.tolist(),round(float(score),3)]


def run(cache):
    buildings = json.loads(FOOTPRINTS.read_text())['buildings']
    city = shape(json.loads((ROOT/'data/roads-city.json').read_text())[0]['geojson'])
    shp.prepare(city)
    in_city = {r['osmId'] for r in buildings if city.intersects(Polygon(r['ring']))}
    groups = batches(buildings)
    sources,requests = acquire(groups,cache)
    values, exports, rejected = {}, [], Counter()
    for name,left,top,w,h,url,checksum,key in requests:
        with Image.open(cache/name) as img:
            pixels=np.asarray(img)
            for ident,polygon in groups[key]:
                obs=measure(pixels,left,top,polygon,rejected)
                if obs is not None:
                    values[ident]=obs
        exports.append({'url':url,'sha256':checksum,'width':w,'height':h,'buildings':len(groups[key])})
    assert len(values)+sum(rejected.values()) == len(buildings)
    assert all(len(v)==4 and min(v[:3])>=0 and max(v[:3])<=255 and 0<=v[3]<=1 for v in values.values())
    assert len(values)>.9*len(buildings), 'Unexpectedly low coverage; check source before replacing layer'
    encoded=(json.dumps(values,sort_keys=True,separators=(',',':'))+'\n').encode()
    def counts(ids):
        scores=[values[i][3] for i in ids if i in values]
        return {'footprints':len(ids),'withSample':len(scores),'omitted':len(ids)-len(scores),
                'atLeast035':sum(x>=.35 for x in scores),'atLeast060':sum(x>=.60 for x in scores),
                'medianConfidence':round(float(np.median(scores)),3)}
    meta={
        'layer':'Observed roof RGB estimates by OpenStreetMap footprint ID',
        'source':'USDA National Agriculture Imagery Program 2022, California natural color. Served by the California Department of Fish and Wildlife.',
        'service':SERVICE,
        'serviceInfo':'https://wildlife.ca.gov/Data/GIS/Map-Services',
        'operation':'ImageServer exportImage. The service supports analysis and copying. No raw images are shipped.',
        'acquired':date.fromtimestamp(max((cache/n).stat().st_mtime for n,*_ in requests)).isoformat(),
        'license':'Public domain USDA NAIP imagery. The footprint-indexed derivative database is available under ODbL 1.0.',
        'licenseSource':'https://data.usgs.gov/datacatalog/data/USGS:EROS5e83a340bf820c39',
        'stateCatalogLicense':'Creative Commons Attribution',
        'stateCatalogSource':'https://data.ca.gov/@california-department-of-fish-and-wildlife/naip-2022-60cm-california',
        'attribution':'USDA NAIP 2022 via California Department of Fish and Wildlife. Footprints © OpenStreetMap contributors.',
        'osmNotice':'https://www.openstreetmap.org/copyright',
        'osmLicense':'https://opendatacommons.org/licenses/odbl/1-0/',
        'footprintSource':'data/buildings.manifest.json',
        'footprintSha256':sha256(FOOTPRINTS.read_bytes()).hexdigest(),
        'output':str(OUTPUT.relative_to(ROOT)),
        'outputSha256':sha256(encoded).hexdigest(),
        'format':'OSM ID to [red,green,blue,confidence]. First three are observed 8-bit natural color values, treated as sRGB. Last is an evidence score from 0 to 1, not a probability. Scores below 0.35 are weak.',
        'acquisitionDates':sorted({x['Name'].split('_')[-2] for x in sources}),
        'nativeResolutionM':.6,
        'exportResolutionEPSG3857':RESOLUTION,
        'projection':'WGS84 footprints transformed to EPSG:3857, north-up rasters, 0.755 projected metres per pixel, approximately 0.60 m on the ground at Milpitas.',
        'selection':'All retained OSM footprints, grouped spatially. Export extents cover entire footprints. The catalog query reports primary source rasters only.',
        'method':'Sample pixel centers 1.5 m inside the footprint, reducing to about 0.2 m for small roofs. Exclude no-data, very dark, clipped and excess-green pixels. Reject strong color outliers. Take channel medians with at least six pixels and 20% retention.',
        'confidence':'Clear pixel fraction weighted by sample count, median absolute RGB deviation, brightness and inset. Lower values indicate limited or inconsistent evidence.',
        'limitations':'Estimates of overhead appearance on flight dates. Building dates, registration shifts, rooftop equipment, shade, trees, JPEG compression and courtyards can affect colors. No wall or facade colors measured.',
        'all':counts({r['osmId'] for r in buildings}),
        'inCity':counts(in_city),
        'rejected':dict(rejected),
        'catalog':CATALOG,
        'sourceRasters':sources,
        'exports':exports,
    }
    OUTPUT.write_bytes(encoded)
    MANIFEST.write_text(json.dumps(meta,indent=2,ensure_ascii=False)+'\n')
    print('All',meta['all'],'in city',meta['inCity'],'rejected',meta['rejected'])


if __name__=='__main__':
    parser=ArgumentParser(description=__doc__)
    parser.add_argument('--cache',type=Path,help='Optional external raster cache for interrupted or repeated imports')
    path=parser.parse_args().cache
    if path:
        path.mkdir(parents=True,exist_ok=True)
        run(path)
    else:
        with tempfile.TemporaryDirectory(prefix='milpitas-naip-') as tmp:
            run(Path(tmp))
