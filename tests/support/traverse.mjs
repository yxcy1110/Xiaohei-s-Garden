import { gameLibrary } from '#tools/build/content.mjs'
import { Kit } from '#game/simulation.mjs'
import { DT as dt } from '#core/time.mjs'
import { K, r, rest, idx, out } from './character.mjs'
import { footprint, paws, pawRegions } from '#character/rig/stance.mjs'
import { signedVolume, intersections } from '#character/mesh/measure.mjs'
import { Vector3 } from '#three/three.module.js'
import { height, dist } from '#game/world/terrain/terrain.mjs'
export const lib = gameLibrary()
const v0 = signedVolume(rest, idx),
  cross = intersections(rest, idx)
const { renderOffsets: o, renderColumns: c, renderWeights: w } = K
const ids = pawRegions.map(name => {
  const m = new Set(K.regions[name]),
    ids = []
  for (let i = 0; i < o.length - 1; i++) {
    let sum = 0
    for (let j = o[i]; j < o[i + 1]; j++) if (m.has(c[j])) sum += w[j]
    if (sum > 0.7) ids.push(i)
  }
  return ids
})
const kind = K.controls.map((_, id) => Object.keys(K.regions).find(k => K.regions[k].includes(id)))
const region = tri => kind[c[o[idx[3 * tri]]]]
const probe = new Vector3()
const F = v => +v.toFixed(6)
export function traverse(name, phys = true, every = 1, custom, observe = null, solid = []) {
  const kit = new Kit(r, rest, lib, { physics: phys, solid }),
    { s, g, d } = kit
  const [loc, ...chunks] = custom
  kit.reset(loc)
  const q = {
    name,
    phys,
    every,
    steps: 0,
    checked: 0,
    minJ: 1,
    maxVol: 0,
    hits: 0,
    flips: 0,
    failed: 0,
    maxSlide: 0,
    maxStepSlide: 0,
    maxGap: 0,
    minGap: 0,
    maxSoleGap: 0,
    minSoleGap: 0,
    maxDelta: 0,
    maxPin: 0,
    correction: 0
  }
  const when = {},
    issues = [],
    feet = [],
    seq = []
  let prev = null
  for (let [seconds, x = 0, z = 0, fast = 0, action] of chunks) {
    if (Array.isArray(action)) d.point(...action)
    else if (action) d.request(action)
    for (let i = 0; i < Math.round(seconds / dt); i++) {
      const st = kit.tick({ x, z, fast: fast > 0, slow: fast < 0 })
      q.steps++
      if (seq.at(-1)?.id !== st.id) seq.push({ id: st.id, step: q.steps, x: F(st.x), z: F(st.z) })
      if (q.steps % every) continue
      const save = (k, v, low = false) => {
        if (low ? v >= q[k] : v <= q[k]) return
        q[k] = v
        when[k] = [q.steps, st.id, F(st.t), F(st.x), F(st.z)]
      }
      kit.skin(out)
      q.checked++
      observe?.(kit, out, q.steps)
      const hits = cross(out),
        vol = signedVolume(out, idx) / v0,
        tet = phys ? s.volume() : r.volume()
      q.hits += hits.length
      q.flips += tet.flipped
      if (hits.length || tet.flipped || !Number.isFinite(vol + tet.min + st.y) || s.failed) {
        issues.push({
          i: q.steps,
          id: st.id,
          t: F(st.t),
          hits: hits.length,
          pairs: [...new Set(hits.map(h => h.map(region).sort().join('/')))],
          first: hits[0],
          flips: tet.flipped
        })
        q.failed++
      }
      save('minJ', tet.min, true)
      save('maxVol', 100 * Math.abs(vol - 1))
      save('correction', g.correction)
      save('maxPin', st.pin)
      for (let k = 0; k < 4; k++) {
        const id = paws[k],
          a = feet[k],
          p = st.p
        if (p[id + '.stance'] < 99.95) {
          feet[k] = null
          continue
        }
        const v = g.toWorld(footprint(out, ids[k])),
          gap = v.y - height(v.x, v.z, st.y)
        save('maxGap', gap)
        save('minGap', gap, true)
        // Compare each planted toe to the actual slope. A curved pad can roll onto
        // one edge while its centre is above the underlying ground.
        let contact = Infinity
        for (const i of ids[k]) {
          g.toWorld(probe.fromArray(out, 3 * i))
          contact = Math.min(contact, probe.y - height(probe.x, probe.z, st.y))
        }
        save('maxSoleGap', contact)
        save('minSoleGap', contact, true)
        if (!a) {
          feet[k] = { v, last: v }
          continue
        }
        save('maxSlide', dist(v.x - a.v.x, v.z - a.v.z))
        save('maxStepSlide', dist(v.x - a.last.x, v.z - a.last.z))
        a.last = v
      }
      if (prev) {
        let l = 0
        for (let i = 0; i < out.length; i += 3)
          l = Math.max(
            l,
            (out[i] - prev[i]) ** 2 + (out[i + 1] - prev[i + 1]) ** 2 + (out[i + 2] - prev[i + 2]) ** 2
          )
        save('maxDelta', Math.sqrt(l))
      } else prev = out.slice()
      prev.set(out)
    }
  }
  for (let k in q) if (typeof q[k] === 'number') q[k] = F(q[k])
  return { summary: q, when, seq, issues, last: [F(d.x), F(d.z), F(d.a), F(d.basis)] }
}
