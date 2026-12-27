// One offline view of the last full sweep. Diagnostics are linked only when
// their producer passed and the files belong to this run.
import fs from 'node:fs'
import { climateGallery } from './climate.mjs'
import { read, write, json, report, isMain } from '#tools/lib/paths.mjs'

const groups = {
  core: '构建与基础能力',
  integration: '自主、寻路与回放',
  physics: '动作与接触',
  browser: '离线操作',
  render: '场景与性能'
}
const names = {
  unit: '单元测试与原件校验',
  build: '离线页面构建',
  'integration/build': '无缓存构建与链接',
  autonomy: '连续自主活动、上岸、绕路与屋檐避雨',
  attention: '动态注视',
  camera: '桥面、岸边、手动转镜与穿梭构图',
  navigation: '常规寻路',
  'navigation-rocks': '岩石附近寻路',
  'navigation-arch': '拱桥上下寻路',
  stones: '跳石与落点',
  'replay-bowl': '饭碗、剩饭和看完录像后的那一碗',
  'replay-coin': '0.5 旧记录里的铜钱表演',
  'replay-things': '半空、嘴里和吃到一半的东西',
  'replay-acts': '表演、受惊和跳切中途开录',
  'replay-course': '换了喜好仍照原记录走',
  'replay-sound': '回放时的声音次数与位置',
  'replay-visit': '回放后保留本次的种子与记忆',
  'replay-seek': '小步拖动时间轴',
  'physics/stand': '站姿恢复与体积',
  'rig-regression': '关键姿势与四肢控制',
  pressure: '按压与邻近接触',
  pickup: '整只提起、落地和回弹',
  arch: '桥洞提放',
  environment: '环境互动',
  drinking: '河岸喝水、舌尖触点与眼睛离水距离',
  'physics/swat': '右前爪触球与玩伴回应',
  'physics/buddy': '小伙伴接触',
  'physics/companion-endurance': '小伙伴跟随与逐步接触检查',
  'buddy-reversal': '急转时与小伙伴的间距',
  'offer-contact': '嘴、鼻、爪碰到食物和玩具',
  library: '全动作库逐帧复测',
  routes: '两种物理模式下逐步移动',
  entrance: '双击直达小院、自主时拦下直接操控',
  'physics-switch': '软体物理开关、记住选择与看完回放还原',
  home: '双击入口、作品页、影片和同帧定位',
  finder: '开场镜头、全景往返与窄屏点按',
  hints: '默认不写出行为，开关与保存',
  toys: '七张玩具卡与一处提示',
  offers: '鼠标、键盘、触屏投放与双指',
  keepsake: '自主时记录互动与保存',
  sound: '开声、分组音量、并发与没有音频设备',
  'sound-entry': '进院后第一下就点声音按钮',
  tape: '整段录制、导出、换一份页面读回',
  'example-resume': '看完示范接着原来的事',
  'browser/catchup': '桥边跳跃补步、帧间插值与拾取',
  'stick-actions': '双指跑跳、连续起落、取消与录放',
  daylight: '时段切换、录制与跳转',
  manuals: '离线手册和动作下载',
  english: '英文游戏界面与移动端交互',
  'browser/stand': '站姿三视图拖动',
  studio: '摆姿、录制、保存和回读',
  exchange: '游戏与动作室交换',
  examples: '演示录像与接管',
  'browser/buddy': '小伙伴模式',
  underpass: '桥下通行',
  weather: '天气与风格切换',
  life: '自主决策、找空地、小游戏和操作回放',
  graphics: '四档画质、保存设置与竖屏互动',
  outdoors: '逗猫棒拖动、船椅碰撞与起跳落雪',
  eyes: '瞳孔内部与花粉遮挡',
  precipitation: '雨雪远近覆盖、绕镜与室外遮挡',
  stability: '草地闪烁圈、菜地深度、湖面转光、墨门和岸边遮挡',
  foreground: '山石与院落家具前的镜头避让',
  butterflies: '蝴蝶飞行与停靠',
  meadow: '草叶与花的远近受力',
  water: '湖面流动与涟漪',
  framing: '全景构图与背景',
  lamplight: '灯影、过曝与湿石反光',
  nightfall: '晨雾、夜色、院灯与透明背景',
  seasons: '落叶、落果与岸冰',
  playthings: '玩具受光、落点圈与倒影',
  gate: '墨门全黑与边缘',
  coats: '四种小猫画法、切换与记忆',
  warmup: '进院后不再编译着色器',
  recovery: '画面中断后重建材质、保留录制与回放位置',
  'resource-cycles': '反复切场后的内存与显存对象',
  performance: '帧耗时采样',
  'mobile-cost': '手机视口的画帧率、逐遍绘制与 CPU 占用'
}
// Null for a check nobody has named yet. The unit test points at it.
export const checkName = label => names[label] || names[label.split('/').at(-1)] || null
const esc = v =>
  String(v).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const duration = s =>
  s >= 60 ? Math.floor(s / 60) + ' 分 ' + Math.floor(s % 60) + ' 秒' : s.toFixed(1) + ' 秒'
