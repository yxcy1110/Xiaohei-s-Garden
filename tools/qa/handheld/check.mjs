// Plays the finished test copy with fingers in a desktop Chrome and holds its
// figures against a clock of its own. This proves that the test works. It says
// nothing about the speed of any phone.
//
// node tools/qa/handheld/check.mjs [play] [card] [pace] [lead] [ends] [clues]
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { launch, monitor } from '#tools/qa/browser.mjs'
import { fileHash, isMain, mkdir, page as entry, relative, report as qa } from '#tools/lib/paths.mjs'
import { readBack } from './figures.mjs'
import { make } from './make.mjs'

const storageKey = 'kitten.flow.1'
const phones = [
  [390, 844],
  [320, 568],
  [844, 390],
  [568, 320],
  [360, 800],
  [800, 360],
  [412, 915],
  [915, 412]
]

// Runs before the page. Every request for a turn is counted by name, so an idle
// loop of ours would show. `half` lets the garden have every second turn only.
function prepare({ half, refuse }) {
  const raf = window.requestAnimationFrame.bind(window),
    asked = (window.__asked = {})
  window.requestAnimationFrame = fn => {
    const name = fn.name || '其他'
    asked[name] = (asked[name] ?? 0) + 1
    return half && name === 'animate' ? raf(() => raf(fn)) : raf(fn)
  }
  if (refuse) {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('refused', 'SecurityError')
      }
    })
    Object.defineProperty(navigator, 'clipboard', { value: undefined })
  }
}
// An independent record, taken inside the garden's own drawing call. It keeps the
// browser's stamp of each picture, which the counts have to match exactly, and
// the time it was finished, a second clock for the pace. After a stall those two
// differ by one picture, so single gaps can only be compared stamp to stamp.
// Gaps beyond three seconds are listed on their own, as on the card.
function reference() {
  const w = window.meadow,
    draw = w.draw,
    panel = document.getElementById('panel'),
    done = [],
    cuts = []
  w.draw = function (...args) {
    const out = draw.apply(this, args)
    if (panel.hidden && !w.photo && !document.hidden)
      done.push([document.timeline.currentTime, performance.now()])
    return out
  }
  const tag = document.querySelector('.flow-tag')
  let state = ''
  new MutationObserver(() => {
    if (tag.dataset.state === state) return
    state = tag.dataset.state
    // A draw and the following state change can share one rounded clock reading.
    // The next draw belongs to the new state, even if its time is the same too.
    cuts.push({ state, time: performance.now(), from: done.length })
  }).observe(tag, { attributes: true })
  window.__reference = () => {
    const gaps = [],
      blanks = [],
      hidden = window.__stalls ?? []
    let span = 0,
      mixed = 0,
      longest = [0, 0]
    cuts.forEach(({ state, from }, i) => {
      if (state !== 'live') return
      const own = done.slice(from, cuts[i + 1]?.from)
      for (let k = 1; k < own.length; k++) {
        const gap = own[k][0] - own[k - 1][0]
        if (gap > 3000) {
          blanks.push(Math.round(gap))
          // Taken off by its stamps. The finish times jump one picture earlier.
          span -= gap
        } else {
          gaps.push(gap)
          if (gap > longest[0]) longest = [gap, own[k - 1][0]]
          if (hidden.some(([a, b]) => own[k - 1][0] < b && own[k][0] > a)) mixed++
        }
      }
      if (own.length) span += own.at(-1)[1] - own[0][1]
    })
    return {
      frames: gaps.length,
      fps: (1000 * gaps.length) / span,
      worst: +longest[0].toFixed(1),
      // When it was, in seconds from the first picture of the run.
      worstAt: +((longest[1] - cuts.find(c => c.state === 'live')?.time) / 1000).toFixed(1),
      mixed,
      over50: gaps.filter(v => v >= 49.5).length,
      over33: gaps.filter(v => v >= 32.5).length,
      blanks,
      cuts: cuts.map(c => c.state)
    }
  }
}

