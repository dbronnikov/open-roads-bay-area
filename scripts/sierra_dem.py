"""One-time source sampler. Run from game root. No online dependency for play or rebuild."""
from pathlib import Path
import hashlib
import subprocess
import json
import numpy as np
from pyproj import Transformer
from PIL import Image
from datetime import date

ROOT = Path(__file__).resolve().parents[1]
INPUT = ROOT.parent / 'inputs'
CACHE = INPUT / 'dem'
GAME = ROOT / 'public/data'
REGION = 'sierra-loop'
CREDIT = 'USGS The National Map, 3DEP. Santa Clara County 2020, standard 1 m DEM'
PROJECT = 'CA_SantaClaraCounty_2020_A20'
URL = 'https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1m/Projects/' + PROJECT + '/TIFF/USGS_1M_10_x60y{}_{}.tif'


def read(name):
    return json.loads(Path(name).read_text())


def save(path, data):
    Path(path).write_text(json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(',', ':'))+'\n')


class Dem:
    def __init__(self, base):
        self.lon, self.lat = base['origin']
        self.mx, self.mz = base['mx'], base['mz']
        self.transformer = Transformer.from_crs(4326, 26910, always_xy=True)
        self.sources = []
        CACHE.mkdir(exist_ok=True, parents=True)
        cache = CACHE/'utm.npy'
        for row in [414,415]:
            path = CACHE/f'x60y{row}.tif'
            url = URL.format(row,PROJECT)
            if not path.exists():
                subprocess.run(['curl','-fsSL','--retry','3','--max-time','450','-o',str(path)+'.part',url],check=True)
                Path(str(path)+'.part').replace(path)
            digest = hashlib.sha256()
            with path.open('rb') as stream:
                for chunk in iter(lambda: stream.read(1024*1024),b''):
                    digest.update(chunk)
            self.sources.append(dict(url=url,sha256=digest.hexdigest(),retrieved=date.fromtimestamp(path.stat().st_mtime).isoformat()))
        if not cache.exists() or not (CACHE/'tiles.json').exists() or read(CACHE/'tiles.json') != self.sources:
            # Only retain the common 10 km strip we actually sample, with a
            # shared boundary at northing 4140000. Discard 6 m tile overlaps.
            Image.MAX_IMAGE_PIXELS = 110000000
            out = np.lib.format.open_memmap(cache, mode='w+', dtype='float32', shape=(10000,10000))
            for row,top,bottom,y in [(415,2006,10006,0),(414,6,2006,8000)]:
                with Image.open(CACHE/f'x60y{row}.tif') as im:
                    assert im.mode == 'F' and im.size == (10012,10012)
                    tags = im.tag_v2
                    keys = tags[34735]
                    geo = {keys[i]:keys[i+3] for i in range(4,len(keys),4)}
                    assert geo[3072] == 26910 and geo[1025] == 1 and tags[33550][:2] == (1.,1.)
                    assert np.allclose(tags[33922][3:5],[599994,row*10000+6],rtol=0,atol=0.001)
                    out[y:y+bottom-top] = np.asarray(im.crop((6,top,10006,bottom)))
            out.flush()
            save(CACHE/'tiles.json',self.sources)
        self.grid = np.load(cache,mmap_mode='r')

    def project(self, coord):
        return [round((coord[0]-self.lon)*self.mx,2),round((self.lat-coord[1])*self.mz,2)]

    def sample(self, x, z):
        x,z=np.broadcast_arrays(x,z)
        e,n = self.transformer.transform(self.lon+x/self.mx,self.lat-z/self.mz)
        # EPSG:26910 UTM NAD83 zone 10N, pixel centers, raw NAVD88 metres.
        u,v=e-600000.5,4147999.5-n
        i,j=np.floor(u).astype(int),np.floor(v).astype(int)
        assert i.min()>=0 and j.min()>=0 and i.max()<9999 and j.max()<9999,(i.min(),i.max(),j.min(),j.max())
        s,t=u-i,v-j
        a=self.grid
        raw = (1-t)*((1-s)*a[j,i]+s*a[j,i+1])+t*((1-s)*a[j+1,i]+s*a[j+1,i+1])
        assert np.all(np.isfinite(raw)&(raw>-16)&(raw<1294))
        return raw


def ordered(features,dem):
    ids,xy,attrs=[],[],[]
    for f in features:
        p=f['properties']
        if ids:
            assert ids[-1]==p['nodes'][0] and xy[-1]==dem.project(f['geometry']['coordinates'][0])
        ids.extend(p['nodes'][int(bool(ids)):])
        xy.extend([dem.project(c) for c in f['geometry']['coordinates'][int(bool(xy)):]])
        attrs.extend([p]*(len(p['nodes'])-1))
    return ids,np.array(xy),attrs


def profile(xy,dem):
    d=np.r_[0,np.cumsum(np.linalg.norm(np.diff(xy,axis=0),axis=1))]
    assert np.diff(d).min()>0
    station = np.linspace(0,d[-1],int(np.ceil(d[-1]))+1)
    x,z=[np.interp(station,d,p) for p in xy.T]
    raw=dem.sample(x,z)
    # Symmetric Gaussian low pass, no hard slope cap. Avoid noisy cut
    # faces and ditches in the tyre response. Endpoints matched in bake.
    kernel=np.exp(-0.5*(np.arange(-21,22)/7)**2)
    smooth=np.convolve(np.pad(raw,21,mode='reflect'),kernel/kernel.sum(),mode='valid')
    return d,station,x,z,raw,smooth


if __name__=='__main__':
    dem=Dem(read(GAME/'streets.json'))
    ids,xy,attrs=ordered(read(INPUT/'roads/route.geojson')['features'],dem)
    d,s,x,z,y,h=profile(xy,dem)
    for i in [0,65548834,65652879,3151837517,3151837509,1111269601,4170405705,0]:
        k=int(round(d[ids.index(i)])) if i else int(h.argmax())
        print(i,k,x[k],z[k],y[k],h[k])
    for k in np.argsort(abs(np.gradient(h)))[::-1][:12]: print(k,y[k],h[k],np.gradient(h)[k])
    print('most disagreement')
    for k in np.argsort(abs(y-h))[::-1][:10]:print(k,y[k],h[k])
    print(dem.sample(np.array([4608,10944,4608,10944]),np.array([-3072,-3072,5568,5568])))
