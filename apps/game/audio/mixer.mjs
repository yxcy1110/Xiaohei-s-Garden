// The one Web Audio graph. A fixed row of channels is built once and used
// again; only the light source nodes come and go. Works on a live and on an
// offline context alike.
//
//   source > tone > gain > pan > group > master > limiter > door > out
//                                  group > air (two short crossed delays) > master
import { groups } from './balance.mjs'
export const channels = 18
// A bed below this level is not heard.
export const faint = 0.0004
const spare = { 1: 6, 2: 2, 3: 0 },
  wetness = { voice: 0.2, foley: 0.16, nature: 0 }

const amount = (ctx, value) => {
  const g = ctx.createGain()
  g.gain.value = value
  return g
}
const lowpass = (ctx, f) => {
  const b = ctx.createBiquadFilter()
  b.type = 'lowpass'
  b.frequency.value = f
  b.Q.value = -1.5
  return b
}
export class Mixer {
  constructor(ctx, out = ctx.destination) {
    this.ctx = ctx
    this.group = {}
    this.dropped = 0
    this.door = amount(ctx, 0)
    this.open = false
    const limit = (this.limit = ctx.createDynamicsCompressor())
    limit.threshold.value = -9
    limit.knee.value = 6
    limit.ratio.value = 14
    limit.attack.value = 0.002
    limit.release.value = 0.16
    this.master = amount(ctx, 0.8)
    // Browsers lift the result of a compressor by themselves. Take that back.
    const trim = amount(ctx, 0.8),
      // The rows of the balance leave plenty of headroom. Spend it here once.
      drive = amount(ctx, 7)
    this.master.connect(drive).connect(limit).connect(trim).connect(this.door).connect(out)

    // Open air: a few dull reflections, more of them below the arch.
    this.air = amount(ctx, 1)
    this.loopGain = []
    const into = ctx.createBiquadFilter()
    into.type = 'highpass'
    into.frequency.value = 240
    this.air.connect(into)
    const lanes = [0.037, 0.0531].map(t => {
      const d = ctx.createDelay(0.12)
      d.delayTime.value = t
      return d
    })
    lanes.forEach((lane, i) => {
      const dull = lowpass(ctx, 2300),
        back = amount(ctx, 0.3),
        side = ctx.createStereoPanner()
      side.pan.value = i ? 0.65 : -0.65
      into.connect(lane)
      lane
        .connect(dull)
        .connect(back)
        .connect(lanes[1 - i])
      dull.connect(side).connect(this.master)
      this.loopGain.push(back.gain)
    })
    for (const id of groups) {
      const g = (this.group[id] = amount(ctx, 1))
      if (id === 'nature') g.connect((this.lean = amount(ctx, 1))).connect(this.master)
      else g.connect(this.master)
      if (wetness[id]) g.connect(amount(ctx, wetness[id])).connect(this.air)
    }
    this.row = Array.from({ length: channels }, () => {
      const tone = lowpass(ctx, 15000),
        gain = amount(ctx, 0),
        pan = ctx.createStereoPanner()
      tone.connect(gain).connect(pan)
      return { tone, gain, pan, group: null, source: null, until: 0 }
    })
    this.loops = new Map()
  }
  get busy() {
    const now = this.ctx.currentTime
    let n = 0
    for (const c of this.row) if (c.until > now) n++
    return n
  }
  // One sound, once. False when the row is too full for its rank.
  play(buffer, { group = 'foley', gain = 1, pan = 0, tone = 15000, rate = 1, delay = 0, rank = 2 }) {
    const { ctx } = this,
      now = ctx.currentTime,
      free = channels - this.busy
    if (free <= spare[rank]) {
      this.dropped++
      return false
    }
    const c = this.row.find(c => c.until <= now),
      at = now + delay,
      source = ctx.createBufferSource()
    if (c.group !== group) {
      if (c.group) c.pan.disconnect()
      c.pan.connect(this.group[group])
      c.group = group
    }
    source.buffer = buffer
    source.playbackRate.value = rate
    c.gain.gain.cancelScheduledValues(0)
    c.gain.gain.setValueAtTime(gain, now)
    c.pan.pan.setValueAtTime(pan, now)
    c.tone.frequency.setValueAtTime(Math.min(tone, ctx.sampleRate * 0.46), now)
    source.connect(c.tone)
    source.start(at)
    c.source = source
    c.until = at + buffer.duration / rate + 0.03
    source.onended = () => {
      source.disconnect()
      if (c.source === source) c.source = null
    }
    return true
  }
  // A bed runs twice at different places of the same wave, left and right.
  // It is started when it becomes audible and let go after some quiet.
  bed(id, buffer, group, gain, pan, tone) {
    const { ctx } = this,
      now = ctx.currentTime
    let l = this.loops.get(id)
    if (!l) {
      if (gain < faint) return
      l = { tone: lowpass(ctx, tone), gain: amount(ctx, 0), sides: [], sources: [], quiet: 0 }
      l.tone.connect(l.gain).connect(this.group[group])
      for (let i = 0; i < 2; i++) {
        const side = ctx.createStereoPanner()
        side.connect(l.tone)
        l.sides.push(side)
      }
      this.loops.set(id, l)
    }
    if (!l.sources.length) {
      if (gain < faint) return
      l.sources = l.sides.map((side, i) => {
        const s = ctx.createBufferSource()
        s.buffer = buffer
        s.loop = true
        s.playbackRate.value = i ? 0.985 : 1
        s.connect(side)
        s.start(now, buffer.duration * (i ? 0.53 : 0.04))
        return s
      })
      l.quiet = 0
    }
    const wide = 0.62 * (1 - 0.5 * Math.abs(pan))
    l.gain.gain.setTargetAtTime(gain, now, 0.35)
    l.tone.frequency.setTargetAtTime(Math.min(tone, ctx.sampleRate * 0.46), now, 0.35)
    l.sides.forEach((side, i) =>
      side.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan + (i ? wide : -wide))), now, 0.3)
    )
    if (gain >= faint) l.quiet = 0
    else if (!l.quiet) l.quiet = now
    else if (now - l.quiet > 4) this.release(l, now)
  }
  release(l, at) {
    for (const s of l.sources) {
      s.onended = () => s.disconnect()
      s.stop(at)
    }
    l.sources = []
  }
  echo(amountUnderArch) {
    const now = this.ctx.currentTime
    this.air.gain.setTargetAtTime(1 + 2.4 * amountUnderArch, now, 0.2)
    for (const g of this.loopGain) g.setTargetAtTime(0.3 + 0.24 * amountUnderArch, now, 0.2)
  }
  // Ears judge steps of loudness, so the sliders follow a square.
  volumes(p, soon = 0.04) {
    const now = this.ctx.currentTime
    this.master.gain.setTargetAtTime((p.master / 100) ** 2, now, soon)
    for (const id of groups) this.group[id].gain.setTargetAtTime((p[id] / 100) ** 2, now, soon)
  }
  // The valley leans back while the kitten speaks, and returns unhurried.
  makeRoom(seconds) {
    const now = this.ctx.currentTime,
      { gain } = this.lean
    gain.cancelScheduledValues(now)
    gain.setTargetAtTime(0.66, now, 0.05)
    gain.setTargetAtTime(1, now + seconds, 0.45)
  }
  shut(yes) {
    if (this.open === !yes) return
    this.open = !yes
    this.door.gain.setTargetAtTime(yes ? 0 : 1, this.ctx.currentTime, yes ? 0.045 : 0.14)
  }
  // Nothing scheduled or sounding survives a jump in time. The beds go on.
  clear() {
    const now = this.ctx.currentTime
    for (const c of this.row) {
      if (!c.source) continue
      c.gain.gain.cancelScheduledValues(0)
      c.gain.gain.setTargetAtTime(0, now, 0.014)
      c.source.stop(now + 0.09)
      // A later stop would replace this one and could outlive the channel
      // reservation. Leave the fade and disconnect to the scheduled source.
      c.source = null
      c.until = Math.min(c.until, now + 0.1)
    }
  }
  silence() {
    this.clear()
    for (const l of this.loops.values()) {
      l.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05)
      this.release(l, this.ctx.currentTime + 0.3)
    }
  }
}
