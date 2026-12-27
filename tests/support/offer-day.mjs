// A free day with something thrown nearby every eighteen seconds, all of it by
// life.offer, the one call that the page makes. Life moves, feeds and clears what
// lies there, the orchard adds its own fruit. This only watches: every thing ages
// one step per step, nothing vanishes without a reason and nothing is used from
// afar.
import assert from 'node:assert/strict'
import { DT, HZ } from '#core/time.mjs'
import { locales } from '#game/world/terrain/terrain.mjs'
import { validNeeds } from '#game/life/needs.mjs'
import { offerSpecs } from '#game/life/offer-kinds.mjs'
import { checkOffer, planOffer, roomFor } from '#game/life/offers.mjs'
import { ahead, gap } from '#game/life/targets.mjs'

const every = 18 * HZ,
  first = 600
// Every fifth thing is a ball, the two games in turn.
const turns = ['鱼干', '纸团', '铜钱', '响豆', '传球', '鱼干', '纸团', '铜钱', '响豆', '衔回']
// At these the mouth or a paw is on the thing, so the kitten must stand at it.
const touching = ['闻到跟前', '咬一口', '吃完', '拨开', '铜钱入场', '衔起', '放下', '拍回']
const using = ['吃完', '拨开', '铜钱归位', '放下', '拍回']

export function offerMinutes({ step, d, k, environment: env, life, reset }, loc, minutes, sky = '晴夏') {
  reset(loc)
  env.air.change({ preset: sky, cycle: false }, true)
  life.begin(90 + loc)
  life.command('自主', k)
  const { q } = life,
    { orchard } = env.canopy.seasons,
    label = locales[loc].name,
    row = {
      start: label,
      put: 0,
      refused: 0,
      reach: 0,
      idle: 0,
      longest: 0,
      daily: 0,
      games: 0,
      fruit: 0,
      cleared: 0
    },
    used = new Set(),
    senses = {},
    acts = {},
    endings = {},
    displaced = new Set(),
    balls = { dry: 0, wet: 0 },
    landed = new Set(),
    before = new Map()
  let idle = 0,
    was = null,
    seen = q.deedNo,
    x = d.x,
    z = d.z
  for (let i = 0; i < minutes * 60 * HZ; i++) {
    if (i % every === first) {
      const n = row.put + row.refused,
        kind = turns[n % turns.length]
      const { x, y, z } = ahead(d, d.a + ((n * 2.4) % 5) - 2.5, 2 + ((n * 1.7) % 5)),
        hand = ahead(d, d.a + 0.9, 1.5)
      const payload = { kind, x, y, z, from: { ...hand, y: hand.y + 1.2 }, power: 0.4 },
        possible = roomFor(q, kind) && planOffer(k, checkOffer(payload))
      if (life.offer(k, payload)) {
        row.put++
        // The yard was full, or this was the second ball of its kind.
        for (const g of q.gifts) if (g.leave > 0 && !g.consumed) displaced.add(g)
      } else {
        // Refused only because that very ball is being played with, or because
        // nothing can lie at the place.
        row.refused++
        assert.ok(!possible, label + ' 无故拒绝 ' + kind)
      }
    }
    step()
    // The orchard runs at half the rate, as in Environment.tick.
    if (i % 2) env.canopy.seasons.tick(k, env.air)
    const a = q.task,
      now = new Set(q.gifts)
    for (const g of q.gifts) {
      if (g.source === 'tree') continue
      const t = before.get(g)
      if (t != null) assert.ok(Math.abs(g.age - t - DT) < 1e-9, label + ' ' + g.kind + ' 一步推进了两次')
      before.set(g, g.age)
      if (g.ball && g.settled && !landed.has(g)) {
        landed.add(g)
        balls[g.wet ? 'wet' : 'dry']++
      }
      if (g.ball) assert.ok(Math.hypot(g.x - g.ball.x, g.z - g.ball.z) < 1e-9, label + ' 球与物件脱节')
    }
    for (const g of before.keys())
      if (!now.has(g)) {
        // Eaten, used up as a coin, forgotten for a long time, or displaced.
        const why = g.consumed || g.idle > offerSpecs[g.kind].life || displaced.has(g)
        assert.ok(why, label + ' ' + g.kind + ' 无故消失')
        if (g.consumed) assert.ok(['鱼干', '铜钱'].includes(g.kind), label + ' 不该用掉 ' + g.kind)
        else row.cleared++
        before.delete(g)
      }
    for (const e of q.deeds) {
      if (e.n <= seen) continue
      seen = e.n
      acts[e.act] = (acts[e.act] || 0) + 1
      if (using.includes(e.act)) used.add(e.id)
      if (e.act === '吃完' && e.kind === '落果') row.fruit++
      if (touching.includes(e.act)) row.reach = Math.max(row.reach, gap(d, e))
    }
    for (const t of q.sense.traces) if (t.known > 0) senses[t.how] = (senses[t.how] || 0) + 1
    if (was && !a) {
      if (was.gift == null) row.daily++
      if (was.ball != null) row.games++
      if ((was.gift ?? was.ball) != null) endings[q.message] = (endings[q.message] || 0) + 1
    }
    was = a
    idle = a ? 0 : idle + 1
    row.idle = Math.max(row.idle, idle / HZ)
    if (a && (a.gift ?? a.ball) != null) row.longest = Math.max(row.longest, a.age)
    if (a?.id !== '穿梭') assert.ok(Math.hypot(d.x - x, d.z - z) < 0.2, label + ' 位置跳变 ' + a?.id)
    x = d.x
    z = d.z
    if (i % HZ === 0) {
      assert.ok(validNeeds(q.needs) && Number.isFinite(d.x + d.z + d.basis + d.speed + d.a))
      assert.ok(q.sense.traces.length <= 16)
    }
  }
  for (const key in senses) senses[key] = Math.round(senses[key] / HZ)
  return {
    ...row,
    // Still going on when the time is up.
    open: { coin: +!!q.task?.lead, ball: +!!q.toy?.carried },
    balls,
    taken: used.size,
    fallen: orchard.serial,
    finds: q.wins.探物 || 0,
    senses,
    acts,
    endings,
    wins: { ...q.wins }
  }
}
