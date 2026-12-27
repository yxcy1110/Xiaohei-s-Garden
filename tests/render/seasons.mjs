// Leaves, windfalls and shore ice in the real offline page: what the state
// says is what is drawn, a run stirs the leaves and standing does not, one
// fruit is never seen twice, and the ice gives way before the paws.
//   node tests/render/seasons.mjs [report.json] [落叶|落果|岸冰]
// Without a name all three parts run, one after the other in one page.
// Pictures go to the QA folder under screens/season.
import assert from 'node:assert/strict'
import { open } from '#tools/qa/browser.mjs'
import { writeJson, report } from '#tools/lib/paths.mjs'

const all = ['落叶', '落果', '岸冰'],
  args = process.argv.slice(2),
  file = args.find(a => a.endsWith('.json')),
  only = args.filter(a => a !== file),
  part = name => !only.length || only.includes(name)
assert.ok(
  only.every(name => all.includes(name)),
  '没有这一段 ' + only.join('、')
)
const { p, b, errors, remote, snap } = await open({
  width: 1120,
  height: 700,
  query: 'test=1&sync=1&clean=1',
  screens: report('screens', 'season')
})
const autumn = { preset: '金秋', season: '秋', time: '随天气', power: 0.6, direction: 23, cycle: false },
  winter = { ...autumn, preset: '晴夏', season: '冬' }
// Places in drawing units; the camera as [yaw, angle, zoom].
const stand = (sky, at, yaw, cam, steps = 60) =>
  p.evaluate(
    ({ sky, at, yaw, cam, steps }) => {
      const w = window.meadow
      w.env.air.change(sky, true)
      w.kit.reset({ x: at[0] / w.unit, z: at[1] / w.unit, yaw })
      w.rig.reset(0)
      Object.assign(w.rig, { yaw: cam[0], angle: cam[1], zoom: cam[2] })
      w.flush(steps, { x: 0, z: 0, cam: cam[0] })
    },
    { sky, at, yaw, cam, steps }
  )
const leaves = () =>
  p.evaluate(() => {
    const w = window.meadow,
      { fall } = w.env.canopy.seasons
    const drawn = []
    w.scene.traverse(m => {
      if (m.name?.startsWith('落叶 · '))
        drawn.push(m.visible ? m.userData.out * m.geometry.attributes.spot.count : 0)
    })
    return {
      gusts: fall.gusts,
      aloft: fall.aloft,
      live: fall.live,
      drawn: Math.round(drawn.reduce((a, v) => a + v, 0))
    }
  })
const go = (steps, x, z, fast = false) =>
  p.evaluate(
    ({ steps, x, z, fast }) => window.meadow.flush(steps, { x, z, fast, cam: window.meadow.rig.yaw }),
    {
      steps,
      x,
      z,
      fast
    }
  )