const fileName = '验收报告.html'
const percent = (v, digits = 1) => (100 * v).toFixed(digits) + '%'
const mean = (rows, key) => rows.reduce((sum, r) => sum + r[key], 0) / rows.length
// Every ratio lies within 0 to 1. One missing or out-of-range row voids the
// whole column, so a broken probe cannot turn into a plausible percentage.
const measured = (rows, key) =>
  Array.isArray(rows) &&
  rows.length > 0 &&
  rows.every(r => Number.isFinite(r?.[key]) && r[key] >= 0 && r[key] <= 1)
const place = (lead, row) => (row.name ? [lead + row.name] : [])
const filled = list => Array.isArray(list) && list.length > 0
const count = n => Number.isInteger(n) && n > 0
const touches = d => d.rows.flatMap(r => r?.contacts ?? [])
const mebibytes = n => (n > 0 ? '+' : '') + (n / 1048576).toFixed(2) + ' MiB'

// During loading the probe samples [frames, tick, ready]. In play, it keeps
// each loss and the final restored frame, even across repeated interruptions.
function recoveryGap(row) {
  const before = row?.losses?.[0]?.tick ?? row?.before?.[1],
    after = row?.after?.tick ?? row?.after?.[1]
  return Number.isInteger(before) && Number.isInteger(after) ? Math.abs(after - before) : NaN
}

