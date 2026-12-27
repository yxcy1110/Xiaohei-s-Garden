// Local bookmarks for the field and the current K playback. Only playback
// needs a command cursor. A live visit has its own camera and no input tape.
// For recorded grabs the picked surface, drag filters and world-space
// hand travel together. Nothing here belongs to the editable action file.
import { captureDynamics, restoreDynamics } from '#character/playback/checkpoint.mjs'
import { Vector3 } from '#three/three.module.js'
import { pack, unpack } from './pack.mjs'
import { originVersion } from './schema.mjs'
const cap = 118
const gripVectors = ['current', 'local', 'pointer', 'filtered', 'start', 'localStart', 'desired']
function holdData(k) {
  const { s } = k,
    g = s.grip,
    b = s.body.grab
  if (!s.active) return null
  const vectors = Object.fromEntries(gripVectors.map(id => [id, g[id].toArray()]))
  return {
    binding: fields(g.a, ['face', 'tri', 'bary']),
    whole: g.whole,
    vectors,
    stroke: g.stroke,
    startOffset: g.startOffset,
    delta: s.delta,
    start: s.start,
    grab: s.grab,
    hand: k.hand,
    point: b && { ...b, start: b.start.toArray(), target: b.target.toArray(), cursor: b.cursor.toArray() }
  }
}
function restoreHold(k, data) {
  const { s } = k,
    g = s.grip
  k.hand = null
  if (!data) return
  // Rebuild signed triangle coefficients and geodesic brush weights.
  // Calling Kit.attach here would also create a new hand at a new origin.
  g.attach(data.binding, data.whole)
  for (const id of gripVectors) g[id].fromArray(data.vectors[id])
  g.stroke = data.stroke
  g.startOffset = data.startOffset
  s.start.set(data.start)
  s.grab.set(data.grab)
  s.delta = data.delta
  k.hand = data.hand
  if (data.point) {
    const p = (s.body.grab = data.point)
    for (const id of ['start', 'target', 'cursor']) p[id] = new Vector3().fromArray(p[id])
  }
}
const omit = new Set([
  'lib',
  'coin',
  'solid',
  'trail',
  'event',
  'ready',
  'base',
  'strides',
  'plants',
  'mood',
  'motor',
  'sights'
])
const fields = (v, keys) => Object.fromEntries(keys.map(k => [k, v[k]]))
const gkeys = [
  'cold',
  'ride',
  'relief',
  'sleeve',
  'jumping',
  'leanX',
  'leanZ',
  'raise',
  'yaw',
  'ox',
  'oz',
  'heldPlane'
]
const pkeys = ['anchor', 'adjust', 'planted', 'useAlign']
const kkeys = ['st', 'ox', 'oz', 'landShift']
const dkeys = ['cursor', 'input', 'cam', 't', 'strays']
export function saveField(tape) {
  const k = tape.kit,
    { s, g, d, pipe } = k
  if (s.failed || s.replaying || (s.active && !s.surfaceHold)) return
  const sim = captureDynamics(s)
  const ctrl = {}
  for (const [name, v] of Object.entries(d)) if (!omit.has(name) && typeof v !== 'function') ctrl[name] = v
  const state = structuredClone({
    hold: holdData(k),
    ctl: ctrl,
    plants: d.plants.pads,
    offset: d.plants.offset,
    motor: d.motor,
    mood: d.mood,
    tape: tape.playing ? fields(tape, dkeys) : null,
    kit: fields(k, kkeys),
    queue: pipe.queue.map(q => q.state),
    ground: fields(g, gkeys),
    pads: fields(g.plane, pkeys),
    o: g.o.toArray(),
    q: g.q.toArray(),
    centres: g.centres.map(v => v.toArray()),
    tail: { angle: g.tail.angle, active: g.tail.active, best: g.tail.active ? g.tail.best : null }
  })
  // Motion files are replaced, never mutated. Share the pinned clip across bookmarks.
  return { state, sim, coin: d.coin, scene: k.environment?.save(), style: tape.w.styleName }
}
// A field that first turned up after the row was saved would otherwise stay and
// give the scene a trace of its own future. Not deleted, that would slow down
// every later access to the object.
function forget(target, saved, keep) {
  for (const key of Object.keys(target))
    if (!(key in saved) && !keep(key, target[key])) target[key] = undefined
}
const method = (key, v) => typeof v === 'function'
const beyond = (key, v) => !['number', 'string', 'boolean'].includes(typeof v)
const counters = new Set(['serial', 'ticket', 'n'])
export function restoreField(tape, row) {
  const k = tape.kit,
    { d, s, g, pipe } = k,
    { sim } = row
  const a = structuredClone(row.state)
  if (s.active) k.release()
  forget(d, a.ctl, (key, v) => omit.has(key) || method(key, v))
  forget(d.mood, a.mood, method)
  forget(d.motor, a.motor, method)
  forget(s, sim.sim, beyond)
  forget(s.body, sim.body, beyond)
  forget(s.self, sim.self, (key, v) => counters.has(key) || beyond(key, v))
  pipe.reset()
  for (const state of a.queue) {
    const item = { state, index: ++pipe.index, packet: null }
    pipe.queue.push(item)
    pipe.pending.set(item.index, item)
  }
  Object.assign(d, a.ctl)
  d.coin = row.coin && { clip: row.coin.clip ?? d.lib.引金, timing: row.coin.timing }
  Object.assign(d.mood, a.mood)
  d.plants.pads = a.plants
  d.plants.offset = a.offset
  Object.assign(d.motor, a.motor)
  Object.assign(k, a.kit)
  k.hand = null
  s.authored.pose(k.st.p)
  restoreDynamics(s, sim)
  restoreHold(k, a.hold)
  Object.assign(g, a.ground)
  Object.assign(g.plane, a.pads)
  g.o.fromArray(a.o)
  g.q.fromArray(a.q)
  for (const [i, v] of a.centres.entries()) g.centres[i].fromArray(v)
  g.tail.angle = a.tail.angle
  g.tail.active = a.tail.active
  if (a.tail.active) g.tail.best.set(a.tail.best)
  if (row.scene) k.environment?.restore(row.scene)
  if (row.style) tape.w.setStyle?.(row.style)
  if (a.tape) {
    Object.assign(tape, a.tape)
    if (!tape.free) tape.camera(tape.cam)
  }
  tape.w.ui.moodIcon()
}
// The first bookmark of a take travels with it. Whatever was going on when the
// recording began goes on in the replay: a half eaten fish, a ball in the air,
// a fruit on its way down. A coin trick in progress keeps the clip it was
// begun with, unless that is the one the take has in its library anyway.
export function packOrigin(row, stock) {
  const coin = row.coin && { ...row.coin, clip: row.coin.clip === stock ? null : row.coin.clip }
  return { v: originVersion, data: pack({ ...row, coin }) }
}
// null for a take without one, or from a build that kept its state differently.
export function openOrigin(origin) {
  return origin?.v === originVersion ? unpack(origin.data) : null
}
const finite = a => a.every(v => Number.isFinite(v))
// The solver copies straight into its own buffers. A damaged file or one for
// another mesh must not get that far.
export function fits(here, row) {
  const same = (a, b) => {
    if (ArrayBuffer.isView(a)) return b?.constructor === a.constructor && b.length === a.length && finite(b)
    if (Array.isArray(a)) return Array.isArray(b) && b.length === a.length && a.every((v, i) => same(v, b[i]))
    if (a && typeof a === 'object') return !!b && Object.keys(a).every(k => same(a[k], b[k]))
    return typeof a !== 'number' || Number.isFinite(b)
  }
  const { sim, state, scene } = row
  return (
    ['residual', 'positions', 'matrices', 'vectors', 'totals', 'tail', 'ears'].every(k =>
      same(here.sim[k], sim[k])
    ) &&
    ['ctl', 'motor', 'mood', 'ground', 'pads', 'tail'].every(k => !!state[k]) &&
    same(here.state.o, state.o) &&
    same(here.state.q, state.q) &&
    same(here.state.centres, state.centres) &&
    !!state.kit?.st?.p &&
    Array.isArray(state.queue) &&
    state.queue.length <= 7 &&
    state.queue.every(q => !!q?.p) &&
    !!here.scene === !!scene &&
    (!scene || (!!scene.life?.needs && Array.isArray(scene.life.gifts) && !!scene.air && !!scene.memo))
  )
}
export class FieldReview {
  constructor(tape) {
    this.tape = tape
    this.rows = new Map()
    this.stride = Math.max(20, 5 * Math.ceil(tape.run.steps / (cap * 5)))
    this.hits = 0
    this.last = 0
    this.base = 0
  }
  add() {
    const t = this.tape.t
    if (this.rows.has(t)) {
      this.last = t
      return
    }
    if (t - this.last < this.stride || this.rows.size >= cap) return
    const row = saveField(this.tape)
    if (!row) return
    this.last = t
    if (this.rows.size < cap) this.rows.set(t, row)
  }
  position(target) {
    const a = this.tape
    // The live pose may be closer than the last saved pose. Resume from
    // it, but don't restart the bookmark interval on every short seek.
    this.last = 0
    let choice = null
    for (const [t, row] of this.rows)
      if (t > this.last && t <= target) {
        this.last = t
        choice = row
      }
    if (a.t >= this.last && a.t <= target) this.base = a.t
    else if (choice) {
      this.base = this.last
      restoreField(a, choice)
      this.hits++
    } else {
      this.base = 0
      const view = a.free && [a.w.rig.yaw, a.w.rig.angle, a.w.rig.zoom, a.w.rig.pan]
      a.rewind()
      if (view) {
        a.camera(view)
        a.free = true
      }
    }
    a.paused = true
  }
}
