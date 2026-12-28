// Where a free kitten likes to go, and why. A place is a patch of the garden
// with a character, never a stop on a tour. The choice weighs what the kitten
// needs, the sky, how long ago it was there and how far it is, plus a whim
// from the session seed. It is evaluated once when a walk begins.
import {
  bridgeX,
  bridgeZ,
  clamp,
  dist,
  length,
  mix,
  sat,
  smooth,
  water
} from '#game/world/terrain/terrain.mjs'
import { K } from '#game/world/terrain/units.mjs'
import { watercourse } from '#game/world/terrain/valley.mjs'
import { bearing } from '#game/movement/swimming.mjs'
import { chance, surprise } from './chance.mjs'
import { gap, heading, point, safeLanding } from './targets.mjs'
import { served } from './bowl.mjs'

// Drawing units, like the zones of the site plan. `r` is how far from the
// centre the kitten may settle. The traits are strengths between 0 and 1.
export const places = [
  { id: '草坡', x: -9, z: 90, r: 9, grass: 1, sun: 1 },
  { id: '红枫树下', x: -27, z: 86, r: 6, grass: 0.6, shade: 1, cover: 0.45 },
  { id: '南坡顶', x: 8, z: 104, r: 6, grass: 1, sun: 1, view: 0.6 },
  { id: '南坡花丛', x: -30, z: 57, r: 7, flowers: 1, grass: 0.6, sun: 0.8 },
  { id: '西坡花丛', x: -68, z: 86, r: 8, flowers: 1, grass: 0.8, sun: 0.8 },
  { id: '青石小径', x: 9, z: 66, r: 6, sun: 0.7, grass: 0.4 },
  { id: '绣球丛', x: 57, z: 50, r: 5, flowers: 1, shade: 0.5 },
  { id: '垂柳荫', x: 40, z: 54, r: 5, shade: 1, cover: 0.55 },
  { id: '鸢尾浅滩', x: -80, z: 38, r: 5, flowers: 0.6, brink: 1 },
  { id: '桥头南岸', x: 8, z: 44, r: 4, brink: 0.6 },
  { id: '叠石清泉', x: 76, z: -18, r: 5, brink: 0.8, view: 0.5 },
  { id: '桥顶', x: 7.2, z: 4, r: 4, view: 1 },
  { id: '菜畦', x: -27.5, z: -56.7, r: 3, yard: 1, grass: 0.3 },
  { id: '晒架旁', x: -19, z: -41, r: 5, yard: 1, sun: 0.6 },
  { id: '临水石栏', x: -8, z: -31, r: 4, yard: 1, view: 0.6 },
  { id: '摇椅旁', x: 10, z: -47, r: 3, yard: 1, sun: 0.4 },
  { id: '小舟埠头', x: -63, z: -23, r: 3, brink: 1, view: 0.5 },
  { id: '屋檐下', x: 22.6, z: -66, r: 1, yard: 1, cover: 1 },
  { id: '睡莲池', x: -42, z: 9, r: 6, wet: 1 },
  { id: '西水湾', x: -72, z: 11, r: 5, wet: 1 },
  { id: '桥西水面', x: -16, z: 4, r: 5, wet: 1 },
  { id: '下游水面', x: 26, z: 0, r: 5, wet: 0.9 }
].map(({ x, z, r, ...rest }) => ({ ...rest, x: x / K, z: z / K, r: r / K }))
const byId = new Map(places.map((p, i) => [p.id, { ...p, i }]))
export const placeOf = id => byId.get(id)

// The two banks. The bridge counts as whichever end is nearer.
export const bankOf = p => (p.z * K > watercourse(clamp(p.x * K, -106, 96)) ? 1 : -1)
export const spell = air => Math.max(air.rain, air.snow || 0)