function cards(get) {
  const rows = []
  function metric(label, name, title, value, note, available = () => true) {
    const data = get(label, name)
    if (!data || !available(data)) return
    rows.push(
      `<div><dt><a href="${name}.json">${title}</a></dt><dd>${esc(value(data))}</dd><small>${esc(note(data))}</small></div>`
    )
  }
  metric(
    'physics/library',
    'physics/full-clips',
    '双模式姿势检查',
    d => (d.counts.rig.poses + d.counts.soft.poses).toLocaleString('zh-CN') + ' 帧',
    d =>
      d.clips +
      ' 个动作 · 穿越 ' +
      (d.counts.rig.pairs + d.counts.soft.pairs) +
      ' · 翻转 ' +
      (d.counts.rig.flips + d.counts.soft.flips)
  )
  metric(
    'routes',
    'physics/routes',
    '带物理的最大着地滑移',
    d => (d.soft.maxSlide * 160).toFixed(2) + ' 毫米',
    d => d.soft.routes + ' 条路线 · ' + d.soft.worst.maxSlide
  )
  metric(
    'routes',
    'physics/routes',
    '带物理的最大体积偏差',
    d => d.soft.maxVol.toFixed(2) + '%',
    d => '闭合网格 · ' + d.soft.worst.maxVol
  )
  metric(
    'render/performance',
    'render/performance',
    '帧间隔 P95 上限',
    d => Math.max(...d.places.map(p => p.p95)).toFixed(1) + ' 毫秒',
    d => d.width + ' × ' + d.height + ' · ' + d.places.length + ' 组局部采样'
  )
  metric(
    'render/performance',
    'render/performance',
    '停顿后追上动作',
    d => (d.recovery.recovered === null ? '未追上' : Math.round(d.recovery.recovered) + ' 毫秒'),
    d => '含模拟停顿 ' + d.recovery.delay + ' 毫秒 · 最多补算 ' + d.recovery.maxSteps + ' 步/帧',
    d => !!d.recovery
  )
  metric(
    'physics/swat',
    'physics/swat',
    '右前爪接触最大偏差',
    d => d.worst.toFixed(2) + ' 毫米',
    d => d.rows.length + ' 组碰爪与传球 · 含纯骨骼和软体'
  )
  metric(
    'physics/companion-endurance',
    'physics/endurance/2-1min',
    '小伙伴意外接触',
    d => d.hits + ' 步',
    d =>
      d.start +
      ' · ' +
      d.steps.toLocaleString('zh-CN') +
      ' 步模拟 · ' +
      d.probes.toLocaleString('zh-CN') +
      ' 次网格检查'
  )
  metric(
    'integration/stones',
    'integration/stones',
    '跳石辅助落点',
    d => d.stats.assisted + ' / ' + d.stats.count,
    d => '意外落点 ' + d.stats.unexpected
  )
  metric(
    'physics/pickup',
    'physics/M2-整只提放-20轮',
    '提放与恢复',
    d => d.summary.checks.toLocaleString('zh-CN') + ' 步',
    d => d.summary.groups + ' 组 · 时间倒退 ' + d.summary.rewinds
  )
  metric(
    'browser/life',
    'browser/life',
    '小猫日常与游戏',
    d => d.routes.length + ' 条路线',
    d => d.captured.length + ' 处定位一致 · ' + d.routes.filter(r => r.moved).length + ' 条先找空地'
  )
  metric(
    'integration/autonomy',
    'integration/autonomy',
    '小猫连续自主活动',
    d => Math.round(d.summary.ticks / 7200) + ' 分钟',
    d =>
      d.summary.events.length +
      ' 次选择 · ' +
      Object.keys(d.summary.feelings).length +
      ' 种心情 · 异常 ' +
      d.summary.errors.length
  )
  metric(
    'physics/drinking',
    'physics/drinking',
    '舌尖与水面最大偏差',
    d => (d.results.miss[1] * 160).toFixed(2) + ' 毫米',
    d =>
      d.samples.reduce((n, s) => n + s.rows.length, 0) +
      ' 次接触 · 眼睛距水面至少 ' +
      (d.results.eye[0] * 160).toFixed(1) +
      ' 毫米'
  )
  metric(
    'browser/graphics',
    'browser/graphics',
    '画质切换与重载',
    d => new Set(d.rows.map(r => r.selected)).size + ' 档',
    d => d.rows.length + ' 次切换 · 竖屏横向溢出 ' + d.phone.overflow + ' 像素'
  )
  metric(
    'browser/outdoors',
    'browser/outdoors',
    '船身与摇椅接触',
    d => d.impacts.filter(r => r.hits === 1).length + ' / ' + d.impacts.length + ' 次',
    d => '每次触碰单次响应 · 冬景枝雪 ' + d.boughs.find(q => q.preset === '初雪').flakes + ' 片'
  )
  metric(
    'render/eyes',
    'render/eyes',
    '瞳孔内花粉亮度差',
    d => Math.max(...d.rows.map(r => r.change)).toFixed(1) + ' / 255',
    d => d.rows.length + ' 组距离与姿势 · 含起跳和委屈'
  )
  metric(
    'render/precipitation',
    'render/precipitation',
    '雨雪实际画面覆盖',
    d => d.rows.map(r => r.sweep.length + r.orbit.length).reduce((a, b) => a + b, 0) + ' 组机位',
    d =>
      d.rows
        .map(r => r.sky + ' 最低 ' + Math.min(...r.sweep.concat(r.orbit).map(o => o.cover)).toFixed(2) + '%')
        .join(' · ')
  )
  metric(
    'render/stability',
    'render/stability',
    '草地两圈额外帧差峰值',
    d => Math.max(...d.grass.flatMap(g => [g.motion[7], g.motion[14]])).toFixed(2) + ' / 765',
    d => d.grass.length + ' 档固定镜头 · 同帧风场下三个色道绝对差之和的均值'
  )
  metric(
    'integration/camera',
    'integration/camera',
    '河岸镜头最大俯仰变化',
    d => d.shore.pitch.toFixed(2) + '° / 帧',
    d =>
      d.shore.tested.toLocaleString('zh-CN') +
      ' 条模拟路径 · 每秒 60 帧 · 含 ' +
      d.shore.orbit.toLocaleString('zh-CN') +
      ' 次转镜',
    d => d.shore
  )
  metric(
    'render/stability',
    'render/stability',
    '喝水时正脸嘴边最少可见',
    d => (100 * Math.min(...d.banks.filter(r => r.mouth != null).map(r => r.mouth))).toFixed(1) + '%',
    d =>
      d.banks.length +
      ' 组机位 · 全身轮廓平均可见 ' +
      ((100 * d.banks.reduce((sum, r) => sum + r.share, 0)) / d.banks.length).toFixed(1) +
      '%',
    d => d.banks?.some(r => r.mouth != null)
  )
  metric(
    'render/stability',
    'render/stability',
    '石桥最大遮挡比例',
    d => percent(Math.max(...d.bridge.views.map(r => r.hidden))),
    d => {
      const { views, kept } = d.bridge
      const worst = views.reduce((a, r) => (r.hidden > a.hidden ? r : a))
      const notes = [views.length + ' 组石桥机位，不计其他景物', ...place('遮挡最多的是', worst)]
      if (measured(kept, 'holes')) {
        const most = Math.max(...kept.map(r => r.holes))
        notes.push('桥面、桥洞与全景保留对照 ' + kept.length + ' 组，像素差最多 ' + percent(most, 2))
      }
      if (d.banks?.length) notes.push(d.banks.length + ' 组饮水机位另算，统计全部景物遮挡')
      return notes.join(' · ')
    },
    d => measured(d.bridge?.views, 'hidden')
  )
  metric(
    'render/foreground',
    'render/foreground',
    '前景遮挡下的最低可见比例',
    d => percent(Math.min(...d.views.map(r => r.share))),
    d => {
      const worst = d.views.reduce((a, r) => (r.share < a.share ? r : a))
      const notes = [
        d.views.length + ' 组前景机位',
        ...place('可见最少的是', worst),
        '平均可见 ' + percent(mean(d.views, 'share'))
      ]
      if (measured(d.views, 'shut')) notes.push('关掉避让平均 ' + percent(mean(d.views, 'shut')))
      if (measured(d.views, 'land')) notes.push('只留地形和水面平均 ' + percent(mean(d.views, 'land')))
      return notes.join(' · ')
    },
    d => measured(d.views, 'share')
  )
  metric(
    'render/meadow',
    'render/草甸检验',
    '全景可见草叶',
    d => d.orbit.at(-1).grass.blades.toLocaleString('zh-CN') + ' 片',
    d => '远景保留 ' + d.orbit.at(-1).flowers.shown + ' 组花'
  )
  metric(
    'render/water',
    'render/water',
    '游泳尾波影响面积',
    d => d.wakes.swim.可见像素.toLocaleString('zh-CN') + ' 像素',
    d => '入水环波 ' + d.wakes.ring.可见像素.toLocaleString('zh-CN') + ' 像素'
  )
  metric(
    'browser/entrance',
    'browser/entrance',
    '自主时拦下的直接操控',
    d => d.直接操控被拦下.按键 + ' 组按键',
    d =>
      [
        '另有点地 ' + d.直接操控被拦下.点地 + ' 次、抓取 ' + d.直接操控被拦下.抓取 + ' 次',
        ...(Array.isArray(d.窄屏) ? ['窄屏 ' + d.窄屏.join('、')] : [])
      ].join(' · '),
    d => count(d.直接操控被拦下?.按键) && count(d.直接操控被拦下.点地) && count(d.直接操控被拦下.抓取)
  )
  metric(
    'browser/hints',
    'browser/hints',
    '关着行为提示时的文字检查',
    d => d.久看.取样 + ' 次',
    d => '期间出现 ' + d.久看.五分钟内不同行为 + ' 种行为，页面和读屏都没有写出来',
    d => count(d.久看?.取样) && count(d.久看.五分钟内不同行为)
  )
  metric(
    'browser/offers',
    'browser/offers',
    '玩具投放实操',
    d => d.checks.length + ' 组',
    d => '含 ' + d.checks.filter(r => /手机|指|触屏/.test(r.name)).length + ' 组触屏与双指',
    d => Array.isArray(d.checks) && d.checks.length > 0 && d.checks.every(r => typeof r?.name === 'string')
  )
  metric(
    'browser/tape',
    'browser/tape',
    '录制、导出、换页读回',
    d => d.seen.length + ' 处一致',
    d => d.steps.toLocaleString('zh-CN') + ' 步 · 随机跳转 ' + d.jumps.length + ' 次 · 文件 ' + d.kb + ' KB',
    d => filled(d.seen) && filled(d.jumps) && count(d.steps) && count(d.kb)
  )
  metric(
    'browser/sound',
    'browser/sound',
    '声音最密时的峰值',
    d => d.离线混音.crowd.peak.toFixed(2),
    d => '满幅为 1 · 同时最多 ' + d.去重与并发.同时发声 + ' 个声音 · 没有音频设备也能玩',
    d =>
      Number.isFinite(d.离线混音?.crowd?.peak) &&
      count(d.去重与并发?.同时发声) &&
      d.缺少条件时?.无音频仍可玩 === true
  )
  metric(
    'physics/offer-contact',
    'physics/offer-contact',
    '嘴、鼻、爪离物件表面最远',
    d => (160 * Math.max(...touches(d).map(c => c.off))).toFixed(1) + ' 毫米',
    d =>
      touches(d).length +
      ' 次接触 · ' +
      new Set(d.rows.map(r => r.kind)).size +
      ' 种物件 · 最多压入 ' +
      (160 * Math.max(0, ...touches(d).map(c => -c.off))).toFixed(1) +
      ' 毫米',
    d => filled(d.rows) && filled(touches(d)) && touches(d).every(c => Number.isFinite(c?.off))
  )
  metric(
    'render/gate',
    'render/gate',
    '墨门圆口最亮处',
    d => Math.max(...d.rows.map(r => r.brightest)) + ' / 255',
    d => d.rows.length + ' 处地面与画风 · ' + d.rows.map(r => r.name).join('、'),
    d => filled(d.rows) && d.rows.every(r => Number.isFinite(r?.brightest))
  )
  metric(
    'render/nightfall',
    'render/nightfall',
    '夜里小猫与背景的亮度差',
    d => Math.round(d.read.ground - d.read.coat) + ' / 255',
    d =>
      '眼白 ' +
      Math.round(d.read.eye) +
      ' · 黑毛 ' +
      Math.round(d.read.coat) +
      ' · 载入后新编译 ' +
      d.cost.late,
    d => [d.read?.ground, d.read?.coat, d.read?.eye, d.cost?.late].every(Number.isFinite)
  )
  metric(
    'render/seasons',
    'render/seasons',
    '跑过卷起落叶',
    d => d.leaves.run.gusts + ' 次',
    d =>
      '停稳后新增 ' +
      (d.leaves.later.gusts - d.leaves.halt.gusts) +
      ' 次 · 落果 ' +
      (d.fruit.before - d.fruit.after) +
      ' 颗 · 涉水裂冰 ' +
      d.wade.cracks +
      ' 次',
    d =>
      [d.leaves?.run?.gusts, d.leaves?.halt?.gusts, d.leaves?.later?.gusts].every(Number.isFinite) &&
      [d.fruit?.before, d.fruit?.after, d.wade?.cracks].every(Number.isFinite)
  )
  metric(
    'render/warmup',
    'render/warmup',
    '进院后才编译的着色器',
    d => d.play.late.length + d.tour.late.length + ' 个',
    d => d.coverage.names.length + ' 种天气 · 程序 ' + d.tour.programs + ' 个',
    d => Array.isArray(d.play?.late) && Array.isArray(d.tour?.late) && filled(d.coverage?.names)
  )
  metric(
    'render/recovery',
    'render/recovery',
    '画面中断前后的最大步数差',
    d => Math.max(...d.results.map(recoveryGap)) + ' 步',
    d => d.results.length + ' 组中断与恢复',
    d => filled(d.results) && d.results.every(row => Number.isFinite(recoveryGap(row)))
  )
  metric(
    'render/resource-cycles',
    'render/resource-cycles',
    '连续走动后堆内存变化',
    d => mebibytes(d.summary.travel.usedSize.net),
    d =>
      '换场 ' +
      d.cycles +
      ' 轮后 ' +
      mebibytes(d.summary.changes.usedSize.net) +
      ' · 往返 ' +
      d.summary.returns +
      ' 次 · 强制回收后读数',
    d =>
      Number.isFinite(d.summary?.travel?.usedSize?.net) && Number.isFinite(d.summary?.changes?.usedSize?.net)
  )
  metric(
    'render/performance',
    'render/performance',
    '双击进院后的帧间隔 P95',
    d => Math.max(...d.visit.parts.map(r => r.p95)).toFixed(1) + ' 毫秒',
    d => {
      const slow = d.visit.parts.reduce((a, r) => (r.worst > a.worst ? r : a))
      return (
        d.visit.parts.map(r => r.name).join('、') +
        ' · 最长 ' +
        slow.worst.toFixed(1) +
        ' 毫秒，出现在' +
        slow.name
      )
    },
    d => filled(d.visit?.parts) && d.visit.parts.every(r => Number.isFinite(r?.p95 + r?.worst))
  )
  return rows.length ? '<h2>量测结果</h2><dl>' + rows.join('') + '</dl>' : ''
}

