// Bridge to the keyframe editor. This never evaluates a file, edits
// the game bundle, or applies a recorded camera/hand to the player.
import { gestures } from '#animation/gestures.mjs'
import { effectClock, earlierEnd } from '#game/life/cues.mjs'
import { sample, validate } from '#animation/motion.mjs'
import { validateTakes } from '#character/interaction/takes.mjs'

export const sections = [
  ['移动', ['站立', '慢走', '行走', '疾跑', '游泳', '起步', '停步', '起跑', '刹停']],
  ['转向', ['左转', '右转', '回身', '右回身']],
  ['跳跃与翻滚', ['跳跃', '扑地', '扑后起身', '左翻滚', '右翻滚']],
  ['坐下与伏地', ['坐下', '坐姿', '起身', '伏地', '趴下', '撑起']],
  ['睡眠', ['入睡', '熟睡', '梦中翻身', '睡醒', '睡醒伸腰']],
  ['猫咪百态', gestures],
  ['小动作', ['轻推', '甩头', '伸腰', '舔爪']],
  ['反应', ['闻闻', '探爪', '歪头', '受惊', '雀跃']],
  ['日常与游戏', ['喝水', '进食', '踩奶', '扑蝶', '拨球', '叼起', '放球', '引金', '翻金', '聚金', '穿梭']]
]
const ids = sections.flatMap(q => q[1])

export function checkMotion(base, id, raw) {
  const m = validate(raw)
  validateTakes(m)
  const source = base[id]
  if (!source) throw Error('请先选择要替换的动作')
  let related = m.fieldSlot ?? ids.find(k => m.name === base[k]?.name)
  if (related && id !== related) throw Error('当前选的是「' + id + '」，请选择对应的动作再载入')
  if (source.end !== m.end && m.end !== earlierEnd(id))
    throw Error('请保留「' + id + '」原来的长度，末帧为 ' + source.end)
  effectClock(id, m)
  const keys = ['travel.forward', 'travel.side', 'travel.yaw', 'travel.bank']
  for (const last of [false, true]) {
    const a = sample(source, last ? source.end : 0),
      b = sample(m, last ? m.end : 0)
    for (const k of keys) if (Math.abs(a[k] - b[k]) > 0.0005) throw Error('请保留首尾帧的整体位移和朝向')
  }
  for (let t = 0; t <= m.end; t += 0.5) {
    const pose = sample(m, t)
    if (!Object.values(pose).every(Number.isFinite)) throw Error('这个动作包含无效的曲线值')
  }
  return m
}
