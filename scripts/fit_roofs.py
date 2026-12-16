#!/usr/bin/env python3
# /// script
# requires-python = ">=3.10"
# dependencies = ["numpy==2.2.6", "shapely==2.1.2"]
# ///
"""Fit low-poly roofs from NOAA building returns and OSM outlines.

After scripts/lidar.py, run uv run scripts/fit_roofs.py --cache /same/cache.
Requires NumPy 2.x and Shapely 2.1 (GEOS >= 3.10). No network access.
"""

from argparse import ArgumentParser
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
from hashlib import sha256
import json
import math
from pathlib import Path

import numpy as np
import shapely as shp

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT/'src/generated/roof-shapes.json'
MANIFEST = ROOT/'data/roof-shapes-manifest.json'


def frame(ring):
    """One shared orthogonal frame, insensitive to small OSM wall offsets."""
    v = np.roll(ring, -1, axis=0) - ring
    t = 4 * np.arctan2(v[:, 1], v[:, 0])
    weights = np.hypot(*v.T)
    a = np.arctan2(weights @ np.sin(t), weights @ np.cos(t)) / 4
    c, s = np.cos(a), np.sin(a)
    return np.array([[c, -s], [s, c]])


# Candidate slopes in the footprint frame. Each vote estimates the vertical
# intercept of a plane. Modes capture the roof, outliers such as flues and
# partial wall returns generally contribute very little to any one mode.
slope = np.r_[np.arange(-.65, .01, .05), np.arange(.05, .66, .05)]
zero = np.zeros_like(slope)
DIRECTIONS = np.r_[np.c_[slope, zero], np.c_[zero, slope]]


def planes(uv, h):
    # Peel one plane at a time, refitting to its supporting returns.
    minimum = max(12, round(len(h)*.045))
    active = np.arange(len(h))
    estimates = []
    intercepts = h - DIRECTIONS @ uv.T
    lo = intercepts.min()
    bins = np.rint((intercepts - lo) / .085).astype(np.int32)
    width = int(bins.max()) + 4
    bins += (np.arange(len(bins), dtype=np.int32) * width + 1)[:, None]
    for _ in range(7):
        if len(active) < minimum:
            break
        count = np.bincount(bins[:, active].ravel(), minlength=len(bins)*width)
        scores = count[:-2] + 2*count[1:-1] + count[2:]
        mode = np.argmax(scores) + 1
        row, col = divmod(mode, width)
        axis = 0 if row < len(slope) else 1
        pitch = DIRECTIONS[row, axis]
        intercept = lo + (col-1)*.085
        x = uv[active, axis]
        y = h[active]
        for _ in range(3):
            ok = np.abs(y - x*pitch - intercept) < .14
            if ok.sum() < minimum:
                break
            a, b = x[ok], y[ok]
            z = a - a.mean()
            gradient = z @ b / max(z @ z, 1e-5)
            if abs(gradient - pitch) <= .07:
                pitch = gradient
            intercept = (b - a*pitch).mean()
        if ok.sum() < minimum:
            break
        if abs(pitch) < .035:
            pitch, intercept = 0., np.median(y[ok])
        coeff = np.array([0., 0., intercept])
        coeff[axis] = pitch
        estimates.append(coeff)
        active = active[np.abs(y - x*pitch - intercept) > .16]
    return np.asarray(estimates)


