#!/usr/bin/env python3
# /// script
# requires-python = ">=3.10"
# dependencies = ["shapely>=2", "numpy>=1.26", "osmium>=4"]
# ///
"""Import the same Geofabrik XML as roads.py, after running npm run bake.
Run with uv run scripts/rail_import.py --source data/roads.osm --pbf data/roads-region.osm.pbf.
All distances and heights are in metres. Rail Y is top of rail, in NAVD88.
"""
from argparse import ArgumentParser
from collections import Counter, defaultdict
import gzip
from hashlib import sha256
import json
import math
from pathlib import Path
import xml.etree.ElementTree as ET

import numpy as np
import shapely as shp
from shapely.affinity import affine_transform

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'public/data'
KIND = {'rail':'freight', 'subway':'bart', 'light_rail':'vta'}
BUFFER = 300
STEP = 5
# Aerial and underground heights are estimates. The elevation grid also
# contains the roofs over the station and the decks of several overpasses.
# Controls follow exposed 3DEP track and approach grades, continuing below
# roadways in the two VTA retained cuts and across the Berryessa Creek bridge.
# BART controls by southing. VTA by easting. Both tracks share each profile.
BART = [(-2850,7.1), (-2600,6.88), (-2550,6.58), (-2440,4.27), (-2320,.68),
        (-2270,.32), (-2235,.62), (-2090,5.32), (-2000,6.20), (-1850,6.06),
        (-1650,5.57), (-1000,5.58), (-790,5.92), (-660,5.91), (-320,5.80),
        (-50,5.87), (170,6.14), (398,6.61), (650,7.94), (800,8.25),
        (1190,8.19), (1350,8.52), (1680,10.18), (2010,11.98), (2200,12.81),
        (2250,12.82), (2310,12.31), (2460,8.25), (2530,7.03), (2590,6.8),
        (2980,6.8), (3060,7.32), (3230,12.07), (3320,13.4), (3410,13.56),
        (3590,11.62), (3660,11.62)]
VTA = [(-4090,6.72), (-3860,6.8), (-3830,7.15), (-3630,14.35), (-3550,14.64),
       (-3400,12.15), (-3300,8.84), (-3260,8.41), (-3000,9.05), (-2860,9.06),
       (-2810,10.25), (-2650,15.18), (-2580,16.56), (-2480,16.12),
       (-2355,11.91), (-2320,10.61), (-2180,9.15), (-2070,8.91),
       (-1992,10.44), (-1830,16.95), (-1710,20.24), (-1585,22), (-1500,22),
       (-1260,22.41), (-865,24.88), (-635,28.2), (-544,28.2), (-310,24.86),
       (-155,20.68), (-92,19.42), (-50,20.02)]


def curve(controls, pos):
    """Shape-preserving cubic Hermite vertical curves with flat station stops."""
    x, y = np.asarray(controls).T
    m = np.diff(y) / np.diff(x)
    slopes = np.zeros_like(m, shape=x.shape)
    for i, (a, b) in enumerate(zip(m, m[1:]), 1):
        if a*b > 0:
            slopes[i] = 2*a*b/(a+b)
    i = np.clip(np.searchsorted(x, pos)-1, 0, len(x)-2)
    d = x[i+1] - x[i]
    t = np.clip((pos-x[i])/d, 0, 1)
    return (y[i]+(y[i+1]-y[i])*t*t*(3-2*t)
            + d*t*(1-t)*((1-t)*slopes[i]-t*slopes[i+1]))


