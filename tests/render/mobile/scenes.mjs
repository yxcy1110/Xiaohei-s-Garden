// Where the kitten is taken. The visit that is timed plays in real time and
// uses the keyboard. The one that counts commands stands still at the same
// spots, is stepped by hand, and then listens to the game drawing by itself.
import { setTimeout as wait } from 'node:timers/promises'
import { locales, start } from '#game/world/terrain/terrain.mjs'
import { K } from '#game/world/terrain/units.mjs'
import { mark, place, until } from '#tests/render/frames/lead.mjs'
import { look } from './cost.mjs'

const landing = locales.find(q => q.id === 'bend')
const spot = ({ x, z, yaw = 0 }) => ({ x, z, yaw })
// The first three are also played live.
export const views = {
  小院: { spot: spot(start), lens: { yaw: -0.835, angle: 0.2, zoom: 14 } },
  全景: { spot: spot(start), lens: null },
  近水埠头: { spot: spot(landing), lens: { yaw: 3.07, angle: 0.33, zoom: 11 } },
  跑跳草地: { spot: { x: 6, z: 22, yaw: 0 }, lens: { yaw: Math.PI, angle: 0.2, zoom: 13 } },
  夜晚檐灯: {
    spot: { x: 16 / K, z: -59 / K, yaw: 0.07 },
    lens: { yaw: -0.07, angle: 0.175, zoom: 15.5 },
    climate: { time: '夜晚' }
  }
}
export const live = ['打开', '开场', '自主', '全景', '近水埠头', '跑跳']

const state = p =>
  p.evaluate(() => {
    const w = window.meadow,
      { st, s } = w.kit,
      gl = w.renderer.getContext()
    let bent = 0
    for (const v of s.off ?? []) bent = Math.max(bent, Math.abs(v))
    return {
      tick: st.tick,
      // Pictures really drawn so far, and the page's own clock with them.
      frames: w.frames,
      now: performance.now(),
      x: st.x,
      z: st.z,
      zoom: w.rig.zoom,
      auto: w.control?.auto ?? null,
      hidden: document.hidden,
      body: { enabled: s.enabled, mix: s.mix, bent, failed: !!s.failed },
      // A handset may give up some sharpness when its frames are late.
      share: w.graphics?.share ?? null,
      buffer: [gl.drawingBufferWidth, gl.drawingBufferHeight]
    }
  })

export function stopwatch(p, browser, cdp) {
  const scenes = [],
    totals = () => look(browser, cdp)
  return {
    scenes,
    // Nothing of the game exists yet, so there is no clock to read either.
    async opening(act) {
      const from = { tick: null, ...(await totals()) }
      await act()
      scenes.push({ name: '打开', from, to: { tick: null, ...(await totals()) } })
    },
    async scene(name, act) {
      await mark(p, name)
      const from = { ...(await state(p)), ...(await totals()) }
      await act()
      const to = { ...(await state(p)), ...(await totals()) }
      await mark(p, name + '之后')
      scenes.push({ name, from, to })
    }
  }
}

const overview = async (p, on) => {
  await p.keyboard.press('o')
  await p.waitForFunction(on => !meadow.finder?.ride && meadow.rig.zoom >= 140 === on, on)
}

// Up and down the same stretch of grass, with a jump on every leg.
const leg = 210,
  jump = 46
async function dash(p, seconds) {
  let tick = await p.evaluate(() => meadow.kit.st.tick)
  await p.keyboard.down('ShiftLeft')
  try {
    for (let i = 0; i < Math.max(2, Math.round((seconds * 120) / leg)); i++) {
      const key = i % 2 ? 'KeyS' : 'KeyW'
      await p.keyboard.down(key)
      try {
        await until(p, tick + jump)
        await p.keyboard.press('Space')
        await until(p, (tick += leg))
      } finally {
        await p.keyboard.up(key)
      }
    }
  } finally {
    await p.keyboard.up('ShiftLeft')
  }
}

