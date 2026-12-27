// Runs in the page before the game does, on a visit where nothing is timed.
// Every WebGL call is wrapped, which costs far more than many of the calls.
// Bytes are what the page asked for. Padding, compression, the canvas itself
// and copies kept by the driver are not visible from here.
export function recordCommands() {
  const proto = WebGL2RenderingContext.prototype
  // Bytes of one texel.
  const widths = {
    1: 'R8 R8UI RED LUMINANCE ALPHA STENCIL_INDEX8',
    2: 'RG8 RG R16F R16UI LUMINANCE_ALPHA RGB565 RGB5_A1 RGBA4 DEPTH_COMPONENT16',
    3: 'RGB8 SRGB8 RGB',
    4: 'RGBA8 SRGB8_ALPHA8 RGBA RGBA8UI RG16F R32F R32I R32UI R11F_G11F_B10F RGB9_E5 RGB10_A2 DEPTH_COMPONENT24 DEPTH_COMPONENT32F DEPTH24_STENCIL8',
    6: 'RGB16F',
    8: 'RGBA16F RG32F DEPTH32F_STENCIL8',
    12: 'RGB32F',
    16: 'RGBA32F RGBA32I RGBA32UI'
  }
  const formats = new Map(),
    channels = new Map()
  for (const [bytes, names] of Object.entries(widths))
    for (const name of names.split(' ')) if (proto[name]) formats.set(proto[name], [name, +bytes])
  for (const [name, n] of Object.entries({ RED: 1, RG: 2, RGB: 3, RGBA: 4, DEPTH_COMPONENT: 1 }))
    for (const key of [name, name + '_INTEGER']) if (proto[key]) channels.set(proto[key], n)
  const unknown = new Set()
  function formatOf(value) {
    const known = formats.get(value)
    if (known) return known
    unknown.add('0x' + Number(value).toString(16))
    return ['未知格式', 4]
  }

  // ---- memory ----------------------------------------------------------------
  const live = new Set(),
    records = new WeakMap(),
    size = { buffer: 0, texture: 0, renderbuffer: 0 }
  let peak = 0
  function free(object) {
    const row = object && records.get(object)
    if (!row) return
    size[row.kind] -= row.bytes
    live.delete(row)
    records.delete(object)
  }
  function store(object, row) {
    if (!object) return
    free(object)
    size[row.kind] += row.bytes
    live.add(row)
    records.set(object, row)
    peak = Math.max(peak, size.buffer + size.texture + size.renderbuffer)
  }

  const contexts = new WeakMap()
  function stateOf(gl) {
    if (!contexts.has(gl))
      contexts.set(gl, {
        unit: 0,
        vao: null,
        target: null,
        renderbuffer: null,
        viewport: [0, 0],
        plain: {},
        buffers: new Map(),
        indices: new WeakMap(),
        textures: new Map()
      })
    return contexts.get(gl)
  }
  // The index buffer belongs to the vertex array that is bound, not to the
  // context. Without one there still is a default array.
  const bufferAt = (s, at) =>
    at === proto.ELEMENT_ARRAY_BUFFER ? s.indices.get(s.vao ?? s.plain) : s.buffers.get(at)
  const isFace = at => at >= proto.TEXTURE_CUBE_MAP_POSITIVE_X && at < proto.TEXTURE_CUBE_MAP_POSITIVE_X + 6
  const slot = (s, at) => s.unit + ':' + (isFace(at) ? proto.TEXTURE_CUBE_MAP : at)

  function setLevel(s, at, n, [w, h, d = 1], format, fixed = false) {
    const object = s.textures.get(slot(s, at))
    if (!object) return
    const [name, bytes] = formatOf(format),
      old = records.get(object),
      levels = old?.levels ?? new Map()
    levels.set((isFace(at) ? at : 0) + ':' + n, w * h * d * bytes)
    const base = n ? old?.base : { size: [w, h, d], format, fixed }
    let sum = 0
    for (const part of levels.values()) sum += part
    const shape = (base?.size ?? [w, h, d]).join('×')
    store(object, { kind: 'texture', label: name + ' ' + shape, bytes: sum, levels, base })
  }
  const deep = at => at === proto.TEXTURE_3D
  const shrink = ([w, h, d], n, solid) => [
    Math.max(1, w >> n),
    Math.max(1, h >> n),
    solid ? Math.max(1, d >> n) : d
  ]
  function allocate(s, at, count, format, box) {
    const faces =
      at === proto.TEXTURE_CUBE_MAP
        ? Array.from({ length: 6 }, (_, i) => proto.TEXTURE_CUBE_MAP_POSITIVE_X + i)
        : [at]
    for (const face of faces)
      for (let i = 0; i < count; i++) setLevel(s, face, i, shrink(box, i, deep(at)), format, true)
  }
  function mipmaps(s, at) {
    const base = records.get(s.textures.get(slot(s, at)))?.base
    if (!base || base.fixed) return
    const longest = Math.max(...(deep(at) ? base.size : base.size.slice(0, 2)))
    allocate(s, at, 1 + Math.floor(Math.log2(longest)), base.format, base.size)
  }
  const extent = image => [
    image?.videoWidth ?? image?.naturalWidth ?? image?.width ?? 0,
    image?.videoHeight ?? image?.naturalHeight ?? image?.height ?? 0
  ]

  // ---- one frame ---------------------------------------------------------------
  const labels = new WeakMap()
  let subject = ''
  const blank = () => ({
    commands: 0,
    draws: 0,
    triangles: 0,
    instances: 0,
    clears: 0,
    blits: 0,
    shaders: 0,
    programs: 0,
    uploads: 0,
    uploadBytes: 0,
    passes: new Map(),
    items: new Map()
  })
  // The first record covers the whole opening, up to the first stop().
  let frame = blank()
  function passAt({ target, viewport }) {
    let pass = frame.passes.get(target)
    if (!pass) frame.passes.set(target, (pass = { size: viewport, draws: 0, triangles: 0, clears: 0 }))
    if (viewport[0] * viewport[1] > pass.size[0] * pass.size[1]) pass.size = viewport
    return pass
  }
  function draw(s, mode, count, copies = 1) {
    worked(s)
    if (!frame) return
    let each = 0
    if (mode === proto.TRIANGLES) each = Math.floor(count / 3)
    else if (mode === proto.TRIANGLE_STRIP || mode === proto.TRIANGLE_FAN) each = Math.max(0, count - 2)
    let item = frame.items.get(subject)
    if (!item) frame.items.set(subject, (item = { draws: 0, triangles: 0 }))
    for (const sum of [frame, passAt(s), item]) {
      sum.draws++
      sum.triangles += each * copies
    }
    if (copies > 1) frame.instances += copies
  }
  function upload(bytes) {
    if (!frame) return
    frame.uploads++
    frame.uploadBytes += bytes || 0
  }
  function viewBytes(data, from = 0, count = 0) {
    if (!ArrayBuffer.isView(data)) return data?.byteLength ?? 0
    const unit = data.BYTES_PER_ELEMENT ?? 1
    return count ? count * unit : data.byteLength - from * unit
  }
  // A partial update may pass the whole array and only read a few rows of it.
  // A number is an offset into a buffer that is on the other side already.
  function pixels(box, format, data) {
    if (!data || typeof data === 'number') return 0
    const read = box.reduce((a, b) => a * b, channels.get(format) ?? 4)
    if (!ArrayBuffer.isView(data)) return read
    return Math.min(read * (data.BYTES_PER_ELEMENT ?? 1), data.byteLength)
  }

  // ---- time on the graphics chip -----------------------------------------------
  // Not every computer offers it. Only one query can run at a time, so a new
  // one starts whenever the drawing moves on to another framebuffer. These are
  // the browser's own functions and never count as commands of the page.
  const { createQuery, beginQuery, endQuery, deleteQuery, getQueryParameter } = proto,
    { getExtension, getParameter } = proto,
    timed = []
  let clock = null
  function endSpan() {
    const { gl, ext, span, spans } = clock
    if (!span) return
    clock.span = null
    endQuery.call(gl, ext.TIME_ELAPSED_EXT)
    if (span.worked) spans.push(span)
    else deleteQuery.call(gl, span.query)
  }
  function nextSpan() {
    endSpan()
    const { gl, ext, state } = clock,
      query = createQuery.call(gl)
    beginQuery.call(gl, ext.TIME_ELAPSED_EXT, query)
    clock.span = { query, target: state.target, size: [0, 0], worked: false }
  }
  // Binding a framebuffer and leaving it again is no pass.
  function worked(s) {
    if (clock?.state !== s) return
    clock.span.worked = true
    if (s.viewport[0] * s.viewport[1] > clock.span.size[0] * clock.span.size[1]) clock.span.size = s.viewport
  }
  const timer = {
    // False when this computer cannot tell.
    start(gl) {
      const ext = createQuery && getExtension.call(gl, 'EXT_disjoint_timer_query_webgl2')
      if (!ext) return false
      // Asking also clears what was disturbed before.
      if (!timed.length) getParameter.call(gl, ext.GPU_DISJOINT_EXT)
      clock = { gl, ext, state: stateOf(gl), spans: [], span: null }
      nextSpan()
      return true
    },
    stop() {
      endSpan()
      timed.push(clock)
      clock = null
    },
    // Milliseconds of each pass, one object for each frame. Null when the
    // answers do not come or the chip changed its speed in between.
    async read(limit = 3000) {
      const frames = timed.splice(0)
      if (!frames.length) return null
      const { gl, ext } = frames[0],
        queries = frames.flatMap(({ spans }) => spans.map(({ query }) => query)),
        until = performance.now() + limit,
        ready = query => getQueryParameter.call(gl, query, gl.QUERY_RESULT_AVAILABLE)
      let all
      while (!(all = queries.every(ready)) && performance.now() < until)
        await new Promise(done => setTimeout(done, 10))
      const valid = all && !getParameter.call(gl, ext.GPU_DISJOINT_EXT)
      const sums = frames.map(({ spans }) => {
        const sum = {}
        for (const { query, target, size } of valid ? spans : []) {
          const label = labelOf(target, size)
          sum[label] = (sum[label] ?? 0) + getQueryParameter.call(gl, query, gl.QUERY_RESULT) / 1e6
        }
        return sum
      })
      for (const query of queries) deleteQuery.call(gl, query)
      return valid ? sums : null
    }
  }

  const hooks = {
    bindVertexArray: (s, vao) => (s.vao = vao ?? null),
    deleteVertexArray: (s, vao) => s.vao === vao && (s.vao = null),
    bindBuffer(s, at, buffer) {
      if (at === proto.ELEMENT_ARRAY_BUFFER) s.indices.set(s.vao ?? s.plain, buffer)
      else s.buffers.set(at, buffer)
    },
    bindBufferBase: (s, at, i, buffer) => s.buffers.set(at, buffer),
    bindBufferRange: (s, at, i, buffer) => s.buffers.set(at, buffer),
    bufferData(s, at, data, usage, from, count) {
      const bytes = typeof data === 'number' ? data : viewBytes(data, from, count),
        label = at === proto.ELEMENT_ARRAY_BUFFER ? '索引' : at === proto.ARRAY_BUFFER ? '顶点' : '其他'
      store(bufferAt(s, at), { kind: 'buffer', label, bytes })
      if (typeof data !== 'number') upload(bytes)
    },
    bufferSubData: (s, at, offset, data, from, count) => upload(viewBytes(data, from, count)),
    deleteBuffer: (s, buffer) => free(buffer),

    activeTexture: (s, unit) => (s.unit = unit - proto.TEXTURE0),
    bindTexture: (s, at, texture) => s.textures.set(slot(s, at), texture),
    texStorage2D: (s, at, count, format, w, h) => allocate(s, at, count, format, [w, h, 1]),
    texStorage3D: (s, at, count, format, w, h, d) => allocate(s, at, count, format, [w, h, d]),
    // The short forms take their size from an image, the long ones name it.
    texImage2D(s, at, n, format, ...rest) {
      const image = rest.length < 4 ? rest[2] : null,
        [w, h] = image ? extent(image) : rest
      setLevel(s, at, n, [w, h], format)
      if (image) upload(w * h * 4)
      else if (rest[5]) upload(pixels([w, h], rest[3], rest[5]))
    },
    texImage3D(s, at, n, format, w, h, d, border, layout, type, data) {
      setLevel(s, at, n, [w, h, d], format)
      if (data) upload(pixels([w, h, d], layout, data))
    },
    texSubImage2D(s, at, n, x, y, ...rest) {
      if (rest.length < 4) {
        const [w, h] = extent(rest[2])
        upload(w * h * 4)
      } else upload(pixels(rest.slice(0, 2), rest[2], rest[4]))
    },
    texSubImage3D: (s, at, n, x, y, z, w, h, d, layout, type, data) =>
      upload(pixels([w, h, d], layout, data)),
    copyTexImage2D: (s, at, n, format, x, y, w, h) => setLevel(s, at, n, [w, h], format),
    generateMipmap: mipmaps,
    deleteTexture: (s, texture) => free(texture),

    bindRenderbuffer: (s, at, buffer) => (s.renderbuffer = buffer),
    renderbufferStorage: (s, at, ...rest) => hooks.renderbufferStorageMultisample(s, at, 0, ...rest),
    renderbufferStorageMultisample(s, at, samples, format, w, h) {
      const [name, bytes] = formatOf(format),
        label = name + ' ' + w + '×' + h + (samples > 1 ? ' ' + samples + ' 次采样' : '')
      store(s.renderbuffer, { kind: 'renderbuffer', label, bytes: w * h * bytes * Math.max(1, samples) })
    },
    deleteRenderbuffer: (s, buffer) => free(buffer),

    // Binding only the side to read from does not change where draws go.
    bindFramebuffer(s, at, target) {
      if (at === proto.READ_FRAMEBUFFER || s.target === (target ?? null)) return
      s.target = target ?? null
      if (clock?.state === s) nextSpan()
    },
    deleteFramebuffer: (s, target) => s.target === target && (s.target = null),
    viewport: (s, x, y, w, h) => (s.viewport = [w, h]),
    clear(s) {
      worked(s)
      if (!frame) return
      frame.clears++
      passAt(s).clears++
    },
    blitFramebuffer(s) {
      worked(s)
      if (frame) frame.blits++
    },
    compileShader: () => frame && frame.shaders++,
    linkProgram: () => frame && frame.programs++,

    drawArrays: (s, mode, first, count) => draw(s, mode, count),
    drawElements: (s, mode, count) => draw(s, mode, count),
    drawRangeElements: (s, mode, first, last, count) => draw(s, mode, count),
    drawArraysInstanced: (s, mode, first, count, copies) => draw(s, mode, count, copies),
    drawElementsInstanced: (s, mode, count, type, at, copies) => draw(s, mode, count, copies)
  }
  for (const [name, { value: call }] of Object.entries(Object.getOwnPropertyDescriptors(proto))) {
    if (typeof call !== 'function' || name === 'constructor') continue
    const hook = Object.hasOwn(hooks, name) && hooks[name]
    proto[name] = function (...args) {
      const result = call.apply(this, args)
      if (frame) frame.commands++
      if (hook) hook(stateOf(this), ...args)
      return result
    }
  }

  const heaviest = list => list.sort((a, b) => b.triangles - a.triangles || b.draws - a.draws)
  const labelOf = (target, size) => (target ? (labels.get(target) ?? '其他 ' + size.join('×')) : '上屏')
  function read({ passes, items, ...sums }) {
    const named = new Map()
    // The samples and their resolved copy are two framebuffers of one pass.
    for (const [target, pass] of passes) {
      const label = labelOf(target, pass.size),
        sum = named.get(label)
      if (!sum) named.set(label, { label, ...pass })
      else for (const key of ['draws', 'triangles', 'clears']) sum[key] += pass[key]
    }
    return {
      ...sums,
      passes: [...named.values()],
      items: heaviest(Array.from(items, ([name, item]) => ({ name, ...item }))).slice(0, 12)
    }
  }
  window.glRecord = {
    start: () => (frame = blank()),
    stop() {
      const last = frame
      frame = null
      return last && read(last)
    },
    // Who is being drawn, and what a framebuffer is for. Three knows both.
    subject: name => (subject = name),
    label: (target, name) => target && labels.set(target, name),
    timer,
    memory() {
      const groups = new Map()
      for (const { kind, label, bytes } of live) {
        const key = kind + ' ' + label,
          sum = groups.get(key) ?? { kind, label, count: 0, bytes: 0 }
        sum.count++
        sum.bytes += bytes
        groups.set(key, sum)
      }
      return {
        ...size,
        peak,
        unknown: [...unknown],
        largest: [...groups.values()].sort((a, b) => b.bytes - a.bytes).slice(0, 16)
      }
    }
  }
}

