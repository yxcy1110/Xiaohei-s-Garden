// Who leads the kitten. A visit always opens with the kitten on its own and
// the choice is never stored, so taking the lead once cannot leak into the
// next visit. Every direct order, whatever key, pointer or panel it comes
// from, has to pass leads(). Camera, weather and gifts don't.
export const ROAM = '自主活动'
export const LEAD = '手动带路'
const reminderGap = 7000

// Leave nothing behind that the player had set by hand. A held body, a route
// or a queued trick would otherwise act after the kitten is on its own again.
export function handBack(w) {
  const { kit, tape } = w,
    { d, s } = kit
  // Keep the live pose. An unfinished recording is kept as well.
  if (tape.mode) tape.stop(false, true)
  if (s.active) kit.release()
  d.destination = d.demo = null
  d.pending = ''
  if (d.mood.name !== '自然' || Object.keys(d.mood.values).length) d.mood.set('自然')
  d.mood.auto = true
  // Soft physics stays as chosen. A kitten on plain bones lives its day too.
  w.timeScale = 1
}

export class Control {
  constructor(w, auto) {
    this.w = w
    this.auto = auto
    this.watchers = []
    this.played = false
    this.reminded = -Infinity
    // The very first decision should not wait for a message to fade.
    const q = w.env.life.q
    q.auto = auto
    if (auto) q.wait = Math.min(q.wait, 0.3)
  }
  get mode() {
    return this.auto ? ROAM : LEAD
  }
  watch(fn) {
    this.watchers.push(fn)
  }
  // Only the settings panel offers this.
  change(mode) {
    const auto = mode === ROAM
    if ((!auto && mode !== LEAD) || auto === this.auto) return false
    const { w } = this
    w.basket.cancel()
    w.input.clear()
    if (auto) handBack(w)
    this.auto = auto
    w.env.life.command(auto ? '自主' : '手动', w.kit)
    for (const fn of this.watchers) fn(this.mode)
    return true
  }
  leads(now = performance.now()) {
    if (!this.auto) return true
    if (now - this.reminded > reminderGap) {
      this.reminded = now
      this.w.ui?.remind()
    }
    return false
  }
  // A take carries its own autonomy flag. Watching one must not change who
  // leads afterwards. Called ahead of the fixed steps.
  settle() {
    const { tape, env } = this.w
    if (this.played && !tape.playing) env.life.q.auto = this.auto
    this.played = tape.playing
  }
}
