// What the kitten made of the player's input, next to the input itself. Three
// rows are read off the finished step while recording:
//   aim    a job got its goal: which one, for which object, by which way or clip
//   stage  where in that job the kitten is, or how it ended
//   touch  what is left of a thing after a bite, in the order it happened
// A replay of the same version works all of this out again and finds every row
// already true. After a change to the tastes, senses or trick lists it would
// go somewhere else. Then the recorded goal is put back in place of the new
// one, and the difference is counted instead of hidden.
import { DT } from '#core/time.mjs'
import { free } from '#game/movement/actions.mjs'
import { dist } from '#game/world/terrain/terrain.mjs'
import { pack, unpack } from './pack.mjs'

export const courseTags = new Set(['aim', 'stage', 'touch'])
const same = 0.05 // rig units between two goals that still are the same goal
// The parts of a job that are decided anew. The rest only runs its course.
const decided = ['spot', 'trip', 'next', 'target', 'index', 'clip', 'issued']

// The moments a memory of a thing consists of, see senses.mjs.
const times = ['at', 'seen', 'since', 'look', 'again', 'bang']

const leftOf = g => (g.consumed ? 0 : (g.left ?? 1))
const goalOf = a => a.trip?.path?.at(-1) ?? a.spot ?? a.next ?? a.target ?? null
const toyOf = q => (q.toy ? (q.gifts.find(g => g.ball === q.toy)?.id ?? null) : null)

export class Course {
  constructor() {
    this.task = null
    this.parts = decided.map(() => undefined)
    this.toy = null
    this.turn = 0
    this.at = null
    this.stage = ''
    this.left = new Map()
    this.fruit = null
  }
  // The scene a take opens with is part of its start, not news.
  open(q) {
    this.at = q.task
    this.stage = q.task?.stage ?? ''
    this.left.clear()
    this.readGifts(q)
  }
  // Right before a step.
  before({ task, toy, turn }) {
    this.task = task
    this.toy = toy
    this.turn = turn
    if (task) for (let i = 0; i < decided.length; i++) this.parts[i] = task[decided[i]]
  }
  // Has this step set a goal? A feather on its string moves with every sample
  // of the pointer. That is recorded already, only the pounce at its end isn't.
  news(a) {
    if (!a) return false
    if (a !== this.task) return true
    if (a.stage === '逗引') return false
    for (let i = 0; i < decided.length; i++) if (a[decided[i]] !== this.parts[i]) return true
    return false
  }
  // Right after a recorded step.
  read(q, d, note) {
    const a = q.task
    if (this.news(a))
      note('aim', {
        id: a.id,
        turn: q.turn,
        seconds: q.seconds,
        coin: q.coin,
        act: d.id,
        frame: d.t,
        pending: d.pending,
        toy: toyOf(q),
        trace: a.gift == null ? null : pack(q.sense.traces.find(t => t.id === a.gift) ?? null),
        task: pack(a)
      })
    if (a !== this.at || (a && a.stage !== this.stage)) {
      if (a) note('stage', a.id, a.stage)
      else note('stage', '', q.message)
      this.at = a
      this.stage = a?.stage ?? ''
    }
    this.readGifts(q, note)
  }
  // The 60 Hz orchard can remove a fruit on the very step it is eaten.
  // Keep the one unspent target until the next read. Its consumed flag
  // distinguishes a bite from expiry or a change of season.
  readGifts({ gifts, task }, note) {
    const fruit = this.fruit
    this.fruit = null
    for (const g of gifts) {
      const left = leftOf(g),
        was = this.left.get(g.id)
      if (left && g.source === 'tree' && g.id === task?.gift) this.fruit = g
      if (note && left < (was ?? 1)) note('touch', g.id, left)
      if (left !== was) this.left.set(g.id, left)
    }
    if (!note || this.left.size <= gifts.length) return
    for (const id of this.left.keys()) {
      if (gifts.some(g => g.id === id)) continue
      if (fruit?.consumed && fruit.id === id) note('touch', id, 0)
      this.left.delete(id)
    }
  }
  // Right after a replayed step, with the rows of that step. Returns how many
  // differences had to be settled.
  follow(k, rows) {
    const { d } = k,
      { life } = k.environment,
      { q } = life
    let strays = 0,
      aimed = false,
      put = false
    for (const [, tag, ...args] of rows) {
      if (tag === 'aim') {
        aimed = true
        const [aim] = args,
          task = unpack(aim.task)
        if (!agrees(q, aim, task) || !inStep(d, aim)) {
          adopt(q, k, aim, task)
          put = true
          strays++
        }
      } else if (tag === 'touch') strays += bite(life, ...args)
      // Early or late, not lost. The next goal brings it back into step.
      else if (!put && (args[0] !== (q.task?.id ?? '') || (q.task && args[1] !== q.task.stage))) strays++
    }
    // A whim of the present version that never came up on the day. The old job
    // is intact, only its route has to be asked for again.
    if (!aimed && q.task && q.task !== this.task) {
      q.task = this.task
      q.toy = this.toy
      q.turn = this.turn
      d.destination = null
      d.pending = ''
      strays++
    }
    return strays
  }
}
function agrees(q, aim, b) {
  const a = q.task
  if (!a || a.id !== aim.id || q.turn !== aim.turn) return false
  if ((a.gift ?? null) !== (b.gift ?? null) || (a.clip ?? '') !== (b.clip ?? '')) return false
  if ((a.index ?? -1) !== (b.index ?? -1)) return false
  const u = goalOf(a),
    v = goalOf(b)
  return !u === !v && (!u || dist(u.x - v.x, u.z - v.z) < same)
}
// The body may have been quicker: a trick is chosen and begun within one step.
// Steps and strides find their own way, only a performance has to match.
const inStep = (d, { act, frame }) =>
  act === d.id ? free(act) || Math.abs(d.t - frame) < 1 : free(act) && free(d.id)
function perform(k, { act, frame }) {
  const { d } = k
  d.start(act, d.from ? d.duration : 0.1)
  d.t = frame
  d.mixTime = DT
  // This step's pose still waits in line, or is on display without a delay.
  const shown = k.pipe.queue.at(-1)?.state ?? k.st
  Object.assign(shown, { id: act, t: frame, coin: d.coin?.timing })
}
function adopt(q, k, aim, task) {
  const { d } = k
  // Not in this library any more. Then there is nothing to put in its place.
  if ([aim.act, task.clip].some(id => id && !Object.hasOwn(d.lib, id))) return
  if (!inStep(d, aim)) perform(k, aim)
  q.task = task
  q.turn = aim.turn
  q.coin = aim.coin
  d.destination = null
  d.pending = aim.pending
  // A take that had to start from a stand runs on a younger clock.
  if (task.clip) task.issued = Math.min(task.issued, d.time)
  // And what the kitten knew about the thing: that is where it is going.
  const trace = unpack(aim.trace),
    { traces } = q.sense
  if (trace) {
    for (const key of times) trace[key] += q.seconds - aim.seconds
    const i = traces.findIndex(t => t.id === trace.id)
    traces.splice(i < 0 ? traces.length : i, 1, trace)
  }
  const ball = aim.toy == null ? null : q.gifts.find(g => g.id === aim.toy)?.ball
  if (ball) q.toy = ball
}
function bite({ q, hands }, id, left) {
  const g = q.gifts.find(g => g.id === id)
  if (!g || leftOf(g) <= left) return 0
  if (g.source !== 'tree') hands.consumeOffer(q, id, left)
  else if (!left) g.consumed = true
  return 1
}