// ---- memory --------------------------------------------------------------
// One small record per place. It fades by itself, so it needs no cleaning.
export const freshRoam = () => ({ seen: {}, side: 0, since: 0, sip: -1 })
// Ages instead of times survive a reset of the clock when a take begins.
export function packRoam(q) {
  const seen = {}
  for (const [id, m] of Object.entries(q.roam.seen))
    seen[id] = { age: q.seconds - m.at, n: m.n, miss: m.miss }
  return { seen, side: q.roam.side, stay: q.seconds - q.roam.since, sip: q.roam.sip }
}
export function unpackRoam(data) {
  const roam = freshRoam()
  if (!data || typeof data !== 'object') return roam
  const amount = (v, most) => (Number.isFinite(v) ? clamp(v, 0, most) : 0)
  for (const { id } of places) {
    const m = data.seen?.[id]
    if (m) roam.seen[id] = { at: -amount(m.age, 1e6), n: amount(m.n, 1e6), miss: amount(m.miss, 1e6) }
  }
  roam.side = data.side === 1 || data.side === -1 ? data.side : 0
  roam.since = -amount(data.stay, 1e6)
  roam.sip = Number.isInteger(data.sip) ? data.sip : -1
  return roam
}
const recall = (q, id) => (q.roam.seen[id] ??= { at: q.seconds - 900, n: 0, miss: 0 })
export function visited(q, id) {
  const m = recall(q, id)
  m.at = q.seconds
  m.n++
  m.miss = 0
}
export function missed(q, id) {
  const m = recall(q, id)
  m.at = q.seconds
  m.miss++
}
// Once a second: which bank, and whether a place was at least passed by.
export function passBy(q, d) {
  const side = bankOf(d)
  if (side !== q.roam.side) {
    q.roam.side = side
    q.roam.since = q.seconds
  }
  for (const p of places)
    if (dist(p.x - d.x, p.z - d.z) < p.r + 0.8) {
      const m = recall(q, p.id)
      m.at = Math.max(m.at, q.seconds - 45)
    }
}

// ---- choice --------------------------------------------------------------
const seasons = { 春: 0.62, 夏: 1, 秋: 0.42, 冬: 0 }
function appeal(p, { needs: n, air, roam, seconds, side, settled, supper }) {
  const bad = spell(air),
    fine = sat(air.sun) * (1 - bad)
  const m = roam.seen[p.id]
  const fresh = m ? (1 - Math.exp(-(seconds - m.at) / 150)) / Math.sqrt(1 + 0.24 * m.n) : 1
  let v = 0.62 * fresh * (0.55 + 0.45 * n.play)
  if (p.wet) {
    // A swim is for a warm, bright day and a rested kitten.
    // It never opens the day, and a full belly waits a little.
    const warm = fine * (seasons[air.season] ?? 1)
    if (!settled || warm < 0.3 || n.energy < 0.42) return -Infinity
    v += p.wet * (0.5 * warm + 0.2 * smooth(0.45, 0.85, n.energy) + 0.16 * n.play - 0.62)
  }
  v += 0.2 * fine * (p.sun || 0) + 0.24 * fine * n.play * (p.flowers || 0)
  v += 0.14 * n.energy * n.play * (p.grass || 0) + 0.17 * n.joy * (p.view || 0)
  v += 0.2 * (1 - n.energy) * (p.shade || 0) + 0.24 * n.thirst * (p.brink || 0)
  // Hunger draws it to the dish, as long as there is something in it.
  if (supper) v += 0.4 * smooth(0.42, 0.8, n.hunger) * (p.yard || 0)
  // Bad weather asks for a roof, or at least a thick crown.
  v += bad * (1.5 * (p.cover || 0) - 0.95)
  // The far bank grows more tempting the longer one bank has been home.
  if (side !== bankOf(p) && !p.wet) v += (1 - bad) * (0.4 * smooth(45, 190, seconds - roam.since) - 0.1)
  if (m?.miss) v -= 0.9 * Math.min(2, m.miss) * Math.exp(-(seconds - m.at) / 120)
  return v
}
// Path length without a search: a detour over the bridge when it is needed.
function roadTo(d, p) {
  const direct = dist(p.x - d.x, p.z - d.z)
  if (p.wet || bankOf(d) === bankOf(p)) return direct
  return Math.max(
    direct,
    dist(d.x - bridgeX, d.z - bridgeZ) + dist(p.x - bridgeX, p.z - bridgeZ) - 0.12 * length
  )
}
const spread = 0.17
// All places in order of preference right now.
export function wishes(q, d, env) {
  const view = {
    needs: q.needs,
    air: env.air,
    roam: q.roam,
    seconds: q.seconds,
    side: bankOf(d),
    settled: !!q.last && q.seconds - (q.recent.进食 ?? -90) > 14,
    supper: served(q)
  }
  const effort = 0.0062 + 0.013 * (1 - q.needs.energy) + 0.012 * smooth(0.5, 0.9, q.needs.hunger)
  const list = []
  for (let i = 0; i < places.length; i++) {
    const p = places[i],
      road = roadTo(d, p)
    // Standing on it already is not an outing.
    if (road < p.r + 1.9) continue
    const base = appeal(p, view) - road * effort
    if (base === -Infinity) continue
    list.push({ p, road, base, score: base + spread * surprise(chance(q.seed, q.turn, 100 + i)) })
  }
  return list.sort((a, b) => b.score - a.score)
}
// How strongly the garden calls, for the policy. Between 0 and 1.
export function pull(q, d, env) {
  const [best] = wishes(q, d, env)
  return best ? { place: best.p.id, pull: smooth(0.25, 1.15, best.score) } : { place: '', pull: 0 }
}