class World:
    def __init__(self):
        data = json.loads((OUT/'streets.json').read_text())
        lon, lat = data['origin']
        mx, mz = data['mx'], data['mz']
        self.project = lambda u, v: (round((u-lon)*mx, 3), round((lat-v)*mz, 3))
        city = shp.geometry.shape(json.loads((ROOT/'data/roads-city.json').read_text())[0]['geojson'])
        self.region = affine_transform(city, [mx, 0, 0, -mz, -mx*lon, mz*lat]).buffer(BUFFER)
        self.profiles = data['profiles']
        self.roads = [shp.LineString([data['points'][n][:3] for n in r['chain']]) for r in self.profiles]
        self.index = shp.STRtree(self.roads)
        self.bounds = b = data['bounds']
        w = b['nx']*b['size']//b['step'] + 1
        raw = np.frombuffer(gzip.decompress((OUT/'surface.bin').read_bytes()), dtype='<u2')
        self.grid = np.cumsum(raw, dtype=np.uint16).reshape(-1, w) * .02 - data['heightOffset']

    def height(self, x, z):
        b = self.bounds
        u, v = (x-b['x'])/b['step'], (z-b['z'])/b['step']
        i, j = np.floor(u).astype(int), np.floor(v).astype(int)
        a, h = u-i, v-j
        g = self.grid
        return np.where(a+h <= 1, g[j,i]*(1-a-h)+a*g[j,i+1]+h*g[j+1,i],
                        g[j+1,i+1]*(a+h-1)+(1-h)*g[j,i+1]+(1-a)*g[j+1,i])


def load(xml, world):
    nodes, ways = {}, {}
    for _, item in ET.iterparse(xml):
        if item.tag not in ('node','way','relation'):
            continue
        key = int(item.get('id'))
        if item.tag == 'node':
            nodes[key] = world.project(float(item.get('lon')),float(item.get('lat')))
        elif item.tag == 'way':
            tags = {t.get('k'):t.get('v') for t in item.findall('tag')}
            if tags.get('railway') in {*KIND, 'platform'}:
                pts = [nodes[int(n.get('ref'))] for n in item.findall('nd')]
                ways[key] = (shp.LineString(pts),tags)
        item.clear()
    return ways


def platforms(ways):
    # Pairs of adjoining polygons map the covered and open-air portions
    # of each BART side platform. Every VTA stop here is an island.
    specs = [
        ('bart','Milpitas',6.8,[[682397821,743085475],[682397820,743085476]]),
        ('vta','Milpitas',28.2,[[593355334]]),
        ('vta','Great Mall',22,[[667746544]]),
        ('vta','Alder',9.05,[[673937958]]),
        ('vta','Cisco Way',6.78,[[673937955]])]
    for kind, name, y, ids in specs:
        outlines = [shp.union_all([shp.Polygon(ways[i][0].coords) for i in group]) for group in ids]
        rect = np.array(shp.minimum_rotated_rectangle(outlines[0]).exterior.coords)
        axes = np.diff(rect, axis=0)
        sizes = np.linalg.norm(axes, axis=1)
        dx,dz = axes[np.argmax(sizes)] / sizes.max()
        if dx < 0:
            dx,dz = -dx,-dz
        c = shp.union_all(outlines).centroid
        yield dict(kind=kind,name=name,x=round(c.x,3),z=round(c.y,3),y=y,
                   yaw=round(math.atan2(dx,-dz),7),length=round(sizes.max(),2),width=round(sizes.min(),2),
                   platforms=[list(p.exterior.coords)[:-1] for p in outlines], ways=sum(ids,[]))


def track_type(i, tags):
    kind = KIND[tags['railway']]
    service = tags.get('service')
    if service == 'crossover' or i == 783182863:  # Connects the two BART mains at Railroad Court.
        return kind, 'crossover'
    if service == 'yard':
        return kind, 'yard'
    if service or tags.get('usage') == 'industrial':
        return kind, 'siding'
    return kind, 'main'


def runs(world, ways):
    chains = defaultdict(list)
    for i, (line,tags) in ways.items():
        if tags['railway'] not in KIND:
            continue
        q = line.intersection(world.region)
        if q.is_empty:
            continue
        assert q.geom_type == 'LineString'
        kind,role = track_type(i,tags)
        # Preserve individually mapped UP switches, yards and industrial spurs.
        group = 0 if role == 'main' or kind == 'bart' else i
        chains[kind,role,group].append((i,q))
    order = {'bart':0,'vta':1,'freight':2}
    records = []
    for (kind,role,_), items in chains.items():
        paths = shp.get_parts(shp.line_merge(shp.MultiLineString([g for _,g in items])))
        for path in paths:
            axis = 0 if kind == 'vta' else 1
            if path.coords[0][axis] > path.coords[-1][axis]:
                path = shp.reverse(path)
            ids = [i for i,line in items if path.distance(line.interpolate(.5, normalized=True)) < .001]
            ids.sort(key=lambda i:path.project(ways[i][0].centroid))
            assert ids
            # West BART first (platform 1), southern VTA first (eastbound).
            pos = path.interpolate(.5,normalized=True)
            rank = (role != 'main',order[kind],-pos.y if kind=='vta' else pos.x)
            records.append((rank,kind,role,path,ids))
    source = {i for i,(line,t) in ways.items() if t['railway'] in KIND and world.region.intersects(line)}
    assert sorted(i for *_,ids in records for i in ids) == sorted(source), 'Missing or duplicated OSM tracks'
    return sorted(records,key=lambda r:r[0])


