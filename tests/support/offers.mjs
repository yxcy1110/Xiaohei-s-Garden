// Opens the built standalone game for the checks of the toys. Nothing is added
// to the page and nothing is replaced: what is missing there is named and ends
// the run. Build first, `node tools/build.mjs game`.
import assert from 'node:assert/strict'
import { open } from '#tools/qa/browser.mjs'
import { report } from '#tools/lib/paths.mjs'

export const gifts = ['鱼干', '纸团', '响豆', '铜钱', '传球', '衔回'],
  toys = [...gifts, '羽毛']

export async function openOffers(options = {}) {
  const view = await open({ query: 'test=1', screens: report('screens', 'offers'), ...options })
  try {
    const missing = await view.p.evaluate(gifts => {
      const w = window.meadow,
        { life } = w.env,
        list = []
      const need = (ok, what) => ok || list.push(what)
      need(typeof life.offer === 'function', 'Life.offer(k, payload)')
      need(typeof life.hands?.holdOffer === 'function', 'life.hands 的 holdOffer 等调用')
      need(Array.isArray(life.q.gifts), 'life.q.gifts')
      need(w.offers?.arm, 'main.mjs 里的 bindOffers(w)')
      need(w.basket?.choose, 'w.basket')
      for (const kind of gifts) {
        const card = document.querySelector(`#basket [data-offer="${kind}"]`)
        need(card && !card.hidden, '卡片 ' + kind)
      }
      need(document.querySelector('#basket [data-play="羽毛"]'), '卡片 羽毛')
      return list
    }, gifts)
    assert.deepEqual(missing, [], '活动场还没有接好投放，缺少：' + missing.join('、'))
    // While the player leads, the toys share their place with the action bar.
    if (await view.p.locator('#basket .tray').isHidden()) await view.p.locator('#basketButton').click()
    await view.p.locator('#basket .tray').waitFor({ state: 'visible' })
    await view.p.evaluate(() => document.activeElement?.blur())
    return view
  } catch (error) {
    await view.b.close()
    throw error
  }
}

// Fruit from the tree lies in the same list. It belongs to the season and is
// left out wherever the things of the player are counted.
export function offerTools(p) {
  const flush = (n = 1) => p.evaluate(n => window.meadow.flush(n, {}), n)
  // The regular simulation, for as long as something is still on its way.
  const settle = async () => {
    const moved = await p.evaluate(() => {
      const w = window.meadow,
        own = () => w.env.life.q.gifts.filter(g => g.source !== 'tree'),
        ages = own().map(g => g.age)
      for (let n = 0; n < 1100; n += 12) {
        w.step(12, {})
        if (own().every(g => g.settled)) break
      }
      w.flush(1, {})
      return !ages.length || own().some((g, i) => g.age > ages[i])
    })
    assert.ok(moved, 'Life.step 没有推进地上的物件，缺少 stepOffers(q, k)')
  }
  const state = () =>
    p.evaluate(async () => {
      const { screenOf } = await import('kitten/game/controls/offers-pick.mjs')
      const w = window.meadow,
        { x, y, z, yaw } = w.kit.st
      return {
        state: w.offers.state,
        kind: w.offers.kind,
        basket: w.basket.state.kind,
        note: document.querySelector('.offerNote.on')?.innerText ?? '',
        ring: w.actors.getObjectByName('投放 · 预览').visible,
        opened: w.ui.opened,
        mode: w.env.life.q.mode,
        cat: { x, y, z, yaw },
        goal: w.kit.d.destination,
        dragging: w.rig.dragging,
        rig: [w.rig.yaw, w.rig.angle, w.rig.zoom],
        plan: w.offers.plan && {
          ...w.offers.plan.payload,
          rest: w.offers.plan.rest && { x: w.offers.plan.rest.x, z: w.offers.plan.rest.z },
          low: w.offers.plan.place.low
        },
        gifts: w.env.life.q.gifts
          .filter(g => g.source !== 'tree' && !g.leave)
          .map(g => ({
            ...{ id: g.id, kind: g.kind, x: g.x, y: g.y, z: g.z, lift: g.lift },
            ...{ settled: g.settled, wet: g.wet, low: g.low, power: g.power },
            at: screenOf(w, g.x, g.y, g.z)
          }))
      }
    })
  const clear = () =>
    p.evaluate(() => {
      const w = window.meadow,
        { q } = w.env.life
      w.offers.cancel()
      q.gifts = q.gifts.filter(g => g.source === 'tree')
      q.toy = null
      w.flush(18, {})
    })
  const card = async kind => {
    const r = await p.locator(`#basket :is([data-offer="${kind}"],[data-play="${kind}"])`).boundingBox()
    return [r.x + r.width / 2, r.y + r.height / 2]
  }
  const look = (place, view) =>
    p.evaluate(
      ([place, view]) => {
        const w = window.meadow,
          { q } = w.env.life
        w.offers.cancel()
        q.gifts = q.gifts.filter(g => g.source === 'tree')
        w.kit.reset(place)
        w.rig.reset(0)
        Object.assign(w.rig, view, { hard: true })
        w.flush(12, {})
        w.flush(1, {})
      },
      [place, view]
    )
  return { flush, settle, state, clear, card, look, rest: (ms = 90) => p.waitForTimeout(ms) }
}