// ---- the way there -------------------------------------------------------
const afloat = (x, z) => ({ x, z, y: bearing(x, z) })
// The banks of the creek are never flat. A slope that a cat stands on while it
// looks at the water is fine there, a wet or a narrow one is not.
export function footing(d, s, brink = 0) {
  if (safeLanding(d, s, 0.12)) return true
  if (!brink || s.y < water + 0.06 || !d.trail.room(s.x, s.z, 0.12, -1, s.y)) return false
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2
    if (Math.abs(point(s.x + 0.63 * Math.sin(a), s.z + 0.63 * Math.cos(a), s.y).y - s.y) > 0.34) return false
  }
  return true
}
export function settleAt(d, p, q, salt) {
  for (let i = 0; i < 7; i++) {
    const a = 2 * Math.PI * chance(q.seed, q.turn, salt + 2 * i)
    const r = p.r * Math.sqrt(chance(q.seed, q.turn, salt + 2 * i + 1)) * (i < 5 ? 1 : 0.4)
    const s = p.wet
      ? afloat(p.x + r * Math.sin(a), p.z + r * Math.cos(a))
      : point(p.x + r * Math.sin(a), p.z + r * Math.cos(a))
    if (p.wet ? s.y < water - 0.55 && d.trail.room(s.x, s.z, 0.2, -1, s.y) : footing(d, s, p.brink)) return s
  }
  return null
}
// Bend a long leg to one side. Nobody walks the same line twice, and the
// shortest path hugs the same posts every time.
function bend(d, from, to, q, salt) {
  const L = gap(from, to)
  if (L < 7.5) return null
  const yaw = heading(from, to),
    u = mix(0.34, 0.66, chance(q.seed, q.turn, salt)),
    off = (chance(q.seed, q.turn, salt + 1) * 2 - 1) * Math.min(5.2, 0.27 * L)
  for (const w of [1, 0.55, 0.25]) {
    const x = mix(from.x, to.x, u) + Math.cos(yaw) * off * w,
      z = mix(from.z, to.z, u) - Math.sin(yaw) * off * w
    const p = point(x, z)
    if (bankOf(p) === bankOf(to) && safeLanding(d, p, 0.14)) return p
  }
  return null
}
// Both ends of the crossing. The line over the deck shifts from day to day.
function crossing(d, side, q) {
  const off = (chance(q.seed, q.turn, 61) * 2 - 1) * 1.15
  return [side, -side].map(s => point(bridgeX + off, bridgeZ + s * (length + 1.15)))
}
// Climb out where it is easy: any dry place, the nearer the likelier.
function landfall(q, d, env, from) {
  const list = wishes(q, { x: from.x, z: from.z }, env).filter(w => !w.p.wet && w.p.id !== '桥顶')
  let best = null,
    score = -Infinity
  for (const w of list) {
    const v = w.score - 0.075 * gap(from, w.p)
    if (v > score) {
      score = v
      best = w.p
    }
  }
  const at = best && settleAt(d, best, q, 330)
  return at && { p: best, at }
}
function wayTo(d, p, at, q) {
  const side = bankOf(d),
    path = []
  if (p.id === '桥顶') path.push(crossing(d, side, q)[0])
  else if (!p.wet && side !== bankOf(at) && d.basis >= water - 0.05) path.push(...crossing(d, side, q))
  const from = path.at(-1) || point(d.x, d.z, d.basis)
  const mid = !p.wet && p.id !== '桥顶' && bend(d, from, at, q, 71)
  if (mid) path.push(mid)
  path.push(at)
  // Skip a gate post we are already standing next to.
  while (path.length > 1 && gap(path[0], d) < 1.7) path.shift()
  return path
}
function plan(q, d, p, path, extra) {
  let road = 0,
    last = d
  for (const s of path) {
    road += gap(last, s)
    last = s
  }
  const lively = q.needs.energy > 0.3
  const amble = mix(5.5, 10.5, chance(q.seed, q.turn, 81))
  return {
    place: p.id,
    path,
    // Trot off over the distance, then slow down and look about. A short or a
    // weary outing is a stroll from beginning to end.
    stroll: lively && (road > 17 || chance(q.seed, q.turn, 82) < 0.52) ? amble : Infinity,
    road,
    ...extra
  }
}
export function outing(q, d, env) {
  let tried = 0
  for (const { p } of wishes(q, d, env)) {
    if (tried++ > 3) break
    const at = settleAt(d, p, q, 300)
    if (!at) continue
    if (!p.wet) return plan(q, d, p, wayTo(d, p, at, q), {})
    const shore = landfall(q, d, env, at)
    if (!shore) continue
    return plan(q, d, p, [...wayTo(d, p, at, q), shore.at], { ashore: shore.p.id, wet: true })
  }
  return null
}
// The sky opened on the way. Run for the best cover within reach.
export function refuge(q, d) {
  let best = null,
    cost = Infinity
  for (const p of places) {
    if (!(p.cover > 0.4)) continue
    const v = roadTo(d, p) * (1.45 - 0.75 * p.cover)
    if (v >= cost) continue
    const at = p.id === '屋檐下' ? point(p.x, p.z) : settleAt(d, p, q, 350)
    if (!at) continue
    cost = v
    best = { p, at }
  }
  return best && plan(q, d, best.p, wayTo(d, best.p, best.at, q), { stroll: 1.5, fled: true })
}

