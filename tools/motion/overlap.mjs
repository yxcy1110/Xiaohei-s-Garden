// Follow-through for ears and tail, computed once while authoring. The rig is
// posed at the simulation rate, the skull and the pelvis are treated as rigid
// carriers, and every tip is a damped pendulum driven by the acceleration of
// its own root. The result is written back as ordinary keys, so the editor can
// change each of them and the game pays nothing for it at run time.
import { Matrix4, Vector3 } from '#three/three.module.js'
import { model } from '#tools/lib/model.mjs'
import { Rig } from '#character/rig/rig.mjs'
import { subdivide } from '#character/mesh/binding.mjs'
import { cranium, muzzleVertex } from '#game/character/landmarks.mjs'
import { channel, defaults, sample, sampleTrack } from '#animation/motion.mjs'
import { DT, HZ, TICKS_PER_FRAME } from '#core/time.mjs'
import { clamp, fade, rad } from '#core/math.mjs'

// Frequency in Hz, damping ratio, share of the root's motion the tip does not
// follow at once, effective length and largest offset in degrees. The right ear
// is a little stiffer than the left one: two equal ears look mechanical.
export const tips = {
  earL: { hz: 4.6, damping: 0.34, share: 0.62, length: 0.395, limit: 13 },
  earR: { hz: 5.3, damping: 0.36, share: 0.62, length: 0.395, limit: 13 },
  tail1: { hz: 2.5, damping: 0.62, share: 0.3, length: 0.9, limit: 8 },
  tail2: { hz: 1.9, damping: 0.52, share: 0.42, length: 0.9, limit: 14 },
  tail3: { hz: 1.45, damping: 0.44, share: 0.55, length: 0.9, limit: 20 }
}
let shared
function stage() {
  if (shared) return shared
  const { K, rest, inverses } = model()
  const side = sign => {
    let best = -1
    for (let i = 0; i < rest.length / 3; i++) {
      const [x, y, z] = rest.subarray(3 * i, 3 * i + 3)
      if (y > 1.25 && y < 1.7 && z > 0.1 && (best < 0 || x * sign > rest[3 * best] * sign)) best = i
    }
    return best
  }
  shared = { K, rig: new Rig(K, inverses), skin: rest.slice(), cheeks: [side(1), side(-1)] }
  return shared
}
// The skull without its ears: brow, muzzle and both cheeks.
function skullFrame({ skin, cheeks }) {
  const at = i => new Vector3().fromArray(skin, 3 * i)
  const origin = at(cranium[0]).lerp(at(cranium[1]), 0.5)
  const z = at(muzzleVertex).sub(origin).normalize()
  const x = at(cheeks[0]).sub(at(cheeks[1]))
  x.addScaledVector(z, -x.dot(z)).normalize()
  return new Matrix4().makeBasis(x, new Vector3().crossVectors(z, x), z).setPosition(origin)
}
// World path of one point that is fixed to a carrier, plus two carrier axes.
function trace(clip) {
  const s = stage(),
    rows = []
  for (let i = 0; i <= clip.end * TICKS_PER_FRAME; i++) {
    s.rig.pose(sample(clip, i / TICKS_PER_FRAME))
    subdivide(s.K, s.rig.cPose, s.skin)
    rows.push({ skull: skullFrame(s), pelvis: s.rig.art.pelvis.clone() })
  }
  return rows
}
const reach = { skull: new Vector3(0, 0.95, -0.35), pelvis: new Vector3(0, 0.35, -1.05) }
function pendulum(rows, carrier, axis, tip) {
  const home = rows[0][carrier],
    local = home.clone().invert()
  const point = new Vector3().setFromMatrixPosition(home).add(reach[carrier]).applyMatrix4(local)
  const heading = axis.clone().transformDirection(local)
  const path = rows.map(r => point.clone().applyMatrix4(r[carrier]))
  const omega = 2 * Math.PI * tip.hz,
    out = [0]
  let x = 0,
    v = 0
  for (let i = 1; i < rows.length; i++) {
    const a = path[Math.max(0, i - 1)],
      b = path[i],
      c = path[Math.min(rows.length - 1, i + 1)]
    const push = c
      .clone()
      .add(a)
      .addScaledVector(b, -2)
      .multiplyScalar(HZ * HZ)
      .dot(heading.clone().transformDirection(rows[i][carrier]))
    v += DT * (-omega * omega * x - 2 * tip.damping * omega * v - (tip.share * push) / tip.length / rad)
    x = clamp(x + DT * v, -tip.limit, tip.limit)
    out.push(x)
  }
  return out
}
// Fewest whole-frame keys that keep the curve within the tolerance. Keys that
// were already on the track stay where they are.
export function fitKeys(values, key, keep = [], tolerance = 0.5) {
  const end = values.length - 1
  const frames = new Set([0, end, ...keep])
  const round = v => +channel(key, v).toFixed(3)
  for (;;) {
    const rows = [...frames].sort((a, b) => a - b).map(t => [t, round(values[t])])
    let worst = 0,
      at = -1
    for (let t = 0; t <= end; t++) {
      const error = Math.abs(sampleTrack(rows, t, key, 'auto') - channel(key, values[t]))
      if (error > worst) [worst, at] = [error, t]
    }
    if (worst <= tolerance || frames.has(at)) return rows
    frames.add(at)
  }
}
export function overlap(source, { ears = 1, tail = 1, tolerance = 0.5 } = {}) {
  const clip = structuredClone(source),
    { end } = clip
  const rows = trace(clip),
    X = new Vector3(1, 0, 0),
    Y = new Vector3(0, 1, 0),
    Z = new Vector3(0, 0, 1)
  const plan = [
    ['earL.tilt', 'earL', 'skull', Z, ears],
    ['earR.tilt', 'earR', 'skull', Z, ears],
    ['earL.fold', 'earL', 'skull', X, 0.7 * ears],
    ['earR.fold', 'earR', 'skull', X, -0.7 * ears],
    ...['tail1', 'tail2', 'tail3'].flatMap(id => [
      [id + '.side', id, 'pelvis', X, tail],
      [id + '.up', id, 'pelvis', Y, tail]
    ])
  ]
  const peak = {}
  for (const [key, id, carrier, axis, gain] of plan) {
    if (!gain) continue
    const lag = pendulum(rows, carrier, axis, tips[id])
    const old = clip.curves[key] ?? [[0, defaults[key]]]
    const values = []
    peak[key] = 0
    for (let t = 0; t <= end; t++) {
      // Both ends meet the standing pose exactly.
      const add = gain * lag[t * TICKS_PER_FRAME] * fade(t, 0, 2) * fade(t, end, end - 6)
      peak[key] = Math.max(peak[key], Math.abs(add))
      values.push(sampleTrack(old, t, key, clip.interpolation) + add)
    }
    if (peak[key] > tolerance)
      clip.curves[key] = fitKeys(
        values,
        key,
        old.map(r => r[0]),
        tolerance
      )
  }
  return { clip, peak }
}
