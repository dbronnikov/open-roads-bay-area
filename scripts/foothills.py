"""Build the offline, view-independent east backdrop from USGS elevations.
Run python scripts/foothill_source.py CACHE once, then python scripts/foothills.py CACHE.
Only the gzip mesh and its provenance manifest belong in public/data.
"""
from hashlib import sha256
import gzip
import json
from pathlib import Path
import sys

import numpy as np
import rasterio
from rasterio.windows import Window, from_bounds
from scipy.ndimage import map_coordinates, minimum_filter, gaussian_filter

from foothill_source import ETAG, COVER_URL, COVER_SHA

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT/'public/data'
X0, Z0, X1, Z1 = -4096, -12288, 28672, 24576  # search limits in local metres
STEP = 16
CELL = 128
TILE = 512
def read(path):
    return json.loads(path.read_bytes())

def survey(cache, projection):
    info = read(cache/'survey.json')
    assert info['etag'] == ETAG
    fine = ROOT/'src/generated/elevation.json'
    city = read(DATA/'elevation.manifest.json')
    assert city['gridSHA256'] == sha256(fine.read_bytes()).hexdigest()
    assert 'NAVD88' in city['vertical'] and 'metres' in city['vertical']
    dem = read(fine)
    high = np.array(dem.pop('heights'), dtype=np.float32).reshape(dem['rows'],dem['cols'])
    with rasterio.open(cache/'window.sparse.tif') as dataset:
        window = Window(*info['window'])
        raw = dataset.read(1, window=window)
        assert sha256(raw.astype('<f4',copy=False)).hexdigest() == info['float32LE_SHA256']
        transform = dataset.window_transform(window)
        assert dataset.crs.to_epsg() == 4269
    lon,lat = projection['originLonLat']
    x = lon+np.arange(X0,X1+1,STEP)/projection['mx']
    z = lat-np.arange(Z0,Z1+1,STEP)/projection['mz']
    # NAD83 to WGS84 using the coincident geographic approximation. No geoid or feet conversion.
    col = (x-transform.c)/transform.a-.5
    row = (z-transform.f)/transform.e-.5
    h = map_coordinates(raw,np.meshgrid(row,col,indexing='ij'),order=1,mode='constant',cval=np.nan)
    assert np.isfinite(h).all() and -30 < h.min() and h.max() < 1400
    col = (x-dem['west'])*(dem['cols']-1)/(dem['east']-dem['west'])
    row = (dem['north']-z)*(dem['rows']-1)/(dem['north']-dem['south'])
    i = (col>=0) & (col<=dem['cols']-1)
    j = (row>=0) & (row<=dem['rows']-1)
    patch = map_coordinates(high,np.meshgrid(row[j],col[i],indexing='ij'),order=1)
    delta = np.abs(h[np.ix_(j,i)]-patch)
    info['fineOverlapAbsM'] = dict(zip(('median','p95','p99','max'),
                                   np.percentile(delta,[50,95,99,100]).round(4).tolist()))
    h[np.ix_(j,i)] = patch
    info['city'] = dict(file=city['gridFile'],sha256=city['gridSHA256'],sampleCenters=dem)
    return h,info

def observers():
    # One road sample per ~1 km city cell. Exclude bridge interpolants without an OSM id
    # and steep hill roads above the valley. These points set LOD, never the viewed profile.
    pts = read(DATA/'streets.json')['points']
    cells = {}
    for x,z,y,*node in pts:
        if not node or not node[0] or y>85: continue
        key = (round(x/1000), round(z/1000))
        score = (x-1000*key[0])**2+(z-1000*key[1])**2
        if key not in cells or cells[key][0] > score:
            cells[key]=(score,[x,y+1.25,z])
    return [v[1] for v in cells.values()]

