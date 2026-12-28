import { TICKS_PER_FRAME } from '#core/time.mjs'
// Replay checkpoints contain no geometry source and no edits. A checkpoint
// is only taken after the final 120 Hz solve of an integer frame. A live
// pointer is never captured. Recorded grips restart from a preceding state.
import { sample } from '#animation/motion.mjs'
const buffers = 'p prev off vel goal velTarget'.split(' ')
const tails = ['delta', 'speed', 'last']
const simple = (obj, except = []) => {
  const plain = {}
  for (const [k, v] of Object.entries(obj))
    if (!except.includes(k) && ['number', 'string', 'boolean'].includes(typeof v)) plain[k] = v
  return plain
}
const saveArr = (q, keys) => Object.fromEntries(keys.map(k => [k, q[k].slice()]))
const putArr = (q, src) => {
  for (const [k, a] of Object.entries(src)) q[k].set(a)
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
export function snapshot(s, f) {
  const b = s.body
  if (
    s.active ||
    s.replaying ||
    b.carry ||
    s.failed ||
    s.mix !== 1 ||
    !s.enabled ||
    b.step % TICKS_PER_FRAME !== 0
  )
    return null
  return captureDynamics(s, f)
}
// The island player supplies the extra grip state for its own recorded
// pointer. Studio bookmarks continue to accept unheld frames only.
export function captureDynamics(s, f) {
  const b = s.body
  const fv = Object.entries(b).filter(([, v]) => v?.isVector3 || v?.isQuaternion || v?.isMatrix4)
  return {
    tick: b.step,
    residual: saveArr(s, buffers),
    sim: simple(s),
    body: simple(b),
    handback: b.handback ? { ...b.handback } : null,
    vectors: Object.fromEntries(fv.map(([k, v]) => [k, v.toArray()])),
    positions: saveArr(s.rig, ['xPose', 'cPose']),
    matrices: s.rig.matrices.map(m => m.toArray()),
    events: b.events.slice(),
    feet: b.footStats.map(q => ({ ...q })),
    self: simple(s.self, ['serial', 'ticket', 'n']),
    totals: s.self.totals.slice(),
    tail: saveArr(s.tailMotion, tails),
    // A ledge can rebase the body after the tail has taken its sample.
    tailSocket: s.tailMotion.socket.toArray(),
    busy: s.tailMotion.busy,
    valid: s.tailMotion.valid,
    ears: [s.earSoft.left.pinch, s.earSoft.right.pinch, s.earSoft.brace],
    flight: f ? { trace: f.trace.slice(), high: f.high, step: f.step } : null
  }
}
export function restoreCheckpoint(s, m, q, f) {
  if (s.active) s.release()
  s.configure(m.physics)
  s.authored.pose(sample(m, q.tick / TICKS_PER_FRAME))
  restoreDynamics(s, q, f)
}
// The caller has already restored either the sampled curves or the
// world controller and delayed pose. Keep these two timelines separate.
export function restoreDynamics(s, q, f) {
  s.mix = 1
  s.enabled = true
  s.seek()
  const b = s.body
  Object.assign(b, q.body)
  for (const [k, v] of Object.entries(q.vectors)) b[k].fromArray(v)
  b.handback = q.handback ? { ...q.handback } : null
  b.events = q.events.slice()
  for (let k = 0; k < b.footStats.length; k++) Object.assign(b.footStats[k], q.feet[k])
  putArr(s.rig, q.positions)
  s.rig.matrices.forEach((mat, i) => mat.fromArray(q.matrices[i]))
  // Refit constraints to the restored targets. Velocity history is copied
  // afterwards so this does not act as a zero-velocity simulation step.
  s.retarget(false)
  putArr(s, q.residual)
  Object.assign(s, q.sim)
  s.self.finish()
  Object.assign(s.self, q.self)
  s.self.totals.set(q.totals)
  putArr(s.tailMotion, q.tail)
  s.tailMotion.valid = q.valid
  s.tailMotion.busy = q.busy
  s.tailMotion.restoreSocket(q.tailSocket)
  s.earSoft.left.pinch = q.ears[0]
  s.earSoft.right.pinch = q.ears[1]
  s.earSoft.brace = q.ears[2]
  if (f && q.flight) {
    f.trace = q.flight.trace.slice()
    f.step = q.flight.step
    f.high = q.flight.high
    f.dirty = true
  }
}
export function earlier(a, b) {
  if (
    !a ||
    a.bind !== b.bind ||
    a.fps !== b.fps ||
    a.interpolation !== b.interpolation ||
    !same(a.physics, b.physics)
  )
    return 0
  let cut = Infinity
  if (!same(a.grabEvents, b.grabEvents)) {
    const u = a.grabEvents || [],
      v = b.grabEvents || []
    let i = 0
    while (i < Math.min(u.length, v.length) && same(u[i], v[i])) i++
    cut = Math.min(u[i]?.startStep ?? Infinity, v[i]?.startStep ?? Infinity)
  }
  for (const key of ['curves', 'expressions', 'contacts']) {
    const A = a[key],
      B = b[key]
    for (const k of new Set([...Object.keys(A), ...Object.keys(B)])) {
      const one = A[k] || [],
        two = B[k] || []
      if (same(one, two)) continue
      let j = 0
      while (j < Math.min(one.length, two.length) && same(one[j], two[j])) j++
      // A moved key can affect the automatic tangent of the previous
      // key too. Invalidate from the start of that earlier interval.
      if (j < 2) return 0
      cut = Math.min(cut, TICKS_PER_FRAME * one[j - 2][0])
    }
  }
  return cut
}
export const motionKey = m =>
  JSON.stringify([
    m.bind,
    m.end,
    m.fps,
    m.physics,
    m.interpolation,
    m.curves,
    m.expressions,
    m.contacts,
    m.grabEvents
  ])
export class ReviewCache {
  constructor(stride = 15, capacity = 89) {
    this.stride = stride * TICKS_PER_FRAME
    this.capacity = capacity
    this.rows = new Map()
    this.hits = 0
    this.last = 0
    this.changedAt = 0
  }
  sync(m) {
    const value = motionKey(m)
    if (value === this.key) return
    const cut = earlier(this.source, m)
    for (const step of this.rows.keys())
      if (step >= cut || step > m.end * TICKS_PER_FRAME) this.rows.delete(step)
    this.changedAt = Number.isFinite(cut) ? cut : null
    this.source = structuredClone(m)
    this.key = value
  }
  add(row) {
    if (!row) return
    if (!this.rows.has(row.tick) && this.rows.size >= this.capacity)
      this.rows.delete(this.rows.keys().next().value)
    this.rows.set(row.tick, row)
  }
  before(end) {
    let choice = null
    for (const [tick, s] of this.rows) if (tick <= end && (!choice || tick > choice.tick)) choice = s
    if (this.index && end > (choice?.tick || 0)) {
      const newer = this.index.get(this.source, this.key, end, choice?.tick || 0)
      if (newer) {
        choice = newer
        this.add(choice)
      }
    }
    return choice
  }
  resume(s, m, end, f) {
    this.sync(m)
    const choice = this.before(end)
    if (choice) {
      restoreCheckpoint(s, m, choice, f)
      this.hits++
    } else {
      if (s.active) s.release()
      s.authored.pose(sample(m, 0))
      s.mix = 1
      s.seek()
      f?.clear()
    }
    this.last = choice?.tick || 0
    return this.last
  }
  get info() {
    return {
      ...this.index?.info,
      count: this.rows.size,
      hits: this.hits,
      from: this.last / TICKS_PER_FRAME,
      invalidated: this.changedAt === null ? null : this.changedAt / TICKS_PER_FRAME
    }
  }
}
