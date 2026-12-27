// Rocks, furniture, posts and trellises between the lens and the kitten. The
// stations stand for kinds of obstacles all over the garden, each with a full
// orbit. A second count of the same frame with the opening shut proves that
// the views were in fact covered.
import assert from 'node:assert/strict'
import { open } from '#tools/qa/browser.mjs'
import { writeJson } from '#tools/lib/paths.mjs'
import { foregroundView } from '#tests/support/foreground-view.mjs'
import { checkTrees, treeSight } from '#tests/support/tree-view.mjs'

// Drawing units. `moving` is the first bearing of the continuous orbit.
const spots = [
  { name: '矮柜', at: [4, -58], moving: 2.4 },
  { name: '摇椅', at: [15, -61] },
  { name: '茶桌', at: [26, -63], moving: -0.8 },
  { name: '晒匾', at: [-14, -56], from: 15 },
  { name: '晾衣', at: [-19, -66] },
  { name: '篾作', at: [38, -49], from: 15 },
  { name: '廊柱', at: [28, -46], from: 18 },
  { name: '菜架', at: [-27.5, -56.7], from: 24 },
  { name: '东坡石前', at: [74, 26], moving: 0.2 },
  { name: '东坡石后', at: [77, 44], from: 15 },
  { name: '西石', at: [-80, -27], moving: 3.4 },
  { name: '清泉坡', at: [76.5, -26.3] },
  { name: '清泉潭前', at: [82, -46], from: 15 },
  { name: '东岸水中', at: [49.7, -23.9], from: 23, moving: 1.6 }
]
// Views with one known obstacle each, for the look of what gives way.
const forms = [
  { name: '矮柜', at: [4, -58], az: 184, zoom: 11.72, tilt: 0.15, ghost: true },
  { name: '摇椅与茶座', at: [15, -61], az: 40, zoom: 6.2, tilt: 0.15, ghost: true },
  { name: '晾衣与晒匾', at: [-20, -80], az: 20, zoom: 11.72, tilt: 0.12, ghost: true },
  { name: '篾篮', at: [43, -48.6], az: 5, zoom: 8, tilt: 0.12, ghost: true },
  { name: '房墙淡出', at: [4, -58], az: 184, zoom: 11.72, tilt: 0.15, ghost: true, room: 0.5 },
  { name: '东坡石', at: [74, 26], az: 24, zoom: 11.72, tilt: 0.107 },
  { name: '西石', at: [-80, -27], az: 250, zoom: 8, tilt: 0.107 },
  { name: '清泉石', at: [82, -46], az: 130, zoom: 19, tilt: 0.107 }
]
const sizes = { width: 420, height: 290, query: 'test=1&sync=1&clean=1' }
// Three pages share the stations. They only count pixels, no timing is taken.
const runs = await Promise.all(
  [0, 1, 2].map(async part => {
    const { p, b, errors, remote } = await open(sizes)
    try {
      const data = await p.evaluate(foregroundView, {
        spots: spots.filter((_, i) => i % 3 === part),
        forms: forms.filter((_, i) => i % 3 === part),
        zooms: [6.2, 11.72, 19, 28],
        step: 30,
        angle: 0.107
      })
      return { ...data, errors, remote }
    } finally {
      await b.close()
    }
  })
)
// Stems and limbs thin out by their own rule, in a page of their own.
const wood = await treeSight()
const views = runs.flatMap(r => r.views),
  motion = runs.flatMap(r => r.motion),
  shapes = runs.flatMap(r => r.shapes),
  gave = views.flatMap(v => v.gave.map(([name, gain]) => ({ name, gain, view: v }))),
  idle = gave.filter(g => g.gain < 0.004),
  covered = views.filter(v => v.shut < 0.5 * v.land),
  mean = views.reduce((s, v) => s + v.share / v.land, 0) / views.length,
  by = key => views.reduce((a, b) => (a[key] < b[key] ? a : b))
const worst = views.reduce((a, b) => (a.share / a.land < b.share / b.land ? a : b))
const text = v =>
  [v.name, v.zoom, v.az + '°', '可见', v.share.toFixed(3), '仅地形', v.land.toFixed(3)].join(' ')
console.log('机位', views.length, '原本过半被挡', covered.length, '去除水面与地形后均值', mean.toFixed(3))
console.log('最少轮廓', text(by('share')), '｜ 相对地形最差', text(worst))
for (const m of motion)
  console.log(
    m.name,
    '单帧跳变',
    m.jump.toFixed(3),
    '俯仰步长',
    m.pitch.toFixed(2) + '°',
    '家具淡化步长',
    m.fade.toFixed(3)
  )
console.log('家具让位', gave.length, '次，其中没有挡住小猫的', idle.length, '次')
for (const s of shapes)
  console.log(
    s.name,
    '残留',
    s.rest.toFixed(3),
    '相邻像素浓淡差 99%',
    s.step.toFixed(3),
    '起始差异',
    s.shift.toFixed(4),
    s.parts.join('、')
  )
if (process.argv[2])
  writeJson(process.argv[2], { views, motion, shapes, overview: runs.map(r => r.overview), wood })

const trees = checkTrees(wood)
console.log(
  '树干让位',
  trees.views,
  '机位，挡住小猫',
  trees.crossing,
  '｜ 最低可见',
  trees.seen[1].toFixed(3),
  '树形保留',
  trees.kept[0].toFixed(3),
  '最低连通',
  trees.joined[1].toFixed(3),
  '单帧跳变',
  trees.jump.toFixed(3)
)

for (const r of runs) {
  assert.deepEqual([...r.errors, ...r.remote], [])
  assert.equal(r.gl, 0)
  assert.deepEqual(r.overview, [0, 0], '全景不应剔除任何景物')
}
assert.equal(views.length, spots.length * 4 * 12)
assert.ok(covered.length > 40, '没有覆盖到真实遮挡 ' + covered.length)
assert.ok(
  views.every(v => v.full > 300),
  '轮廓太小，量测无效'
)
for (const v of views) {
  assert.ok(v.share > 0.5, '小猫被挡住 ' + text(v))
  assert.ok(v.share > 0.74 * v.land, '前景遮挡 ' + text(v))
}
assert.ok(mean > 0.94, '平均可见率 ' + mean)
for (const m of motion) {
  assert.ok(m.whole, '石头或家具整件消失 ' + m.name)
  assert.ok(m.jump < 0.06, '遮挡突跳 ' + m.name + ' ' + m.jump)
  assert.ok(m.pitch < 1.55, '镜头突抬 ' + m.name + ' ' + m.pitch)
  assert.ok(m.fade < 0.2, '家具淡化突变 ' + m.name + ' ' + m.fade)
}
// The look. A dithered or a cut hole has steps close to 1 between neighbours.
assert.equal(shapes.length, forms.length)
for (const s of shapes) {
  const { ghost } = forms.find(x => x.name === s.name),
    [low, high] = ghost ? [0.12, 0.78] : [0.5, 0.97]
  assert.ok(s.parts.length && s.n > 4000 && s.pairs > 4000, '近景没有让位的物件 ' + s.name)
  assert.ok(s.step < (ghost ? 0.24 : 0.34), '让位边缘生硬 ' + s.name + ' ' + s.step)
  assert.ok(s.rest > low && s.rest < high, '让位深浅不当 ' + s.name + ' ' + s.rest)
  assert.ok(s.shift < 0.03, '开始让位时变样 ' + s.name + ' ' + s.shift)
}
assert.ok(gave.length > 100, '家具没有让位 ' + gave.length)
assert.ok(idle.length < 0.1 * gave.length, '没挡住小猫也让位 ' + idle.length)
