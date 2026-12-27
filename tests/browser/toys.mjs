// The basket on the real page: seven cards, one voice at a time that never lies
// on the target, one thing in the hand, and small screens.
//   node tests/browser/toys.mjs [report.json] [卡片|提示|换手|窄屏]
import assert from 'node:assert/strict'
import { writeJson } from '#tools/lib/paths.mjs'
import { offerTools, openOffers, toys } from '#tests/support/offers.mjs'
import { showHints } from '#tests/support/hints.mjs'

const args = process.argv.slice(2),
  parts = args.filter(a => ['卡片', '提示', '换手', '窄屏'].includes(a)),
  output = args.find(a => a.endsWith('.json')),
  wanted = part => !parts.length || parts.includes(part),
  rows = []
const passed = (name, detail = '') => {
  rows.push({ name, detail })
  console.log('✓', name, detail)
}

const { p, b, errors, remote, snap } = await openOffers({
  width: 1180,
  height: 760,
  query: 'test=1&view=near'
})
const { flush, state, clear, card, rest } = offerTools(p)
const click = async ([x, y]) => {
  await p.mouse.move(x, y)
  await p.mouse.down()
  await p.mouse.up()
}
// What can be read on the screen at this moment, and where.
const voices = () =>
  p.evaluate(() => {
    const out = []
    for (const [name, el, on] of [
      ['纸条', document.getElementById('guide'), el => !el.hidden],
      ['圈旁', document.querySelector('.offerNote'), el => el.classList.contains('on')]
    ]) {
      const s = getComputedStyle(el),
        r = el.getBoundingClientRect()
      if (on(el) && r.width && s.visibility !== 'hidden' && +s.opacity > 0.3)
        out.push({ name, text: el.innerText.trim(), box: [r.left, r.top, r.right, r.bottom] })
    }
    return out
  })
// The outer rim of the landing ring in pixels, vertex by vertex.
const rim = () =>
  p.evaluate(() => {
    const w = window.meadow,
      root = w.actors.getObjectByName('投放 · 预览'),
      out = []
    if (!root.visible) return out
    root.updateWorldMatrix(true, true)
    const q = w.cat.mesh.position.clone()
    for (const mesh of root.children) {
      const a = mesh.geometry?.attributes.position
      if (mesh.isInstancedMesh || mesh.name || mesh.renderOrder < 33 || mesh.renderOrder > 38) continue
      if (mesh.renderOrder === 38 && !mesh.material.side) continue
      for (let i = 0; i < a.count; i++) {
        q.fromBufferAttribute(a, i).applyMatrix4(mesh.matrixWorld).project(w.camera)
        out.push([((q.x + 1) / 2) * innerWidth, ((1 - q.y) / 2) * innerHeight])
      }
    }
    return out
  })
const within = ([x, y], [l, t, r, d]) => x > l && x < r && y > t && y < d

