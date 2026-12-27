import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { profiles } from '#game/world/lighting/quality.mjs'
import { renderLooks, skies } from '#game/world/systems/weather.mjs'
import { hours } from './hours.mjs'
import { quay, quayReview } from './quay.mjs'
import { rail, railReview } from './rail.mjs'

const mark = (p, name) => p.evaluate(n => window.frameProbe.mark(n), name)

// A reset deliberately places the subject in front of the house. In the
// continuous route below the kitten has to find the way there on its own.
async function yard(p) {
  for (const name of ['首近', '返景', '再次拉近', '再返景', '初次入院', '转向', '二次入院']) {
    const key = !name.endsWith('入院') && name !== '转向'
    const target = await p.evaluate(name => {
      const w = meadow,
        probe = window.frameProbe
      probe.mark(name)
      if (name.endsWith('入院')) {
        const start = performance.now()
        w.kit.reset({ x: 4 / w.unit, z: -58 / w.unit, yaw: 0 })
        probe.events.push(['reset', start, performance.now() - start])
        Object.assign(w.rig, { zoom: 11.72, angle: 0.107, yaw: 2.4, hard: true, pan: 0 })
      } else if (name === '转向') w.rig.yaw += Math.PI
      return w.frames + 125
    }, name)
    if (key) await p.keyboard.press('o')
    await p.waitForFunction(n => meadow.frames > n, target)
  }
}

const stages = [
  ['夏 · 远景', '晴夏', '夏', true, '自主'],
  ['夏 · 跟随', '晴夏', '夏', false],
  ['雨 · 近景', '山雨', '夏', false],
  ['春 · 雨中缩放', '山雨', '春', true],
  ['雪 · 抛接', '初雪', '冬', false, '衔回'],
  ['雪 · 同伴', '初雪', '冬', false, '玩伴'],
  ['秋 · 回城', '金秋', '秋', false, '进食'],
  ['秋 · 夕照全景', '夕照', '秋', true],
  ['秋 · 旋转', '夕照', '秋', false, '散步'],
  ['春 · 连换天气', '晴夏', '春', true],
  ['夏 · 喝水', '晴夏', '夏', false, '喝水'],
  ['冬 · 衔回', '初雪', '冬', false, '衔回'],
  ['再次旋转', '夕照', '秋', false],
  ['再次连换天气', '晴夏', '春', true]
]
async function play(p, seconds) {
  for (const stage of stages) {
    await p.evaluate(
      async ({ stage, seconds, weather }) => {
        const [name, preset, season, far, activity] = stage,
          w = meadow
        window.frameProbe.mark(name)
        const wide = w.rig.zoom >= 140
        if (wide !== far) w.rig.exhibit()
        w.env.air.change({ preset, season, time: '随天气', cycle: false })
        if (activity && (activity !== '自主' || !w.env.life.q.auto)) w.env.life.command(activity, w.kit)
        const start = performance.now(),
          duration = seconds * 1000
        let last = start,
          i = 0
        while (performance.now() - start < duration) {
          await new Promise(requestAnimationFrame)
          const t = performance.now()
          if (name.includes('旋转')) w.rig.yaw += (t - last) * 0.0013
          if (name.includes('缩放'))
            w.rig.zoom = 35 + 265 * (0.5 + 0.5 * Math.cos((2 * Math.PI * (t - start)) / duration))
          if (
            name.includes('连换') &&
            i < weather.length &&
            t - start >= ((i + 1) * duration) / (weather.length + 1)
          ) {
            w.env.air.change({ preset: weather[i++], cycle: false })
          }
          last = t
        }
      },
      { stage, seconds, weather: Object.keys(skies) }
    )
  }
}

// Keep the keyboard, mode change and explicit repositioning separate.
// The lift route below still performs them back-to-back.
async function front(p) {
  assert.equal(await p.evaluate(() => meadow.control?.auto), true)
  for (const auto of [false, true]) {
    await mark(p, auto ? '再次打开设置' : '打开设置')
    await p.keyboard.press('t')
    const label = auto ? '自主活动' : '手动带路'
    const choice = p.locator('label.leadCard', { hasText: label }).first()
    await choice.waitFor({ state: 'visible' })
    await wait(350)
    await mark(p, label)
    await choice.click()
    await p.waitForFunction(value => meadow.control.auto === value, auto)
    await wait(350)
    await mark(p, auto ? '再次关闭设置' : '关闭设置')
    await p.keyboard.press('Escape')
    await p.waitForFunction(() => !meadow.ui.opened)
    await wait(350)
    if (!auto) {
      await p.evaluate(() => {
        window.frameProbe.mark('回到草地')
        const start = performance.now()
        meadow.ui.go(0)
        window.frameProbe.events.push(['go', start, performance.now() - start])
      })
      await wait(450)
    }
  }
}