function agree(record, ref) {
  const count = r => [r.frames, r.over33, r.over50]
  assert.deepEqual(count(record), count(ref), '张数和停顿次数要与对照完全一致')
  assert.ok(Math.abs(record.worst - ref.worst) <= 0.2, '最长一次 ' + record.worst + ' 对照 ' + ref.worst)
  assert.ok(Math.abs(record.fps / ref.fps - 1) < 0.02, '每秒画面 ' + record.fps + ' 对照 ' + ref.fps)
  // Every moment was either worked off in steps or given up. Each cut and each
  // stall may leave a fifth of a second owing.
  const due = record.poses / 120 + record.lost
  assert.ok(Math.abs(due - record.seconds) < 0.5, '步数和丢时合起来 ' + due + ' 秒，量了 ' + record.seconds)
}

async function open(browser, file, [width, height], options = {}) {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    offline: true
  })
  await context.addInitScript(prepare, options)
  const p = await context.newPage(),
    seen = monitor(p)
  await p.goto(pathToFileURL(file).href + (options.search ?? ''))
  await p.waitForSelector('#stage[data-ready=true]', { timeout: 90000 })
  await p.waitForSelector('#loading', { state: 'detached' })
  return { p, context, seen }
}
const state = p => p.locator('.flow-tag').getAttribute('data-state')
const until = (p, name, timeout = 60000) =>
  p.waitForFunction(name => document.querySelector('.flow-tag').dataset.state === name, name, { timeout })
async function settings(p) {
  await p.locator('#tuneButton').tap()
  await p.waitForSelector('#panel:not([hidden]) .flow-entry')
}
// What a run must leave alone.
const choices = p =>
  p.evaluate(() => {
    const w = window.meadow
    return JSON.stringify([
      w.graphics.values,
      w.kit.s.enabled,
      w.control.mode,
      w.follow,
      w.effects,
      w.timeScale,
      w.tape.mode,
      w.styleName,
      w.quality,
      w.env.buddy.mode
    ])
  })
// Two fingers or one, as the browser itself would deliver them. `held` runs
// before they are lifted.
async function swipe(p, from, to, steps = 12, held = null) {
  const client = await p.context().newCDPSession(p)
  const send = (type, points) =>
    client.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) })
  await send('touchStart', from)
  for (let i = 1; i <= steps; i++) {
    const k = i / steps
    await send(
      'touchMove',
      from.map(([x, y], n) => [x + (to[n][0] - x) * k, y + (to[n][1] - y) * k])
    )
    await p.waitForTimeout(16)
  }
  try {
    await held?.()
  } finally {
    await send('touchEnd', [])
    await client.detach()
  }
}

// The card has to fit, and whatever is longer has to be reachable by scrolling.
async function fits(p, [width, height]) {
  await p.setViewportSize({ width, height })
  await p.waitForTimeout(250)
  const seen = await p.evaluate(() => {
    const card = document.querySelector('.flow-card'),
      r = card.getBoundingClientRect()
    const small = [...card.querySelectorAll('button,select,summary')]
      .filter(el => el.offsetParent)
      .map(el => [el.textContent.slice(0, 6), Math.round(el.getBoundingClientRect().height)])
      .filter(([, h]) => h < 43)
    const cut = [...card.querySelectorAll('b,span,dt,dd,strong,h2,p')]
      .filter(
        el =>
          el.offsetParent && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== 'inline'
      )
      .map(el => el.textContent)
    return {
      box: [r.left, r.top, r.right, r.bottom],
      wide: card.scrollWidth - card.clientWidth,
      longer: card.scrollHeight - card.clientHeight,
      small,
      cut
    }
  })
  const [left, top, right, bottom] = seen.box,
    name = width + '×' + height
  assert.ok(left >= 0 && top >= 0 && right <= width && bottom <= height, name + ' 小结出了屏幕 ' + seen.box)
  assert.ok(seen.wide <= 0, name + ' 小结横向溢出')
  assert.deepEqual([seen.small, seen.cut], [[], []], name + ' 有太小的按钮或截断的字')
  return { name, longer: seen.longer }
}
// The tag may lie over the garden, never over a control.
async function clear(p, [width, height]) {
  await p.setViewportSize({ width, height })
  await p.waitForTimeout(250)
  const hit = await p.evaluate(() => {
    const tag = document.querySelector('.flow-tag').getBoundingClientRect()
    const near = [
      ...document.querySelectorAll('#hud button, #stick, #walkmode, #guide, #petMessage, .tray, #transport')
    ].filter(el => {
      const r = el.getBoundingClientRect()
      return r.width && r.left < tag.right && r.right > tag.left && r.top < tag.bottom && r.bottom > tag.top
    })
    return {
      near: near.map(el => el.id || el.className || el.textContent),
      height: tag.height,
      right: tag.right,
      left: tag.left
    }
  })
  const name = width + '×' + height
  assert.deepEqual(hit.near, [], name + ' 小牌子压住了按钮')
  assert.ok(hit.height >= 44 && hit.left >= 0 && hit.right <= width)
}

