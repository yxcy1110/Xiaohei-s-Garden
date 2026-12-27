import { fileURLToPath } from 'node:url'
import fs from 'node:fs'
import { lib } from '#tests/support/traverse.mjs'
import { Driver } from '#game/movement/driver.mjs'
import { stage } from '#tests/support/geometry.mjs'
import { locales, stones, dist, bridgeX, bridgeZ, water, height } from '#game/world/terrain/terrain.mjs'
const solid = stage()
const driver = new Driver(lib, solid)
const F = v => +v.toFixed(3)
export function follow(from, goal, fast = true) {
  driver.reset(from)
  const tick = performance.now()
  const route = driver.point(goal.x, goal.z, fast, goal.y)
  const ms = performance.now() - tick
  let steps = 0,
    extra = 78,
    seq = [],
    prev = null,
    maxDrop = 0,
    attempts = 0,
    path = route?.path.map(q => [F(q.x), F(q.z), q.hop ? '跳' : '走'])
  while ((driver.destination || extra-- > 0) && steps < 120 * 95) {
    let state = driver.step({})
    steps++
    const i = driver.destination?.i,
      r = driver.destination?.retry || 0
    attempts = Math.max(attempts, r)
    if (!prev || state.id !== prev.id || seq.at(-1).i !== i) {
      seq.push({ id: state.id, i, t: steps, x: F(state.x), z: F(state.z), a: F(state.yaw) })
    }
    if (prev) maxDrop = Math.max(maxDrop, prev.y - state.y)
    prev = state
  }
  const lateral = dist(goal.x - driver.x, goal.z - driver.z)
  const expected = Math.max(water - 0.849, height(goal.x, goal.z, goal.y))
  const at = height(driver.x, driver.z, driver.basis)
  const err = Math.hypot(lateral, Math.max(0, Math.abs(Math.max(water - 0.849, at) - expected) - 0.22))
  return {
    steps,
    level: F(at),
    ms: F(ms),
    path,
    seq,
    maxDrop: F(maxDrop),
    attempts,
    err: F(err),
    end: [F(driver.x), F(driver.z)]
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const results = []
  const x = bridgeX,
    z = bridgeZ
  const cases = process.argv.includes('--arch')
    ? [
        { name: '桥洞', x, z, y: -0.19, yaw: 1.57 },
        { name: '桥面', x, z, yaw: 0.12 },
        { name: '西水口', x: x - 6, z, yaw: 1.57 },
        { name: '东水口', x: x + 7, z, yaw: -1.57 }
      ]
    : process.argv.includes('--rocks')
      ? [
          locales[0],
          locales[1],
          ...stones.map(([x, z], i) => ({ name: '枫岸石' + (i + 1), x, z, yaw: -0.29 }))
        ]
      : locales
  for (const [i, from] of cases.entries()) {
    for (const [j, goal] of cases.entries()) {
      if (i === j || (process.argv.includes('--own') && j !== (i + 1) % locales.length)) continue
      for (const fast of process.argv.includes('--both') ? [true, false] : [true]) {
        const q = follow(from, goal, fast)
        const pass = q.err < 0.35
        if (!pass || process.argv.includes('--own'))
          console.log(
            from.name,
            goal.name,
            fast ? '跑' : '走',
            q.err,
            q.attempts,
            q.steps,
            q.end,
            q.path?.length,
            q.seq
              .map(v => v.id + (v.i ?? ''))
              .join('/')
              .slice(-124)
          )
        if (process.argv.includes('--path') && !pass) console.log(q.path, q.seq.slice(-5))
        results.push({ from: from.name, to: goal.name, fast, pass, ...q })
      }
    }
  }
  if (process.argv.includes('--json'))
    fs.writeFileSync(process.argv[process.argv.indexOf('--json') + 1], JSON.stringify(results))
  console.log(
    '到达',
    results.filter(q => q.pass).length,
    '/',
    results.length,
    '最久',
    Math.max(...results.map(q => q.steps)) / 120,
    's',
    '路径计算',
    Math.max(...results.map(q => q.ms)),
    'ms'
  )
  if (results.some(q => !q.pass)) process.exitCode = 1
}
