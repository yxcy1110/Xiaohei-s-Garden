// What the kitten cares about is intentionally independent from how it
// walks and poses. A future policy only sees this small plain observation.
import { DT } from '#core/time.mjs'
import { sat, dist } from '#game/world/terrain/terrain.mjs'
import { chance } from './chance.mjs'
import { pull } from './places.mjs'
import { served } from './bowl.mjs'

export const daily = ['喝水', '进食', '追蝶', '玩伴', '散步', '小憩']
export const games = ['逗猫', '传球', '衔回']
export const tricks = ['引金', '穿梭']
export const requests = [...daily, ...games, ...tricks]
export const commands = [...requests, '自主', '手动', '停下', '落点']
// A hand on the controls ends these at once and the kitten stands up. The last
// rows belong to things it finds. A library may lack them.
export const socialClips = [
  '喝水',
  '进食',
  '扑蝶',
  '拨球',
  '叼起',
  '放球',
  '引金',
  '穿梭',
  '翻金',
  '聚金',
  '闻闻',
  '歪头',
  '受惊',
  '雀跃',
  '舔爪',
  '探爪',
  '踩奶'
]
// How much the kitten has learnt to do of its own accord. A take keeps the number
// it was made with. 1 added 探爪 and 踩奶, 2 lets the player move on from a
// spontaneous gesture like 伸腰 without waiting for the whole clip. Version
// 3 adds grooming and play on arrival, including drying off after a swim.
export const skills = 3
export const freshNeeds = () => ({ hunger: 0.28, thirst: 0.39, energy: 0.92, play: 0.71, joy: 0.72 })
export const validNeeds = q =>
  q && Object.keys(freshNeeds()).every(k => Number.isFinite(q[k]) && q[k] >= 0 && q[k] <= 1)

export function feeling(q) {
  if (q.energy < 0.39) return '困了'
  if (q.thirst > 0.576) return '口渴'
  if (q.hunger > 0.586) return '肚子饿'
  if (q.joy < 0.47) return '闷闷的'
  if (q.play > 0.62 && q.energy > 0.54) return '好奇'
  if (q.joy > 0.81) return '开心'
  return '安心'
}

// Per second: at rest, extra at a run, extra in the sun. A full belly and one
// drink now last for a trip over the bridge and back. A whole bowl keeps the
// kitten going for about as long as the dish stays empty, see bowl.mjs. Takes
// from before 0.6 keep the old appetite, or their naps would end at another tick.
const appetite = { thirst: [0.0043, 0.0062, 0.002], hunger: [0.0022, 0.0017], effort: 0.007 }
const older = { thirst: [0.005, 0.009, 0.002], hunger: [0.005, 0.003], effort: 0.008 }
export function metabolize(q, d, air, legacy = false) {
  const { thirst, hunger, effort } = legacy ? older : appetite
  const speed = Math.min(1, d.speed / 6)
  const resting = d.id === '熟睡' || d.id === '趴下'
  q.thirst = sat(q.thirst + DT * (thirst[0] + thirst[1] * speed + thirst[2] * air.sun))
  q.hunger = sat(q.hunger + DT * (hunger[0] + hunger[1] * speed))
  q.energy = sat(q.energy + DT * (resting ? 0.084 : d.id === '坐姿' ? 0.016 : -0.0017 - speed * effort))
  q.play = sat(q.play + DT * (resting ? 0.002 : 0.011))
  // A pleasant event makes a short peak. Let the underlying needs and
  // weather determine how the kitten feels between rewards.
  const balance = sat(
    0.82 - 0.29 * q.hunger - 0.33 * q.thirst + 0.11 * q.energy - 0.18 * air.rain - 0.058 * (air.snow || 0)
  )
  q.joy = sat(q.joy + (balance - q.joy) * (DT * 0.076))
}
// Each bite at the bowl has stilled its share of hunger already, see bowl.mjs.
export function reward(q, id, legacy = false) {
  if (id === '进食' && legacy) q.hunger = 0.04
  if (id === '喝水') q.thirst = 0.025
  if (id === '小憩') q.energy = sat(q.energy + 0.27)
  if (['玩伴', '追蝶', ...games].includes(id)) {
    q.play = sat(q.play - 0.47)
    q.energy = sat(q.energy - 0.093)
  }
  const bonus = id === '散步' ? 0.025 : id === '小憩' ? 0.049 : id === '喝水' || id === '进食' ? 0.079 : 0.154
  q.joy = sat(q.joy + bonus)
}

export function observe(state, d, env, bowl, bank) {
  const { air, buddy, butterflies } = env
  const distance = p => (p ? dist(p.x - d.x, p.z - d.z) : Infinity)
  let fly = Infinity
  for (const b of butterflies) if (b.visible > 0.48) fly = Math.min(fly, distance(b))
  return {
    needs: { ...state.needs },
    weather: { rain: air.rain, snow: air.snow, sun: air.sun, season: air.season },
    distance: {
      喝水: distance(bank),
      // An empty dish is no place to go to.
      进食: served(state) ? distance(bowl) : Infinity,
      追蝶: fly,
      玩伴: buddy.mode === '伴行' ? distance(buddy) : Infinity,
      散步: 0,
      小憩: 0
    },
    since: Object.fromEntries(daily.map(id => [id, state.seconds - (state.recent[id] ?? -90)])),
    previous: state.last,
    swimming: d.id === '游泳',
    // Where the garden calls and how strongly, then a passing fancy for each
    // activity between -1 and 1. Takes from before 0.6 carry no seed and
    // keep their old choices.
    outing: state.seed == null ? { place: '', pull: 0 } : pull(state, d, env),
    whim: Object.fromEntries(
      daily.map((id, i) => [id, state.seed == null ? 0 : 2 * chance(state.seed, state.turn, i) - 1])
    )
  }
}
// Scores are comparable; a remote meal should still win if the kitten is
// hungry. Decisions are revisited only at rest, never on every frame.
export function ranked(o) {
  const { needs: q, weather: a, previous, since, distance } = o
  const bad = Math.max(a.rain, a.snow)
  const outside = 1 - 0.84 * bad
  const away = o.outing?.pull ?? 0
  const weights = {
    喝水: 0.12 + 1.73 * q.thirst * q.thirst,
    进食: 0.12 + 1.81 * q.hunger * q.hunger + 0.12 * a.rain,
    小憩: 0.16 + 1.51 * (1 - q.energy) ** 2 + 0.22 * a.rain,
    追蝶: (0.128 + 0.98 * q.play + 0.237 * sat(1 - distance.追蝶 / 10)) * q.energy * outside,
    玩伴: (0.139 + 0.61 * q.play) * (0.37 + 0.63 * q.energy),
    散步: 0.27 + 0.18 * q.energy + 0.16 * outside + 0.3 * away
  }
  return daily
    .map(id => {
      const distanceCost = Math.min(0.35, distance[id] * 0.009)
      const repeat = sat((23 - since[id]) / 23) * 0.64 + (previous === id ? 0.32 : 0)
      const available =
        Number.isFinite(distance[id]) &&
        (id !== '追蝶' || (distance[id] < 13 && outside > 0.34)) &&
        (!o.swimming || ['进食', '喝水', '散步'].includes(id))
      return {
        id,
        score: available
          ? weights[id] + 0.12 * sat(since[id] / 48) + 0.24 * (o.whim?.[id] ?? 0) - distanceCost - repeat
          : -Infinity
      }
    })
    .sort((a, b) => b.score - a.score)
}
export function choose(observation) {
  return ranked(observation)[0].id
}
