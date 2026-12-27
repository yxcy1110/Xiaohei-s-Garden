import { writeJson, report as resultPath } from '#tools/lib/paths.mjs'

// Apply local surface drags across the closest non-neighbouring body regions.
// Bounds match the interactive picker. Never change a keyframe during a pull.
import { model } from '#tools/lib/model.mjs'
import { Rig } from '#character/rig/rig.mjs'
import { WorldCat as PoseCat } from '#character/physics/world-cat.mjs'
import { sample, makeClip } from '#animation/motion.mjs'
import { intersections, signedVolume } from '#character/mesh/measure.mjs'
import { subdivide, error3 } from '#character/mesh/binding.mjs'
import assert from 'node:assert/strict'
const { K, inverses, rest, idx } = model(),
  r = new Rig(K, inverses),
  s = new PoseCat(r, rest),
  out = rest.slice(),
  ref = rest.slice(),
  cross = intersections(rest, idx)
const boundary = [...new Set(K.boundary.flat())],
  v0 = signedVolume(rest, idx),
  quick = process.argv.includes('quick')
const rows = [],
  clip = makeClip()
s.soft = 0.73
s.toggle(true)
s.mix = 1
function pick(part, x, y, z) {
  let best = 8,
    id
  for (const i of boundary) {
    if (s.kind[i] !== part) continue
    const q = Math.hypot(s.p[3 * i] - x, s.p[3 * i + 1] - y, s.p[3 * i + 2] - z)
    if (q < best) {
      best = q
      id = i
    }
  }
  return id
}
for (const arc of [-100, 100])
  for (const frame of [0, 12]) {
    const a = arc / 100,
      h = a > 0 ? 7 : 8,
      f = a > 0 ? 5 : 6
    r.pose({ ...sample(clip, frame), 'tail.arc': arc })
    subdivide(K, r.cPose, ref)
    const tests = [
      ['尾尖向腿', 4, [a * 0.37, 0.32, -1.42], [0, 0, 0.42]],
      ['尾中向腿', 4, [a * 0.18, 0.32, -1.19], [a * 0.1, -0.05, 0.395]],
      ['向下压尾', 4, [a * 0.27, 0.47, -1.3], [0, -0.415, 0]],
      ['后爪后拖', h, [a * 0.38, 0.16, -0.91], [0, 0.1, -0.26]],
      ['前爪后拖', f, [a * 0.36, 0.14, -0.11], [0, 0, -0.28]],
      ['后爪前拖', h, [a * 0.33, 0.14, -0.48], [0, 0, 0.28]],
      ['下压头部', 1, [a * 0.39, 2.39, 0.19], [0, -0.54, 0]],
      ['上抬前爪', f, [a * 0.33, 0.14, 0.23], [0, 0.28, 0]]
    ]
    for (const [name, part, pt, force] of tests) {
      if (process.argv.includes('down') && name !== '向下压尾') continue
      s.seek()
      const id = pick(part, ...pt)
      assert.ok(Number.isInteger(id))
      s.at(pt, false)
      const a = {
        arc,
        frame,
        name,
        id,
        hits: 0,
        flips: 0,
        low: 0,
        samples: 0,
        minJ: 1,
        volume: 0,
        surface: 0,
        peak: 0,
        peakAt: 0
      }
      for (let i = 0; i < (quick ? 87 : 192); i++) {
        if (i === 72) s.release()
        if (i < 72) s.pull(...force.map(v => v * Math.min(i / 39, 1)))
        s.tick(false)
        const vol = s.volume()
        a.minJ = Math.min(a.minJ, vol.min)
        a.flips += vol.flipped
        a.volume = Math.max(a.volume, Math.abs(vol.ratio - 1))
        if (quick ? [39, 67, 80].includes(i) : i % 5 === 0 || [39, 71, 72, 191].includes(i)) {
          s.skin(out)
          a.samples++
          const h = cross(out)
          if (h.length > a.hits) {
            a.hits = h.length
            a.first = h[0]
            a.worst = i
          }
          const diff = error3(out, ref)
          if (diff > a.peak) {
            a.peak = diff
            a.peakAt = i
          }
          for (let j = 1; j < out.length; j += 3) a.low = Math.min(a.low, out[j])
          a.surface = Math.max(a.surface, Math.abs(signedVolume(out, idx) / v0 - 1))
        }
      }
      s.skin(out)
      a.residual = error3(out, ref)
      a.self = s.self.report()
      rows.push(a)
      if (a.hits || a.low < -0.00256 || a.flips || a.volume > 0.02 || (!quick && a.residual > 0.0256))
        console.log(JSON.stringify(a))
    }
  }
console.log(
  'tested',
  rows.length,
  rows.reduce((n, r) => n + r.samples, 0),
  'cases with crossings',
  rows.filter(x => x.hits).length
)
if (process.argv.includes('down'))
  console.table(
    rows.map(({ frame, arc, low, minJ, hits, peak, residual }) => ({
      frame,
      arc,
      low,
      minJ,
      hits,
      peak,
      residual
    }))
  )
if (!quick && !process.argv.includes('down')) {
  writeJson(resultPath('physics', 'M2-相邻施力.json'), rows)
  assert.equal(rows.filter(x => x.hits || x.flips || x.low < -0.00256 || x.residual > 0.0256).length, 0)
}
