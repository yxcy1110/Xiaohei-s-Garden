// Real WebGL context loss on the standalone page. Observe the native events
// and the game's own ready flag, never assume a driver finishes in N ms.
import assert from 'node:assert/strict'
import { open } from '#tools/qa/browser.mjs'
import { writeJson } from '#tools/lib/paths.mjs'
import { climates } from '#tools/qa/climate.mjs'

const { p, b, errors, remote, snap } = await open({ width: 1120, height: 700 })
const results = []
function watch() {
  const w = meadow,
    stage = document.getElementById('stage'),
    gl = w.renderer.getContext(),
    canvas = gl.canvas
  function state() {
    const { tape, kit } = w
    return {
      tick: kit.st.tick,
      frames: w.frames,
      lost: w.lost,
      mode: tape.mode,
      position: tape.t,
      review: tape.paused,
      paused: w.paused,
      freeze: w.freeze,
      running: !!w.running,
      holding: kit.s.active,
      walking: w.input.get().v,
      panel: w.ui.opened,
      zoom: w.rig.zoom,
      shade: w.graphics.values.shade,
      shadows: w.renderer.shadowMap.enabled && w.renderer.shadowMap.autoUpdate,
      receiver: w.cat.mesh.receiveShadow,
      programs: w.renderer.info.programs.length,
      calls: w.renderer.info.render.calls
    }
  }
  const q = (window.recovery = { losses: [], returns: [], late: [], links: 0, checks: 0 })
  q.lose = () => {
    const ext = gl.getExtension('WEBGL_lose_context')
    q.restore = () => ext.restoreContext()
    ext.loseContext()
  }
  canvas.addEventListener(
    'webglcontextlost',
    e => {
      q.losses.push({ trusted: e.isTrusted, ...state() })
    },
    true
  )
  canvas.addEventListener(
    'webglcontextrestored',
    e => {
      q.returns.push({ trusted: e.isTrusted, ...state() })
      q.links = q.checks = 0
    },
    true
  )
  new MutationObserver(() => {
    if (stage.dataset.ready === 'true') q.ready = { ...state(), links: q.links, checks: q.checks }
  }).observe(stage, { attributes: true, attributeFilter: ['data-ready'] })
  for (const key of ['linkProgram', 'getProgramInfoLog']) {
    const fn = gl[key]
    gl[key] = function (...args) {
      const value = fn.apply(this, args)
      if (stage.dataset.ready === 'true') q.late.push(key)
      if (key === 'linkProgram') {
        if (++q.links === 10 && q.again) {
          q.again = false
          canvas.addEventListener('webglcontextlost', () => setTimeout(q.restore, 200), { once: true })
          setTimeout(q.lose, 0)
        }
      } else q.checks++
      return value
    }
  }
  return state()
}
try {
  const first = await p.evaluate(watch)
  assert.ok(first.programs > 0 && first.paused && !first.running)
  async function cycle(name, during, repeat = false) {
    const index = await p.evaluate(() => {
      const q = window.recovery
      const n = q.losses.length
      q.lose()
      return n
    })
    await p.waitForSelector('#stage[data-ready=false]')
    if (during) await during()
    await p.evaluate(again => {
      const q = window.recovery
      q.again = again
      q.restore()
    }, repeat)
    await p.waitForSelector('#stage[data-ready=true]')
    const result = await p.evaluate(index => {
      const q = window.recovery
      return { losses: q.losses.slice(index), returns: q.returns.slice(index), after: q.ready }
    }, index)
    results.push({ name, ...result })
    const { losses, returns, after } = result,
      before = losses[0]
    console.log(
      name,
      '丢失',
      losses.length,
      '起止步',
      before.tick,
      after.tick,
      '程序、链接、检查',
      after.programs,
      after.links,
      after.checks
    )
    assert.equal(losses.length, repeat ? 2 : 1)
    assert.equal(returns.length, losses.length)
    for (const item of [...losses, ...returns, after]) {
      if (item !== after) assert.ok(item.trusted)
      assert.equal(item.shade, before.shade)
      assert.equal(item.shadows, before.shade)
      assert.equal(item.receiver, before.shade)
      for (const key of ['tick', 'frames', 'lost', 'mode', 'position', 'review', 'freeze', 'running'])
        assert.equal(item[key], before[key], name + ' ' + key)
    }
    assert.equal(after.paused, before.paused)
    assert.ok(after.calls > 5)
    assert.equal(after.links, after.programs)
    assert.equal(after.checks, after.programs)
    return after
  }

  const head = () =>
    p.evaluate(() => {
      const a = meadow.cat.display.headWorld.clone().project(meadow.camera)
      return [((1 + a.x) * innerWidth) / 2, ((1 - a.y) * innerHeight) / 2]
    })
  await p.keyboard.down('w')
  await p.mouse.move(...(await head()))
  await p.mouse.down()
  assert.ok(await p.evaluate(() => meadow.kit.s.active && meadow.input.get().v !== 0))
  const idle = await cycle('抓起、松手、改窗口', async () => {
    await p.mouse.up()
    await p.keyboard.up('w')
    await p.setViewportSize({ width: 1140, height: 720 })
    await p.keyboard.press('k')
    await p.mouse.click(510, 290)
    await p.mouse.wheel(0, 210)
  })
  assert.ok(!idle.walking && !idle.panel && !idle.holding && !idle.running)
  assert.equal(idle.zoom, first.zoom)
  assert.equal(idle.programs, first.programs)
  // Switching to a wide view or turning off depth of field after a restore
  // must not make a player wait for the other grading program to link.
  const lateGrading = await p.evaluate(() => {
    const w = window.meadow
    for (const on of [false, true]) {
      w.graphics.setDepthOfField(on)
      w.draw(0, true)
    }
    return window.recovery.late
  })
  assert.deepEqual(lateGrading, [], '恢复后切换景深不应重新链接着色程序')
  await p.mouse.move(...(await head()))
  await p.mouse.down()
  assert.ok(await p.evaluate(() => meadow.kit.s.active), '恢复后仍可抓起')
  await p.mouse.up()
  await p.evaluate(() => {
    meadow.graphics.apply({ shade: false })
    meadow.paused = false
    meadow.tape.record()
    meadow.play()
  })
  await p.waitForFunction(() => meadow.tape.t >= 60)
  const rec = await cycle('记录中再次打断预热', null, true)
  assert.equal(rec.mode, 'rec')
  assert.equal(rec.shade, false)
  await p.waitForFunction(t => meadow.tape.t >= t + 24, rec.position)
  await p.evaluate(() => {
    const w = meadow
    w.tape.stop(false)
    w.tape.play()
    w.step(8, {})
    w.tape.paused = true
  })
  const review = await cycle('已暂停的回放')
  assert.ok(review.review && review.mode === 'play' && review.position === 8)
  assert.equal(review.shade, false)
  await p.evaluate(() => {
    meadow.graphics.apply({ shade: true })
    meadow.draw(0, true)
  })
  await p.click('#recPause')
  await p.waitForFunction(() => meadow.tape.paused && meadow.tape.t === meadow.tape.run.steps)
  await p.evaluate(() => {
    meadow.tape.stop(false)
    meadow.running = false
    meadow.paused = true
    meadow.freeze = true
  })
  // Exercise the coloured instance variant too. Once dust has been
  // emitted, the original uncoloured shader need never be used again.
  await p.evaluate(() => {
    const w = meadow
    w.kit.reset({ x: 0, z: 0, yaw: 0 })
    for (let i = 0; i < 40; i++) {
      w.step(3, { x: 0, z: -1, cam: 0, fast: true })
      w.fx.update(1 / 60)
    }
    w.draw(1 / 60, true)
  })
  const still = await cycle('手动停止后恢复')
  assert.ok(still.freeze && !still.running)
  const late = await p.evaluate(
    presets => {
      const w = meadow
      w.freeze = false
      const places = [
        [4, -58],
        [26, -63],
        [-27.5, -56.7],
        [-80, -27],
        [49.7, -23.9],
        [74, 26],
        [7.2, 4],
        [39, 43]
      ]
      for (const [i, [x, z]] of places.entries()) {
        const time = i % 3 === 1 ? '夜晚' : '白天'
        w.env.air.change({ preset: presets[i], season: '随天气', time, cycle: false }, true)
        w.kit.reset({ x: x / w.unit, z: z / w.unit, yaw: 0 })
        w.step(8, {})
        Object.assign(w.rig, {
          zoom: [12, 55, 150, 5][i % 4],
          angle: 0.17 + 0.2 * (i % 2),
          yaw: (i * Math.PI) / 2,
          hard: true
        })
        w.draw(1 / 60, true)
      }
      return window.recovery.late
    },
    ['晴夏', '初雪', '金秋', '晨雾', '云涌', ...climates.map(x => x.preset)]
  )
  await snap('恢复 · 转景')
  assert.deepEqual(late, [], '恢复后首次换景仍有遗漏')
  // Interrupt the opening pass itself. Even the short initial pose settle
  // must not start again while there is no view.
  await p.addInitScript(() => {
    const proto = WebGL2RenderingContext.prototype,
      link = proto.linkProgram
    let count = 0
    proto.linkProgram = function (...args) {
      const result = link.apply(this, args)
      if (++count === 80) {
        const ext = this.getExtension('WEBGL_lose_context')
        const q = (window.interruption = {})
        const sample = () => [
          window.meadow?.frames,
          window.meadow?.kit.st.tick,
          document.getElementById('stage').dataset.ready
        ]
        this.canvas.addEventListener(
          'webglcontextlost',
          () => {
            q.before = sample()
            setTimeout(() => ext.restoreContext(), 350)
          },
          { once: true }
        )
        this.canvas.addEventListener(
          'webglcontextrestored',
          () => {
            q.after = sample()
          },
          { once: true }
        )
        setTimeout(() => ext.loseContext(), 0)
      }
      return result
    }
  })
  const url = new URL(p.url())
  url.search = ''
  for (const shade of [true, false]) {
    if (!shade) await p.evaluate(() => meadow.graphics.apply({ shade: false }))
    await p.goto(url.href)
    await p.waitForFunction(() => window.interruption?.after && meadow.frames >= 4)
    const early = await p.evaluate(() => ({
      ...window.interruption,
      programs: meadow.renderer.info.programs.length,
      shade: meadow.graphics.values.shade,
      map: !!meadow.sun.shadow.map,
      receiver: meadow.cat.mesh.receiveShadow
    }))
    results.push({ name: shade ? '加载中断' : '关闭阴影后重载中断', ...early })
    assert.deepEqual(early.after, early.before)
    assert.equal(early.before[0], 0)
    assert.notEqual(early.before[2], 'true')
    assert.equal(early.programs, first.programs)
    assert.equal(early.shade, shade)
    assert.equal(early.receiver, shade)
    assert.equal(early.map, shade)
  }
  assert.deepEqual([...errors, ...remote], [])
} finally {
  if (process.argv[2]) writeJson(process.argv[2], { results, errors, remote })
  await b.close()
}
