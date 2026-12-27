// Choreography for the seven coins. Every position is a closed form of the
// reference frame, so a replay, a seek and the live view agree without any
// stored state. Axes follow the kitten: side is its left, ahead is where it
// faces. Lengths are actor units and the head stays clear of every path.
import { effectClock, phaseAt, earlierEnd } from './cues.mjs'
import { smooth, mix, clamp, height, water, blocks } from '#game/world/terrain/terrain.mjs'
import { wrap } from '#core/math.mjs'
import { chance } from './chance.mjs'

const pi = Math.PI,
  turn = 2 * pi,
  C = Math.cos,
  S = Math.sin
export const coinCount = 7
export const coinActs = ['引金', '翻金', '聚金']

// Three performances in each block of three turns, in a shuffled order. The
// first of a block never repeats the last of the one before it. This reads
// two plain values and changes nothing, so the same turn always gives the
// same answer. Pass the last performance if other activities ran in between.
const orders = [
  [0, 1, 2],
  [0, 2, 1],
  [1, 0, 2],
  [1, 2, 0],
  [2, 0, 1],
  [2, 1, 0]
]
function shuffled(block) {
  let h = Math.imul(block + 1, 0x9e3779b1)
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b)
  return (h ^ (h >>> 13)) >>> 0
}
function order(block) {
  // Even blocks are free. An odd one is chosen to fit both neighbours.
  if (block % 2 === 0) return orders[shuffled(block) % 6]
  const before = orders[shuffled(block - 1) % 6][2],
    after = orders[shuffled(block + 1) % 6][0]
  const fits = orders.filter(q => q[0] !== before && q[2] !== after)
  return fits[shuffled(block) % fits.length]
}
export function coinAct(turn, previous = '') {
  const n = Number.isSafeInteger(turn) && turn > 0 ? turn : 0
  const pick = order(Math.floor(n / 3))[n % 3]
  if (coinActs[pick] !== previous) return coinActs[pick]
  return coinActs[(pick + 1 + (n % 2)) % 3]
}

// The next performance of this visit. The first is always 引金, as the button
// says. From then on they take turns, from a place in the order that depends on
// the session. Takes from before 0.6 and the old short file know only 引金, and
// watching one uses up no turn.
export function nextCoinAct(q, lib) {
  const n = q.coins || 0,
    old = q.seed == null || lib.引金.end === earlierEnd('引金'),
    act = n && !old ? coinAct(Math.floor(300 * chance(q.seed, 0, 77)) + n, q.coin) : '引金'
  if (!old) q.coins = n + 1
  return (q.coin = Object.hasOwn(lib, act) ? act : '引金')
}

// Remaining travel of something that moves at one unit per frame, then
// settles at zero over a few frames instead of stopping dead.
const settle = (left, soft = 2.2) => (left > 40 ? left : soft * Math.log1p(Math.exp(left / soft)))
const bell = u => (u > 0 && u < 1 ? S(pi * u) : 0)
const hop = u => (u > 0 && u < 1 ? 4 * u * (1 - u) : 0)

// 引金：绕身一圈，收成爪前的一道弧，随爪尖起伏三次，再依次归位。
const spin = 0.19,
  first = -1.68,
  gap = 0.497
const beats = [76, 88, 100]
function arc(i, t, q) {
  const slot = first + gap * i
  // Coins circle at an even spacing. Each leaves the ring when it reaches
  // its own place on the arc, so nothing cuts across the head or back.
  const at = 66.4 - (i * (turn / 7 - gap)) / spin
  const left = spin * settle(at - t)
  const rise = smooth(6 + i * 0.94, 19 + i * 0.7, t)
  const low = smooth(at - 16, at - 5, t),
    near = smooth(at - 10, at + 2, t)
  const sway = 0.13 * S((t - 68) * 0.131) * smooth(68, 75, t) * smooth(112, 105, t)
  const angle = slot - left + sway
  // Wide enough for a raised nose, which the first version brushed.
  const ring = 1.87 + 0.14 * S(t * 0.13 + i) + 0.4 * (1 - rise)
  const reach = mix(ring, 0.84, near)
  let lift = 0,
    flip = 0
  for (let b = 0; b < 3; b++) {
    const k = t - beats[b] - 1.3 * (b === 1 ? 6 - i : i)
    lift += 0.14 * bell(k / 9)
    flip += (b === 1 ? -turn : turn) * smooth(0, 9, k)
  }
  const down = smooth(112 + 1.7 * i, 118 + 1.7 * i, t)
  const air = 1.44 + 0.38 * S(2 * angle) + 0.57 * S(t * 0.12 - 2.28)
  q.side = mix(-0.52, -0.38, rise) * (1 - near) - 0.28 * near + reach * S(angle)
  q.ahead = 0.72 * near + reach * C(angle)
  q.up = mix(0.14, mix(air, 0.36, low), rise) + lift
  q.up = mix(q.up, 0.022, down) + 0.17 * bell((t - 112 - 1.7 * i) / 6)
  q.floor = Math.max(1 - rise, down)
  q.tilt = -1.9 * left + flip + 0.5 * pi * down
  q.face = angle
  q.roll = 1.1 * left
  q.size = smooth(0, 0.23, rise) * smooth(130.5, 123.5 + 0.5 * i, t)
}

