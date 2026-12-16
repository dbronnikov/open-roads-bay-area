"""Build the offline driving directory. Requires Shapely 2.1. Run after bake.
Geocoded inspection points frequently land on the other side of a boulevard.
Use a reviewed address-to-OSM join instead of moving doors to those points.
"""
import json
import math
import re
from collections import defaultdict
from pathlib import Path
from subprocess import check_output
from shapely import LineString, Point, Polygon, STRtree, get_parts


def load(path):
    return json.loads(Path(path).read_text())

raw = load('src/generated/businesses.json')
edits = load('data/directory-edits.json')
review = load('data/mccarthy-edits.json')
edits['updates'].update(review['updates'])
edits['additions'].extend(review['additions'])
lots = {b['osmId']: b for b in load('public/data/lots.json')['buildings'] if not b.get('omitted')}
streets = load('public/data/streets.json')
parking = load('public/data/parking.json')
shapes = {i: Polygon(b.get('plan', b['ring'])).buffer(0) for i,b in lots.items()}
walls = STRtree(list(shapes.values()))
roads = [LineString([streets['points'][i][:2] for i in r['chain']]) for r in streets['profiles']
         if not r.get('freeway') and not r.get('deck')]
streetTree = STRtree(roads)
aisles = [LineString([parking['nodes'][str(i)] for i in pair[:2]]) for pair in parking['edges']]
access = STRtree(aisles + roads)
stall_rows = []
for x,z,a,n in parking['rows']:
    d = (n-1)*parking['pitch']
    stall_rows.append(LineString([(x,z),(x+d*math.cos(a),z+d*math.sin(a))]))
stalls = STRtree(stall_rows)
paved = STRtree([Polygon(p[0],p[1:]) for p in parking['surfaces']])

def xy(p):
    return [round(p.x,2),round(p.y,2)]

def nearest(tree,p):
    line=tree.geometries[tree.nearest(p)]
    return line.interpolate(line.project(p))

def dist(tree,p):
    return tree.geometries[tree.nearest(p)].distance(p)

mall = 158925764
mall_id = 'w58169222'
# The same portals as storefronts.ts. An indoor POI gets a real outdoor
# approach. The nearest portal is an estimate, not an indoor walking route.
doors = [(-1314.77,2176.33),(-1121.05,2441.26),(-952.13,2360.07),
         (-1058.3,2121.19),(-1114,1995.47),(-1291.88,2006.98)]
rows = []
handled = set()
for item in raw['businesses']:
    if item['id'] in review['removals'] or item['id'] in ('n6592211676','n8356250193','n8189454475'):continue
    if item['kind'] in ('fuel','mall') or item['name'].lower().startswith('unknown ') and item['id'] not in edits['updates']:
        continue
    b = {k:v for k,v in item.items() if k in ('id','name','kind','address','x','z','building','center','brand')}
    update = edits['updates'].get(b['id'])
    if update:
        handled.add(b['id'])
        b.update(name=update['name'],kind=update['kind'])
        b.pop('brand',None)
        if 'address' in update:b['address']=update['address']
        if not update['previous'].startswith('Unknown'):
            b['aliases']=update['previous']
    if b.get('building')==mall:
        if b['name'] in ('Solstice Sunglasses','Q','Undercover Fries','TCBY','Pink Paradise','Mrs. Fields'):
            continue
        b['door']=min(range(6),key=lambda i: math.dist((b['x'],b['z']),doors[i]))+1
    if b['name']=='Hashi Market':
        b['aliases']='Marina Grocery Marina Food'
    if b.get('brand')==b['name']:
        del b['brand']
    rows.append(b)
assert not (set(edits['updates'])-handled), set(edits['updates'])-handled
for extra in edits['additions']:
    group = [b for b in rows if b.get('building')==extra['building']]
    if any(b['name'].casefold()==extra['name'].casefold() for b in group):
        continue
    x,z=xy(shapes[extra['building']].representative_point())
    rec=dict(extra,x=x,z=z,approx=True)
    rec.pop('source',None)
    center=next((b['center'] for b in group if 'center' in b),None)
    if center: rec['center']=center
    if 'center' not in rec:
        parent = next((c['id'] for c in raw['centers'] if Polygon(c['ring']).covers(Point(x,z))),None)
        if parent:rec['center']=parent
    rows.append(rec)
