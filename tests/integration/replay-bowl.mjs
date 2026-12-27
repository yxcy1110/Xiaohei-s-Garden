// A film ends or is taken over while its kitten eats or carries something, or the
// visitor's own kitten did when the film began. The dish at home is as it was
// left, no meal goes on by itself, and nothing hangs in the air.
// Pass names to run only those.
import assert from 'node:assert/strict'
import { runCases } from '#tests/support/cases.mjs'
import { bareBowl } from '#game/life/bowl.mjs'
import { locales } from '#game/world/terrain/terrain.mjs'
import { prove } from '#tests/support/replay-garden.mjs'
import { bare, full, half, near, older, visitor } from '#tests/support/bowl-visit.mjs'

const bowls = [full, half, bare]
// What the clip shows at each moment, and how long until its next bite is over.
const moments = {
  走过去: [t => t === null, 170],
  下嘴前: [t => t > 15 && t < 25, 90],
  两口之间: [t => t > 25 && t < 48, 100],
  两口之后: [t => t > 48 && t < 70, 60]
}
// Stops a film in the middle of a meal and looks what becomes of the own dish.
function leave(g, label, when, run, steps, here, takeOver) {
  const { life, k } = g,
    [shows, after] = moments[when]
  label = [label, when, '自己', here.left, takeOver ? '接管' : '停下'].join(' ')
  g.put(here)
  g.watch(run, steps, takeOver, () => {
    assert.ok(g.dining(), label + '：录像里应当正去吃饭')
    assert.ok(shows(k.st.id === '进食' ? k.st.t : null), label + '：时刻不对 ' + k.st.id + k.st.t)
  })
  g.mine(here, label)
  assert.ok(!g.dining() && k.d.id !== '进食', label)
  const { hunger } = life.q.needs,
    { 进食: wins } = life.q.wins
  g.step(after)
  assert.equal(life.q.bowl.left, here.left, label + '：之后')
  assert.ok(life.q.needs.hunger >= hunger && life.q.wins.进食 === wins, label + '：没有白得的饱腹')
}
const settle = g => {
  g.k.reset(near)
  g.step(10)
}

// What the dish was like while it was recorded. `prove` compares every bit of
// the replays with that.
const yard = 5,
  options = { idle: 60, at: locales[yard] }
const note = (list, at) => at.map(t => [t, g => list.push({ ...g.life.q.bowl, seen: g.life.q.helping })])

