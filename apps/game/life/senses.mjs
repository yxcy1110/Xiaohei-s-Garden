// What the kitten knows about the things lying around, as opposed to what is
// there. `q.gifts` is the world, a trace is a memory of one object: where it
// was last sensed, by which sense and how sure the kitten is. Reactions read
// traces only. Ten beats a second, and none at all without an object or while
// the player leads.
import { DT } from '#core/time.mjs'
import { rad, wrap } from '#core/math.mjs'
import { dist, height, mix, sat, smooth } from '#game/world/terrain/terrain.mjs'
import { nearby } from '#game/movement/obstacles.mjs'
import { chance } from './chance.mjs'

// smell: range in still air. loud: a landing or a pop. glint: catches the eye.
export const kinds = {
  鱼干: { smell: 7.6, loud: 0.24, food: 0.24 },
  落果: { smell: 4.4, loud: 0.3, food: 0.13 },
  纸团: { smell: 0, loud: 0.2, play: 0.62 },
  响豆: { smell: 0, loud: 1, fright: 1 },
  铜钱: { smell: 0, loud: 0.6, glint: 1.3 },
  传球: { smell: 0, loud: 0.34, ball: true },
  衔回: { smell: 0, loud: 0.34, ball: true }
}
// Contacts with the ground so far and how hard the last one was. They are
// counted by whoever moves the object. The orchard keeps a short list, on its
// own clock. A thing that merely comes to rest makes no sound.
const silent = { n: 0, v: 0 }
function knockOf(g, canopy) {
  if (g.source !== 'tree') return g.knock ?? silent
  const list = canopy?.seasons?.orchard?.sounds
  for (let i = (list?.length ?? 0) - 1; i >= 0; i--)
    if (list[i].id === g.id) return { n: list[i].tick, v: list[i].speed }
  return silent
}
const every = 12,
  beat = every * DT,
  most = 16,
  // Seconds that a thing out of sight stays on the mind, longer while there is
  // still something to do about it: a nap or a game may come first.
  memory = 6,
  errand = 40,
  // The slightest knock that makes a kitten jump. Its own nudge is softer.
  shock = 1.5,
  // One more of the same is less of an event. Two minutes make it new again.
  fading = 110
export const freshSense = () => ({
  beat: 0,
  traces: [],
  habit: {},
  focus: null,
  held: 0,
  calm: 0,
  brave: 0
})
export const present = g =>
  !!g &&
  !g.consumed &&
  !g.taken &&
  !(g.leave > 0) &&
  Object.hasOwn(kinds, g.kind) &&
  Number.isFinite(g.x + g.y + g.z)
export const giftOf = (q, id) => q.gifts.find(g => g.id === id)
export const traceOf = (q, id) => q.sense.traces.find(t => t.id === id)

export function used(q, kind) {
  const h = q.sense.habit[kind]
  return h ? h.n * Math.exp((h.at - q.seconds) / fading) : 0
}
export function tire(q, kind) {
  q.sense.habit[kind] = { n: used(q, kind) + 1, at: q.seconds }
}

// ---- lines of sight ------------------------------------------------------
// Obstacles come without a height. A post or a woven fence hides nothing, a
// pot or a bush only what lies right behind it, a trunk or a wall everything.
const tall = r => (r < 0.25 ? 0 : r < 0.48 ? 0.8 : 9)
export function clearView(solid, from, to) {
  const L = dist(to.x - from.x, to.z - from.z),
    n = Math.ceil(L / 0.32)
  for (let i = 1; i < n; i++) {
    const u = i / n
    if (u * L < 0.3 || (1 - u) * L < 0.3) continue
    const x = mix(from.x, to.x, u),
      z = mix(from.z, to.z, u),
      y = mix(from.y, to.y, u)
    if (height(x, z, y) > y + 0.04) return false
    for (const [a, b, r] of nearby(solid, x, z))
      if (y < tall(r) + to.y && (x - a) ** 2 + (z - b) ** 2 < r * r) return false
  }
  return true
}
const low = new Set(['坐姿', '趴下', '熟睡', '坐下', '伏地', '入睡', '梦中翻身'])
const shut = new Set(['熟睡', '入睡', '梦中翻身', '睡醒'])
const eye = { x: 0, y: 0, z: 0 },
  spot = { x: 0, y: 0, z: 0 }
function lookOut(d) {
  eye.x = d.x + 0.5 * Math.sin(d.a)
  eye.z = d.z + 0.5 * Math.cos(d.a)
  eye.y = d.basis + d.clearance + (low.has(d.id) ? 1.2 : 1.55)
  return d.a + (d.interest ? d.interest.turn * d.interest.w * rad : 0)
}

