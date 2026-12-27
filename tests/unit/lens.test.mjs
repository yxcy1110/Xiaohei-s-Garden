// Turning beside the bridge once moved the pitch by 20 degrees in one frame,
// when the lens crossed the vertical face of the masonry. Drive the real rig
// around the bridge, the quay and the stones. The actor follows the live
// convention, where the display centre lies on the support plane.
import test from 'node:test'
import assert from 'node:assert/strict'
import { CameraRig } from '#game/world/camera/camera-rig.mjs'
import { sightSlope, lensSlope } from '#game/world/camera/lens-slope.mjs'
import { K } from '#game/world/terrain/units.mjs'
import { height, earth, water, mix, bridgeX, bridgeZ, bridgeHalf, length } from '#game/world/terrain/land.mjs'
import { spanDeck, spanOpening } from '#game/world/bridge/span.mjs'

const deg = 180 / Math.PI
const r = new CameraRig()
const target = r.pivot.clone()
const kit = { g: { o: target }, s: { body: {} }, st: { id: '行走' } }
const display = { centre: target, support: 0 }
const swim = water - 0.81 * K
// Stage units in, as in the terrain modules.
function put(x, z, y = Math.max(swim, height(x, z))) {
  display.support = y / K
  target.set(x / K, y / K, z / K)
}
function start({ yaw = 0, zoom = 6.2, tilt = 0.107, aspect = 1.61 } = {}) {
  r.camera.aspect = aspect
  r.reset(yaw / deg)
  r.zoom = zoom
  r.angle = tilt
}
const turn = degrees => r.orbit(-degrees / deg / 0.0064, 0)
const follow = (hard = false, hz = 60) => r.follow(kit, 1 / hz, hard, display)
function pitch() {
  const p = r.camera.position,
    v = r.pivot
  return Math.atan2(p.y - v.y, Math.hypot(p.x - v.x, p.z - v.z)) * deg
}
// Height of the lens above the nearest solid. Only the opening is hollow.
function clearance() {
  const p = r.camera.position,
    u = Math.abs(p.x - bridgeX),
    d = Math.abs(p.z - bridgeZ)
  const ground = p.y - Math.max(water, earth(p.x, p.z))
  if (u >= bridgeHalf || d >= length)
    return Math.min(ground, p.y - height(p.x, p.z, p.y < 4.6 ? p.y : Infinity))
  const top = p.y - spanDeck(p.z, p.x)
  return top < 0 && p.y < 11.8 && d < spanOpening(p.y) ? ground : Math.min(ground, top)
}
const report = row => JSON.stringify(row)

const beside = [
  [12.809, -9.038],
  [12.48, -9.25],
  [10.49, -10.56],
  [7.6, -9.6],
  [4.1, -10.6],
  [-4.02, -9.35],
  [14.9, -7.4],
  [2.22, 2.8],
  [6.3, 3],
  [-4, 9.7],
  [8.4, 10.3],
  [2.2, -1.3]
].map(p => p.map(v => v * K))

test('桥侧和岸边水平转一圈，俯角逐帧连续，镜头不停在石头里', () => {
  let lifted = 0
  for (const [x, z] of beside)
    for (const zoom of [6.2, 9.38, 11.72, 18, 25])
      for (const tilt of [0.04, 0.16, 0.32])
        for (const step of [1, -1]) {
          start({ yaw: -30 * step, zoom, tilt })
          put(x, z)
          const row = { x, z, zoom, tilt, step, rate: 0, change: 0, buried: 0 }
          let last = 0,
            rate = 0,
            inside = 0
          for (let i = -30; i < 360; i++) {
            if (i > -30) turn(step)
            follow(i === -30)
            const now = pitch(),
              delta = now - last
            if (i > 0) {
              if (Math.abs(delta) > row.rate) Object.assign(row, { rate: Math.abs(delta), at: i, last, now })
              row.change = Math.max(row.change, Math.abs(delta - rate))
              inside = clearance() < 0 ? inside + 1 : 0
              row.buried = Math.max(row.buried, inside)
              if (now - tilt * deg > 12) lifted++
            }
            rate = delta
            last = now
          }
          assert.ok(row.rate < 1.5, '单帧俯角跳变 ' + report(row))
          assert.ok(row.change < 1.45, '俯角变速过急 ' + report(row))
          // Between the opening and the deck there is no way around the stone.
          assert.ok(row.buried <= 18, '镜头留在石头里 ' + report(row))
        }
  assert.ok(lifted > 5000, '没有覆盖需要越过桥身的角度 ' + lifted)
})

