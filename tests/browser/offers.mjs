// Real pointers on the real page: dragging, tapping, flicking, changing one's
// mind, the camera underneath, both floors at the bridge, and two fingers.
//   node tests/browser/offers.mjs [report.json] [桌面|键盘|桥|触屏]
import assert from 'node:assert/strict'
import { writeJson } from '#tools/lib/paths.mjs'
import { bridgeX, bridgeZ, height, water } from '#game/world/terrain/terrain.mjs'
import { K } from '#game/world/terrain/units.mjs'
import { offerTools as tools, openOffers } from '#tests/support/offers.mjs'

const args = process.argv.slice(2),
  parts = args.filter(a => ['桌面', '键盘', '桥', '触屏'].includes(a)),
  output = args.find(a => a.endsWith('.json'))
const rows = [],
  wanted = part => !parts.length || parts.includes(part)
const passed = (name, detail = '') => {
  rows.push({ name, detail })
  console.log('✓', name, detail)
}

const far = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

async function desktop() {
  const { p, b, errors, remote, snap } = await openOffers({
    width: 1180,
    height: 760,
    query: 'test=1&view=near'
  })
  const { flush, settle, state, clear, card, rest } = tools(p)
  const drag = async (from, to, { steps = 8, hold = 100, up = true } = {}) => {
    await p.mouse.move(...from)
    await p.mouse.down()
    await p.mouse.move(...to, { steps })
    if (hold) await rest(hold)
    if (up) await p.mouse.up()
  }
  try {
    await flush(20)
    await p.evaluate(() =>
      document.addEventListener('offersent', e => {
        window.lastOffer = e.detail.payload
      })
    )
    const lawn = [800, 520],
      home = await state()

    await drag(await card('鱼干'), lawn, { up: false })
    const seen = await state()
    assert.equal(seen.state, 'held')
    assert.ok(seen.plan && seen.dragging)
    await p.mouse.up()
    await settle()
    let s = await state()
    assert.equal(s.gifts.length, 1)
    assert.ok(far(s.gifts[0], seen.plan.rest) < 1e-3, '落点与预览不同')
    assert.ok(
      Math.hypot(s.gifts[0].at.x - lawn[0], s.gifts[0].at.y - lawn[1]) < 16,
      JSON.stringify(s.gifts[0].at)
    )
    assert.equal(s.state, 'idle')
    assert.deepEqual([s.rig, s.goal, s.cat.x], [home.rig, home.goal, home.cat.x], '投放不应移动镜头或小猫')
    passed(
      '从卡片拖到草地',
      '落点与预览一致，离指针 ' +
        Math.hypot(s.gifts[0].at.x - lawn[0], s.gifts[0].at.y - lawn[1]).toFixed(1) +
        ' px'
    )

    await clear()
    const fish = await card('鱼干')
    await p.mouse.move(...fish)
    await p.mouse.down()
    await p.mouse.move(...lawn, { steps: 6 })
    await p.mouse.move(...fish, { steps: 6 })
    await rest(110)
    await p.mouse.up()
    s = await state()
    assert.deepEqual([s.gifts.length, s.state], [0, 'idle'])
    for (const [name, stop] of [
      ['Esc', () => p.keyboard.press('Escape')],
      ['失焦', () => p.evaluate(() => window.dispatchEvent(new Event('blur')))],
      ['面板切走', () => p.evaluate(() => window.meadow.offers.cancel())]
    ]) {
      await drag(fish, lawn, { up: false, hold: 30 })
      await stop()
      s = await state()
      assert.deepEqual([s.state, s.dragging], ['idle', false], name)
      await p.mouse.up()
      s = await state()
      assert.equal(s.gifts.length, 0, name + ' 以后不应再抛出')
    }
    passed('反悔', '拖回篮子、Esc、失焦都不抛出')

    const tap = async at => {
      await p.mouse.move(...at)
      await p.mouse.down()
      await p.mouse.up()
    }
    await tap(await card('纸团'))
    assert.equal((await state()).state, 'armed')
    await p.mouse.move(...lawn, { steps: 3 })
    await rest(60)
    await tap(lawn)
    s = await state()
    assert.deepEqual([s.gifts.length, s.gifts[0]?.kind, s.state], [1, '纸团', 'idle'])
    await tap(await card('纸团'))
    await tap(await card('纸团'))
    assert.equal((await state()).state, 'idle', '再点一次同一张卡应当放回')
    passed('点卡再点地')

    await clear()
    await tap(await card('响豆'))
    const before = await state()
    await p.mouse.move(700, 300)
    await p.mouse.down()
    await p.mouse.move(820, 316, { steps: 5 })
    await p.mouse.up()
    await flush()
    s = await state()
    assert.ok(Math.abs(s.rig[0] - before.rig[0]) > 0.3, '选中物件后拖空白处仍应转镜头')
    assert.deepEqual([s.gifts.length, s.state, s.goal], [0, 'armed', before.goal])
    await p.mouse.move(700, 300)
    await p.mouse.down({ button: 'right' })
    await p.mouse.move(640, 300, { steps: 3 })
    await p.mouse.up({ button: 'right' })
    await p.mouse.wheel(0, 240)
    await flush(2)
    const turned = await state()
    assert.ok(turned.rig[2] > s.rig[2] && turned.state === 'armed' && !turned.gifts.length)
    await p.evaluate(() => window.meadow.offers.cancel())
    await drag(await card('鱼干'), lawn, { up: false })
    await p.mouse.wheel(0, -240)
    await flush(2)
    s = await state()
    assert.ok(s.rig[2] < turned.rig[2] && s.state === 'held', '拖动时滚轮仍应缩放')
    await p.mouse.up()
    passed('镜头归属', '拖空白处、右键、滚轮')

    await p.evaluate(() => {
      const w = window.meadow
      w.rig.reset()
      w.rig.hard = true
      w.flush(2, {})
    })
    await clear()
    const throws = []
    for (const quick of [false, true]) {
      await tap(await card('传球'))
      await p.mouse.move(700, 560)
      await p.mouse.down()
      await p.mouse.move(724, 520, { steps: 3 })
      if (quick) {
        for (let i = 1; i <= 6; i++) await p.mouse.move(724 + 6 * i, 520 - 13 * i)
        await rest(16)
      } else await rest(140)
      await p.mouse.up()
      // The place that was sent, next to the one right under the pointer.
      const { sent, under } = await p.evaluate(
        async ([x, y]) => {
          const { pickGround } = await import('kitten/game/controls/offers-pick.mjs')
          return { sent: window.lastOffer, under: pickGround(window.meadow, x, y) }
        },
        quick ? [760, 442] : [724, 520]
      )
      s = await state()
      assert.equal(s.gifts.length, 1)
      assert.equal(s.state, 'armed', '球应留在手里接着玩')
      await settle()
      s = await state()
      assert.ok(s.gifts[0].settled)
      throws.push({ power: sent.power, beyond: far(sent, under), roll: far(sent, s.gifts[0]) })
      if (quick) await snap('甩球落地')
      await clear()
    }
    const [calm, flick] = throws
    assert.ok(calm.beyond < 0.05, '停住再松手应落在指点处 ' + calm.beyond)
    assert.ok(flick.beyond > 2 && flick.beyond < 7.6, '甩出的距离应明显但有限 ' + flick.beyond)
    assert.ok(flick.power > calm.power + 0.05, '甩得快应当更有力')
    passed(
      '按住瞄准与甩出',
      throws
        .map(t => `力度 ${t.power.toFixed(2)} 越过指点处 ${t.beyond.toFixed(1)} 再滚 ${t.roll.toFixed(1)}`)
        .join('；')
    )

    const [x, y] = await card('铜钱')
    await p.mouse.move(x, y)
    await p.mouse.down()
    for (let i = 1; i <= 4; i++) {
      await p.mouse.move(x + 1, y - 7 * i)
      await rest(9)
    }
    await p.mouse.up()
    s = await state()
    assert.equal(s.gifts.length, 1, '卡片上的一小下上划也应送到')
    assert.ok(far(s.gifts[0], s.cat) < 3.4)
    await clear()
    await tap(await card('鱼干'))
    await tap([1010, 210])
    s = await state()
    assert.equal(s.gifts.length, 1, '点在天上也应送到')
    assert.ok(far(s.gifts[0], s.cat) < 6, '点在天上应落到小猫附近 ' + far(s.gifts[0], s.cat))
    assert.ok(Math.abs(s.gifts[0].at.x - 1010) < 8, '应落在指针正下方 ' + s.gifts[0].at.x)
    await settle()
    s = await state()
    const [chest] = [s.cat]
    await clear()
    await tap(await card('鱼干'))
    const body = await p.evaluate(async () => {
      const { screenOf } = await import('kitten/game/controls/offers-pick.mjs')
      const c = window.meadow.cat.display.centre
      return screenOf(window.meadow, c.x, c.y, c.z)
    })
    await tap([body.x, body.y])
    s = await state()
    assert.ok(
      s.gifts.length === 1 && far(s.gifts[0], chest) > 0.9 && far(s.gifts[0], chest) < 3,
      '点小猫就是喂到嘴边'
    )
    passed('弱手势', '短划、点天空、点小猫都落在身边')

    await settle()
    s = await state()
    const [g] = s.gifts
    const open = await p.evaluate(
      ({ x, y }) => document.elementFromPoint(x, y) === window.meadow.renderer.domElement,
      g.at
    )
    assert.ok(open, '默认落点不应被界面挡住 ' + JSON.stringify(g.at))
    await tap([g.at.x, g.at.y])
    await flush(16)
    s = await state()
    assert.ok(s.gifts[0].id === g.id && s.gifts[0].lift > 0.1, '轻点物件应跳一下')
    await settle()
    const [again] = (await state()).gifts
    await drag([again.at.x, again.at.y], [880, 500])
    await settle()
    s = await state()
    assert.ok(s.gifts[0].id === g.id && far(s.gifts[0], again) > 0.6 && s.gifts[0].settled)
    await drag([s.gifts[0].at.x, s.gifts[0].at.y], await card('鱼干'))
    assert.equal((await state()).gifts.length, 0, '拖回篮子应当收走')
    passed('再利用', '轻点、重放、收回')
    assert.deepEqual(errors, [])
    assert.deepEqual(remote, [])
  } finally {
    await b.close()
  }
}