// Listens to the pictures the game draws by itself, in the page as well. What
// matters is how the loop calls draw(). A picture asked for by hand renews the
// shadows and the pond together and says nothing about an ordinary one.
export function listenToDraws() {
  const w = window.meadow,
    { body } = w.kit.s,
    { advance } = body,
    { draw } = w
  let log = null,
    solves = 0
  body.advance = function () {
    solves++
    return advance.apply(this, arguments)
  }
  w.draw = function (delta, force) {
    if (!log) return draw.apply(this, arguments)
    const from = w.turns ? w.turns.at.clone() : null
    window.glRecord.start()
    try {
      return draw.apply(this, arguments)
    } finally {
      const frame = window.glRecord.stop()
      // There may be hundreds of frames, so not every single thing in them.
      delete frame.items
      log.rows.push({ ...frame, force: !!force, moved: from ? from.distanceTo(w.turns.at) : null })
    }
  }
  const state = () => ({ tick: w.kit.st.tick, frames: w.frames, solves })
  window.drawLog = {
    start: () => (log = { rows: [], from: state() }),
    get size() {
      return log.rows.length
    },
    stop() {
      const { rows, from } = log
      log = null
      return { rows, from, to: state(), turns: !!w.turns, physics: w.kit.s.enabled }
    }
  }
}

