// Real pixels around the stone bridge. The same frame is drawn with and
// without the span, so plants and walls never count against it. The second
// part looks for openings in the masonry where none may appear.
import assert from 'node:assert/strict'
export const bridgeSpots = [
  ['东岸喝水后', 41.5, -29.28],
  ['东院桥脚', 21, -30.5],
  ['东院近桥', 23.5, -33],
  ['西院近桥', -9, -33],
  ['北岸东', 23, 41],
  ['北岸西', -9, 41],
  ['南桥口', 7.2, -36],
  ['东侧水面', 30, -14, -0.28],
  ['东北坡岸', 28, 24, -0.28],
  ['西侧水面', -18, -12, -0.28]
]
// name, x, z, y, zooms: on the deck, below the arch and from afar.
export const wholeSpots = [
  ['桥坡', 7.2, -18, null, [5.8, 9.4, 19]],
  ['桥顶', 7.2, 4, null, [5.8, 9.4, 19]],
  ['桥面边', 14.4, 20, null, [5.8, 9.4, 19]],
  ['桥洞', 7.2, 4, -0.28, [5.8, 9.4, 19]],
  ['远景', 41.5, -29.28, null, [150, 304]]
]
export const bridgeMoves = [
  { name: '东岸转镜', from: [41.5, -29.28], yaw: 0, turn: -Math.PI, frames: 120 },
  { name: '横穿桥头', from: [34, -33], to: [-12, -33], yaw: 0, frames: 124 },
  { name: '横穿桥头回望', from: [34, -33], to: [-12, -33], yaw: -1.02, frames: 124 }
]
export const bridgeCase = {
  spots: bridgeSpots,
  moves: bridgeMoves,
  whole: wholeSpots,
  zooms: [5.8, 9.4, 16],
  tilts: [-0.1, 0.107, 0.3],
  step: 20
}
export function checkBridge({ views, live, kept }) {
  const worst = views.reduce((a, b) => (b.hidden > a.hidden ? b : a))
  const cut = kept.reduce((a, b) => (b.holes > a.holes ? b : a))
  console.log('石桥遮挡', views.length, '最多', worst, '桥体保留', kept.length, '最多缺口', cut)
  console.log('桥边跟拍', live.map(r => r.name + ' ' + r.peak).join(' '))
  const covered = views.filter(r => r.hidden > 0.4)
  assert.ok(
    views.every(r => r.area > 60),
    '桥边取景不足'
  )
  assert.equal(covered.length, 0, '石桥挡住小猫 ' + covered.length + ' 处 ' + JSON.stringify(covered[0]))
  for (const r of live) assert.ok(r.lost === 0 && r.peak < 0.4, '跟拍途中丢失小猫 ' + JSON.stringify(r))
  assert.ok(
    kept.every(r => r.zoom > 100 || r.name === '桥洞' || r.stone > 500),
    '桥体取景不足'
  )
  assert.ok(cut.holes < 0.01, '承重面或桥洞被挖空 ' + JSON.stringify(cut))
}
export function bridgeView({ K, spots, moves = [], whole, zooms, tilts, step }) {
  const w = window.meadow,
    c = w.cat.mesh,
    r = w.renderer,
    cam = w.camera,
    { group, base, deck, rails, plants } = w.land.bridgeMesh
  const gl = r.getContext(),
    W = gl.drawingBufferWidth,
    H = gl.drawingBufferHeight
  const shot = (only = false) => {
    const layers = cam.layers.mask
    if (only) cam.layers.mask = 1 << 30
    r.setRenderTarget(null)
    r.clear()
    r.render(w.scene, cam)
    cam.layers.mask = layers
    const a = new Uint8Array(W * H * 4)
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, a)
    return a
  }
  const pink = (a, i) => a[i] > 229 && a[i + 1] < 11 && a[i + 2] > 234
  const count = a => {
    let n = 0
    for (let i = 0; i < a.length; i += 4) n += pink(a, i)
    return n
  }
  const place = (x, z, y) => {
    w.kit.reset({ x: x / K, z: z / K, yaw: 0.4, ...(y == null ? {} : { y: y / K }) })
    w.env.life.reset()
    w.rig.reset()
    w.step(30, {})
  }
  const aim = (az, zoom, angle, free = false) => {
    w.rig.reset((az * Math.PI) / 180)
    Object.assign(w.rig, { zoom, angle, freeArch: free })
    w.flush()
  }
  const paint = 'void main(){gl_FragColor=vec4(1.,0.,1.,1.);}'
  const original = c.material.fragmentShader,
    order = c.renderOrder,
    mask = c.layers.mask,
    photo = w.photo
  const mix = (a, b, t) => a + (b - a) * t
  const views = [],
    live = [],
    kept = []
  // The locator below the arch is an overlay and would hide a real loss.
  w.photo = true
  try {
    c.material.fragmentShader = paint
    c.material.needsUpdate = true
    c.renderOrder = 10000
    c.layers.enable(30)
    for (const [name, x, z, y] of spots) {
      place(x, z, y)
      for (const zoom of zooms)
        for (const angle of tilts)
          for (let az = 0; az < 360; az += step) {
            // Swimmers are also checked after a manual orbit left the arch view.
            aim(az, zoom, angle, y != null && (az / step) % 2 === 1)
            const seen = count(shot())
            group.visible = false
            const open = count(shot())
            group.visible = true
            const area = count(shot(true))
            views.push({ name, zoom, angle, az, area, hidden: +((open - seen) / area).toFixed(3) })
          }
    }
    // Filters and fades at 60 frames per second, without a forced refresh. A
    // rail that has faded below about 40% no longer hides the flat colour.
    const clearly = a => {
      let n = 0
      for (let i = 0; i < a.length; i += 4) n += a[i] > 160 && a[i + 1] < 95 && a[i + 2] > 160
      return n
    }
    const { freeze } = w
    w.freeze = true
    for (const { name, from, to = from, yaw, turn = 0, frames } of moves) {
      place(...from)
      aim((yaw * 180) / Math.PI, 9.38, 0.2)
      let peak = 0,
        lost = 0
      for (let i = 0; i <= frames; i++) {
        const t = i / frames
        if (to !== from)
          w.kit.reset({ x: mix(from[0], to[0], t) / K, z: mix(from[1], to[1], t) / K, yaw: -Math.PI / 2 })
        w.rig.yaw = yaw + turn * t
        w.draw(1 / 60, false, 1)
        const seen = clearly(shot())
        group.visible = false
        const open = clearly(shot())
        group.visible = true
        const hidden = (open - seen) / clearly(shot(true))
        peak = Math.max(peak, hidden)
        lost += hidden > 0.5
      }
      live.push({ name, frames, peak: +peak.toFixed(3), lost })
    }
    w.freeze = freeze
    c.material.fragmentShader = original
    c.material.needsUpdate = true
    const own = [base.material, deck.material],
      flat = own[0].clone()
    flat.onBeforeCompile = s => (s.fragmentShader = paint)
    flat.customProgramCacheKey = () => 'bridge-view-flat'
    r.shadowMap.autoUpdate = false
    for (const [name, x, z, y, list] of whole) {
      place(x, z, y)
      for (const zoom of list)
        for (let az = 0; az < 360; az += 30) {
          aim(az, zoom, zoom > 100 ? 0.5 : 0.2)
          const loose = [...rails.map(q => q.mesh), plants],
            shown = loose.map(m => m.visible)
          for (const m of loose) m.visible = false
          const real = shot()
          base.material = deck.material = flat
          const solid = shot()
          ;[base.material, deck.material] = own
          base.visible = deck.visible = false
          const blank = shot()
          base.visible = deck.visible = true
          loose.forEach((m, i) => (m.visible = shown[i]))
          let stone = 0,
            holes = 0
          for (let i = 0; i < real.length; i += 4) {
            if (!pink(solid, i)) continue
            stone++
            if (
              Math.abs(real[i] - blank[i]) +
                Math.abs(real[i + 1] - blank[i + 1]) +
                Math.abs(real[i + 2] - blank[i + 2]) <
              4
            )
              holes++
          }
          kept.push({ name, zoom, az, stone, holes: +(holes / Math.max(1, stone)).toFixed(4) })
        }
    }
    flat.dispose()
  } finally {
    r.shadowMap.autoUpdate = true
    c.material.fragmentShader = original
    c.material.needsUpdate = true
    c.renderOrder = order
    c.layers.mask = mask
    w.photo = photo
  }
  return { views, live, kept }
}
