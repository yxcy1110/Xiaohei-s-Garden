import { validSurfaceHit } from '#character/interaction/surface-hit.mjs'
import { TICKS_PER_FRAME } from '#core/time.mjs'
import { makeClip, smooth, clamp } from '#animation/motion.mjs'
import { nearestVertex } from './grip.mjs'
import { dynamicsDefaults } from '#character/physics/body-motion.mjs'
export const gripSpot = [0.03, 2.31, 0.46]
export function demoPath(t, amplitude = 1.14) {
  const rise = smooth(clamp(t / 58, 0, 1)),
    sway = smooth(clamp((t - 52) / 68, 0, 1))
  return [rise * (0.24 - 0.37 * sway), rise * (amplitude + 0.065 * Math.sin(t * 0.055)), 0.054 * rise]
}
export const releaseAt = 137
export function liftExample(rest) {
  const m = makeClip()
  m.name = '提起 · 落地 · 接回下蹲'
  m.physics = { ...m.physics, ...dynamicsDefaults }
  const end = 72
  for (const dict of [m.curves, m.contacts])
    for (const k in dict) {
      const src = dict[k],
        rows = src.map(a => a.slice())
      for (let n = 1; n < 3; n++) for (const [i, v] of src.slice(1)) rows.push([24 * n + i, v])
      dict[k] = rows
    }
  const startStep = 30
  m.end = end
  m.markers = Array.from({ length: 7 }, (_, i) => [i * 12, i % 2 ? '下蹲' : '站立'])
  m.grabEvents = [
    {
      type: 'lift',
      startStep,
      releaseStep: startStep + releaseAt,
      binding: nearestVertex(rest, gripSpot),
      targets: Array.from({ length: releaseAt }, (_, i) => demoPath(i).map(t => +t.toFixed(6)))
    }
  ]
  return m
}
export function validateTakes(m) {
  if (m.grabEvents === undefined) return
  if (!Array.isArray(m.grabEvents)) throw Error('抓取记录格式无效')
  let end = 0
  for (const a of m.grabEvents) {
    if (
      !a ||
      !['lift', 'force'].includes(a.type) ||
      !Number.isInteger(a.startStep) ||
      a.startStep < 1 ||
      a.startStep < end ||
      !Number.isInteger(a.releaseStep) ||
      a.releaseStep <= a.startStep ||
      a.releaseStep > m.end * TICKS_PER_FRAME
    )
      throw Error('抓取时刻超出动作范围')
    const b = a.binding
    if (!validSurfaceHit(b)) throw Error('抓取表面索引无效')
    if (
      !Array.isArray(a.targets) ||
      a.targets.length !== a.releaseStep - a.startStep ||
      a.targets.some(
        r => !Array.isArray(r) || r.length !== 3 || r.some(x => !Number.isFinite(x) || Math.abs(x) > 10)
      )
    )
      throw Error('手柄轨迹无效')
    end = a.releaseStep
  }
}
export function takeStep(s, m, step) {
  if (!m.grabEvents?.length || !s.enabled) return
  for (const a of m.grabEvents) {
    if (a.startStep === step && !s.active) {
      s.attach(a.binding, a.type === 'lift')
      s.replaying = a
    }
    if (a !== s.replaying) continue
    if (step >= a.releaseStep) {
      s.release()
      continue
    }
    if (step >= a.startStep) s.pull(...a.targets[step - a.startStep])
  }
}
