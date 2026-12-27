// A whole take by hand: things dragged onto the lawn while the kitten does as it
// likes, weather, the change of who leads, the download, and the same file in a
// read-only copy of the page that has another afternoon behind it.
//   node tests/browser/tape.mjs [report.json]
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { mkdir, page, report, writeJson } from '#tools/lib/paths.mjs'
import { openOffers, offerTools } from '#tests/support/offers.mjs'

const folder = mkdir(report('tape'))
const LEAD = '手动带路',
  query = 'test=auto'
const { p, b, snap, errors, remote } = await openOffers({
  width: 1180,
  height: 800,
  query,
  screens: report('screens', 'tape')
})

const { card, rest } = offerTools(p)
const frame = (n = 0) =>
  p.evaluate(n => {
    const w = window.meadow
    const sig = v => {
      const bytes = ArrayBuffer.isView(v)
        ? new Uint8Array(v.buffer, v.byteOffset, v.byteLength)
        : new TextEncoder().encode(JSON.stringify(v))
      let h = 0
      for (const byte of bytes) h = Math.imul(33, h) ^ byte
      return h >>> 0
    }
    w.flush(n)
    const { life, air, waves, turf, buddy, canopy } = w.env,
      { q } = life,
      { st } = w.kit
    return {
      tick: w.tape.t,
      strays: w.tape.strays,
      act: st.id,
      at: [st.x, st.y, st.z, st.yaw, st.t],
      task: q.task && [
        q.task.id,
        q.task.stage,
        q.task.clip ?? '',
        q.task.gift ?? '',
        q.task.trip?.place ?? ''
      ],
      says: q.message,
      auto: q.auto,
      seed: q.seed,
      gifts: q.gifts.map(g => [g.id, g.kind, g.x, g.y, g.z, g.lift, g.left ?? 1, g.knock?.n ?? 0]),
      sky: [air.preset, air.season, air.sun, air.wind],
      buddy: [buddy.mode, buddy.state, buddy.x, buddy.z],
      life: sig(q),
      mood: sig(w.kit.d.mood),
      tree: sig(canopy.save()),
      water: sig(waves.tex),
      grass: sig(turf.data),
      cat: sig(w.cat.pos)
    }
  }, n)
const leads = async mode => {
  await p.click('#tuneButton')
  await p.click(`input[name=control][value="${mode}"]`)
  await p.click('#close')
}
const give = async (kind, ahead, side) => {
  // Aim at the lawn in front of the kitten. The real pointer picks the
  // world position and the game decides whether to accept the throw.
  const to = await p.evaluate(
    async ([ahead, side]) => {
      const { screenOf } = await import('kitten/game/controls/offers-pick.mjs')
      const w = window.meadow,
        { x, y, z, yaw } = w.kit.st,
        s = Math.sin(yaw),
        c = Math.cos(yaw)
      return screenOf(w, x + ahead * s + side * c, y, z + ahead * c - side * s)
    },
    [ahead, side]
  )
  const count = () =>
    p.evaluate(kind => {
      const { gifts } = window.meadow.env.life.q
      return [gifts.length, gifts.filter(g => g.source === 'player' && g.kind === kind).length]
    }, kind)
  const [all, same] = await count()
  await p.mouse.move(...(await card(kind)))
  await p.mouse.down()
  await p.mouse.move(to.x, to.y, { steps: 7 })
  await rest(110)
  await p.mouse.up()
  assert.deepEqual(await count(), [all + 1, same + 1], '放下了' + kind)
}
const tape = () =>
  p.evaluate(() => {
    const { mode, run, unsaved, t, strays } = window.meadow.tape
    return {
      mode,
      steps: run?.steps ?? 0,
      unsaved,
      t,
      strays,
      note: document.getElementById('tapeNote')?.textContent
    }
  })
const seen = []
const mark = async (n = 0) => seen.push(await frame(n))

