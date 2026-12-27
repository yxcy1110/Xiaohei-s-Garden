// Runs inside the ordinary offline page and only reads. Installed once the
// garden is running, so its callback always follows the game's own one: `gap`
// is the time from one finished frame to the next, `work` the time from the
// start of the browser frame until the garden was drawn.
//
// The run is cut into segments, ordinary windows and stretches of evidence.
// They share their end points and every gap belongs to exactly one of them, the
// one it began in. Nothing is dropped, so the gaps of a segment add up to its
// length. Everything kept between two cuts has a fixed or a per-second size.
//
// `soft` is how the soft body should stay all along: on, or off on a handset.
export function watchGarden({ limit, soft = true, near = 30, slow = 50, kept = 60, plates = 120 }) {
  const w = window.meadow,
    bins = 5000 // of 0.1 ms, the resolution of the page's clock
  const now = () => performance.now(),
    round = (v, k = 10) => Math.round(v * k) / k
  const gaps = new Uint32Array(bins),
    works = new Uint32Array(bins),
    ring = new Float64Array(near * 5)
  const columns = [
    'at',
    'tick',
    'life',
    'frames',
    'ticket',
    'contacts',
    'gap',
    'work',
    'queue',
    'pending',
    'jobs',
    'pool',
    'bowl',
    'cool',
    'x',
    'z',
    'audio',
    'volume',
    'flipped',
    'task',
    'act'
  ]
  const origin = now(),
    context = { lost: 0, restored: 0 }
  let seg = null,
    request = null,
    done = false,
    drawn = w.frames,
    prev = 0,
    next = 0,
    idle = 0,
    jumped = 0,
    peakGap = 0,
    peakWork = 0
  addEventListener('webglcontextlost', () => context.lost++, true)
  addEventListener('webglcontextrestored', () => context.restored++, true)

  // ---- the query ticket of the self contact ------------------------------------
  const ticket = { peak: null, last: null, tick: 0, over: false, count: 0 },
    slots = { used: 0 }
  let events = [],
    trail = null
  // Marks newer than the counter itself. After an honest restart there are none.
  const stale = self => {
    if (!self.seen) return null
    let n = 0
    for (const v of self.seen) if (v > self.ticket) n++
    return n
  }
  function follow(t, gap, work) {
    const { kit } = w,
      self = kit.s.self
    if (!Number.isFinite(self?.ticket)) return
    const v = self.ticket,
      tick = kit.st.tick
    const rolled = ticket.last !== null && v < ticket.last,
      over = v > limit && !ticket.over
    if (trail) {
      trail.after.push([tick, v, round(gap), round(work), self.count])
      if (trail.after.length >= near) {
        trail.settled = { stale: stale(self), body: kit.s.volume(), failed: !!kit.s.failed }
        trail = null
      }
    }
    if (rolled || over) {
      ticket.count++
      if (events.length < 20) {
        const before = []
        for (let i = Math.max(0, slots.used - near); i < slots.used; i++) {
          const j = (i % near) * 5
          before.push(Array.from(ring.subarray(j, j + 5)))
        }
        trail = {
          kind: rolled ? 'roll' : 'over',
          at: round(t - origin),
          segment: seg.kind,
          from: { tick: ticket.tick, ticket: ticket.last },
          to: { tick, ticket: v },
          peak: ticket.peak,
          stale: stale(self),
          body: kit.s.volume(),
          columns: ['tick', 'ticket', 'gap', 'work', 'contacts'],
          before,
          after: [[tick, v, round(gap), round(work), self.count]],
          settled: null
        }
        events.push(trail)
      }
    }
    if (over) ticket.over = true
    if (rolled && v <= limit) ticket.over = false
    if (ticket.peak === null || v > ticket.peak) ticket.peak = v
    if (seg.ticket === null || v > seg.ticket) seg.ticket = v
    const j = (slots.used++ % near) * 5
    ring[j] = tick
    ring[j + 1] = v
    ring[j + 2] = round(gap)
    ring[j + 3] = round(work)
    ring[j + 4] = self.count
    ticket.last = v
    ticket.tick = tick
  }

  // ---- the bowl --------------------------------------------------------------------
  // Two bites fit into one second. So look at every frame, but keep only the
  // readings right before and right after something other than the countdown.
  const plate = { at: 0, life: 0, left: 0, cool: 0, way: 0, task: '' }
  function serve(t, q) {
    Object.assign(plate, { at: t, life: q.seconds, left: q.bowl.left, cool: q.bowl.cool })
    plate.task = q.task?.id ?? '休息'
  }
  function note() {
    if (seg.food.length >= plates) seg.spilt++
    else
      seg.food.push([
        round((plate.at - origin) / 1000, 1e3),
        round(plate.life, 1e3),
        round(plate.left, 1e4),
        round(plate.cool, 1e3),
        plate.task
      ])
  }
  function taste(t, q) {
    const { left, cool } = q.bowl,
      way = Math.sign(left - plate.left)
    const turned = way < 0 || way !== plate.way || cool > plate.cool || !cool !== !plate.cool
    if (turned) note()
    serve(t, q)
    plate.way = way
    if (turned) note()
  }

  // ---- the browser's own account of long frames ------------------------------------
  // Chromium times every frame beyond 50 ms by itself: how long the animation
  // callbacks ran, which is the garden, and all other scripts before the picture.
  // It arrives a little later, so the last frame of a segment may stay without.
  function explain(list) {
    for (const e of list)
      for (const row of seg?.long ?? []) {
        const t = origin + row.at * 1000
        if (row.script !== null || t < e.startTime - 1 || t > e.startTime + e.duration + 1) continue
        const drawing = s => s.invokerType === 'user-callback' && /FrameRequest/.test(s.invoker)
        const time = keep => round(e.scripts.filter(keep).reduce((n, s) => n + s.duration, 0))
        row.script = time(drawing)
        row.other = time(s => !drawing(s))
      }
  }
  const reports =
    typeof PerformanceObserver === 'function' &&
    PerformanceObserver.supportedEntryTypes.includes('long-animation-frame')
      ? new PerformanceObserver(list => explain(list.getEntries()))
      : null
  reports?.observe({ type: 'long-animation-frame' })

  // ---- once a second -------------------------------------------------------------
  function sample(t) {
    const { kit } = w,
      { st, pipe, s } = kit,
      { q } = w.env.life,
      body = s.volume()
    seg.rows.push([
      round((t - origin) / 1000, 1e3),
      st.tick,
      round(q.seconds, 1e3),
      w.frames,
      s.self?.ticket ?? null,
      s.self?.count ?? null,
      round(peakGap),
      round(peakWork),
      pipe.queue.length,
      pipe.pending.size,
      pipe.jobs.reduce((n, j) => n + j.count, 0),
      pipe.pool.length,
      round(q.bowl.left, 1e4),
      round(q.bowl.cool, 1e3),
      round(st.x, 1e3),
      round(st.z, 1e3),
      round(w.sound.graph?.ctx.currentTime ?? 0, 1e3),
      round(body.ratio, 1e5),
      body.flipped,
      q.task?.id ?? '休息',
      st.id
    ])
    peakGap = peakWork = 0
    next = t + 1000
  }

  // ---- segments --------------------------------------------------------------------
  function counters() {
    const { kit } = w,
      { q } = w.env.life,
      { played, dropped } = w.sound.info()
    return {
      tick: kit.st.tick,
      life: q.seconds,
      frames: w.frames,
      lost: w.lost,
      hits: kit.pipe.hits,
      misses: kit.pipe.misses,
      ticket: kit.s.self?.ticket ?? null,
      serial: kit.s.self?.serial ?? null,
      contacts: kit.s.self?.count ?? null,
      audio: w.sound.graph?.ctx.currentTime ?? 0,
      played,
      dropped,
      turn: q.turn,
      deeds: q.deedNo,
      wins: { ...q.wins }
    }
  }
  function state() {
    const { kit, renderer, env } = w,
      { q } = env.life,
      { air } = env,
      gl = renderer.getContext(),
      { memory, programs, render } = renderer.info
    let nodes = 0
    w.scene.traverse(() => nodes++)
    return {
      three: { geometries: memory.geometries, textures: memory.textures, programs: programs.length },
      draw: { calls: render.calls, triangles: render.triangles },
      nodes,
      elements: document.querySelectorAll('*').length,
      entries: performance.getEntries().length,
      lists: { gifts: q.gifts.length, deeds: q.deeds.length, ripples: q.ripples.length },
      sound: w.sound.info(),
      worker: { ...kit.pipe.info, delay: kit.pipe.delay },
      failed: !!kit.s.failed,
      physics: kit.s.enabled,
      view: [gl.drawingBufferWidth, gl.drawingBufferHeight],
      scene: [air.preset, air.season, air.time, w.styleName],
      context: { ...context, gone: gl.isContextLost() },
      bowl: { ...q.bowl },
      spot: [round(kit.st.x, 1e3), round(kit.st.z, 1e3)],
      task: q.task?.id ?? '休息',
      act: kit.st.id
    }
  }
  function open(kind, t) {
    gaps.fill(0)
    works.fill(0)
    peakGap = peakWork = idle = jumped = 0
    next = t + 1000
    seg = {
      kind,
      from: t,
      date: Date.now(),
      begin: counters(),
      ticket: null,
      count: 0,
      sum: 0,
      worst: null,
      own: [0, 0],
      big: [{}, {}],
      over: { 33: 0, 50: 0, 100: 0 },
      long: [],
      food: [],
      spilt: 0,
      tasks: {},
      odd: {},
      rows: []
    }
    // Each segment opens with what the one before it closed on.
    serve(t, w.env.life.q)
    note()
  }
  const spread = (hist, big) => {
    const out = {}
    for (let i = 0; i < bins; i++) if (hist[i]) out[(i / 10).toFixed(1)] = hist[i]
    return Object.assign(out, big)
  }
  function seal(t, last) {
    sample(t)
    explain(reports?.takeRecords() ?? [])
    // One that is still collecting its next frames goes out with the next cut.
    const ready = events.filter(e => last || e !== trail)
    events = events.filter(e => !ready.includes(e))
    const { big, ...rest } = seg
    return {
      ...rest,
      origin,
      from: rest.from - origin,
      to: t - origin,
      wall: Date.now() - seg.date,
      end: counters(),
      state: state(),
      idle,
      jumped,
      gaps: spread(gaps, big[0]),
      works: spread(works, big[1]),
      counter: { peak: ticket.peak, limit, events: ready, count: ticket.count },
      columns
    }
  }

  // ---- every drawn frame -------------------------------------------------------------
  const tally = (hist, big, v) => {
    const i = Math.round(v * 10)
    if (i < bins) hist[i]++
    else big[(i / 10).toFixed(1)] = (big[(i / 10).toFixed(1)] || 0) + 1
  }
  const flag = (name, on) => {
    if (on) seg.odd[name] = (seg.odd[name] || 0) + 1
  }
  function frame(stamp) {
    if (done) return
    requestAnimationFrame(frame)
    const t = now()
    if (w.frames === drawn) {
      idle++
      return
    }
    if (seg && w.frames !== drawn + 1) jumped++
    drawn = w.frames
    if (seg) {
      const gap = t - prev,
        work = Math.max(0, t - stamp),
        { q } = w.env.life,
        task = q.task?.id ?? '休息'
      seg.count++
      seg.sum += gap
      tally(gaps, seg.big[0], gap)
      tally(works, seg.big[1], work)
      if (gap > peakGap) peakGap = gap
      if (work > peakWork) peakWork = work
      seg.tasks[task] = (seg.tasks[task] || 0) + gap
      if (gap > 33.4) seg.over[33]++
      if (gap > slow) {
        seg.over[50]++
        if (gap > 100) seg.over[100]++
      }
      if (gap > slow || !seg.worst || gap > seg.worst.gap) {
        const row = {
          at: round((t - origin) / 1000, 1e3),
          gap: round(gap),
          work: round(work),
          tick: w.kit.st.tick,
          task,
          stage: q.task?.stage ?? '',
          act: w.kit.st.id,
          lost: w.lost,
          misses: w.kit.pipe.misses,
          script: null,
          other: null
        }
        if (gap > slow && seg.long.length < kept) seg.long.push(row)
        if (!seg.worst || gap > seg.worst.gap) seg.worst = row
      }
      flag('页面隐藏', document.hidden)
      flag('不在自主活动', !w.control.auto || !q.auto)
      flag('录制或回放', !!w.tape?.mode)
      flag('暂停', w.paused || w.freeze)
      flag('变速', w.timeScale !== 1)
      flag(soft ? '关闭物理' : '打开物理', w.kit.s.enabled !== soft)
      follow(t, gap, work)
      taste(t, q)
      if (t >= next) sample(t)
    }
    prev = t
    if (request) turn(t)
    // What watching costs. Closing a segment is booked on the one after it.
    if (!seg) return
    const own = now() - t
    seg.own[0] += own
    if (own > seg.own[1]) seg.own[1] = own
  }
  function turn(t) {
    const { kind, resolve } = request
    request = null
    const row = seg && seal(t, !kind)
    if (kind) open(kind, t)
    else done = true
    resolve(row)
  }
  requestAnimationFrame(frame)
  // Ends the segment at the next finished frame and starts one of another kind
  // there. Without a kind the watch is over.
  window.gardenWatch = {
    cut: kind => new Promise(resolve => (request = { kind, resolve }))
  }
}
