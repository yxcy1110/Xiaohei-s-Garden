// The free time after a meal at the door, for companion-endurance.mjs
// --after-meal. Always the same clear summer day and a seed by place: two bites,
// then the kitten is left alone. It only watches and prescribes no route.
import assert from 'node:assert/strict'
import { HZ } from '#core/time.mjs'
import { dish, gap } from '#game/life/targets.mjs'
import { bridgeZ, deckHeight, length } from '#game/world/terrain/terrain.mjs'
import { done } from './outcomes.mjs'

// What was promised, on purpose not read from bowl.mjs.
const pause = 180,
  filling = 6,
  home = 10

// Every step of the dish. A fault is a broken rule, with the step it broke in.
export class BowlWatch {
  constructor({ left, cool }) {
    this.last = { left, cool }
    this.emptied = -1 - Math.round((pause - cool) * HZ)
    this.bites = 0
    this.waits = []
    this.visits = []
    this.faults = []
  }
  // `row` is under way, `ended` has just ended, see outcomes.mjs.
  look({ left, cool }, i, row, ended) {
    const { last } = this,
      dining = row?.id === '进食'
    const fault = (bad, text) => bad && this.faults.push([i, text])
    fault(!(left >= 0 && left <= 1 && cool >= 0 && cool <= pause), '饭量或倒计时无效')
    if (dining && row.at === i) {
      this.visits.push({ at: i, left, cool, bites: this.bites })
      fault(!(left === 1 || (left > 0 && cool > 0)), '走向没有饭的碗')
    }
    if (left < last.left) {
      this.bites++
      fault(!dining, '没在碗边吃，饭却少了')
      fault(cool !== pause, '下嘴后没有重新计时')
      if (left === 0) this.emptied = i
    } else if (left > last.left) {
      fault(last.cool > 1e-6, '倒计时没走完就添饭')
      fault(left - last.left > 1 / (filling * HZ) + 1e-9, '饭一步跳高')
      if (last.left === 0) {
        this.waits.push((i - this.emptied) / HZ)
        fault(this.waits.at(-1) < pause, '空碗不到三分钟就添饭')
      }
    } else if (left === 0) fault(i - this.emptied === pause * HZ + 4, '过了三分钟没有添饭')
    if (ended?.id === '进食' && ended.state === done)
      fault(this.visits.at(-1)?.bites === this.bites, '没有下嘴却算吃过')
    this.last = { left, cool }
  }
}

export class AfterMeal {
  constructor(k, idx) {
    const { life, air } = k.environment
    this.k = k
    air.change({ preset: '晴夏', season: '夏', time: '白天', cycle: false, power: 0.62, direction: 36 }, true)
    life.begin(3011 + idx * 79, false)
    life.command('进食', k)
    let n = 0
    for (; life.q.task && n < 120 * HZ; n++) k.tick({})
    const { wins, bowl, message } = life.q
    assert.ok(wins.进食 === 1 && bowl.left === 0 && bowl.cool > 174, '第一顿没有吃完 ' + message)
    life.command('自主', k)
    this.bowl = new BowlWatch(bowl)
    this.steps = { near: 0, swim: 0, lawn: 0 }
    this.from = -1
    const { ratio, min } = k.s.volume()
    this.ratio = ratio
    this.figures = {
      approach: n / HZ,
      depart: null,
      grass: null,
      bridge: 0,
      meals: 0,
      finds: 0,
      fruit: 0,
      volume: { low: ratio, high: ratio, cell: min, change: 0 }
    }
  }
  // False once something is really broken. The run then stops with its record.
  look(i, row, ended) {
    const { k, bowl, steps, figures: f } = this,
      { d, s } = k
    bowl.look(k.environment.life.q.bowl, i, row, ended)
    if (ended?.state === done) {
      if (ended.id === '进食') f.meals++
      if (ended.id === '探物') f.finds++
      // Some are only sniffed at and left for later.
      if (ended.id === '探物' && ended.act === '进食') f.fruit++
    }
    if (gap(d, dish) < home) steps.near++
    else f.depart ??= i / HZ
    if (d.id === '游泳') steps.swim++
    if (d.z >= bridgeZ + length + 1.2) {
      steps.lawn++
      f.grass ??= i / HZ
    }
    // Over the middle of the deck and off at the other end, not under it.
    if (Math.abs(d.z - bridgeZ) < 1 && Math.abs(deckHeight(d.x, d.z, d.basis) - d.basis) < 0.33)
      this.top = true
    const side = d.z >= bridgeZ + length ? 1 : d.z <= bridgeZ - length ? -1 : 0
    if (side) {
      if (this.top && side !== this.from) f.bridge++
      this.from = side
      this.top = false
    }
    const { ratio, min, flipped } = s.volume(),
      v = f.volume
    v.low = Math.min(v.low, ratio)
    v.high = Math.max(v.high, ratio)
    v.cell = Math.min(v.cell, min)
    v.change = Math.max(v.change, Math.abs(ratio - this.ratio))
    this.ratio = ratio
    if (flipped || s.failed || !Number.isFinite(ratio + min))
      bowl.faults.push([i, '软体翻转或失效 ' + flipped])
    return !bowl.faults.length
  }
  report() {
    const { waits, visits, bites, faults } = this.bowl,
      seconds = Object.entries(this.steps).map(([key, n]) => [key, +(n / HZ).toFixed(2)])
    return { ...this.figures, ...Object.fromEntries(seconds), bites, waits, visits, faults }
  }
}
