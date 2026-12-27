import { model } from '#tools/lib/model.mjs'
// Regression suite for the embedded GLB. Only Node is needed.
import { SoftCat } from '#character/physics/xpbd.mjs'
const { K, rest } = model()
const pick = (X, pos) => {
  let id,
    near = Infinity
  for (let j = 0; j < X.length / 3; j++) {
    let d = 0
    for (let k = 0; k < 3; k++) d += (X[3 * j + k] - pos[k]) ** 2
    if (d < near) {
      near = d
      id = j
    }
  }
  return id
}
const plan = [
  ['crown', [0, 2.41, 0], [0.09, -0.45, 0.04]],
  ['ear', [1.04, 2.45, -0.64], [0.12, -0.25, 0.19]],
  ['belly', [0.5, 0.51, -0.28], [-0.21, 0.14, 0.085]],
  ['tail', [-0.41, 0.32, -1.36], [0.096, 0.27, -0.21]],
  ['paw', [0.33, 0.09, 0.195], [0.08, 0.235, 0.12]]
]
const result = []
const s = new SoftCat(K, rest),
  out = new Float32Array(rest.length)
s.skin(out)
console.log(
  'n',
  s.n,
  s.nv,
  'neutral',
  s.volume(),
  s.kind.reduce((a, k) => ((a[k] = (a[k] || 0) + 1), a), [])
)
if (out.some((v, i) => v !== rest[i])) throw Error('rest')
for (const [name, pos, delta] of plan) {
  s.home()
  s.soft = 0.73
  s.hold(pick(s.p, pos))
  let low = 0,
    min = 1,
    dv = 0,
    flipped = 0,
    peak = 0,
    peakY = 0,
    stepms = 0,
    sms = 0,
    sleep = -1
  for (let i = 0; i < 260; i++) {
    if (i < 72) s.pull(...delta.map(a => a * Math.min(1, i / 39)))
    if (i === 72) s.release()
    let t0 = performance.now()
    s.step()
    stepms += performance.now() - t0
    if (s.failed) throw Error('instability')
    if (!s.moving && sleep === -1) sleep = i
    if (i === 239) peakY = s.strain
    const v = s.volume()
    min = Math.min(min, v.min)
    dv = Math.max(dv, Math.abs(v.ratio - 1))
    flipped += v.flipped
    peak = Math.max(peak, s.strain)
    let t1 = performance.now()
    s.skin(out)
    sms += performance.now() - t1
    for (let j = 1; j < out.length; j += 3) low = Math.min(low, out[j])
  }
  if (flipped || !Number.isFinite(low + min + dv) || low < -0.001 || sleep === -1 || dv > 0.03 || min < 0.2)
    throw Error(JSON.stringify({ name, low, min, flipped, sleep }))
  result.push({
    name,
    peak,
    min,
    dv,
    flipped,
    low,
    sleep,
    peakY,
    stepms: stepms / 260,
    skinms: sms / 260,
    backs: s.safetySteps
  })
}
console.table(result)
