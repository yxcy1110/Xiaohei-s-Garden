import { BIND_FORMAT, CLIP_FORMAT } from '#core/formats.mjs'
import { FPS, HZ } from '#core/time.mjs'
// 作者通道使用模型单位、角度和 24 fps 的帧号。事件与连续曲线分开保存。
import { faceGroups, facial } from './expressions.mjs'
import { addActionChannels } from './channels.mjs'
export const groups = {},
  fields = {},
  defaults = {}
export const feet = ['FL', 'FR', 'HL', 'HR']
function group(id, label, items) {
  const names = (groups[id] = { label, keys: [] })
  for (const [name, title, min, max, step = 1, value = 0, unit = step === 1 ? '°' : ''] of items) {
    const key = id + '.' + name
    fields[key] = { id, name, key, title, min, max, step, value, unit }
    defaults[key] = value
    names.keys.push(key)
  }
}
const rot = (x, y, z) => [
  ['pitch', '抬头', -x, x],
  ['yaw', '转向', -y, y],
  ['roll', '侧倾', -z, z]
]
const xyz = (x, y, z) => [
  ['x', '左右 X', -x, x, 0.001],
  ['y', '高度 Y', -y, y, 0.001],
  ['z', '前后 Z', -z, z, 0.001]
]
export const eventKey = k => ['event', 'anchor'].includes(fields[k]?.unit)
const torso = [
  ...xyz(0.115, 0.165, 0.14),
  ['pitch', '俯仰', -20, 20],
  ['yaw', '扭转', -25, 25],
  ['roll', '侧倾', -18, 18]
]
group('body', '身体', [
  ['depth', '下蹲深度', 0, 0.21, 0.001],
  ['squash', '压缩 / 伸展', -16, 16, 0.1, 0, '%'],
  ['width', '横向补偿', 0, 140, 1, 100, '%']
])
group('root', '全身总控', [
  ...xyz(2, 1.8, 2),
  ['yaw', '朝向', -180, 180],
  ['pitch', '俯仰', -45, 45],
  ['roll', '侧倾', -35, 35]
])
group('chest', '胸腔', torso)
group('hips', '骨盆', torso)
group('spine', '脊柱', [
  ['arch', '弓背', -0.055, 0.105, 0.001],
  ['side', '侧弯', -0.1, 0.1, 0.001],
  ['twist', '扭转', -20, 20]
])
group('head', '头部', [
  ['pinna', '耳根独立度', 0, 100, 1, 0, '%'],
  ['module', '头身分区保形', 0, 100, 1, 0, '%'],
  ['round', '脸颊保形', 0, 100, 1, 100, '%'],
  ['volume', '头部饱满', 0, 100, 1, 100, '%'],
  ['firm', '头部硬度', 0, 100, 1, 84, '%'],
  ...rot(32, 52, 28),
  ['nod', '绕头心俯仰', -43, 52],
  ['turn', '绕头心转向', -38, 38],
  ['cant', '绕头心侧倾', -32, 32],
  ['lift', '升降', -0.072, 0.09, 0.001],
  ['reach', '前伸', -0.085, 0.14, 0.001]
])
group('neck', '颈部', [
  ...rot(15, 22, 13),
  ['share', '分担转角', 0, 80, 1, 30, '%'],
  ['balance', '下颌支点', 0, 100, 1, 0, '%']
])
for (const [i, id] of feet.entries())
  group(id, ['左前爪', '右前爪', '左后爪', '右后爪'][i], [
    ['lock', '世界锁爪', 0, 1, 1, 1, 'event'],
    ['fk', '正向运动学', 0, 1, 1, 0, 'event'],
    ['pinX', '锁定基准 X', -4, 4, 0.001, 0, 'anchor'],
    ['pinY', '锁定基准 Y', -4, 4, 0.001, 0, 'anchor'],
    ['pinZ', '锁定基准 Z', -4, 4, 0.001, 0, 'anchor'],
    ['pinYaw', '锁定朝向', -360, 360, 0.01, 0, 'anchor'],
    ['x', '左右 X', -0.66, 0.66, 0.001],
    ['y', '抬爪 Y', -0.5, 1.35, 0.001],
    ['z', '前后 Z', -0.86, 0.86, 0.001],
    ['pole', i < 2 ? '肘外展' : '膝外展', -15, 68],
    ['yaw', '脚掌转向', -50, 50],
    ['pitch', '脚尖抬起', -30, 42],
    ['swing', '前摆增量', -95, 140, 0.1, 0, '°'],
    ['spread', '外展增量', -74, 90, 0.1, 0, '°'],
    ...(i < 2 ? [['wind', '向侧后蓄力', 0, 100, 1, 0, '%']] : []),
    ['hook', '收爪弧度', -78, 96, 0.1, 0, '°'],
    ['stride', '步幅增量', -42, 70, 1, 0, '%'],
    ['raise', '离地修正', -0.32, 0.48, 0.001],
    ['weight', '支撑权重', 0, 100, 1, 100, '%'],
    ['stance', '动作落爪', 0, 100, 1, 0, '%'],
    ['groundX', '着地 X', -96, 96, 0.001, 0, 'anchor'],
    ['groundZ', '着地 Z', -96, 96, 0.001, 0, 'anchor'],
    ['upper', '上段摆角', -140, 175, 0.1, 0, '°'],
    ['bend', '屈曲', 2, 145, 0.1, 35, '°'],
    ['side', '侧摆', -170, 170, 0.1, 0, '°']
  ])