// ---- half a minute of play -----------------------------------------------------------
async function play(browser, file, shots, result) {
  const { p, seen } = await open(browser, file, phones[0])
  const shot = name => p.screenshot({ path: path.join(shots, name + '.png') })
  const asked = () => p.evaluate(() => ({ ...window.__asked }))

  // At rest there is no loop, no tag and no card.
  await p.waitForTimeout(600)
  assert.equal((await asked()).loop ?? 0, 0, '没开始就有循环')
  assert.deepEqual(await p.locator('.flow-tag:visible, .flow-card:visible').count(), 0)

  // The section comes last and moves none of the original rows.
  await settings(p)
  const rows = () =>
    p.evaluate(() =>
      [...document.querySelectorAll('#sheet > :not(.flow-entry)')].map(el => [el.offsetTop, el.offsetHeight])
    )
  const place = await p.evaluate(() => {
    const own = document.querySelectorAll('.flow-entry')
    return [own.length, own[0] === document.getElementById('sheet').lastElementChild]
  })
  assert.deepEqual(place, [1, true])
  const withOwn = await rows()
  await p.locator('.flow-entry').evaluate(el => {
    el.style.display = 'none'
  })
  assert.deepEqual(await rows(), withOwn, '原来的设置被挪动了')
  await p.locator('#close').tap()
  await settings(p)
  for (const mode of ['手动带路', '自主活动']) {
    await p.locator('.leadCard', { hasText: mode }).tap()
    assert.equal(await p.locator('.flow-entry').count(), 1, '换模式后入口多了或少了')
  }
  await p.locator('.flow-entry').scrollIntoViewIfNeeded()
  await p.waitForTimeout(150)
  await shot('入口')

  // Start. The settings close and nothing the player chose has changed.
  const chosen = await choices(p)
  await p.evaluate(reference)
  const began = Date.now()
  await p.getByRole('button', { name: '测半分钟' }).tap()
  assert.equal(await p.locator('#panel').isVisible(), false)
  await until(p, 'live')
  assert.equal(await choices(p), chosen, '开始实测改动了玩家的选择')
  await shot('实测中')
  await clear(p, phones[0])

  // Look around and zoom while it runs.
  const camera = () => p.evaluate(() => [window.meadow.rig.yaw, window.meadow.rig.zoom])
  const [yaw, zoom] = await camera()
  await swipe(p, [[250, 480]], [[110, 500]])
  const turned = await camera()
  assert.ok(Math.abs(turned[0] - yaw) > 0.05, '实测时转不动镜头')
  const pair = [
    [150, 480],
    [240, 480]
  ]
  await swipe(p, pair, [
    [90, 480],
    [300, 480]
  ])
  assert.notEqual((await camera())[1], zoom, '实测时缩放不了')

  // Three stalls of a known length.
  for (let i = 0; i < 3; i++) {
    await p.evaluate(() => {
      const end = performance.now() + 120
      while (performance.now() < end);
    })
    await p.waitForTimeout(500)
  }
  // An open panel and another app in front, each with a stall inside that must
  // not be counted. The page notes when it was, since a busy computer has long
  // gaps of its own. Headless Chrome never hides a page, so the event is ours.
  const stall = () =>
    p.evaluate(() => {
      const from = performance.now()
      while (performance.now() < from + 700);
      ;(window.__stalls ??= []).push([from, performance.now()])
    })
  await p.locator('#weatherButton').tap()
  await until(p, 'held')
  await stall()
  await p.locator('#close').tap()
  await until(p, 'live')
  const hide = on =>
    p.evaluate(on => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => on })
      document.dispatchEvent(new Event('visibilitychange'))
    }, on)
  await hide(true)
  assert.equal(await state(p), 'held')
  await stall()
  await hide(false)
  await until(p, 'live')
  // A picture has no tag in it.
  await p.locator('#photoButton').tap()
  await until(p, 'held')
  assert.equal(await p.locator('.flow-tag').isVisible(), false, '小牌子进了照片')
  await p.locator('#exitPhoto').tap()

  await until(p, 'done')
  result.took = (Date.now() - began) / 1000
  assert.equal(await p.locator('.flow-card').isVisible(), false, '小结不能自己盖住画面')
  const quiet = await asked()
  await p.waitForTimeout(400)
  assert.equal((await asked()).loop, quiet.loop, '结束后循环没有停')
  await p.locator('.flow-tag').tap()
  await p.waitForSelector('.flow-card:not([hidden])')
  await shot('小结竖屏')

  // The figures against the independent record.
  const saved = () => p.evaluate(key => JSON.parse(localStorage.getItem(key)) ?? [], storageKey)
  const [first] = await saved(),
    ref = await p.evaluate(() => window.__reference())
  Object.assign(result, { first, ref })
  assert.ok(Math.abs(first.seconds - 30) < 0.2, '量了 ' + first.seconds + ' 秒')
  agree(first, ref)
  assert.ok(first.over50 >= 3 && first.worst >= 110, '三次已知的停顿没有量到')
  assert.equal(await p.evaluate(() => window.__stalls.length), 2)
  assert.equal(ref.mixed, 0, '停下时的停顿混了进来')
  assert.equal(first.pauses, 3)
  assert.deepEqual([first.physics, first.quality, first.switched], ['on', '精细', false])
  const canvas = await p.evaluate(() => {
    const c = window.meadow.renderer.domElement
    return [c.width, c.height]
  })
  assert.deepEqual(first.canvas, canvas)
  const words = await p.locator('.flow-card').innerText()
  for (const text of [String(first.fps), String(first.worst), canvas.join(' × '), '第 1 次', '精细'])
    assert.ok(words.includes(text), '小结里没有 ' + text)

  await p.locator('.flow-shut').tap()
  assert.equal(await choices(p), chosen, '整轮下来玩家的选择变了')
  assert.deepEqual([seen.errors, seen.remote], [[], []])
  return result
}

