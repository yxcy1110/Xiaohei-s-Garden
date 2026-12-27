import { DT } from '#core/time.mjs'
import { writeJson, report as resultPath } from '#tools/lib/paths.mjs'

// M2 behavioural, geometry and continuity checks. Trigger the same controller
// interface as the interactive viewer at a fixed 120 Hz. All distances are in
// model units, total tetrahedral mass is normalised to 1.
import { model } from '#tools/lib/model.mjs'
import { Rig } from '#character/rig/rig.mjs'
import { WorldCat } from '#character/physics/world-cat.mjs'
import { sample, makeClip, centeredClip, sweepClip, smooth, clamp } from '#animation/motion.mjs'
import { liftExample, takeStep, gripSpot } from '#character/interaction/takes.mjs'
import { signedVolume, intersections, thickness } from '#character/mesh/measure.mjs'
import { subdivide, error3 } from '#character/mesh/binding.mjs'
import { H } from '#character/physics/body-motion.mjs'
import assert from 'node:assert/strict'
const { K, inverses, rest, idx } = model(),
  r = new Rig(K, inverses),
  s = new WorldCat(r, rest)
const out = rest.slice(),
  goal = rest.slice(),
  prev = rest.slice(),
  v0 = signedVolume(rest, idx),
  cross = intersections(rest, idx),
  size = thickness(rest)
const compact = process.argv.includes('quick'),
  rounds = compact ? 6 : 20
const spot = {
  head: gripSpot,
  ear: [1.01, 2.39, -0.54],
  abdomen: [0.5, 0.49, -0.28],
  paw: [-0.32, 0.17, 0.26],
  tail: [-0.37, 0.3, -1.34],
  hock: [-0.39, 0.21, -0.9],
  chin: [0.16, 0.96, 0.6],
  cap: [-0.22, 2.41, 0],
  neck: [0.17, 0.9, -0.84],
  earR: [-0.98, 2.37, -0.58]
}
const tiny = x => +x.toFixed(6)
const sum = v => v.reduce((a, b) => a + b, 0)
function stats() {
  return {
    minJ: 1,
    worstVolume: 0,
    worstSurface: 0,
    minY: 10,
    flips: 0,
    hits: 0,
    checks: 0,
    examined: 0,
    fail: 0,
    rewinds: 0,
    issues: [],
    peak: 0,
    maxCompression: 0,
    airMin: 100,
    slip: 0,
    frictionOver: 0,
    peakVelocity: 0,
    refY: 0,
    minFootY: 10,
    highest: 0,
    phaseSteps: {},
    thickness: {},
    tailMin: 1,
    tailMax: 1
  }
}
const chords = []
for (let j = 0; j < 12; j++)
  for (let k = 0; k < 10; k++) {
    const a = (3146 + j * 20 + k) * 3,
      b = a + 30
    chords.push([a, b, dist(rest, a, b)])
  }
