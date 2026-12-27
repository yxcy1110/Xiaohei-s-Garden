// A pose packet contains the unforced input to WorldCat. No XPBD state,
// hand targets, velocities, results of contacts, or display vertices enter it.
// Compute each keyframed target once, at full precision, also across a loop.
import { feet, fields } from '#animation/motion.mjs'
const names = Object.keys(fields)
const header = names.length * 2 + 2 + 32 + 48
export const bytesFor = r => (r.xPose.length + r.cPose.length + header) * 8
export function pack(r, buffer) {
  const a = new Float64Array(buffer || new ArrayBuffer(bytesFor(r)))
  let j = 0
  for (const k of names) a[j++] = r.p[k]
  for (const k of names) a[j++] = r.applied[k]
  a[j++] = r.autoTailLift
  a[j++] = Number(r.limited)
  r.matrices[1].toArray(a, j)
  j += 16
  r.art.pelvis.toArray(a, j)
  j += 16
  for (const v of r.art.pads) {
    v.toArray(a, j)
    j += 3
  }
  for (const v of r.art.tailCenters) {
    v.toArray(a, j)
    j += 3
  }
  a.set(r.xPose, j)
  a.set(r.cPose, j + r.xPose.length)
  return a
}
// A single slider edit, curve handle change, undo or key event must not
// leave behind a stale target. Test the complete sampled control vector,
// even for a clip with the same name, time and number of keys.
export function match(a, p) {
  for (let i = 0; i < names.length; i++) if (p[names[i]] !== a[i]) return false
  return true
}
export function restore(r, a, p) {
  let j = names.length
  r.active18 = true
  r.p = p
  r.applied = { ...p }
  for (const k of names) r.applied[k] = a[j++]
  // Match the leg solver in rig.mjs for the two fields used by PoseCat.retarget.
  // Editor handles and joint geometry still require PoseStream.full().
  const states = (r.states ??= [])
  for (let i = 0; i < feet.length; i++) {
    const id = feet[i]
    const state = (states[i] ??= { id })
    state.fk = r.applied[id + '.fk']
    state.weight = (r.applied[id + '.lock'] * r.applied[id + '.weight']) / 100
  }
  r.autoTailLift = a[j++]
  r.limited = !!a[j++]
  r.matrices[1].fromArray(a, j)
  j += 16
  r.art.pelvis.fromArray(a, j)
  j += 16
  for (const v of r.art.pads) {
    v.fromArray(a, j)
    j += 3
  }
  for (const v of r.art.tailCenters) {
    v.fromArray(a, j)
    j += 3
  }
  r.xPose.set(a.subarray(j, j + r.xPose.length))
  r.cPose.set(a.subarray(j + r.xPose.length))
  return r
}