def adjust_platforms(points, kind, stations):
    # Correct lateral mapping jitter at platforms, easing into the measured
    # alignment across 20 m of approach at each end.
    for s in stations:
        if s['kind'] != kind:
            continue
        f = np.array([math.sin(s['yaw']),-math.cos(s['yaw'])])
        n = np.array([-f[1],f[0]])
        local = points-[s['x'],s['z']]
        dist,side = local @ f,local @ n
        change = np.clip((s['length']/2 + 22 - np.abs(dist))/20,0,1)
        far = np.abs(side) > 10
        delta = np.sign(side)*(2.87 if kind=='bart' else s['width']/2 + 1.45)-side
        points += (delta*change*change*(3-2*change)*(~far))[:,None]*n


def road_hits(world, kind, path, d, regions):
    unique = {}
    for j in world.index.query(path,predicate='intersects'):
        road, r = world.roads[j],world.profiles[j]
        for pt in shp.get_parts(shp.intersection(path,road)):
            assert pt.geom_type=='Point'
            key = r['way'],round(pt.x,1),round(pt.y,1)
            if key in unique:
                continue
            h = road.interpolate(road.project(pt)).z if r.get('deck') else world.height(pt.x,pt.y)
            # Use OSM bridge limits. The short on-ramp between the two VTA
            # bridges at Barber and I-880 really does cross the rails at grade.
            at = path.project(pt)
            above = any(span['type']=='bridge' and d[span['start']]<=at<=d[span['end']]
                        for span in regions)
            if kind=='bart' or r.get('bridge')=='yes':
                typ = 'under'
            else:
                typ = 'over' if above else 'level'
            unique[key] = dict(way=r['way'], x=round(pt.x,3),z=round(pt.y,3),
                               roadY=round(float(h),3),type=typ,at=at)
    return list(unique.values())


def freight(world, p, d):
    x,z = p.T
    y = world.height(x,z) + .19
    # Bridge decks in the old bare-earth grid must not raise the tracks.
    for lo,hi,left,right in [(-850,-680,5.68,5.86),(350,465,6.23,6.64)]:
        mask = (z>lo)&(z<hi)&(x > -1800 if lo>0 else True)
        y[mask] = np.interp(z[mask],[lo,hi],[left,right])
    # A short UP trestle crosses a channel near the industrial spur.
    y[(x > -377)&(x < -321)&(z > 1812)&(z < 1890)] = 16.57
    for _ in range(2):
        y = np.mean([np.interp(d+a,d,y) for a in range(-30,31,5)],axis=0)
    return y


def spans(kind, ids, ways, p):
    shapes = [ways[i][0] for i in ids]
    tags = [ways[i][1] for i in ids]
    src = shp.STRtree(shapes).nearest(shp.points((p[1:]+p[:-1])/2))
    regions = []
    for j,i in enumerate(src):
        z = (p[j,1]+p[j+1,1])/2
        t = tags[i]
        typ = None
        if t.get('bridge') == 'yes':
            typ = 'bridge'
        if kind == 'bart':
            if -2540 < z < -2000 or z>2280:
                typ = 'cut'
            if t.get('tunnel')=='yes' or -2292 < z < -2254:
                typ = 'tunnel'
        if not typ:
            continue
        if regions and regions[-1]['end']==j and regions[-1]['type']==typ:
            regions[-1]['end'] = j+1
        else:
            regions.append(dict(start=j,end=j+1,type=typ))
    return regions