// 翻金：贴着地面排成一行。两次拍地各送出一道翻转，第三次齐翻。
const queue = 0.415
function row(i, t, q) {
  const c = i - 3
  const born = 4 + 1.45 * i
  const up = smooth(born, born + 6.5, t)
  const one = (t - 22 - 2.1 * i) / 10,
    two = (t - 46 - 1.5 * (6 - i)) / 9.5,
    all = (t - 68) / 13
  const flat = smooth(83 + 0.8 * i, 88 + 0.8 * i, t)
  q.side = -0.06 + queue * c
  // A shallow bow keeps the ends at the same distance from the paws.
  q.ahead = 1.76 - 0.025 * c * c
  q.up = mix(-0.2, 0.186, up) + 0.42 * hop(one) + 0.5 * hop(two)
  // The middle stays low in the last throw and leaves the eyes open.
  q.up += (0.3 + 0.062 * c * c) * hop(all)
  q.up = mix(q.up, 0.022, flat)
  q.floor = 1
  q.tilt = -turn * smooth(0, 1, one) - 2 * turn * smooth(0, 1, all) + 0.5 * pi * flat
  q.face = 0.06 * c + turn * smooth(0, 1, two) + 0.5 * pi * (1 - up)
  q.roll = 0
  q.size = smooth(0, 0.5, up) * smooth(95, 89.5, t)
}

// 聚金：七片落叶一样飘下来，躺稳后滚到爪前叠成一摞，按一下收走。
const falls = [2, 5, 0, 3, 6, 1, 4],
  joins = [5, 3, 1, 0, 2, 4, 6]
function drift(i, t, q) {
  const born = 4 + 2.7 * falls[i]
  const u = clamp((t - born) / 24, 0, 1)
  const angle = -1.4 + 0.4667 * i
  const loose = (1 - u) * smooth(0, 0.12, u)
  // The swing runs along the ring, away from the ears. The middle ones come
  // down beside the face and only turn in front of it below the chin.
  const side = i < 3 ? -1 : 1,
    aside = side * Math.max(0, 0.98 - Math.abs(angle)) * smooth(0.97, 0.66, u)
  const swing = angle + aside + 0.19 * S((t - born) * 0.39 + i) * loose
  const x0 = 1.74 * S(swing),
    z0 = 0.42 + 1.74 * C(swing)
  const n = joins[i]
  const start = 51 + 2.1 * n
  const w = smooth(start, start + 10.5, t)
  const x1 = -0.16,
    z1 = 1.47
  const span = Math.hypot(x1 - x0, z1 - z0)
  // Stand up, roll on the rim, then drop on the pile. The last one waits
  // for the pile to grow, so no two coins share a place.
  const stand = smooth(start - 4, start, t) * smooth(start + 11.5, start + 8, t)
  const press = smooth(71, 73, t) * smooth(77, 74, t)
  const leave = clamp((t - 75 - 1.3 * (6 - n)) / 7.5, 0, 1)
  const level = 0.022 + 0.043 * n * (1 - 0.08 * press)
  q.side = mix(x0, x1, w)
  q.ahead = mix(z0, z1, w) + 0.5 * leave
  q.up = 0.022 + 3.1 * Math.pow(1 - u, 1.25)
  q.up = mix(mix(q.up, 0.186, stand), level, smooth(start + 8, start + 11.5, t))
  q.up += 0.3 * hop((t - start - 7) / 6) + 0.62 * leave * (2 - leave)
  q.floor = smooth(0, 0.8, u)
  q.tilt = 0.5 * pi * (1 - stand) + 0.62 * S((t - born) * 0.39 + i + 1.2) * loose + turn * leave
  // On its rim the coin faces across the direction of travel.
  q.face = mix(angle, Math.atan2(x1 - x0, z1 - z0) + 0.5 * pi, stand)
  q.roll = (w * span) / 0.179
  q.size = smooth(0, 3.5, t - born) * (1 - smooth(0.45, 1, leave))
}

// The 64-frame file remains valid in older recordings. It keeps the ring it
// was animated to, including its world-aligned phase.
function ring(i, t, q, yaw) {
  const rise = smooth(6 + i * 0.94, 19 + i * 0.7, t),
    down = smooth(64 - i * 0.49, 49 - i * 0.4, t)
  const w = rise * down,
    a = t * spin + (turn * i) / 7
  const r = 1.73 + 0.24 * S(t * 0.13 + i) + 0.47 * (1 - down)
  q.side = S(a - yaw) * r - (0.52 * (1 - w) + 0.38 * w)
  q.ahead = C(a - yaw) * r
  q.up = mix(0.14, 1.44 + 0.38 * S(2 * a) + 0.57 * S(t * 0.12 - 2.28), w)
  q.floor = 1 - w
  q.tilt = a * 1.43
  q.face = 0.73 - a * 0.84 - yaw
  q.roll = i * 0.52 + a
  q.size = smooth(0, 0.23, w)
}