def visibility(h, eyes):
    # Measure the nearest city observer that can see each cell, including narrow saddles
    # between ridges. Preserve extra samples at the crest, fewer on broad slopes.
    shape = ((Z1-Z0)//CELL, (X1-X0)//CELL)
    face = np.full(shape,np.inf,dtype='f')
    crest = face.copy()
    d = np.arange(540,36600,36,dtype='f')[None,:]
    a = np.deg2rad(np.arange(20,150.01,.25,dtype='f'))[:,None]
    for x,y,z in eyes:
        u,v = x-X0+d*np.sin(a), z-Z0-d*np.cos(a)
        height = map_coordinates(h,[v/STEP,u/STEP],order=1,mode='constant',cval=-1000.)
        slope = (height-y)/d
        visible = (slope>=np.maximum.accumulate(slope,axis=1)-.001) & (height>15)
        j,i = np.nonzero(visible)
        np.minimum.at(face, ((v[j,i]/CELL).astype(int),(u[j,i]/CELL).astype(int)),d[0,i])
        k = slope.argmax(axis=1)
        rows = np.arange(len(a))
        np.minimum.at(crest, ((v[rows,k]/CELL).astype(int),(u[rows,k]/CELL).astype(int)),d[0,k])
    # Include an apron of adjacent true terrain, even where hidden from the sample roads.
    dist = minimum_filter(face,5)
    ridge = minimum_filter(crest,3)
    keep = np.isfinite(dist)
    m = TILE//CELL
    keep = keep.reshape(shape[0]//m,m,shape[1]//m,m).any(axis=(1,3))
    z,x = np.indices(shape)
    x,z = X0+x*CELL, Z0+z*CELL
    # Maintain a continuous overlap with the streamed surface and the climbing roads.
    town = (x>=-1024)&(x<6144)&(z>=-5120)&(z<6144)
    keep |= town.reshape(shape[0]//m,m,shape[1]//m,m).any(axis=(1,3))
    # Give the actual crest cells a stricter vertical tolerance than their
    # one-cell apron. This retains separate high points on low, distant ridges.
    skyline = np.minimum(crest*.00065, ridge*.003)
    error = np.minimum(np.minimum(dist*.006, skyline), np.where(town,11.,80.))
    error = np.clip(error,1.55,80.)
    step = CELL//STEP
    return keep, np.pad(error.repeat(step,0).repeat(step,1),((0,1),(0,1)),mode='edge')

def adaptive(h, tolerance, keep):
    # Binary triangle tree on 512 m squares. Each candidate split is stored at its
    # hypotenuse midpoint. Propagate splits from BOTH children to BOTH neighbours
    # before emitting leaves so the entire surface is conforming across tile edges.
    split = np.zeros_like(h,dtype=bool)
    n = TILE//STEP
    k = 1
    while k<n:
        even,odd = slice(0,None,2*k),slice(k,None,2*k)
        # Axis-parallel edges, horizontal then vertical.
        for H,E,B in [(h,tolerance,split),(h.T,tolerance.T,split.T)]:
            mid = H[even,odd]
            ends = H[even,even]
            cut = np.abs(mid-.5*(ends[:,:-1]+ends[:,1:]))>E[even,odd]
            if k>1:
                side = B[k//2::k,k//2::k]
                children = side[:,::2] | side[:,1::2]
                cut[1:] |= children[1::2]
                cut[:-1] |= children[::2]
            B[even,odd] = cut
        # Each square can have either diagonal. Test both to conservatively bound error.
        mid = h[odd,odd]
        corners = h[even,even]
        err = np.maximum(np.abs(mid-.5*(corners[:-1,:-1]+corners[1:,1:])),
                         np.abs(mid-.5*(corners[:-1,1:]+corners[1:,:-1])))
        horizontal,vertical = split[even,odd],split[odd,even]
        split[odd,odd] = ((err>tolerance[odd,odd])|horizontal[1:]|horizontal[:-1]|
                          vertical[:,1:]|vertical[:,:-1])
        k*=2
    ids = {}
    vertices,faces = [],[]
    def index(v):
        if v not in ids:
            ids[v] = len(vertices)
            u,w = v
            vertices.append([X0+STEP*u,round(8*float(h[w,u])),Z0+STEP*w])
        return ids[v]
    def leaf(a,b,c):
        # a-b is the hypotenuse, winding gives upward normals in Three (+z south).
        if max(abs(a[0]-b[0]),abs(a[1]-b[1]))>1:
            m = ((a[0]+b[0])//2,(a[1]+b[1])//2)
            if split[m[1],m[0]]:
                leaf(c,a,m)
                leaf(b,c,m)
                return
        faces.append([index(a),index(b),index(c)])
    for j,i in np.argwhere(keep).tolist():
        x,z=i*n,j*n
        leaf((x,z+n),(x+n,z),(x,z))
        leaf((x+n,z),(x,z+n),(x+n,z+n))
    return np.array(vertices), np.array(faces)

def shade(cache, projection, h, vertices):
    # Two scalar attributes at existing vertices. No imagery or land cover raster at runtime.
    x,_,z = vertices.T
    lon,lat = projection['originLonLat']
    lon = lon+x/projection['mx']
    lat = lat-z/projection['mz']
    cover = cache/'cover.tif'
    assert sha256(cover.read_bytes()).hexdigest() == COVER_SHA
    with rasterio.open(cover) as src:
        assert src.crs.to_epsg()==4326 and src.tags()['product_tile']=='N36W123'
        window = from_bounds(lon.min()-.002,lat.min()-.002,lon.max()+.002,lat.max()+.002,
                             src.transform).round_offsets().round_lengths()
        c = src.read(1,window=window)
        u,v = (~src.window_transform(window))*(lon,lat)
        # Tree and shrub classes do not identify species. Other surfaces stay neutral.
        tone = np.select([c==10,c==20,c==30],[-1.,-.45,1.],default=0.).astype('f')
        weights = map_coordinates(gaussian_filter(tone,(1.8,2.2)),[v-.5,u-.5],order=1)
        meta = dict(url=COVER_URL,sha256=COVER_SHA,credit=src.tags()['copyright'],
                    license=src.tags()['license'],product='https://doi.org/10.5281/zenodo.7254221',
                    treatment='2021 v200. Tree 10 = -1, shrub 20 = -0.45, grass 30 = 1, else 0. Gaussian sigma ~18 m. Broad colour influence only.')
    # Evaluate raking illumination on the source slopes before simplification.
    # This avoids shading the diagonal boundaries of coarse triangles.
    dz,dx = np.gradient(gaussian_filter(h,.8),STEP)
    light = (.24*dx+.68+.74*dz)/np.sqrt(1+dx**2+dz**2) - .68
    light = light[(z-Z0)//STEP,(x-X0)//STEP]
    def pack(channel):
        return np.rint(127*np.clip(channel,-1,1)).astype(np.int8)
    return pack(weights),pack(light),meta

def encode(vertices, faces, tone, light):
    assert vertices.min() > -32768 and vertices.max() < 32768
    assert len(vertices)<65536
    parts = [np.array([0x4648,2,len(vertices),len(faces)//2,len(faces)%2],dtype='<u2').tobytes()]
    for a in (*vertices.T,faces.ravel()):
        parts.append(np.diff(a,prepend=0).astype('<u2').tobytes())
    parts.extend([tone.tobytes(),light.tobytes()])
    return gzip.compress(b''.join(parts),compresslevel=9,mtime=0)

def main(cache):
    projection=read(DATA/'manifest.json')['projection']
    h,info = survey(cache,projection)
    eyes = observers()
    keep, tolerance = visibility(h,eyes)
    print('observers',len(eyes),'tiles',int(keep.sum()),'overlap',info['fineOverlapAbsM'],flush=True)
    vertices,faces = adaptive(h,tolerance,keep)
    print('vertices',len(vertices),'triangles',len(faces),'bounds',vertices.min(0),vertices.max(0),flush=True)
    tone,light,cover = shade(cache,projection,h,vertices)
    blob = encode(vertices,faces,tone,light)
    manifest = dict(credit='Elevations from U.S. Geological Survey, The National Map, 3DEP. Public domain.',
        landCover=cover,
        originalImportDate='2026-12-12',
        visibility='Full terrain at grid bearings 36 to 135 degrees. Soft blend at 20 to 36 and 135 to 150 degrees. Near cutoff 520 m. City ground remains authoritative.',
        streetsSHA256=sha256((DATA/'streets.json').read_bytes()).hexdigest(),
        sources=info, projection=projection,
        horizontal='NAD83 geographic treated as coincident with WGS84 at the source resolution. Local east +X, south +Z. Pixel centres.',
        method='1/3 arc-second bare earth. Finer local USGS grid takes precedence across its entire overlap. 16 m sample lattice, adaptive binary triangles, NAVD88 metres at 1x.',
        survey=dict(observerCount=len(eyes),observerSource='public/data/streets.json, OSM contributors, ODbL',
                    bearingsDeg=[20,150],angularStepDeg=.25,radialStepM=36,cellM=CELL),
        coverage=dict(tileSizeM=TILE,tileCount=int(keep.sum()),tileOriginXZ=[X0,Z0],
                      tilesBySouthRow={str(j):np.flatnonzero(row).tolist() for j,row in enumerate(keep) if row.any()},
                      boundsXZ=[*vertices[:,[0,2]].min(0).tolist(),*vertices[:,[0,2]].max(0).tolist()]),
        format='gzip. Header of five LE uint16s [0x4648,2,vertices,triangles div 2,triangles mod 2]. Four delta streams mod 65536 [X metres i16, Y eighth-metres i16, Z metres i16, triangle indices u16]. Then two snorm8 vertex streams [cover, hillshade].',
        file='foothills.bin', vertices=len(vertices),triangles=len(faces),bytes=len(blob),
        sha256=sha256(blob).hexdigest(),importer=['scripts/foothill_source.py','scripts/foothills.py'])
    (DATA/'foothills.bin').write_bytes(blob)
    (DATA/'foothills.manifest.json').write_text(json.dumps(manifest,separators=(',',':'))+'\n')
    print(len(blob),'bytes')

if __name__=='__main__':
    main(Path(sys.argv[1]))
