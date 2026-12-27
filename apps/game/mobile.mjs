// Phones and tablets get their own budget. Whether this visit is one of them is
// settled once, while the page loads, and holds until it is opened again. The
// address comes first, then the player's own switch, then the device.
const key = 'kitten.handset.06'
export const modes = ['自动', '开启', '关闭']

// Only what the page needs to choose a budget, and nothing of it is kept. A
// finger alone proves little: plenty of laptops have a touch screen. A narrow
// window proves nothing. So it takes a touch screen and a system for phones or
// tablets. Two of those introduce themselves as a computer. An iPad calls itself
// a Mac, and no Mac has a touch screen. An Android tablet asking for desktop
// pages says Linux, but its first pointer is still a finger.
export function handheld({ touch = 0, coarse = false, phone = false, agent = '', platform = '' }) {
  if (!(touch > 0)) return false
  if (/Windows|CrOS/.test(agent)) return false
  if (phone || /Android|iPhone|iPad|iPod|HarmonyOS|OpenHarmony/.test(agent)) return true
  if (/^Mac/.test(platform)) return touch > 1
  return coarse && touch > 1 && /Linux/.test(platform + agent)
}
function device() {
  const { maxTouchPoints: touch, userAgent: agent, platform, userAgentData } = navigator
  return handheld({
    ...{ touch, agent, platform },
    phone: !!userAgentData?.mobile,
    coarse: matchMedia('(pointer: coarse)').matches
  })
}
// A page opened for checks neither reads nor writes what a player chose.
function recall(checking) {
  try {
    const mode = checking ? '' : localStorage.getItem(key)
    return modes.includes(mode) ? mode : modes[0]
  } catch {
    return modes[0]
  }
}
export function settle(search, mode, suits) {
  const asked = new URLSearchParams(search).get('mobile')
  if (asked === '1' || asked === '0') return { on: asked === '1', by: '网址' }
  if (mode !== modes[0]) return { on: mode === modes[1], by: '选择' }
  return { on: suits, by: '设备' }
}

// Pose workers and Node have no page. They never decide for themselves.
const page = typeof document === 'object' && typeof location === 'object' && typeof navigator === 'object',
  checking = page && new URLSearchParams(location.search).has('test')
let mode = page ? recall(checking) : modes[0]
const verdict = page ? settle(location.search, mode, device()) : { on: false, by: '设备' }

export const mobile = verdict.on
export const handset = {
  by: verdict.by,
  get mode() {
    return mode
  },
  // Takes effect the next time the page opens, so no take is ever cut short.
  // False when the browser refuses to keep it.
  choose(next) {
    if (!modes.includes(next)) return false
    mode = next
    if (checking) return true
    try {
      if (next === modes[0]) localStorage.removeItem(key)
      else localStorage.setItem(key, next)
      return true
    } catch {
      return false
    }
  }
}
