import type { Course } from './course.ts'
import { MAX_RUN_MS, recordedHere, validScore, validateGhost, type Ghost, type RaceKey, type Score } from './ghost.ts'
export {
  Recorder,
  sampleGhost,
  exportGhost,
  importGhost,
  ghostFileLimit,
  MAX_RUN_MS,
  MAX_FILE_BYTES,
  RULES_VERSION,
  type Ghost,
  type GhostPose,
  type RaceKey,
  type Score,
} from './ghost.ts'

export const KEEP_PER_CAR = 10
const scope = ['segmentId', 'courseVersion', 'rulesVersion', 'handling']
const storageError = 'Local storage unavailable. Check browser settings or free up space.'

// A short-lived connection per operation avoids stale handles after a clear
// or schema change in another tab. Resolve writes only on transaction commit.
function transaction<T>(
  stores: string[],
  write: boolean,
  work: (tx: IDBTransaction, done: (value: T) => void) => void,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const open = indexedDB.open('milpitas-after-hours-times', 1)
    open.onupgradeneeded = () => {
      const db = open.result
      const scores = db.createObjectStore('scores', { keyPath: 'id' })
      scores.createIndex('rules', scope)
      scores.createIndex('car', [...scope, 'carId'])
      db.createObjectStore('tracks')
    }
    let blocked = false
    open.onblocked = () => {
      blocked = true
      reject()
    }
    open.onerror = () => reject()
    open.onsuccess = () => {
      const db = open.result
      try {
        if (blocked) return
        const tx = db.transaction(stores, write ? 'readwrite' : 'readonly')
        let result: T
        tx.oncomplete = () => resolve(result)
        tx.onabort = () => reject()
        work(tx, (value) => {
          result = value
        })
      } catch {
        reject()
      } finally {
        db.close()
      }
    }
  }).catch(() => {
    throw Error(storageError)
  })
}

function rows(tx: IDBTransaction, key: RaceKey, carId?: string) {
  const fields = [key.segmentId, key.courseVersion, key.rulesVersion, key.handling]
  const scores = tx.objectStore('scores')
  return carId === undefined
    ? scores.index('rules').getAll(fields)
    : scores.index('car').getAll([...fields, carId])
}

const fastest = (a: Score, b: Score) => a.timeMs - b.timeMs || a.id.localeCompare(b.id)

export class LocalBoard {
  list(key: RaceKey, carId?: string, maxRunMs = MAX_RUN_MS): Promise<Score[]> {
    return transaction(['scores'], false, (tx, done) => {
      const req = rows(tx, key, carId)
      req.onsuccess = () => done(req.result.filter((s: Score) => validScore(s, maxRunMs)).sort(fastest))
    })
  }

  async load(score: Score, course: Course): Promise<Ghost> {
    const track = await transaction<ArrayBuffer>(['tracks'], false, (tx, done) => {
      const req = tx.objectStore('tracks').get(score.id)
      req.onsuccess = () => done(req.result)
    })
    const ghost = { score, track }
    validateGhost(ghost, course)
    return ghost
  }

  async save(ghost: Ghost, course: Course): Promise<boolean> {
    // Imported or reloaded playback can never enter the local rankings here.
    if (!recordedHere(ghost)) throw Error('Only completed local runs can be saved.')
    validateGhost(ghost, course)
    const { score, track } = ghost
    return transaction(['scores', 'tracks'], true, (tx, done) => {
      // Reading and pruning under the same write lock also handles two tabs.
      const req = rows(tx, score, score.carId)
      req.onsuccess = () => {
        const previous: Score[] = req.result.sort(fastest)
        if (previous.length >= KEEP_PER_CAR && previous[KEEP_PER_CAR - 1].timeMs <= score.timeMs)
          return done(false)
        const scores = tx.objectStore('scores'),
          tracks = tx.objectStore('tracks')
        scores.add(score)
        tracks.add(track, score.id)
        for (const old of previous.slice(KEEP_PER_CAR - 1)) {
          scores.delete(old.id)
          tracks.delete(old.id)
        }
        done(true)
      }
    })
  }
}
