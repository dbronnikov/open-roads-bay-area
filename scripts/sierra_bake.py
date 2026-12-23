"""Build an additive corridor from a validated OSM itinerary + national 1 m DEM.
The runtime reads only the checked-in compact region payloads. No base files are rewritten.
"""
from sierra_dem import Dem, read, save, ordered, profile, GAME, INPUT, REGION, CREDIT
import gzip
from hashlib import sha256
import numpy as np

OUT=GAME/'regions'
OUT.mkdir(exist_ok=True)
osm=INPUT/'roads'
base=read(GAME/'streets.json')
dem=Dem(base)
ids,xy,props=ordered(read(osm/'route.geojson')['features'],dem)
loop,loopxy,legs=ordered(read(osm/'loop.geojson')['features'],dem)
south,rev,reverse=ordered(read(osm/'piedmont-south.geojson')['features'],dem)
assert len(ids)==len(set(ids)) and loop[0]==loop[-1]==65447190
assert loop[loop.index(ids[0]):loop.index(ids[-1])+1]==ids
old={p[3]:p[:3] for p in base['points'] if len(p)>3}
assert set(old).intersection(ids)=={ids[0],ids[-1]}=={65548827,4170405705}
assert all(old[i][:2]==p.tolist() for i,p in zip(loop,loopxy) if i in old)
bounds=base['bounds']
assert bounds==dict(x=-5376,z=-4608,nx=52,nz=53,size=192,step=2) and base['heightOffset']==16
city=np.cumsum(np.frombuffer(gzip.decompress((GAME/'surface.bin').read_bytes()),dtype='<u2'),dtype='uint16').reshape(5089,4993)

def smooth(t):
    w=np.clip(t,0,1)
    return w*w*(3-2*w)


def widths(p):
    tags=p['tags']
    name=tags['name']
    assert name in ('Felter Road','Sierra Road','Calaveras Road','Piedmont Road')
    assert tags['highway'] in ('secondary','tertiary')
    assert all(tags.get(k,'yes') in ('yes','permissive','designated') for k in ('access','motorcar','motor_vehicle','vehicle'))
    oneway=tags.get('oneway')=='yes'
    assert not oneway or not p['reversed']
    lanes=int(tags.get('lanes',2))
    rural=name!='Piedmont Road' and lanes<4 and p['id'] not in (416196329,776123737)
    if rural:
        # 2026 County Road Book full pavement widths. Narrow, shared
        # Sierra stretches are unstriped in the game, not one-way.
        width=round({'Felter Road':24,'Sierra Road':22,'Calaveras Road':26}[name]*.3048,2)
    else:
        width=(5.3 if lanes==1 else 7.4) if oneway else (15.4 if lanes==4 else 13.4)
    return dict(way=p['id'],name=name,lanes=lanes,dir=oneway,width=width,rank=1 if rural else 2,rural=rural)


# Use one longitudinal stationing through all OSM splits. Ease the
# source-to-city differences to zero only at the shared endpoints.
station,s,x,z,raw,filtered=profile(xy,dem)
for endpoint,k in [(0,0),(-1,-1)]:
    filtered += (old[ids[k]][2]-filtered[endpoint])*(1-smooth(abs(s-s[endpoint])/42))
nodes={}
roads=[]
known={}
spans=[]
def add(seq,coords,attrs,stations,samples,h):
    for k,p in enumerate(attrs):
        a,b=seq[k:k+2]
        if (a,b) in known or (b,a) in known:
            assert not known.get((b,a),known.get((a,b)))['dir']
            continue
        road=widths(p)
        known[(a,b)]=road
        d=np.linspace(stations[k],stations[k+1],int(np.ceil((stations[k+1]-stations[k])/4))+1)
        pts=np.column_stack([np.interp(d,stations,v) for v in coords.T]+[np.interp(d,samples,h)])
        for i,j in [(0,a),(-1,b)]:
            if j in old:
                pts[i]=old[j]
            if j in nodes:
                assert np.linalg.norm(pts[i,:2]-nodes[j][:2])<.01
                pts[i]=nodes[j]
            nodes[j]=pts[i].round(2).tolist()
        pts=pts.round(2)
        # Match the 9.4 m width of the original last Calaveras edge.
        if a==ids[0]: road['width']=9.4
        roads.append([a,b,road,pts[1:-1].tolist()])
        spans.extend((u,v,road['width']/2) for u,v in zip(pts,pts[1:]))

