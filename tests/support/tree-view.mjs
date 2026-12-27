// Stems and limbs between the lens and the kitten. The wood is painted flat
// green with the share the shader leaves of it, so one picture tells for each
// pixel how much wood is there. The same wood with the opening shut is what
// the tree really looks like.
import assert from 'node:assert/strict'
import { rates } from '#game/movement/steering.mjs'
import { open } from '#tools/qa/browser.mjs'

// Drawing units, each a short way off a stem and seen from all round.
export const treeSpots = [
  { name: '红枫坡上', at: [-18, 76], tree: '红枫 · 树干' },
  { name: '红枫根旁', at: [-14, 86], tree: '红枫 · 树干' },
  { name: '垂柳', at: [35, 49], tree: '垂柳 · 树干' },
  { name: '果树', at: [-25, -90], tree: '果树 · 树干' }
]

// Runs inside the offline page.
export function treeView({ spots, zooms, step, angle, speed }) {
  const w = window.meadow,
    r = w.renderer,
    cam = w.camera,
    rig = w.rig,
    K = w.unit,
    cat = w.cat.mesh,
    gl = r.getContext(),
    W = gl.drawingBufferWidth,
    H = gl.drawingBufferHeight,
    woods = w.field.grove.trees.map(t => t.mesh),
    { overlook, sightAt } = w.params.u,
    flat = [cat, ...woods].map(m => [m.material, m.material.fragmentShader]),
    layers = [cat, ...woods].map(m => [m, m.layers.mask]),
    world = cam.layers.mask
  const shot = (mask = world) => {
    cam.layers.mask = mask
    r.setRenderTarget(null)
    r.clear()
    r.render(w.scene, cam)
    cam.layers.mask = world
    const p = new Uint8Array(W * H * 4)
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, p)
    return p
  }
  // No opening at all, as in the overview.
  const shut = fn => {
    const v = overlook.value
    overlook.value = 1000
    const p = fn()
    overlook.value = v
    return p
  }
  // The opening is far off to the side. What touches the lens still gives way.
  const right = sightAt.value.clone(),
    home = sightAt.value.clone()
  const aside = (reach, fn) => {
    home.copy(sightAt.value)
    sightAt.value.addScaledVector(right.setFromMatrixColumn(cam.matrixWorld, 0), reach)
    const p = fn()
    sightAt.value.copy(home)
    return p
  }
  const green = p => Float32Array.from({ length: W * H }, (_, i) => p[i * 4 + 1] / 255)
  const place = ([x, z]) => {
    w.kit.reset({ x: x / K, z: z / K, yaw: 0.6 })
    w.env.life.reset()
    rig.reset()
    w.step(20, {})
  }
  // The largest connected share of the wood. The kitten counts as a link:
  // a stem that goes in on one side of it and comes out on the other is whole.
  const stack = new Int32Array(W * H),
    seen = new Uint8Array(W * H)
  const largest = (wood, link) => {
    let best = 0
    seen.fill(0)
    for (let s = 0; s < W * H; s++) {
      if (seen[s] || !wood(s)) continue
      let n = 0,
        top = 0
      stack[top++] = s
      seen[s] = 1
      while (top) {
        const i = stack[--top],
          x = i % W
        if (wood(i)) n++
        for (const j of [x ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W])
          if (j >= 0 && j < W * H && !seen[j] && (wood(j) || link(j))) {
            seen[j] = 1
            stack[top++] = j
          }
      }
      best = Math.max(best, n)
    }
    return best
  }
  const depthOf = () => -right.copy(sightAt.value).applyMatrix4(cam.matrixWorldInverse).z
  // The silhouette widened by n pixels, first along the rows, then across.
  const halo = (body, n) => {
    const row = new Uint8Array(W * H),
      all = new Uint8Array(W * H)
    for (let i = 0; i < W * H; i++)
      if (body[i * 4 + 3] > 127)
        for (let k = Math.max(-n, -(i % W)); k <= Math.min(n, W - 1 - (i % W)); k++) row[i + k] = 1
    for (let i = 0; i < W * H; i++)
      if (row[i]) for (let k = -n; k <= n; k++) if (i + k * W >= 0 && i + k * W < W * H) all[i + k * W] = 1
    return i => all[i] > 0
  }
  const views = [],
    motion = [],
    CAT = 1 << 30,
    WOOD = 1 << 29,
    // From this share on a pixel reads as wood. The view with the opening and
    // the whole tree it is held against are cut at the same share. Otherwise
    // wood that is thin in both counts for one of them only, and a stem comes
    // out as more than whole.
    SHARE = 0.3,
    woody = p => i => p[i] > SHARE
  try {
    w.env.air.change(
      { preset: '晴夏', season: '夏', time: '随天气', cycle: false, power: 0.62, direction: 36 },
      true
    )
    flat.forEach(([mat, text], i) => {
      mat.fragmentShader = i
        ? text.replace(/void main\(\)\s*\{/, 'void treeScene(){') +
          '\nvoid main(){treeScene();gl_FragColor=vec4(0.,1.,0.,gl_FragColor.a);}'
        : 'void main(){gl_FragColor=vec4(1.,0.,1.,1.);}'
      mat.needsUpdate = true
    })
    cat.layers.enable(30)
    for (const spot of spots) {
      place(spot.at)
      const own = woods.find(m => m.name === spot.tree)
      if (!own) throw Error('没有这棵树 ' + spot.tree)
      for (const zoom of zooms)
        for (let az = 0; az < 360; az += step) {
          Object.assign(rig, { yaw: (az * Math.PI) / 180, angle, zoom, pan: 0, hard: true })
          w.flush()
          const row = { name: spot.name, zoom, az, veil: own.material.opacity }
          views.push(row)
          for (const m of woods) m.layers.disable(29)
          own.layers.enable(29)
          // How much of the kitten the wood hides. Leaves are not at issue.
          const open = shot(),
            before = woods.map(m => m.visible)
          for (const m of woods) m.visible = false
          const bare = shot()
          woods.forEach((m, i) => (m.visible = before[i]))
          // With the opening elsewhere: what the wood really stands before.
          const closed = aside(300, () => shot())
          let n = 0,
            left = 0,
            hidden = 0
          for (let i = 0; i < open.length; i += 4)
            if (bare[i] > 229 && bare[i + 1] < 11 && bare[i + 2] > 234) {
              n++
              left += open[i + 2] / 255
              if (closed[i] < 9 && closed[i + 1] > 246 && closed[i + 2] < 9) hidden++
            }
          Object.assign(row, { cat: n, seen: n ? left / n : 1, hidden })
          // The rig takes a stem out as a whole when the lens looks through it.
          if (row.veil < 0.999) continue
          const now = green(shot(WOOD)),
            whole = green(aside(300, () => shot(WOOD))),
            body = shot(CAT),
            // A seam of a third of a rig unit beside the kitten is no gap.
            seam = Math.round((0.35 * K * cam.projectionMatrix.elements[5] * H) / 2 / depthOf()),
            on = halo(body, seam)
          let area = 0,
            kept = 0
          const steps = []
          for (let i = 0; i < W * H; i++) {
            if (whole[i] < 0.99 || body[i * 4 + 3] > 127) continue
            area++
            kept += now[i]
            for (const j of [i + 1, i + W])
              if (
                j < W * H &&
                whole[j] > 0.99 &&
                Math.max(now[i], now[j]) > 0.02 &&
                Math.min(now[i], now[j]) < 0.98
              )
                steps.push(Math.abs(now[i] - now[j]))
          }
          steps.sort((a, b) => a - b)
          Object.assign(row, {
            area,
            kept: area ? kept / area : 1,
            // Within the edge of the opening, from one pixel to the next.
            grain: steps.length > 50 ? steps[Math.floor(steps.length * 0.9)] : 0,
            // The largest piece left, as a share of the largest piece without
            // the opening. Same pixels, same links: one means nothing came off.
            joined: largest(woody(now), on) / Math.max(1, largest(woody(whole), on))
          })
        }
      // The lens stands still and the opening runs past the stem at full
      // speed. Any change of a pixel is the work of the opening alone.
      const near = views
        .filter(v => v.name === spot.name && v.area && v.hidden > 40)
        .sort((a, b) => b.hidden - a.hidden)[0]
      if (!near) continue
      Object.assign(rig, { yaw: (near.az * Math.PI) / 180, angle, zoom: near.zoom, hard: true })
      w.flush()
      for (const m of woods) m.layers.disable(29)
      own.layers.enable(29)
      let last = null,
        jump = 0,
        flips = 0
      for (let k = -40; k <= 40; k++) {
        const now = green(aside((k * K * speed) / 60, () => shot(WOOD)))
        if (last)
          for (let i = 0; i < W * H; i++) {
            const d = Math.abs(now[i] - last[i])
            jump = Math.max(jump, d)
            if (d > 0.5) flips++
          }
        last = now
      }
      motion.push({ name: spot.name, az: near.az, zoom: near.zoom, jump, flips })
    }
    // From afar the island is the subject and every stem stays whole.
    const overview = [140, 304].map(zoom => {
      Object.assign(rig, { zoom, angle: 0.6, hard: true })
      w.flush()
      for (const m of woods) m.layers.enable(29)
      const now = shot(WOOD),
        whole = shut(() => shot(WOOD))
      return now.reduce((n, x, i) => n + (Math.abs(x - whole[i]) > 2), 0)
    })
    return { views, motion, overview, gl: gl.getError() }
  } finally {
    for (const [mat, text] of flat) {
      mat.fragmentShader = text
      mat.needsUpdate = true
    }
    for (const [m, mask] of layers) m.layers.mask = mask
    cam.layers.mask = world
  }
}