export function renderResults(
  run,
  { get: load = () => null, exists = () => false, preview = () => null } = {}
) {
  const { stage, total, seconds, checks } = run
  const get = (label, name) => (checks.some(q => q.label === label && q.ok) ? load(label, name) : null)
  const pass = checks.filter(q => q.ok).length
  const ok = stage === 'complete' && run.ok && total === pass && pass === checks.length
  const status = ok ? '全部通过' : stage === 'complete' ? '未通过' : '尚未完成'
  const parts = Object.fromEntries(Object.keys(groups).map(k => [k, []]))
  for (const q of checks) {
    const [prefix] = q.label.split('/')
    const key =
      q.label === 'integration/build'
        ? 'core'
        : prefix === 'routes'
          ? 'physics'
          : Object.hasOwn(groups, prefix)
            ? prefix
            : 'core'
    parts[key].push({ ...q, name: checkName(q.label) || q.label })
  }
  const details = Object.entries(parts)
    .map(([key, items]) => {
      if (!items.length) return ''
      const n = items.filter(t => t.ok).length
      const rows = items
        .map(r => {
          const log = /^logs\/[\w-]+\.log$/.test(r.log) && exists(r.log)
          const title = esc(r.name)
          const link = log ? `<a href="${r.log}">${title}</a>` : title
          return `<tr><th scope="row">${link}${r.error ? '<pre>' + esc(r.error) + '</pre>' : ''}</th><td>${Number.isFinite(r.seconds) ? duration(r.seconds) : '—'}</td><td class="${r.ok ? 'ok' : 'bad'}">${r.ok ? '通过' : '失败'}</td></tr>`
        })
        .join('')
      return `<details ${n < items.length || key === 'physics' ? 'open' : ''}><summary><span>${groups[key]}</span><small>${n} / ${items.length}</small></summary><table><tbody>${rows}</tbody></table></details>`
    })
    .join('')
  const date = new Date(run.started).toLocaleString('zh-CN', { hour12: false })
  return `<!doctype html>
<html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>小猫工作室 · 验收报告</title><style>${read('tools/qa/report.css')}</style>
<main><header><strong>小猫工作室${run.version ? ' ' + esc(run.version) : ''}　/　验收报告</strong><nav><a href="#checks">分项检查</a><a href="checks/all.json">查看数据</a></nav></header>
<div class="pair"><section><b class="kicker ${ok ? 'ok' : 'bad'}">${status}</b>
<h1>${pass} / ${total} 项通过</h1><p>${date} 开始 · 用时 ${duration(seconds)}</p>
<p>${checks.length === total ? '动作、场景与离线体验的本次复测结果。' : '已完成 ' + checks.length + ' 项，尚有 ' + (total - checks.length) + ' 项无结果。'}</p></section>
${climateGallery(get('render/precipitation', 'render/precipitation'), preview)}</div>
${cards(get)}<h2 id="checks">分项检查</h2>
<p>展开分组，点击检查名称查看日志。并行运行的任务各自计时。</p>${details}
<footer><span>Node.js ${esc(run.node)}</span><a href="#">回到顶部 ↑</a></footer></main></html>`
}
export function makeReport(run = json(report('checks/all.json'))) {
  const start = Date.parse(run.started),
    until = start + run.seconds * 1000
  function exists(name) {
    const f = report(name)
    if (!fs.existsSync(f)) return false
    const t = fs.statSync(f).mtimeMs
    return t >= start - 1000 && t <= until + 1000
  }
  const get = (label, name) => (exists(name + '.json') ? json(report(name + '.json')) : null)
  return write(
    report(fileName),
    renderResults(run, {
      get,
      exists,
      preview(name) {
        if (!exists(name)) return null
        const f = report(name)
        const meta = fs.lstatSync(f)
        if (!meta.isFile() || meta.size > 1024 * 1024 || fs.realpathSync.native(f) !== f) return null
        return fs.readFileSync(f)
      }
    })
  )
}
if (isMain(import.meta.url)) console.log(makeReport())
