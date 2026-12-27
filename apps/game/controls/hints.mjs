// Whether words tell what the kitten is up to. Off on a first visit: the garden
// shows it and the player guesses. Only the settings change it, and only a
// change is written down. Nothing here reaches the simulation or a take.
import { HZ } from '#core/time.mjs'
import { replySeconds } from '#game/life/life.mjs'

const key = 'kitten.hints.06'

function recall() {
  try {
    return localStorage.getItem(key) === 'true'
  } catch {
    return false
  }
}
function remember(on) {
  try {
    localStorage.setItem(key, String(on))
    return true
  } catch {
    // Private windows and some file: pages refuse. It lasts for this visit.
    return false
  }
}

export class Hints {
  constructor(keep) {
    this.keep = keep
    this.on = keep && recall()
    // False once a choice could not be written down. The settings say so.
    this.stored = true
    this.watchers = []
  }
  watch(fn) {
    this.watchers.push(fn)
  }
  set(value) {
    const on = !!value
    if (on === this.on) return false
    this.on = on
    if (this.keep) this.stored = remember(on)
    for (const fn of this.watchers) fn(on)
    return true
  }
}

// Why something the player asked for did not happen. Life keeps these in the
// same line as its remarks about the kitten, so they are told apart by name. An
// unknown line stays unsaid, and hints.test.mjs notices when one is reworded.
export const refusals = new Set([
  '先轻轻放下小猫',
  '先回岸上吧',
  '先游到岸上再小憩',
  '先带小猫离开狭窄处',
  '附近没有能站稳的位置',
  '换个开阔点的地方吧',
  '选附近开阔的草地或小院吧',
  '给两扇门留点距离，选一处平坦空地',
  '到不了这里，换个位置吧',
  '这里站不稳',
  '球不见了',
  '球还在滚，算了',
  '球滚到够不着的地方了',
  '没够着球',
  '路不好走，球先放在这里',
  '来路变窄了，先放下球',
  '歇一会儿再试',
  '蝴蝶在避雨雪，等天晴再试',
  '蝴蝶躲进花丛啦',
  '蝴蝶飞远了',
  '小伙伴离开了',
  '小伙伴前面有东西挡住了',
  '等小伙伴走近再试',
  '换一块平坦的空地吧',
  '逗猫棒收好了',
  '这里够不着，换个地方试试',
  '到干一点的地方再踩',
  '没够着小碗',
  '小碗空了，晚点再来'
])
export const refusal = q => (!q.task && q.seconds < q.until && refusals.has(q.message) ? q.message : '')

// The tape keeps the life message even if the player has since pressed a
// pose button. Look back only as far as this reply. Pausing reads no rows,
// and going forward checks only the events since the previous refresh.
const answers = new WeakMap()
export function poseAfterReply(q, { run, cursor, t }) {
  const from = t - Math.round((q.seconds + replySeconds - q.until) * HZ)
  let seen = answers.get(run)
  if (!seen || seen.from !== from || cursor < seen.cursor) {
    seen = { from, cursor: 0, pose: false }
    answers.set(run, seen)
  }
  for (let i = cursor - 1; i >= seen.cursor; i--) {
    const [tick, name] = run.events[i]
    if (tick < from) break
    // A new order can answer immediately, even on the very same tick.
    if (name === 'act' || name === 'life') {
      seen.pose = name === 'act'
      break
    }
  }
  seen.cursor = cursor
  return seen.pose
}

// All that is left to say with the hints off: what the hand can do now, or why
// an order came to nothing. It stays the same through a game, because a change
// of words would give away each step of the kitten.
export function advice(q) {
  if (q.auto) return ''
  return refusal(q) || (q.mode === '逗猫' ? '拖动空地引逗，松开扑抓' : q.mode ? '点空地换个落点' : '')
}