try {
  assert.equal(await p.locator('#basket').count(), 1)
  const sent = await p.evaluateHandle(() => {
    const payloads = []
    document.addEventListener('offersent', e => payloads.push(e.detail.payload))
    return payloads
  })
  await frame(31)
  // One thing is on its way when the take begins.
  await give('鱼干', 2.3, 0.7)
  await p.evaluate(() => window.meadow.flush(8))
  assert.equal(await p.evaluate(() => window.meadow.tape.save()), null)
  const before = await frame()
  await p.click('#tuneButton')
  await p.click('#sheet [data-record="start"]')
  assert.equal((await tape()).mode, 'rec')
  await mark()
  assert.deepEqual({ ...seen[0], tick: 0 }, { ...before, tick: 0 }, '开始录制不改动现场')
  assert.ok(
    seen[0].gifts.some(g => g[1] === '鱼干' && g[5] > 0),
    '鱼干还在空中'
  )
  assert.equal(await p.evaluate(() => window.meadow.control.mode), '自主活动')
  await mark(50)
  await p.keyboard.press('k')
  assert.deepEqual(
    [(await tape()).mode, await p.evaluate(() => window.meadow.ui.opened)],
    ['rec', ''],
    '自主时 K 仍然锁住'
  )
  await give('纸团', 1.8, -1.1)
  const payloads = await sent.jsonValue()
  assert.deepEqual(
    payloads.map(p => p.kind),
    ['鱼干', '纸团']
  )
  await mark(70)
  await p.click('#weatherButton')
  await p.click('#sheet [data-season="秋"]')
  await p.click('#close')
  for (let i = 0; i < 6; i++) await mark(75)
  await snap('录制 · 小猫自己玩')
  assert.ok(
    seen.some(f => f.auto && f.task?.[3] && f.gifts.some(g => g[0] === f.task[3] && g[1] === '鱼干')),
    '自己去看了放下的东西'
  )

  // Taking the lead goes on in the same take.
  await leads(LEAD)
  assert.equal((await tape()).mode, 'rec')
  assert.equal(await p.evaluate(() => window.meadow.control.mode), LEAD)
  // It may still have to finish a bite.
  await mark(90)
  await p.keyboard.down('w')
  await mark(100)
  await p.keyboard.up('w')
  await mark(40)
  const [from, , to] = seen.slice(-3)
  assert.ok(
    Math.hypot(to.at[0] - from.at[0], to.at[2] - from.at[2]) > 0.5,
    '按 W 走出去 ' + from.act + to.act
  )
  await p.keyboard.press('k')
  assert.deepEqual([(await tape()).mode, (await tape()).unsaved], ['', true])
  const recorded = await p.evaluate(() => window.meadow.tape.run.events)

  // ---- the file ------------------------------------------------------------
  const [file] = await Promise.all([p.waitForEvent('download'), p.click('#tapeSave')])
  const saved = path.join(folder, 'take.json')
  await file.saveAs(saved)
  const kb = Math.ceil(fs.statSync(saved).size / 1024)
  let now = await tape()
  assert.equal(now.unsaved, false)
  assert.equal(now.note, `已导出活动记录 · ${kb} KB`)
  const [again, result] = await Promise.all([
    p.waitForEvent('download'),
    p.evaluate(() => window.meadow.tape.save())
  ])
  assert.deepEqual(result, { name: again.suggestedFilename(), kb })
  assert.match(result.name, /^小猫活动记录.*\.json$/)
  const repeated = path.join(folder, 'take-again.json')
  await again.saveAs(repeated)
  assert.ok(fs.readFileSync(saved).equals(fs.readFileSync(repeated)), '两次导出的文件应逐字节相同')
  const run = JSON.parse(fs.readFileSync(saved, 'utf8'))
  assert.deepEqual(run.events, recorded, '导出不增减或改写事件')
  assert.equal(run.steps, seen.at(-1).tick)
  assert.equal(run.start.life.auto, true)
  assert.equal(run.start.life.seed, seen[0].seed)
  assert.equal(seen.at(-1).auto, false)
  assert.deepEqual(
    run.events.filter(e => e[1] === 'offer'),
    [[50, 'offer', payloads[1]]],
    '起点已有鱼干，录制期间只有一次纸团投放'
  )
  assert.deepEqual(
    run.events.filter(e => e[1] === 'life' && e[2] === '手动'),
    [[570, 'life', '手动']]
  )
  assert.deepEqual(
    run.events.filter(e => e[1] === 'weather').map(e => [e[0], e[2].season]),
    [[120, '秋']]
  )
  assert.deepEqual(
    run.events.filter(e => e[1] === 'input').map(e => [e[0], Math.hypot(e[2], e[3]) > 0.045]),
    [
      [0, false],
      [660, true],
      [760, false]
    ],
    '手动带路前没有方向输入，按住 W 后移动，松开时停止'
  )
  assert.ok(run.events.some(e => e[1] === 'aim' && e[2].id === '探物'))

  // A take that isn't in a file is not replaced by one click, nor by an empty one.
  await p.click('#tapeBegin')
  await p.evaluate(() => window.meadow.flush(12))
  await p.click('#recEnd')
  assert.deepEqual([(await tape()).steps, (await tape()).unsaved], [12, true])
  await p.click('#tapeBegin')
  now = await tape()
  assert.equal(now.mode, '')
  assert.match(now.note, /还没有导出/)
  await p.click('#tapeBegin')
  assert.equal((await tape()).mode, 'rec')
  await p.click('#recEnd')
  assert.deepEqual([(await tape()).steps, (await tape()).unsaved], [12, true], '一步没录，上一段还在')

  // ---- another place -------------------------------------------------------
  const copy = path.join(mkdir(path.join(folder, 'readonly')), '小猫.html')
  if (fs.existsSync(copy)) fs.chmodSync(copy, 0o666)
  fs.copyFileSync(page('game'), copy)
  fs.chmodSync(copy, 0o444)
  const stamp = fs.statSync(copy).mtimeMs,
    url = pathToFileURL(copy)
  url.search = query
  await p.goto(url.href)
  await p.waitForSelector('#stage[data-ready=true]')
  assert.equal(await p.locator('#basket').count(), 1)
  assert.equal(await p.evaluate(() => window.meadow.tape.run), null)
  // Give this visit its own seed using the same entry point as startup.
  await p.evaluate(() => {
    window.meadow.env.life.begin(77, true)
    window.meadow.flush(90)
  })
  await leads(LEAD)
  await p.keyboard.press('k')
  const visit = await frame()
  assert.equal(visit.seed, 77)
  assert.notEqual(visit.seed, run.start.life.seed)
  assert.equal(visit.auto, false)
  const load = async name => {
    const [dialog] = await Promise.all([p.waitForEvent('filechooser'), p.click('#tapeLoad')])
    await dialog.setFiles(name)
  }
  const torn = path.join(folder, 'torn.json')
  fs.writeFileSync(
    torn,
    JSON.stringify({ ...run, origin: { ...run.origin, data: { sim: {}, state: {}, scene: {} } } })
  )
  await load(torn)
  await p.waitForFunction(() => /已载入/.test(document.getElementById('tapeNote').textContent))
  await p.click('#tapePlay')
  now = await tape()
  assert.deepEqual([now.mode, now.note], ['', '记录的起点无法读取'], '坏文件说明原因，不中断游玩')
  assert.deepEqual(await frame(), visit, '坏文件不改动小院')
  await load(saved)
  await p.waitForFunction(() => /从头回放/.test(document.getElementById('tapeNote').textContent))
  assert.equal((await tape()).unsaved, false)
  await p.click('#tapePlay')
  assert.equal((await tape()).mode, 'play')
  for (const [i, f] of seen.entries()) {
    const other = await frame(f.tick - (await tape()).t)
    assert.deepEqual(other, f, `连续回放第 ${f.tick} 步`)
    if (i === seen.length - 5) await snap('回放 · 只读副本')
  }
  // The last frame is paused. Looking around should keep the focused
  // slider, and a preview should work even while the clock stands still.
  const resting = await p.evaluate(() => {
    const { tape, ui } = window.meadow
    const pos = document.getElementById('recPosition')
    pos.focus()
    const watch = new MutationObserver(() => {})
    watch.observe(document.getElementById('transport'), { attributes: true, childList: true, subtree: true })
    for (let i = 0; i < 5; i++) ui.refresh()
    const count = watch.takeRecords().length
    watch.disconnect()
    pos.value = '5'
    pos.dispatchEvent(new Event('input', { bubbles: true }))
    tape.orbit()
    return [count, document.activeElement === pos, tape.t, document.getElementById('recTime').textContent]
  })
  assert.deepEqual(resting, [0, true, run.steps, '1.0 帧'])
  await p.click('#recView')
  assert.equal(await p.locator('#recPosition').inputValue(), '5')
  await p.locator('#recPosition').dispatchEvent('change')
  await p.waitForFunction(() => meadow.tape.t === 5 && meadow.tape.seeking === null)
  assert.equal(await p.locator('#recPause').textContent(), '继续')
  // Drag the bar about.
  const jumps = [7, 2, 9, 0, 5, 11, 1, 8]
  for (const i of jumps) {
    await p.locator('#recPosition').fill(String(seen[i].tick))
    await p.waitForFunction(
      t => window.meadow.tape.t === t && window.meadow.tape.seeking === null,
      seen[i].tick
    )
    assert.deepEqual(await frame(), seen[i], `拖到第 ${seen[i].tick} 步`)
    assert.equal(await p.locator('#recTime').textContent(), (seen[i].tick / 5).toFixed(1) + ' 帧')
    assert.equal(await p.locator('#recNext').isDisabled(), seen[i].tick === run.steps)
    assert.equal(await p.locator('#recPause').textContent(), seen[i].tick === run.steps ? '重播' : '继续')
  }
  await snap('回放 · 拖动时间轴')
  assert.equal((await tape()).strays, 0)
  assert.deepEqual(await p.evaluate(() => window.meadow.tape.run.events), run.events, '回放不改写事件')
  await p.click('#recEnd')
  assert.deepEqual(
    await p.evaluate(() => {
      const w = window.meadow
      return [w.env.life.q.seed, w.env.life.q.auto, w.control.mode]
    }),
    [77, false, LEAD]
  )
  assert.equal(fs.statSync(copy).mtimeMs, stamp)
  assert.deepEqual([...errors, ...remote], [])
  const tags = Object.entries(Object.groupBy(run.events, e => e[1])).map(([id, rows]) => [id, rows.length])
  console.log(
    '步数',
    run.steps,
    'KB',
    kb,
    '比较',
    seen.length,
    '跳转',
    jumps.length,
    Object.fromEntries(tags)
  )
  if (process.argv[2])
    writeJson(process.argv[2], { steps: run.steps, kb, tags, seen, jumps, payloads, errors, remote })
} catch (error) {
  await snap('失败')
  throw error
} finally {
  await b.close()
}
