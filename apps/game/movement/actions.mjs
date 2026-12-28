import { gestures } from '#animation/gestures.mjs'
import { landGait as walking } from './steering.mjs'

export const free = id => id === '站立' || walking(id) || id === '游泳'
export const rest = { 坐姿: '起身', 趴下: '撑起', 熟睡: '睡醒' }
export const into = { 坐下: '坐姿', 伏地: '趴下', 入睡: '熟睡', 梦中翻身: '熟睡', 扑地: '扑后起身' }
export const turns = { 左转: 90, 右转: -90, 回身: 180, 右回身: -180 }
export const sleep = id => id === '梦中翻身' || id === '睡醒伸腰'
export const spots = { 坐姿: '坐下', 趴下: '伏地', 熟睡: '入睡' }
export const rates = {
  左转: 1.14,
  右转: 1.14,
  回身: 1.23,
  右回身: 1.23,
  起身: 1.36,
  撑起: 1.4,
  睡醒: 1.45,
  扑后起身: 1.31,
  跳跃: 1.05,
  起跑: 1.25,
  起步: 1.67,
  停步: 1.5,
  刹停: 1.37
}
export const actionGroups = [
  ['', ['跳跃', '扑地', '左翻滚', '右翻滚', '坐下', '伏地', '入睡', '站立']],
  ['猫咪百态', gestures],
  [
    '小动作与转向',
    ['轻推', '探爪', '踩奶', '舔爪', '伸腰', '甩头', '梦中翻身', '睡醒伸腰', '左转', '右转', '回身', '右回身']
  ],
  ['步态过渡', ['起步', '停步', '起跑', '刹停']]
]
export const buttons = actionGroups.flatMap(([, ids]) => ids)
export const movable = new Set([
  '扑地',
  '左翻滚',
  '右翻滚',
  '梦中翻身',
  '睡醒伸腰',
  '起步',
  '停步',
  '起跑',
  '刹停'
])
