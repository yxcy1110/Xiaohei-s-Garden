// 小猫和地上的东西：正式控制器、感官、投放与季节，不带软体、伙伴和画面。
// 物件一律经 life.offer 进场，由 life.step 自己推进，这里不替它走时间。
import { HZ } from '#core/time.mjs'
import { gameLibrary } from '#tools/build/content.mjs'
import { Environment } from '#game/world/environment.mjs'
import { Driver } from '#game/movement/driver.mjs'
import { offerSpecs } from '#game/life/offer-kinds.mjs'
import { stepOffers } from '#game/life/offers.mjs'
import { ahead } from '#game/life/targets.mjs'
import { stage } from './geometry.mjs'

export const lib = gameLibrary()
export const lawn = { x: -2.5, z: 27, yaw: 0.4 }
export const isOwn = g => g.source !== 'tree' && g.kind in offerSpecs

export function yard({ from = lawn, motions = lib, auto = true, sky = '晴夏', air, seed, orchard } = {}) {
  const d = new Driver(motions, stage()),
    environment = new Environment(),
    { life } = environment,
    events = []
  const k = { d, environment, s: {}, g: { o: d }, event: (...a) => events.push(a) }
  d.event = k.event
  d.onInput = () => life.interrupt(k)
  d.reset(from)
  environment.air.change({ preset: sky, cycle: false, ...air }, true)
  if (seed != null) life.begin(seed, false)
  life.policy = () => '等候'
  const w = { d, k, life, environment, events, log: [] }
  let last = '',
    n = 0
  // 一步的次序与 Kit.tick 相同。`until` 为真时提前停下并返回 true。
  w.step = (seconds = 1 / HZ, keys = {}, until = () => false) => {
    for (let i = 0; i < Math.round(seconds * HZ); i++) {
      w.before?.()
      life.step(k, keys)
      const st = d.step(keys)
      life.present(k, st)
      k.st = st
      environment.air.update()
      if (orchard && ++n % 2 === 0) {
        k.g.o = { x: d.x, y: d.basis, z: d.z }
        environment.canopy.seasons.tick(k, environment.air)
      }
      const a = life.q.task,
        now = a ? a.id + '·' + (a.stage === '动作' ? a.clip : a.stage) : ''
      if (now && now !== last) w.log.push(now)
      last = now
      if (until()) return true
    }
    return false
  }
  w.step(0.4)
  if (auto) life.command('自主', k)
  const payload = (kind, yaw, r, more) => {
    const { x, y, z } = ahead(d, d.a + yaw, r)
    return { kind, x, y, z, ...more }
  }
  // 从手里抛出，落地、弹跳和滚动都在接下来的步子里发生。
  w.toss = (kind, yaw, r, more = {}) => {
    const hand = ahead(d, d.a + yaw + 0.6, 1.4)
    return life.offer(k, payload(kind, yaw, r, { from: { ...hand, y: hand.y + 1.1 }, power: 0.4, ...more }))
  }
  // 小猫来之前就躺在那里：同一次投放、同一段物理，只是先走完再让它看见。
  w.place = (kind, yaw, r, more = {}) => {
    const { q } = life
    q.giftAt = -1
    const g = life.offer(k, payload(kind, yaw, r, more))
    for (let i = 0; i < 9 * HZ && !g.settled; i++) stepOffers({ ...q, gifts: [g] }, k)
    q.giftAt = -1
    return g
  }
  w.known = id => life.q.sense.traces.find(t => t.id === id)?.known ?? 0
  w.trace = id => life.q.sense.traces.find(t => t.id === id)
  w.acts = id => life.q.deeds.filter(e => id == null || e.id === id).map(e => e.act)
  return w
}
