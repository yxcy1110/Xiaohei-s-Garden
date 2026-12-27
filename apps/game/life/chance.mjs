// Every whim is a pure function of the session seed, the turn and its use.
// There is no running stream to keep in step: a replay that skips the policy,
// or a seek into the middle of a walk, still reads exactly the same numbers.
export const defaultSeed = 1
export function chance(seed, turn, salt = 0) {
  let h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b)
  h ^= Math.imul(turn + 1, 0xc2b2ae35) ^ Math.imul(salt + 1, 0x27d4eb2f)
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39)
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296
}
// Perturb a list of scores so that the best usually wins and a close second
// often does. The largest of score + noise is a draw from their softmax.
export const surprise = u => -Math.log(-Math.log(0.002 + 0.996 * u))

export const validSeed = v => Number.isInteger(v) && v >= 0 && v <= 0xffffffff
// The only source of real randomness. Call it once when a visit begins or the
// player starts over, never from a step, a redraw, a recording or a seek.
export function newSeed() {
  return globalThis.crypto.getRandomValues(new Uint32Array(1))[0]
}