const label = v => [v.name, v.zoom, v.az + '°'].join(' ')
export async function treeSight(options = {}) {
  const { p, b, errors, remote } = await open({
    width: 360,
    height: 360,
    query: 'test=1&sync=1&clean=1',
    ...options
  })
  try {
    const data = await p.evaluate(treeView, {
      spots: treeSpots,
      zooms: [8, 14],
      step: 15,
      angle: 0.2,
      speed: rates.疾跑
    })
    return { ...data, errors, remote }
  } finally {
    await b.close()
  }
}
// The figures a report or a comparison prints.
export function treeSummary({ views, motion, overview }) {
  const solid = views.filter(v => v.area > 200),
    crossing = solid.filter(v => v.hidden > 40),
    low = (list, key) => list.reduce((a, b) => (a[key] < b[key] ? a : b), list[0]),
    mean = (list, key) => list.reduce((s, v) => s + v[key], 0) / list.length
  return {
    views: views.length,
    solid: solid.length,
    crossing: crossing.length,
    gone: views.filter(v => v.veil < 0.03).length,
    seen: [mean(views, 'seen'), low(views, 'seen').seen, label(low(views, 'seen'))],
    kept: [mean(solid, 'kept'), low(solid, 'kept').kept, label(low(solid, 'kept'))],
    joined: [mean(solid, 'joined'), low(solid, 'joined').joined, label(low(solid, 'joined'))],
    broken: solid.filter(v => v.joined < 0.8).length,
    grain: Math.max(...solid.map(v => v.grain)),
    jump: Math.max(...motion.map(m => m.jump)),
    flips: motion.reduce((s, m) => s + m.flips, 0),
    overview
  }
}
export function checkTrees(data) {
  const { views, motion, overview, errors, remote, gl } = data,
    s = treeSummary(data)
  assert.deepEqual([...errors, ...remote], [])
  assert.equal(gl, 0)
  assert.equal(views.length, treeSpots.length * 2 * 24)
  // The willow only ever stands right before the kitten, where the rig takes
  // the whole stem out. The other two trees have to pass it at an angle.
  assert.ok(s.crossing > 11 && motion.length > 2, '没有树干经过小猫 ' + s.crossing)
  for (const v of views) assert.ok(v.seen > 0.97, '树干挡住小猫 ' + label(v) + ' ' + v.seen)
  for (const v of views.filter(v => v.area > 200)) {
    assert.ok(v.kept > 0.86, '树干没挡住小猫也被切掉 ' + label(v) + ' ' + v.kept)
    assert.ok(v.joined > 0.8, '树冠与树根断开 ' + label(v) + ' ' + v.joined)
    assert.ok(v.grain < 0.16, '让位边缘生硬或有网点 ' + label(v) + ' ' + v.grain)
  }
  assert.ok(s.kept[0] > 0.985, '树形保留 ' + s.kept[0])
  for (const m of motion) {
    assert.ok(m.jump > 0.05, '开口没有扫过树干 ' + m.name)
    assert.ok(m.jump < 0.62, '移动时闪烁 ' + m.name + ' ' + m.jump)
  }
  assert.deepEqual(overview, [0, 0], '全景不应剔除树干')
  return s
}
