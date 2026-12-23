"""Compact 5 m vegetation proxy and 4 m roadside relief sections for the existing loop.
Run after ../inputs/sierra_cover.py. The centerline and gameplay surface are read-only.
No photographic colors, aerial images, height overrides or collision data in the output.
"""
import gzip
import hashlib
import json
import struct
import numpy as np
from sierra_dem import Dem, GAME, INPUT, read

out = GAME / 'regions/sierra-verges.bin'
city = read(GAME / 'streets.json')
region = read(GAME / 'regions/sierra-loop.json')
C = read(INPUT / 'cover.json')
src = INPUT / 'cover.bin'
assert hashlib.sha256(src.read_bytes()).hexdigest()==C['sha256']
H, W = C['h'], C['w']
assert C['step']==5 and region['id']=='sierra-loop'
cover = np.frombuffer(gzip.decompress(src.read_bytes()),np.uint8).reshape(H,W).copy()
rows = np.arange(H)*5 + C['z']
cols = np.arange(W)*5 + C['x']
pts = {p[3]:p for p in city['points'] if len(p)>3}
pts.update({int(k):v for k,v in region['nodes'].items()})
line = np.array([pts[k][:2] for k in region['loop']])
length = np.r_[0.,np.cumsum(np.linalg.norm(np.diff(line,axis=0),axis=1))]
assert abs(length[-1]-24783.03)<.1
widths = {(a,b):r['width']/2 for a,b,r,_ in region['roads'] if r.get('rural')}
end = max(length[i+1] for i,p in enumerate(zip(region['loop'],region['loop'][1:])) if p in widths)
s = np.arange(148.,end-4.,4.)
edges = np.searchsorted(length,s,side='right')-1
half = np.array([widths.get(tuple(region['loop'][i:i+2]),4.7) for i in edges])
def locate(t):
    return np.stack([np.interp(t,length,c) for c in line.T],axis=1)
p = locate(s)
delta = locate(s+3)-locate(s-3)
d = delta / np.linalg.norm(delta,axis=1)[:,None]
normal = np.column_stack([-d[:,1], d[:,0]])
# Clip the coverage to the climb and rural descent. Blend out across the
# transition to the developed valley. The original city styling stays in place.
distance = np.full((H,W),1e6,dtype=np.float32)
for x,z in p[::2]:
    i,j = round((x-C['x'])/5),round((z-C['z'])/5)
    xs,zs = slice(max(i-44,0),i+45),slice(max(j-44,0),j+45)
    t = distance[zs,xs]
    np.minimum(t,(cols[xs]-x)**2+(rows[zs,None]-z)**2,out=t)
distance=np.sqrt(distance)
def sat(a):
    return np.clip(a,0,1)
def smooth(a):
    a=sat(a)
    return a*a*(3-2*a)
fade = smooth((212-distance)/67)*smooth((cols[None,:]-1130)/290)
# Hardscape in the city stays separate. No new growth within a footprint.
lots=read(GAME/'lots.json')['buildings']+read(GAME/'regions/sierra-loop.houses.json')['buildings']
for lot in lots:
    ring = lot['ring']
    if ring[0][0]<1000 or ring[0][0]>4800:continue
    a,b=np.floor((np.min(ring,axis=0)-[C['x'],C['z']]-5)/5).astype(int)
    c,e=np.ceil((np.max(ring,axis=0)-[C['x'],C['z']]+5)/5).astype(int)
    fade[max(0,b):max(0,e+1),max(0,a):c+1]=0
