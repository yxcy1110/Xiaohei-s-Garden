import { feet, fields, groups } from '#animation/motion.mjs'
import { faceIds } from '#animation/expressions.mjs'

export const categories = {
  躯干: ['body', 'root', 'chest', 'hips', 'spine'],
  四爪: feet,
  头耳: ['head', 'neck', 'earL', 'earR'],
  尾巴: ['tail', 'tail1', 'tail2', 'tail3'],
  表情: faceIds,
  动作: ['action', 'stride', 'travel', 'touch', 'shot']
}
export const categoryOf = id => Object.keys(categories).find(k => categories[k].includes(id))

// Events, anchors and IK/FK-specific values are still stored on the clip.
// They must not become editable from a controller in the wrong mode.
export function visibleKeys(selected, p) {
  const ik = feet.includes(selected),
    fk = ik && p[selected + '.fk']
  return groups[selected].keys.filter(key => {
    const f = fields[key]
    if (key === 'tail.flow' && p['tail.unit']) return false
    if ((key === 'tail.width' || key === 'tail.root') && !p['tail.unit']) return false
    if (f.name.startsWith('ground')) return true
    if (f.unit === 'event' || f.unit === 'anchor') return false
    if (
      !ik ||
      ['pole', 'yaw', 'pitch', 'swing', 'wind', 'spread', 'hook', 'stride', 'raise', 'stance'].includes(
        f.name
      )
    )
      return true
    return ['upper', 'bend', 'side'].includes(f.name) === !!fk
  })
}