def build(world, ways):
    stations = list(platforms(ways))
    # The 300 m buffer cuts through the outermost 2.2 m of one Cisco Way
    # approach. Extend the clip locally to include both platform faces.
    for s in stations:
        for ring in s['platforms']:
            platform = shp.Polygon(ring)
            assert world.region.intersects(platform)
            world.region = world.region.union(platform.buffer(6))
    lines, crossings = [],[]
    for _,kind,role,path,ids in runs(world,ways):
        p = np.asarray(shp.segmentize(path,STEP).coords).copy()
        if role=='main':
            adjust_platforms(p, kind, stations)
        path = shp.LineString(p)
        d = np.r_[0,np.cumsum(np.linalg.norm(np.diff(p,axis=0),axis=1))]
        regions = spans(kind,ids,ways,p)
        hits = road_hits(world,kind,path,d,regions)
        if kind == 'bart':
            y = curve(BART,p[:,1])
        elif kind == 'vta':
            y = curve(VTA,p[:,0])
        else:
            y = freight(world,p,d)
        for hit in hits:
            at = hit.pop('at')
            if hit['type']=='level':
                # Correct the whole approach by the error at the crossing.
                # The raw grid can drop sharply immediately beside a bridge.
                blend = np.clip(1-np.abs(d-at)/45,0,1)
                shift = hit['roadY'] + .04 - np.interp(at,d,y)
                y = y + shift*blend*blend*(3-2*blend)
            hit['line'] = len(lines)
            crossings.append(hit)
        points = np.round(np.c_[p[:,0],y,p[:,1]],3).tolist()
        lines.append(dict(kind=kind,role=role,points=points,gauge=1.676 if kind=='bart' else 1.435,
                          ways=ids,spans=regions))
    settle(lines, crossings)
    return dict(lines=lines,stations=stations,crossings=crossings)


def settle(lines, crossings):
    """One height variable per shared switch. Pin each level crossing to
    the actual road surface, including the VTA connector between bridges."""
    index, groups, edges = {}, [], []
    for line in lines:
        ids = []
        for x,y,z in line['points']:
            key = (line['kind'],x,z)
            if key not in index:
                index[key] = len(groups)
                groups.append([])
            ids.append(index[key])
            groups[ids[-1]].append(y)
        line['ids'] = np.array(ids)
        if line['kind']=='bart':
            continue
        for a,b,j,k in zip(ids,ids[1:],line['points'],line['points'][1:]):
            edges.append((a,b,math.hypot(j[0]-k[0],j[2]-k[2]),.053 if line['kind']=='vta' else .021))
    fixed = np.zeros(len(groups), dtype=bool)
    y = np.array([sum(g)/len(g) for g in groups])
    for hit in crossings:
        if hit['type']!='level':
            continue
        line = lines[hit['line']]
        d = np.linalg.norm(np.array(line['points'])[:,[0,2]] - [hit['x'],hit['z']],axis=1)
        i = line['ids'][d.argmin()]
        assert min(d)<.1
        y[i] = hit['roadY']+.04
        fixed[i] = True
    m,n,dist,limit = np.array(edges).T
    a,b = m.astype(int),n.astype(int)
    w = 1/dist
    def collect(u,v):
        return np.bincount(a,u,len(y))+np.bincount(b,v,len(y))
    weight = collect(w,w)
    fit = ~fixed & (weight>0)
    orig = y.copy()
    for _ in range(15):
        prior = collect(y[b]*w,y[a]*w)
        y[fit] = .1*orig[fit]+.4*y[fit]+.5*prior[fit]/weight[fit]
    for _ in range(512):
        diff = y[a]-y[b]
        delta = np.sign(diff)*np.maximum(0,np.abs(diff)-dist*limit)
        if np.max(np.abs(delta)) < .0004:
            break
        change = collect(-delta,delta)
        y[fit] += .42*change[fit]
    for line in lines:
        for pt,j in zip(line['points'],line.pop('ids')):
            pt[1] = round(float(y[j]),3)
    for hit in crossings:
        line = shp.LineString([(x,z,h) for x,h,z in lines[hit['line']]['points']])
        point = shp.Point(hit['x'],hit['z'])
        hit['y'] = round(line.interpolate(line.project(point)).z,3)