fade[cover==255]=0
cover[fade==0]=0
# Preserve existing canopy on the first part of the approach. Aerial shadows
# there overlap the lidar vegetation and buildings of the Milpitas base.
alpha=np.rint(fade*15).astype(np.uint8)*17
dem = Dem(city)
# Left and right relief sampled normal to the road. Retain the full DEM
# swath in the evidence only. Values outside x60 use the original DEM bake.
shape = (city['bounds']['nz']*96+1,city['bounds']['nx']*96+1)
grid=np.cumsum(np.frombuffer(gzip.decompress((GAME/'surface.bin').read_bytes()),'<u2'),dtype='uint16').reshape(shape)
def relief(x,z):
    e,n=dem.transformer.transform(dem.lon+x/dem.mx,dem.lat-z/dem.mz)
    actual=(e>=600001)&(n<=4147999)&(n>=4138001)
    elevations=np.zeros_like(x)
    elevations[actual]=dem.sample(x[actual],z[actual])
    i=np.rint((x[~actual]+5376)/2).astype(int)
    j=np.rint((z[~actual]+4608)/2).astype(int)
    elevations[~actual]=grid[j,i]*.02-16
    return elevations,actual
def blur(a):
    return np.convolve(np.pad(a,2,mode='edge'),[.07,.21,.44,.21,.07],'valid')
def packed(a):
    return np.rint(sat(a)*255)
record=np.zeros((len(s),8),dtype='<u2')
record[:,:2]=np.rint((p-[C['x'],C['z']])*6)
record[:,2]=np.rint((np.arctan2(normal[:,1],normal[:,0])+np.pi)*65535/(2*np.pi))
record[:,3]=np.rint(half*100)
raw={}
summary={}
for k,(sign,label) in enumerate([(-1,'left'),(1,'right')]):
    offs=np.array([-.6,.65,1.9,3.3,5.,7.5,11.,16.,24.])
    path = p[:,None,:]+sign*normal[:,None,:]*(half[:,None]+offs)[...,None]
    y,actual=relief(*path.transpose(2,0,1))
    # Maximum positive sustained rise in a near-edge window. The 2020
    # bare-earth raster supports the cut profile, not individual boulders.
    rise = np.maximum.reduce([(y[:,j+2]-y[:,j])/(offs[j+2]-offs[j]) for j in range(6)])
    cut = smooth((blur(rise)-.28)/.69)
    bank = (y[:,6]-y[:,0])/11.6
    # A trough has a lower bed than BOTH the verge and the upslope side.
    invert = np.min(y[:,1:4],axis=1)
    trough = np.minimum(y[:,0]-invert,y[:,4]-invert)
    draw = smooth((blur(trough)-.025)/.32)
    down = smooth((-blur(bank)-.05)/.48)
    pitch = np.clip(blur(bank),-1.4,1.4)
    record[:,4+k*2]=packed(cut)+256*packed(draw)
    record[:,5+k*2]=packed(down)+256*packed(.5+pitch/2.8)
    raw[label]=dict(offsets=offs.tolist(),relief=(y-y[:,:1]).round(2).tolist(),directPixel=actual.all(axis=1).astype(int).tolist())
    summary[label]=dict(sections=len(s),directDEM=int(actual.all(axis=1).sum()),cutOverHalf=int(np.sum(cut>.5)),channelOverHalf=int(np.sum(draw>.5)),dropOverHalf=int(np.sum(down>.5)))
# No color LUT or remotely loaded imagery. Two scalar fields and one
# fixed-size record per section. Layout is decoded by sierraData.ts.
header=struct.pack('<4shhHHHH', b'SV01',C['x'],C['z'],W,H,len(s),int(s[0]))
payload=gzip.compress(header+cover.tobytes()+alpha.tobytes()+record.tobytes(),compresslevel=9,mtime=0)
out.write_bytes(payload)
log=dict(source=dem.sources,cover=C['sha256'],region='sierra-loop',loopMetres=float(length[-1]),stationStartM=int(s[0]),lastM=int(s[-1]),intervalM=4,bytes=len(payload),sha256=hashlib.sha256(payload).hexdigest(),summary=summary)
print(json.dumps(log,indent=2))
(INPUT/'verges.json').write_text(json.dumps(log,indent=2)+'\n')
(INPUT/'sections.json').write_text(json.dumps(dict(meta=log,xy=p.round(2).tolist(),**raw),separators=(',',':'))+'\n')
