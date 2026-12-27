// Compare an uninterrupted visit to the same inputs with K examples inserted.
// Use the normal five-pose queue, including the actual ball and mouth meshes.
import assert from 'node:assert/strict'
import { open } from '#tools/qa/browser.mjs'
import { shore } from '#game/life/targets.mjs'

const { p, b, errors, remote } = await open({ width: 1100, height: 740 })
try {
  const LEAD = '手动带路',
    ROAM = '自主活动'
  // Who leads is chosen in the settings and nowhere else.
  const leads = async mode => {
    await p.click('#tuneButton')
    await p.click(`input[name=control][value="${mode}"]`)
    await p.click('#close')
    assert.equal(await p.evaluate(() => meadow.control.mode), mode)
  }
  const preview = async i => {
    await p.keyboard.press('k')
    // K stays shut while the kitten is on its own. What an example would do to
    // its errand has to hold all the same.
    if (await p.evaluate(() => meadow.control.auto)) {
      assert.equal(await p.locator('#sheet [data-example]:visible').count(), 0)
      await p.evaluate(i => meadow.tape.preview(i), i)
    } else await p.click('#sheet [data-example="' + i + '"]')
    assert.equal(await p.evaluate(() => meadow.tape.playing), true)
  }
  // No previous recording, no playback camera and only a partial queue.
  const fresh = await p.evaluate(() => {
    meadow.ui.play.send('衔回')
    meadow.step(3, {})
    return meadow.env.life.save()
  })
  await preview(5)
  await p.keyboard.press('Escape')
  assert.equal(await p.evaluate(() => meadow.tape.run), null)
  assert.deepEqual(await p.evaluate(() => meadow.env.life.save()), fresh)
  await p.evaluate(bank => {
    const w = meadow,
      k = w.kit,
      d = k.d,
      e = w.env,
      t = w.tape
    e.life.reset()
    w.ui.go(0)
    w.graphics.apply({ quality: 90, particles: 75 })
    w.setStyle('水彩')
    k.s.soft = 0.49
    d.mood.set('好奇')
    const edited = (d.lib.喝水 = { ...d.lib.喝水, name: '我的喝水' })
    t.record()
    w.flush(13, {})
    t.stop(false)
    const personal = JSON.stringify(t.run)
    let choices
    e.life.policy = () => {
      choices++
      return '喝水'
    }
    window.begin = id => {
      choices = 0
      t.init(id === '喝水' ? { ...t.run.start, ...bank } : t.run.start)
      e.air.change({ preset: '初雪', cycle: false, season: '随天气', time: '随天气' })
      if (id !== '喝水') w.ui.play.send(id)
    }
    const sig = v => {
      const bytes = ArrayBuffer.isView(v)
        ? new Uint8Array(v.buffer, v.byteOffset, v.byteLength)
        : new TextEncoder().encode(JSON.stringify(v))
      let h = 0
      for (const byte of bytes) h = Math.imul(33, h) ^ byte
      return h >>> 0
    }
    window.sampleVisit = (steps = 0) => {
      w.flush(steps, {})
      const q = e.life.q,
        ball = w.actors.getObjectByName('橘子毛线球')
      return {
        playback: t.mode,
        action: k.st.id,
        tick: k.st.tick,
        task: q.task?.id,
        stage: q.task?.stage,
        marker: q.task?.marker,
        auto: q.auto,
        choices,
        wins: { ...q.wins },
        pose: [k.st.x, k.st.y, k.st.z, k.st.yaw, k.st.t],
        travel: [d.time, d.total, d.speed],
        settings: t.snapshot(),
        graphics: w.graphics.values,
        personal: JSON.stringify(t.run) === personal && d.lib.喝水 === edited,
        carried: !!q.toy?.carried,
        ball: ball.visible ? ball.position.toArray() : null,
        lip: w.cat.display.lipWorld.toArray(),
        hand: k.s.active,
        queue: sig(k.pipe.queue.map(row => row.state)),
        cat: sig(w.cat.pos),
        face: sig(d.mood),
        life: sig(q),
        weather: sig(e.air.save()),
        scene: sig([e.memo, e.motion, e.buddy, e.butterflies, e.canopy.save()]),
        grass: sig(e.turf.data),
        waves: sig(e.waves.tex)
      }
    }
  }, shore[0])
  // The ball is asked for. The drink is the kitten's own idea.
  const begin = async id => {
    if (id === '喝水') await leads(LEAD)
    await p.evaluate(id => window.begin(id), id)
    if (id === '喝水') await leads(ROAM)
  }
  for (const id of ['衔回', '喝水']) {
    await begin(id)
    const control = await p.evaluate(id => {
      const w = meadow,
        rows = []
      const q = w.env.life.q
      const mark = n => rows.push({ n, frame: window.sampleVisit(n) })
      const until = check => {
        let n = 0
        while (!check() && n < 2400) {
          w.step(1, {})
          n++
        }
        if (!check()) throw Error(id + ' ' + (q.task?.stage || q.message))
        rows.push({ n, frame: window.sampleVisit() })
      }
      mark(24)
      if (id === '衔回') until(() => q.task?.returning && w.kit.st.speed > 1)
      else until(() => q.task?.marker === 2)
      mark(1)
      mark(5)
      until(() => q.wins[id] === 1)
      mark(20)
      return rows
    }, id)
    assert.equal(control[0].frame.settings.delay, 5)
    assert.ok(control.every(r => r.frame.personal && !r.frame.hand))
    if (id === '衔回') assert.ok(control[0].frame.ball && control[1].frame.carried)
    else assert.ok(control[1].frame.auto && control[1].frame.choices === 1)
    await begin(id)
    for (const [i, { n, frame }] of control.entries()) {
      const actual = await p.evaluate(n => window.sampleVisit(n), n)
      assert.deepEqual(actual, frame, id + ' 连续第 ' + frame.tick + ' 步')
      if (![0, 1, 4].includes(i)) continue
      await preview(i === 1 ? 4 : 0)
      if (i !== 4)
        await p.evaluate(
          async target => {
            const w = meadow,
              t = w.tape
            w.step(42, {})
            t.play()
            w.step(target + 15, {})
            await t.seek(target)
            t.orbit()
            w.rig.orbit(85, -26)
            w.flush()
          },
          i === 1 ? 199 : 305
        )
      if (i === 1) assert.equal(await p.evaluate(() => meadow.kit.s.active), true)
      if (i === 0) await p.keyboard.press('Escape')
      else {
        await p.click('#recEnd')
        await p.keyboard.press('Escape')
      }
      const restored = await p.evaluate(() => window.sampleVisit())
      assert.deepEqual(restored, frame, id + ' 退出示范第 ' + frame.tick + ' 步')
    }
    console.log(
      id,
      control.map(r => r.frame.tick),
      '退出和后续一致'
    )
  }
  // A plain manual pose still returns standing. Do not erase what happened
  // at this bank just because the last interaction has already completed.
  await leads(LEAD)
  const manual = await p.evaluate(() => {
    // Handing the kitten back had cleared the face. It is the player's again.
    meadow.ui.face('好奇')
    meadow.kit.d.request('坐下')
    return window.sampleVisit(43)
  })
  assert.equal(manual.action, '坐下')
  await preview(3)
  await p.evaluate(() => meadow.flush(63, {}))
  await p.keyboard.press('Escape')
  const standing = await p.evaluate(() => window.sampleVisit())
  assert.equal(standing.action, '站立')
  for (const key of ['settings', 'life', 'weather', 'scene', 'grass', 'waves', 'graphics', 'personal'])
    assert.deepEqual(standing[key], manual[key], key)

  await p.evaluate(() => meadow.ui.play.send('衔回'))
  await preview(2)
  const before = await p.evaluate(() => {
    meadow.flush(206, {})
    return meadow.tape.snapshot()
  })
  await p.keyboard.down('w')
  const end = await p.evaluate(() => {
    meadow.step(1)
    return window.sampleVisit()
  })
  await p.keyboard.up('w')
  assert.equal(end.playback, '')
  assert.ok(end.personal && !end.task && !end.ball)
  assert.ok(Math.hypot(end.pose[0] - before.x, end.pose[2] - before.z) < 0.05)
  assert.equal(end.settings.name, '好奇')
  assert.equal(end.settings.soft, 0.49)
  assert.deepEqual([...errors, ...remote], [])
} finally {
  await b.close()
}