def split(uv, h, sensitive):
    """Detect abrupt height steps, e.g. a low garage against a second story.
    Compare nearby occupied 60 cm cells along each principal direction.
    Consistent steps cross many rows of samples at around the same station.
    """
    if np.ptp(h) < 0.9 or len(h) < 120:
        return None
    lo = uv.min(axis=0)
    keys = ((uv - lo) / .6).astype(np.int32)
    shape = tuple(keys.max(axis=0)+1)
    grid = np.full(shape, -np.inf)
    np.maximum.at(grid, tuple(keys.T), h)
    best = max(2, .08 * min(shape)) if sensitive else max(3, .15 * min(shape))
    threshold = .37 if sensitive else .46
    candidate = None
    for axis in (0, 1):
        q = grid if axis == 0 else grid.T
        a, b = q[:-1], q[1:]
        valid = np.isfinite(a) & np.isfinite(b)
        delta = np.subtract(a, b, out=np.zeros_like(a), where=valid)
        step = (delta > threshold).sum(axis=1) - (delta < -threshold).sum(axis=1)
        for sign in (-1, 1):
            votes = step*sign
            support = votes[1:-1] + .7*(votes[:-2]+votes[2:])
            if not len(support) or support.max() <= best:
                continue
            i = int(support.argmax()) + 1
            votes = np.maximum(votes[i-1:i+2], 0)
            cut = lo[axis] + .6*(i + 1 + (votes[2]-votes[0])/votes.sum())
            left = uv[:, axis] < cut
            if min(left.sum(), len(h)-left.sum()) < max(60, .06*len(h)):
                continue
            if min(cut-lo[axis], uv[:, axis].max()-cut) < 2.1:
                continue
            best = support.max()
            candidate = axis, cut
    return candidate


def choose(uv, h):
    """Combine coherent planes into pitched caps and their intersections.
    Taking minima forms hips and gables. Taking maxima joins crossing ridges.
    A small penalty suppresses faces supported by just a few stray returns.
    """
    flat = np.array([0., 0., np.median(h)])
    if np.percentile(h, 90) - np.percentile(h, 10) < .23:
        return [flat], [(False, (0,))]
    p = planes(uv, h)
    if not len(p):
        return [flat], [(False, (0,))]
    heights = p[:, :2] @ uv.T + p[:, 2, None]
    choices = [((i,), row) for i,row in enumerate(heights)]
    for i, row in enumerate(p):
        for j in range(i):
            if row[:2] @ p[j, :2] < -.006:
                choices.append(((j, i), np.minimum(heights[i], heights[j])))
    # Include a four-way hip candidate as it can be a better starting point
    # than either ridge alone.
    gables = choices[len(p):]
    for a,y in gables:
        for b,z in gables:
            if a[0] > b[0] and not (p[a[0],:2] @ p[b[0],:2]):
                choices.append((a+b, np.minimum(y,z)))
    def loss(y):
        return np.mean(np.minimum(np.abs(y-h), .85))
    penalty = .015
    best = min(choices, key=lambda c:loss(c[1])+len(c[0])*penalty)
    cost = loss(best[1]) + penalty*len(best[0])
    expr = [(False, best[0])]
    used = set(best[0])
    y = best[1]
    for _ in range(4):
        replacement = None
        # A transverse gable may end at the main ridge. Reuse a primary
        # plane to clip its far side instead of creating a second gable.
        clipping = [(cap+(i,), np.minimum(z, heights[i])) for cap,z in gables
                    for i in sorted(used) if i not in cap]
        for cap,z in choices + clipping:
            for outer in (False,True):
                new = np.maximum(y,z) if outer else np.minimum(y,z)
                score = loss(new) + penalty*len(used.union(cap))
                if score < cost - .0001:
                    cost = score
                    replacement = (outer, cap, new)
        if not replacement:
            break
        outer, cap, y = replacement
        used.update(cap)
        expr.append((outer, cap))
    # Intersecting gables can individually be worse than a flat estimate,
    # so compare with that estimate only after fitting both directions.
    if loss(flat[-1]) + penalty < cost:
        return [flat], [(False, (0,))]
    return p, expr


def fit(uv, h, sensitive=False, depth=0):
    step = split(uv,h,sensitive) if depth < 3 else None
    if step:
        axis, cut = step
        k = uv[:,axis] < cut
        return (axis, cut, fit(uv[k],h[k],sensitive,depth+1), fit(uv[~k],h[~k],sensitive,depth+1))
    return choose(uv,h)


def evaluate(model, uv):
    if len(model) == 4:
        axis, cut, left, right = model
        k = uv[:,axis] < cut
        out = np.empty((len(uv),3))
        for m,mask in [(left,k),(right,~k)]:
            if mask.any():
                out[mask] = evaluate(m,uv[mask])
        return out
    p, expr = model
    p = np.asarray(p)
    heights = p[:, :2] @ uv.T + p[:, 2, None]
    col = np.arange(len(uv))
    y = None
    for outer,cap in expr:
        a = np.array(cap)
        i = a[heights[a].argmin(axis=0)]
        z = heights[i,col]
        if y is None:
            idx, y = i, z
        else:
            changed = (z > y) if outer else (z < y)
            y[changed] = z[changed]
            idx[changed] = i[changed]
    return p[idx]