async function lift(p) {
  await mark(p, '切换手动')
  if (await p.evaluate(() => meadow.control?.auto)) {
    await p.keyboard.press('t')
    await p.locator('label.leadCard', { hasText: '手动带路' }).first().click()
    await p.keyboard.press('Escape')
    await p.waitForFunction(() => !meadow.control.auto)
  }
  await p.evaluate(() => {
    const w = meadow
    w.ui.go(0)
    if (!w.control) w.env.life.command('手动', w.kit)
  })
  await wait(400)
  for (const name of ['首次提放', '再次提放']) {
    await mark(p, name)
    const [x, y] = await p.evaluate(() => {
      const v = meadow.cat.display.headWorld.clone().project(meadow.camera)
      return [((v.x + 1) * innerWidth) / 2, ((1 - v.y) * innerHeight) / 2]
    })
    await p.mouse.move(x, y)
    await p.mouse.down()
    try {
      await p.mouse.move(x + 60, y - 125, { steps: 28 })
      assert.ok(await p.evaluate(() => meadow.kit.s.active), '没有抓到小猫')
    } finally {
      await p.mouse.up()
    }
    await wait(1100)
    assert.equal(await p.evaluate(() => meadow.kit.s.active), false)
  }
}

async function controls(p) {
  await lift(p)
  await mark(p, '转动与缩放')
  await p.mouse.down({ button: 'right' })
  const { width, height } = p.viewportSize()
  await p.mouse.move(width * 0.3, height * 0.5, { steps: 24 })
  await p.mouse.up({ button: 'right' })
  for (const dy of [230, 230, -230, -230]) await p.mouse.wheel(0, dy)
  await wait(600)
  for (const [name, profile] of Object.entries(profiles)) {
    await mark(p, name)
    await p.evaluate(v => {
      meadow.graphics.apply(v, false)
      const canvas = meadow.renderer.domElement
      window.frameProbe.events.push([
        'graphics',
        performance.now(),
        meadow.graphics.values,
        canvas.width,
        canvas.height
      ])
    }, profile)
    await wait(900)
  }
  await mark(p, '浏览器冻结请求')
  const session = await p.context().newCDPSession(p)
  try {
    await session.send('Page.setWebLifecycleState', { state: 'frozen' })
    await wait(800)
  } finally {
    await session.send('Page.setWebLifecycleState', { state: 'active' })
    await session.detach()
  }
  const hidden = await p.evaluate(() =>
    window.frameProbe.events.some(([name, , trusted]) => name === 'hidden' && trusted)
  )
  if (!hidden) {
    // Playwright can force a visible page. Exercise the resume handler
    // separately and label this artificial gap so it cannot pass as a real tab switch.
    await p.evaluate(() => window.frameProbe.simulatePause(800))
  }
  await mark(p, '恢复后')
  await wait(1200)
}

// A browser may spend several frames painting the first control or card
// after its input handler returned. Keep each step in its own sample.
async function panels(p) {
  const visit = async (name, act) => {
    await mark(p, name)
    await act()
    await wait(500)
  }
  const close = async name => {
    await visit(name, () => p.keyboard.press('Escape'))
    assert.equal(await p.evaluate(() => meadow.ui.opened), '')
  }
  await p.waitForFunction(() => !meadow.finder.ride && meadow.rig.zoom < 20)
  const sound = p.locator('#soundButton')
  await visit('首次悬停工具牌', () => sound.hover())
  for (const on of [false, true]) {
    await visit(on ? '恢复声音' : '首次静音', () => sound.click())
    assert.equal(await sound.getAttribute('aria-checked'), String(on))
  }
  await p.mouse.move(10, 10)
  for (const [index, hour] of ['夜晚', '白天', '夜晚'].entries()) {
    const n = index + 1
    await visit('打开天色 ' + n, () => p.keyboard.press('y'))
    const cards = p.locator('#sheet [data-sky]:not(.skyAuto) img, #sheet [data-look] img')
    const previews = await cards.evaluateAll(async images => {
      await Promise.all(images.map(image => image.decode()))
      return images.filter(image => image.naturalWidth && image.clientWidth).length
    })
    assert.equal(previews, Object.keys(skies).length + renderLooks.length, '天气和画风预览不完整')
    const choice = p.locator('#sheet [data-hour="' + hour + '"]')
    await visit('选择' + hour + ' ' + n, () => choice.click())
    assert.equal(await choice.getAttribute('aria-pressed'), 'true')
    assert.equal(await p.evaluate(() => meadow.env.air.options.time), hour)
    await close('关闭天色 ' + n)
  }
  for (const n of [1, 2]) {
    await visit('打开设置 ' + n, () => p.locator('#tuneButton').click())
    assert.equal(await p.evaluate(() => meadow.ui.opened), 'settings')
    await close('关闭设置 ' + n)
  }
  assert.ok(await p.evaluate(() => meadow.control.auto))
}

const routes = { yard, play, front, lift, controls, hours, panels, rail, quay }
// What a route reads from the finished report. Evidence first, verdict last.
export const reviews = { rail: railReview, quay: quayReview }
export function checkRoute(route) {
  assert.ok(Object.hasOwn(routes, route), '路线可选 ' + Object.keys(routes).join('、'))
}

export function visit(p, route, seconds, trace = false) {
  return routes[route](p, seconds, trace)
}
