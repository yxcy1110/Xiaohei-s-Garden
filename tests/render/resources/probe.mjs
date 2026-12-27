// Installed before the offline application. Never keep the GL objects alive
// for the sake of auditing them. A retired handle, an implicitly collected
// wrapper and a handle still held by the page are three different things.
export function installProbe() {
  const gl = WebGL2RenderingContext.prototype
  const tracked = new WeakMap()
  const objects = {}
  let lost = 0
  addEventListener('webglcontextlost', () => lost++, true)
  for (const kind of [
    'Texture',
    'Buffer',
    'Program',
    'Shader',
    'Framebuffer',
    'Renderbuffer',
    'VertexArray',
    'Sampler',
    'Query',
    'TransformFeedback',
    'Sync'
  ]) {
    const make = kind === 'Sync' ? 'fenceSync' : 'create' + kind
    const drop = 'delete' + kind
    const create = gl[make],
      remove = gl[drop]
    const held = new Set()
    const row = (objects[kind] = { made: 0, deleted: 0, collected: 0, peak: 0, held })
    gl[make] = function (...args) {
      const obj = create.apply(this, args)
      if (obj) {
        const ref = new WeakRef(obj)
        tracked.set(obj, ref)
        held.add(ref)
        row.made++
        row.peak = Math.max(row.peak, held.size)
      }
      return obj
    }
    gl[drop] = function (obj) {
      remove.call(this, obj)
      if (held.delete(tracked.get(obj))) row.deleted++
    }
  }
  // Logical buffer store sizes requested by the engine. They are not a VRAM reading.
  const bind = gl.bindBuffer,
    allocate = gl.bufferData,
    contexts = new WeakMap()
  let untrackedStores = 0
  gl.bindBuffer = function (target, buffer) {
    bind.call(this, target, buffer)
    let bound = contexts.get(this)
    if (!bound) contexts.set(this, (bound = new Map()))
    bound.set(target, tracked.get(buffer))
  }
  gl.bufferData = function (target, data, ...args) {
    allocate.call(this, target, data, ...args)
    const ref = contexts.get(this)?.get(target)
    if (!ref) {
      untrackedStores++
      return
    }
    const [, offset = 0, length] = args
    const unit = data?.BYTES_PER_ELEMENT || 1
    ref.bytes =
      typeof data === 'number' ? data : length ? length * unit : (data?.byteLength || 0) - offset * unit
  }
  const pending = { timeout: new Set(), interval: new Set(), frame: new Set() }
  for (const [kind, start, stop] of [
    ['timeout', 'setTimeout', 'clearTimeout'],
    ['interval', 'setInterval', 'clearInterval'],
    ['frame', 'requestAnimationFrame', 'cancelAnimationFrame']
  ]) {
    const schedule = window[start].bind(window),
      cancel = window[stop].bind(window)
    window[start] = (fn, ...args) => {
      if (typeof fn !== 'function') return schedule(fn, ...args)
      const id = schedule(
        kind === 'interval'
          ? fn
          : function (...values) {
              pending[kind].delete(id)
              return fn.apply(this, values)
            },
        ...args
      )
      pending[kind].add(id)
      return id
    }
    window[stop] = id => {
      if (kind === 'frame') pending.frame.delete(id)
      else {
        pending.timeout.delete(id)
        pending.interval.delete(id)
      }
      cancel(id)
    }
  }

  const targets = new Set(),
    roles = {}
  // A setSize() can release a target's GL attachments and reuse the same
  // JS target later. Count these releases separately from JS collection.
  function attach() {
    const w = window.meadow,
      r = w.renderer,
      set = r.setRenderTarget
    let foreground = false
    const sort = w.nearby.sort
    w.nearby.sort = function (...args) {
      foreground = true
      try {
        return sort.apply(this, args)
      } finally {
        foreground = false
      }
    }
    r.setRenderTarget = function (target, ...args) {
      if (target) {
        if (!tracked.has(target)) {
          const role =
            target === w.sun.shadow.map
              ? 'shadow'
              : target === w.mist.target
                ? 'mist'
                : target === w.land.pond.mirror.rt
                  ? 'water'
                  : foreground
                    ? 'front'
                    : target.depthTexture
                      ? 'color'
                      : 'other'
          const stat = (roles[role] ??= { created: 0, released: 0, uses: 0 })
          stat.created++
          const ref = new WeakRef(target)
          ref.role = role
          targets.add(ref)
          tracked.set(target, ref)
          target.addEventListener('dispose', () => {
            stat.released++
            ref.released = true
          })
        }
        const ref = tracked.get(target)
        ref.released = false
        roles[ref.role].uses++
      }
      return set.call(this, target, ...args)
    }
  }

  function read() {
    const w = window.meadow,
      r = w.renderer,
      context = r.getContext()
    const handles = {}
    let bufferBytes = 0
    for (const [kind, row] of Object.entries(objects)) {
      const { held, ...stats } = row
      for (const ref of held) {
        if (!ref.deref()) {
          held.delete(ref)
          row.collected++
        } else if (kind === 'Buffer') bufferBytes += ref.bytes || 0
      }
      handles[kind] = { ...stats, collected: row.collected, live: held.size }
    }
    const retained = {}
    for (const ref of targets) {
      const t = ref.deref()
      if (!t) {
        targets.delete(ref)
        continue
      }
      const targetsOfKind = (retained[ref.role] ??= [])
      targetsOfKind.push({
        width: t.width,
        height: t.height,
        samples: t.samples,
        released: ref.released,
        mistShade: t.texture === w.mist.material.uniforms.shade.value
      })
    }
    let meshes = 0,
      nodes = 0
    const geometries = new Set(),
      materials = new Set()
    w.scene.traverse(o => {
      nodes++
      if (o.isMesh) meshes++
      if (o.geometry) geometries.add(o.geometry)
      if (o.material) for (const m of [o.material].flat()) materials.add(m)
    })
    // Browser performance histories can grow independently of application
    // marks, particularly during the deliberate blocking draws in this test.
    const timeline = {}
    for (const { entryType } of performance.getEntries()) timeline[entryType] = (timeline[entryType] || 0) + 1
    return {
      timeline,
      handles,
      bufferBytes,
      untrackedStores,
      roles,
      retained,
      lost,
      glError: context.getError(),
      contextLost: context.isContextLost(),
      three: { ...r.info.memory, programs: r.info.programs.length },
      scene: { meshes, nodes, geometries: geometries.size, materials: materials.size },
      timers: Object.fromEntries(Object.entries(pending).map(([kind, set]) => [kind, set.size])),
      elements: document.querySelectorAll('*').length,
      tick: w.kit.st.tick,
      view: [context.drawingBufferWidth, context.drawingBufferHeight],
      blades: w.turf.stats.blades,
      mirrors: w.land.pond.calls
    }
  }
  window.__resources = { attach, read }
}