try {
  await flush(20)
  if (wanted('卡片')) {
    const list = await p.evaluate(() =>
      [...document.querySelectorAll('#basket .toy')].map(el => {
        const r = el.getBoundingClientRect(),
          top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
        return {
          kind: el.dataset.offer ?? el.dataset.play,
          name: el.innerText.trim(),
          art: el.querySelector('svg')?.innerHTML ?? '',
          title: el.title,
          open: el.contains(top),
          size: [r.width, r.height]
        }
      })
    )
    assert.deepEqual(list.map(c => c.kind).sort(), [...toys].sort())
    for (const c of list) {
      assert.equal(c.name, c.kind)
      assert.ok(c.art.length > 80, c.kind + ' 没有图样')
      assert.equal(c.title, '', c.kind + ' 的系统标签会盖住画面')
      assert.ok(c.open, c.kind + ' 点不到')
      assert.ok(Math.min(...c.size) >= 24, c.kind + ' 太小')
    }
    assert.equal(new Set(list.map(c => c.art)).size, toys.length, '有两张卡图样相同')
    // The picture that is dragged is the picture on the card.
    for (const kind of ['鱼干', '响豆', '衔回']) {
      const from = await card(kind)
      await p.mouse.move(...from)
      await p.mouse.down()
      await p.mouse.move(from[0] + 9, from[1] - 4, { steps: 3 })
      await rest(60)
      const same = await p.evaluate(
        kind =>
          document.querySelector('.offerGhost svg')?.innerHTML ===
          document.querySelector(`[data-offer="${kind}"] svg`).innerHTML,
        kind
      )
      await p.keyboard.press('Escape')
      await p.mouse.up()
      assert.ok(same, kind + ' 拖动时换了图样')
    }
    passed('七张卡', list.map(c => c.kind).join('、'))
  }

  if (wanted('提示')) {
    await clear()
    await p.mouse.move(600, 300)
    await p.mouse.move(...(await card('响豆')))
    await rest(480)
    let now = await voices()
    assert.deepEqual(
      now.map(v => v.name),
      ['纸条'],
      '停在卡片上应有一句说明'
    )
    await p.mouse.move(600, 300)
    await rest(60)
    assert.deepEqual(await voices(), [], '离开卡片后说明应收起')

    const seen = []
    for (const [x, y] of [
      [800, 500],
      [1120, 470],
      [60, 480],
      [590, 600],
      [440, 330]
    ]) {
      const from = await card('纸团')
      await p.mouse.move(...from)
      await p.mouse.down()
      await p.mouse.move(x, y, { steps: 6 })
      await rest(190)
      now = await voices()
      const ring = await rim(),
        tray = await p.evaluate(() => {
          const r = document.querySelector('.tray').getBoundingClientRect()
          return [r.left, r.top, r.right, r.bottom]
        })
      await p.keyboard.press('Escape')
      await p.mouse.up()
      const at = `(${x}, ${y})`
      assert.ok(ring.length > 100, at + ' 没有落点圈')
      assert.deepEqual(
        now.map(v => v.name),
        ['圈旁'],
        at + ' 拖动时应只有圈旁一句'
      )
      const [{ box }] = now
      assert.ok(!ring.some(q => within(q, box)), at + ' 提示压住了落点圈')
      assert.ok(box[0] >= 0 && box[1] >= 0 && box[2] <= 1180 && box[3] <= 760, at + ' 提示出了画面')
      assert.ok(box[3] <= tray[1] || box[2] <= tray[0] || box[0] >= tray[2], at + ' 提示压住了篮子')
      seen.push(now[0].text)
    }
    passed('拖动时一处提示', '五个位置都不压落点圈和篮子：' + [...new Set(seen)].join('、'))

    await click(await card('响豆'))
    await p.mouse.move(800, 500, { steps: 3 })
    await rest(190)
    now = await voices()
    assert.deepEqual(
      now.map(v => v.name),
      ['纸条'],
      '点选时应只有篮子上方一句'
    )
    const { box } = now[0]
    await p.mouse.move((box[0] + box[2]) / 2 - 30, box[1] - 6, { steps: 3 })
    await rest(260)
    assert.deepEqual(await voices(), [], '瞄准纸条后面的地面时纸条应让开')
    await p.keyboard.press('Escape')
    await rest(160)
    assert.deepEqual(await voices(), [])
    passed('点选时一处提示', '目标到纸条后面时自动让开')
  }

  if (wanted('换手')) {
    await clear()
    const pressed = () =>
      p.evaluate(() =>
        [...document.querySelectorAll('.toy[aria-pressed=true]')].map(el => el.innerText.trim())
      )
    await click(await card('羽毛'))
    await flush()
    let s = await state()
    assert.deepEqual([s.mode, s.basket, await pressed()], ['逗猫', '羽毛', ['羽毛']])
    await click(await card('鱼干'))
    await flush()
    s = await state()
    assert.deepEqual(
      [s.mode, s.state, s.basket, await pressed()],
      ['', 'armed', '鱼干', ['鱼干']],
      '羽毛没有收起'
    )
    await click(await card('羽毛'))
    await flush()
    s = await state()
    assert.deepEqual(
      [s.mode, s.state, s.basket, await pressed()],
      ['逗猫', 'idle', '羽毛', ['羽毛']],
      '鱼干没有放回'
    )
    await click(await card('传球'))
    await flush()
    s = await state()
    assert.deepEqual([s.mode, s.state, s.basket, await pressed()], ['', 'armed', '传球', ['传球']])
    passed('一次只拿一样', '羽毛、鱼干、球互换都先收好前一样')

    // Put away from inside a panel. It stays away when the panel is closed.
    for (const kind of ['响豆', '羽毛']) {
      await p.keyboard.press('Escape')
      await click(await card(kind))
      await flush()
      assert.equal((await state()).basket, kind)
      await p.evaluate(() => window.meadow.ui.open('life'))
      await p.locator('#sheet [data-life="停下"]').click()
      await flush()
      s = await state()
      assert.deepEqual([s.basket, s.state, s.mode], ['', 'idle', ''], kind + ' 没有在面板里收起')
      await p.evaluate(() => window.meadow.ui.close())
      await p.evaluate(() => document.activeElement?.blur())
      const { rig, cat } = await state()
      for (const key of ['Enter', ' ', 'Escape']) await p.keyboard.press(key)
      await rest(60)
      s = await state()
      assert.deepEqual(
        [s.basket, s.state, s.gifts.length, s.ring],
        ['', 'idle', 0, false],
        kind + ' 又回来了'
      )
      assert.deepEqual([s.rig, s.cat.x], [rig, cat.x])
      await flush(200)
    }
    // Keys pressed inside the settings work the settings, not what is held.
    await p.focus('[data-offer="纸团"]')
    await p.keyboard.press('Enter')
    await rest(50)
    await p.evaluate(() => window.meadow.ui.open('settings'))
    await p.locator('#sheet #fx').focus()
    const on = await p.locator('#sheet #fx').isChecked()
    await p.keyboard.press(' ')
    assert.equal(await p.locator('#sheet #fx').isChecked(), !on, '空格应拨动设置')
    await p.keyboard.press(' ')
    for (const key of ['ArrowLeft', 'ArrowDown', 'Enter']) await p.keyboard.press(key)
    s = await state()
    assert.deepEqual([s.state, s.gifts.length, s.opened], ['armed', 0, 'settings'], '设置里的按键投出了东西')
    await p.keyboard.press('Escape')
    s = await state()
    assert.deepEqual([s.opened, s.state], ['', 'armed'], 'Esc 应先关设置')
    await p.keyboard.press('Escape')
    s = await state()
    assert.deepEqual([s.state, s.basket], ['idle', ''])
    passed('面板里收起与按键', '关上面板后仍为空，设置里的按键不投放')
  }

  if (wanted('窄屏')) {
    await p.evaluate(() => {
      window.meadow.offers.cancel()
      window.meadow.control.change('自主活动')
    })
    // The tag has to fit whatever it says, so it has to be there.
    await showHints(p)
    for (const [width, height] of [
      [320, 480],
      [390, 844],
      [480, 320],
      [760, 360]
    ]) {
      const size = width + '×' + height
      await p.setViewportSize({ width, height })
      await rest(160)
      const view = await p.evaluate(async toys => {
        const { phrases } = await import('kitten/game/controls/phrases.mjs')
        const w = window.meadow,
          doing = document.getElementById('doing'),
          kept = doing.textContent,
          box = el => {
            const r = el.getBoundingClientRect()
            return [r.left, r.top, r.right, r.bottom]
          },
          lines = el => {
            const rows = [],
              r = document.createRange()
            for (const { firstChild: node } of el.children)
              for (let i = 0; i < node.length; i++) {
                r.setStart(node, i)
                r.setEnd(node, i + 1)
                const { top } = r.getBoundingClientRect()
                if (!rows.length || Math.abs(rows.at(-1).top - top) > 4) rows.push({ top, s: '' })
                rows.at(-1).s += node.data[i]
              }
            return rows.map(r => r.s)
          }
        const out = { texts: [], boxes: {} }
        w.basket.choose('响豆')
        for (const text of [
          '下雨了，找地方躲一躲',
          '找个干燥的屋檐歇脚',
          '游了一圈，甩甩水',
          '等一会儿，小猫会自己挑想做的事',
          '四处看看'
        ]) {
          phrases(doing, text)
          out.texts.push({
            text,
            lines: lines(doing),
            tag: box(document.getElementById('nametag')),
            slip: box(document.getElementById('guide'))
          })
        }
        for (const [name, el] of [
          ['工具', document.querySelector('.tools')],
          ['篮子', document.querySelector('.tray')]
        ])
          out.boxes[name] = box(el)
        out.cards = [...document.querySelectorAll('.toy')].map(el => ({
          kind: el.innerText.trim(),
          box: box(el)
        }))
        out.seven = out.cards.length === toys
        out.dx = document.documentElement.scrollWidth - innerWidth
        phrases(doing, kept)
        return out
      }, toys.length)
      const inside = ([l, t, r, d]) => l >= 0 && t >= 0 && r <= width && d <= height,
        cross = (a, c) => a[0] < c[2] && c[0] < a[2] && a[1] < c[3] && c[1] < a[3]
      assert.ok(view.seven && view.dx === 0, size)
      for (const c of view.cards) assert.ok(inside(c.box), size + ' ' + c.kind + ' 出了画面')
      for (const { text, lines, tag, slip } of view.texts) {
        assert.equal(lines.join(''), text)
        assert.ok(
          lines.every(s => s.replace(/[，。！？；]/g, '').length > 1),
          size + ' 有单字成行 ' + lines.join(' / ')
        )
        for (const [name, box] of [...Object.entries(view.boxes), ['引导条', slip]])
          assert.ok(!cross(tag, box), `${size} 名牌「${text}」与${name}重叠`)
        assert.ok(
          inside(slip) && !cross(slip, view.boxes.篮子) && !cross(slip, view.boxes.工具),
          size + ' 引导条'
        )
      }
      await snap('窄屏 ' + size)
      await p.evaluate(() => window.meadow.basket.cancel())
    }
    passed('窄屏', '四种尺寸七张卡完整，名牌、引导条、工具和篮子互不重叠，没有单字行')
  }
  assert.deepEqual(errors, [])
  assert.deepEqual(remote, [])
  if (output) writeJson(output, { checks: rows })
  console.log('玩具篮通过', rows.length, '项')
} finally {
  await b.close()
}
