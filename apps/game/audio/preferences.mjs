// What the player chose, remembered on this computer when that is allowed.
const key = 'kitten.sound.06'
export const defaults = { on: true, master: 80, voice: 80, foley: 80, nature: 75 }
export const sliders = ['master', 'voice', 'foley', 'nature']

export function tidy(data) {
  const p = { ...defaults }
  if (data && typeof data === 'object') {
    if (typeof data.on === 'boolean') p.on = data.on
    for (const id of sliders)
      if (Number.isFinite(data[id])) p[id] = Math.round(Math.min(100, Math.max(0, data[id])))
  }
  return p
}
export function recall(keep) {
  if (!keep) return tidy()
  try {
    return tidy(JSON.parse(localStorage.getItem(key)))
  } catch {
    return tidy()
  }
}
export function remember(p, keep) {
  if (!keep) return
  try {
    localStorage.setItem(key, JSON.stringify(p))
  } catch {
    // Private windows may refuse. The choice then lasts for this visit.
  }
}
