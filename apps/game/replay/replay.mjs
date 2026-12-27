import { HZ, TICKS_PER_FRAME } from '#core/time.mjs'
import { RUN_FORMAT, BIND_FORMAT } from '#core/formats.mjs'
import { maxEvents, maxPerTick, maxTicks, motionSet, validateRun } from './schema.mjs'
import { changeBuddy } from '#game/world/fauna/buddy.mjs'
import { windDefault, renderLooks } from '#game/world/systems/weather.mjs'
import { Mood } from '#game/character/mood.mjs'
import { sample } from '#animation/motion.mjs'
import { unpackRoam } from '#game/life/places.mjs'
import { dining, unpackBowl } from '#game/life/bowl.mjs'
import { examples } from './examples.mjs'
import { Course, courseTags } from './course.mjs'
import { FieldReview, fits, openOrigin, packOrigin, saveField, restoreField } from './seek.mjs'

const copyCam = r => [r.yaw, r.angle, r.zoom, r.pan]
const same = (a, b) => a && a.every((v, i) => v === b[i])
// The live step gets the very numbers that go into the file. JSON has no -0,
// and to the left of due north is not to the right of it.
const tidy = v => Math.round(v * 1e4) / 1e4 + 0
// A dragged slider reports each stop. Within one step only the last one counts,
// even with another slider in between. A hand or a feather may only stand in
// for the row right before it: whatever came between has to stay between.
const strict = {
  pull: () => true,
  life: (a, b) => a[2] === '牵羽' && b[0] === '牵羽'
}
const loose = {
  soft: () => true,
  slider: (a, b) => a[2] === b[0],
  weather: (a, b) => a[2].preset === b[0].preset && a[2].cycle === b[0].cycle
}
function fold(rows, t, tag, args) {
  const n = rows.length - 1
  if (strict[tag]) {
    if (rows[n]?.[0] === t && rows[n][1] === tag && strict[tag](rows[n], args)) rows.pop()
  } else if (loose[tag])
    for (let i = n; rows[i]?.[0] === t; i--) {
      if (rows[i][1] !== tag) continue
      if (loose[tag](rows[i], args)) rows.splice(i, 1)
      else if (tag === 'slider') continue
      return
    }
}
export class Replay {
  constructor(w, legacyCoin) {
    this.legacyCoin = legacyCoin
    this.w = w
    this.kit = w.kit
    this.d = w.kit.d
    this.factory = { ...this.d.lib }
    this.run = null
    this.mode = ''
    this.t = 0
    this.free = false
    this.paused = false
    this.saved = null
    this.msg = ''
    this.example = null
    this.ticket = 0
    this.seeking = null
    this.review = null
    this.course = new Course()
    this.rows = []
    this.kept = null
    this.origin = null
    // True while a take from before 0.6 is on.
    this.aged = false
    // Where this version would have gone another way than the take did.
    this.strays = 0
    this.unsaved = false
    this.idle = () => {
      this.strays++
      return '等候'
    }
    this.d.event = this.kit.event = (...args) => this.note(...args)
  }
  get recording() {
    return this.mode === 'rec'
  }
  get playing() {
    return this.mode === 'play'
  }
  get life() {
    return this.kit.environment?.life
  }
  note(tag, ...args) {
    if (!this.recording) return
    const a = this.run.events
    fold(a, this.t, tag, args)
    // A frozen picture still takes orders. A take must stay readable.
    if (a.length >= maxEvents || this.t >= maxTicks || a.at(-maxPerTick)?.[0] === this.t) {
      this.stop()
      return
    }
    a.push([this.t, tag, ...args])
  }
  camera(a) {
    const rig = this.w.rig
    ;[rig.yaw, rig.angle, rig.zoom, rig.pan] = a
  }
  stand(q, progress) {
    const w = this.w,
      d = this.d,
      k = this.kit,
      s = k.s
    s.toggle(q.enabled)
    s.mix = +q.enabled
    s.soft = q.soft
    d.time = progress?.time ?? 0
    d.total = progress?.total ?? 0
    const m = d.mood
    Object.assign(m, new Mood())
    m.name = q.name
    m.auto = q.track
    m.values = { ...q.values }
    w.ui.moodIcon()
    k.environment?.air.reset(q.weather || windDefault)
    if (k.environment?.buddy) changeBuddy(k.environment.buddy, q.buddy || '独处')
    w.setStyle?.(q.style || renderLooks[0])
    k.reset({ x: q.x, z: q.z, yaw: q.yaw, y: q.y ?? undefined })
    if (progress?.scene) k.environment.restore(progress.scene)
    // A take without any mind of its own is older than the seeds.
    else k.environment?.life?.reset(q.life ?? {})
  }
  init(q, progress, live = false) {
    const w = this.w,
      k = this.kit
    w.input.clear()
    w.ui.close()
    w.ui.say('')
    if (k.s.active) k.release()
    k.pipe.delay = q.delay
    if (progress?.sim) restoreField(this, progress)
    else this.stand(q, progress)
    if (progress?.waveFrame) k.environment.waves.tex.set(progress.waveFrame)
    // Whoever starts to record goes on watching from where they are.
    if (!live) {
      w.rig.reset()
      this.camera(q.camera)
    }
    this.t = this.cursor = 0
    this.strays = 0
    this.paused = false
    this.free = false
    this.input = { x: 0, z: 0, cam: q.camera[0], fast: false }
    this.cam = q.camera
    this.prev = null
    this.elapsed = -1
    w.clearClock?.()
  }
  snapshot() {
    const { s, st, pipe } = this.kit,
      d = this.d,
      m = d.mood,
      w = this.w
    return {
      x: st.x,
      z: st.z,
      y: st.y,
      yaw: st.yaw,
      camera: copyCam(w.rig),
      enabled: s.enabled,
      soft: s.soft,
      delay: pipe.delay,
      life: this.kit.environment?.life?.start(),
      buddy: this.kit.environment?.buddy?.mode,
      weather: this.kit.environment?.air.options,
      style: w.styleName,
      name: m.name,
      track: m.auto,
      values: { ...m.values }
    }
  }
  // A hand on the kitten, or one about to throw something, can't be recorded
  // from the middle. Everything else can.
  handsOff() {
    this.w.offers?.cancel?.()
    this.w.input.clear()
    if (this.kit.s.active) this.kit.release()
  }
  // From this very moment on, whoever leads. The visit goes through the same
  // door as its replay will: both continue from the saved scene. `start` is a
  // plain summary, for builds that can't read that scene.
  record() {
    this.stop(false)
    this.handsOff()
    const d = this.d,
      start = this.snapshot(),
      row = saveField(this)
    const clips = {}
    for (const id of Object.keys(this.factory)) if (this.factory[id] !== d.lib[id]) clips[id] = d.lib[id]
    this.kept = this.run
    this.init(start, row, true)
    this.run = {
      format: RUN_FORMAT,
      hz: HZ,
      bind: BIND_FORMAT,
      motionSet,
      course: 1,
      start,
      origin: row ? packOrigin(row, d.lib.引金) : null,
      clips,
      steps: 0,
      events: []
    }
    this.cam = start.camera.map(tidy)
    if (this.life) this.course.open(this.life.q)
    this.mode = 'rec'
    this.render?.(true)
  }
  endCapture() {
    const { st } = this.kit
    this.run.steps = this.t
    while (this.run.events.at(-1)?.[0] >= this.t) this.run.events.pop()
    this.run.end = { x: st.x, z: st.z, a: st.yaw, id: st.id, t: st.t }
    // Nothing was recorded, so nothing is replaced.
    if (this.t) this.unsaved = true
    else this.run = this.kept
    this.kept = null
  }
  use(source) {
    const d = this.d
    for (const id of Object.keys(this.factory)) d.lib[id] = source[id] || this.factory[id]
    d.base = sample(d.lib.站立, 0)
    for (const key of ['慢走', '行走', '疾跑'])
      d.strides[key] = sample(d.lib[key], d.lib[key].end)['travel.forward']
  }
  // A built-in example borrows the transport. Leave the user's take,
  // edited action library and island progress intact, even after replay.
  preview(i) {
    if (this.mode || !examples[i]) return
    const { name, take } = examples[i]
    validateRun(take, this.factory)
    const k = this.kit,
      life = k.environment?.life?.q
    // A live pointer cannot be picked up again after the panel closes.
    if (k.s.active || life?.lead?.held) this.w.input.clear()
    if (k.s.active) k.release()
    // A manual pose returns standing. An activity needs the very same
    // displayed pose and queued steps as its next interaction marker.
    const progress =
      life?.auto || life?.task || life?.mode || life?.toy
        ? saveField(this)
        : { scene: k.environment?.save(), time: k.st.time, total: this.d.total }
    // A sip on an odd 120 Hz tick is in the solver, but the water is
    // drawn from the previous 60 Hz step until the next integration.
    if (progress?.scene?.memo.n % 2 && progress.scene.waves.live)
      progress.waveFrame = k.environment.waves.tex.slice()
    this.example = { name, run: this.run, back: this.snapshot(), progress }
    this.run = take
    this.play()
  }
  play() {
    if (this.playing && this.example) {
      this.cancelSeek()
      this.rewind()
      this.review.last = 0
      this.render?.(true)
      return
    }
    this.stop(false)
    if (!this.run) return
    validateRun(this.run, this.factory)
    const { run, life } = this,
      origin = openOrigin(run.origin)
    this.handsOff()
    const here = origin && saveField(this)
    if (here && !fits(here, origin)) throw Error('记录的起点无法读取')
    this.saved = {
      clips: { ...this.d.lib },
      lively: this.d.lively,
      delay: this.kit.pipe.delay,
      enabled: this.kit.s.enabled,
      visit: life?.start(),
      policy: life?.policy
    }
    this.origin = origin
    this.aged = run.motionSet !== motionSet
    // Only stock 引金 changed length. Leave the original take and any edits intact.
    const { clips } = run
    this.use(this.aged ? { 引金: this.legacyCoin, ...clips } : clips)
    // The choices are in the take. Nobody is asked again.
    if (life) life.policy = this.idle
    try {
      this.rewind()
    } catch (e) {
      this.leave()
      if (here) restoreField(this, here)
      throw Error('记录的起点无法读取', { cause: e })
    }
    this.mode = 'play'
    this.review = new FieldReview(this)
    this.render?.(true)
  }
  // To the first step of the take.
  rewind() {
    // A fresh start solves the standing pose and plants its paws in reset().
    // The first play must use the same motion set there as a later rewind.
    const lively = !this.aged
    this.d.lively = lively
    this.init(this.run.start, this.origin)
    // A saved field can overwrite or clear the flag as it is restored.
    if (this.origin) this.d.lively = lively
  }
  // Give back what playback had borrowed.
  leave() {
    const { life, saved } = this
    this.use(saved.clips)
    this.d.lively = saved.lively
    this.kit.pipe.delay = saved.delay
    // Unless somebody else has put one in meanwhile.
    if (life?.policy === this.idle) life.policy = saved.policy
    this.saved = this.origin = null
    this.aged = false
  }
  // The scene of the take stays, the visit goes on in it with its own seed, its
  // own memory of the garden and the choice of who leads.
  resume({ seed = null, skills = 0, turn, roam, ...visit }) {
    const { q } = this.life
    q.seed = seed
    q.skills = skills
    q.turn = Math.max(q.turn, turn)
    // Tricks seen in a film don't count as tricks done today.
    for (const key of ['coin', 'coins']) if (visit[key] !== undefined) q[key] = visit[key]
    // Nor is a meal in a film eaten here. It came out of another dish, and the
    // one at home is as it was left.
    if (dining(q.task)) this.life.interrupt(this.kit)
    q.bowl = unpackBowl(visit.bowl)
    q.helping = q.bowl.left
    if (roam) {
      q.roam = unpackRoam(roam)
      q.roam.since += q.seconds
      for (const m of Object.values(q.roam.seen)) m.at += q.seconds
    }
    if (q.sense.beat < 0) q.sense.beat = 0
    q.auto = this.w.control?.auto ?? q.auto
  }
  stop(panel = true, takeOver = false) {
    if (!this.mode) return
    const old = this.mode
    this.cancelSeek()
    this.review = null
    this.mode = ''
    this.paused = false
    if (old === 'rec') this.endCapture()
    if (old === 'play') {
      const { visit, enabled } = this.saved,
        { following } = this.d
      this.leave()
      if (this.kit.s.active) this.kit.release()
      // Soft physics in a film is the film's. An example gives back all of the
      // visit further down.
      if (!this.example) this.kit.s.toggle(enabled)
      this.d.destination = null
      this.d.demo = null
      // Only blend if we keep the displayed pose. Leaving an example
      // normally restores the original pose and its own transition.
      if (takeOver || !this.example) {
        if (this.d.following !== following) this.d.fade()
        if (visit) this.resume(visit)
      }
      if (this.example) {
        const { back: q, run, progress } = this.example
        this.example = null
        this.run = run
        if (!takeOver) this.init(q, progress)
        else {
          // Keep the live pose and camera under the hand, including momentum.
          const d = this.d,
            s = this.kit.s
          s.soft = q.soft
          s.toggle(q.enabled)
          Object.assign(d.mood, new Mood(), { name: q.name, auto: q.track, values: q.values })
          this.w.ui.moodIcon()
        }
        this.w.ui.refresh(true, true)
        this.w.ui.say('')
      }
    }
    this.render?.(true)
    if (panel) this.w.ui.open('tape', true)
  }
  takeOver() {
    if (this.playing) this.stop(false, true)
  }
  orbit() {
    if (this.playing) {
      this.free = true
      this.render?.(true)
    }
  }
  event(name, args) {
    const { kit: k, d, w } = this,
      m = d.mood,
      a = args[0]
    switch (name) {
      case 'input':
        this.input = { x: a, z: args[1], fast: args[2], cam: args[3], slow: args[6] ?? false }
        m.look[0] = args[4]
        m.look[1] = args[5]
        break
      case 'decision':
        if (k.environment?.life) k.environment.life.suggestion = a
        break
      case 'life':
        k.environment?.life?.command(a, k, { x: args[1], z: args[2], y: args[3] })
        break
      case 'offer':
        k.environment?.life?.offer?.(k, a)
        break
      case 'buddy':
        if (k.environment?.buddy) changeBuddy(k.environment.buddy, a)
        break
      case 'weather':
        k.environment?.air.change(a)
        break
      case 'style':
        w.setStyle?.(a)
        break
      case 'camera':
        this.cam = args
        if (!this.free) this.camera(args)
        break
      case 'go':
        k.reset(a)
        if (!this.free) w.rig.hard = true
        break
      case 'reset':
        break // old v1 marker
      case 'face':
        m.set(a)
        w.ui.moodIcon()
        break
      case 'slider':
        m.custom(...args)
        break
      case 'track':
        m.auto = a
        break
      case 'blink':
        m.blink = 0.21
        break
      case 'physics':
        k.s.toggle(a)
        break
      case 'soft':
        k.s.soft = a
        break
      case 'act':
        d.request(a)
        break
      case 'trial':
        d.preview(a)
        break
      case 'point': {
        const goal = d.point(...args)
        if (goal) w.fx.mark(goal.x, goal.z, goal.y)
        break
      }
      case 'grip':
        k.attach(a, args[1])
        d.destination = null
        break
      case 'pull':
        if (k.s.active) k.pull(...args)
        break
      case 'drop':
        if (k.s.active) k.release()
        break
    }
  }
  tick(keys) {
    const { w, d, kit } = this
    if (this.playing && Math.abs(keys.x || 0) + Math.abs(keys.z || 0) > 0.045) this.takeOver()
    if (!this.mode) return kit.tick(keys)
    const { life, rows, course } = this
    if (this.playing) {
      if (this.paused || this.t >= this.run.steps) return kit.st
      const a = this.run.events
      rows.length = 0
      while (this.cursor < a.length && a[this.cursor][0] === this.t) {
        const row = a[this.cursor++]
        if (courseTags.has(row[1])) rows.push(row)
        else this.event(row[1], row.slice(2))
      }
      // Nothing lay in the garden that a kitten of that time took notice of.
      if (this.aged && life) life.q.sense.beat = -Infinity
      keys = this.input
    } else {
      const { look } = d.mood
      for (let i = 0; i < 2; i++) look[i] = tidy(look[i])
      const input = [
        tidy(keys.x || 0),
        tidy(keys.z || 0),
        !!keys.fast,
        tidy(keys.cam ?? -0.082),
        ...look,
        !!keys.slow
      ]
      if (!same(this.prev, input)) {
        this.note('input', ...input)
        this.prev = input
      }
      const cam = copyCam(w.rig).map(tidy)
      if (!same(this.cam, cam)) {
        this.note('camera', ...cam)
        this.cam = cam
      }
      const [x, z, fast, heading, , , slow] = input
      keys = { x, z, fast, cam: heading, slow }
    }
    if (life) course.before(life.q)
    const state = kit.tick(keys)
    if (life && this.recording) course.read(life.q, d, d.event)
    else if (life && this.playing && this.run.course) this.strays += course.follow(kit, rows)
    this.t++
    if (this.playing) this.review?.add()
    if (this.playing && this.t >= this.run.steps) {
      this.paused = true
      this.render?.(true)
    }
    if (this.recording && this.t >= maxTicks) this.stop()
    return state
  }
  cancelSeek() {
    this.ticket++
    this.seeking = null
  }
  // Let pointer and keyboard events interrupt a long seek. Simulation
  // proceeds strictly in 120 Hz order, with no interpolation of meshes.
  async seek(value) {
    if (!this.playing || !Number.isFinite(value)) return false
    const target = Math.max(0, Math.min(Math.round(value), this.run.steps))
    const ticket = ++this.ticket
    this.seeking = target
    this.paused = true
    this.review.position(target)
    this.render?.()
    while (this.t < target) {
      const until = performance.now() + 13
      this.paused = false
      do this.tick({})
      while (this.t < target && performance.now() < until)
      this.paused = true
      if (this.t >= target) break
      this.render?.()
      await new Promise(resolve => requestAnimationFrame(resolve))
      if (ticket !== this.ticket || !this.playing) return false
    }
    this.seeking = null
    this.paused = true
    this.w.clearClock?.()
    this.w.ui.refresh(true, true)
    this.w.flush()
    this.render?.()
    return true
  }
  forward() {
    this.cancelSeek()
    if (!this.playing || this.t >= this.run.steps) return
    this.paused = false
    for (let j = 0; j < TICKS_PER_FRAME && this.t < this.run.steps; j++) this.tick({})
    this.paused = true
    this.w.flush()
    this.render?.(true)
  }
}