def cuts(model, extent):
    """Lines containing all possible ridges, valleys and wall steps."""
    if len(model) == 4:
        axis, cut, left, right = model
        line = np.array([[cut, -extent], [cut, extent]])
        yield line if axis == 0 else line[:,::-1]
        yield from cuts(left, extent)
        yield from cuts(right, extent)
        return
    p, expr = model
    active = sorted(set(i for _, cap in expr for i in cap))
    for idx, i in enumerate(active):
        for j in active[:idx]:
            u,v,c = p[i] - p[j]
            length = np.hypot(u,v)
            if length < 1e-6 or abs(c) >= length*extent:
                continue
            center = (-c / length**2) * np.array([u,v])
            delta = (extent / length) * np.array([-v,u])
            yield np.array([center-delta, center+delta])


def faces(model, outline):
    """Imprint breaklines on the original ring and dissolve inactive lines."""
    extent = np.max(np.hypot(*np.asarray(outline.exterior.coords).T)) + 2
    lines = list(cuts(model, extent))
    if not lines:
        return [outline]
    network = shp.node(shp.MultiLineString([outline.exterior.coords] + lines))
    cells = shp.get_parts(shp.polygonize(shp.get_parts(network)))
    centers = shp.point_on_surface(cells)
    inside = shp.contains(outline,centers)
    labels = evaluate(model, shp.get_coordinates(centers[inside]))
    # Keep degree-three junctions while removing redundant points along
    # planar runs. This avoids t-junctions between neighboring triangles.
    edges = {}
    for cell, plane in zip(cells[inside], labels):
        label = tuple(plane)
        for contour in [cell.exterior, *cell.interiors]:
            prev, *rest = contour.coords
            for cur in rest:
                key = (prev, cur) if prev < cur else (cur, prev)
                if edges.get(key) == label:
                    del edges[key]
                else:
                    edges[key] = label
                prev = cur
    network = shp.line_merge(shp.MultiLineString(list(edges)))
    network = shp.simplify(network, .015)
    return shp.get_parts(shp.polygonize(shp.get_parts(network)))


class InvalidMesh(Exception):
    pass


def close_steps(triangles, seams, verts, candidates, origin):
    """Join neighboring patches along shared horizontal projections.

    At a T junction, split the tall vertical edge at every intervening
    elevation. If two slopes cross along a step, end both step faces at
    one shared point so the wall cannot fold back over itself.
    """
    splits, walls = {}, []

    def wall(opposite, a, b):
        if a == b:
            return
        u, v = verts[a][2], verts[b][2]
        crossings = [k for k in candidates[verts[a][:2]] if min(u,v)<verts[k][2]<max(u,v)]
        for k in sorted(crossings, key=lambda i:verts[i][2], reverse=u>v) + [b]:
            walls.append((opposite,a,k))
            a = k

    for i,j,k,l in seams:
        dy = verts[i][2] - verts[l][2]
        dz = verts[j][2] - verts[k][2]
        if dy*dz < 0:
            t = dy/(dy-dz)
            point = np.array(verts[i])*(1-t) + np.array(verts[j])*t
            point[:2] = np.rint((point[:2]-origin)*50)/50 + origin
            m = len(verts)
            verts.append(tuple(point.round(2)))
            splits[(i,j)] = splits[(k,l)] = m
            wall(m,i,l)
            wall(m,k,j)
        else:
            wall(j,i,l)
            wall(l,k,j)

    if splits:
        out = []
        while triangles:
            a,b,c = triangles.pop()
            for _ in range(3):
                if (a,b) in splits:
                    m = splits.pop((a,b))
                    triangles.extend([(a,m,c), (m,b,c)])
                    break
                a,b,c = b,c,a
            else:
                out.append((a,b,c))
        triangles = out
    return triangles + walls


