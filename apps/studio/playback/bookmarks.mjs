import { TICKS_PER_FRAME } from '#core/time.mjs'
// A bookmark keeps kinetic state, never a display mesh. The target cage
// and render controls come from the editable rig evaluated at this tick.
// Only use bookmarks when the original trajectory prefix is unchanged.
import { earlier, motionKey } from '#character/playback/checkpoint.mjs'
import { Rig } from '#character/rig/rig.mjs'
import { WorldCat } from '#character/physics/world-cat.mjs'
import { sample } from '#animation/motion.mjs'

const bytes = a => new Uint8Array(a.buffer, a.byteOffset, a.byteLength)
function pack(a) {
  const src = bytes(a)
  let raw = ''
  for (let i = 0; i < src.length; i += 8192) raw += String.fromCharCode(...src.subarray(i, i + 8192))
  return btoa(raw)
}
const unpack = s => new Float32Array(Uint8Array.from(atob(s), x => x.charCodeAt(0)).buffer)
function hash(list) {
  let v = 2166136261
  for (const a of list) {
    const view = new Uint32Array(a.buffer, a.byteOffset, a.byteLength / 4)
    for (let i = 0; i < view.length; i++) v = Math.imul(v ^ view[i], 16777619)
  }
  return v >>> 0
}
function checksum(q) {
  const {
    positions: { xPose, cPose },
    residual: { p, vel, velTarget, goal, off }
  } = q
  return hash([xPose, cPose, p, vel, velTarget, goal, off])
}
// Preserve -0 and any unbounded scalars in the solver data. Use binary for
// the three dense fields, and numbers for short vectors and counters.
const encode = (k, v) =>
  ArrayBuffer.isView(v)
    ? Array.from(v)
    : typeof v !== 'number'
      ? v
      : Object.is(v, -0)
        ? '~-0'
        : Number.isFinite(v)
          ? v
          : '~' + v
const decode = (k, v) =>
  typeof v === 'string' && /^~(?:-0|-?Infinity|NaN)$/.test(v) ? Number(v.slice(1)) : v
export function compact(q) {
  if (!q || q.sim.active || q.body.carry || q.body.override) throw Error('不可保存手势介入的状态')
  const {
    residual: { p, vel, velTarget },
    positions,
    residual,
    ...meta
  } = q
  return JSON.stringify({ ...meta, data: [pack(p), pack(vel), pack(velTarget)], check: checksum(q) }, encode)
}
export function expand(raw, s, m, tick, reference) {
  const q = JSON.parse(raw, decode)
  if (q.tick !== tick) throw Error('状态帧号不符')
  s.authored.pose(sample(m, q.tick / TICKS_PER_FRAME))
  s.configure(m.physics)
  s.mix = 1
  s.seek()
  const b = s.body
  Object.assign(b, q.body)
  for (const [k, v] of Object.entries(q.vectors)) b[k].fromArray(v)
  b.transform(1)
  const [p, vel, velTarget] = q.data.map(unpack)
  if (s.detached) {
    s.moving = q.sim.moving
    s.strain = q.sim.strain
    s.p.set(p)
    for (let i = 0; i < p.length; i++) s.off[i] = p[i] - Math.fround(s.rig.xPose[i])
    for (const { id } of s.tailMotion.unit.nodes) s.off.fill(0, 3 * id, 3 * id + 3)
    s.tailMotion.delta.set(q.tail.delta)
    s.tailMotion.readSocket()
    s.tailMotion.writePose()
  }
  const xPose = s.rig.xPose.slice(),
    cPose = s.rig.cPose.slice()
  const goal = Float32Array.from(xPose),
    off = p.map((v, i) => v - goal[i])
  q.positions = { xPose, cPose }
  // SoftCat.step overwrites prev with the next prediction before reading it.
  q.residual = { p, goal, off, vel, velTarget, prev: p.slice() }
  if (q.check !== checksum(q) && reference) {
    const diffs = []
    for (const [k, a] of Object.entries({ ...reference.positions, ...reference.residual })) {
      if (k === 'prev') continue
      const other = q.positions[k] || q.residual[k]
      let n = 0,
        peak = 0,
        j
      for (let i = 0; i < a.length; i++)
        if (!Object.is(a[i], other[i])) {
          if (!n) j = i
          peak = Math.max(peak, Math.abs(a[i] - other[i]))
          n++
        }
      if (n) diffs.push(k + ' ' + n + ' peak ' + peak + ' ' + j + ' ' + a[j] + ' ' + other[j])
    }
    throw Error('T' + tick + ' ' + diffs.join(', '))
  }
  if (q.check !== checksum(q)) throw Error('本机数值与记录不同，使用完整复算')
  delete q.data
  delete q.check
  return q
}
export class Bookmarks {
  constructor(library, s, rest, el) {
    this.library = library
    this.sim = s
    this.rest = rest
    this.el = el
    this.hits = 0
    this.error = ''
    this.last = 0
  }
  prepare() {
    const saved = JSON.parse(this.el.textContent)
    this.el.remove()
    this.el = null
    this.sources = []
    for (const [id, rows] of Object.entries(saved)) {
      const m = this.library.find(q => q.id === id)?.clip
      if (m)
        this.sources.push({
          m,
          key: motionKey(m),
          rows,
          ticks: Object.keys(rows)
            .map(Number)
            .sort((a, b) => b - a)
        })
    }
  }
  get(m, key, end, after) {
    if (this.error) return
    try {
      if (!this.sources) this.prepare()
      if (this.key !== key) {
        this.key = key
        this.match = this.sources.find(a => a.key === key)
        this.cut = Infinity
        if (!this.match) {
          this.match = this.sources.find(a => a.m.name === m.name && a.m.end === m.end)
          if (this.match) this.cut = earlier(this.match.m, m)
        }
      }
      if (!this.match) return
      const { ticks, rows } = this.match
      const t = ticks.find(t => t <= end && t > after && t < this.cut)
      if (!t) return
      if (!this.spare) {
        const a = this.sim.authored
        this.spare = new WorldCat(new Rig(a.K, a.inverses), this.rest)
      }
      const q = expand(rows[t], this.spare, m, t)
      this.last = t
      this.hits++
      return q
    } catch (e) {
      this.error = String(e.message).slice(0, 120)
      this.sources = []
      this.spare = null
      // A failed or incompatible bookmark is only a cache miss.
    }
  }
  get info() {
    return { precomputed: this.hits, precomputedAt: this.last / TICKS_PER_FRAME, cacheError: this.error }
  }
}