// Without a pointer, and with something else in front of the yard.
async function keys() {
  const { p, b, errors } = await openOffers({ width: 1180, height: 760, query: 'test=1&view=near' })
  const { flush, state, clear, card, rest } = tools(p)
  const lawn = [800, 520]
  const tap = async at => {
    await p.mouse.move(...at)
    await p.mouse.down()
    await p.mouse.up()
  }
  try {
    await flush(20)
    const fish = await card('鱼干')
    let s
    for (const key of ['Enter', ' ']) {
      await p.focus('[data-offer="纸团"]')
      await p.keyboard.press(key)
      await rest(50)
      const a = await state()
      assert.equal(a.state, 'armed')
      for (let i = 0; i < 5; i++) await p.keyboard.press('ArrowRight')
      await rest(50)
      const c = await state()
      assert.ok(far(a.plan, c.plan) > 0.2 && c.goal === a.goal && c.cat.x === a.cat.x, '方向键应移动圈')
      await p.keyboard.press(key)
      s = await state()
      assert.deepEqual([s.gifts.length, s.state], [1, 'idle'], '键 ' + JSON.stringify(key))
      await clear()
    }
    passed('键盘', 'Enter 与空格')

    // Cancelled halfway and let go over the same card: no late click.
    await p.mouse.move(...fish)
    await p.mouse.down()
    await p.keyboard.press('Escape')
    await p.mouse.up()
    await rest(60)
    assert.equal((await state()).state, 'idle', '取消后松手不应再选中卡片')

    // A panel over the basket. The choice waits below it.
    const cover = name => p.evaluate(name => window.meadow.ui.open(name), name)
    const waits = async name => {
      await rest(60)
      s = await state()
      assert.deepEqual([s.state, s.gifts.length, s.ring, s.note], ['armed', 0, false, ''], name)
    }
    await p.focus('[data-offer="纸团"]')
    await p.keyboard.press('Enter')
    await rest(50)
    assert.ok((await state()).ring)
    await cover('weather')
    await waits('面板盖住时不应显示圈')
    await p.focus('#close')
    for (const key of ['ArrowLeft', 'ArrowDown', 'Enter']) await p.keyboard.press(key)
    const shows = () => window.meadow.actors.getObjectByName('投放 · 预览').visible
    await p.waitForFunction(shows, null, { timeout: 1500 }).catch(() => {})
    s = await state()
    assert.deepEqual([s.opened, s.state, s.gifts.length, s.ring], ['', 'armed', 0, true], '回车应当只关面板')
    await cover('settings')
    await waits('再次盖住')
    await p.keyboard.press('Escape')
    s = await state()
    assert.deepEqual([s.opened, s.state], ['', 'armed'], 'Esc 应当先关面板')
    await p.focus('#helpButton')
    await p.keyboard.press('Enter')
    await waits('焦点在别的按钮上时回车不应投放')
    assert.equal(s.opened, 'help')
    const inside = ([x, y]) => !!document.elementFromPoint(x, y)?.closest('#panel')
    assert.ok(await p.evaluate(inside, lawn), '取样点应在面板下面')
    await tap(lawn)
    s = await state()
    assert.deepEqual([s.opened, s.state, s.gifts.length], ['help', 'armed', 0], '点面板不应投到它后面')
    await tap([330, 380])
    s = await state()
    assert.deepEqual([s.opened, s.state, s.gifts.length], ['', 'armed', 0], '点画面应当先收起面板')
    await tap(lawn)
    s = await state()
    assert.deepEqual([s.state, s.gifts.length], ['idle', 1])
    passed('面板与焦点', '选中保留，圈、按键和点地都等面板关上')
    assert.deepEqual(errors, [])
  } finally {
    await b.close()
  }
}