for (const id of ['earL', 'earR'])
  group(id, id === 'earL' ? '左耳' : '右耳', [
    ['bulk', '耳廓厚度', -20, 50, 1, 0, '%'],
    ['stand', '竖耳高度', -0.16, 0.28, 0.001],
    ['fold', '向外折', -16, 27],
    ['flop', '耳尖前垂', 0, 100, 1, 0, '%'],
    ['sweep', '垂耳后收', -15, 100, 1, 0, '%'],
    ['tilt', '前后拨', -23, 24],
    ['turn', '转向', -22, 22],
    ['lag', '柔性跟随', 0, 100, 1, 65, '%']
  ])
group('tail', '整体弯向', [
  ['unit', '独立尾巴', 0, 1, 1, 0, 'event'],
  ['width', '尾巴粗细', 62, 110, 1, 100, '%'],
  ['extend', '竖尾伸展', -10, 28, 1, 0, '%'],
  ['root', '尾根角度', -32, 46],
  ['flow', '中线平滑', 0, 100, 1, 0, '%'],
  ['arc', '右弯 ↔ 左弯', -100, 100, 1, -100, '%'],
  ['drape', '垂尾弧度', 0, 100, 1, 0, '%'],
  ['tuck', '尾尖回钩', -32, 100]
])
for (let i = 1; i <= 3; i++)
  group('tail' + i, ['尾根', '尾中', '尾尖'][i - 1], [
    ['up', '上抬', i === 1 ? -12 : -34, i === 1 ? 60 : 50],
    ['side', '左右摆', -40, 40],
    ['curl', '卷曲', -36, 36],
    ['lag', '柔性跟随', 0, 100, 1, 30 + i * 18, '%']
  ])
