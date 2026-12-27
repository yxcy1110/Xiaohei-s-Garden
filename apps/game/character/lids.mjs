import { mix, smooth } from '#game/world/terrain/terrain.mjs'
// One blink is a quick fall, a short rest and a slower rise. The state is
// plain data on the 120 Hz clock, so checkpoints and replays keep a blink in
// progress. Reasons start blinks. There is no random timer.
const kinds = {
  // 合、停、开，秒
  手动: [0.07, 0.05, 0.14],
  自然: [0.075, 0.025, 0.16],
  转头: [0.07, 0.03, 0.14],
  停步: [0.09, 0.04, 0.2],
  落地: [0.055, 0.045, 0.18],
  换神: [0.075, 0.05, 0.15],
  慢眨: [0.16, 0.24, 0.42],
  困倦: [0.2, 0.16, 0.36]
}
export const blinkKinds = Object.keys(kinds)
export const lidState = () => ({ shut: 0, from: 0, time: 0, kind: '', since: 0, count: 0 })
// A second cause during the fall belongs to the same blink. During the rise
// the lid turns back from where it is, without a jump.
export function startBlink(s, kind) {
  const next = kinds[kind]
  if (!next) return false
  if (s.kind) {
    const [fall, rest] = kinds[s.kind]
    if (s.time < fall + rest) return false
  }
  s.from = s.shut
  s.kind = kind
  s.time = 0
  s.since = 0
  s.count++
  return true
}
export function stepLids(s, dt) {
  if (!s.kind) {
    s.since += dt
    return (s.shut = 0)
  }
  const [close, rest, open] = kinds[s.kind],
    fall = close * (1 - 0.6 * s.from)
  s.time += dt
  if (s.time < fall) s.shut = mix(s.from, 1, smooth(0, fall, s.time))
  else if (s.time < fall + rest) s.shut = 1
  else {
    s.shut = 1 - smooth(0, 1, Math.min(1, (s.time - fall - rest) / open) ** 0.8)
    if (s.time >= fall + rest + open) {
      s.kind = ''
      s.shut = 0
      s.since = 0
    }
  }
  return s.shut
}
// Successive golden-ratio steps never repeat a beat and never cluster.
export const blinkDue = (s, least, spread) =>
  !s.kind && s.since > least + spread * (((s.count + 1) * 0.6180339887) % 1)
