// The play field loads the actual obstacle list. Walk its 12 starting points
// in Node with the same driver, weather, friend and butterflies. Full XPBD,
// queued poses, UI and serialized review are checked separately in Chromium.
import assert from 'node:assert/strict'
import { HZ } from '#core/time.mjs'
import { Driver } from '#game/movement/driver.mjs'
import { Environment } from '#game/world/environment.mjs'
import { advance } from '#game/world/fauna/butterfly-flight.mjs'
import { stepBuddy } from '#game/world/fauna/buddy.mjs'
import { requests } from '#game/life/needs.mjs'
import { gap } from '#game/life/targets.mjs'
import { locales } from '#game/world/terrain/terrain.mjs'
import { gameLibrary } from '#tools/build/content.mjs'

// A kitten that sits down for the view may be climbed by its friend. Without a
// skin the patch between the ears is one point over the support, in neutral pose.
const skull = {
  K: { regions: { head: [0] } },
  controlInfo: [{ x: 0, y: 2.42, z: 0.09 }],
  cPose: [0, 2.42, 0.09]
}
export function dailyScene(solid, loc = 0) {
  const d = new Driver(gameLibrary(), solid)
  const environment = new Environment(),
    life = environment.life
  const k = {
    d,
    environment,
    s: { body: {}, rig: skull },
    g: {
      o: {},
      toWorld(p) {
        const { x, y, z, yaw } = this.o,
          u = Math.sin(yaw),
          v = Math.cos(yaw)
        return p.set(x + v * p.x + u * p.z, y + p.y, z - u * p.x + v * p.z)
      }
    },
    crossTo(p) {
      d.x = p.x
      d.z = p.z
      d.basis = p.y
    }
  }
  const step = () => {
    d.sights = environment.sights
    life.step(k, {})
    const st = d.step({})
    life.present(k, st)
    k.g.o = st
    const { air, buddy, butterflies } = environment
    stepBuddy(buddy, k, st)
    air.update()
    if (st.tick % 2 === 0) advance(butterflies, air, { x: d.x, z: d.z, y: d.basis, speed: d.speed })
  }
  const reset = (where = loc) => {
    d.time = d.total = 0
    d.reset(where)
    life.reset()
    environment.air.reset({})
    environment.reset()
  }
  reset()
  return { step, d, k, environment, life, reset }
}

export function dailyRoutes(solid) {
  const { step, d, k, environment, life, reset } = dailyScene(solid)
  const rows = []
  for (const id of requests) {
    for (const loc of locales) {
      const label = loc.name + ' · ' + id
      reset(loc)
      for (let i = 0; i < 85; i++) step()
      life.command(id, k)
      const q = life.q
      let t = 0,
        moved = false,
        markers = 0
      const poses = new Set()
      let carried = false,
        contact = null
      for (; q.task && t < 57 * HZ; t++) {
        const a = q.task
        moved ||= !!a.relocating
        carried ||= !!q.toy?.carried
        poses.add(d.id)
        markers = Math.max(markers, a.marker || 0)
        if (a.id === '穿梭' && a.frame > 0 && contact == null) {
          contact = Infinity
          for (const p of [a.home, a.target])
            for (const [x, z, r] of solid) {
              contact = Math.min(contact, Math.hypot(x - p.x, z - p.z) - r)
            }
          assert.ok(contact >= 1.895 && gap(a.home, a.target) > 3.79, label + ' 门圈侵入' + contact)
        }
        if (a.id === '玩伴' && a.marker && a.stage === '动作' && d.id === '拨球' && contact == null) {
          contact = gap(d, environment.buddy)
          assert.ok(Math.abs(contact - 1.163) < 0.06, label + ' ' + contact)
        }
        step()
      }
      assert.equal(q.wins[id], 1, label + ' ' + (q.message || q.task?.stage))
      assert.ok(d.id === '站立' || id === '追蝶' || id === '散步', label + ' ' + d.id)
      if (id === '喝水') assert.equal(markers, 6, label)
      if (id === '进食') assert.ok(q.helping < 0.24, label)
      if (id === '衔回') assert.ok(carried && poses.has('放球') && !q.toy.carried, label)
      if (id === '传球') assert.ok(q.toy.pass && q.toy.hit === 3, label)
      if (id === '穿梭' || id === '逗猫' || id === '玩伴') assert.equal(markers, 1, label)
      if (id === '玩伴') assert.ok(contact, label)
      rows.push({ start: loc.name, id, ticks: t, moved, contact })
    }
  }
  return rows
}