addActionChannels(group)
for (const [id, [label, items]] of Object.entries(faceGroups)) group(id, label, items)
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
export const smooth = t => t * t * (3 - 2 * t)
export function channel(key, value) {
  const f = fields[key]
  return clamp(value, f.min, f.max)
}
export function makeClip(depth = 0.165) {
  const m = {
    format: CLIP_FORMAT,
    bind: BIND_FORMAT,
    name: '站立 · 下蹲 · 起身',
    fps: FPS,
    end: 24,
    camera: { yaw: -43, elevation: 9, zoom: 1, view: 'home' },
    reference: null,
    interpolation: 'smooth',
    curves: {},
    contacts: {},
    expressions: {},
    grabEvents: [],
    physics: { enabled: true, softness: 0.73, hz: HZ },
    markers: [
      [0, '站立'],
      [12, '下蹲'],
      [24, '起身']
    ]
  }
  const mid = {
    'body.depth': depth,
    'body.squash': -4,
    'hips.z': -0.025,
    'chest.z': 0.028,
    'spine.arch': 0.037,
    'head.pitch': 5,
    'head.reach': 0.042,
    'neck.pitch': -2,
    'earL.fold': 7,
    'earR.fold': 7,
    'tail1.up': 37,
    'tail2.up': -5,
    'tail3.up': -16
  }
  for (const f of feet) {
    mid[f + '.pole'] = f[0] === 'F' ? 24 : 28
    m.contacts[f + '.lock'] = [
      [0, 1],
      [12, 1],
      [24, 1]
    ]
  }
  for (const [k, v] of Object.entries(mid))
    m.curves[k] = [
      [0, defaults[k]],
      [12, v],
      [24, defaults[k]]
    ]
  m.curves['tail.drape'] = [
    [0, 100],
    [12, 15],
    [24, 100]
  ]
  return m
}
export function centeredClip() {
  const m = makeClip()
  m.name = '居中尾 · 站立 · 下蹲 · 起身'
  m.curves['tail.arc'] = [
    [0, 0],
    [12, 0],
    [24, 0]
  ]
  m.camera = { yaw: -144, elevation: 14, zoom: 1 }
  return m
}
export function sweepClip() {
  const m = makeClip()
  m.end = 48
  m.name = '居中 · 左弯 · 居中 · 右弯 · 居中'
  m.markers = [
    [0, '居中'],
    [12, '猫左'],
    [24, '居中'],
    [36, '猫右'],
    [48, '居中']
  ]
  m.camera = { yaw: 180, elevation: 12, zoom: 1 }
  m.curves = {
    'tail.arc': [
      [0, 0],
      [12, 100],
      [24, 0],
      [36, -100],
      [48, 0]
    ],
    'tail.drape': [
      [0, 100],
      [48, 100]
    ]
  }
  m.contacts = Object.fromEntries(feet.map(id => [id + '.lock', [[0, 1]]]))
  return m
}
export const methods = ['smooth', 'linear', 'step', 'auto', 'curve']
function difference(a, b, key) {
  const delta = b[1] - a[1]
  return key === 'root.yaw' ? ((delta + 540) % 360) - 180 : delta
}
// Shape-preserving cubic Hermite interpolation. Handles are stored as signed
// value-per-frame slopes, so moving a key in time never reverses an interval.
export function tangent(rows, i, side, key, method) {
  const r = rows[i],
    p = rows[i - 1],
    n = rows[i + 1]
  if (!r) return 0
  const left = p ? difference(p, r, key) / (r[0] - p[0]) : 0
  const right = n ? difference(r, n, key) / (n[0] - r[0]) : 0
  if (method === 'curve' && Number.isFinite(r[side < 0 ? 3 : 4])) return r[side < 0 ? 3 : 4]
  if (method === 'linear') return side < 0 ? left : right
  if (!['auto', 'curve'].includes(method)) return 0
  if (!p || !n) return p ? left : right
  if (left * right <= 0) return 0
  const h0 = r[0] - p[0],
    h1 = n[0] - r[0]
  return (3 * (h0 + h1)) / ((2 * h1 + h0) / left + (2 * h0 + h1) / right)
}
export function sampleTrack(rows, t, key, interp = 'smooth') {
  if (!rows?.length) return defaults[key]
  if (t <= rows[0][0]) return rows[0][1]
  // First key strictly after t. Exact contact keys belong to the new
  // interval even on very long stitched takes.
  let j = 1,
    end = rows.length
  while (j < end) {
    const mid = (j + end) >>> 1
    if (rows[mid][0] <= t) j = mid + 1
    else end = mid
  }
  const a = rows[j - 1],
    b = rows[j]
  if (!b || eventKey(key) || a[2] === 'step') return a[1]
  const dt = b[0] - a[0],
    u = (t - a[0]) / dt,
    mode = a[2] || interp
  let v = a[1] + difference(a, b, key) * (mode === 'linear' ? u : smooth(u))
  if (mode === 'curve' || mode === 'auto') {
    const ta = tangent(rows, j - 1, 1, key, mode),
      tb = tangent(rows, j, -1, key, mode)
    v += dt * u * (1 - u) * ((1 - u) * ta - u * tb)
  }
  if (key !== 'root.yaw') return channel(key, v)
  return Math.abs(v) > 180 ? ((((v + 180) % 360) + 360) % 360) - 180 : v
}
export function sample(m, t) {
  const pose = { ...defaults }
  for (const dict of [m.curves, m.contacts, m.expressions])
    for (const key in dict) pose[key] = sampleTrack(dict[key], t, key, m.interpolation)
  return pose
}
export function track(m, key) {
  return eventKey(key) ? m.contacts : facial(key) ? m.expressions : m.curves
}
export function put(m, key, t, value, create = true) {
  const dict = track(m, key),
    v = channel(key, value)
  let rows = dict[key]
  if (!rows) {
    if (!create) return
    // A newly edited channel has neutral boundaries at the existing poses.
    rows = dict[key] = keyframes(m).map(frame => [frame, defaults[key]])
  }
  const row = rows.find(row => row[0] === t)
  if (row) row[1] = v
  else {
    rows.push([t, v])
    rows.sort((a, b) => a[0] - b[0])
  }
}
export function keyframes(m) {
  return [
    ...new Set(
      [
        ...Object.values(m.curves),
        ...Object.values(m.contacts),
        ...Object.values(m.expressions || {})
      ].flatMap(r => r.map(x => x[0]))
    )
  ].sort((a, b) => a - b)
}
export function validate(m) {
  if (
    !m ||
    m.format !== CLIP_FORMAT ||
    m.bind !== BIND_FORMAT ||
    m.fps !== FPS ||
    !Number.isInteger(m.end) ||
    m.end < 1 ||
    m.end > 2400
  )
    throw Error('动作版本、帧数或母模不匹配')
  if (
    !m.physics ||
    m.physics.hz !== HZ ||
    typeof m.physics.enabled !== 'boolean' ||
    !Number.isFinite(m.physics.softness) ||
    m.physics.softness < 0 ||
    m.physics.softness > 1
  )
    throw Error('物理配置无效')
  for (const [key, min, max] of [
    ['gravity', 12, 38],
    ['friction', 0, 1.2],
    ['rebound', 0, 1]
  ])
    if (
      m.physics[key] !== undefined &&
      (!Number.isFinite(m.physics[key]) || m.physics[key] < min || m.physics[key] > max)
    )
      throw Error('物理参数超出范围')
  if (
    typeof m.name !== 'string' ||
    m.name.length > 80 ||
    !['linear', 'smooth', 'auto'].includes(m.interpolation)
  )
    throw Error('名称或插值设置无效')
  if (
    m.range != null &&
    (!Array.isArray(m.range) ||
      m.range.length !== 2 ||
      !m.range.every(Number.isInteger) ||
      m.range[0] < 0 ||
      m.range[1] > m.end ||
      m.range[0] >= m.range[1])
  )
    throw Error('循环区间无效')
  if (
    m.markers != null &&
    (!Array.isArray(m.markers) ||
      m.markers.length > m.end + 1 ||
      m.markers.some(
        r =>
          !Array.isArray(r) ||
          !Number.isInteger(r[0]) ||
          r[0] < 0 ||
          r[0] > m.end ||
          typeof r[1] !== 'string' ||
          r[1].length > 80
      ))
  )
    throw Error('帧标记无效')
  if (m.expressions === undefined) m.expressions = {}
  for (const [i, d] of [m.curves, m.contacts, m.expressions].entries()) {
    if (!d || typeof d !== 'object' || Array.isArray(d)) throw Error('缺少曲线或接触事件')
    for (const [k, r] of Object.entries(d)) {
      if (
        !Object.hasOwn(fields, k) ||
        eventKey(k) !== (i === 1) ||
        facial(k) !== (i === 2) ||
        !Array.isArray(r) ||
        r.length > m.end + 1
      )
        throw Error('未知通道或类型不符 ' + k)
      let prev = -1
      for (const row of r) {
        if (!Array.isArray(row) || row.length < 2 || row.length > 5) throw Error('关键帧结构错误')
        const [t, v, method] = row
        if (
          !Number.isInteger(t) ||
          t <= prev ||
          t > m.end ||
          !Number.isFinite(v) ||
          v !== channel(k, v) ||
          (fields[k].unit === 'event' && !Number.isInteger(v)) ||
          (method != null && !methods.includes(method)) ||
          row.slice(3).some(v => v !== null && (!Number.isFinite(v) || Math.abs(v) > 10000))
        )
          throw Error('错误的帧或数值 ' + k)
        prev = t
      }
    }
  }
  return m
}