// ---- the card, a second run and the way through a file --------------------------------
async function card(browser, file, shots) {
  const { p, seen } = await open(browser, file, phones[0])
  const shot = name => p.screenshot({ path: path.join(shots, name + '.png') })
  const saved = () => p.evaluate(key => JSON.parse(localStorage.getItem(key)) ?? [], storageKey)
  const upright = () => p.setViewportSize({ width: phones[0][0], height: phones[0][1] })
  const result = {}
  await settings(p)
  const chosen = await choices(p)
  await p.getByRole('button', { name: '测半分钟' }).tap()
  await until(p, 'live')
  await p.waitForTimeout(6000)
  await p.locator('.flow-tag').tap()
  await p.waitForSelector('.flow-card:not([hidden])')
  result.first = (await saved())[0]
  result.sizes = []
  for (const size of phones) {
    result.sizes.push(await fits(p, size))
    if (size[0] === 844) await shot('小结横屏')
  }
  await upright()

  // Again, ended by hand. The result opens at once, next to the first one.
  await p.getByRole('button', { name: '再测一次' }).tap()
  assert.equal(await p.locator('.flow-card').isVisible(), false)
  await until(p, 'live')
  for (const size of phones) await clear(p, size)
  await upright()
  await p.waitForTimeout(6000)
  await p.locator('.flow-tag').tap()
  await p.waitForSelector('.flow-versus')
  const second = (await saved()).at(-1)
  result.second = second
  assert.equal(second.no, 2)
  assert.ok(second.seconds >= 5 && second.seconds < 20 && second.canvasLow, '提前结束或画布变化没有记下')
  await shot('前后比较')
  for (const size of phones) await fits(p, size)
  await upright()

  // Letters typed into the card are not orders. A file goes out and comes back.
  await p.locator('.flow-card').press('p')
  assert.equal(await p.evaluate(() => window.meadow.photo), false)
  await p.locator('.flow-card summary').tap()
  const text = await p.locator('.flow-card pre').textContent()
  assert.equal(readBack(text).no, 2)
  assert.equal(await p.locator('.flow-card pre').evaluate(el => getComputedStyle(el).userSelect), 'text')
  const download = p.waitForEvent('download')
  await p.getByRole('button', { name: '存成文件' }).tap()
  const kept = path.join(shots, '存下的小结.txt')
  await (await download).saveAs(kept)
  assert.equal(fs.readFileSync(kept, 'utf8'), text)
  const chooser = p.waitForEvent('filechooser')
  await p.getByRole('button', { name: '读入小结' }).tap()
  await (await chooser).setFiles(kept)
  await p.waitForFunction(key => JSON.parse(localStorage.getItem(key)).length === 3, storageKey)
  assert.match(await p.locator('.flow-versus option:checked').textContent(), /对比 验证 · 第 3 次/)
  await p.locator('.flow-card summary').tap()
  await p.getByRole('button', { name: '清掉记录' }).tap()
  assert.equal((await saved()).length, 3, '点一下就清掉了')
  await p.getByRole('button', { name: '再点就清掉' }).tap()
  assert.deepEqual([(await saved()).length, await p.locator('.flow-versus').count()], [0, 0])
  await p.locator('.flow-card').press('Escape')
  assert.equal(await p.locator('.flow-card').isVisible(), false)
  assert.equal(await choices(p), chosen, '整轮下来玩家的选择变了')
  assert.deepEqual([seen.errors, seen.remote], [[], []])
  return result
}

