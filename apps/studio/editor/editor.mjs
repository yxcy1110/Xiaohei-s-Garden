import { fields, put, track, sample, validate, keyframes, clamp } from '#animation/motion.mjs'
export class Editor {
  constructor(clip) {
    this.clip = validate(clip)
    this.frame = 0
    this.pending = {}
    this.auto = true
    this.past = []
    this.future = []
    this.copied = null
  }
  get at() {
    return Math.min(this.clip.end, Math.round(this.frame))
  }
  get dirty() {
    return Object.keys(this.pending).length > 0
  }
  get frames() {
    return keyframes(this.clip)
  }
  get pose() {
    return { ...sample(this.clip, this.frame), ...this.pending }
  }
  rows(k) {
    return track(this.clip, k)[k] || []
  }
  has(k) {
    return this.rows(k).some(r => r[0] === this.at)
  }
  snapshot() {
    return JSON.stringify({ clip: this.clip, frame: this.frame, pending: this.pending })
  }
  restore(state) {
    Object.assign(this, JSON.parse(state))
  }
  begin() {
    this.initial = this.snapshot()
  }
  end() {
    if (!this.initial) return
    if (this.initial !== this.snapshot()) {
      this.past.push(this.initial)
      if (this.past.length > 80) this.past.shift()
      this.future.length = 0
    }
    this.initial = null
  }
  perform(fn) {
    // A failed paste or multi-channel edit must not leak partial values into the next undo point.
    const own = !this.initial,
      previous = this.snapshot()
    if (own) this.initial = previous
    try {
      const result = fn()
      if (own) this.end()
      return result
    } catch (error) {
      this.restore(previous)
      if (own) this.initial = null
      throw error
    }
  }
  undo(redo = false) {
    this.end()
    const a = redo ? this.future : this.past,
      b = redo ? this.past : this.future
    if (!a.length) return false
    b.push(this.snapshot())
    this.restore(a.pop())
    return true
  }
  write(values, force = false) {
    const changes = Object.entries(values)
    for (const [k, val] of changes)
      if (!Object.hasOwn(fields, k) || !Number.isFinite(val)) throw Error('无效控制值 ' + k)
    for (const [k, val] of changes) {
      const f = fields[k]
      const v = clamp(val, f.min, f.max)
      if (this.auto || force) {
        put(this.clip, k, this.at, v)
        delete this.pending[k]
      } else this.pending[k] = v
    }
  }
  insert() {
    this.write(this.pose, true)
  }
  moveFrame(from, to, k = null) {
    if (to === from) return
    if (to < 0 || to > this.clip.end || !Number.isInteger(to)) throw Error('帧号超出范围')
    if ((!k && this.frames.includes(to)) || (k && this.rows(k).some(r => r[0] === to)))
      throw Error('目标帧已有键，未覆盖')
    for (const key of k ? [k] : Object.keys(fields)) {
      const rows = this.rows(key),
        item = rows.find(a => a[0] === from)
      if (item) {
        item[0] = to
        rows.sort((a, b) => a[0] - b[0])
      }
    }
    if (!k && Array.isArray(this.clip.markers))
      for (const m of this.clip.markers) if (m[0] === from) m[0] = to
    this.frame = to
  }
  remove(k = null) {
    for (const key of k ? [k] : Object.keys(fields)) {
      const dict = track(this.clip, key),
        r = dict[key]
      if (!r) continue
      const idx = r.findIndex(row => row[0] === this.at)
      if (idx >= 0) r.splice(idx, 1)
      if (!r.length) delete dict[key]
    }
    if (!k && Array.isArray(this.clip.markers))
      this.clip.markers = this.clip.markers.filter(a => a[0] !== this.at)
  }
  load(m) {
    validate(m)
    this.perform(() => {
      this.clip = m
      this.frame = 0
      this.pending = {}
    })
  }
  match(rig, id, event, value) {
    const changes = rig.match(id, event, value)
    if (event === 'fk' && value && rig.p[id + '.lock']) {
      // FK frees the paw. Retain its world-space yaw through the switch.
      Object.assign(changes, rig.match(id, 'lock', 0))
    }
    if (event === 'lock' && value && rig.p[id + '.fk']) changes[id + '.fk'] = 0
    this.write(changes)
  }
}
