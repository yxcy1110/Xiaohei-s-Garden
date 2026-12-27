import test from 'node:test'
import assert from 'node:assert/strict'
import { LinearFilter, Scene } from '#three/three.module.js'
import { Environment } from '#game/world/environment.mjs'
import { courtyard } from '#game/world/courtyard/courtyard.mjs'
import { centreOf, cellOf, clearShade, shadeOf, shadeSize, yard } from '#game/world/lighting/lamp-shade.mjs'
import {
  flicker,
  lampLevels,
  lamps,
  lantern,
  lanternSeat,
  shadePlan,
  shadeRound
} from '#game/world/lighting/lamps.mjs'
import { landUniforms } from '#game/world/lighting/landscape-shader.mjs'

// 只查 CPU 上的纯函数：遮蔽表、灯序和马灯的位置。光照、反光、画面和开销在
// 显卡上查，见 tests/render/lamplight.mjs。
const [nx, ny, nz] = shadeSize,
  clear = () => new Float32Array(nx * yard.n[1] * nz).fill(1),
  seat = centreOf([40, 10, 10]),
  // 灯在 z=10，东西放在 z=30 这一层。
  put = (cells, x, v) => {
    for (let y = 0; y < yard.n[1]; y++) cells[x + y * nx + 30 * nx * yard.n[1]] = v
  },
  row = (all, walls, z) => {
    const data = shadeOf(all, walls, [[{ at: seat }]])
    return Array.from({ length: nx }, (_, x) => data[(x + 10 * nx + z * nx * ny) * 4] / 255)
  }

test('墙不透光，半面墙的影子两侧分明，边上没有台阶', () => {
  const half = clear(),
    full = clear()
  for (let x = 0; x < nx; x++) {
    put(full, x, 0)
    if (x < 40) put(half, x, 0)
  }
  for (const z of [31, 32, 36, 50]) assert.equal(Math.max(...row(full, full, z)), 0, '墙后 ' + z)
  const edge = row(half, half, 36)
  assert.ok(edge[28] < 0.02 && edge[52] > 0.98, '明暗两侧 ' + edge.slice(28, 53))
  for (let x = 1; x < nx; x++) assert.ok(Math.abs(edge[x] - edge[x - 1]) < 0.7, '台阶 ' + edge.slice(34, 46))
})

test('竹椅一类镂空的家具只挡一部分光，不会变成墙', () => {
  const all = clear()
  for (let x = 30; x < 50; x++) put(all, x, 0.2)
  const behind = row(all, clear(), 33)[40],
    wall = row(all, all, 33)[40]
  assert.ok(behind > 0.4 && behind < 0.85, '镂空家具后面 ' + behind)
  // 同样的格子若属于房屋，就几乎不透。
  assert.ok(wall < 0.1, '墙后面 ' + wall)
})

test('院子的遮蔽表只有一张小贴图，灯位都在表内，厢房和井圈在影子里', () => {
  const { u } = landUniforms(new Environment())
  assert.equal(u.lampVeil.value.image.data.length, clearShade().image.data.length)
  courtyard(new Scene(), u)
  const t = u.lampVeil.value,
    { data, width, height, depth } = t.image
  assert.deepEqual([width, height, depth], shadeSize)
  assert.ok(data.byteLength <= 400 * 1024, '表太大 ' + data.byteLength)
  assert.equal(t.minFilter, LinearFilter)
  assert.equal(t.magFilter, LinearFilter)
  assert.equal(t.generateMipmaps, false)
  assert.equal(shadePlan.length, 4)
  for (const { at } of shadePlan.flat())
    cellOf(at).forEach((c, k) => assert.ok(c > 0 && c < shadeSize[k], '灯位出表 ' + at))
  const seen = (p, channel) => {
    const [x, y, z] = cellOf(p).map(Math.floor)
    return data[(x + y * nx + z * nx * ny) * 4 + channel] / 255
  }
  const [wx, wz] = shadeRound[0]
  for (const channel of [0, 1, 3]) assert.ok(seen([48, 7, -62], channel) < 0.03, '厢房里漏光 ' + channel)
  assert.ok(seen([22, 2.8, -62], 0) > 0.95, '门前空地被误挡')
  assert.ok(seen([wx, 3, wz], 3) < 0.1, '井圈里没有影子')
})

test('灯依次点亮，火苗的摇曳只由时间决定', () => {
  assert.ok(lampLevels(0).every(v => v === 0))
  assert.ok(lampLevels(1).every(v => v === 1))
  const half = lampLevels(0.55)
  assert.ok(half[0] > half[4] && half[4] > half[5], half.join(' '))
  for (const i of lamps.keys())
    for (const t of [0, 3.7, 900.2]) {
      assert.equal(flicker(i, t), flicker(i, t))
      assert.ok(Math.abs(flicker(i, t) - 1) <= lamps[i].live + 1e-9)
    }
})

test('马灯随风轻摆，无风时垂直挂着，同一时刻永远相同', () => {
  const wind = { x: 0.92, y: 0.39, z: 1.1 }
  let far = 0
  for (const t of [0, 1.7, 12.3, 400.25]) {
    const at = lanternSeat(t, wind)
    assert.deepEqual(lanternSeat(t, wind), at)
    far = Math.max(far, Math.hypot(at[0] - lantern.x, at[2] - lantern.z))
  }
  assert.ok(far > 0.02 && far < 0.3, '摆幅 ' + far)
  lanternSeat(5, { x: 1, y: 0, z: 0 }).forEach((v, k) => assert.ok(Math.abs(v - lamps[5].at[k]) < 1e-9))
})
