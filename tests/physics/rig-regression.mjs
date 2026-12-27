import { writeJson, report as resultPath } from '#tools/lib/paths.mjs'
import { loadClip } from '#tools/build/content.mjs'
import assert from 'node:assert/strict'
import { model } from '#tools/lib/model.mjs'
import { Rig } from '#character/rig/rig.mjs'
import { PoseCat } from '#character/physics/pose-solver.mjs'
import { makeClip, validate, feet, sample, defaults } from '#animation/motion.mjs'
import { Editor } from '#studio/editor/editor.mjs'
import { intersections, pads, signedVolume, thickness } from '#character/mesh/measure.mjs'
import { subdivide, error3 } from '#character/mesh/binding.mjs'
const { K, rest, idx, inverses } = model(),
  r = new Rig(K, inverses),
  sim = new PoseCat(r, rest),
  out = rest.slice(),
  pure = rest.slice()
const contact = pads(rest),
  collision = intersections(rest, idx),
  sections = thickness(rest),
  v0 = signedVolume(rest, idx)
const report = { height: 2.56, cases: [], poseTests: [], switches: [], guards: [], roundtrip: {} }
const load = name => loadClip('studio', name)
const main = load('站立-下蹲-起身'),
  deep = load('深蹲-修改第12帧')
const low = p => {
  let h = Infinity
  for (let j = 1; j < p.length; j += 3) h = Math.min(h, p[j])
  return h
}
const worst = (rows, k) => Math.max(...rows.map(r => r[k]))
const minimum = (rows, k) => Math.min(...rows.map(r => r[k]))
for (const clip of [main, deep])
  for (const soft of [false, true]) {
    r.pose(sample(clip, 0))
    sim.seek()
    sim.toggle(soft)
    sim.mix = +soft
    sim.soft = clip.physics.softness
    const rows = [],
      byFrame = []
    for (let i = 0; i <= 120; i++) {
      const frame = i / 5
      if (i) {
        r.pose(sample(clip, frame))
        if (soft) sim.tick(true)
      }
      const a = soft ? sim.volume() : r.volume()
      subdivide(K, r.cPose, pure)
      if (soft) sim.skin(out)
      else out.set(pure)
      const feet = contact(out)
      const row = {
        frame,
        ratio: a.ratio,
        minJ: a.min,
        flips: a.flipped,
        low: low(out),
        tetDeviation: Math.abs(a.ratio - 1),
        surfaceDeviation: Math.abs(signedVolume(out, idx) / v0 - 1),
        padDrift: worst(feet, 'drift'),
        padHeight: worst(feet, 'dy'),
        ankleError: worst(r.states, 'err'),
        lag: error3(pure, out),
        intersectionPairs: collision(out).length
      }
      rows.push(row)
      if (i % 5 === 0) byFrame.push({ ...row, feet, thickness: sections(out) })
    }
    const thicknessRange = {}
    for (const key in byFrame[0].thickness) {
      const list = byFrame.map(row => row.thickness[key].ratio)
      thicknessRange[key] = [Math.min(...list), Math.max(...list)]
    }
    const summary = {
      depth: clip.curves['body.depth'][1][1],
      soft,
      steps: rows.length - 1,
      checks: rows.length,
      minJ: minimum(rows, 'minJ'),
      low: minimum(rows, 'low'),
      ...Object.fromEntries(
        [
          'flips',
          'tetDeviation',
          'surfaceDeviation',
          'padDrift',
          'padHeight',
          'ankleError',
          'lag',
          'intersectionPairs'
        ].map(k => [k, worst(rows, k)])
      )
    }
    report.cases.push({ summary, thicknessRange, rows, byFrame })
    console.log(summary)
    assert.ok(
      summary.flips === 0 &&
        summary.minJ > 0.25 &&
        summary.padDrift < 0.0256 &&
        summary.padHeight < 0.0256 &&
        summary.low > -0.00256 &&
        summary.tetDeviation < 0.02 &&
        summary.intersectionPairs === 0
    )
  }