// ---- a garden that draws every second turn, in a browser that keeps nothing ----------------
async function pace(browser, file, shots) {
  const { p, seen } = await open(browser, file, phones[2], { half: true, refuse: true })
  await settings(p)
  await p.locator('.flow-entry').scrollIntoViewIfNeeded()
  await p.screenshot({ path: path.join(shots, '入口横屏.png') })
  await p.evaluate(reference)
  await p.getByRole('button', { name: '测半分钟' }).tap()
  await until(p, 'live')
  await p.waitForTimeout(9000)
  await p.locator('.flow-tag').tap()
  await p.waitForSelector('.flow-card:not([hidden])')
  await p.locator('.flow-card summary').tap()
  const record = readBack(await p.locator('.flow-card pre').textContent()),
    ref = await p.evaluate(() => window.__reference())
  agree(record, ref)
  const ratio = record.turns / record.fps
  assert.ok(ratio > 1.9 && ratio < 2.1, '网页每动 ' + ratio + ' 次画一张')
  assert.match(await p.locator('.flow-card').innerText(), /不让保存/)
  await p.screenshot({ path: path.join(shots, '分频小结横屏.png') })
  assert.deepEqual([seen.errors, seen.remote], [[], []])
  return { record, ref }
}

// ---- the player leads while a run is on ---------------------------------------------------
async function lead(browser, file, shots) {
  const sizes = phones.slice(4),
    toys = ['鱼干', '响豆', '铜钱', '纸团']
  const { p, seen } = await open(browser, file, sizes[0])
  const result = []
  await settings(p)
  await p.locator('.leadCard', { hasText: '手动带路' }).tap()
  await p.getByRole('button', { name: '测三分钟' }).tap()
  assert.equal(await p.locator('#panel').isVisible(), false, '开始后面板没有收起')
  await until(p, 'live')
  await p.evaluate(() => {
    window.__sent = []
    document.addEventListener('offersent', e => window.__sent.push(e.detail.kind))
  })
  const middle = async css => {
    const b = await p.locator(css).boundingBox()
    return [b.x + b.width / 2, b.y + b.height / 2]
  }
  const place = () => p.evaluate(() => [window.meadow.kit.st.x, window.meadow.kit.st.z])
  for (const [i, size] of sizes.entries()) {
    const name = size.join('×')
    await clear(p, size)
    // The stick, held until the kitten really walks.
    const [x, y] = await middle('#stick'),
      from = await place()
    await swipe(p, [[x, y]], [[x + 30, y - 24]], 6, () =>
      p.waitForFunction(
        ([x, z]) => Math.hypot(window.meadow.kit.st.x - x, window.meadow.kit.st.z - z) > 0.25,
        from,
        { timeout: 9000 }
      )
    )
    const to = await place()
    // A toy, first chosen by a tap for the longest slip, then dragged out and
    // let go right on the tag.
    await p.locator('#basketButton').tap()
    const toy = '[data-offer="' + toys[i] + '"]'
    await p.locator(toy).tap()
    await p.waitForSelector('#guide:not([hidden])')
    await clear(p, size)
    await p.screenshot({ path: path.join(shots, '手动 ' + name + '.png') })
    await p.locator('#guideStop').tap()
    await p.waitForTimeout(400)
    const spot = await middle('.flow-tag')
    await swipe(p, [await middle(toy)], [spot], 14, async () => {
      const ground = await p.evaluate(
        ([x, y]) => document.getElementById('stage').contains(document.elementFromPoint(x, y)),
        spot
      )
      assert.ok(ground, name + ' 小牌子挡住了投放')
      await p.waitForTimeout(150)
    })
    await p.waitForFunction(n => window.__sent.length === n, i + 1, { timeout: 5000 })
    await p.locator('#basketButton').tap()
    result.push({ name, walked: Math.hypot(to[0] - from[0], to[1] - from[1]).toFixed(2) })
  }
  assert.deepEqual(await p.evaluate(() => window.__sent), toys)
  assert.equal(await state(p), 'live', '操作把实测打断了')
  await p.locator('.flow-tag').tap()
  await p.waitForSelector('.flow-card:not([hidden])')
  assert.equal(await p.evaluate(() => window.meadow.control.mode), '手动带路')
  assert.deepEqual([seen.errors, seen.remote], [[], []])
  return result
}

