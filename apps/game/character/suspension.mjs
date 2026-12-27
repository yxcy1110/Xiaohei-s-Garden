// Separate the cyclic rise of the rib cage from a change of the lowest
// toe. Otherwise each switch of the lowest material point kicks the
// whole skeleton. Only the reference (driver) pose is measured; XPBD,
// inertia, carried motion and contacts remain relative to that pose.
import { clamp, smooth } from '#game/world/terrain/land.mjs'
const tau = Math.PI * 2
function meanY(p, list) {
  let y = 0
  for (let i = 0; i < list.length; i++) y += p[list[i] * 3 + 1]
  return y / list.length
}
// Harmonics of the neutral cycle, including the slightly earlier rise
// of the skull during the push. Units refer to the common mother rig.
export function arch(id, phase) {
  const t = tau * phase
  if (id === '疾跑') return 0.674 + 0.174 * Math.cos(t) - 0.015 * Math.sin(t) - 0.004 * Math.cos(2 * t)
  if (id === '行走') return 0.727 + 0.005 * Math.cos(t * 2 - 0.25) + 0.0016 * Math.cos(t * 4 + 0.13)
  if (id === '慢走')
    return 0.696 + 0.002 * Math.cos(t) + 0.003 * Math.cos(t * 2 - 0.07) + 0.002 * Math.cos(t * 4)
  return 0
}
export function suspension(g, st, s) {
  g.ride = 0
  g.relief = 0
  if (!st.arch || s.body.override || s.body.carry) return
  const p = s.authored.cPose,
    ids = s.K.regions
  const d = st.arch - 0.82 * meanY(p, ids.body) - 0.18 * meanY(p, ids.head)
  const slope = Math.hypot(g.leanX, g.leanZ)
  g.ride = clamp(d, -0.051, 0.079)
  g.relief = st.bearing * (1 - smooth(0.26, 0.77, slope) * 0.56)
}
