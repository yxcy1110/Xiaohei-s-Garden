// Installed before the offline page starts. No timing hooks ship in the game.
export function observeFrames(trace) {
  const rows = [],
    long = [],
    events = [],
    opening = [],
    input = [],
    first = [],
    grabs = [],
    pending = []
  const now = () => performance.now()
  const inputSupported = PerformanceObserver.supportedEntryTypes.includes('event')
  if (trace && inputSupported) {
    const observer = new PerformanceObserver(list => {
      for (const e of list.getEntries()) {
        if (!['keydown', 'keyup', 'pointerdown', 'pointerup', 'click'].includes(e.name)) continue
        const { name, startTime, processingStart, processingEnd, duration, interactionId } = e
        input.push({ name, startTime, processingStart, processingEnd, duration, interactionId })
      }
    })
    observer.observe({ type: 'event', buffered: true, durationThreshold: 16 })
  }
  const supported = PerformanceObserver.supportedEntryTypes.includes('long-animation-frame')
  if (supported) {
    const observer = new PerformanceObserver(list => {
      for (const entry of list.getEntries()) {
        const { startTime, duration, blockingDuration, renderStart } = entry
        const scripts = entry.scripts.map(s => [s.sourceFunctionName, s.startTime, s.duration])
        long.push({ startTime, duration, blockingDuration, renderStart, scripts })
      }
    })
    observer.observe({ type: 'long-animation-frame', buffered: true })
  }
  let phase = '首屏',
    done = false,
    initial,
    lastEnd,
    lastStamp,
    pause,
    gpu,
    ext,
    cpu,
    query,
    disjoint = 0,
    skipped = 0
  const mark = name => {
    phase = name
    events.push([name, now()])
  }
  document.addEventListener('visibilitychange', e =>
    events.push([document.visibilityState, now(), e.isTrusted])
  )
  function watch(owner, key, name) {
    const fn = owner?.[key]
    if (typeof fn !== 'function') return
    owner[key] = function (...args) {
      if (!cpu) return fn.apply(this, args)
      const t = now()
      try {
        return fn.apply(this, args)
      } finally {
        cpu[name] = (cpu[name] ?? 0) + now() - t
      }
    }
  }
  function setup(w) {
    const { kit, renderer } = w
    gpu = renderer.getContext()
    ext = gpu.getExtension('EXT_disjoint_timer_query_webgl2')
    watch(kit, 'tick', 'tick')
    watch(kit.s, 'tick', 'physics')
    watch(kit.s.body, 'advance', 'body')
    watch(kit.s.ground, 'prepare', 'prepare')
    watch(kit.s.ground, 'solve', 'ground')
    watch(kit.s.self, 'solve', 'contact')
    watch(kit.pipe, 'push', 'pose')
    watch(w.env.life, 'step', 'life')
    watch(kit.d.trail, 'find', 'path')
    watch(w.env, 'tick', 'environment')
    watch(w.env.waves, 'center', 'waveCenter')
    watch(w.env.waves, 'advance', 'waves')
    watch(w.env.mist, 'advance', 'flow')
    watch(w.sound, 'hear', 'sound')
    watch(w.land?.pond, 'update', 'pond')
    watch(w.mist, 'render', 'mist')
    watch(kit, 'skin', 'skin')
    watch(w, 'draw', 'draw')
    watch(renderer, 'render', 'render')
    watch(w.ui, 'refresh', 'ui')
    // A pointer grab normally arrives outside animate(). It can build
    // contact rows before the first simulation tick even starts.
    const attach = kit.attach
    kit.attach = function (...args) {
      const previous = cpu
      cpu = {}
      const start = now()
      try {
        return attach.apply(this, args)
      } finally {
        grabs.push({
          phase,
          frame: w.frames,
          start,
          main: now() - start,
          prepare: cpu.prepare,
          whole: kit.s.body.carry
        })
        cpu = previous
      }
    }
    const draw = w.draw
    if (ext)
      w.draw = function (...args) {
        if (!cpu || query || pending.length >= 16) return draw.apply(this, args)
        query = gpu.createQuery()
        if (!query) return draw.apply(this, args)
        gpu.beginQuery(ext.TIME_ELAPSED_EXT, query)
        try {
          return draw.apply(this, args)
        } finally {
          gpu.endQuery(ext.TIME_ELAPSED_EXT)
        }
      }
    // Only the first use of a foreground pass is interesting. A linked
    // program can acquire another vertex input layout at draw time.
    for (const { sketch } of w.nearby.list) {
      if (!sketch) continue
      const old = sketch.onBeforeRender
      sketch.onBeforeRender = function (...args) {
        const attr = this.geometry.attributes.piece
        first.push({
          frame: w.frames,
          mesh: this.name,
          type: attr?.array.constructor.name,
          size: attr?.itemSize
        })
        this.onBeforeRender = old
        return old.apply(this, args)
      }
    }
  }
  function clearQueries() {
    for (const { query } of pending) gpu.deleteQuery(query)
    pending.length = 0
  }
  function poll() {
    if (!pending.length || !gpu.getQueryParameter(pending[0].query, gpu.QUERY_RESULT_AVAILABLE)) return
    if (gpu.getParameter(ext.GPU_DISJOINT_EXT)) {
      disjoint += pending.length
      clearQueries()
      return
    }
    const { query, row } = pending.shift()
    row.gpu = gpu.getQueryParameter(query, gpu.QUERY_RESULT) / 1e6
    gpu.deleteQuery(query)
  }
  const raf = window.requestAnimationFrame.bind(window)
  // The other RAF users include Playwright's waiter and our route driver.
  // Measuring those too can duplicate queries and overwrite a real sample.
  window.requestAnimationFrame = fn => {
    if (fn.name !== 'animate') return raf(fn)
    const scheduled = !done && !rows.length ? now() : null
    return raf(stamp => {
      const w = window.meadow
      if (done || !w?.running) return fn(stamp)
      if (pause?.until) {
        if (now() >= pause.until) {
          pause.until = 0
          document.dispatchEvent(new Event('visibilitychange'))
        }
        return window.requestAnimationFrame(fn)
      }
      const { kit, frames: frame } = w
      const entered = scheduled === null ? null : now()
      if (trace && !gpu) setup(w)
      initial ??= { end: now(), hits: kit.pipe.hits, misses: kit.pipe.misses, lost: w.lost }
      const tick = kit.st.tick
      query = null
      if (trace) cpu = {}
      if (pending.length >= 6) poll()
      const at = now()
      fn(stamp)
      const end = now()
      const detail = cpu
      cpu = null
      // Keep even the initial stale callbacks, but never count those as
      // game frames or fold the initial static draw into the first interval.
      if (scheduled !== null && !rows.length)
        opening.push({ scheduled, stamp, entered, start: at, end, advanced: frame !== w.frames })
      if (frame === w.frames) {
        if (query) gpu.deleteQuery(query)
        return
      }
      const { task } = w.env.life.q
      const row = {
        frame,
        phase,
        end,
        interval: lastEnd === undefined ? null : end - lastEnd,
        raf: lastStamp === undefined ? null : stamp - lastStamp,
        main: end - at,
        steps: kit.st.tick - tick,
        hits: kit.pipe.hits,
        misses: kit.pipe.misses,
        lost: w.lost,
        action: kit.st.id,
        carried: kit.s.body.carry,
        task: task?.id,
        stage: task?.stage,
        weather: w.env.air.preset,
        zoom: w.rig.zoom,
        calls: w.renderer.info.render.calls,
        triangles: w.renderer.info.render.triangles
      }
      if (trace) row.cpu = detail
      if (query) pending.push({ query, row })
      else if (ext) skipped++
      rows.push(row)
      lastEnd = end
      lastStamp = stamp
      if (pause) {
        pause.resolve()
        pause = null
      }
    })
  }
  window.frameProbe = {
    mark,
    events,
    simulatePause(ms) {
      mark('模拟后台间隔')
      return new Promise(resolve => {
        pause = { until: now() + ms, resolve }
      })
    },
    async finish() {
      done = true
      const result = {
        worker: { ...window.meadow.kit.pipe.info },
        lost: window.meadow.lost,
        failed: window.meadow.kit.s.failed,
        physics: window.meadow.kit.s.enabled
      }
      const start = now()
      while (pending.length && now() - start < 500) {
        await new Promise(raf)
        poll()
      }
      skipped += pending.length
      clearQueries()
      const marks = performance.getEntriesByType('mark').map(e => [e.name, e.startTime])
      return {
        origin: performance.timeOrigin,
        initial,
        result,
        marks,
        events,
        opening,
        input,
        inputSupported: trace ? inputSupported : null,
        first,
        grabs,
        rows,
        long,
        longSupported: supported,
        gpuSupported: trace ? !!ext : null,
        disjoint,
        skipped
      }
    }
  }
}