// ---- one object, one beat ------------------------------------------------
const mark = id => {
  let h = 7
  for (const c of String(id)) h = (Math.imul(h, 31) + c.codePointAt(0)) | 0
  return h >>> 0
}
// Thrown again, or another one under the number of the last: its clock starts
// over. What was done with it before no longer counts.
function renew(t, g) {
  if (g.age < t.age) {
    Object.assign(t, { done: false, sated: false, gone: false, tries: 0, again: 0, cramped: null })
    t.known = Math.min(t.known, 0.4)
  }
  t.age = g.age
  return t
}
function remember(s, g, knock) {
  let t = s.traces.find(v => v.id === g.id)
  if (t) return renew(t, g)
  if (s.traces.length >= most) {
    // Full. Something never noticed or already dealt with makes room.
    const i = s.traces.findIndex(v => v.known < 0.5 || v.done)
    if (i < 0) return null
    s.traces.splice(i, 1)
  }
  const { x, y, z } = g.ball ?? g
  t = {
    id: g.id,
    kind: g.kind,
    salt: mark(g.id) % 65521,
    x: g.x,
    y: g.y,
    z: g.z,
    // World data of the previous beat, only to tell a motion or a sound.
    was: [x, y, z],
    age: g.age,
    rings: knock.n,
    known: 0,
    how: '',
    at: -99,
    seen: -99,
    since: 0,
    look: 0,
    lift: 0,
    again: 0,
    tries: 0,
    done: false,
    // Long before the clock starts, or a fresh visit would open with a pop.
    bang: -99,
    gone: false
  }
  s.traces.push(t)
  return t
}
function sense(q, d, air, t, g, knock, gaze, dark) {
  const { x, y, z } = g.ball ?? g,
    [px, py, pz] = t.was
  const trait = kinds[g.kind],
    r = dist(x - d.x, z - d.z),
    lift = g.ball ? y - g.y : (g.lift ?? 0)
  const moving = g.settled === false || Math.abs(x - px) + Math.abs(y - py) + Math.abs(z - pz) > 0.05
  t.was[0] = x
  t.was[1] = y
  t.was[2] = z
  // A landing or a bounce. The harder it hits, the further it carries.
  const noisy = knock.n > t.rings
  if (noisy) t.rings = knock.n
  // Eyes for the dusk, where a movement counts for more than a shape. Fog hides
  // both but holds the scent, and a still night carries sounds.
  const { night = 0, haze = 0 } = air

  spot.x = x
  spot.y = g.y + Math.max(0.16, lift)
  spot.z = z
  let open
  const clear = () => (open ??= clearView(d.solid, eye, spot))
  let gain = 0,
    how = ''
  if (r < 1.25 && Math.abs(g.y - d.basis) < 0.8) {
    gain = 9
    how = '碰到'
  }
  if (!how && !dark) {
    const off = Math.abs(wrap(Math.atan2(x - eye.x, z - eye.z) - gaze))
    // A sharp cone ahead. At the edge of the field only motion stands out.
    const acuity = smooth(1.85, 0.87, off)
    const range =
      12.5 *
      (trait.glint ?? 1) *
      (moving ? 1.45 + 0.25 * night : 1) *
      (1 - 0.35 * Math.max(air.rain, air.snow || 0)) *
      (1 - 0.22 * night) *
      (1 - 0.4 * haze)
    const reach = range * mix(moving ? 0.5 : 0.24, 1, acuity)
    if (off < 1.85 && r < reach && clear()) {
      gain = 0.9 + 5.2 * (1 - r / reach)
      how = '看见'
    }
  }
  if (how) {
    t.seen = q.seconds
    t.x = x
    t.y = g.y
    t.z = z
    t.lift = lift
    t.gone = false
  } else {
    let vague = false
    if (trait.smell) {
      // Scent drifts with the wind and creeps around corners.
      const along = r > 0.01 ? ((d.x - x) * air.windX + (d.z - z) * air.windZ) / r : 0
      const range =
        trait.smell *
        (1 + 0.55 * sat(air.wind) * along) *
        (1 - 0.4 * air.rain) *
        (1 + 0.1 * night + 0.12 * haze) *
        (dark ? 0.5 : 1)
      if (r < range) {
        const w = (1 - r / range) * (clear() ? 1 : 0.6)
        if (w > 0.06) {
          gain = 0.2 + 0.95 * w
          how = '闻到'
          vague = true
        }
      }
    }
    if (vague && q.seconds - t.seen > 3) guess(q, t, x, g.y, z, r)
  }
  if (noisy) {
    const hit = mix(0.55, 1.1, smooth(0.6, 5, knock.v))
    const far = (3 + 14 * trait.loud * hit) * (1 + 0.18 * night)
    const level = (1 - r / far) * (clear() ? 1 : 0.55) * (1 - 0.3 * air.rain) * (dark ? 0.6 : 1)
    if (level > 0.07) {
      gain = Math.max(gain, 10)
      if (!how || how === '闻到') {
        how = '听见'
        if (q.seconds - t.seen > 1) guess(q, t, x, g.y, z, r)
      }
      t.look = q.seconds + 1.3
      if (trait.fright && level > 0.24 && knock.v > shock) t.bang = q.seconds
    }
  }
  if (!how) return
  t.how = how
  t.at = q.seconds
  t.gone = false
  if (moving && t.known >= 0.5) t.look = Math.max(t.look, q.seconds + 0.55)
  const before = t.known
  t.known = Math.min(1, before + gain * beat)
  if (before < 0.5 && t.known >= 0.5) {
    t.since = q.seconds
    t.look = q.seconds + 1.75
  }
}
// Ears and nose tell a direction and roughly how far, never the spot. The
// error is fixed per object, so the head does not wander while it listens.
function guess(q, t, x, y, z, r) {
  const a = 2 * Math.PI * chance(q.seed ?? 0, 0, 500 + t.salt),
    e = Math.min(2.6, 0.17 * r)
  t.x = x + e * Math.sin(a)
  t.z = z + e * Math.cos(a)
  t.y = height(t.x, t.z, y)
  t.lift = 0
}

