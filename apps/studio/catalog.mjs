import { gestures } from '#animation/gestures.mjs'

// Order, poster frame, shelf section and filter id.
export const entries = [
  ['甲-完整动作', 324, '完整参考动作', 'action'],
  ['乙-完整动作', 464, '完整参考动作', 'action'],
  ['丙-完整动作', 2, '完整参考动作', 'action'],
  ['乙-白底扑跃96帧', 33, '乙 · 追逐与扑跃', 'action'],
  ['乙-扬尾对照', 31, '乙 · 追逐与扑跃', 'action'],
  ['乙-跃起时提放', 45, '乙 · 追逐与扑跃', 'lift'],
  ['乙-抓尾提放', 39, '乙 · 追逐与扑跃', 'lift'],
  ['乙-扑地回弹', 5, '乙 · 追逐与扑跃', 'action'],
  ['丙-落座与星星眼', 76, '丙 · 坐立与慢走', 'action'],
  ['丙-坐立慢走与甩头', 93, '丙 · 坐立与慢走', 'action'],
  ['丙-慢走与收步', 56, '丙 · 坐立与慢走', 'action'],
  ['丙-挤眼甩头', 18, '丙 · 坐立与慢走', 'action'],
  ['丙-哈欠与入睡', 32, '丙 · 睡觉与翻身', 'action'],
  ['丙-睡梦中翻身', 51, '丙 · 睡觉与翻身', 'action'],
  ['丙-睡醒伸懒腰', 89, '丙 · 睡觉与翻身', 'action'],
  ['丙-加速追赶与刹停', 21, '丙 · 追赶与跃台', 'action'],
  ['丙-跃台与着陆', 21, '丙 · 追赶与跃台', 'action'],
  ['甲-蓄力与长跃', 43, '甲 · 苏醒与追逐', 'action'],
  ['乙-跃下与缓冲', 35, '乙 · 追逐与扑跃', 'action'],
  ['甲-跃步追蝶', 22, '甲 · 苏醒与追逐', 'action'],
  ['乙-疾跑追蝶', 40, '乙 · 追逐与扑跃', 'action'],
  ['乙-高扑与回弹', 29, '乙 · 追逐与扑跃', 'action'],
  ['甲-扑空与翻眼', 16, '甲 · 苏醒与追逐', 'action'],
  ['甲-发懵与收爪', 11, '甲 · 苏醒与追逐', 'action'],
  ['乙-惊醒与瞳孔变化', 47, '乙 · 追逐与扑跃', 'action'],
  ['独立尾巴-摆尾与下蹲', 17, '尾巴练习', 'tail'],
  ['甲-梦醒追蝶', 146, '甲 · 苏醒与追逐', 'action'],
  ['乙-睁眼与推爪', 219, '乙 · 追逐与扑跃', 'action'],
  ['好奇-犯困-惊喜', 95, '表情练习', 'eyes'],
  ['转头-挤眼-按脸', 40, '表情练习', 'eyes'],
  ['提起-落地-接回下蹲', 26, '互动与体态', 'lift'],
  ['站立-下蹲-起身', 7, '互动与体态', 'body'],
  ['深蹲-修改第12帧', 12, '互动与体态', 'body'],
  ['居中尾-站立-下蹲-起身', 5, '尾巴练习', 'tail'],
  ['尾巴-居中与左右摆动', 25, '尾巴练习', 'tail'],
  ['尾巴-垂尾与换向', 57, '尾巴练习', 'tail']
]

// Reuse the garden sources and their portraits. These are also editable
// examples in the studio, without a second copy of the animation files.
export const gardenStudies = [
  ['骨架与步态', 'spine', ['行走', '疾跑', '慢走', '跳跃', '伸腰', '游泳']],
  ['猫咪百态', 'action', gestures]
]

// Preserve existing offline deep links when clips move within the library.
export const shortcuts = {
  a: '甲-完整动作',
  b: '乙-完整动作',
  startle: '乙-惊醒与瞳孔变化',
  daze: '甲-发懵与收爪',
  miss: '甲-扑空与翻眼',
  impact: '乙-高扑与回弹',
  chase: '乙-疾跑追蝶',
  sprint: '甲-跃步追蝶',
  bound: '乙-跃下与缓冲',
  leap: '甲-蓄力与长跃',
  c: '丙-完整动作',
  plinth: '丙-跃台与着陆',
  dash: '丙-加速追赶与刹停',
  stretch: '丙-睡醒伸懒腰',
  roll: '丙-睡梦中翻身',
  nap: '丙-哈欠与入睡',
  sit: '丙-落座与星星眼',
  wake: '甲-梦醒追蝶',
  push: '乙-睁眼与推爪',
  walk: '丙-坐立慢走与甩头',
  up: '乙-扬尾对照',
  tail: '独立尾巴-摆尾与下蹲',
  grab: '乙-抓尾提放',
  nape: '乙-跃起时提放'
}
