"""Find paired pavement markings on approaches to local intersections.

Optional refresh with the same imagery cache and Python environment as roof_colors.py.
Run python3 scripts/stop_evidence.py --cache /path/to/naip. The usual bake reads the
frozen scores, keyed by junction OSM node / adjacent OSM node before densification.
The score measures a pattern match, not the probability of a sign. Low scores can
result from unpainted streets, shadow, faded paint, misalignment or missing imagery.
"""
from argparse import ArgumentParser
from collections import defaultdict
import json
from pathlib import Path

import numpy as np
from numpy.lib.stride_tricks import sliding_window_view
from PIL import Image

from roof_colors import ROOT, acquire, batches, pixel


def aerial(cache):
    # Same 2022 USDA NAIP imagery via California Department of Fish and Wildlife,
    # projection, source raster IDs and request extents as data/roof-colors-manifest.json.
    buildings = json.loads((ROOT / 'src/generated/buildings.json').read_text())['buildings']
    _, requests = acquire(batches(buildings), cache)
    rows = max(top + h for _, _, top, _, h, *_ in requests)
    cols = max(left + w for _, left, _, w, *_ in requests)
    image = np.zeros((rows, cols), dtype=np.uint8)
    for name, left, top, w, h, *_ in requests:
        with Image.open(cache / name) as tile:
            image[top:top+h, left:left+w] = np.asarray(tile.convert('L'))
    return image


def approaches(roads):
    xy = {int(n): np.array(pixel(*pos)) - .5 for n, pos in roads['nodes'].items()}
    edges = defaultdict(dict)
    for way in roads['ways']:
        for a, b in zip(way['nodes'], way['nodes'][1:]):
            edges[a][b] = edges[b][a] = way['tags']
    for j, arms in edges.items():
        if len(arms) < 3:
            continue
        for a, tags in arms.items():
            if (tags['highway'] not in {'residential', 'tertiary', 'unclassified', 'service'}
                    or tags.get('oneway') in {'1', 'yes', '-1'} or tags.get('junction') == 'roundabout'):
                continue
            # Fit heading at ~12 m. Tiny way fragments often mark crosswalks;
            # looking past them helps account for curved or offset approaches.
            prev, node = j, a
            while len(edges[node]) == 2 and np.linalg.norm(xy[node] - xy[j]) < 20:
                nxt = next(k for k in edges[node] if k != prev)
                prev, node = node, nxt
            axis = xy[node] - xy[j]
            length = np.linalg.norm(axis)
            if length > 0:
                yield f'{j}/{a}', xy[j], axis / length


def sample(image, p, axis):
    # Orient each 0.6 m grid back along the incoming lane from its junction.
    right = np.array([axis[1], -axis[0]])
    pos = p + np.arange(45)[:, None, None]*axis + np.arange(-5, 12)[None, :, None]*right
    x, y = np.moveaxis(pos, -1, 0)
    i, k = x.astype(int), y.astype(int)
    if i.min() < 0 or k.min() < 0 or i.max()+1 >= image.shape[1] or k.max()+1 >= image.shape[0]:
        return None
    u, v = x-i, y-k
    return ((1-u)*((1-v)*image[k,i] + v*image[k+1,i])
            + u*((1-v)*image[k,i+1] + v*image[k+1,i+1]))


def evidence(patches):
    # A painted STOP legend blurs into an approximately 4 x 4 pixel patch.
    # This test cannot read letters. Look for the expected footprint at 8-24 m
    # setback, allowing a few metres of road width and registration variation.
    strips = np.array(patches, np.float32)
    box = sliding_window_view(strips, (9, 9), axis=(1, 2))[:, 10:36]
    template = np.outer([0,.01,.35,.91,1,.91,.35,.01,0],
                        [0,.01,.47,.96,1,.96,.47,.01,0]).astype(np.float32)
    template -= template.mean()
    contrast = np.einsum('...ij,ij->...', box, template) / np.sum(template**2)
    correlation = contrast * np.sqrt(np.mean(template**2) / (box.var(axis=(-1,-2)) + 3))
    # Suppress noise, very bright car roofs and pavement occluded by vehicles.
    peak = box.mean(axis=(-1,-2)) + .8*contrast
    strength = (np.clip((contrast-3)/10, 0, 1) * np.clip((60-contrast)/15, 0, 1)
                * np.clip((230-peak)/25, 0, 1))
    # Test for a separate transverse bar 6-9 pixels ahead of the legend,
    # including oblique bars. Require contrast relative to both flanks.
    strips7 = sliding_window_view(strips, (13, 7), axis=(1, 2))[:, :26, 1:10]
    line = np.zeros_like(contrast)
    col = np.arange(7)
    for slope in (-.5, 0, .5):
        row = np.arange(5, 9)[:, None] + np.rint((col-3)*slope).astype(int)
        rise = strips7[..., row, col] - .5*(strips7[..., row-2, col] + strips7[..., row+2, col])
        line = np.maximum(line, np.clip(rise, 0, 20).mean(axis=-1).max(axis=-1))
    valid = ((box.min(axis=(-1,-2)) > 0) & (strips7.min(axis=(-1,-2)) > 0))
    score = np.clip(correlation, 0, 1) * strength * (.5 + .5*np.minimum(line/12, 1))
    return np.where(valid, score, -1).max(axis=(1, 2))


def main():
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('--cache', type=Path, required=True)
    cache = parser.parse_args().cache
    cache.mkdir(parents=True, exist_ok=True)
    image = aerial(cache)
    roads = json.loads((ROOT / 'src/generated/roads.json').read_text())
    strips = {}
    for key, point, axis in approaches(roads):
        patch = sample(image, point, axis)
        if patch is not None:
            strips[key] = patch
    result = {}
    keys = list(strips)
    for i in range(0, len(keys), 100):
        group = keys[i:i+100]
        for key, score in zip(group, evidence([strips[k] for k in group])):
            if score >= 0:
                result[key] = round(float(score), 3)
    out = ROOT / 'src/generated/stop-evidence.json'
    out.write_text(json.dumps(result, sort_keys=True, separators=(',', ':')) + '\n')
    print(f'Sampled {len(result)} local approaches, {sum(s >= .75 for s in result.values())} strong matches')


if __name__ == '__main__':
    main()
