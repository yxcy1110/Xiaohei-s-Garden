// 静止权重绑定后的结果必须与当前骨架基准一致，且与先前算过什么无关。
import assert from 'node:assert/strict'
import test from 'node:test'
import { Matrix4, Vector3 } from '#three/three.module.js'
import { defaults, fields, sample } from '#animation/motion.mjs'
import { bytesFor, match, pack, restore } from '#character/playback/pose-frame.mjs'
import { articulateNeck } from '#character/rig/chin.mjs'
import { Rig } from '#character/rig/rig.mjs'
import { Links, transform } from '#character/rig/zone.mjs'
import { fade, rad } from '#core/math.mjs'
import { K, inverses } from '#tests/support/character.mjs'
import { loadClip } from '#tools/build/content.mjs'

const bits = x => Buffer.from(x.buffer, x.byteOffset, x.byteLength)
const same = (a, b, label) => assert.ok(bits(a).equals(bits(b)), label)

// Keep the probe vector and checksum order of the original channel set.
// New controls have neutral defaults and their own active-pose tests.
const extra = new Set(['action.upright', 'FL.wind', 'FR.wind', 'mouth.round', 'mouth.fangs'])
const baseline = Object.keys(fields).filter(k => !extra.has(k))
function spread(odd) {
  const p = { ...defaults }
  baseline.forEach((k, i) => {
    const f = fields[k]
    if (i % 2 !== odd || f.unit === 'event' || f.unit === 'anchor') return
    const v = f.value + (((i * 37) % 19) / 19 - 0.5) * 0.7 * (f.max - f.min)
    p[k] = Math.max(f.min, Math.min(f.max, v))
  })
  return p
}
function pose(id) {
  if (id === '默认') return defaults
  if (id === '通道偶') return spread(0)
  if (id === '通道奇') return spread(1)
  if (id === '半独立耳') return { ...spread(1), 'head.pinna': 45, 'earL.flop': 60, 'earR.stand': 0.1 }
  // Folded hips below a raised chest reach the top of the haunch.
  if (id === '蜷坐') return { ...defaults, 'action.nest': 100, 'action.sit': 100, 'action.perch': 100 }
  const [app, name, u] = id.split('/'),
    clip = loadClip(app, name)
  return sample(clip, clip.end * u)
}
// Weighted sums of the cage, the volume, all handles and the applied channels,
// then the number of corrected cells. The articulated shoulders, spine and
// tail change moving geometry. Neutral, standing and folded rest poses and
// all applied channel sums retain the original reference values.
const marks = [
  ['默认', [-4.2696785316, 6.5466828177, 2.1685528134, 38.0987166831, 0]],
  ['game/站立/0.37', [-3.6790450084, 6.579297271, 2.5754259276, 119.8856814437, 283]],
  ['game/行走/0.2', [-4.2615891148, 6.0851223243, 2.470658212, 185.2215711579, 309]],
  ['game/疾跑/0.37', [-6.0163171055, 4.5132157228, 2.8161264875, 213.9198730292, 2689]],
  ['game/跳跃/0.55', [-6.0598323, 1.0614935894, 2.6473787053, 238.9284296224, 4532]],
  ['game/左翻滚/0.5', [-0.6078138573, -2.9197206407, -2.0202801788, 132.1754951964, 5080]],
  ['game/坐姿/0.5', [-4.5490582668, 7.3848492005, 3.0673965483, 160.5253266466, 1875]],
  ['game/熟睡/0.4', [-3.2988096084, 4.0552808451, 2.9523066379, 113.9486899501, 4691]],
  ['game/喝水/0.37', [-3.8655096207, 4.6248848092, 2.7141504649, 127.4583061522, 3384]],
  ['game/游泳/0.37', [-5.1694836966, 6.0260978623, 4.031745241, 147.7268705942, 976]],
  ['legacy/引金-64帧/0.5', [-5.6282001843, 6.8013097641, 3.4828420718, 94.5532454897, 876]],
  ['studio/乙-白底扑跃96帧/0.45', [-17.3357469666, 3.7941466745, 3.5971746381, 287.2966299222, 6595]],
  ['通道偶', [-90.5365274523, 14.016880783, 9.3986576692, -61.20400629, 5835]],
  ['通道奇', [-20.4524710877, -13.8451879763, -10.5507312319, 27.7653998009, 2491]],
  ['半独立耳', [-19.76214786, -13.667796381, -10.6541515426, 28.5683341283, 2533]],
  ['蜷坐', [-5.8441161554, 11.5462011259, 3.4200589053, 141.4057255676, 4505]]
]
function print(r) {
  const sum = list => list.reduce((s, v, i) => s + v * (((i * 7919) % 1013) / 1013 - 0.5), 0)
  const { pads, tailCenters } = r.art
  const points = [...Object.values(r.handles), ...(r.active18 ? [...pads, ...tailCenters] : [])]
  return [
    sum(r.cPose),
    sum(r.xPose),
    sum(points.flatMap(v => v.toArray())),
    sum([...baseline].sort().map(k => r.applied[k])),
    r.projections
  ]
}

