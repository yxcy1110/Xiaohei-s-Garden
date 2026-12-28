import { DT } from '#core/time.mjs'
import { free, into, rest } from '#game/movement/actions.mjs'
import {
  commands,
  choose,
  daily,
  freshNeeds,
  games,
  metabolize,
  observe,
  reward,
  skills,
  socialClips
} from './needs.mjs'
import { mealSpot, drinkSpot, point } from './targets.mjs'
import { progress, presentActivity } from './activities.mjs'
import { bareBowl, served, tendBowl, unpackBowl } from './bowl.mjs'
import { mouthBall, playToy } from './toys.mjs'
import { handle, handleEvents, startTease } from './tease.mjs'
import { notice } from './notice.mjs'
import { defaultSeed, validSeed } from './chance.mjs'
import { freshRoam, packRoam, passBy, unpackRoam } from './places.mjs'
import { freshSense, perceive } from './senses.mjs'
import { endGift, explore, letGo, presentGift, wonder } from './curiosity.mjs'
import {
  addOffer,
  checkOffer,
  followToy,
  packOffers,
  relinkOffers,
  stepOffers,
  unpackOffers
} from './offers.mjs'
import { hands as realHands } from './hands.mjs'
import { asked, breakOff, forget } from './asked.mjs'
import { presentTap } from './tap.mjs'

const endings = {
  喝水: '喝足了水',
  进食: '舔干净了小碗',
  追蝶: '蝴蝶飞起来了',
  玩伴: '和小伙伴碰了碰爪',
  散步: '发现了一条小路',
  小憩: '睡了个好觉',
  逗猫: '扑到了羽毛',
  传球: '球传回来啦',
  衔回: '把球带回来啦',
  引金: '铜钱归位',
  穿梭: '穿过了两道门'
}
export const aimable = [...games, '穿梭']
export const replySeconds = 2.6
function say(q, text, seconds = replySeconds) {
  q.message = text
  q.until = q.seconds + seconds
}
function order(q, id, target = null, chosen = false) {
  q.turn++
  q.toy = null
  q.wait = 0
  q.until = 0
  q.task = { id, stage: '准备', age: 0, time: 0, target, chosen }
}
// A little extra gesture can outlive the job that chose it. Remember its
// origin through a change of control, including a take begun mid-gesture.
// A roll travels under its own momentum and has to finish on its paws.
const groundGestures = new Set([
  '伸腰',
  '坐下',
  '甩头',
  '闻闻',
  '舔爪',
  '甩水',
  '捉虫',
  '打喷嚏',
  '刨坑',
  '洗脸',
  '挠耳',
  '打哈欠',
  '揣手'
])
function afterTask(q, d, id) {
  if (!id || !free(d.id) || d.pending) return
  d.pending = id
  if (q.auto && q.skills >= 2 && groundGestures.has(id) && d.stock(id)) q.pastime = id
}
function yieldPastime(q, k, led) {
  const { d, s } = k
  if (
    d.id !== q.pastime ||
    q.skills < 2 ||
    !d.stock(d.id) ||
    d.demo ||
    d.held ||
    s?.active ||
    s?.body?.override ||
    k.landShift ||
    (d.pending && d.pending !== '跳跃')
  ) {
    q.pastime = ''
    return false
  }
  // The same fade keeps running even when the player lets go. Retain
  // the point or jump, but take the direction live when the paws settle.
  if (d.id === '站立') {
    if (d.from && !q.auto) return true
    q.pastime = ''
    return false
  }
  if (q.auto || q.task || (!led && !d.destination && d.pending !== '跳跃')) return false
  if (!groundGestures.has(d.id) || !d.stock('站立')) return false
  // Prefer an earlier return to standing already in the clip. Sitting
  // down is different: it ends seated and still has a rise ahead of it.
  const id = d.id,
    clip = d.lib[id],
    settleSeconds = id === '揣手' ? 0.34 : id === '挠耳' ? 0.3 : 0.2
  if (d.t >= clip.end || (!into[id] && clip.end - d.t <= settleSeconds * clip.fps)) return false
  d.start('站立', settleSeconds)
  if (id === '揣手' || id === '挠耳') d.unfold = id
  q.pastime = '站立'
  return true
}
// A thing found on the way is no errand: the needs change with each bite, and
// neither the memory of meals nor the order of the day counts it.
function leave(q, k, result, hands) {
  const a = q.task,
    { d } = k
  letGo(q, hands, k)
  endGift(q, a, result)
  q.task = null
  d.destination = null
  q.wait = 1.7 + (q.turn % 3) * 0.4
  if (result === true) {
    q.wins.探物 = (q.wins.探物 || 0) + 1
    afterTask(q, d, a.after)
  }
  say(q, result === true ? a.ending || '看了看就走开了' : result)
}
function finish(q, k, result, hands) {
  if (q.task.gift != null) return leave(q, k, result, hands)
  const { id, ending, after } = q.task,
    { d } = k
  q.lead = null
  // Standing back up on a drinking ledge does not leave the ledge.
  // Retain the anchor across the end of the clip and replay seeks.
  if (result === true && id === '喝水') {
    const { x, y, z, yaw } = q.task.spot
    q.bank = { x, y, z, yaw }
  }
  q.last = id
  q.recent[id] = q.seconds
  q.task = null
  d.destination = null
  q.wait = q.auto && q.mode ? 9 : 3.6 + (q.turn % 3) * 0.63
  if (result === true) {
    reward(q.needs, id, q.seed == null)
    q.wins[id] = (q.wins[id] || 0) + 1
    q.keep = q.seconds + 1.54
    say(q, ending || endings[id])
    // Sit down for the view or shake off the water, then think again.
    afterTask(q, d, after)
  } else {
    q.toy = null
    say(q, result)
  }
}