def mesh(model, outline, org, rot, floor, ceil):
    cells = faces(model, outline)
    if not len(cells):
        raise InvalidMesh('empty')
    labels = evaluate(model,shp.get_coordinates(shp.point_on_surface(cells)))
    verts, candidates, triangles, edges, seams = [], defaultdict(list), [], {}, []
    # Match the bake's signed X/Z offsets in 2 cm increments. Snap before
    # deduplicating vertices and resolving triangle winding.
    origin = (np.array(outline.exterior.coords[0]) @ rot.T + org).round(2)
    for cell, plane in zip(cells,labels):
        t = shp.get_coordinates(shp.constrained_delaunay_triangles(cell))
        if not len(t):
            continue
        xy = np.rint((t @ rot.T + org - origin) * 50) / 50
        xy = (xy + origin).round(2)
        y = np.clip(t @ plane[:2] + plane[2], floor, ceil).round(2)
        indices = []
        for point, height in zip(map(tuple,xy), y):
            i = next((k for k in candidates[point] if abs(verts[k][2]-height)<.05), None)
            if i is None:
                i = len(verts)
                candidates[point].append(i)
                verts.append((*point, height))
            indices.append(i)
        for a,b,c,_ in np.array(indices).reshape(-1,4):
            p,q,r = verts[a],verts[b],verts[c]
            area = (q[0]-p[0])*(r[1]-p[1]) - (q[1]-p[1])*(r[0]-p[0])
            if abs(area) < 1e-6:
                continue
            if area > 0:
                b,c = c,b
            triangles.append((a,b,c))
            for i,j in ((a,b),(b,c),(c,a)):
                u,v = verts[i][:2],verts[j][:2]
                opposite = edges.pop((v,u), None)
                if opposite is None:
                    edges[(u,v)] = (i,j)
                else:
                    # A height step needs its own vertical faces between
                    # the two roof fields. The shared edge runs in reverse.
                    k,l = opposite
                    if i != l or j != k:
                        seams.append((i,j,k,l))
    if seams:
        triangles = close_steps(triangles,seams,verts,candidates,origin)
    # Upward triangles imply clockwise X/Z. Reverse their exposed edges to
    # walk the perimeter in positive X/Z area order for the wall renderer.
    boundary = {v:(j,i) for (u,v),(i,j) in edges.items()}
    if len(boundary) != len(edges) or len(edges)<3:
        raise InvalidMesh('branched')
    start = min(boundary)
    current, perimeter = start, []
    while current in boundary:
        i,j = boundary.pop(current)
        if not perimeter or i != perimeter[-1]:
            perimeter.append(i)
        perimeter.append(j)
        current = verts[j][:2]
    if boundary or current != start:
        raise InvalidMesh('open')
    if perimeter[0] == perimeter[-1]:
        perimeter.pop()
    order = list(dict.fromkeys(perimeter + [i for t in triangles for i in t]))
    if len(set(perimeter)) != len(perimeter):
        raise InvalidMesh('repeated')
    inv = {v:i for i,v in enumerate(order)}
    xyz = np.array([verts[i] for i in order])
    area = shp.Polygon(xyz[:len(perimeter), :2]).area
    if abs(area - outline.area) > max(.25,.005*outline.area):
        raise InvalidMesh('area')
    return [len(perimeter),xyz.ravel().tolist(),[inv[i] for tri in triangles for i in tri]]