const plans = { 引金: arc, 翻金: row, 聚金: drift }
export const coinPose = () => ({ side: 0, ahead: 0, up: 0, floor: 0, tilt: 0, face: 0, roll: 0, size: 0 })
// `end` is the length of the clip that is actually playing.
export function coinAt(act, end, i, t, yaw, out) {
  if (end === earlierEnd(act)) ring(i, t, out, yaw)
  else plans[act](i, t, out)
  return out
}

// A coin that lay on the ground is one of the seven. `i` is its number, `at`
// the frame at which it leaves the ground and `over` how long it takes to reach
// its own path. In 聚金 it stays where it is while the others rain down, and
// becomes the first of the pile.
const leads = {
  引金: { i: 6, at: 15, over: 9 },
  翻金: { i: 3, at: 8.35, over: 6.5 },
  聚金: { i: 3, at: 47, over: 11 }
}
export function coinLead(act, end, yaw) {
  if (end !== earlierEnd(act)) return leads[act]
  // The old ring is aligned to the world. Take the one that comes by in front.
  const i = Math.round(((yaw - 15 * spin) * 7) / turn)
  return { i: ((i % 7) + 7) % 7, at: 15, over: 9 }
}
const own = coinPose()
const near = (v, ref, step) => v + step * Math.round((ref - v) / step)
export const flatCoin = 0.05
// A coin in the world, ready to draw. `from` is the real one: {i, at, over, x,
// y, z, yaw}. It circles round to its path at the reach it has, never through
// the kitten.
export function coinInWorld(act, end, i, t, st, from, out) {
  const q = coinAt(act, end, i, t, st.yaw, own),
    S0 = S(st.yaw),
    C0 = C(st.yaw)
  const lead = from?.i === i ? from : null,
    w = lead ? smooth(lead.at, lead.at + lead.over, t) : 1
  let { side, ahead } = q
  if (lead && w < 1) {
    const dx = lead.x - st.x,
      dz = lead.z - st.z,
      a = dx * C0 - dz * S0,
      b = dx * S0 + dz * C0,
      a0 = Math.atan2(a, b),
      r = mix(Math.hypot(a, b), Math.hypot(side, ahead), w),
      angle = a0 + w * wrap(Math.atan2(side, ahead) - a0)
    side = r * S(angle)
    ahead = r * C(angle)
  }
  out.x = st.x + C0 * side + S0 * ahead
  out.z = st.z - S0 * side + C0 * ahead
  // On the lawn a coin rests on the tips of the grass, not between them.
  const turf = blocks(st.x, st.z, st.y) === -Infinity ? 0.15 : 0,
    floor = (out.floor = Math.max(height(out.x, out.z, st.y), water))
  // Coins in the air keep clear of rising ground as well.
  out.y = Math.max(mix(st.y, floor + turf, q.floor) + q.up, floor + Math.min(q.up, 0.19))
  out.rx = q.tilt
  out.ry = st.yaw + q.face
  out.rz = q.roll
  out.size = q.size
  if (lead && w < 1) {
    // It starts exactly as it lay, square hole included.
    const old = end === earlierEnd(act),
      rz = old ? near(-lead.yaw, out.rz, 0.5 * pi) : out.rz,
      ry = old ? near(0, out.ry, pi) : near(lead.yaw + out.rz, out.ry, 0.5 * pi)
    out.y = Math.max(mix(lead.y, out.y, w), floor + flatCoin * (1 - w))
    out.rx = mix(near(0.5 * pi, out.rx, pi), out.rx, w)
    out.ry = mix(ry, out.ry, w)
    out.rz = mix(rz, out.rz, w)
    out.size = mix(1.27, out.size, w)
  }
  return out
}

// Which performance is on stage. An activity already carries its reference
// frame. A clip started from the motion list has no activity, so derive the
// same clock from its own markers.
export function coinStage() {
  let motion = null,
    clock = null
  const now = { act: '', t: 0, end: 0 }
  return (a, st, lib) => {
    now.act = ''
    const id = coinActs.includes(a?.clip) && a.frame != null ? a.clip : a ? '' : st.id
    if (!coinActs.includes(id) || !lib[id]) return now
    // A queued pose may still belong to the take after the library was restored.
    const timing = st.id === id ? st.coin : null
    if (!a && !timing && lib[id] !== motion) {
      motion = lib[id]
      clock = effectClock(id, motion)
    }
    now.act = id
    now.t = a ? a.frame : phaseAt(timing ? timing.knots : clock, st.t)
    now.end = a?.coinEnd ?? timing?.end ?? lib[id].end
    return now
  }
}
