// Some stock clips crouch and get up again with a small step of all four paws.
// They name the next print too late, when the pad bears weight again, and the
// loaded paw then jumps there. Here a pad gets its next print while it bears
// nothing.
//
// These clips also unload all four pads at once. No paw can rise then: the pose
// stands on its lowest one, so the whole kitten would sink instead. The two
// diagonals take turns within the very same frames. One of them always carries
// in full. If their turns overlapped, the trunk would dip as they change over.
//
// A pure function of clip and frame, so a seek or a replay needs nothing extra.
// Clips that change their prints in time have no plan and stay as drawn.
import { feet, channel, sampleTrack } from '#animation/motion.mjs'
import { dist, smooth } from '#game/world/terrain/land.mjs'
import { mix } from '#core/math.mjs'

// A leg folded against the body needs room on the way back to its print.
// Only used while taking over a spontaneous, stock gesture. Use the pose
// at hand-off so an interruption halfway up follows a shorter arc.
export function unfoldPaws(id, p, from, w) {
  if (id === '挠耳') {
    // Keep the raised knee outside the ribs until the hock passes the flank.
    p['HL.spread'] = mix(from['HL.spread'], p['HL.spread'], smooth(0.2, 0.94, w))
  } else if (id === '揣手') {
    // Remain on the haunches until the tucked heels have slid clear. This
    // is the low point of the return arc, not a drop from the current hips.
    const seated = smooth(8, 55, from['action.sit'])
    p['hips.y'] = mix(p['hips.y'], -0.162, seated * 4 * w * (1 - w))
  }
}

// Percent of the weight that counts as none, and as all of it.
const none = 0.01,
  all = 99.99
// Prints closer than this are the same one, give or take.
const same = 0.01
const second = new Set(['FR', 'HL'])
// Frames without any weight around the change, on either side.
const hold = 0.2
// How far a paw is drawn up, by the length of its step. The first 0.04 only
// takes the pressure off the pad. What is left is 3 to 8 mm.
const height = way => 0.06 + 0.27 * way

function prints(clip, f) {
  const { contacts, curves, interpolation, end } = clip,
    S = f + '.stance',
    X = contacts[f + '.groundX'],
    Z = contacts[f + '.groundZ'],
    load = curves[S]
  if (!X || !Z || !load) return null
  const rows = []
  let late = false
  for (const t of [...new Set([...X, ...Z].map(k => k[0]))].sort((a, b) => a - b)) {
    const x = sampleTrack(X, t, f + '.groundX'),
      z = sampleTrack(Z, t, f + '.groundZ'),
      last = rows.at(-1),
      way = last ? dist(x - last.x, z - last.z) : 0
    if (last && !way) continue
    const row = { t, x, z, way, step: null }
    if (way > same && sampleTrack(load, t, S, interpolation) > none) {
      const free = load.findLast(([k, v]) => k <= t && k > last.t && v <= none)
      if (free) {
        row.t = free[0]
        late = true
      }
    }
    rows.push(row)
  }
  if (!late) return null
  for (const [i, q] of rows.entries()) {
    if (q.way <= same) continue
    // From one full stance to the next. Two new prints in between belong to a
    // kitten in the air. It has nothing to step over and keeps its weights.
    const from = load.findLast(([k, v]) => k <= q.t && v >= all)?.[0],
      to = load.find(([k, v]) => k >= q.t && v >= all)?.[0]
    if (!(from >= rows[i - 1].t && to <= (rows[i + 1]?.t ?? end))) continue
    const mid = (from + to) / 2,
      [a, b] = second.has(f) ? [mid, to] : [from, mid]
    q.t = (a + b) / 2
    q.step = { from, to, a, b, lift: height(q.way) }
  }
  return { f, rows }
}

const plans = new WeakMap()
export function pawPlan(clip) {
  let plan = plans.get(clip)
  if (plan === undefined) {
    plan = feet.map(f => prints(clip, f)).filter(Boolean)
    if (!plan.length) plan = null
    plans.set(clip, plan)
  }
  return plan
}

// `p` is the pose of `clip` at frame `t`.
export function transferPaws(clip, t, p) {
  const plan = pawPlan(clip)
  if (!plan) return
  for (const { f, rows } of plan) {
    const at = rows.findLast(q => q.t <= t) ?? rows[0]
    p[f + '.groundX'] = at.x
    p[f + '.groundZ'] = at.z
    const q = rows.find(({ step }) => step && step.from < t && t < step.to)
    if (!q) continue
    const { a, b, lift } = q.step,
      free = smooth(a, q.t - hold, t) * smooth(b, q.t + hold, t)
    p[f + '.stance'] = 100 * (1 - free)
    p[f + '.y'] = channel(f + '.y', p[f + '.y'] + lift * free)
  }
}