// ---- where the eyes go ---------------------------------------------------
const salience = (q, t) =>
  t.known < 0.5 || q.seconds > t.look
    ? 0
    : 1 + (q.seconds - t.bang < 1.5 ? 2 : 0) + (t.done ? 0 : 0.6) - 0.02 * t.dist
// Several things at once: stay with one for a moment. A clearly stronger one
// may take over, two equal ones must not pull the head back and forth.
function settleGaze(q, d) {
  const s = q.sense
  let best = null,
    score = 0
  for (const t of s.traces) {
    t.dist = dist(t.x - d.x, t.z - d.z)
    const v = salience(q, t) + (t.id === s.focus ? 0.45 : 0)
    if (v > score) {
      best = t
      score = v
    }
  }
  const id = best?.id ?? null
  if (id === s.focus) return
  const now = s.focus == null ? null : traceOf(q, s.focus)
  if (now && q.seconds < s.held && salience(q, now) && !(best && q.seconds - best.bang < 0.3)) return
  s.focus = id
  s.held = q.seconds + 0.9
}

// True on a beat, when a reaction may be considered.
export function perceive(q, d, air, canopy = null) {
  const s = q.sense
  if (!q.auto) {
    // The player leads. Nothing here may turn the head or the ears.
    if (s.traces.length) s.traces = []
    s.focus = null
    return false
  }
  if (!q.gifts.length && !s.traces.length) return false
  if (++s.beat < every) return false
  s.beat = 0
  const gaze = lookOut(d),
    dark = shut.has(d.id)
  for (let i = 0; i < q.gifts.length && i < 48; i++) {
    const g = q.gifts[i]
    if (!present(g) || dist(g.x - d.x, g.z - d.z) > 26) continue
    const knock = knockOf(g, canopy),
      t = remember(s, g, knock)
    if (t) sense(q, d, air, t, g, knock, gaze, dark)
  }
  for (let i = s.traces.length - 1; i >= 0; i--) {
    const t = s.traces[i]
    t.gone = !present(giftOf(q, t.id))
    // A thing that has left the world is missed only after a look at the
    // place, or it slips the mind.
    if (q.seconds - t.at > (t.done || t.gone ? memory : errand)) t.known = Math.max(0, t.known - 0.25 * beat)
    if (t.gone && q.task?.gift !== t.id && (t.known < 0.5 || t.done || q.seconds - t.at > memory))
      s.traces.splice(i, 1)
  }
  settleGaze(q, d)
  return true
}
// Is the place of a trace in plain view? Then a missing object is noticed.
export function inView(d, t) {
  const gaze = lookOut(d)
  if (dist(t.x - d.x, t.z - d.z) > 9 || Math.abs(wrap(Math.atan2(t.x - eye.x, t.z - eye.z) - gaze)) > 1.2)
    return false
  spot.x = t.x
  spot.y = t.y + 0.16
  spot.z = t.z
  return clearView(d.solid, eye, spot)
}