// The kitten below the arch and on top of it, with the same lens and the same
// kind of tap. What is meant follows from what is visible.
async function bridge() {
  const { p, b, errors, snap } = await openOffers({ width: 1100, height: 720, query: 'test=1' })
  const { flush, settle, state, look, card, rest, clear } = tools(p)
  const beside = (dx, dz) =>
    p.evaluate(
      async ([dx, dz]) => {
        const { screenOf } = await import('kitten/game/controls/offers-pick.mjs')
        const { x, y, z } = window.meadow.kit.st
        return screenOf(window.meadow, x + dx, y, z + dz)
      },
      [dx, dz]
    )
  const place = async (name, kind, at) => {
    const [x, y] = await card(kind)
    await p.mouse.move(x, y)
    await p.mouse.down()
    await p.mouse.move(at.x, at.y, { steps: 6 })
    await rest(110)
    await flush()
    await snap(name)
    const seen = await state()
    await p.mouse.up()
    await settle()
    const s = await state()
    assert.equal(s.gifts.length, 1, name)
    return { ...s.gifts[0], cat: s.cat, note: seen.note, seen: seen.plan }
  }
  try {
    const deckY = height(bridgeX, bridgeZ)
    for (const [name, yaw, angle] of [
      ['桥下近景 侧面', 1.571, 0.2],
      ['桥下近景 隔着桥面', 0.7, 0.62]
    ]) {
      await look({ x: bridgeX, z: bridgeZ, y: -0.35, yaw: 0 }, { yaw, angle, zoom: 10 })
      const g = await place(name, '鱼干', await beside(0.3, 1.7))
      assert.ok(g.y < 0.5 && g.y < deckY - 2, name + ' 落到了桥面上 ' + g.y)
      assert.ok(far(g, g.cat) < 3.6, name + ' 离小猫太远 ' + far(g, g.cat))
      passed(
        name,
        `高度 ${g.y.toFixed(2)}（桥面 ${deckY.toFixed(2)}），离小猫 ${far(g, g.cat).toFixed(2)}，提示「${g.note}」`
      )
    }
    // Close to a pier the lens finds no way around it, and the stone opens. The
    // same two places are measured in tests/unit/bridge-lens.test.mjs.
    for (const [name, x, z, yaw] of [
      ['透过桥墩 东', 21 / K, -20 / K, -Math.PI / 2],
      ['透过桥墩 西', -6.6 / K, -20 / K, Math.PI / 2]
    ]) {
      await look({ x, z, y: water, yaw: 0 }, { yaw, zoom: 9.38, angle: 0.107, freeArch: true })
      const view = await p.evaluate(async () => {
        const w = window.meadow,
          { pickGround, screenOf } = await import('kitten/game/controls/offers-pick.mjs')
        const opened = () =>
          w.renderer.properties.get(w.land.bridgeMesh.deck.material).uniforms?.cutParams.value.y ?? 0
        for (let i = 0; i < 100 && opened() < 0.999; i++) {
          w.rig.freeArch = true
          w.draw(1 / 60)
        }
        const { x, y, z } = w.kit.st,
          open = opened()
        // Pixels around the kitten that show the water it swims in.
        const list = []
        for (const [dx, dz] of [
          [0, 0.9],
          [0, -0.9],
          [Math.sign(2.2 - x) * 0.7, 0.7],
          [Math.sign(2.2 - x) * 0.7, -0.7]
        ]) {
          const s = screenOf(w, x + dx, y, z + dz)
          if (document.elementFromPoint(s.x, s.y) !== w.renderer.domElement) continue
          list.push({ ...s, now: pickGround(w, s.x, s.y), before: w.landscape(s.x, s.y)?.y })
        }
        return { open, list }
      })
      assert.ok(view.open > 0.8, name + ' 桥没有让开 ' + view.open)
      assert.ok(view.list.length > 1, name + ' 取样不足')
      for (const s of view.list) assert.ok(s.now?.y < 0.6, name + ' 选到了桥上 ' + JSON.stringify(s))
      const g = await place(name, '鱼干', view.list[0])
      assert.ok(g.y < 0.6 && far(g, g.cat) < 3.4, name + JSON.stringify(g))
      passed(
        name,
        `让开 ${view.open.toFixed(2)}，新取点高度 ${view.list.map(s => s.now.y.toFixed(2))}，` +
          `旧取点高度 ${view.list.map(s => s.before?.toFixed(2))}，离小猫 ${far(g, g.cat).toFixed(2)}`
      )
    }

    await look({ x: bridgeX, z: bridgeZ + 1, y: deckY, yaw: 0 }, { yaw: 0.5, angle: 0.4, zoom: 11 })
    const top = await place('桥上投放', '纸团', await beside(-1.5, 0.3))
    assert.ok(top.y > deckY - 0.8 && !top.low, '应当落在桥面 ' + top.y)
    assert.ok(Math.abs(top.x - bridgeX) < 2.8, '越过了栏杆')
    passed('桥上投放', `高度 ${top.y.toFixed(2)}，提示「${top.note}」`)

    // Seen from afar with the kitten elsewhere, the deck is simply the deck.
    await look(0, {})
    await p.evaluate(() => {
      window.meadow.rig.exhibit()
      window.meadow.flush(1, {})
      window.meadow.flush(1, {})
    })
    const over = await p.evaluate(
      async at => {
        const { screenOf } = await import('kitten/game/controls/offers-pick.mjs')
        return screenOf(window.meadow, at.x, at.y, at.z)
      },
      { x: bridgeX, y: height(bridgeX, bridgeZ + 4), z: bridgeZ + 4 }
    )
    const g = await place('全景桥面', '铜钱', over)
    assert.ok(g.y > water + 2 && !g.low && Math.abs(g.x - bridgeX) < 2.8, JSON.stringify(g))
    passed('全景桥面', `高度 ${g.y.toFixed(2)}`)
    await clear()
    assert.deepEqual(errors, [])
  } finally {
    await b.close()
  }
}