try {
  const result = {}
  if (part('落叶')) {
    await stand(autumn, [8, 101], -1.57, [0.15, 0.28, 13], 240)
    const calm = await leaves()
    assert.equal(calm.gusts, 0, '静止不得卷起落叶')
    assert.ok(calm.live > 240 && Math.abs(calm.drawn - calm.live) <= 2, JSON.stringify(calm))
    await go(130, -1, 0, true)
    const run = await leaves()
    await snap('跑过卷起落叶')
    await go(90, 0, 0)
    const halt = await leaves()
    await go(480, 0, 0)
    const later = await leaves()
    assert.ok(run.gusts >= 6, '跑动只卷起 ' + run.gusts)
    assert.equal(later.gusts, halt.gusts, '停下后仍在触发')
    result.leaves = { calm, run, halt, later }
    // The four looks, and the light setting with half of them.
    await stand(autumn, [-27.6, 90.1], -1.3, [-0.6, 0.3, 11], 60)
    for (const style of ['夏日手绘', '赛璐璐', '水彩', '绘本']) {
      await p.evaluate(style => (window.meadow.setStyle(style), window.meadow.flush()), style)
      await snap('落叶 · ' + style)
    }
    await p.evaluate(() => (window.meadow.setStyle('澄光'), window.meadow.flush()))
    const all = await leaves()
    await p.evaluate(() => {
      const w = window.meadow
      w.params.u.renderBudget.value.z = 0.4
      w.flush()
    })
    const light = await leaves()
    assert.ok(light.drawn < all.drawn * 0.65 && light.live === all.live, '轻量档只减少绘制')
    await p.evaluate(() => (window.meadow.params.u.renderBudget.value.z = 1))
    result.light = [light.drawn, all.drawn]
  }
  // A windfall, from the twig to the last bite. It lies in the same list as
  // whatever the player has put down.
  if (part('落果')) {
    await stand(autumn, [-14, -66], 2.8, [-0.25, 0.3, 17], 30)
    const drop = await p.evaluate(() => {
      const w = window.meadow,
        { q } = w.env.life,
        { orchard } = w.env.canopy.seasons
      if (!Array.isArray(q.gifts)) throw Error('活动场还没有接好物件，缺少 life.q.gifts')
      let mesh
      w.scene.traverse(m => m.name === '果树 · 果' && (mesh = m))
      const { trip } = mesh.geometry.attributes
      const drawn = seat => [trip.getX(seat), trip.getY(seat), trip.getZ(seat), trip.getW(seat)]
      const before = orchard.onTree
      orchard.next = 27
      orchard.due = 0.3
      const path = []
      let id
      for (let i = 0; i < 90; i++) {
        w.flush(4, {})
        const f = orchard.fruit.find(f => f.seat === 27)
        if (!f) continue
        id = f.id
        const g = q.gifts.find(g => g.id === id),
          d = drawn(27)
        path.push({
          y: f.y * w.unit,
          off: Math.hypot(d[0] - f.x * w.unit, d[1] - f.y * w.unit, d[2] - f.z * w.unit),
          size: d[3],
          listed: !!g && g.kind === '落果' && g.source === 'tree' && Math.abs(g.x - f.x) < 1e-9,
          settled: f.settled
        })
      }
      const after = orchard.onTree,
        gift = q.gifts.find(g => g.id === id)
      gift.consumed = true
      w.flush(2, {})
      const eaten = { size: drawn(27)[3], listed: q.gifts.some(g => g.id === id), onTree: orchard.onTree }
      return { before, after, path, eaten }
    })
    assert.equal(drop.after, drop.before - 1)
    assert.ok(drop.path.every(q => q.off < 0.01 && q.size > 0.99 && q.listed))
    assert.ok(drop.path[0].y > 30 && drop.path.at(-1).settled)
    const low = Math.min(...drop.path.slice(0, 40).map(q => q.y)),
      touch = drop.path.findIndex(q => q.y < low + 0.5)
    assert.ok(Math.max(...drop.path.slice(touch).map(q => q.y)) > low + 1.2, '落地应弹起')
    assert.ok(drop.eaten.size <= 0 && !drop.eaten.listed, '吃掉后不再绘制')
    result.fruit = { before: drop.before, after: drop.after, eaten: drop.eaten, steps: drop.path.length }
    await snap('院中落果')
  }
  if (part('岸冰')) {
    await stand(winter, [-46, 40], 3.1, [-0.2, 0.42, 14], 60)
    await snap('晴冬薄冰')
    // Bare ice against the same picture without it: local, not all over.
    const cover = await p.evaluate(() => {
      const w = window.meadow,
        gl = w.renderer.getContext(),
        { ice } = w.env.canopy.seasons
      const read = () => {
        w.flush()
        const data = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4)
        gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, data)
        return data
      }
      const a = read(),
        frost = ice.frost
      ice.frost = 0
      const o = read()
      ice.frost = frost
      let n = 0
      for (let i = 0; i < a.length; i += 4)
        if (Math.abs(a[i] - o[i]) + Math.abs(a[i + 1] - o[i + 1]) + Math.abs(a[i + 2] - o[i + 2]) > 18) n++
      return { frost, share: (4 * n) / a.length }
    })
    assert.ok(cover.share > 0.004 && cover.share < 0.2, JSON.stringify(cover))
    result.ice = cover
    // Down the bank and into the shallows on its own feet.
    const wade = await p.evaluate(() => {
      const w = window.meadow,
        { ice } = w.env.canopy.seasons,
        out = { wet: 0, hard: 0, met: 0, cracks: 0 }
      for (let i = 0; i < 90; i++) {
        w.flush(4, { x: 0, z: -1, cam: 0 })
        const { x, z } = w.kit.g.o,
          whole = ice.at(x, z - 1.9)
        out.met = Math.max(out.met, whole)
        const wet = w.env.memo.last?.inWater
        if (wet) out.wet++
        // Round every paw, half a body away.
        for (let a = 0; a < 8; a++)
          if (wet)
            out.hard = Math.max(
              out.hard,
              ice.at(x + 0.75 * Math.sin((a * Math.PI) / 4), z + 0.75 * Math.cos((a * Math.PI) / 4))
            )
      }
      out.cracks = ice.serial
      return out
    })
    await snap('涉水裂冰')
    assert.ok(wade.wet > 20 && wade.met > 0.1 && wade.cracks > 0, JSON.stringify(wade))
    assert.ok(wade.hard < 0.05, '猫爪碰到硬冰 ' + wade.hard)
    result.wade = wade
    await p.evaluate(
      sky => {
        window.meadow.env.air.change(sky)
        window.meadow.flush(480, {})
      },
      { ...winter, season: '春' }
    )
    await snap('回暖融冰')
    await stand({ ...winter, preset: '初雪' }, [-46, 40], 3.1, [-0.2, 0.42, 14], 60)
    await snap('雪天薄冰')
  }
  // A record taken here leads to the same garden again.
  const again = await p.evaluate(sky => {
    const w = window.meadow,
      e = w.env,
      text = () => JSON.stringify(e.canopy.seasons.save(), (k, v) => (ArrayBuffer.isView(v) ? [...v] : v))
    e.air.change(sky, true)
    w.flush(90, {})
    const at = e.save(),
      first = text()
    w.flush(200, {})
    const moved = text() !== first
    e.restore(at)
    w.flush()
    return { moved, same: text() === first, gl: w.renderer.getContext().getError() }
  }, autumn)
  assert.deepEqual(again, { moved: true, same: true, gl: 0 })
  assert.deepEqual([...errors, ...remote], [])
  console.log(JSON.stringify(result))
  if (file) writeJson(file, { ...result, errors, remote })
} finally {
  await b.close()
}
