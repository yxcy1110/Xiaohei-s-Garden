// Reproducible directional input at the fixed simulation rate.
// Grounded slip uses rendered contacts (same bands as routes.mjs).
import { stagePoint } from '#game/world/terrain/units.mjs'
import { lib } from './traverse.mjs'
import { wrap, rad } from '#core/math.mjs'
import { DT as dt } from '#core/time.mjs'
import { Driver } from '#game/movement/driver.mjs'
import { stones } from '#game/world/terrain/land.mjs'
const flat = { x: 6, z: -43, yaw: Math.PI }
const input = (time, deg, run = 0, action) => [time, Math.sin(deg * rad), Math.cos(deg * rad), run, action]
const slab = (i, a) => ({ x: stones[i][0], z: stones[i][1], yaw: a * rad })
const cycle = (n, fn) => Array.from({ length: n }, (_, i) => fn(i))
export const tests = {
  枫岸斜跳: [slab(0, 90), input(0.62, 90, 1), input(0.747, 102, 1), [0.92]],
  枫岸上石: [slab(0, 72), input(1.03, 72), [1.12]],
  枫岸接力: [slab(0, 73), input(1.05, 73), input(0.989, 94), [1.02]],
  枫岸下跳: [slab(1, 194), input(1.22, 194, 1), [0.78]],
  枫岸走下: [slab(1, 179), input(1.75, 179), [0.65]],
  枫岸回头: [slab(2, 217), input(0.39, 217), input(1.183, 358), [0.81]],
  山脊跑坡: [
    { x: -41, z: 63, yaw: -1.73 },
    input(1.38, -81, -1),
    input(1.41, -102),
    input(2.28, -80, 1),
    input(1.29, -20),
    input(2.11, 80, 1),
    [0.68]
  ],
  上坡起跳: [
    { x: -53, z: 48.2, yaw: 0.09 },
    input(1.48, -13),
    input(0.74, 8, 1),
    input(1.16, 27, 1, '跳跃'),
    input(1.04, -72),
    [0.61]
  ],
  下坡起跳: [
    { x: -74.6, z: 62, yaw: -2.8 },
    input(1.63, -160, 1),
    input(1.24, 173, 1, '跳跃'),
    input(1.46, 138, 1),
    input(1.02, 110),
    [0.73]
  ],
  菜圃转角: [
    { x: -20, z: -44, yaw: 2.39 },
    input(1.47, 147),
    input(1.38, 100, 1),
    input(0.62, 60, 1),
    input(0.69, 157),
    input(0.93, 57, -1),
    [0.7]
  ],
  混合步速: [
    { x: -23, z: 63.4, yaw: -1.5 },
    input(1.35, -90, -1),
    input(1.16, -89),
    input(1.76, -90, 1),
    input(1.35, -94),
    input(1.16, -90, -1),
    [0.76]
  ],
  急停反打: [
    { x: 14, z: 59, yaw: 1.51 },
    input(0.648, 79, 1),
    input(0.405, -99, 1),
    input(0.391, 97, 1),
    input(0.391, -106, 1),
    input(0.958, 32, 1),
    input(1.3, 162),
    [0.66]
  ],
  池岸跑跳: [
    { x: -45, z: 41.26, yaw: Math.PI },
    input(0.67, 180),
    input(0.75, 183, 1),
    input(1.38, 174, 1, '跳跃'),
    input(2.9, 180, 1),
    input(1.38, 31),
    [0.51]
  ],
  纵游上岸: [
    { x: -48, z: 22.75, yaw: 0.12 },
    input(2.69, 1, 1),
    input(1.11, -5, 1, '跳跃'),
    input(0.92, -18, 1),
    input(1.03, -42),
    [0.69]
  ],
  穿塘: [{ x: 0, z: 32.9, yaw: Math.PI }, input(8.8, 180), [0.52]],
  急游: [
    { x: -21, z: 0.026, yaw: 1.84 },
    input(1.04, 97, 1),
    input(0.86, 45, 1, '跳跃'),
    input(1.07, -42),
    input(1.33, -130),
    [0.9]
  ],
  入塘折返: [
    { x: 34.7, z: 9.2, yaw: Math.PI },
    input(1.36, 0, 1),
    input(0.92, -63),
    input(0.58, 134, 1),
    input(2.47, 180, 1),
    [0.8]
  ],
  跃水: [
    { x: -56.53, z: 37.48, yaw: Math.PI },
    input(0.58, 180, 1),
    input(1.48, 171, 1, '跳跃'),
    input(0.96, 132),
    [0.96]
  ],
  连续直角: [flat, ...[180, 90, 180, -90, 0, 90, 0, -90, 180].map(a => input(0.63, a)), [0.7]],
  连续反向: [flat, input(0.51, 180, 1), ...[0, 180, 0, 180, 0].map(a => input(0.72, a, 1)), [0.7]],
  变速蛇行: [
    flat,
    ...cycle(30, i => input(0.175, 180 + 56 * Math.sin(i * 0.63), i > 5 && i < 21 ? 1 : 0)),
    [0.55]
  ],
  小幅拨杆: [flat, ...cycle(16, i => input(0.16, 180 + [0, 37, 0, -37][i % 4])), [0.54]],
  原地回身: [flat, input(1.45, 0), [0.7]],
  绕圆: [flat, ...cycle(56, i => input(0.1, 180 - 8.5 * i, i < 25 ? 1 : 0)), [0.44]],
  跨步起落: [
    { x: -31, z: 68, yaw: Math.PI },
    input(0.91, 180),
    input(0.95, 180, 1),
    input(1.45, 180, 1, '跳跃'),
    input(1.18, 117),
    [0.58]
  ],
  山腰换向: [
    { x: -38, z: 59, yaw: -Math.PI / 2 },
    input(1.19, -90),
    input(0.85, -90, 1),
    input(1.51, 39),
    input(1.5, 102, 1),
    [0.49]
  ],
  上下坡: [
    { x: -40.85, z: 62.2, yaw: -Math.PI / 2 },
    input(2.04, -90),
    input(1.19, -90, 1),
    input(1.39, 90),
    input(2.46, 90, 1),
    [0.72]
  ],
  直跑越障: [
    { x: -36, z: 74, yaw: Math.PI },
    input(0.86, 180),
    input(0.81, 180, 1),
    input(1.26, 180, 1, '跳跃'),
    input(0.83, 181),
    [0.48]
  ],
  跳后刹车: [{ x: -42.2, z: 61.5, yaw: Math.PI }, input(0.72, 180, 1), input(0.29, 180, 1, '跳跃'), [1.35]],
  跳中转向: [
    { x: -13.8, z: 56, yaw: Math.PI },
    input(0.79, 180),
    input(0.33, 180, 0, '跳跃'),
    input(0.81, -123, 1),
    input(0.9, -93),
    [0.4]
  ],
  穿桥游泳: [{ x: -7, z: 4, yaw: Math.PI / 2 }, input(10.1, 90, 1), [0.56]],
  拱桥走阶: [{ x: 7.2, z: 40, yaw: Math.PI }, input(7.4, 180), [0.59]],
  拱桥疾跑: [{ x: 7.2, z: 43, yaw: Math.PI }, input(3.81, 180, 1), [0.43]],
  拱桥下坡: [{ x: 6.7, z: 7, yaw: 0 }, input(2.37, 0, 1), [0.47]],
  埠头下水: [{ x: -66.6, z: -25, yaw: 0 }, input(4.8, 0), [0.47]],
  桥身起跳: [
    { x: 7.2, z: 41.8, yaw: Math.PI },
    input(0.85, 180, 1),
    input(1.12, 180, 1, '跳跃'),
    input(1.4, 180, 1),
    [0.49]
  ],
  斜桥折返: [
    { x: 5, z: 42.4, yaw: Math.PI },
    input(1.3, 174),
    input(0.88, 178, 1),
    input(1.08, 21),
    input(0.68, -44, 1),
    input(1.4, 3),
    [0.66]
  ],
  弯桥进退: [
    { x: 7.2, z: 40.37, yaw: Math.PI },
    input(1.34, 180),
    input(0.89, 180, 1),
    input(1.77, 0),
    input(1.16, 0, 1),
    [0.67]
  ]
}
for (const q of Object.values(tests)) q[0] = stagePoint(q[0])
const F = x => +x.toFixed(5)
const peak = (ar, k) => F(Math.max(...ar.map(q => Math.abs(q[k]))))
const accel = (ar, key) => F(Math.max(...ar.slice(1).map((q, i) => Math.abs(q[key] - ar[i][key]) / dt)))
export function track(path) {
  const d = new Driver(lib),
    [loc, ...phases] = path
  d.reset(loc)
  let last = d.ready,
    c = 0
  const seq = [],
    data = []
  for (const [time, x = 0, z = 0, fast = 0, act] of phases) {
    if (act) d.request(act)
    const n = Math.round(time / dt)
    for (let i = 0; i < n; i++) {
      const st = d.step({ x, z, fast: fast > 0, slow: fast < 0 }),
        p = st.p
      if (st.id !== seq.at(-1)?.[0]) seq.push([st.id, c])
      const steer = wrap(st.yaw - last.yaw) / rad / dt
      const moving = !!(x || z)
      const diff = moving ? wrap(Math.atan2(x, z) - st.yaw) / rad : 0
      data.push({
        step: ++c,
        id: st.id,
        speed: F(st.move),
        angle: F(st.yaw / rad),
        diff: F(diff),
        yaw: F(steer),
        moving,
        x: F(st.x),
        z: F(st.z),
        h: F(st.y),
        eye: F(p['gaze.x']),
        look: F(p['gaze.y']),
        eyeSize: F(p['gaze.size']),
        blink: F(p['eyes.blink']),
        head: F(p['head.turn']),
        rear: F(p['hips.yaw']),
        tail: F(p['tail2.side']),
        tip: F(p['tail3.side']),
        pin: F(st.pin)
      })
      last = st
    }
  }
  const live = data.filter(r => r.moving)
  const first = live.find(r => r.speed > 0.08)?.step ?? live.length
  const summary = {
    n: data.length,
    moveSteps: live.length,
    distance: F(d.total),
    stalled: live.filter(r => r.speed < 0.08).length,
    steadyZero: live.filter(r => r.speed < 0.08 && r.step > first).length,
    peakDegSec: peak(data, 'yaw'),
    peakDegSec2: accel(data, 'yaw'),
    peakAcc: accel(data, 'speed'),
    pin: peak(data, 'pin'),
    headStep: F(accel(data, 'head') * dt),
    tailStep: F(accel(data, 'tip') * dt),
    eyeStep: F(accel(data, 'eye') * dt),
    meanError: F(live.reduce((a, b) => a + Math.abs(b.diff), 0) / Math.max(1, live.length)),
    endError: Math.abs(live.at(-1)?.diff || 0),
    states: seq
  }
  return { summary, data }
}
