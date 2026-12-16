export type RailKind = 'bart' | 'freight' | 'vta'
export type RailPoint = [number, number, number] // east, rail head NAVD88, south, in metres
export type RailLine = {
  kind: RailKind
  points: RailPoint[]
  role: 'main' | 'yard' | 'siding' | 'crossover'
  gauge: number
  ways: number[]
  spans: { start: number; end: number; type: 'bridge' | 'tunnel' | 'cut' }[]
}
export type RailStop = {
  kind: RailKind
  name: string
  x: number
  z: number
  y: number
  yaw: number
  length: number
  width: number
  platforms: [number, number][][]
}
export type RailData = {
  lines: RailLine[]
  stations: RailStop[]
  crossings: {
    line: number
    way: number
    x: number
    y: number
    z: number
    roadY: number
    type: 'level' | 'under' | 'over'
  }[]
}
