// Held keys along the parapets, down the middle and on grass. The first case
// is the first run and jump of the visit. It is repeated at the very end, so
// a one-off hitch can be told from one that comes with every jump.
import assert from 'node:assert/strict'
import { curb, railX } from '#game/movement/collision.mjs'
import { bridgeX, bridgeZ, length } from '#game/world/terrain/terrain.mjs'
import { mark, pathCalls, place, takeLead, until } from './lead.mjs'
import { distribution } from './report.mjs'

// The furthest the kitten gets from the middle before it leans on the stone.
const lane = railX - curb,
  beside = lane - 0.025
// One unit is 16 cm. Jumps and the release of the keys are in ticks after the
// first key. Every heading but the straight ones presses towards the parapet.
const northWest = {
  name: '西北贴栏',
  side: '贴栏',
  x: bridgeX - beside,
  z: bridgeZ,
  yaw: Math.atan2(-0.16, -1),
  jumps: [46],
  stop: 210
}
const cases = [
  northWest,
  { ...northWest, name: '东南贴栏', x: bridgeX + beside, yaw: Math.atan2(0.12, 1) },
  { ...northWest, name: '桥心', side: '桥心', x: bridgeX, yaw: Math.PI },
  { ...northWest, name: '贴栏只跑', jumps: [] },
  // From the southern foot over the crown. Three bounds do not fit on the
  // deck when they start in the middle.
  { ...northWest, name: '贴栏连跳', z: bridgeZ + 8, jumps: [12, 141, 274], stop: 350 },
  { ...northWest, name: '草地对照', side: '草地', x: 6, z: 22, yaw: 0 },
  { ...northWest, name: '再次西北贴栏' }
]

// Runs in the page. One short row per frame, taken outside the game callback.
function follow(name) {
  const { kit } = meadow,
    samples = (window.railSamples = [])
  const sample = () => {
    if (window.railSamples !== samples) return
    const { tick, id, t, x, z, air } = kit.st
    samples.push([tick, id, t, x, z, air, kit.s.body.h])
    requestAnimationFrame(sample)
  }
  window.frameProbe.mark(name)
  requestAnimationFrame(sample)
  return kit.st.tick
}

export async function rail(p, _seconds, trace) {
  await takeLead(p, trace)
  for (const { name, side, x, z, yaw, jumps, stop } of cases) {
    await mark(p, '准备 ' + name)
    await place(p, { x, z, yaw }, { yaw: yaw + Math.PI, angle: 0.2, zoom: 13 })
    const start = await p.evaluate(follow, name)
    try {
      await p.keyboard.down('ShiftLeft')
      await p.keyboard.down('KeyW')
      for (const n of jumps) {
        await until(p, start + n)
        await p.keyboard.press('Space')
      }
      await until(p, start + stop)
    } finally {
      await p.keyboard.up('KeyW')
      await p.keyboard.up('ShiftLeft')
    }
    // Keep the braking steps and the last landing in the sample.
    await p.waitForFunction(n => meadow.kit.st.tick >= n && meadow.kit.st.id === '站立', start + stop + 24)
    await p.evaluate(
      run => {
        const { s } = meadow.kit
        Object.assign(run, { samples: window.railSamples, failed: s.failed, physics: s.enabled })
        window.railSamples = null
        window.frameProbe.events.push(['跑跳', performance.now(), run])
      },
      { name, side, expected: jumps.length }
    )
  }
}

// A jump that is asked for on landing starts without another gait between, so
// a clip time running backwards also begins a new one. down is the first tick
// back on the ground after the full height, end the one that leaves the clip.
export function leaps(samples) {
  const list = []
  let jump = null,
    last = 0
  for (const [tick, id, t, x, z, air, h] of samples) {
    if (jump && (id !== '跳跃' || t < last)) {
      jump.end = tick
      jump = null
    }
    if (id !== '跳跃') continue
    if (!jump) list.push((jump = { from: tick, air: 0, rise: 0, down: null, end: null }))
    jump.air = Math.max(jump.air, air)
    jump.rise = Math.max(jump.rise, h)
    if (!jump.down && jump.air > 0.99 && !air) jump.down = { tick, x, z }
    last = t
  }
  return list
}

const onDeck = z => Math.abs(z - bridgeZ) < length

function read(data) {
  const calls = pathCalls(data)
  return data.events
    .filter(([id]) => id === '跑跳')
    .map(([, , { name, side, expected, samples, failed, physics }]) => {
      const rows = data.rows.filter(r => r.phase === name),
        gaps = samples.filter(([, , , , z]) => onDeck(z)).map(([, , , x]) => lane - Math.abs(x - bridgeX))
      let distance = 0
      for (let i = 1; i < samples.length; i++)
        distance += Math.hypot(samples[i][3] - samples[i - 1][3], samples[i][4] - samples[i - 1][4])
      return {
        phase: name,
        side,
        expected,
        jumps: leaps(samples),
        gallop: samples.some(([, id]) => id === '疾跑'),
        distance,
        gap: gaps.length && side !== '草地' ? [Math.min(...gaps), Math.max(...gaps)] : null,
        steps: rows.reduce((n, r) => n + r.steps, 0),
        burst: Math.max(0, ...rows.map(r => r.steps)),
        flight: distribution(rows.filter(r => r.action === '跳跃').map(r => r.interval)),
        paths: calls?.filter(c => c.phase === name) ?? null,
        failed,
        physics
      }
    })
}

function show(detail) {
  return detail.map(r => ({
    阶段: r.phase,
    跑动米: +(r.distance * 0.16).toFixed(2),
    跳跃: r.jumps.filter(j => j.down && j.end).length + '/' + r.expected,
    离栏最远厘米: r.gap && +(r.gap[1] * 16).toFixed(1),
    步数: r.steps,
    单帧最多步: r.burst,
    跳跃段P95: r.flight?.p95,
    跳跃段最长: r.flight?.worst,
    寻路次数: r.paths?.length
  }))
}

function check(detail) {
  assert.equal(detail.length, cases.length, '跑跳路线没有走完')
  for (const { phase, side, expected, jumps, gallop, distance, gap, steps, flight, ...r } of detail) {
    assert.ok(r.physics && !r.failed, phase + '求解失败')
    // Every case covers over ten units. Leaning on a post or running on the
    // spot stays far below six.
    assert.ok(steps > 0 && gallop && distance > 6, phase + '没有真正跑起来')
    assert.equal(jumps.length, expected, phase + '的跳跃次数不对')
    if (expected) assert.ok(flight, phase + '没有跳跃帧')
    for (const { air, rise, down, end } of jumps) {
      assert.ok(air > 0.99 && rise > 1, phase + '没有腾空')
      assert.ok(down && end, phase + '没有落地')
      if (side !== '草地') assert.ok(onDeck(down.z), phase + '落在桥外')
    }
    if (side === '贴栏') assert.ok(gap?.[1] < 0.05, phase + '离开了桥栏')
    if (side === '桥心') assert.ok(gap?.[0] > 1, phase + '偏到了桥栏边')
  }
}

export const railReview = { read, show, check }
