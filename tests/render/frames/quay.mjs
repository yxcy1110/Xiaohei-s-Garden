// Click the landing stage from the overview, three times from the same spot.
// A reset keeps the lattice of the path finder. Only the first click can find
// it cold, and the kitten's own opening walk may already have built a part.
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { height, locales, start } from '#game/world/terrain/terrain.mjs'
import { frameAfter, mark, pathCalls, place, takeLead } from './lead.mjs'

const { x, z } = locales.find(q => q.id === 'bend')
const target = { x, y: height(x, z), z },
  names = ['首次点选', '再次点选', '三次点选']

// Runs in the page, before the measured phase and after its click returned.
function lattice() {
  const { d } = meadow.kit,
    cells = d.trail.cells.filter(c => c !== undefined)
  return {
    at: [d.x, d.z],
    cells: cells.length,
    expanded: cells.filter(c => c?.flat).length,
    links: !!d.trail.hops
  }
}

export async function quay(p, _seconds, trace) {
  await takeLead(p, trace)
  await mark(p, '切到全景')
  await p.keyboard.press('o')
  await p.waitForFunction(() => !meadow.finder.ride && meadow.rig.zoom >= 140)
  await p.evaluate(() => {
    let from = 0
    addEventListener('pointerup', () => (from = performance.now()), true)
    addEventListener('pointerup', e =>
      window.frameProbe.events.push(['松开', from, performance.now() - from, e.isTrusted])
    )
  })
  await mark(p, '准备 ' + names[0])
  for (const [i, name] of names.entries()) {
    await place(p, start)
    const spot = await p.evaluate(({ x, y, z }) => {
      const { camera, unit } = meadow,
        v = camera.position.clone().set(x, y, z).multiplyScalar(unit).project(camera)
      const px = ((v.x + 1) * innerWidth) / 2,
        py = ((1 - v.y) * innerHeight) / 2
      return { px, py, over: document.elementFromPoint(px, py)?.tagName }
    }, target)
    assert.equal(spot.over, 'CANVAS', '船埠被界面挡住')
    await p.mouse.move(spot.px, spot.py)
    // Let the hover pass. Any sooner a second click would count as a double
    // one and turn the walk into a run.
    await wait(400)
    const before = await p.evaluate(lattice)
    await mark(p, name)
    await p.mouse.click(spot.px, spot.py, { delay: 44 })
    const path = await p.evaluate(() =>
      meadow.kit.d.destination?.path.map(({ x, y, z, hop }) => [x, y, z, !!hop])
    )
    assert.ok(path, name + '没有得到路线')
    await p.waitForFunction(([x, z]) => Math.hypot(meadow.kit.st.x - x, meadow.kit.st.z - z) > 0.3, before.at)
    await wait(400)
    // Counting the cells takes a moment. Keep it out of the measured frames.
    await mark(p, names[i + 1] ? '准备 ' + names[i + 1] : '结束')
    const after = await p.evaluate(lattice)
    await p.evaluate(click => window.frameProbe.events.push(['点选', performance.now(), click]), {
      name,
      before,
      after,
      path
    })
  }
}

// The largest distance between matching waypoints. null when the two routes
// differ in their number or in where they jump.
export function deviation(a, b) {
  if (a.length !== b.length || a.some((q, i) => q[3] !== b[i][3])) return null
  return Math.max(0, ...a.map((q, i) => Math.hypot(q[0] - b[i][0], q[1] - b[i][1], q[2] - b[i][2])))
}

function read(data) {
  const calls = pathCalls(data),
    lifts = data.events.filter(([id]) => id === '松开'),
    clicks = data.events.filter(([id]) => id === '点选').map(([, , click]) => click)
  return clicks.map(({ name, before, after, path }) => {
    const paths = calls?.filter(c => c.phase === name) ?? null,
      lift = lifts.find(([, at]) => frameAfter(data.rows, at)?.phase === name),
      row = lift && frameAfter(data.rows, lift[1]),
      first = clicks[0]
    let from = before.at,
      length = 0
    for (const [x, , z] of path) {
      length += Math.hypot(x - from[0], z - from[1])
      from = [x, z]
    }
    return {
      phase: name,
      trusted: !!lift?.[3],
      cells: before.cells,
      expanded: before.expanded,
      links: before.links,
      newCells: after.cells - before.cells,
      newExpanded: after.expanded - before.expanded,
      handler: lift?.[2] ?? null,
      interval: row?.interval ?? null,
      main: row?.main ?? null,
      steps: row?.steps ?? null,
      paths,
      points: path.length,
      length,
      // Compare the two ends first. With another start or goal, another route
      // says nothing about the lattice.
      drift: Math.hypot(before.at[0] - first.before.at[0], before.at[1] - first.before.at[1]),
      shift: deviation(path.slice(-1), first.path.slice(-1)),
      deviation: deviation(path, first.path),
      miss: path.length ? Math.hypot(from[0] - target.x, from[1] - target.z) : null
    }
  })
}

const round = v => (v == null ? v : +v.toFixed(2))

function show(detail) {
  return detail.map(r => ({
    阶段: r.phase,
    点前已查格: r.cells,
    点前已展开: r.expanded,
    新查格: r.newCells,
    新展开: r.newExpanded,
    松手处理: round(r.handler),
    寻路: round(r.paths?.[0]?.ms),
    该帧间隔: round(r.interval),
    该帧步数: r.steps,
    路点: r.points,
    路程米: round(r.length * 0.16),
    落点差: round(r.shift),
    路线差: r.deviation === null ? '路点不同' : round(r.deviation)
  }))
}

function check(detail, trace) {
  assert.equal(detail.length, names.length, '点选路线没有走完')
  for (const r of detail) {
    assert.ok(r.trusted, r.phase + '没有收到真实点击')
    // A thousandth of a unit is less than a fifth of a millimetre.
    assert.ok(r.drift < 0.001, r.phase + '没有回到同一个起点')
    assert.ok(r.points > 1 && r.miss < 0.5, r.phase + '的路线没有通到船埠')
    // The clicks differ only in what the lattice already knows when they all
    // ask for the same way. A few centimetres are the lens at rest.
    assert.ok(r.shift < 0.1, r.phase + '点到了另一个落点')
    if (trace) assert.equal(r.paths?.length, 1, r.phase + '的寻路次数不对')
  }
}

export const quayReview = { read, show, check }