for (const [label, values] of [
  ['左前爪', { 'FL.lock': 0, 'FL.y': 0.156, 'FL.z': 0.09 }],
  ['右前爪', { 'FR.lock': 0, 'FR.y': 0.157, 'FR.z': 0.09 }],
  ['左后爪', { 'HL.lock': 0, 'HL.y': 0.14, 'HL.z': -0.09 }],
  ['右后爪', { 'HR.lock': 0, 'HR.y': 0.14, 'HR.z': -0.09 }],
  ['转头', { 'head.yaw': 40 }],
  ['抬头', { 'head.pitch': 25 }],
  ['耳朵', { 'earL.fold': 18, 'earR.tilt': 10 }],
  ['尾巴', { 'tail1.up': 36, 'tail2.up': 15, 'tail3.curl': -18 }],
  ['肩胯', { 'chest.y': -0.124, 'hips.y': -0.107, 'spine.arch': 0.035, 'tail1.up': 24 }],
  ['联合', { 'head.yaw': 27, 'earL.fold': 17, 'tail1.up': 32, 'FL.lock': 0, 'FL.y': 0.153, 'FL.z': 0.092 }]
]) {
  r.pose({ ...defaults, ...values })
  subdivide(K, r.cPose, out)
  const { ratio, min, flipped } = r.volume(),
    test = {
      label,
      values,
      ratio,
      min,
      flipped,
      low: low(out),
      pads: contact(out),
      cross: collision(out).length,
      thickness: sections(out)
    }
  report.poseTests.push(test)
  assert.ok(!test.flipped && test.min > 0.25 && test.low > -0.00256 && test.cross === 0, label)
  test.pads.forEach((pad, i) => {
    if (!Object.hasOwn(values, feet[i] + '.y')) assert.ok(Math.hypot(...pad.center) < 0.0256)
  })
  if (test.pads.some(pad => pad.center[1] > 0.03))
    assert.equal(test.pads.filter(p => p.center[1] > 0.03).length, 1)
}
for (const [key, v] of Object.entries({
  'root.x': 2,
  'root.z': -2,
  'root.y': -1,
  'root.pitch': 45,
  'root.roll': -35,
  'root.yaw': 180,
  'FL.x': 0.66,
  'FL.z': -0.86,
  'FL.y': 1.35,
  'hips.pitch': 20,
  'tail1.side': -40
})) {
  r.pose({ ...defaults, [key]: v })
  subdivide(K, r.cPose, out)
  const row = { key, v, limit: r.limited, min: r.volume().min, low: low(out), cross: collision(out).length }
  report.guards.push(row)
  assert.ok(row.limit && row.min > 0.245 && row.cross === 0 && row.low > -0.00256, JSON.stringify(row))
}
for (const depth of [0.165, 0.192])
  for (const frame of [0, 6, 12, 18, 24])
    for (const id of feet) {
      const e = new Editor(makeClip(depth))
      e.frame = frame
      r.pose(e.pose)
      const initial = r.cPose.slice()
      e.match(r, id, 'fk', 1)
      r.pose(e.pose)
      const toFK = error3(r.cPose, initial)
      e.match(r, id, 'fk', 0)
      r.pose(e.pose)
      const toIK = error3(r.cPose, initial)
      e.match(r, id, 'lock', 1)
      r.pose(e.pose)
      const lock = error3(r.cPose, initial)
      report.switches.push({ id, depth, frame, toFK, toIK, lock })
      assert.ok(Math.max(toFK, toIK, lock) < 0.00001)
    }
const edit = new Editor(main)
edit.frame = 12
edit.perform(() => edit.write({ 'body.depth': 0.192 }))
const restored = validate(JSON.parse(JSON.stringify(edit.clip)))
for (let t = 0; t <= 120; t++) assert.deepEqual(sample(restored, t / 5), sample(deep, t / 5))
edit.undo()
assert.equal(edit.pose['body.depth'], 0.165)
edit.undo(true)
assert.equal(edit.pose['body.depth'], 0.192)
report.roundtrip.editFrames = 121
const always = makeClip()
// Rigid rest test must use the actual bind, not the editable hanging pose.
delete always.curves['tail.drape']
for (const id of feet) always.contacts[id + '.lock'] = [[0, 0]]
r.pose({ ...sample(always, 0), 'root.y': 0.37, 'root.x': 0.41, 'root.yaw': 68 })
subdivide(K, r.cPose, out)
let rigidError = 0
for (let j = 0; j < rest.length; j += 3) {
  const x = rest[j],
    y = rest[j + 1],
    z = rest[j + 2],
    e = r.root.elements
  rigidError = Math.max(
    rigidError,
    Math.hypot(
      x * e[0] + z * e[8] + e[12] - out[j],
      y + e[13] - out[j + 1],
      x * e[2] + z * e[10] + e[14] - out[j + 2]
    )
  )
}
report.roundtrip.rigidError = rigidError
assert.ok(rigidError < 1e-5, '全身总控不应改变已释放的中性外形 ' + rigidError)
// Release, translate and turn the whole animal, then pin a new point in world space.
const pin = new Editor(makeClip())
r.pose(pin.pose)
for (const id of feet) pin.match(r, id, 'lock', 0)
pin.write({ 'root.x': 0.8, 'root.z': -0.22, 'root.yaw': 50 })
r.pose(pin.pose)
let previous = r.cPose.slice()
for (const id of feet) pin.match(r, id, 'lock', 1)
r.pose(pin.pose)
report.roundtrip.repin = error3(previous, r.cPose)
const standing = r.states.map(l => l.center.clone())
pin.write({ 'root.y': -0.04 })
r.pose(pin.pose)
report.roundtrip.repinSlide = Math.max(...standing.map((a, j) => a.distanceTo(r.states[j].center)))
previous = r.cPose.slice()
for (const id of feet) pin.match(r, id, 'lock', 0)
r.pose(pin.pose)
validate(JSON.parse(JSON.stringify(pin.clip)))
report.roundtrip.release = error3(previous, r.cPose)
assert.ok(Math.max(report.roundtrip.release, report.roundtrip.repin, report.roundtrip.repinSlide) < 1e-6)
console.log(report.roundtrip)
writeJson(resultPath('physics', 'M1-几何与运动.json'), report)
console.log('M1 OK')
