import assert from 'node:assert/strict'
import test from 'node:test'
import { BufferGeometry, BufferAttribute, Quaternion, Vector3 } from '#three/three.module.js'
import { rad } from '#core/math.mjs'
import { subdivide } from '#character/mesh/binding.mjs'
import { updateGeometry } from '#character/mesh/normals.mjs'
import { makeKernel, kernelOf, kernelBehind } from '#character/mesh/kernel.mjs'
import { PadContact } from '#game/character/support.mjs'
import { WristField } from '#game/character/wrist.mjs'
import { stagePoint } from '#game/world/terrain/units.mjs'
import { bridgeHalf, bridgeX, bridgeZ, length, stairs, stones } from '#game/world/terrain/terrain.mjs'
import { Kit } from '#game/simulation.mjs'
import { K, r, rest, idx } from '#tests/support/character.mjs'
import { lib } from '#tests/support/traverse.mjs'

const same = (a, b) => a.length === b.length && a.every((v, i) => Object.is(v, b[i]))
// The table as the page sees it and a second one that never gets a kernel.
const plain = { ...K }
const geometry = (position, normal) => {
  const g = new BufferGeometry()
  g.setIndex(new BufferAttribute(idx, 1))
  g.setAttribute('position', new BufferAttribute(position, 3))
  g.setAttribute('normal', new BufferAttribute(normal, 3))
  return g
}
const axis = (deg, speed) => ({
  x: Math.sin(deg * rad),
  z: Math.cos(deg * rad),
  fast: speed > 0,
  slow: speed < 0
})
const route = [
  [30, 180, 0],
  [60, 180, 1],
  [30, 37.42, 0],
  [40, 57.2, 1],
  [30, 138.08, -1]
]
const flat = stagePoint({ x: 6, z: -43, yaw: Math.PI })
function walk(physics, look) {
  const kit = new Kit(r, rest, lib, { physics })
  kit.reset(flat)
  let n = 0
  for (const [steps, deg, speed] of route)
    for (let i = 0; i < steps; i++) {
      kit.tick(axis(deg, speed))
      look(kit, n++)
    }
}

test('没有 SIMD 内核时细分、法线和包围体走原来的循环', () => {
  const { WebAssembly: engine } = globalThis
  try {
    globalThis.WebAssembly = undefined
    assert.ok(makeKernel(plain, idx) === null, '缺少 WebAssembly 时仍创建了内核')
    globalThis.WebAssembly = { ...engine, validate: () => false }
    assert.ok(makeKernel(plain, idx) === null, '验证失败时仍创建了内核')
  } finally {
    globalThis.WebAssembly = engine
  }
  assert.ok(kernelOf(plain) === null, '回退后母模仍关联内核')
  assert.ok(kernelBehind(rest, rest) === null, '外部数组不应关联内核')
  const out = subdivide(plain, r.c0, rest.slice())
  assert.ok(out.every((v, i) => Math.abs(v - rest[i]) < 1e-5))
})

test('内核细分与原循环逐位相同，写到内部和外部数组都一样', () => {
  const kernel = makeKernel(K, idx)
  assert.ok(kernel, '本机的 Node 应支持 SIMD')
  assert.ok(Object.is(makeKernel(K, idx), kernel), '同一母模只建一份')
  assert.ok(kernel.bytes < 2.5 * 1024 * 1024)
  const wanted = rest.slice(),
    outside = rest.slice()
  let state = 7
  const noise = () => ((state = (Math.imul(state, 48271) >>> 0) % 2147483647) / 2147483647 - 0.5) * 2
  for (const amount of [0, 1e-7, 0.01, 1, 1e6]) {
    const cage = r.cPose.map(v => v + amount * noise())
    subdivide(plain, cage, wanted)
    assert.ok(same(subdivide(K, cage, outside), wanted), '外部数组 ' + amount)
    for (const own of [kernel.position, ...kernel.poses]) assert.ok(same(subdivide(K, cage, own), wanted))
  }
  // Signs of zero survive as well.
  const cage = r.cPose.map(() => -0)
  assert.ok(same(subdivide(K, cage, outside), subdivide(plain, cage, wanted)))
})

test('走跑转向中贴地高度和整张皮逐位不变，软体与骨骼都查', () => {
  const kernel = makeKernel(K, idx)
  for (const physics of [false, true]) {
    const wanted = rest.slice()
    let checked = 0
    walk(physics, (kit, n) => {
      if (n % 5) return
      const { g } = kit
      kit.skin(kernel.poses[n % 2])
      const { x, y, z } = g.o,
        { residual } = g.plane
      const table = kit.s.K
      try {
        kit.s.K = plain
        kit.skin(wanted)
      } finally {
        kit.s.K = table
      }
      assert.ok(same(kernel.poses[n % 2], wanted), '第 ' + n + ' 刻')
      assert.deepEqual([g.o.x, g.o.y, g.o.z, g.plane.residual], [x, y, z, residual])
      checked++
    })
    assert.equal(checked, 38)
  }
})