// `between` runs once the opening is over, in no scene at all.
export async function tour(p, watch, seconds, between) {
  const stay = () => wait(seconds * 1000)
  // The lens comes down to the kitten once. That ride is the opening.
  await watch.scene('开场', () => p.waitForFunction(() => !meadow.finder?.ride))
  await between()
  await watch.scene('自主', stay)
  await overview(p, true)
  await watch.scene('全景', stay)
  await overview(p, false)
  await p.evaluate(() => meadow.control?.change('手动带路'))
  for (const [name, view, act] of [
    ['近水埠头', '近水埠头', stay],
    ['跑跳', '跑跳草地', () => dash(p, seconds)]
  ]) {
    await place(p, views[view].spot, views[view].lens)
    await watch.scene(name, act)
  }
}

// The right number of frames of the wrong thing is no sample either.
export function tourProblems(watched, costs) {
  const list = []
  for (const { name, from, to } of watched) {
    const say = text => list.push(name + '：' + text),
      actions = costs.find(c => c.name === name)?.actions ?? []
    if (from.hidden || to.hidden) say('网页到了后台')
    if (name === '自主' && !(from.auto && to.auto)) say('小猫没有自己活动')
    if (name === '全景' && !(from.zoom >= 140 && to.zoom >= 140)) say('镜头没有停在全景')
    if (name === '近水埠头') {
      const { x, z } = views[name].spot
      if (Math.hypot(to.x - x, to.z - z) > 2) say('小猫离开了水边')
    }
    if (name === '跑跳' && !['疾跑', '跳跃'].every(id => actions.includes(id)))
      say('没有真正跑起来和跳起来：' + actions.join('、'))
  }
  return list
}

// Distances between callbacks of the display itself, drawn or not. In the page.
export const refreshes = count =>
  new Promise(done => {
    const gaps = []
    let last
    requestAnimationFrame(function next(now) {
      if (last !== undefined) gaps.push(now - last)
      last = now
      if (gaps.length < count) requestAnimationFrame(next)
      else done(gaps)
    })
  })

// Twelve frames hold whole rounds of anything done every 2nd, 3rd, 4th or 6th.
export const frames = 12
// These run in the page. The first stops the clock of the game.
export async function hold() {
  const next = () => new Promise(done => requestAnimationFrame(done))
  window.meadow.running = false
  await next()
  await next()
}
export function lead() {
  const w = window.meadow
  w.finder?.skip()
  w.control?.change('手动带路')
}
export async function drawView({ view: { spot, lens, climate }, frames }) {
  const w = window.meadow,
    { kit, rig, renderer } = w,
    gl = renderer.getContext(),
    { timer } = window.glRecord,
    next = () => new Promise(done => requestAnimationFrame(done)),
    list = []
  kit.reset(spot)
  w.env.air.reset({ ...climate })
  w.step(37, {})
  rig.reset()
  if (lens) Object.assign(rig, lens)
  else rig.exhibit()
  rig.hard = true
  // Sizes, fades and shader variants settle first.
  for (let i = 0; i < 6; i++) w.draw(0, true)
  for (let i = 0; i < frames; i++) {
    window.glRecord.start()
    w.step(2, {})
    w.draw(1 / 60, false)
    list.push(window.glRecord.stop())
  }
  // Two more rounds only for the graphics chip, one picture at a time. The
  // first of them brings it back to work after the pause.
  let timing = true
  for (let i = -1; i < 2 * frames && timing; i++) {
    await next()
    w.step(2, {})
    if (i >= 0) timing = timer.start(gl)
    w.draw(1 / 60, false)
    if (i >= 0 && timing) timer.stop()
  }
  return {
    list,
    times: timing ? await timer.read() : null,
    timer: timing,
    error: gl.getError(),
    lost: gl.isContextLost(),
    failed: kit.s.failed,
    quality: w.quality,
    buffer: [gl.drawingBufferWidth, gl.drawingBufferHeight]
  }
}

// ---- pictures the game draws by itself -----------------------------------------
// Six rounds of twelve at least, however long this computer takes for them.
const enough = 72
const listened = p => p.waitForFunction(n => window.drawLog.size >= n, enough)
export async function listen(p, act) {
  await p.evaluate(() => {
    window.drawLog.start()
    window.meadow.play()
  })
  await act(p)
  await p.evaluate(hold)
  return p.evaluate(() => window.drawLog.stop())
}
export const own = {
  开场: listened,
  近水埠头: listened,
  // Two legs with a jump each.
  跑跳草地: p => dash(p, 0)
}