const rig = new Rig(K, inverses)
const newPoses = ['game/讨抱/0.71875', 'game/连环拍/0.1625', 'game/连环拍/0.375', 'game/打哈欠/0.56']

test('旧动作缺少新增通道时保持原形，坐起和左右挥爪可单独驱动', () => {
  const p = pose('game/站立/0.37')
  const legacy = { ...p }
  for (const k of extra) {
    assert.equal(p[k], 0, k)
    delete legacy[k]
  }
  const cage = rig.pose(p).cPose.slice()
  same(rig.pose(legacy).cPose, cage, '旧姿态')
  for (const id of ['FL', 'FR']) {
    const lifted = { ...p, [id + '.stance']: 0 }
    const before = rig.pose(lifted).cPose.slice()
    rig.pose({ ...lifted, [id + '.wind']: 97 })
    const side = id === 'FL' ? 0 : 1
    const delta = [0, 1].map(j =>
      Math.max(
        ...rig.controlInfo.map((q, i) =>
          q.leg === j && q.y < 0.12 ? Math.abs(rig.cPose[3 * i] - before[3 * i]) : 0
        )
      )
    )
    assert.ok(delta[side] > 0.5 && delta[1 - side] < 0.02, id + ' ' + delta)
  }
  const seated = pose('game/讨抱/0.71875')
  const raised = rig.pose(seated).cPose.slice()
  rig.pose({ ...seated, 'action.upright': 0 })
  assert.ok(raised.some((v, i) => Math.abs(v - rig.cPose[i]) > 0.45))
  same(rig.pose(p).cPose, cage, '复位')
})

test('新旧两版动作、全部通道和半独立耳的姿态与联动骨架基准一致', () => {
  for (const [id, expected] of marks) {
    const now = print(rig.pose(pose(id)))
    now.forEach((v, i) =>
      assert.ok(Math.abs(v - expected[i]) < 1e-8, `${id} 第 ${i} 项 ${v} / ${expected[i]}`)
    )
  }
})

test('姿态只取决于输入：与先前动作、另一只小猫和输入对象无关，母模与烘好的权重不变', () => {
  const tables = r =>
    [...r.art.fields.values()].flatMap(zones =>
      Object.values(zones)
        .flat()
        .map(z => z.rest)
    )
  const neutral = [rig.x0, rig.c0, rig.vol0, ...tables(rig), ...Object.values(rig.skins).map(s => s.rest)],
    before = neutral.map(a => a.slice()),
    other = new Rig(K, inverses)
  const list = marks.map(([id]) => pose(id))
  for (const [i, p] of list.entries()) {
    const input = { ...p }
    // The other rig works on something else in between, through the same modules.
    other.pose(list[(i + 4) % list.length])
    rig.pose(p)
    assert.deepEqual(p, input)
    const fresh = new Rig(K, inverses).pose(structuredClone(p))
    same(rig.cPose, fresh.cPose, marks[i][0] + ' 控制点')
    same(rig.xPose, fresh.xPose, marks[i][0] + ' 体积点')
    assert.deepEqual(rig.handles, fresh.handles)
    assert.deepEqual([rig.limited, rig.autoTailLift], [fresh.limited, fresh.autoTailLift])
  }
  neutral.forEach((a, i) => same(a, before[i], '静止数据被改动 ' + i))
})