def measure(result, samples, area):
    """Check the serialized triangles against actual interior returns.
    Vertical step faces have no horizontal area. Rays ignore those faces.
    These are in-sample fitting residuals, not absolute survey accuracy.
    """
    n, coords, faces = result
    vertices = np.array(coords).reshape(-1, 3)
    triangles = vertices[np.array(faces).reshape(-1, 3)]
    ring = shp.Polygon(vertices[:n,:2])
    if not ring.is_valid or not ring.exterior.is_ccw:
        raise InvalidMesh('perimeter')
    if len(triangles) > 96:
        raise InvalidMesh('complexity')
    # After closing the roof's perimeter all triangle edges must pair up.
    # Include vertical triangles so a missed joint at a step is caught.
    edges = Counter()
    for i, j, k in zip(faces[::3], faces[1::3], faces[2::3]):
        edges[(i, j)] += 1
        edges[(j, k)] += 1
        edges[(k, i)] += 1
    for i in range(n):
        edges[(i, (i + 1) % n)] += 1
    if any(count != edges[(j, i)] for (i, j), count in edges.items()):
        raise InvalidMesh('unpaired')
    # Rows inside the footprint should project onto the model. Screen
    # for slivers or cracks after quantizing to the game's storage grid.
    x, z, height = samples.T
    pred = np.full(len(x), np.nan)
    area_sum = 0.
    for a,b,c in triangles:
        dx,dz,dh = b-a
        ex,ez,eh = c-a
        den = dx*ez - dz*ex
        if abs(den)<1e-6:
            if abs(dz*eh-dh*ez)+abs(dx*eh-dh*ex)<1e-6:
                raise InvalidMesh('collapsed')
            continue
        if den>0:
            raise InvalidMesh('inverted')
        area_sum += -.5*den
        u = ((x-a[0])*ez - (z-a[1])*ex)/den
        v = ((z-a[1])*dx - (x-a[0])*dz)/den
        keep = (u>=-1e-8) & (v>=-1e-8) & (u+v<=1.00000001)
        pred[keep] = a[2] + dh*u[keep] + eh*v[keep]
    if abs(area_sum-area)>max(.25,area*.005) or np.isnan(pred).mean()>.01:
        raise InvalidMesh('coverage')
    return np.nanpercentile(np.abs(height-pred), [50,80,90])


def run_one(job):
    path, xy, stats = job
    ground, low, median, high, top, fraction, count, _ = stats
    if fraction<.6 or count<28:
        return 'sparse'
    if not (2.1 <= top-ground <= 70 and median-ground>=2 and high-ground>=1.9):
        return 'height'
    org = xy.mean(axis=0)
    rot = frame(xy)
    outline = shp.Polygon((xy-org) @ rot)
    if outline.area<8 or outline.area>10000 or len(xy)>80 or not outline.is_valid:
        return 'outline'
    a = np.load(path).astype('f8')
    uv, h = (a[:,:2]-org) @ rot, a[:,2]
    inside = shp.contains_xy(outline,*uv.T)
    usable = (h >= max(low-1,ground+1.6)) & (h <= top+.3)
    if usable.sum()<25 or inside.sum()<25:
        return 'sparse'
    # Retry difficult roofs with an inset to exclude neighboring buildings,
    # then with a more sensitive test for partial steps. Always evaluate on
    # the original in-footprint returns, with no height or outlier filtering.
    reason = 'residual'
    for mode in ('full', 'inset', 'partial'):
        mask = usable
        if mode == 'inset':
            mask = usable & shp.contains_xy(outline.buffer(-.35), *uv.T)
            if mask.sum() < 25:
                continue
        # Cap the voting workload for industrial and institutional footprints.
        stride = math.ceil(mask.sum()/3500)
        model = fit(uv[mask][::stride], h[mask][::stride], mode == 'partial')
        try:
            result = mesh(model, outline, org, rot, max(low-.7,ground+1.85), top+.18)
            metrics = measure(result, a[inside], outline.area)
        except InvalidMesh as exc:
            reason = str(exc)
            continue
        except shp.errors.GEOSException:
            reason = 'geometry'
            continue
        if metrics[0] <= .26 and metrics[1] <= .68:
            return result, metrics.tolist(), int(inside.sum())
        reason = 'residual'
    return reason


def project():
    raw = ROOT/'src/generated'
    lon, lat = json.loads((raw/'roads.json').read_text())['origin']
    k = 1 - .00669437999014 * math.sin(math.radians(lat))**2
    mx = math.radians(6378137)*math.cos(math.radians(lat))/k**.5
    mz = math.radians(6378137)*(1-.00669437999014)/k**1.5
    for lot in json.loads((raw/'buildings.json').read_text())['buildings']:
        ring = (np.asarray(lot['ring']) - [lon,lat]) * [mx,-mz]
        yield str(lot['osmId']), np.floor(ring*100+.5)/100


def digest(path):
    return sha256(path.read_bytes()).hexdigest()


