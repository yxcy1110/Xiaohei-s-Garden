// The yard for the two unit tests of the dish: the real Life, controller, companion
// and weather. Time only goes on in fixed steps.
import assert from 'node:assert/strict'
import { HZ } from '#core/time.mjs'
import { choose } from '#game/life/needs.mjs'
import { stage } from '#tests/support/geometry.mjs'
import { dailyScene } from '#tests/support/daily.mjs'

export const w = dailyScene(stage())
export const { d, k, life, environment: env, step } = w
export const events = []
k.event = (...a) => events.push(a)
d.onInput = () => life.interrupt(k)
export const json = v => JSON.parse(JSON.stringify(v))
export const bowl = () => ({ ...life.q.bowl })
export const full = { left: 1, cool: 0 }
export const near = (a, b, e, text) => assert.ok(Math.abs(a - b) < e, `${text} ${a} ≠ ${b}`)

export function visit({ at = 5, seed = 5, auto = false, hunger = 0.6, policy = choose } = {}) {
  w.reset(at)
  env.air.change({ preset: '晴夏', cycle: false }, true)
  life.begin(seed, auto)
  life.policy = policy
  life.q.needs.hunger = hunger
  k.s.active = false
  events.length = 0
}
export const run = seconds => {
  for (let i = 0; i < Math.round(seconds * HZ); i++) step()
}
export function until(what, ok, seconds = 40) {
  for (let i = 0; i < seconds * HZ; i++) {
    if (ok(life.q)) return i
    step()
  }
  assert.fail(what + ' 没有出现 ' + [life.q.task?.id, life.q.task?.stage, d.id, life.q.message])
}
export const eating = q => q.task?.stage === '动作' && d.id === '进食'
export const order = () => assert.equal(life.command('进食', k), true)
export const meal = () => {
  order()
  until('吃完', q => !q.task)
}
export const decisions = () => events.filter(e => e[0] === 'decision').map(e => e[1])