test('后台线程打包、回传后的姿态与本地计算一致，缓冲可重复使用', () => {
  const worker = new Rig(K, inverses),
    page = new Rig(K, inverses)
  let buffer = new ArrayBuffer(bytesFor(worker))
  for (const id of ['game/站立/0.37', 'game/疾跑/0.37', 'game/坐姿/0.5', 'game/左翻滚/0.5', ...newPoses]) {
    const p = pose(id),
      packet = pack(worker.pose(structuredClone(p)), buffer)
    assert.ok(match(packet, p))
    restore(page, packet, p)
    rig.pose(p)
    same(page.cPose, rig.cPose, id)
    same(page.xPose, rig.xPose, id)
    assert.deepEqual(page.art.pads, rig.art.pads)
    assert.deepEqual(page.art.tailCenters, rig.art.tailCenters)
    assert.deepEqual(page.art.pelvis, rig.art.pelvis)
    buffer = packet.buffer
  }
})

test('手柄的单点变换与整批变换逐位一致，涵盖每一级形变和旧耳朵', () => {
  const { art } = rig,
    used = new Set()
  for (const id of ['通道偶', '通道奇', '半独立耳', 'game/疾跑/0.37', 'game/坐姿/0.5', ...newPoses]) {
    rig.pose(pose(id))
    for (const k of [
      'loaf',
      'upright',
      'leftSweep',
      'rightSweep',
      'perch',
      'sit',
      'nest',
      'stretch',
      'sacrum',
      'curl',
      'ribs',
      'bow',
      'arch',
      'saddle'
    ])
      if (art[k]) used.add(k)
    if (art.hug || art.cuddle || art.offset) used.add('hug')
    for (const [items, source] of [
      [rig.controlInfo, rig.cPose],
      [rig.nodeInfo, rig.xPose]
    ]) {
      const batch = source.slice()
      art.warp(items, batch)
      // Neighbours take the same path. Every third point covers all fields.
      for (let i = 0; i < items.length; i += 3) {
        const k = 3 * i,
          v = art.point(items[i], source[k], source[k + 1], source[k + 2])
        assert.deepEqual([v.x, v.y, v.z], [...batch.subarray(k, k + 3)], id + ' ' + i)
      }
    }
  }
  assert.equal(used.size, 15, '未触及 ' + [...used])
})

// One point after another, all its steps in a row, as the field was authored.
function neck(state, q, v) {
  let [a, b, c] = v
  const angle = state.lean * q.head * rad * 26,
    si = Math.sin(angle),
    co = Math.cos(angle)
  if (q.head > 0) {
    const dy = b - 0.51,
      dz = c + 0.115
    b = 0.51 + dy * co - dz * si + q.head * (state.headDy - 0.118 * state.lean)
    c = -0.115 + dy * si + dz * co + q.head * (state.headDz + 0.123 * state.lean)
  }
  if (!state.nod || q.y <= 0.34) return [a, b, c]
  const w = state.angular,
    { hub } = state,
    f = fade(q.y, 0.34, 0.65)
  let x = a - hub.x,
    y = b - hub.y,
    z = c - hub.z
  for (let i = 0; i < 7; i++) {
    const u = f * fade(hub.y + y + 0.31 * (hub.z + z), 0.36, 1.235)
    if (u <= 0) break
    const dx = w.y * z - w.z * y,
      dy = w.z * x - w.x * z,
      dz = w.x * y - w.y * x
    x += u * dx + 0.5 * u * u * (w.y * dz - w.z * dy)
    y += u * dy + 0.5 * u * u * (w.z * dx - w.x * dz)
    z += u * dz + 0.5 * u * u * (w.x * dy - w.y * dx)
  }
  return [x + hub.x, y + hub.y, z + hub.z]
}
function swing(ear, share, x, y, z) {
  const ease = t => {
    t = Math.min(1, Math.max(0, t))
    return t * t * (3 - 2 * t)
  }
  const lift = (ear.stand * (1 - 0.89 * ear.flop) * share) / 5
  for (let i = 0; i < 5; i++) {
    const l = Math.sqrt(x * x + y * y + z * z),
      u = ease((l - 0.967) / (1.258 - 0.967))
    if (!u) break
    const [A, B, C] = [ear.x * u, ear.y * u, ear.z * u]
    const dx = B * (z + 0.399) - C * (y - 0.565),
      dy = C * (x - 0.703) - A * (z + 0.399),
      dz = A * (y - 0.565) - B * (x - 0.703)
    const X = x + dx + 0.5 * (B * dz - C * dy),
      Y = y + dy + 0.5 * (C * dx - A * dz) + lift * u,
      Z = z + dz + 0.5 * (A * dy - B * dx)
    const r = Math.sqrt(X * X + Y * Y + Z * Z),
      a = Math.max(0, (l - r) / r) * (1 - ease((l - 0.984) / (1.27 - 0.984)))
    ;[x, y, z] = [X * (1 + a), Y * (1 + a), Z * (1 + a)]
  }
  return [x, y, z]
}
test('颈部和耳朵改为整批逐步推进后，与逐点推进逐位一致', () => {
  const { art } = rig
  for (const id of ['通道偶', '通道奇', 'game/喝水/0.37', 'game/跳跃/0.55']) {
    rig.pose(pose(id))
    const zones = art.fields.get(rig.controlInfo),
      now = rig.c0.slice()
    articulateNeck(art, zones, now)
    rig.controlInfo.forEach((q, i) =>
      assert.deepEqual(
        [...now.subarray(3 * i, 3 * i + 3)],
        neck(art, q, rig.c0.subarray(3 * i, 3 * i + 3)),
        id
      )
    )
    art.pinna.pair.forEach((ear, side) => {
      const zone = zones.wall[side],
        // Radii from the skull to far beyond the tip, across both limits.
        p = Float64Array.from(
          { length: 3 * zone.count },
          (_, i) => [0.5, 0.6, -0.3][i % 3] * (0.9 + (i % 97) / 60)
        ),
        start = p.slice()
      ear.swing(zone, p)
      for (let n = 0; n < zone.count; n++)
        assert.deepEqual(
          [...p.subarray(3 * n, 3 * n + 3)],
          swing(ear, zone.rest[n * zone.spec.width + 6], ...start.subarray(3 * n, 3 * n + 3)),
          id
        )
    })
  }
})