add(ids,xy,props,station,s,filtered)
# Reverse carriageways are genuine OSM ways, rejoining at their true nodes.
rd,rs,_,_,_,rh=profile(rev,dem)
add(south,rev,reverse,rd,rs,rh)
assert all(v in nodes or v in old for v in loop)

# Restore the earth under the entire old pad, including its shoulders.
# Reconstruct the last city approach with the same point IDs and elevations.
for r in base['profiles']:
    if r['name'] not in ('Calaveras Road','Piedmont Road'):continue
    chain=[np.array(base['points'][k][:3]) for k in r['chain']]
    for a,b in zip(chain,chain[1:]):
        if min(np.linalg.norm(a[:2]-xy[0]),np.linalg.norm(a[:2]-xy[-1]))<65:
            spans.append((a,b,r['width']/2))

# Only the eastern overhang needs additional broad terrain. Match every
# original 2 m boundary vertex at runtime, fade residuals over 48 m.
ext=dict(x=4608,z=-3072,step=8,w=793,h=1081)
ex=ext['x']+np.arange(ext['w'])*8
ez=ext['z']+np.arange(ext['h'])*8
coarse=dem.sample(ex[None,:],ez[:,None])
coarse=np.round((coarse+16)*50).astype('<u2')
# The 2 m ribbon is sparse. Only rows with road vertices are shipped.
x0,z0=2112,-1344
w,h=3744,2784
weight=np.zeros((h,w),'f')
roadH=np.zeros_like(weight)
influence=np.zeros_like(weight)
for a,b,r in spans:
    dx,dz,dy=b-a
    l2=dx*dx+dz*dz
    assert l2>.01
    guard=r+10
    i0,i1=int((min(a[0],b[0])-guard-x0)//2),int((max(a[0],b[0])+guard-x0)//2)+1
    j0,j1=int((min(a[1],b[1])-guard-z0)//2),int((max(a[1],b[1])+guard-z0)//2)+1
    assert i0>=0 and j0>=0 and i1<w and j1<h
    u=2*np.arange(i0,i1)[None,:]+x0-a[0]
    v=2*np.arange(j0,j1)[:,None]+z0-a[1]
    t=np.clip((u*dx+v*dz)/l2,0,1)
    d2=(u-dx*t)**2+(v-dz*t)**2
    ease=smooth((guard-np.sqrt(d2))/8)
    # Prefer projections inside a segment to avoid stepping up and
    # down at the 4 m profile subdivisions in the outside wheel tracks.
    m=ease/(.85+d2)**1.7*np.where((t>0)&(t<1),4.,1.)
    index=np.s_[j0:j1,i0:i1]
    weight[index]+=m
    roadH[index]+=m*(a[2]+t*dy)
    np.maximum(influence[index],ease,out=influence[index])

i,j=np.meshgrid(np.arange(720,850),np.arange(100,200))
mask=weight>0
mask[j,i]|=np.hypot(x0+2*i-xy[0,0],z0+2*j-xy[0,1])<36
jj,ii=np.where(mask)
xx=x0+2*ii
zz=z0+2*jj
flat=roadH[jj,ii]/np.maximum(weight[jj,ii],1e-15)
blend=influence[jj,ii]
# Feather the small overlap back into untouched city streets. Keep the
# original surface elsewhere including the inner side of Piedmont.
src=dem.sample(xx,zz)
baseH=src.copy()
inside=xx<=4608
baseH[inside]=city[(zz[inside]+4608)//2,(xx[inside]+5376)//2]*.02-16
u,v=(xx[~inside]-4608)/8,(zz[~inside]+3072)/8
i,j=u.astype(int),v.astype(int)
a,b=u-i,v-j
broad=((1-b)*((1-a)*coarse[j,i]+a*coarse[j,i+1])+b*((1-a)*coarse[j+1,i]+a*coarse[j+1,i+1]))
edge=city[(zz[~inside]+4608)//2,-1].astype(float)-((1-b)*coarse[j,0]+b*coarse[j+1,0])
baseH[~inside]=(broad+edge*(1-smooth(u/6)))*.02-16
dist=np.hypot(xx-xy[0,0],zz-xy[0,1])
pad=1-smooth((dist-27)/9)
soil=baseH+(src-baseH)*pad
pave=(flat-soil)*blend
towardOld=((xx-xy[0,0])*(xy[1,0]-xy[0,0])+(zz-xy[0,1])*(xy[1,1]-xy[0,1]))<0
towardCity=((xx-xy[-1,0])*(xy[-2,0]-xy[-1,0])+(zz-xy[-1,1])*(xy[-2,1]-xy[-1,1]))<0
pave[towardOld & (dist<100)]*=pad[towardOld & (dist<100)]
pave[towardCity & (xx<2400)]*=1-smooth(np.hypot(xx-xy[-1,0],zz-xy[-1,1])[towardCity & (xx<2400)]/12)
values=np.round((soil+pave+16)*50)
assert values.min()>0 and values.max()<=65535
raster=np.zeros((h,w),dtype='<u2')
raster[jj,ii]=values
# Contiguous spans [x-index,z-index,count,...heights] after backdrop.
packed=[coarse.ravel()]
for j,row in enumerate(raster):
    runs=np.flatnonzero(np.diff(np.r_[False,row>0,False])).reshape(-1,2)
    for left,right in runs:
        packed.extend([np.array([left,j,right-left],dtype='<u2'),row[left:right]])
data=np.concatenate(packed)
data[1:]-=data[:-1]
(OUT/f'{REGION}.bin').write_bytes(gzip.compress(data.tobytes(),compresslevel=7,mtime=0))

k=int(np.argmax(filtered))
peak=[round(float(x[k]),2),round(float(z[k]),2),round(float(filtered[k]),2)]
anchors=[dict(name='Sierra Vista Loop',x=1050,z=-302.5,way=71444807,yaw=1.295,aliases='Felter scenic drive Calaveras loop start'),
         dict(name='Sierra Road Summit',x=peak[0],z=peak[1],way=props[np.searchsorted(station,s[k])-1]['id'],yaw=-1.34,aliases='Sierra Vista overlook crest high point'),
         dict(name='Sierra Vista Preserve',x=nodes[3151837517][0],z=nodes[3151837517][1],way=8964952,yaw=-1,aliases='Sierra Vista Open Space Preserve 4200 Sierra Road'),
         dict(name='Felter Road Junction',x=nodes[65548834][0],z=nodes[65548834][1],way=8968599,yaw=2.2,aliases='Calaveras Felter')]
zones=[]
areas=INPUT/'official/areas.geojson'
audit=read(INPUT/'official/public-road-audit.json')
for key in ('loop.geojson','piedmont-south.geojson'):
    assert audit['results'][key]['sha256']==sha256((osm/key).read_bytes()).hexdigest()
assert areas.exists()
if areas.exists():
    for f in read(areas)['features']:
        geom=f['geometry']
        assert geom['type']=='MultiPolygon'
        rings=[[dem.project(p) for p in ring] for poly in geom['coordinates'] for ring in poly]
        zones.append(dict(name=f['properties']['name'],rings=rings))
assert {z['name'] for z in zones}=={'Milpitas','San José','Unincorporated Santa Clara County'}
# Two modeled entering approaches at the verified signalized split.
# Pole positions and signal phases are illustrative. Use the actual stop
# and crossing nodes on the incoming Sierra and southbound Piedmont ways.
controls=[]
osmNodes=read(osm/'source.json')['nodes']
for phase,(start,bar,end,offset,width) in enumerate([
        (5050045730,12536941996,1111269601,3.85,7.7),
        (8012283263,12536941987,65603182,0,9.0)]):
    assert osmNodes[str(bar)][2]['highway']=='traffic_signals'
    dx,dz=(np.array(nodes[bar])-nodes[start])[:2]
    v=np.array([dx,dz])/np.hypot(dx,dz)
    right=np.array([-v[1],v[0]])
    cross=np.array(nodes[bar][:2])
    line=cross-4*v+offset*right
    reach=width/2+2
    pole=cross+(24 if not phase else 22)*v+(reach+offset)*right
    controls.append(dict(kind='signal',x=round(pole[0],2),z=round(pole[1],2),heading=round(np.arctan2(dx,-dz),6),
            lanes=2,reach=reach,group=1111269601,phase=phase,bar=[*line.round(2).tolist(),width],
            walk=[width*2 if not phase else width,-offset],refs=[bar],source='osm',node=end,**{'from':bar}))
bundle=dict(id=REGION,controls=controls,origin=base['origin'],tie=[ids[0],ids[-1]],nodes=nodes,roads=roads,loop=loop,anchors=anchors,
            peak=peak,zones=zones,extent=ext,ribbon=[x0,z0],words=len(data))
save(OUT/f'{REGION}.json',bundle)
report=read(osm/'manifest.json')
report.update(dem=dict(source=CREDIT,tiles=dem.sources,datum='NAVD88 metres, EPSG:26910 pixel centres, bilinear interpolation',
                        processing='~1 m station samples, Gaussian sigma 7 m. No grade clamp. 42 m tie-in easing, 4 m maximum profile step. 2 m in-game surface, 8 m backdrop.'),
              summit=dict(xyz=peak,lonlat=[dem.lon+peak[0]/dem.mx,dem.lat-peak[1]/dem.mz],rawM=float(raw[k]),stationM=float(s[k])),
              gradeRangePct=(100*np.array([np.gradient(filtered,s).min(),np.gradient(filtered,s).max()])).round(3).tolist(),
              extensionProfiles=len(roads),patchSamples=len(jj))
report['county']={'sources':audit['sources'],'authority':'County of Santa Clara Planning Office and County GIS',
    'checked':'2026-12-12','access':'Public centerline audit, 2026 County Road Book and OSM motor vehicle tags. No private, ranch or preserve access ways.',
    'inventory':'https://roads.santaclaracounty.gov/services/view-list-roads-maintained-county',
    'map':'Milpitas, San José and unincorporated Santa Clara County polygons include interior holes. Clipped, simplified for display.'}
report['surface']={'format':'Gzip UInt16LE cumulative deltas. First w*h values are row-major 8 m backdrop. Subsequent runs are [column,row,count,...values] relative to ribbon origin at 2 m spacing. Height = word * 0.02 - 16 m.',
    'patch':'Two existing city points retained, old circular pad removed by graded overlay. Scenery lights, planting, pavement widths and signal geometry illustrative.'}
save(OUT/f'{REGION}.manifest.json',report)
# Raw checks are independent of the gridded surface read by the engine.
positions=[(ids.index(i),str(i)) for i in (65548827,65548834,65652879,3151837517,3151837509,1111269601,4170405705)]
checks=[(station[i],name) for i,name in positions]+[(s[k],'summit')]+[(j,'station') for j in range(100,18898,100)]
rows=[]
for d,label in sorted(checks):
    at=np.clip([d-25,d,d+25],0,s[-1])
    xs,zs=np.interp(at,s,x),np.interp(at,s,z)
    heights=dem.sample(xs,zs)
    rows.append(dict(label=label,station=round(float(d),2),xs=xs.round(3).tolist(),zs=zs.round(3).tolist(),sourceM=heights.round(3).tolist(),span=float(at[2]-at[0])))
save(INPUT/'dem/checks.json',rows)
print(len(nodes),'nodes',len(roads),'edges',len(zones),'zones',len(data),'height words',report['summit'],report['gradeRangePct'])