const scenes = {
  // With the soft body: recorded, played on, dragged about, and in another page.
  async 两口之间开始录() {
    const rows = []
    const r = await prove('两口之间', {
      options,
      setup(g) {
        g.life.q.needs.hunger = 0.7
        g.step(20)
        g.life.command('进食', g.k)
        g.until('第一口', q => q.bowl.left === 0.5)
        g.step(4)
      },
      during: note(rows, [1, 200]),
      steps: 300,
      every: 100
    })
    assert.equal(rows[0].left, 0.5)
    assert.deepEqual([rows[1].left, rows[1].seen], [0, 0], '第二口只吃一次')
    assert.equal(r.run.start.life.bowl.left, 0.5)
    assert.equal(r.seen.at(-1).says, '舔干净了小碗')
  },
  // Called while it is empty, off to another place, and called again when full.
  async 空碗到添满() {
    const rows = []
    const r = await prove('空碗到添满', {
      options,
      setup(g) {
        g.step(20)
        // tests/unit/bowl.test.mjs walks through all three minutes. This starts
        // near the end of them.
        g.life.q.bowl = { left: 0, cool: 1.5 }
        g.life.q.helping = 0
      },
      during: [
        [40, g => g.life.command('进食', g.k)],
        ...note(rows, [90]),
        [
          120,
          g => {
            g.k.event('go', yard)
            g.k.reset(yard)
          }
        ],
        ...note(rows, [121, 500, 904]),
        [905, g => g.life.command('进食', g.k)]
      ],
      // Up to a sample that shows what the second call led to.
      steps: 1000,
      every: 100
    })
    const [called, moved, filling, last] = rows
    assert.equal(r.seen.find(f => f.tick === 100).says, bareBowl)
    // In the new place it finds itself something to do, but not a meal.
    assert.ok(r.seen.every(f => f.tick >= 905 || !f.task.startsWith('进食')))
    assert.equal(called.left, 0)
    assert.ok(moved.left === 0 && moved.cool > 0.4 && moved.cool < called.cool, '换地点不添饭')
    assert.ok(filling.left > 0.2 && filling.left < 0.8 && filling.cool === 0)
    assert.deepEqual(last, { left: 1, cool: 0, seen: 1 })
    assert.match(r.seen.at(-1).task, /^进食/)
    assert.equal(r.run.events.filter(e => e[1] === 'life' && e[2] === '进食').length, 2)
  },
  // One meal, filmed at four moments. Each film opens a few steps before its own.
  新录像吃到一半() {
    const g = visitor(),
      { life, k } = g,
      films = {}
    g.step(10)
    life.q.needs.hunger = 0.7
    g.order()
    g.step(12)
    films.走过去 = g.film(12)
    g.until('低头', () => k.st.id === '进食' && k.st.t > 19)
    films.下嘴前 = g.film(12)
    g.until('第一口', q => q.bowl.left === 0.5)
    g.step(20)
    films.两口之间 = g.film(12)
    g.until('第二口', q => q.bowl.left === 0)
    g.step(8)
    films.两口之后 = g.film(12)
    let n = 0
    for (const when of Object.keys(moments))
      for (const here of bowls)
        for (const takeOver of [false, true]) {
          leave(g, '新录像', when, films[when], 6, here, takeOver)
          n++
        }
    assert.equal(n, 24)
  },
  // Without a scene in it the file is played from its first step.
  旧记录吃到一半() {
    const g = visitor(),
      { life, k } = g,
      at = {}
    settle(g)
    life.q.needs.hunger = 0.7
    const run = older(
      g.film(
        q => {
          const t = g.tape.t
          if (t === 12) at.走过去 = t
          if (k.st.id === '进食' && k.st.t > 19) at.下嘴前 ??= t
          if (q.bowl.left === 0.5) at.两口之间 ??= t + 24
          if (q.bowl.left === 0) at.两口之后 ??= t + 12
          return !q.task
        },
        () => g.order()
      )
    )
    let n = 0
    for (const when of Object.keys(moments))
      for (const here of bowls) leave(g, '旧记录', when, run, at[when], here, n++ % 2 === 0)
    assert.equal(n, 12)
    // The own dish decides what a call gets, straight after taking over.
    g.order()
    assert.equal(life.q.message, bareBowl)
    g.put(half)
    g.watch(run, at.两口之间, true)
    g.order()
    const seen = []
    g.until('吃完剩饭', q => {
      if (q.bowl.left !== (seen.at(-1) ?? 0.5)) seen.push(q.bowl.left)
      return !q.task
    })
    assert.deepEqual(seen, [0.25, 0])
  },
  自己吃到一半() {
    const g = visitor(),
      { life, tape } = g
    g.step(10)
    const run = g.film(16)
    const begin = () => {
      g.put(full)
      g.order()
      g.until('第一口', q => q.bowl.left === 0.5)
      // The food on screen takes a moment to sink.
      g.step(40)
      return { ...life.q.bowl }
    }
    for (const takeOver of [false, true]) {
      const here = begin()
      g.watch(run, 8, takeOver)
      g.mine(here, takeOver ? '接管' : '停下')
      assert.ok(!g.dining())
    }
    // An example gives everything back, this meal as well. Taken over, only what
    // was left of it.
    for (const takeOver of [false, true]) {
      const here = begin()
      tape.preview(0)
      assert.equal(life.q.seed, null)
      g.step(9)
      tape.stop(false, takeOver)
      g.mine(here, takeOver ? '接管示范' : '退出示范')
      assert.equal(g.dining(), !takeOver)
      g.step(takeOver ? 100 : 300)
      assert.equal(life.q.bowl.left, takeOver ? 0.5 : 0)
    }
  },
  自己衔着球() {
    const g = visitor(),
      { life, tape } = g
    g.step(10)
    const run = g.film(16)
    for (const takeOver of [false, true]) {
      g.put(half)
      carry(g)
      const here = { ...life.q.bowl }
      g.watch(run, 8, takeOver)
      g.mine(here, '自己衔着球')
      calm(g, '自己衔着球 ' + takeOver)
    }
    // Out of an example it still has the ball, in the same game.
    g.put(half)
    carry(g)
    const here = { ...life.q.bowl },
      { x, y, z } = life.q.toy
    tape.preview(0)
    g.step(9)
    tape.stop(false)
    g.mine(here, '退出示范')
    assert.ok(life.q.toy.carried && life.q.task.id === '衔回')
    assert.deepEqual([life.q.toy.x, life.q.toy.y, life.q.toy.z], [x, y, z])
    const wins = life.q.wins.衔回 || 0
    g.until('放下球', q => (q.wins.衔回 || 0) > wins, 2400)
  },
  录像衔着球() {
    const g = visitor(),
      { life } = g
    settle(g)
    let from = 0
    const whole = older(
      g.film(
        q => {
          if (q.toy?.carried) from ||= g.tape.t
          return from && g.tape.t >= from + 20
        },
        () => {
          life.q.needs.play = 1
          life.command('衔回', g.k)
        }
      )
    )
    const late = g.film(12)
    for (const [name, run, steps] of [
      ['新录像', late, 6],
      ['旧记录', whole, from + 10]
    ])
      for (const takeOver of [false, true]) {
        const label = [name, '衔着球', takeOver ? '接管' : '停下'].join(' ')
        g.put(half)
        g.watch(run, steps, takeOver, () => assert.ok(life.q.toy?.carried, label + '：录像里应当衔着'))
        g.mine(half, label)
        calm(g, label)
      }
  },
  自己的鱼干剩一半() {
    const g = visitor(),
      { life, tape } = g
    g.step(10)
    const run = g.film(16)
    for (const way of ['停下', '接管', '退出示范']) {
      g.put(bare)
      g.offer('鱼干', g.near(1.9, 0.3))
      const eaten = q => q.gifts.find(v => v.kind === '鱼干' && v.left === 0.5)
      g.until('咬了一口鱼干', eaten)
      g.step(6)
      const here = { ...life.q.bowl }
      if (way === '退出示范') {
        tape.preview(0)
        g.step(9)
        tape.stop(false)
        assert.ok(eaten(life.q) && life.q.task?.gift != null, '半条鱼干和这一口都还在')
      } else g.watch(run, 8, way === '接管')
      g.mine(here, way)
      // The fish has nothing to do with the dish, and nothing is held for ever.
      g.until(way + '后空下来', q => !q.task, 2400)
      assert.equal(life.q.bowl.left, 0)
      assert.ok(life.q.gifts.every(v => !v.held && !v.taken))
    }
  }
}
function carry(g) {
  const { life, k } = g
  life.q.needs.play = 1
  assert.equal(life.command('衔回', k), true)
  g.until('叼住', q => q.toy?.carried, 2400)
  g.step(12)
}
// Whatever is in the mouth belongs to a game that is on, and a call to eat works
// as on any other day.
function calm(g, label) {
  const { life, k } = g,
    { q } = life
  if (q.toy?.carried) assert.equal(q.task?.id, '衔回', label + '：嘴里的球总有一局在玩')
  for (const v of q.gifts) assert.ok(!v.held && !v.taken, label)
  g.order()
  assert.ok(!q.toy?.carried, label)
  g.until('照常吃到自己的饭', s => s.bowl.left === 0.25, 2400)
  life.command('停下', k)
  g.step(20)
}

await runCases(scenes)