// ---- runs that can't go on ------------------------------------------------------------------
async function ends(browser, file, shots) {
  const { p, seen } = await open(browser, file, phones[0])
  const shot = name => p.screenshot({ path: path.join(shots, name + '.png') })
  const last = () => p.evaluate(key => JSON.parse(localStorage.getItem(key)).at(-1), storageKey)
  const begin = async () => {
    await p.getByRole('button', { name: '测三分钟' }).tap()
    await until(p, 'live')
    await p.waitForTimeout(5600)
  }
  // The graphics context goes and stays away.
  await settings(p)
  await begin()
  await p.evaluate(() => {
    const gl = window.meadow.renderer.getContext()
    window.__context = gl.getExtension('WEBGL_lose_context')
    window.__context.loseContext()
  })
  await until(p, 'held')
  assert.match(await p.locator('.flow-tag').innerText(), /画面在恢复/)
  await until(p, 'done', 25000)
  await p.locator('.flow-tag').tap()
  const lost = await last()
  assert.deepEqual([lost.stop, lost.losses], ['lost', 1])
  assert.match(await p.locator('.flow-card').innerText(), /画面没恢复/)
  await shot('画面没恢复')
  await p.locator('.flow-shut').tap()

  // It comes back, and so does the garden. A new run sees four seconds without a
  // picture that nobody announced, and then the garden stops for good.
  await p.evaluate(() => window.__context.restoreContext())
  await p.waitForSelector('#stage[data-ready=true]', { timeout: 60000 })
  await settings(p)
  await p.evaluate(reference)
  await begin()
  await p.evaluate(() => {
    const end = performance.now() + 4000
    while (performance.now() < end);
  })
  await p.waitForTimeout(800)
  const ref = await p.evaluate(() => {
    window.meadow.running = false
    return window.__reference()
  })
  await until(p, 'done', 25000)
  await p.locator('.flow-tag').tap()
  const gap = await last()
  assert.deepEqual([gap.stop, gap.blanks, ref.blanks.length], ['still', 1, 1])
  assert.ok(Math.abs(gap.blankMax - ref.blanks[0]) <= 1, '长间隔 ' + gap.blankMax + ' 对照 ' + ref.blanks[0])
  assert.ok(gap.blankLost > 3, '长间隔里的丢时没有记下')
  agree(gap, ref)
  const words = await p.locator('.flow-card').innerText()
  for (const text of ['有过长间隔', '1 次超过 3 秒没有新画面', '不能证明', '估算'])
    assert.ok(words.includes(text), '小结里没有 ' + text)
  await shot('有过长间隔')
  for (const size of phones) await fits(p, size)
  assert.deepEqual(seen.remote, [])
  return { lost, gap, ref }
}