test('快速甩动和来回变向随手速变化，松手后与定点机位一致', () => {
  const tour = [
    [27.2, 33.4],
    [-13, -30.3],
    [24.6, -31.1],
    [41.5, -29.3],
    [-13, 31.4],
    [-20, 4],
    [7.2, 9.1]
  ]
  for (const [x, z] of tour)
    for (const zoom of [6.2, 11.72])
      for (const [speed, period] of [
        [3, 25],
        [7, 9],
        [2, 70]
      ]) {
        start({ yaw: 140, zoom, tilt: 0.05 })
        put(x, z)
        follow(true)
        let last = pitch()
        for (let i = 0; i < 260; i++) {
          // Uneven reversals, as from a hand that corrects its aim.
          const step = (Math.floor(i / period) % 2 ? -0.6 : 1) * speed
          turn(step)
          follow()
          const now = pitch(),
            row = { x, z, zoom, speed, i, last, now }
          assert.ok(
            Math.abs(now - last) < 1.46 * Math.abs(step) + 0.05 || Math.abs(now - last) < 1.3,
            report(row)
          )
          last = now
          if (i % 65 !== 64) continue
          for (let j = 0; j < 90; j++) follow()
          const settled = pitch(),
            clear = clearance()
          follow(true)
          assert.ok(
            Math.abs(settled - pitch()) < 0.35,
            '停下后与定点不一致 ' + report({ ...row, settled, still: pitch() })
          )
          assert.ok(clear > 0.2, '停下后镜头仍在石头或地里 ' + report({ ...row, clear }))
          last = pitch()
        }
      }
})

const routes = {
  东侧桥墙: [22, 48, 22, -40],
  西侧桥墙: [-8, 48, -8, -40],
  对岸: [34, 45, 34, -30],
  绕南桥脚: [45, 42, -30, 42],
  绕北桥脚: [45, -34, -30, -34],
  过拱: [45, 4, -32, 4],
  擦着桥墩过拱: [45, 18, -32, 18],
  斜穿拱洞: [40, 36, -20, -8],
  上下桥: [7.2, 50, 7.2, -45],
  靠桥栏上下桥: [13.5, 50, 13.5, -45],
  下水上岸: [36, -10, 36, -40],
  跳石: [-60, 90, -20, 105],
  石阶: [-66, 5, -66, -34]
}
for (const [name, [x0, z0, x1, z1]] of Object.entries(routes))
  test('不转镜头走跑经过，俯角连续 · ' + name, () => {
    const far = Math.hypot(x1 - x0, z1 - z0)
    for (const speed of [0.13, 0.372])
      for (const zoom of [6.2, 11.72, 19])
        for (let yaw = 0; yaw < 360; yaw += 45)
          for (const back of [false, true]) {
            start({ yaw, zoom })
            let y = null,
              last = 0
            for (let i = 0; i * speed < far; i++) {
              const t = back ? 1 - (i * speed) / far : (i * speed) / far
              const x = mix(x0, x1, t),
                z = mix(z0, z1, t)
              const floor = Math.max(swim, height(x, z, y == null ? Infinity : y + 1))
              y = y == null ? floor : y + Math.max(-0.35, Math.min(0.35, floor - y))
              put(x, z, y)
              follow(!i)
              const now = pitch()
              if (i)
                assert.ok(Math.abs(now - last) < 1.4, report({ speed, zoom, yaw, back, x, y, z, last, now }))
              last = now
            }
          }
  })

