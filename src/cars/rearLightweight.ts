import * as T from 'three'
import { symmetric, type Trim } from './rearBase'

export function hondaRear(t: Trim): [number, number] {
  const { panel, line, lens, optic, pair, well, panelGap, valance, pipes, tail, red, black, chrome, white } = t
  // AP2 clear cover, separate reversing and turn-signal cups and a
  // multi-LED stop lamp. Only the outer red optic uses the brake material.
  pair(() => {
    lens([
      [.446,.074],[.457,.059],[.485,.052],[.706,.04],[.829,.038],[.929,.048],[.966,.071],
      [.966,.171],[.938,.208],[.884,.224],[.801,.231],[.516,.236],[.486,.222],[.463,.177],
    ], t.smoked)
    panel([[.458,.077],[.489,.064],[.773,.05],[.922,.06],[.951,.079],[.948,.178],
      [.887,.21],[.818,.217],[.518,.225],[.482,.196]], t.graphite, .016)
    for (const [x,y,r] of [[.519,.149,.042],[.642,.138,.059]]) {
      t.disk(x,y,r+.006,black,.018)
      t.disk(x,y,r,t.graphite,.02)
      t.ring(x,y,r-.003,chrome,.004,.022)
      t.ring(x,y,r*.73,chrome,.002,.023)
      t.disk(x,y,r*.52,chrome,.024)
      if (x>.6) t.disk(x,y,.018,new T.MeshBasicMaterial({color:'#ed9237'}),.026)
      else t.disk(x,y,.016,white,.026)
    }
    optic(.808,.135,.085)
    t.ring(.808,.135,.083,t.red,.004,.026)
    t.ring(.808,.135,.031,tail,.005,.03)
    panel([[.917,.076],[.958,.082],[.951,.165],[.926,.18],[.91,.173]],red,.023)
    for(const v of [.098,.126]) line([[.925,v],[.948,v]],.005,t.glint,.027)
    line([[.472,.067],[.629,.054],[.803,.047],[.926,.056]],.003,white,.021)
    line([[.464,.045],[.444,.069],[.471,.222],[.506,.247],[.782,.246],[.966,.25]])
  })
  panelGap([[0.319, 0.257], [0.392, 0.249], [0.474, 0.231]])
  // Chrome H on a dark rounded shield.
  const crest = symmetric([[0.038, 0.111], [0.047, 0.119], [0.042, 0.166], [0.036, 0.172]])
  panel(crest, black, 0.015)
  line([...crest, crest[0]], 0.0045, chrome, 0.019)
  pair(() =>
    line([[0.025, 0.113], [0.018, 0.142], [0.022, 0.17]], 0.005, chrome, 0.019),
  )
  line([[-0.018, 0.141], [0.018, 0.141]], 0.005, chrome, 0.019)
  well(0.399, 0.335, false)
  valance(.875,.109,[.323])
  for (const s of [-1, 1]) pipes(s*.686,1,.051,1.37)
  return [.808,.135]
}