test('细分表没有负系数，每行和为一，排除上界才成立', () => {
  const { renderOffsets: o, renderWeights: a } = K
  for (let i = 0; i < o.length - 1; i++) {
    let sum = 0
    for (let j = o[i]; j < o[i + 1]; j++) {
      assert.ok(a[j] >= 0)
      sum += a[j]
    }
    assert.ok(Math.abs(sum - 1) < 1e-6, i + ' 行和 ' + sum)
  }
})

// The same solver with a box without end. No bound holds there, so it looks
// up every single point.
const open = { x0: -Infinity, x1: Infinity, y0: -Infinity, y1: Infinity, z0: -Infinity, z1: Infinity }
function thorough(pads) {
  const plane = new PadContact(r, pads)
  plane.reach = () => (plane.box = open)
  return plane
}
const places = [
  ['草地', flat],
  ['桥面上坡', { x: bridgeX + 1.4, z: bridgeZ + 3, yaw: 0 }],
  ['桥面下坡', { x: bridgeX - 0.7, z: bridgeZ - 4.1, yaw: 0.9 }],
  ['桥栏外沿', { x: bridgeX + bridgeHalf - 0.1, z: bridgeZ - 1, yaw: 1.2 }],
  ['桥头', { x: bridgeX, z: bridgeZ + length - 0.1, yaw: Math.PI }],
  ['石阶', { x: stairs.x, z: (stairs.z + stairs.top) / 2, yaw: 0.3 }],
  ...stones.flatMap(([x, z, radius], i) => [
    [`踏石 ${i} 顶`, { x, z, yaw: i }],
    [`踏石 ${i} 沿`, { x: x - radius - 0.2, z, yaw: Math.PI / 2 }],
    [`踏石 ${i} 角`, { x: x + 0.7 * radius, z: z + 0.7 * radius, yaw: -2 }]
  ])
]
test('整片排除高处皮肤后，桥、石阶、踏石和倾斜支撑面上的贴地解与逐点查询逐位相同', () => {
  const kit = new Kit(r, rest, lib, { physics: false }),
    { g, s } = kit
  const quick = g.plane,
    full = thorough(g.pads)
  let state = 5,
    deep = 0
  const noise = () => ((state = (Math.imul(state, 48271) >>> 0) % 2147483647) / 2147483647 - 0.5) * 2
  const turn = new Quaternion(),
    axisOf = new Vector3()
  for (const [name, place] of places) {
    kit.reset(place)
    for (let n = 0; n < 24; n++) {
      kit.tick(n < 12 ? { x: Math.sin(place.yaw), z: Math.cos(place.yaw), fast: n > 5, slow: false } : {})
      const before = { o: g.o.clone(), q: g.q.clone(), raise: g.raise }
      // Off the plane, sunk in and steeper than the walk ever gets.
      if (n % 3) {
        g.raise += 0.08 * noise()
        g.o.y = g.raise
        g.q.premultiply(turn.setFromAxisAngle(axisOf.set(noise(), 0, noise()).normalize(), 0.5 * noise()))
      }
      const from = g.o.clone()
      const solve = plane => {
        g.o.copy(from)
        for (const key of ['planted', 'anchor', 'adjust']) plane[key].set(quick[key])
        plane.useAlign = quick.useAlign
        plane.m.copy(quick.m)
        const cage = s.rig.cPose.slice(),
          skin = rest.slice()
        plane.probeIdx.fill(plane.kind.length)
        plane.fit(g, s, cage, true)
        subdivide(K, cage, skin)
        plane.finish(g, skin)
        const probes = plane.probeIdx.indexOf(plane.kind.length)
        return {
          cage,
          skin,
          at: [g.o.y, g.correction, ...g.shift, plane.k, plane.residual, ...plane.need, ...plane.low],
          idx: [...plane.probeIdx.slice(0, probes)],
          y: [...plane.probeY.slice(0, probes)]
        }
      }
      const wanted = solve(full),
        got = solve(quick)
      assert.deepEqual(got.at, wanted.at, name + ' 第 ' + n + ' 刻')
      assert.ok(same(got.cage, wanted.cage) && same(got.skin, wanted.skin), name)
      assert.ok(same(got.idx, wanted.idx) && same(got.y, wanted.y), name + ' 探测点清单')
      deep += +(full.residual > 0)
      g.o.copy(before.o)
      g.q.copy(before.q)
      g.raise = before.raise
    }
  }
  assert.ok(deep > 50, '要有足够多真正陷进地面的姿势：' + deep)
})