// Names the passes by what the page renders into them, never by their size.
// Also in the page, once the materials are ready.
export function namePasses() {
  const w = window.meadow,
    { renderer } = w,
    { render, renderBufferDirect } = renderer
  function name(target, label) {
    const { __webglFramebuffer: plain, __webglMultisampledFramebuffer: samples } =
      renderer.properties?.get(target) ?? {}
    for (const buffer of [plain, samples].flat(2)) window.glRecord.label(buffer, label)
  }
  function purpose(scene, camera, target) {
    if (scene === w.scene) return camera === w.camera ? '主画面' : '倒影'
    if (target === w.mist?.target) return '薄雾'
    if (w.nearby?.list?.some(o => o.sketch?.parent === scene)) return '前景'
  }
  const lights = []
  w.scene.traverse(o => o.isLight && o.shadow && lights.push(o))
  renderer.render = function (scene, camera) {
    const target = renderer.getRenderTarget(),
      result = render.apply(this, arguments),
      label = target && purpose(scene, camera, target)
    if (label) name(target, label)
    for (const { shadow } of lights) if (shadow.map) name(shadow.map, '阴影')
    return result
  }
  renderer.renderBufferDirect = function (camera, scene, geometry, material, object) {
    window.glRecord.subject(object?.name || object?.parent?.name || material?.name || object?.type || '')
    try {
      return renderBufferDirect.apply(this, arguments)
    } finally {
      window.glRecord.subject('')
    }
  }
}