// ---- the lines behind the fold, on the smallest phone with the budget of a handset ------------
async function clues(browser, file, shots) {
  const { p, seen } = await open(browser, file, phones[1], { search: '?mobile=1' })
  await p.evaluate(() => {
    window.__frame = window.meadow.graphics.frame
  })
  // Whether the run listens in on the garden right now.
  const hung = () =>
    p.evaluate(() => {
      const { graphics, kit } = window.meadow
      return [graphics.frame !== window.__frame, Object.hasOwn(kit.pipe, 'push')]
    })
  assert.deepEqual(await hung(), [false, false])
  await settings(p)
  await p.getByRole('button', { name: '测半分钟' }).tap()
  await until(p, 'live')
  assert.deepEqual(await hung(), [true, true])
  await settings(p)
  await until(p, 'held')
  assert.deepEqual(await hung(), [false, false], '停下后还挂着')
  await p.locator('#close').tap()
  await until(p, 'live')
  await p.evaluate(() => {
    setTimeout(() => {
      const end = performance.now() + 120
      while (performance.now() < end);
    })
  })
  await p.waitForTimeout(7000)
  await p.locator('.flow-tag').tap()
  await p.waitForSelector('.flow-card:not([hidden])')
  assert.deepEqual(await hung(), [false, false], '结束后还挂着')
  await p.locator('.flow-card summary').tap()
  const record = readBack(await p.locator('.flow-card pre').textContent())
  for (const [name, row] of [
    ['每帧处理', record.call],
    ['姿势往返', record.trip]
  ])
    assert.ok(row?.[0] > 0 && row[1] >= row[0] && row[2] > 20, name + ' 没有读到 ' + row)
  assert.ok(record.tasks?.[0] >= 1 && record.tasks[1] >= 110, '已知的停顿没有记成长任务 ' + record.tasks)
  await p.locator('.flow-card summary').scrollIntoViewIfNeeded()
  await p.screenshot({ path: path.join(shots, '更多数字 320.png') })
  for (const size of phones) await fits(p, size)
  assert.deepEqual([seen.errors, seen.remote], [[], []])
  return { record }
}

const parts = { play, card, pace, lead, ends, clues }
export async function check(names = Object.keys(parts)) {
  for (const name of names) if (!Object.hasOwn(parts, name)) throw Error('没有这一项 ' + name)
  const before = fileHash(entry('game'))
  const shots = fs.mkdtempSync(path.join(mkdir(qa('handheld')), '验证-'))
  const { file } = make({ label: '验证', out: relative(path.join(shots, '小猫 · 流畅度实测 验证.html')) })
  // What a part has found so far is kept even if it fails.
  const report = {}
  // One browser at a time, other people may be measuring on this machine.
  const browser = await launch()
  try {
    for (const name of names) {
      report[name] = {}
      report[name] = await parts[name](browser, file, shots, report[name])
      // A garden left open would take time from the next one.
      for (const context of browser.contexts()) await context.close()
    }
  } finally {
    await browser.close()
    fs.writeFileSync(path.join(shots, '数据.json'), JSON.stringify(report, null, 1) + '\n')
  }
  assert.equal(fileHash(entry('game')), before, '原来的游戏页变了')
  return { folder: relative(shots), report }
}
if (isMain(import.meta.url)) {
  const { folder } = await check(process.argv.length > 2 ? process.argv.slice(2) : undefined)
  console.log('通过，图和数据在 ' + folder)
}
