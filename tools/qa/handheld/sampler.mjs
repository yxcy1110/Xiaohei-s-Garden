// Watches the running garden and only ever reads from it. Nothing is asked of
// the browser until a run begins, and nothing is left behind when it ends. The
// two calls it listens in on are the business of probe.mjs.
//
// A run is cut wherever play is known to stop, an open panel, a frozen picture,
// another app in front. A gap that spans such a cut is dropped and a short rest
// follows, so the time the page needs to find its feet is not blamed on the
// garden. A long gap that nobody announced is kept apart and reported.
import { probe } from './probe.mjs'

const settleMs = 1500, // before the first gap, for the panel to be gone
  returnMs = 500, // after every later cut
  blankMs = 3000, // beyond this a gap would drown every average
  pulseMs = 1000,
  patience = 15 // pulses without a picture until the run gives up

const number = v => (typeof v === 'number' ? v : NaN)

export function sampler({ host, garden, tell }) {
  let run = 0,
    active = false,
    handle = 0,
    phase = 'held',
    away = false,
    until = 0,
    goal = 0
  // Pictures are counted by the garden and by its renderer. Later versions may
  // draw a reflection on its own or skip a turn. Only both together are a new
  // picture. A counter that never moves is left out.
  let frames = NaN,
    renders = NaN,
    byFrames = false,
    byRenders = false
  // `prev` is the stamp of the last picture, `turn` that of the last callback.
  // Since that picture there were `own` callbacks, at most `wait` apart.
  let gaps, works, waits, count, span, prev, turn, wait, own, turns, left
  // `used` is what the garden spent on the last picture. It belongs to the gap
  // that picture opens, since it is what the next one may have to wait for.
  let calls, used
  const look = probe(host)
  let soft, plain, width, height, small, large
  let segments, pauses, losses, losing, drawn
  let blanks, blankMax, blankSum, blankLost
  // The garden's own counters, as last seen, and what they grew by in the run.
  const at = {},
    grown = {}
  let restarts

  const rendered = w => number(w.renderer?.info?.render?.frame)
  // Out of the player's hands. The graphics driver may never come back.
  const gone = w => !w || !!w.recovering || w.running === false
  const stopped = w =>
    gone(w) ||
    host.covered() ||
    !!(w.paused || w.freeze || w.photo || w.tape?.paused) ||
    w.tape?.seeking != null

  function follow(key, value, counted) {
    const step = value - at[key]
    at[key] = value
    if (!counted || Number.isNaN(step)) return
    // It began again from zero. What it gained since then is not known.
    if (step < 0) restarts++
    else grown[key] = (grown[key] ?? 0) + step
  }
  function glance(w, counted) {
    const pipe = w.kit?.pipe,
      late = number(pipe?.misses)
    follow('late', late, counted)
    // One pose is taken for every step of the simulation, in time or not.
    follow('poses', late + number(pipe?.hits), counted)
    follow('lost', number(w.lost), counted)
  }
  function blank(gap) {
    blanks++
    blankSum += gap
    blankMax = Math.max(blankMax, gap)
  }
  // `now` is left out where the page itself was put aside.
  function close(now) {
    if (phase === 'live') {
      if (prev && now - prev > blankMs) blank(now - prev)
      pauses++
    }
    if (phase !== 'held') look.detach()
    phase = 'held'
  }

  // The garden asks for its next turn while it draws. Asking later, from a task
  // of our own, puts this callback behind it. Then the clock at that point also
  // tells how long after the start of the frame the garden was done.
  function queue() {
    const id = run
    handle = host.raf(() => {
      host.later(() => {
        if (active && id === run) handle = host.raf(loop)
      }, 0)
    })
  }

  function loop(stamp) {
    const w = garden(),
      lost = !!w?.recovering
    if (lost && !losing) losses++
    losing = lost
    if (away || stopped(w)) {
      const before = phase
      close(stamp)
      if (before === 'live') tell('held')
      handle = host.raf(loop)
      return
    }
    if (phase === 'held') {
      phase = 'rest'
      until = stamp + (segments ? returnMs : settleMs)
      frames = number(w.frames)
      renders = rendered(w)
      byFrames = byRenders = false
      look.attach(w)
      tell('rest')
      queue()
      return
    }
    if (phase === 'rest') {
      if (number(w.frames) !== frames && !Number.isNaN(frames)) byFrames = true
      if (rendered(w) !== renders && !Number.isNaN(renders)) byRenders = true
      if (stamp >= until && (byFrames || byRenders)) {
        phase = 'live'
        segments++
        drawn++
        prev = wait = own = 0
        turn = stamp
        frames = number(w.frames)
        renders = rendered(w)
        used = NaN
        look.open(stamp)
        tell('live', left)
      }
      handle = host.raf(loop)
      return
    }
    measure(w, stamp)
    if (active) handle = host.raf(loop)
  }

  function measure(w, stamp) {
    const f = number(w.frames),
      r = rendered(w)
    const fresh = (!byFrames || f !== frames) && (!byRenders || r !== renders)
    frames = f
    renders = r
    own++
    wait = Math.max(wait, stamp - turn)
    turn = stamp
    look.follow(w)
    if (!fresh) return
    const opening = used
    used = look.take()
    drawn++
    const gap = stamp - prev,
      first = !prev
    // A callback can carry the stamp of the turn before it.
    if (!first && gap <= 0) return
    const longest = wait,
      took = own
    prev = stamp
    wait = own = 0
    if (first) return glance(w, false)
    if (gap > blankMs) {
      const before = at.lost
      blank(gap)
      glance(w, false)
      blankLost += Math.max(0, at.lost - before) || 0
    } else {
      glance(w, true)
      gaps[count] = gap
      waits[count] = longest
      works[count] = Math.max(0, host.now() - stamp)
      calls[count] = opening
      count++
      span += gap
      turns += took
    }
    const on = w.kit?.s?.enabled
    if (on === true) soft++
    else if (on === false) plain++
    const canvas = w.renderer?.domElement
    if (canvas && (canvas.width !== width || canvas.height !== height)) {
      width = canvas.width
      height = canvas.height
      if (!large || width * height > large[0] * large[1]) large = [width, height]
      if (!small || width * height < small[0] * small[1]) small = [width, height]
    }
    // A blank takes as much off the clock as the longest gap that still counts.
    // A nap of the phone doesn't end the run and a row of them can't stretch it.
    const rest = goal - span - blanks * blankMs
    if (rest <= 0 || count === gaps.length) return finish('full')
    // A new line on the tag every ten seconds, none in between.
    const tens = Math.ceil(rest / 10000) * 10
    if (tens !== left) tell('live', (left = tens))
  }

  // A second hand of its own, since a garden that stopped drawing may take the
  // callbacks with it. Whatever the player stopped may take as long as it likes.
  function pulse(id, known, still) {
    host.later(() => {
      if (!active || id !== run) return
      const w = garden(),
        waiting = !away && (gone(w) || !stopped(w))
      still = waiting && drawn === known ? still + 1 : 0
      if (still < patience) pulse(id, drawn, still)
      else finish(w?.recovering ? 'lost' : 'still')
    }, pulseMs)
  }

  function leave() {
    away = host.hidden()
    const before = phase
    close()
    if (before === 'live') tell('held')
  }

  function start(seconds) {
    if (active) return false
    run++
    active = true
    goal = seconds * 1000
    // One block for the whole run, up to 240 pictures a second. The loop itself
    // must not give the collector anything to do.
    gaps = new Float32Array(Math.ceil(seconds * 240) + 60)
    works = new Float32Array(gaps.length)
    waits = new Float32Array(gaps.length)
    calls = new Float32Array(gaps.length)
    // At most 150 poses a second, so there is room for all of them.
    look.start(gaps.length)
    count = span = prev = turn = wait = own = turns = 0
    soft = plain = width = height = 0
    segments = pauses = losses = drawn = restarts = 0
    losing = false
    blanks = blankMax = blankSum = blankLost = 0
    for (const key of ['late', 'poses', 'lost']) {
      at[key] = NaN
      grown[key] = null
    }
    small = large = null
    left = Math.ceil(seconds / 10) * 10
    phase = 'held'
    away = host.hidden()
    host.watch(leave)
    tell('held')
    queue()
    pulse(run, 0, 0)
    return true
  }
  function finish(why = 'early') {
    if (!active) return null
    const before = phase
    // Whatever ended the run early may have come in the middle of a gap.
    close(why === 'full' ? undefined : host.now())
    if (before === 'live') pauses--
    active = false
    host.cancel(handle)
    host.unwatch(leave)
    const out = {
      why,
      gaps: gaps.slice(0, count),
      works: works.slice(0, count),
      waits: waits.slice(0, count),
      calls: calls.slice(0, count),
      ...look.result(),
      turns,
      pauses,
      losses,
      blanks,
      blankMax,
      blankSum,
      blankLost,
      late: grown.late,
      poses: grown.poses,
      lost: grown.lost,
      restarts,
      physics: soft && plain ? 'mixed' : soft ? 'on' : plain ? 'off' : '',
      canvas: large,
      canvasLow: small && large && String(small) !== String(large) ? small : null
    }
    gaps = works = waits = calls = null
    tell('done', out)
    return out
  }
  return {
    start,
    finish,
    get active() {
      return active
    },
    get waiting() {
      return active && !count
    }
  }
}

// The few things of a real browser the loop needs. Tests bring their own.
export function browserHost(win, doc) {
  const panel = doc.getElementById('panel')
  const events = [
    [doc, 'visibilitychange'],
    [win, 'pagehide'],
    [win, 'pageshow']
  ]
  return {
    raf: fn => win.requestAnimationFrame(fn),
    cancel: id => win.cancelAnimationFrame(id),
    later: (fn, wait) => win.setTimeout(fn, wait),
    now: () => win.performance.now(),
    hidden: () => doc.hidden,
    covered: () => !!panel && !panel.hidden,
    // The browser's own list of moments when the page was held up for 50 ms or
    // more in one go. Chromium keeps one, others don't and the run goes without.
    longTasks(take) {
      const Observer = win.PerformanceObserver
      if (!Observer?.supportedEntryTypes?.includes('longtask')) return null
      try {
        const list = new Observer(news => take(news.getEntries()))
        list.observe({ type: 'longtask' })
        return { flush: () => take(list.takeRecords()), stop: () => list.disconnect() }
      } catch {
        return null
      }
    },
    watch: fn => events.forEach(([on, name]) => on.addEventListener(name, fn)),
    unwatch: fn => events.forEach(([on, name]) => on.removeEventListener(name, fn))
  }
}