// What to do on arrival. Only clips that this library really contains.
export function pastime(q, d, place, soaked = false) {
  const p = placeOf(place),
    u = chance(q.seed, q.turn, 91),
    has = id => Object.hasOwn(d.lib, id)
  if (soaked && q.skills >= 3 && has('甩水')) return '甩水'
  if (soaked && has('甩头')) return '甩头'
  if (!p || d.id === '游泳') return ''
  const flat = safeLanding(d, point(d.x, d.z, d.basis), 0.5)
  // Keep the choice deterministic across a seek. Leave the old ranges
  // intact for earlier visits, slopes and libraries without these clips.
  const relaxed = q.skills >= 3 && flat
  if (relaxed && p.flowers) {
    if (u < 0.12 && q.needs.energy > 0.5 && has('捉虫')) return '捉虫'
    if (u < 0.22 && has('打喷嚏')) return '打喷嚏'
  }
  if (p.flowers && has('闻闻') && u < 0.6) return '闻闻'
  if (p.grass && flat && q.needs.play > 0.45 && q.needs.energy > 0.5 && u < 0.22 * p.grass)
    return chance(q.seed, q.turn, 92) < 0.5 ? '左翻滚' : '右翻滚'
  if (u < 0.36) return flat ? '伸腰' : ''
  if (relaxed && (p.grass || p.cover) && u < 0.56) {
    const choice = chance(q.seed, q.turn, 93)
    if (p.grass && q.needs.energy > 0.55 && choice < 0.2 && has('刨坑')) return '刨坑'
    const id = choice < 0.4 ? '洗脸' : choice < 0.6 ? '挠耳' : choice < 0.8 ? '打哈欠' : '揣手'
    if (has(id)) return id
  }
  if (u < (p.view || p.cover || p.shade ? 0.85 : 0.6)) return '坐下'
  return ''
}