for name in edits['mall']:
    if any(b['name'].casefold()==name.casefold() and b.get('building')==mall for b in rows): continue
    key='gm-'+re.sub('[^a-z0-9]+','-',name.lower()).strip('-')
    food=re.search('Kitchen|Dots|Coffee|Cuisine|Onigilly|Potato|Fruits|Taste|Juice',name)
    rows.append(dict(id=key,name=name,kind='restaurant' if food else 'shop',door=4,approx=True,
                     building=mall,center=mall_id,x=doors[3][0],z=doors[3][1]))

by_building = defaultdict(list)
by_center = defaultdict(list)
for b in rows:
    if 'building' in b: by_building[b['building']].append(b)
    if 'center' in b: by_center[b['center']].append(b)
# Reserve space for hand-placed store portals. Other tenants in a shared
# strip can still occupy the next wall or the rest of the same long wall.
reserved = {174702116:(-957,99,19),39157812:(668,2362,21),117455287:(-3209,434,25),
    39042041:(-3402,835,21),39041861:(-2382,776,20),157811628:(-1609,-1335,23),
    315255689:(-2311,-2336,25)}
anchors = {'The Home Depot','Walmart Supercenter','Seafood City','Best Buy','Grocery Outlet',
           'India Metro Hypermarket','Smart & Final','Lion Supermarket','Target','99 Ranch Market'}
# The first block of buildings has bespoke facades. The Landess mall
# contains indoor units. Don't put those shop windows on its outside wall.
special = {157809680,39041328,39041817,39041819,39041820,95777763,158925759,158925764,
           174701538,252246859,157811593,394227414,129081223,129081224,129081225}
# The station renderer supplies a dedicated canopy, store and car wash.
fuel = check_output(['node','--input-type=module','-e',
    "import {fuelBuildings} from './src/stations.ts';console.log(JSON.stringify([...fuelBuildings]))"],text=True)
special.update(json.loads(fuel))
skip = {'school','place_of_worship','kindergarten','childcare','fire_station','police',
        'community_centre','townhall','library','street_vendor','social_facility','water','depot'}
def spans(i):
    geom=shapes[i]
    if geom.geom_type!='Polygon': return
    ring=geom.exterior
    orientation=1 if ring.is_ccw else -1
    for a,b in zip(ring.coords,list(ring.coords)[1:]):
        length=math.dist(a,b)
        if length<3.6: continue
        s,c=orientation*(b[1]-a[1])/length,orientation*(a[0]-b[0])/length
        edge=LineString([a,b])
        if i in reserved:
            x,z,d=reserved[i]
            edge=edge.difference(Point(x,z).buffer(d))
        for run in get_parts(edge):
            if run.length<3.6:continue
            # A sightline to an aisle scores higher than a rear wall.
            p=run.interpolate(.5,normalized=True)
            probe=Point(p.x+s*9,p.y+c*9)
            if walls.query(LineString([(p.x+s*.25,p.y+c*.25),probe]),predicate='intersects').size:continue
            lane=nearest(access,probe)
            u,v=lane.x-p.x,lane.y-p.y
            score=(s*u+c*v)/max(.1,math.hypot(u,v))
            cost=12*(1-score)+.35*min(45,probe.distance(lane))-min(16,run.length)*.47
            if not paved.query(probe,predicate='intersects').size:cost+=3
            yield run,p,s,c,cost,[]