export function scionRear(t: Trim): [number, number] {
  const { panel, line, lens, optic, pair, well, valance, pipes, badge, ring, disk, h, red, black, chrome, white } = t
  pair(() => {
    // Clear wing-shaped housing around the red optic and inner prism.
    lens(
      [
        [0.376, 0.118], [0.389, 0.099], [0.514, 0.073], [0.65, 0.042], [0.826, 0.052], [0.966, 0.088],
        [0.954, 0.17], [0.847, 0.21], [0.73, 0.234], [0.639, 0.242], [0.591, 0.229], [0.541, 0.208],
        [0.438, 0.195], [0.395, 0.178],
      ],
      chrome,
    )
    panel(
      [
        [0.405, 0.123], [0.614, 0.065], [0.807, 0.072], [0.942, 0.097], [0.921, 0.152], [0.78, 0.198],
        [0.61, 0.204], [0.459, 0.178],
      ],
      t.smoked,
      0.016,
    )
    panel([[0.421, 0.122], [0.558, 0.096], [0.538, 0.171], [0.43, 0.16]], white, 0.019)
    line([[0.468, 0.124], [0.553, 0.111]], 0.005, chrome, 0.021)
    // Clear FR-S bowl with a single ruby annulus and small individual emitters.
    optic(.672,.144,.091)
    ring(.672,.144,.092,chrome,.004,.023)
    ring(.672,.144,.038,t.tail,.005,.031)
    disk(.672,.144,.021,red,.032)
    for (const y of [.125,.139,.153])
      line([[.442,y],[.522,y-.012]],.002,t.smoked,.023)
    line([[0.745, 0.082], [0.814, 0.09], [0.933, 0.107]], 0.008, red, 0.021)
    line([[0.757, 0.099], [0.845, 0.109], [0.92, 0.119]], 0.004, t.tail, 0.021)
    line([[0.585, 0.072], [0.526, 0.023]], 0.0038, black, 0.006)
    line([[0.558, 0.214], [0.548, 0.297], [0.52, 0.344], [0.475, 0.364], [0.304, 0.377], [0.0, 0.38]])
    line([[0.561, 0.207], [0.641, 0.244], [0.713, 0.245], [0.923, 0.21]])
  })
  disk(0, 0.096, 0.059, black, 0.01, 0.037)
  ring(0, 0.096, 0.054, chrome, 0.005, 0.017, 0.032)
  line([[-0.034, 0.126], [0.034, 0.067]], 0.004, chrome, 0.012)
  badge('SCION', 0, 0.096, 0.091, 0.026, false)
  badge('FR-S', 0.406, 0.3, 0.121, 0.049)
  well(0.25, 0.327)
  valance(0.879, 0.206, [0.271, 0.431])
  const lamp = symmetric([[0.171, h - 0.131], [0.147, h - 0.071], [0.065, h - 0.064], [0.02, h - 0.023]])
  panel(lamp, black, 0.017)
  pair(() =>
    panel([[0.061, h - 0.118], [0.148, h - 0.118], [0.134, h - 0.082], [0.061, h - 0.08]], white, 0.021),
  )
  panel(
    symmetric([[0.055, h - 0.115], [0.044, h - 0.073], [0.013, h - 0.041]]),
    red,
    0.023,
  )
  for (const s of [-1, 1]) pipes(s * 0.671, 1, 0.062)
  return [0.672, 0.144]
}

export function mazdaRear(t: Trim): [number, number] {
  const { panel, line, lens, pair, well, panelGap, valance, pipes, badge, ring, disk, black, chrome } = t
  pair(() => {
    lens(
      [
        [0.476, 0.13], [0.491, 0.094], [0.536, 0.064], [0.591, 0.05], [0.645, 0.056], [0.704, 0.079],
        [0.787, 0.08], [0.968, 0.047], [0.94, 0.112], [0.879, 0.144], [0.736, 0.18], [0.657, 0.226],
        [0.6, 0.236], [0.543, 0.22], [0.499, 0.194],
      ],
      t.deep,
    )
    panel(
      [[0.685, 0.104], [0.818, 0.091], [0.942, 0.067], [0.901, 0.108], [0.812, 0.127], [0.714, 0.142]],
      chrome,
      0.017,
    )
    line([[0.715, 0.158], [0.822, 0.135], [0.916, 0.107]], 0.005, t.tail, 0.021)
    // Narrow ND wing tapering out of the ring, with the clear centre
    // inset behind a dark reveal and a thin polished rim.
    disk(.606,.144,.088,black,.018)
    ring(.606,.144,.076,t.red,.011,.021)
    ring(.606,.144,.064,t.tail,.011,.024)
    ring(.606,.144,.044,chrome,.004,.025)
    disk(.606,.144,.038,t.smoked,.026)
    disk(.606,.144,.026,t.white,.029)
    line([[.699,.094],[.804,.087],[.958,.055]],.004,t.red,.022)
    line([[.707,.131],[.778,.119],[.905,.092]],.003,t.white,.023)
    line([
      [0.503, 0.024], [0.473, 0.118], [0.478, 0.167], [0.521, 0.217], [0.593, 0.245], [0.772, 0.222],
      [0.94, 0.184],
    ])
    t.reflector(0.84, 0.432, 0.127, -0.051)
  })
  panelGap([[0.23, 0.267], [0.361, 0.257], [0.513, 0.219]])
  disk(0, 0.134, 0.054, black, 0.01, 0.043)
  ring(0, 0.134, 0.05, chrome, 0.005, 0.017, 0.039)
  line([[-0.048, 0.114], [-0.022, 0.124], [0, 0.143], [0.022, 0.124], [0.048, 0.114]], 0.006, chrome, 0.019)
  badge('MX-5', -0.319, 0.211, 0.135)
  badge('SKYACTIV', 0.32, 0.21, 0.132, 0.036, false)
  well(0.411, 0.32, false)
  valance(0.847, 0.106)
  pipes(0.596, 2, 0.043)
  return [0.606, 0.144]
}