def station_ids(pbf,world,stations):
    # Unattached station POIs are intentionally absent from the XML way crop.
    import osmium as osm
    filters = [('railway','station'),('railway','halt'),('public_transport','station')]
    for n in osm.FileProcessor(pbf,osm.osm.NODE).with_filter(osm.filter.TagFilter(*filters)):
        if n.tags.get('railway') not in ('station','halt'):
            continue
        x,z = world.project(n.lon,n.lat)
        if not world.region.covers(shp.Point(x,z)):
            continue
        nearest = min(stations,key=lambda s: math.hypot(s['x']-x,s['z']-z))
        assert math.hypot(nearest['x']-x,nearest['z']-z) < 100
        assert 'osmNode' not in nearest
        nearest['osmNode'] = n.id
        nearest['osmName'] = n.tags.get('name')
    assert all('osmNode' in s for s in stations)


def save(data, xml, pbf):
    def digest(path):
        h = sha256()
        with path.open('rb') as f:
            for block in iter(lambda:f.read(2**20),b''):
                h.update(block)
        return h.hexdigest()
    meta = json.loads((ROOT/'data/roads-manifest.json').read_text())
    counts = {}
    for kind in KIND.values():
        lines = [line for line in data['lines'] if line['kind']==kind]
        def length(l):
            return sum(math.hypot(b[0]-a[0],b[2]-a[2]) for a,b in zip(l['points'],l['points'][1:]))
        counts[kind] = dict(ways=sum(len(l['ways']) for l in lines),
                            roles=Counter(l['role'] for l in lines),
                            km=round(sum(length(l) for l in lines)/1000,3),
                            mainKm=round(sum(length(l) for l in lines if l['role']=='main')/1000,3))
    output = json.dumps(data,separators=(',',':'))+'\n'
    manifest = dict(
        source=meta['source'],url=meta['url'],snapshotDate=meta['snapshotDate'],
        attribution=meta['attribution'],license=meta['license'],licenseUrl=meta['license_url'],
        notice=meta['copyright'],pbfSha256=digest(pbf),xmlSha256=digest(xml),
        output='public/data/rail.json',outputSha256=sha256(output.encode()).hexdigest(),
        method='Clip active OSM railway=rail, subway, light_rail ways to the municipal polygon and 300 m buffer, locally extended to include the complete Cisco Way platform approaches. Join contiguous main tracks and BART crossovers, retain UP spur and yard way IDs. Separate PBF station nodes and XML platform outlines. Disused and abandoned alignments omitted.',
        geometry='Local metres in the streets.json projection. Points [x,y,z] with y top-of-rail NAVD88. Stations give platform centroids and dimensions from OSM, rail top, yaw clockwise from north, and plan outlines [x,z]. Spans use inclusive point indices. Crossing type is relative to the road.',
        assumptions='Not a survey. Track offsets are regularized alongside platforms. Vertical curves interpolate 3DEP approaches, retained cuts, aerial guideways and road clearances. Shared turnouts meet at one height and level crossings are set 4 cm above game pavement. BART platforms use mapped footprints, which differ in width from preliminary plans. Service patterns and train movements are illustrative.',
        sources=[
            'https://www.vta.org/projects/bart-sv/phase-i/building-benefits',
            'https://www.vta.org/sites/default/files/documents/3.0_recommended_project_description.pdf',
            'https://www.bart.gov/stations/mlpt',
            'public/data/elevation.manifest.json'],
        counts=counts,crossings=Counter(c['type'] for c in data['crossings']),
        sourceWayIds=sorted(i for l in data['lines'] for i in l['ways']))
    assert manifest['xmlSha256'] == meta['sha256']
    if 'pbfSha256' in meta:
        assert manifest['pbfSha256'] == meta['pbfSha256']
    (OUT/'rail.json').write_text(output)
    (ROOT/'data/rail-manifest.json').write_text(json.dumps(manifest,indent=2,ensure_ascii=False)+'\n')


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, default=ROOT/'data/roads.osm')
    parser.add_argument('--pbf', type=Path, default=ROOT/'data/roads-region.osm.pbf')
    args = parser.parse_args()
    world = World()
    ways = load(args.source,world)
    data = build(world,ways)
    print(Counter((line['kind'],line['role']) for line in data['lines']))
    print('Stations', [(s['kind'], s['name']) for s in data['stations']])
    print('Crossings',Counter(c['type'] for c in data['crossings']))
    station_ids(args.pbf,world,data['stations'])
    save(data,args.source,args.pbf)


if __name__=='__main__':
    main()
