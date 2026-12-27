// Runs inside the offline page. Counts the kitten's pixels in the real scene
// against the kitten alone, with the same pose, fur outline and projection.
// The bridge is left out: its own check covers views across the span.
export function foregroundView({ spots, zooms, step, angle, forms }) {
  const w = window.meadow,
    r = w.renderer,
    cam = w.camera,
    cat = w.cat.mesh,
    rig = w.rig,
    K = w.unit,
    gl = r.getContext(),
    W = gl.drawingBufferWidth,
    H = gl.drawingBufferHeight,
    pixels = new Uint8Array(W * H * 4)
  const look = cat.material.fragmentShader,
    order = cat.renderOrder,
    layer = cat.layers.mask,
    world = cam.layers.mask
  const furniture = w.town.house.meshes.slice(3, 9),
    stones = [...w.field.pools.meshes, w.land.shore],
    bridge = [w.land.bridgeMesh.plants, ...w.land.rails.map(x => x.mesh)],
    aside = new Set(bridge)
  w.scene.traverse(o => {
    if (o.name === '石拱桥') aside.add(o)
  })
  const lens = () => r.properties.get(w.field.pools.rock.material).uniforms.nearLens.value
  const shoot = () => {
    r.setRenderTarget(null)
    r.clear()
    r.render(w.scene, cam)
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
    let n = 0
    for (let i = 0; i < pixels.length; i += 4)
      if (pixels[i] > 229 && pixels[i + 1] < 11 && pixels[i + 2] > 234) n++
    return n
  }
  // Everything but the listed objects, whose own state is put back.
  const without = (objects, fn) => {
    const before = objects.map(o => o.visible)
    for (const o of objects) o.visible = false
    const value = fn()
    objects.forEach((o, i) => (o.visible = before[i]))
    return value
  }
  const place = ([x, z]) => {
    w.kit.reset({ x: x / K, z: z / K, yaw: 0.6 })
    w.env.life.reset()
    rig.reset()
    w.step(20, {})
  }
  // Yard furniture, as opposed to the rooms and the rocks. Each entry has
  // one value per numbered object, 1 once it has made way.
  const movable = w.nearby.list.filter(o => w.town.house.furniture.includes(o.mesh))
  const measure = asked => {
    const row = without([...aside], () => {
      const seen = shoot(),
        open = lens().z
      lens().z = 0
      const shut = shoot(),
        gave = []
      // What gives way must really have been in front of the kitten.
      if (asked)
        for (const o of movable)
          if (o.veil.some(v => v > 0.5)) gave.push([o.mesh.name, without([o.mesh, ...o.glaze], shoot) - shut])
      lens().z = open
      return { seen, shut, open, gave }
    })
    cam.layers.mask = 1 << 30
    const full = shoot()
    cam.layers.mask = world
    return { ...row, full }
  }
  // Water and the lie of the land hide a swimmer without any foreground.
  const terrain = () => {
    const rest = w.scene.children.filter(
      o => !o.isLight && o !== w.actors && !/草坡$|^溪流与荷塘|^水面深度/.test(o.name)
    )
    return without(rest, shoot)
  }
  const views = [],
    motion = []
  try {
    w.env.air.change(
      { preset: '晴夏', season: '夏', time: '随天气', cycle: false, power: 0.62, direction: 36 },
      true
    )
    cat.material.fragmentShader = 'void main(){gl_FragColor=vec4(1.,0.,1.,1.);}'
    cat.material.needsUpdate = true
    cat.renderOrder = 10000
    cat.layers.enable(30)
    for (const spot of spots) {
      place(spot.at)
      for (const zoom of zooms)
        for (let az = spot.from || 0; az < 360; az += step) {
          Object.assign(rig, { yaw: (az * Math.PI) / 180, angle, zoom, pan: 0, hard: true })
          w.flush()
          const { seen, shut, full, gave } = measure(true),
            land = seen < full * 0.86 ? terrain() : full
          views.push({
            name: spot.name,
            zoom,
            az,
            full,
            share: seen / full,
            shut: shut / full,
            land: land / full,
            gave: gave.map(([name, n]) => [name, n / full])
          })
        }
    }
    // Every frame of an orbit, a dolly and a run, through the live filters.
    const follow = (name, frames, move) => {
      let last,
        tilt,
        jump = 0,
        pitch = 0,
        fade = 0,
        whole = true,
        before = movable.map(o => Array.from(o.veil))
      for (let i = 0; i < frames; i++) {
        move(i / (frames - 1), i)
        const { yaw, zoom } = rig
        w.draw(1 / 60, i === 0)
        if (rig.yaw !== yaw || rig.zoom !== zoom) throw Error('镜头输入被改写 ' + name)
        const { seen, full } = measure(),
          p = cam.position,
          up = Math.asin((p.y - rig.pivot.y) / p.distanceTo(rig.pivot)) * (180 / Math.PI)
        const now = movable.map(o => Array.from(o.veil))
        if (i) {
          fade = Math.max(fade, ...now.flatMap((v, k) => v.map((x, n) => Math.abs(x - before[k][n]))))
          jump = Math.max(jump, Math.abs(seen / full - last))
          pitch = Math.max(pitch, Math.abs(up - tilt))
        }
        last = seen / full
        tilt = up
        before = now
        whole &&= [...furniture, ...stones].every(m => m.visible && m.material.opacity === 1)
      }
      motion.push({ name, jump, pitch, fade, whole })
    }
    for (const spot of spots.filter(s => s.moving)) {
      place(spot.at)
      Object.assign(rig, { angle, zoom: 16, hard: true })
      follow(spot.name + ' 绕镜', 160, t => (rig.yaw = spot.moving + t * 2.1))
      follow(spot.name + ' 缩放', 70, t => (rig.zoom = 5 * Math.pow(6, t)))
      rig.zoom = 11.72
      follow(spot.name + ' 跑动', 60, (_, i) =>
        w.step(1, i < 30 ? { x: 0.9, z: 0.3, fast: true } : { x: -0.9, z: 0.2, fast: true })
      )
    }
    // The overview keeps every object, whatever the opening would do.
    const overview = [140, 304].map(zoom => {
      Object.assign(rig, { zoom, angle: 0.6, hard: true })
      w.flush()
      return lens().z
    })
    restore()
    return { views, motion, overview, shapes: forms.map(shape), gl: gl.getError() }
  } finally {
    restore()
  }
  function restore() {
    cat.material.fragmentShader = look
    cat.material.needsUpdate = true
    cat.renderOrder = order
    cat.layers.mask = layer
    cam.layers.mask = world
  }
  // The same picture three times: as it is, with the opening shut and with
  // the object gone. Their mixture gives the opacity at every pixel.
  function picture() {
    r.setRenderTarget(null)
    r.clear()
    r.render(w.scene, cam)
    const p = new Uint8Array(W * H * 4)
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, p)
    return p
  }
  // `room` stops the rooms halfway in the fade of a lens that enters them.
  function shape({ name, at, az, zoom, tilt, room = 1 }) {
    place(at)
    Object.assign(rig, { yaw: (az * Math.PI) / 180, angle: tilt, zoom, pan: 0, hard: true })
    w.flush()
    const rooms = w.town.house.walls.map(x => x.mesh).filter(m => m.visible && m.material.opacity === 1),
      share = value => {
        for (const m of rooms) m.material.opacity = value
        w.nearby.update(cam, w.cat, rig.wide, 0.7)
        w.nearby.sort(r, cam)
      }
    if (room < 1) share(room)
    const parts = w.nearby.list.filter(
        o => o.sketch?.visible && (room < 1 ? rooms.includes(o.mesh) : o.veil.some(v => v > 0.5))
      ),
      open = lens().z,
      real = picture()
    if (room < 1) share(1)
    lens().z = 0
    const solid = picture()
    lens().z = open
    if (room < 1) share(room)
    const gone = without(
      parts.flatMap(o => [o.mesh, ...o.glaze]),
      picture
    )
    // Opacity from the channel in which object and background differ most.
    const alpha = new Float32Array(W * H).fill(-1)
    let rest = 0,
      n = 0
    for (let i = 0; i < W * H; i++) {
      let k = 0
      for (let c = 1; c < 3; c++)
        if (Math.abs(solid[i * 4 + c] - gone[i * 4 + c]) > Math.abs(solid[i * 4 + k] - gone[i * 4 + k])) k = c
      const d = solid[i * 4 + k] - gone[i * 4 + k]
      if (Math.abs(d) < 26) continue
      alpha[i] = Math.min(1, Math.max(0, (real[i * 4 + k] - gone[i * 4 + k]) / d))
      rest += alpha[i]
      n++
    }
    // A hole or a screen door shows as steps between neighbours. Only pairs
    // inside one surface count, its own outline is a step by right.
    const steps = [],
      flat = (p, i, j) =>
        Math.abs(p[i * 4] - p[j * 4]) +
          Math.abs(p[i * 4 + 1] - p[j * 4 + 1]) +
          Math.abs(p[i * 4 + 2] - p[j * 4 + 2]) <
        24
    for (let i = 0; i < W * H - W; i++)
      for (const j of [i + 1, i + W])
        if (alpha[i] >= 0 && alpha[j] >= 0 && flat(solid, i, j) && flat(gone, i, j))
          steps.push(Math.abs(alpha[i] - alpha[j]))
    steps.sort((a, b) => a - b)
    // At the very start of a fade the glaze has to look like the object.
    const kept = parts.map(o => Array.from(o.veil))
    const start = value => {
      parts.forEach((o, k) => o.veil.forEach((_, i) => (o.veil[i] = kept[k][i] > 0.5 ? value : 0)))
      w.nearby.sort(r, cam)
      return picture()
    }
    const a = start(0),
      b = start(0.01)
    let shift = 0
    for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 10) shift++
    parts.forEach((o, k) => o.veil.set(kept[k]))
    if (room < 1) share(1)
    return {
      name,
      parts: parts.map(o => o.mesh.name),
      n,
      rest: rest / n,
      pairs: steps.length,
      step: steps[Math.floor(steps.length * 0.99)],
      shift: shift / (4 * n)
    }
  }
}