test('身体倾斜、逆矩阵末位不为一时，进出躯干坐标系的舍入与原式一致', () => {
  const { art } = rig,
    count = rig.controlInfo.length,
    // No point belongs to any field, so only the two changes of frame remain.
    empty = z =>
      Array.isArray(z)
        ? z.map(empty)
        : { ...z, count: 0, ids: new Uint16Array(0), rest: new Float64Array(2 * count) },
    zones = Object.fromEntries(Object.entries(art.fields.get(rig.controlInfo)).map(([k, z]) => [k, empty(z)]))
  let uneven = 0
  for (const roll of [-10, -5, 0, 5, 10]) {
    rig.pose({ ...defaults, 'action.lean': 20, 'root.pitch': -10, 'root.roll': roll, 'root.yaw': 30 })
    const e = art.inverse.elements,
      now = rig.c0.slice(),
      expected = rig.c0.slice(),
      v = new Vector3()
    if (e[15] !== 1) uneven++
    for (let i = 0; i < expected.length; i += 3) {
      const [x, y, z] = expected.subarray(i, i + 3)
      v.set(
        e[0] * x + e[4] * y + e[8] * z + e[12],
        e[1] * x + e[5] * y + e[9] * z + e[13],
        e[2] * x + e[6] * y + e[10] * z + e[14]
      )
        .applyMatrix4(art.root)
        .toArray(expected, i)
    }
    art.travel(zones.carry, expected)
    art.shape([], zones, now)
    same(now, expected, '侧倾 ' + roll)
  }
  assert.ok(uneven > 1, '没有遇到末位不为一的逆矩阵')
})

test('光顺的定长行与逐行除法一致，逆矩阵不引入额外的除法', () => {
  const rows = rig.art.smooth,
    links = new Links(rows),
    a = rig.c0.map((v, i) => v + 0.1 * Math.sin(i * 0.731)),
    b = a.slice(),
    expected = a.slice()
  assert.ok(links.regular > 0 && links.regular < links.count)
  for (const [i, w, row] of rows)
    for (let k = i; k < i + 3; k++) {
      let sum = 0
      for (const j of row) sum += a[j + k - i]
      expected[k] = a[k] + 0.7 * w * (sum / row.length - a[k])
    }
  links.smooth(a, b, 0.7)
  same(b, expected, '光顺')
  const m = new Matrix4().makeRotationX(0.41).setPosition(0.3, -1.2, 0.7).invert(),
    e = m.elements,
    x = rig.c0.slice(),
    y = rig.c0.slice(),
    v = new Vector3()
  transform(m, x)
  transform(m, y, 1 / e[15])
  for (let i = 0; i < x.length; i += 3) {
    const [p, q, r] = rig.c0.subarray(i, i + 3)
    assert.equal(x[i + 1], e[1] * p + e[5] * q + e[9] * r + e[13])
    assert.equal(y[i + 1], v.set(p, q, r).applyMatrix4(m).y)
  }
})