function dist(pos, a, b) {
  return Math.hypot(pos[a] - pos[b], pos[a + 1] - pos[b + 1], pos[a + 2] - pos[b + 2])
}
function inspect(a, i, full) {
  s.skin(out)
  const b = s.body,
    { ratio, min, flipped } = s.volume()
  const vr = signedVolume(out, idx) / v0
  a.minJ = Math.min(min, a.minJ)
  a.worstVolume = Math.max(a.worstVolume, Math.abs(ratio - 1))
  a.worstSurface = Math.max(a.worstSurface, Math.abs(vr - 1))
  let low = 20,
    hi = -10
  for (let j = 1; j < out.length; j += 3) {
    low = Math.min(low, out[j])
    hi = Math.max(hi, out[j])
  }
  a.minY = Math.min(a.minY, low)
  a.highest = Math.max(a.highest, hi)
  a.peak = Math.max(a.peak, low)
  a.maxCompression = Math.max(a.maxCompression, b.squash)
  if (b.phase === 'held' && i > 94) a.airMin = Math.min(a.airMin, low)
  a.flips += flipped
  a.checks++
  a.fail += +s.failed
  a.frictionOver = Math.max(a.frictionOver, b.friction - b.parameters.friction * b.normal)
  a.phaseSteps[b.phase] = (a.phaseSteps[b.phase] || 0) + 1
  if (!Number.isFinite(ratio + low + vr) || flipped || s.failed) throw Error('step ' + i + ' invalid physics')
  if (full) {
    const pairs = cross(out)
    a.hits += pairs.length
    a.examined++
    if (pairs.length && a.issues.length < 10) a.issues.push({ step: i, pairs: pairs.slice(0, 3) })
  }
  if (i % 5 === 0 || b.touchDown || b.phase === 'impact') {
    for (const [k, v] of Object.entries(size(out))) {
      const pair = a.thickness[k] || [1, 1]
      a.thickness[k] = [Math.min(pair[0], v.ratio), Math.max(pair[1], v.ratio)]
    }
    for (const [a0, b0, d] of chords) {
      const q = dist(out, a0, b0) / d
      a.tailMin = Math.min(a.tailMin, q)
      a.tailMax = Math.max(a.tailMax, q)
    }
  }
  if (i > 0) a.peakVelocity = Math.max(a.peakVelocity, error3(prev, out) / DT)
  prev.set(out)
  return { low, hi, ratio, min, vr }
}
function residual() {
  const b = s.body
  subdivide(K, r.cPose, goal)
  for (let j = 0; j < goal.length; j += 3) {
    goal[j] += b.offset.x
    goal[j + 2] += b.offset.z
  }
  return error3(goal, out)
}
function init(m, f = 0, soft = 0.73, pars = {}) {
  s.toggle(true)
  s.mix = 1
  s.configure({ ...pars, softness: soft })
  r.pose(sample(m, f))
  s.seek()
}
const result = {
  dt: DT,
  height: H,
  mass: sum(Array.from(s.body.m)),
  inertia: [s.body.inertiaX, s.body.inertiaZ],
  cases: [],
  failures: []
}
const q = (a, ...names) => Object.fromEntries(names.map(k => [k, tiny(a[k])]))
function end(a) {
  const b = s.body
  a.self = s.self.report()
  a.events = structuredClone(b.events)
  a.takeoff = a.events.filter(x => x.type === 'off')
  a.touch = a.events.filter(x => x.type === 'touch')
  a.heldInAir = a.phaseSteps.held || 0
  a.firstContact = a.touch.find(x => x.step > a.release)
  a.recovered = b.grounded && b.footStats.every(o => o.active)
  a.clearanceAfterRelease = a.firstContact ? (a.firstContact.step - a.release) * DT : NaN
  a.offset = b.offset.toArray()
  for (const [k, e] of Object.entries({
    total: a.worstVolume > 0.02,
    surface: a.worstSurface > 0.02,
    j: a.minJ < 0.215,
    penetration: a.minY < -0.00256,
    flips: a.flips,
    hits: a.hits,
    recovery: a.residual > 0.0256,
    ground: !a.recovered,
    missingHit: !a.firstContact,
    missingLift: a.heldInAir < 3,
    friction: a.frictionOver > 1e-6,
    nonfinite: a.fail,
    backs: a.rewinds
  })) {
    if (e) result.failures.push([a.name, k])
  }
  console.log(
    a.name,
    ...Object.values(
      q(
        a,
        'peak',
        'worstVolume',
        'worstSurface',
        'minJ',
        'minY',
        'residual',
        'maxCompression',
        'tailMin',
        'tailMax'
      )
    ),
    a.hits,
    a.touch.length,
    s.safetySteps
  )
}
function scheduled() {
  const m = liftExample(rest),
    a = (result.demo = Object.assign(stats(), {
      name: 'demo',
      frames: [],
      release: m.grabEvents[0].releaseStep
    }))
  init(m)
  let peak2 = 0,
    after = false
  const back = s.safetySteps
  for (let i = 0; i <= m.end * 5; i++) {
    const t = i / 5
    r.pose(sample(m, t))
    if (i) {
      takeStep(s, m, i)
      s.tick(true)
    }
    const row = inspect(a, i, !compact || i % 4 === 0)
    const b = s.body
    if (i === a.release + 120) a.residual = residual()
    if (b.touchDown) after = true
    if (after) peak2 = Math.max(peak2, row.low)
    if (i % 5 === 0 || b.touchDown || i === a.release) a.frames.push({ t, ...row, ...s.state() })
  }
  a.rebound = peak2
  a.rewinds = s.safetySteps - back
  a.endResidual = residual()
  end(a)
  writeJson(resultPath('physics', 'M2-提放示范.json'), a)
}
function drops() {
  for (let i = 0; i < rounds; i++) {
    const part = Object.keys(spot)[i % 10],
      mode = i % 5
    const name = part + '-' + i
    const m = mode === 2 ? centeredClip() : mode === 4 ? sweepClip() : makeClip(mode === 1 ? 0.192 : 0.165)
    if (i >= 10 && mode !== 4)
      m.curves['tail.arc'] = [
        [0, 100],
        [24, 100]
      ]
    const f = i === 0 ? 0 : (i * 7 + 1) % m.end
    const run = i !== 0 && i !== 10 && i !== 13
    const t0 = 19,
      release = [148, 131, 135, 150, 107, 115, 142, 121, 111, 132][i % 10]
    const y = [0.32, 0.67, 1.05, 1.28, 1.26, 1.18, 0.95, 1.28, 1.08, 0.92][i % 10] + (i >= 10 ? 0.12 : 0)
    const x = ((i % 3) - 1) * 0.28,
      z = ((i % 4) - 1.5) * 0.114
    const soft = [0.73, 0.35, 0.73, 0.92, 0.73, 1, 0.65, 0.73, 0.14, 0.79][i % 10]
    const a = Object.assign(stats(), {
      name,
      part,
      clip: m.name,
      start: f,
      run,
      release,
      move: [x, y, z],
      soft
    })
    const back = s.safetySteps
    init(m, f, soft)
    for (let j = 0; j <= release + 190; j++) {
      if (j === t0) s.at(spot[part], true)
      if (j === release) s.release()
      if (j >= t0 && j < release) {
        const f = smooth(clamp((j - t0) / (i % 2 ? 42 : 62), 0, 1))
        s.pull(x * f, y * f, z * f)
      }
      if (run) r.pose(sample(m, (f + j / 5) % m.end))
      if (j) s.tick(run)
      inspect(a, j, j % 5 === 0 || s.body.touchDown || s.body.phase === 'impact' || j === release + 120)
      if (j === release + 120) a.residual = residual()
    }
    a.rewinds = s.safetySteps - back
    a.endResidual = residual()
    end(a)
    result.cases.push(a)
  }
}
scheduled()
if (!process.argv.includes('demo')) drops()
const all = [result.demo, ...result.cases]
result.summary = {
  groups: all.length,
  checks: sum(all.map(a => a.checks)),
  fullMeshChecks: sum(all.map(a => a.examined)),
  ...Object.fromEntries(['hits', 'flips', 'rewinds', 'fail'].map(k => [k, sum(all.map(a => a[k]))])),
  ...Object.fromEntries(
    ['worstVolume', 'worstSurface', 'residual', 'highest', 'tailMax'].map(k => [
      k,
      Math.max(...all.map(a => a[k]))
    ])
  ),
  ...Object.fromEntries(['minY', 'minJ', 'tailMin'].map(k => [k, Math.min(...all.map(a => a[k]))]))
}
console.log(result.summary, result.failures)
writeJson(resultPath('physics', 'M2-整只提放-' + rounds + '轮.json'), result)
assert.ok(result.demo.rebound > 0.025)
assert.deepEqual(result.failures, [])