def main():
    args = ArgumentParser(description=__doc__)
    args.add_argument('--cache', type=Path, required=True, help='Working directory used by scripts/lidar.py')
    args.add_argument('--jobs', type=int, choices=range(1,9), default=5)
    cfg = args.parse_args()
    source = ROOT/'src/generated/lidar.json'
    rows = json.loads(source.read_text())['buildings']
    jobs = {k:(cfg.cache/f'roofs/{k}.npy', xy, rows[k]) for k,xy in project() if k in rows}
    if not jobs or len(jobs)!=len(rows):
        args.error('The building and lidar layers are out of sync')
    shapes, errors = {}, []
    excluded = Counter()
    n_samples = 0
    with ProcessPoolExecutor(cfg.jobs) as pool:
        for i,(key, row) in enumerate(zip(jobs,pool.map(run_one,jobs.values(),chunksize=30)),1):
            if isinstance(row,str):
                excluded[row]+=1
            else:
                shapes[key], residuals, count = row
                n_samples += count
                errors.append(residuals)
            if i%2000==0:
                print(f'Processed {i}/{len(jobs)} outlines, accepted {len(shapes)} roofs', flush=True)
    if not shapes:
        args.error('No usable roof models')
    triangles = [len(values[2])//3 for values in shapes.values()]
    med, p80, p90 = np.median(errors,axis=0).round(4)
    OUTPUT.write_text(json.dumps({'buildings':shapes},separators=(',',':'),allow_nan=False)+'\n')
    metadata = {
        'description':'Polygonal roofs fitted to class 6 lidar returns inside and near OSM building exteriors.',
        'sources':['data/lidar-manifest.json','data/buildings.manifest.json'],
        'credit':'NOAA Digital Coast, USGS 3DEP Santa Clara County 2020. Building outlines © OpenStreetMap contributors.',
        'license':'Building-linked data licensed under ODbL 1.0 https://opendatacommons.org/licenses/odbl/1-0/',
        'notice':'https://www.openstreetmap.org/copyright',
        'importer':'scripts/fit_roofs.py',
        'output':'src/generated/roof-shapes.json',
        'outputSha256':digest(OUTPUT),
        'lidarSummarySha256':digest(source),
        'footprintsSha256':digest(ROOT/'src/generated/buildings.json'),
        'projection':'Game-local easting X and southing Z at 2 cm offsets relative to the first footprint vertex. Y absolute NAVD88 elevation rounded to 1 cm. All coordinates stored in metres.',
        'format':'buildings[osmId] = [exterior count, flat X Z Y vertices, flat triangle indices]. Exterior vertices first in positive X/Z area order. Vertical wall steps use two elevations at one X/Z. All nonvertical roof faces point upward.',
        'method':[
            'Align axes to the length-weighted orthogonal directions of the footprint. Find steps in adjacent 60 cm cells.',
            'Vote for planar slopes and intercepts on each section, refit inliers, and combine planes where they match the observed points, penalizing extra faces.',
            'Clip the inferred gables and hips to the footprint. Triangulate planar faces, add vertical step triangles, and compare the final mesh against retained interior returns.',
            'Retry weak fits with a 35 cm inset or a lower step threshold, preserving the same validation sample and acceptance limits.',
        ],
        'selection':'Coverage at least 60%, 28 interior returns, robust height 2.1 to 70 m and valid outlines 8 to 10,000 square metres up to 80 corners. Maximum 96 triangles. Within each accepted footprint median absolute residual at most 0.26 m, 80th percentile at most 0.68 m.',
        'limitations':'Simplified geometry. Roof edges follow OSM walls. Overhangs, dormers, chimneys, irregular slopes or small rooftop objects may be missing. Residuals compare to the fitting samples, not independent survey checks.',
        'summaries':len(rows), 'fitted':len(shapes), 'excluded':dict(sorted(excluded.items())),
        'triangles':{'total':sum(triangles),'median':float(np.median(triangles)),'maximum':max(triangles)},
        'interiorReturnsTestedOnAcceptedRoofs':n_samples,
        'medianAcrossFittedBuildingsOfAbsoluteResidualsM':{'p50':med,'p80':p80,'p90':p90},
    }
    MANIFEST.write_text(json.dumps(metadata,ensure_ascii=False,indent=2)+'\n')
    print(f'Accepted {len(shapes)}/{len(rows)} roof shapes, median fit residual {med:.3f} m')


if __name__ == '__main__':
    main()
