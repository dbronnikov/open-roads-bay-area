// Offline v21 terrain and physics. No racing panel, records, network or catalog required.
import assert from 'node:assert/strict'
import { Car, dt } from '../src/drive.ts'
import { calaveras, makeCourse } from '../src/race/course.ts'
import { createDiscovery } from '../src/race/discovery.ts'
import { loadRaceMap } from './race-map.mjs'

const map = loadRaceMap()
const climb = makeCourse(map)
const hill = makeCourse(map, { ...calaveras, id: 'test-hill', offset: 80 })
const seam = makeCourse(map, { ...calaveras, id: 'test-seam', offset: 206 })
const data = new Map([['unrelated', 'keep']])
const writes = []
const store = {
  getItem: key => data.get(key) ?? null,
  setItem(key, value) { writes.push([key, value]); data.set(key, value) },
}
const fresh = (course, storage = store) => createDiscovery(map, [climb, course], storage)
const hit = ({ x, z, road }) => map.driveHit(x, z, road)
const car = new Car()
const gas = { gas: true, brake: false, steer: 0, hand: false }
function drive(d, pose, speed = 10, ticks = 30) {
  car.reset(pose)
  car.speed = speed
  let road = pose.road
  const events = []
  for (let i = 0; i < ticks; i++) {
    const { x, z } = car
    car.step({ ...gas, gas: speed > 0, brake: speed < 0 }, 0, 0)
    const h = map.driveHit(car.x, car.z, road)
    road = h.seg.road
    const event = d.step(car, h, x, z)
    if (event) events.push(event)
  }
  return events
}

const d = fresh(hill)
assert.ok(d.unlocked(climb))
assert.equal(d.unlocked(hill), false)
const p = hill.start
car.reset(p)
for (let i = 0; i < 240; i++) {
  assert.equal(d.nearby(car, hit(p)), undefined)
  assert.equal(d.step(car, hit(p), p.x, p.z), undefined)
}
car.speed = 12
assert.equal(d.step(car, hit(p), p.x, p.z), undefined, 'contact rollback')
assert.equal(d.step(car, hit(p), p.x - 9, p.z), undefined, 'jump')
assert.equal(d.step(car, hit(p), NaN, p.z), undefined)
assert.equal(d.step(car, hit(hill.at(-5)), p.x - 0.1, p.z), undefined, 'stale road sample')
assert.deepEqual(drive(d, p, 0.3, 3), [], 'creeping below 1 m/s')
assert.deepEqual(drive(d, { ...p, yaw: p.yaw + Math.PI / 2 }), [], 'cutting across')
assert.deepEqual(drive(d, hill.at(1), -6, 60), [], 'backing through start')
assert.deepEqual(drive(d, hill.at(-22)), [], 'too far')
const edge = { ...p, x: p.x + Math.cos(p.yaw) * 5.5, z: p.z + Math.sin(p.yaw) * 5.5 }
assert.equal(hit(edge).seg.road, p.road)
assert.ok(hit(edge).d > p.road.width / 2)
assert.deepEqual(drive(d, edge), [], 'outside pavement')
const neighbor = seam.at(10)
assert.equal(neighbor.road.way, seam.start.road.way)
assert.notEqual(neighbor.road, seam.start.road)
assert.deepEqual(drive(fresh(seam), neighbor), [], 'next profile of the same way')
assert.equal(writes.length, 0)
assert.equal(d.unlocked(hill), false)

const approach = hill.at(-12)
assert.ok(Math.abs(approach.y - p.y) > 1, 'steep approach')
const otherTab = fresh(hill)
assert.deepEqual(drive(d, approach), [{ course: hill, saved: true }])
assert.equal(d.nearby(car, map.driveHit(car.x, car.z, p.road)), hill)
assert.deepEqual(drive(d, approach), [], 'repeat visit')
assert.deepEqual(drive(otherTab, approach), [], 'already discovered in another tab')
assert.ok(otherTab.unlocked(hill))
assert.equal(writes.length, 1)
assert.equal(data.get('unrelated'), 'keep')
assert.deepEqual(writes[0], ['mah-race-discovered-v1:' + hill.id, '1'])
const revised = { ...hill, version: hill.version + 1, name: 'Renamed' }
assert.ok(fresh(revised).unlocked(revised), 'reload by stable ID')
assert.equal(fresh(seam).unlocked(seam), false)
assert.deepEqual(drive(fresh(seam), { ...seam.at(1), yaw: seam.at(1).yaw + Math.PI }),
  [{ course: seam, saved: true }], 'legal forward approach from the other end')
assert.equal(writes.length, 2)
assert.notEqual(writes[0][0], writes[1][0])
for (const start of [{ ...p, x: NaN }, { ...p, y: p.y + 8 }, { ...p, road: { ...p.road } }]) {
  const stale = { ...hill, start }
  assert.ok(!fresh(stale).courses.includes(stale), 'stale gate hidden even with saved ID')
}
const blocked = () => { throw Error('unavailable') }
const session = fresh(hill, { getItem: blocked, setItem: blocked })
assert.ok(session.unlocked(climb))
assert.deepEqual(drive(session, approach), [{ course: hill, saved: false }])
assert.ok(session.unlocked(hill))
assert.deepEqual(drive(session, approach), [])
const full = fresh(hill, { getItem: () => null, setItem: blocked })
assert.deepEqual(drive(full, approach), [{ course: hill, saved: false }])
assert.ok(full.unlocked(hill))
assert.equal(fresh(hill, { getItem: () => 'malformed', setItem: blocked }).unlocked(hill), false)
console.log('PASS parked, slow, reverse, sideways, rollback, jump, distance, shoulder, adjacent, two-way')
console.log('PASS baseline, one write per ID, reload, concurrent tab, stale geometry, malformed/blocked/full storage')

// Supply a test-only route through the real Great Mall Pkwy / Nimitz crossing.
// The original map and all its road identities stay intact.
const nodes = [1353394547, 65495450, 65401834, 311912630, 65523083]
const route = nodes.map(id => map.data.points.findIndex(p => p[3] === id))
const view = Object.create(map)
view.data = { ...map.data, routes: { ...map.data.routes, hill: route } }
const bridge = makeCourse(view, { ...calaveras, id: 'test-bridge', anchor: nodes[0],
  offset: 45.83401695793812, length: 45, checkpoints: [20] })
const top = bridge.start
const bottom = { ...top, road: map.data.profiles.find(r => r.way === 123867446) }
assert.equal(top.road.way, 8951033)
assert.ok(top.road.dir && top.road.deck)
assert.equal(hit(bottom).seg.road.way, 123867446)
const gap = top.y - map.roadHeight(top.x, top.z, hit(bottom).seg.road)
assert.ok(gap > 8 && gap < 9)
const deck = fresh(bridge)
assert.deepEqual(drive(deck, bottom), [], 'same coordinates, lower surface')
assert.deepEqual(drive(deck, { ...top, yaw: top.yaw + Math.PI }), [], 'against one-way traffic')
assert.deepEqual(drive(deck, bridge.at(-4)), [{ course: bridge, saved: true }])
assert.equal(deck.nearby(top, hit(bottom)), undefined)
assert.equal(writes.length, 3)
console.log('PASS Great Mall Parkway above Nimitz, ' + gap.toFixed(2) + ' m apart, wrong-way rejected')
