// One list of every sound that exists, with its number of variants. The order
// is the order of rendering: what is heard first comes first.
import { cry, gasp, heyho, lick, purr, sigh, sniff } from './cat-voice.mjs'
import { foley } from './foley.mjs'
import { chance, loops } from './ambience.mjs'

const voices = {
  应声: [4, (s, take) => cry('应声', s, take)],
  好奇: [4, (s, take) => cry('好奇', s, take)],
  开饭: [4, (s, take) => cry('开饭', s, take)],
  离地: [3, (s, take) => cry('离地', s, take)],
  受惊: [3, gasp],
  嗅闻: [3, sniff],
  舔爪: [3, lick],
  哈欠: [2, s => cry('哈欠', s)],
  轻叹: [2, sigh],
  嘿咻: [4, heyho]
}
export const looped = new Set(['呼噜', ...Object.keys(loops)])
// Steps and landings on every ground.
export const opening = new Set(Object.keys(foley).slice(0, 12))
export const sounds = new Map([
  ...Object.entries(foley).slice(0, 12),
  ['溪流', [1, loops.溪流]],
  ...Object.entries(voices),
  ...Object.entries(foley).slice(12),
  ...Object.entries(loops)
    .filter(([id]) => id !== '溪流')
    .map(([id, make]) => [id, [1, make]]),
  ...Object.entries(chance),
  ['呼噜', [1, purr]]
])

// The seed hangs on the name alone. Adding a sound never changes another.
function seedOf(id, variant) {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619)
  return (h ^ Math.imul(variant + 1, 2654435761)) >>> 0
}
export function* soundParts(id, variant = 0) {
  const make = sounds.get(id)[1]
  if (make.parts) return yield* make.parts(seedOf(id, variant), variant)
  return renderSound(id, variant)
}
export function renderSound(id, variant = 0) {
  return sounds.get(id)[1](seedOf(id, variant), variant)
}