// The policy gets a detached observation and may only name a daily activity.
// Playback and live input share this controller. Internal walks and marker
// contacts never dispatch player events or grow the recording.
export class Life {
  // `hands` touches the objects in q.gifts, see hands.mjs. A test may watch.
  constructor(policy = choose, hands = realHands) {
    this.policy = policy
    this.hands = hands
    this.reset()
  }
  // All that a fresh clock needs to carry on the same day: a take stores it as
  // start.life. The seed and the places seen go along, a task in hand doesn't.
  start() {
    const q = this.q,
      row = { auto: q.auto, needs: { ...q.needs }, turn: q.turn }
    if (q.seed == null) return row
    Object.assign(row, { seed: q.seed, coin: q.coin, coins: q.coins, roam: packRoam(q) })
    if (q.skills) row.skills = q.skills
    // Nor does another place or a new take fill the dish.
    if (q.bowl.left < 1) row.bowl = { ...q.bowl }
    // Only when something lies there, so that an empty yard adds nothing.
    const gifts = packOffers(q)
    return gifts.length ? { ...row, gifts, giftNo: q.giftNo } : row
  }
  // Something the player hands over, puts elsewhere or takes back. Returns the
  // gift if it was accepted, or null, which is final. It is noted here and only
  // here, so a page, a test and a replay all make the same single call.
  offer(k, payload) {
    const clean = checkOffer(payload),
      gift = clean && addOffer(this.q, k, clean)
    if (!gift) return null
    k.event?.('offer', clean)
    return gift
  }
  // A new visit. Pass newSeed() from the page, or a fixed number in a test.
  begin(seed = defaultSeed, auto = this.q.auto) {
    this.reset({ auto, needs: freshNeeds(), turn: 0, seed: validSeed(seed) ? seed : defaultSeed, skills })
  }
  reset(start) {
    this.suggestion = null
    const bowl = unpackBowl(start?.bowl)
    this.q = {
      // Takes from before 0.6 have a start but no seed. They keep the old
      // stroll and the old scores.
      seed: !start ? defaultSeed : validSeed(start.seed) ? start.seed : null,
      roam: unpackRoam(start?.roam),
      // What it had learnt by the day of the take, see needs.mjs. Nothing, if the
      // take doesn't say.
      skills: !start ? skills : Number.isInteger(start.skills) && start.skills > 0 ? start.skills : 0,
      // The last flourish with coins, so that the next one differs.
      coin: socialClips.includes(start?.coin) ? start.coin : '',
      // How many there have been in this visit. The first one is 引金.
      coins: Number.isInteger(start?.coins) && start.coins > 0 ? start.coins : 0,
      coinBack: null,
      auto: start?.auto ?? false,
      needs: { ...(start?.needs ?? freshNeeds()) },
      turn: start?.turn ?? 0,
      task: null,
      bank: null,
      mode: '',
      seconds: 0,
      wait: 1.4,
      until: 0,
      keep: 0,
      last: '',
      message: '',
      recent: {},
      wins: {},
      toy: null,
      // A touch without a job, see asked.mjs.
      paw: null,
      lead: null,
      ripples: [],
      bowl,
      helping: bowl.left,
      gifts: [],
      giftNo: 0,
      giftAt: -1,
      sense: freshSense(),
      // What came of it, for a panel, a test or a comparison of two runs.
      deeds: [],
      deedNo: 0
    }
    if (start?.gifts && this.q.seed != null) unpackOffers(this.q, start.gifts, start.giftNo)
  }
  save() {
    return structuredClone(this.q)
  }
  restore(data) {
    this.suggestion = null
    if (!data) return this.reset()
    this.q = structuredClone(data)
    // A checkpoint from before 0.6 knows neither places nor things.
    this.q.seed ??= null
    this.q.roam ??= freshRoam()
    this.q.skills ??= 0
    this.q.paw ??= null
    this.q.coin ??= ''
    this.q.coins ??= 0
    this.q.coinBack ??= null
    this.q.gifts ??= []
    this.q.giftNo ??= 0
    this.q.giftAt ??= -1
    this.q.sense ??= freshSense()
    this.q.deeds ??= []
    this.q.deedNo ??= 0
    // Half full there was on the way back to full.
    this.q.bowl ??= unpackBowl({ left: this.q.helping, cool: 0 })
    relinkOffers(this.q)
  }
  interrupt(k) {
    const q = this.q,
      d = k.d
    q.wait = 5.25
    // Nor does a find distract from a hand that has just been at work.
    q.sense.calm = q.seconds + 5.25
    letGo(q, this.hands, k)
    if (q.paw?.issued == null) forget(q, d, this.hands)
    if (!q.task && !q.mode && !q.toy) return
    if (q.task) {
      d.destination = null
      d.pending = ''
      if (socialClips.includes(d.id)) d.start('站立', 0.176)
      else if (rest[d.id] || d.id === '入睡') d.pending = '站立'
    }
    q.task = null
    q.lead = null
    q.mode = ''
    q.toy = null
    q.until = 0
  }
  command(name, k, target = null) {
    if (handleEvents.includes(name)) return handle(this.q, k, name, target)
    if (!commands.includes(name)) return false
    const q = this.q,
      d = k.d
    if (name === '落点') {
      if (!q.mode || !target || !Number.isFinite(target.x + target.z)) return false
      target = point(target.x, target.z, target.y)
      k.event?.('life', name, target.x, target.z, target.y)
      name = q.mode
    } else {
      target = null
      k.event?.('life', name)
    }
    if (name === '自主') {
      q.auto = true
      if (q.lead) q.lead.held = false
      q.mode = ''
      q.wait = 1.15
      q.sense.calm = q.seconds + 0.3
      say(q, '等一会儿，小猫会自己挑想做的事')
      return true
    }
    this.interrupt(k)
    breakOff(d)
    if (name === '手动' || name === '停下') {
      if (name === '手动') q.auto = false
      say(q, name === '手动' ? '你来带路' : '停下来歇一歇', 1.53)
      return true
    }
    if (k.s?.active) {
      say(q, '先轻轻放下小猫')
      return true
    }
    if (name === '进食' && !served(q)) {
      say(q, bareBowl)
      return true
    }
    d.destination = null
    d.pending = ''
    d.demo = null
    if (aimable.includes(name)) q.mode = name
    order(q, name, target)
    return true
  }
  // Save the chosen goal, never a chain of waypoints. A future policy
  // can replace the scorer without rewriting an already captured take.
  decide(k) {
    const { d, environment } = k
    const o = observe(this.q, d, environment, mealSpot(d), drinkSpot(d))
    let id
    try {
      id = this.policy(o)
    } catch {
      id = null
    }
    const able = daily.includes(id) && (id !== '进食' || served(this.q)),
      suggestion = able ? id : '等候'
    k.event?.('decision', suggestion)
    return suggestion
  }
  present(k, pose) {
    if (this.q.task?.gift != null) presentGift(this.q, k, pose, this.hands)
    else presentActivity(this.q, k, pose)
    if (this.q.paw) presentTap(this.q, this.q.paw, pose, this.hands)
    mouthBall(this.q, pose)
    followToy(this.q)
  }
  step(k, keys = {}) {
    const replay = this.suggestion
    this.suggestion = null
    const q = this.q,
      d = k.d,
      env = k.environment
    const second = Math.floor(q.seconds)
    q.seconds += DT
    if (Math.floor(q.seconds) !== second) passBy(q, d)
    if (q.bank && Math.hypot(q.bank.x - d.x, q.bank.z - d.z) > 5) q.bank = null
    q.wait = Math.max(0, q.wait - DT)
    metabolize(q.needs, d, env.air, q.seed == null)
    for (const r of q.ripples) r.age += DT
    while (q.ripples[0]?.age > 0.61) q.ripples.shift()
    if (q.seed != null) tendBowl(q)
    else if (q.task?.id !== '进食') q.helping = Math.min(1, q.helping + DT * 0.054)
    const led = k.s?.active || d.held || Math.hypot(keys.x || 0, keys.z || 0) > 0.045
    if (led) this.interrupt(k)
    const settlingPaws = !!q.pastime && yieldPastime(q, k, led)
    if (q.task) forget(q, d, this.hands)
    else {
      const word = asked(q, k, led, this.hands)
      if (word) say(q, word)
    }
    if (q.lead) startTease(q, d)
    if (!q.task) {
      if (q.seconds > q.keep) q.toy = null
      // A directed sit or nap may run undisturbed. With autonomy on,
      // give the kitten time to settle before the next choice wakes it.
      if (d.destination || d.pending || d.demo || (!free(d.id) && !rest[d.id]) || d.speed > 0.1)
        q.wait = Math.max(q.wait, 2.3)
      if (q.auto && !q.wait) {
        q.mode = ''
        const id = replay ?? this.decide(k)
        if (daily.includes(id)) order(q, id, null, true)
        else q.wait = 2
      }
    }
    // A ball that changes hands further down has had its step for this tick.
    const { toy } = q
    if (toy) playToy(q)
    if (perceive(q, d, env.air, env.canopy)) wonder(q, k, this.hands)
    if (q.task) {
      const result = q.task.gift != null ? explore(q, k, this.hands) : progress(q, k)
      if (result) finish(q, k, result, this.hands)
    }
    // Everything the player threw moves here, once per tick and nowhere else.
    stepOffers(q, k, toy)
    notice(d, q, env)
    return settlingPaws
  }
}
