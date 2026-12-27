import assert from 'node:assert/strict'

// Exercise the real settings, not just the labels supplied by the test.
export function checkViews(views, scenes, budgets) {
  let index = 0
  for (const [size, group] of scenes) {
    for (const [preset, season, time, style, profile, , , , , zoom] of group) {
      const view = views[index++]
      const target = budgets[profile]
      assert.deepEqual(view.graphics, target, profile)
      assert.deepEqual(
        [view.preset, view.season, view.style, view.shade],
        [preset, season, style, target.shade]
      )
      if (time !== '随天气') assert.equal(view.time, time)
      assert.equal(view.zoom, zoom)
      assert.deepEqual(
        view.pixels,
        [size.width, size.height].map(x => Math.floor(x * (target.quality / 100))),
        preset
      )
    }
  }
  assert.ok(views.some(v => v.preset === '晨雾' && v.mist))
  assert.ok(views.some(v => !v.mist) && views.some(v => v.wide === 1))
  assert.ok(views.some(v => v.mirrors > 0 && v.blades > 0 && v.flowers > 0))
}

const MiB = 1024 * 1024
// The first encounters with a scene or a movement compile new code. Check the
// maximum retained growth AND the later half separately in each phase. These
// are regression budgets for this route, not estimates of graphics memory.
function heapGrowth(samples) {
  const growth = {}
  for (const [key, limit] of [
    ['usedSize', 3],
    ['backingStorageSize', 1],
    ['embedderHeapUsedSize', 1]
  ]) {
    const values = samples.map(v => v.heap[key])
    const mid = Math.floor(values.length / 2)
    const peak = Math.max(...values) - values[0]
    const net = values.at(-1) - values[0]
    const tail = values.at(-1) - values[mid]
    growth[key] = { peak, net, tail }
    const title = samples[0].name + ' 到 ' + samples.at(-1).name + ' ' + key
    assert.ok(peak <= limit * MiB, title + ' 峰值增量 ' + peak)
    if (values.length >= 8) assert.ok(tail <= MiB, title + ' 后半段增量 ' + tail)
  }
  return growth
}

const roles = ['color', 'front', 'mist', 'shadow', 'water']
function checkTargets(row, prev) {
  const { name, retained, roles: stats } = row
  assert.deepEqual(Object.keys(retained).sort(), roles, name)
  for (const role of roles) {
    const active = retained[role].filter(t => !t.released)
    const retired = retained[role].filter(t => t.released)
    const label = name + ' ' + role
    assert.equal(active.length, 1, label)
    // Disabled fog can keep the last already disposed shadow texture in
    // its uniform. Its WebGL attachments must have been deleted regardless.
    assert.ok(!retired.length || (role === 'shadow' && retired.length === 1 && retired[0].mistShade), label)
    if (prev) {
      assert.ok(stats[role].uses > prev.roles[role].uses, label + ' 未绘制')
      assert.ok(stats[role].released > prev.roles[role].released, label + ' 未释放')
    }
  }
  assert.equal(stats.shadow.created - stats.shadow.released, 1, name)
  const [color] = retained.color
  assert.deepEqual([color.width, color.height], row.view, name)
}

export function checkResources({ rows, walk, cycles, seconds, errors, remote }) {
  assert.deepEqual([...errors, ...remote], [])
  for (const r of rows) {
    assert.equal(r.glError, 0, r.name)
    assert.equal(r.untrackedStores, 0, r.name)
    assert.ok(!r.lost && !r.contextLost, r.name)
  }
  const base = rows[2] // second complete warm-up, before all measured changes
  const turns = rows.slice(3, cycles + 3)
  const walking = rows.slice(cycles + 3, -1)
  const last = rows.at(-1)
  assert.equal(turns.length, cycles)
  assert.equal(walking.length, walk.length)
  assert.equal(walk.at(-1).tick - turns.at(-1).tick, seconds * 120)
  const returns = walk.reduce((n, b) => n + b.returned, 0)
  const distance = walk.reduce((n, b) => n + b.distance, 0)
  assert.ok(returns >= 2 && distance > 0, JSON.stringify(walk))
  assert.ok(walking.at(-1).mirrors > turns.at(-1).mirrors)
  assert.ok(new Set(walking.map(b => b.blades)).size > 1)
  assert.ok(
    base.bufferBytes > 0 && base.three.programs > 0 && base.three.geometries > 0 && base.three.textures > 0
  )
  assert.equal(base.handles.Program.live, base.three.programs)
  assert.equal(base.dom.documents, 1)
  assert.deepEqual(base.timers, { timeout: 0, interval: 0, frame: 0 })
  checkTargets(base)
  for (let i = 3; i < rows.length; i++) {
    const r = rows[i]
    const sameRoute = i < cycles + 3 || r === last
    checkTargets(r, sameRoute ? rows[i - 1] : null)
    if (sameRoute) {
      for (const role of roles) {
        const live = row => row.retained[role].find(t => !t.released)
        assert.deepEqual(live(r), live(base), r.name + ' ' + role)
      }
    }
    for (const key of ['three', 'scene', 'view', 'bufferBytes', 'dom', 'elements', 'timers']) {
      assert.deepEqual(r[key], base[key], r.name + ' ' + key)
    }
    for (const key of ['mark', 'measure']) {
      assert.equal(r.timeline[key], base.timeline[key], r.name + ' ' + key)
    }
    for (const [key, v] of Object.entries(base.handles)) {
      const h = r.handles[key],
        label = r.name + ' ' + key
      assert.equal(h.live, v.live, label)
      assert.equal(h.collected, v.collected, label + ' 未显式释放')
      assert.equal(h.made - h.deleted - h.collected, h.live, label)
    }
  }
  for (const key of ['Texture', 'Framebuffer', 'Renderbuffer']) {
    assert.ok(turns.at(-1).handles[key].deleted > base.handles[key].deleted, key + ' 未释放')
  }
  return {
    returns,
    distance,
    changes: heapGrowth([base, ...turns]),
    travel: heapGrowth([turns.at(-1), ...walking, last])
  }
}