for i,group in by_building.items():
    if i in special or i not in lots or lots[i]['type'] in ('house','detached','residential','apartments'): continue
    edges=list(spans(i))
    if not edges:continue
    for b in sorted(group,key=lambda b: b['kind']!='supermarket'):
        if b['name'] in anchors or b['kind'] in skip or (b.get('approx') and not b['id'].startswith('mc-')):continue
        p=Point(b['x'],b['z'])
        options=[(line.distance(p)+cost+3*len(tags)/line.length,j)
                 for j,(line,mid,s,c,cost,tags) in enumerate(edges)
                 if (len(tags)+1)*3.6<=line.length and (line.distance(p)<38 or len(group)==1)]
        if not options: continue
        _,j=min(options)
        line,mid,s,c,_,tags=edges[j]
        tags.append(((p.x-mid.x)*c-(p.y-mid.y)*s,b))
    for line,mid,s,c,_,tags in edges:
        if not tags: continue
        # Pack adjacent suites in mapped order, preserving gaps on long
        # elevations and bounding each panel by its actual wall endpoints.
        tags.sort(key=lambda t:t[0])
        n=len(tags)
        width=min((line.length-.24)/n, 14 if n>1 else 28)
        last=-line.length*.5+.12-width*.5
        for j,(u,b) in enumerate(tags):
            hi=line.length*.5-.12-width*(n-j-.5)
            t=min(hi,max(last+width,u))
            last=t
            b['front']=[*xy(Point(mid.x+t*c,mid.y-t*s)),round(math.atan2(s,c),5),round(width-.12,2)]

centers=[]
boards=[]
for item in raw['centers']:
    members=by_center[item['id']]
    name=item.get('name')
    if not name or len(members)<2 and not re.search('Square|Plaza|Shopping|Marketplace|Center',name):continue
    if len(members)==1 and name==members[0]['name']:continue
    if not members and item['kind']=='commercial':continue
    rec={k:v for k,v in item.items() if k in ('id','name','x','z','aliases','kind','ring')}
    rec['count']=len(members)
    # Choose an actual cluster of suites to face when visiting a plaza.
    visible=[b for b in members if 'front' in b]
    if visible:
        anchor=max(visible,key=lambda b: sum(math.dist(b['front'][:2],n['front'][:2])<19 for n in visible))
        rec['focus']=anchor['front']
    centers.append(rec)
    if (item['kind']=='commercial' and not re.search('Plaza|Center|Square',name)) or item['id'] in (mall_id,'w26448796','w252248569','w252248586','w1103151626','w557057039'):continue
    # A monument beside an existing driveway. Keep all obstacles off the
    # paved lot, shoulders, stalls and mapped circulation centerlines.
    poly=Polygon(item['ring']).buffer(0)
    if item['kind']=='building': poly=poly.buffer(10)
    candidates=[]
    for j in range(0,int(poly.length),4):
        p=poly.boundary.interpolate(j)
        q=nearest(streetTree,p)
        curb=p.distance(q)
        if not 9.4<curb<75 or dist(walls,p)<3.7 or dist(stalls,p)<5.7:continue
        near=dist(access,p)
        if near<7.5 or near>24:continue
        if paved.query(p.buffer(2.9),predicate='intersects').size:continue
        if any(math.dist(xy(p),s)<18 for s in boards):continue
        if walls.query(LineString([q,p]),predicate='intersects').size:continue
        candidates.append((abs(near-9)*2+abs(curb-14)+.08*p.distance(poly.centroid),p,q))
    if not candidates:continue
    _,p,q=min(candidates,key=lambda e:e[0])
    boards.append(xy(p))
    rec['board']=[*xy(p),round(math.atan2(q.x-p.x,q.y-p.y),5)]
    rank={'supermarket':0,'department_store':1,'electronics':2,'pharmacy':3,'bank':4,'fitness_centre':5,'restaurant':6}
    rec['tenants']=list(dict.fromkeys(b['name'] for b in sorted(members,key=lambda k:(rank.get(k['kind'],7),len(k['name']))) if b['name']!=name))[:4]

counts=dict(places=len(rows),centers=len(centers),facades=sum('front' in b for b in rows),
            buildings=len({b['building'] for b in rows if 'front' in b}),monuments=len(boards),
            tenantUpdates=len(handled),greatMall=sum('door' in b for b in rows))
print(counts)
result=dict(centers=centers,businesses=rows)
Path('public/data/directory.json').write_text(json.dumps(result,ensure_ascii=False,separators=(',',':')))