test('镜头用的地面在桥、石岸和跳石边没有竖直断缝', () => {
  // Strips around every face, from x0 to x1 and z0 to z1. The bed of the pond
  // is cut off because it never carries the lens.
  const strips = [
    [-10, 25, -46, 54],
    [-76, 98, -64, -8],
    [-58, -20, 94, 116]
  ]
  let faces = 0
  for (const [x0, x1, z0, z1] of strips)
    for (const across of [false, true]) {
      const [a0, a1, b0, b1] = across ? [x0, x1, z0, z1] : [z0, z1, x0, x1]
      for (let a = a0; a < a1; a += 0.9) {
        let last = null
        for (let b = b0; b < b1; b += 0.06) {
          const [x, z] = across ? [a, b] : [b, a]
          const real = height(x, z)
          const now = [
            Math.max(-1.3, real),
            Math.max(-1.3, sightSlope(real, x, z, Infinity)),
            Math.max(0.7, lensSlope(real, x, z, Infinity, 0.661 * K, 0.7))
          ]
          // Raising the real surface is allowed, lowering it is not.
          assert.ok(now[1] >= real && now[2] >= real + 0.661 * K - 1e-9, report({ x, z, now }))
          if (last) {
            if (Math.abs(now[0] - last[0]) > 1) faces++
            for (const k of [1, 2]) assert.ok(Math.abs(now[k] - last[k]) < 0.45, report({ x, z, last, now }))
          }
          last = now
        }
      }
    }
  assert.ok(faces > 300, '没有扫到真实的竖直面 ' + faces)
})

test('手动俯仰和水平转动当帧生效，场景修正不拦截', () => {
  start({ yaw: 40, tilt: 0.2 })
  put(-8.9, 93.6)
  follow(true)
  for (const [dx, dy] of [
    [0, 60],
    [120, -40],
    [-300, 25],
    [15, 90]
  ]) {
    r.orbit(dx, dy)
    follow()
    const p = r.camera.position,
      v = r.pivot
    assert.ok(
      Math.abs(pitch() - r.angle * deg) < 1e-6,
      report({ dx, dy, pitch: pitch(), angle: r.angle * deg })
    )
    const yaw = Math.atan2(p.x - v.x, p.z - v.z)
    assert.ok(Math.abs(Math.sin(yaw - r.yaw)) < 1e-9)
  }
  // Behind the bridge the lens is already raised. More tilt still acts at once.
  start({ yaw: 206, tilt: 0.04 })
  put(27.2, 33.4)
  follow(true)
  const raised = pitch()
  r.orbit(0, 100)
  follow()
  assert.ok(raised > 15 && pitch() > raised + 5, report({ raised, now: pitch() }))
})

test('30、60 和 144 帧下，相同手速有相近的俯角速度和终点', () => {
  const ends = []
  for (const hz of [30, 60, 144]) {
    start({ yaw: 180, tilt: 0.04 })
    put(27.2, 33.4)
    follow(true, hz)
    let last = pitch()
    const frames = Math.round(hz * 0.6)
    for (let i = 0; i < frames; i++) {
      turn(36 / frames)
      follow(false, hz)
      const now = pitch()
      assert.ok((Math.abs(now - last) * hz) / 60 < 1.5, report({ hz, i, last, now }))
      last = now
    }
    for (let i = 0; i < hz; i++) follow(false, hz)
    ends.push(pitch())
  }
  assert.ok(Math.max(...ends) - Math.min(...ends) < 0.1, report(ends))
})

test('桥面跑动时，猫到镜头的连线始终高于踏步', () => {
  for (const x of [bridgeX, bridgeX - 5.6, bridgeX + 5.6])
    for (const zoom of [3.5, 7.31, 19])
      for (const yaw of [0, 32, 90, 148, 180, 212, 270, 328]) {
        start({ yaw, zoom, tilt: 0.107 })
        for (let i = 0; i <= 240; i++) {
          const z = bridgeZ + 40 - i / 3,
            floor = height(x, z)
          put(x, z, floor)
          follow(!i)
          const p = r.camera.position
          for (let j = 1; j <= 48; j++) {
            const t = j / 48,
              X = mix(x, p.x, t),
              Z = mix(z, p.z, t)
            if (Math.abs(X - bridgeX) > bridgeHalf || Math.abs(Z - bridgeZ) > length) continue
            const above = mix(floor + 0.47 * K, p.y, t) - spanDeck(Z, X)
            assert.ok(above > 0, report({ x, z, zoom, yaw, j, above }))
          }
        }
      }
})