test('先算最深探测点再截断，四腿上限与腹部余量和逐点求解相同', () => {
  const kit = new Kit(r, rest, lib, { physics: false }),
    { g, s } = kit,
    { plane } = g
  let state = 29,
    limited = 0,
    belly = 0
  const random = () => (state = (Math.imul(state, 48271) >>> 0) % 2147483647) / 2147483647
  for (const [, place] of places) {
    kit.reset(place)
    for (let n = 0; n < 6; n++) {
      kit.tick({ x: Math.sin(place.yaw), z: Math.cos(place.yaw), fast: n > 2, slow: false })
      plane.probeIdx.fill(plane.kind.length)
      const cage = s.rig.cPose.slice()
      plane.fit(g, s, cage, true)
      plane.weights(cage, g)
      const { o, u, a, kind, field: f, probeIdx, probeY } = plane,
        probes = probeIdx.indexOf(kind.length)
      for (let trial = 0; trial < 4; trial++) {
        const q = [0, 1, 2, 3].map(() => -0.125 + 0.262 * random()),
          dy = -0.12 + 0.3 * random()
        const limit = [-1e4, -1e4, -1e4, -1e4]
        let pad = 0
        for (let k = 0; k < probes; k++) {
          const i = probeIdx[k],
            leg = kind[i]
          let w = 0,
            rise = 0
          for (let j = o[i]; j < o[i + 1]; j++) {
            const v = 4 * u[j]
            if (leg < 4) w += f[v + leg] * a[j]
            rise += a[j] * (f[v] * q[0] + f[v + 1] * q[1] + f[v + 2] * q[2] + f[v + 3] * q[3])
          }
          if (leg === 4) pad = Math.max(pad, probeY[k] - dy - rise)
          else if (w >= 0.44) limit[leg] = Math.max(limit[leg], (probeY[k] - dy - rise) / w)
        }
        const margin = plane.limits(q, dy, probes)
        assert.deepEqual([...plane.limit], limit)
        assert.equal(Math.max(0, margin - 0.0015), Math.max(0, pad - 0.0015))
        limited += limit.filter(v => v > -1).length
        belly += +(pad > 0.0015)
      }
    }
  }
  assert.ok(limited > 200 && belly > 20, limited + ' 个上限，腹部 ' + belly)
})

test('手腕扩散只读自己登记的控制点，也只改自己的控制点', () => {
  const fresh = new WristField(r),
    stale = new WristField(r)
  stale.a.fill(NaN)
  stale.b.fill(NaN)
  const own = new Set([...fresh.ids].flatMap(i => [i, i + 1, i + 2]))
  walk(false, (kit, n) => {
    if (n % 11) return
    for (const [amount, jumping, soft] of [
      [1, false, 0],
      [0.4, false, 1],
      [0, true, 0.3]
    ]) {
      const source = kit.s.rig.cPose.slice(),
        a = source.slice(),
        b = source.slice()
      fresh.apply(a, amount, jumping, soft)
      stale.apply(b, amount, jumping, soft)
      assert.ok(same(a, b))
      assert.ok(!same(a, source))
      assert.ok(a.every((v, i) => own.has(i) || Object.is(v, source[i])))
    }
  })
})

test('内核法线与原循环一致，包围盒和包围球供拾取时完全相同', () => {
  const kernel = makeKernel(K, idx)
  const own = geometry(kernel.position, kernel.normal),
    free = geometry(rest.slice(), new Float32Array(rest.length))
  let largest = 0
  walk(false, (kit, n) => {
    if (n % 9) return
    kit.skin(kernel.position)
    free.attributes.position.array.set(kernel.position)
    updateGeometry(own)
    updateGeometry(free)
    const a = kernel.normal,
      b = free.attributes.normal.array
    for (let i = 0; i < a.length; i += 3) {
      largest = Math.max(largest, Math.hypot(a[i] - b[i], a[i + 1] - b[i + 1], a[i + 2] - b[i + 2]))
      assert.ok(Math.abs(Math.hypot(a[i], a[i + 1], a[i + 2]) - 1) < 1e-6)
    }
    assert.deepEqual(own.boundingBox, free.boundingBox)
    assert.deepEqual(own.boundingSphere, free.boundingSphere)
  })
  assert.ok(largest < 1e-4, '法线偏差 ' + largest)
  // A clone has arrays of its own and must not refresh the kitten instead.
  const clone = own.clone(),
    before = kernel.normal.slice()
  clone.attributes.position.array.fill(0)
  updateGeometry(clone)
  assert.ok(same(kernel.normal, before))
  assert.ok(
    clone.attributes.normal.array.every(v => v === 0),
    '塌成一点的面没有法线，也不出现 NaN'
  )
})

test('两个姿势间的插值与逐点计算一致，端点不变', () => {
  const kernel = makeKernel(K, idx),
    [a, b] = kernel.poses
  a.set(rest)
  subdivide(K, r.cPose, b)
  for (const t of [0, 0.03, 0.37, 0.5, 0.94, 1]) {
    kernel.blend(a, b, t)
    const far = kernel.position.reduce(
      (most, v, i) => Math.max(most, Math.abs(v - (a[i] + (b[i] - a[i]) * t))),
      0
    )
    assert.ok(far < 5e-7, t + ' 处偏差 ' + far)
    if (!t) assert.ok(same(kernel.position, a))
  }
  assert.ok(same(a, rest), '来源姿势不被改写')
})