async function touch() {
  const { p, b, errors, snap } = await openOffers({
    width: 390,
    height: 844,
    mobile: true,
    query: 'test=1&view=near'
  })
  const { flush, settle, state, clear, card, rest } = tools(p)
  const cdp = await p.context().newCDPSession(p)
  const fire = (type, points) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points.map(([x, y, id = 0]) => ({ x, y, id, radiusX: 6, radiusY: 6, force: 1 }))
    })
  const slide = async (from, to, n = 7, others = []) => {
    for (let i = 1; i <= n; i++) {
      await fire('touchMove', [
        [from[0] + ((to[0] - from[0]) * i) / n, from[1] + ((to[1] - from[1]) * i) / n],
        ...others
      ])
      await rest(12)
    }
  }
  try {
    await flush(20)
    const lawn = [300, 610],
      fish = await card('鱼干')
    await fire('touchStart', [fish])
    await slide(fish, lawn)
    await rest(110)
    await flush()
    await snap('手机拖动')
    const seen = await state()
    assert.equal(seen.state, 'held')
    await fire('touchEnd', [])
    await settle()
    let s = await state()
    assert.equal(s.gifts.length, 1)
    const lift = lawn[1] - s.gifts[0].at.y
    assert.ok(lift > 30 && lift < 72, '落点应在手指上方 ' + lift)
    assert.ok(far(s.gifts[0], seen.plan.rest) < 1e-3)
    passed('手机拖放', '落点在指尖上方 ' + lift.toFixed(0) + ' px')

    await clear()
    const tap = async at => {
      await fire('touchStart', [at])
      await rest(30)
      await fire('touchEnd', [])
    }
    await tap(await card('纸团'))
    await rest(60)
    await flush()
    s = await state()
    assert.ok(s.state === 'armed' && s.plan && far(s.plan, s.cat) < 3.2, '没有悬停时应先在小猫身边给出落点')
    await snap('手机点选')
    await tap(lawn)
    await settle()
    s = await state()
    assert.equal(s.gifts.length, 1)
    assert.ok(Math.abs(s.gifts[0].at.y - lawn[1]) < 26, '轻点应落在点到的地方')
    passed('手机点卡再点地')

    await clear()
    await tap(await card('传球'))
    const before = await state()
    const one = [150, 470, 0],
      two = [260, 520, 1]
    await fire('touchStart', [one])
    await rest(260)
    await fire('touchMove', [[156, 462, 0]])
    await rest(40)
    assert.equal((await state()).state, 'held')
    await fire('touchStart', [[156, 462, 0], two])
    await rest(20)
    assert.equal((await state()).state, 'armed', '第二根手指应交给镜头')
    for (let i = 1; i <= 6; i++) {
      await fire('touchMove', [
        [156 - 9 * i, 462 - 9 * i, 0],
        [260 + 9 * i, 520 + 9 * i, 1]
      ])
      await rest(12)
    }
    await fire('touchEnd', [])
    await flush(2)
    s = await state()
    assert.equal(s.gifts.length, 0, '双指缩放不应抛球')
    assert.ok(s.rig[2] < before.rig[2] * 0.95, '双指应当放大 ' + before.rig[2] + ' → ' + s.rig[2])
    passed('双指缩放', before.rig[2].toFixed(1) + ' → ' + s.rig[2].toFixed(1))

    await p.evaluate(() => window.meadow.offers.cancel())
    const bean = await card('响豆')
    await fire('touchStart', [bean])
    await slide(bean, lawn, 5)
    await fire('touchCancel', [])
    s = await state()
    assert.deepEqual([s.state, s.gifts.length, s.dragging], ['idle', 0, false], '系统取消触摸后不应抛出')

    // A second finger while a card is in the hand. Nothing may be thrown, and
    // nothing may be left over: no mark, no selection, no camera that hangs.
    const nothing = async name => {
      await rest(420)
      await flush()
      const now = await state(),
        left = await p.evaluate(() => [
          document.body.dataset.offering ?? '',
          document.querySelectorAll('[data-offer-state],[data-offer][aria-pressed=true]').length,
          window.meadow.basket.state.kind
        ])
      assert.deepEqual(
        [now.state, now.gifts.length, now.dragging, now.ring, now.goal, ...left],
        ['idle', 0, false, false, before.goal, '', 0, ''],
        name
      )
      return now
    }
    const start = await nothing('取消触摸')
    const other = [90, 330, 1]
    await fire('touchStart', [bean])
    await slide(bean, lawn, 5)
    assert.equal((await state()).state, 'held')
    await fire('touchStart', [[...lawn, 0], other])
    await rest(20)
    assert.equal((await state()).state, 'idle', '第二指落地就应取消')
    for (let i = 1; i <= 5; i++) {
      await fire('touchMove', [
        [lawn[0] - 14 * i, lawn[1] - 16 * i, 0],
        [other[0] + 8 * i, other[1] + 12 * i, 1]
      ])
      await rest(12)
    }
    await fire('touchEnd', [[lawn[0] - 70, lawn[1] - 80, 0]])
    await rest(20)
    await fire('touchEnd', [])
    const pinched = await nothing('拖卡片时双指缩放')
    assert.ok(pinched.rig[2] > start.rig[2] * 1.05, '两指并拢应当拉远')

    const paper = await card('纸团')
    await fire('touchStart', [bean])
    await slide(bean, lawn, 5)
    await fire('touchStart', [
      [...lawn, 0],
      [...paper, 1]
    ])
    await rest(30)
    await fire('touchEnd', [])
    await nothing('第二指按到另一张卡')
    await fire('touchStart', [bean])
    await rest(30)
    await fire('touchStart', [
      [...bean, 0],
      [...lawn, 1]
    ])
    await rest(30)
    await fire('touchEnd', [])
    await nothing('还按着卡片时第二指点地')
    passed('拖卡片途中的第二指', '落地、另一张卡、未拖出，都取消且无残留')

    // Chosen by a tap, then pinched: still chosen, and the next tap places one.
    await tap(await card('纸团'))
    await tap(await card('响豆'))
    s = await state()
    const chosen = await p.evaluate(() => window.meadow.basket.state.kind)
    assert.deepEqual([s.state, s.kind, chosen], ['armed', '响豆', '响豆'], '改选另一张卡')
    await fire('touchStart', [[...lawn, 0]])
    await rest(24)
    await fire('touchStart', [[...lawn, 0], other])
    await fire('touchMove', [
      [lawn[0] + 20, lawn[1] - 6, 0],
      [other[0] - 30, other[1] - 30, 1]
    ])
    await rest(20)
    await fire('touchEnd', [[lawn[0] + 20, lawn[1] - 6, 0]])
    await rest(20)
    await fire('touchEnd', [])
    await rest(60)
    s = await state()
    assert.deepEqual([s.state, s.gifts.length], ['armed', 0], '点选后双指不应投放')
    await tap(lawn)
    s = await state()
    assert.deepEqual([s.state, s.gifts.length, s.gifts[0]?.kind], ['idle', 1, '响豆'])
    // The camera has let go of both fingers: one alone turns and doesn't zoom.
    await fire('touchStart', [[60, 330, 0]])
    await slide([60, 330], [140, 330], 5)
    await fire('touchEnd', [])
    await flush()
    const after = await state()
    assert.ok(Math.abs(after.rig[0] - s.rig[0]) > 0.1, '单指应当转镜头')
    assert.ok(Math.abs(after.rig[2] - s.rig[2]) < 0.02, '单指不应缩放')
    passed('点选后的第二指', '仍选中、不误投，之后单指照常转镜头')
    assert.deepEqual(errors, [])
  } finally {
    await b.close()
  }
}

if (wanted('桌面')) await desktop()
if (wanted('键盘')) await keys()
if (wanted('桥')) await bridge()
if (wanted('触屏')) await touch()
if (output) writeJson(output, { checks: rows })
console.log('投放实操通过', rows.length, '项')
