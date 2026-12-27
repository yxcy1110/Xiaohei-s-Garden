// Watches the simulation from outside and names what touched what. It reads
// counters, serial numbers and frames that already exist, once per drawn
// frame, and writes nothing back. Drawing the same step twice says nothing.
// Any jump in time (reset, seek, a restored take) only moves the bookmark.
import { groundAt } from '#game/world/terrain/ground.mjs'
import { boughs, crownBough, landing } from '#game/world/trees/canopy.mjs'

export { groundAt }
const steps = { 草: '步草', 石: '步石', 土: '步土', 沙: '步沙', 雪: '步雪', 水: '步水' },
  drops = { 草: '落草', 石: '落石', 土: '落土', 沙: '落沙', 雪: '落雪', 水: '落水' },
  fruits = { 草: '果草', 石: '果石', 瓦: '果瓦', 水: '果水' }

// Moments inside a clip: [frame, sound, power, chance]. Clips of the other
// branches are listed too and stay silent until their files are there.
const scenes = new Map(
  Object.entries({
    进食: [
      [25, '咀嚼', 1],
      [48, '咀嚼', 0.8]
    ],
    引金: [
      [15, '铜钱', 0.5],
      [39, '铜钱翻', 0.7],
      [51, '铜钱翻', 0.9],
      [61, '铜钱散', 1],
      [112, '铜钱', 0.6]
    ],
    翻金: [
      [22, '铜钱翻', 0.8],
      [46, '铜钱翻', 0.8],
      [68, '铜钱散', 0.9]
    ],
    聚金: [
      [45, '铜钱散', 0.8],
      [51, '铜钱叠', 1],
      [72, '轻拍', 0.7]
    ],
    穿梭: [[1, '入洞', 1]],
    受惊: [[3, '受惊', 1]],
    闻闻: [
      [14, '嗅闻', 1],
      [40, '嗅闻', 0.8]
    ],
    歪头: [[12, '好奇', 0.8, 0.65]],
    雀跃: [[9, '开饭', 1, 0.8]],
    舔爪: [
      [14, '舔爪', 1],
      [23, '舔爪', 0.9],
      [32, '舔爪', 0.8]
    ],
    扑蝶: [[15, '羽毛', 0.35]],
    伸腰: [[14, '哈欠', 0.7, 0.4]],
    睡醒伸腰: [[18, '哈欠', 1, 0.8]],
    入睡: [[30, '轻叹', 1, 0.7]]
  })
)
const silent = [],
  longest = 30, // simulation steps a slow frame may cover
  lifted = 0.03, // rig units a paw must have left the ground
  fell = 4 // slower touch-downs belong to the gallop
const cosy = new Set(['熟睡', '坐姿', '趴下', '踩奶'])

export class Witness {
  constructor(kit, chance = Math.random) {
    this.kit = kit
    this.chance = chance
    this.high = new Float64Array(4)
    this.down = new Uint8Array(4)
    this.offered = []
    this.memo = null
    this.fresh = true
  }
  // Call when nobody listened for a while.
  skip() {
    this.fresh = true
  }
  // Returns false when time did not run on from the last look.
  look(say) {
    const { kit } = this,
      env = kit.environment,
      memo = env.memo
    if (this.fresh || memo !== this.memo || memo.n < this.n || memo.n - this.n > longest) {
      this.settle(env, memo)
      return false
    }
    if (memo.n === this.n) return true
    this.paws(env, memo, say)
    this.scene(env, say)
    this.play(env, say)
    this.around(env, say)
    this.n = memo.n
    return true
  }
  settle(env, memo) {
    const { kit } = this,
      q = env.life.q,
      { seasons } = env.canopy
    this.fresh = false
    this.memo = memo
    this.n = memo.n
    this.down.fill(1)
    this.contacts = kit.s.body.contacts
    this.held = kit.s.body.carry
    this.clip = kit.st.id
    this.list = scenes.get(this.clip) ?? silent
    this.frame = kit.st.t
    this.task = q.task
    this.marker = q.task?.marker ?? 0
    this.contact = q.task?.contact ?? 0
    this.touched = q.paw?.contact ?? 0
    this.stage = q.task?.stage
    this.toy = q.toy
    this.hit = q.toy?.hit ?? 0
    this.boat = env.motion.boat.hits
    this.seat = env.motion.seat.hits
    this.hops = env.buddy.hops
    this.visits = env.buddy.visits
    this.aloft = !!env.buddy.flight
    this.branch = env.canopy.serial
    this.touching = env.canopy.touch
    this.canopyStep = env.canopy.n
    this.leaves = seasons?.fall?.gusts ?? 0
    this.content = 0
    this.walked = 0
    this.stepped = memo.n
    this.floor = ''
    this.offered.length = 0
    if (q.gifts)
      for (const g of q.gifts) this.offered.push(g.id, g.knock?.n ?? 0, g.settled !== false, !!g.consumed)
    this.rest = 0
  }
  paws(env, memo, say) {
    const { kit, high, down } = this,
      { st } = kit,
      body = kit.s.body
    // Weight arriving after a real fall. The four pads belong to it.
    if (body.contacts !== this.contacts) {
      const speed = body.lastSpeed
      this.contacts = body.contacts
      if (speed > fell && !body.carry) {
        const { x, z } = kit.g.o
        say(drops[groundAt(x, st.y, z, env.air)], x, st.y, z, Math.min(1, speed / 8.5))
        down.fill(1)
      }
    }
    const swimming = st.id === '游泳'
    for (let j = 0; j < 4; j++) {
      const p = memo.pads[j]
      // A gap in the pads is a jump cut, not four steps.
      if (!p || swimming || body.carry) {
        down[j] = 1
        continue
      }
      const y = p.y - st.y
      if (down[j]) {
        if (p.load < 0.3) {
          down[j] = 0
          high[j] = y
        }
      } else if (p.load < 0.6) {
        if (y > high[j]) high[j] = y
      } else {
        down[j] = 1
        const rise = high[j] - y
        if (rise > lifted) {
          const floor = groundAt(p.x, st.y, p.z, env.air)
          // An ear gets used to an even walk. New ground or a pause wakes it.
          if (memo.n - this.stepped > 90) this.walked = 0
          else if (floor !== this.floor) this.walked = Math.min(this.walked, 6)
          this.floor = floor
          this.stepped = memo.n
          const used = Math.min(1, Math.max(0, (this.walked++ - 10) / 26))
          say(
            steps[floor],
            p.x,
            p.y,
            p.z,
            Math.min(1, 0.3 + rise * 1.1 + Math.max(0, st.speed) * 0.055) *
              (j < 2 ? 1 : 0.72) *
              (1 - 0.42 * used) *
              (0.8 + 0.2 * this.chance())
          )
        }
      }
    }
    for (const e of memo.events) {
      if (e.tick <= this.n) continue
      if (e.foam > 0.8) say('入水', e.x, st.y, e.z, Math.min(1, e.vy / 2.2))
      else if (swimming) say('划水', e.x, st.y, e.z, Math.min(1, 0.35 + e.vy * 0.3))
    }
  }
  scene(env, say) {
    const { st, s, g } = this.kit,
      { x, z } = g.o,
      { task } = env.life.q
    if (st.id !== this.clip) {
      this.clip = st.id
      this.list = scenes.get(st.id) ?? silent
      this.frame = -1
      this.rest = 0
    }
    // Props follow the editor's markers, so listen to their clock when it runs.
    const now = task?.clip === st.id && task.frame !== undefined ? task.frame : st.t
    if (now < this.frame) this.frame = -1
    for (const [at, id, power, odds = 1] of this.list)
      if (
        at > this.frame &&
        at <= now &&
        // Bites at a found thing are counted by its task, see play.
        (id !== '咀嚼' || task?.gift == null) &&
        (odds === 1 || this.chance() < odds)
      )
        say(id, x, st.y + 0.6, z, power)
    this.frame = now
    if (s.body.carry !== this.held) {
      this.held = s.body.carry
      if (this.held && this.chance() < 0.7) say('离地', x, st.y + 0.8, z, 0.9)
    }
  }
  play(env, say) {
    const { st, g } = this.kit,
      q = env.life.q,
      { task, toy } = q,
      { x, z } = g.o,
      mouth = st.y + 0.7
    if (task !== this.task) {
      this.task = task
      this.marker = 0
      this.contact = 0
      this.stage = ''
    }
    if (task) {
      if (task.stage !== this.stage) {
        this.stage = task.stage
        if (task.stage === '靠近' && task.id === '进食') say('开饭', x, mouth, z, 0.9)
        else if ((task.stage === '盯住' || task.stage === '追逐') && this.chance() < 0.55)
          say('好奇', x, mouth, z, 0.8)
        else if (task.stage === '招手') say('应声', x, mouth, z, 0.7)
      }
      const marker = task.marker ?? 0
      if (task.gift != null) this.found(task, say)
      else if (marker > this.marker) {
        if (task.clip === '喝水') {
          const p = task.spot.target
          say('舔水', p.x, p.y, p.z, 0.75 + 0.25 * this.chance())
        } else if (task.id === '传球' && toy) say('拨球', toy.x, toy.y, toy.z, 1)
        else if (task.id === '逗猫' && toy) {
          say('轻拍', toy.x, toy.y, toy.z, 0.6)
          say('羽毛', toy.x, toy.y, toy.z, 1)
        } else if (task.id === '玩伴') {
          const b = env.buddy
          say('轻拍', b.x, b.y, b.z, 0.8)
          say('嘿咻', b.x, b.y, b.z, 1, 0.22)
        } else if (task.id === '穿梭') say('出洞', x, mouth, z, 1)
        else if (toy) say('弹球', toy.x, toy.y, toy.z, 0.4)
      }
      this.marker = marker
    }
    // The same touch when the player asked for it.
    const touched = q.paw?.contact ?? 0
    if (touched > this.touched) this.tapped(q.gifts, q.paw, say)
    this.touched = touched
    const hit = toy?.hit ?? 0
    if (toy !== this.toy) this.toy = toy
    else if (toy?.kind === '球' && hit > this.hit && !toy.carried)
      say('弹球', toy.x, toy.y, toy.z, hit === 1 ? 1 : hit === 2 ? 0.5 : 0.22)
    this.hit = hit
    if (q.gifts) this.gifts(q.gifts, task?.gift, say)
  }
  // Things the kitten found. Its task counts a contact only when muzzle or pad
  // has arrived, so a snap at thin air stays silent.
  found(task, say) {
    const contact = task.contact ?? 0,
      p = task.spot?.target
    if (contact > this.contact && p) {
      if (task.clip === '探爪') this.tapped(this.kit.environment.life.q.gifts, task, say)
      else if (task.clip === '进食') say('咀嚼', p.x, p.y, p.z, contact > 1 ? 0.8 : 1)
      else if (task.clip === '拨球') {
        say('轻拍', p.x, p.y, p.z, 0.7)
        say('纸团', p.x, p.y, p.z, 0.5)
      }
    }
    this.contact = contact
  }
  // A light touch, and the thing itself a little louder at the second one.
  tapped(list, { gift, contact }, say) {
    const g = list.find(g => g.id === gift)
    if (!g) return
    const y = g.y + (g.lift || 0)
    say('轻拍', g.x, y, g.z, 0.3)
    if (thrown[g.kind]) say(thrown[g.kind], g.x, y, g.z, contact > 1 ? 0.36 : 0.24)
  }
  // Thrown things. Their owner counts real contacts in knock; without that
  // field the moment they come to rest has to do. Fruit of the tree is
  // reported by the orchard. Four values per thing: id, knocks, rests, eaten.
  gifts(list, busy, say) {
    const { offered } = this
    for (const g of list) {
      let i = 0
      while (i < offered.length && offered[i] !== g.id) i += 4
      if (i === offered.length) offered.push(g.id, 0, false, false)
      const hits = g.knock?.n ?? 0,
        still = g.settled !== false,
        y = g.y + (g.lift || 0),
        id = thrown[g.kind]
      if (id && g.source !== 'tree') {
        if (g.knock) {
          if (hits && hits !== offered[i + 1])
            say(g.knock.on === '水' ? '果水' : id, g.x, y, g.z, Math.min(1, 0.2 + 0.11 * (g.knock.v || 0)))
        } else if (still && !offered[i + 2]) say(id, g.x, y, g.z, 0.6)
      }
      if (g.consumed && !offered[i + 3] && g.id !== busy && (g.kind === '鱼干' || g.kind === '落果'))
        say('咀嚼', g.x, y, g.z, 1)
      offered[i + 1] = hits
      offered[i + 2] = still
      offered[i + 3] = !!g.consumed
    }
    // Forget what has been cleared away, once in a while.
    if (offered.length > 80)
      for (let i = offered.length - 4; i >= 0; i -= 4)
        if (!list.some(g => g.id === offered[i])) offered.splice(i, 4)
  }
  around(env, say) {
    const { motion, buddy: b, canopy } = env,
      { x, z } = this.kit.g.o,
      { y } = this.kit.st
    if (motion.boat.hits !== this.boat) {
      if (motion.boat.hits > this.boat) say('船碰', x, y, z, 0.8)
      this.boat = motion.boat.hits
    }
    if (motion.seat.hits !== this.seat) {
      if (motion.seat.hits > this.seat) say('椅响', x, y, z, 0.8)
      this.seat = motion.seat.hits
    }
    const aloft = !!b.flight
    if (b.hops < this.hops) this.visits = b.visits
    else if (b.visible && (this.aloft && !aloft ? true : b.hops - this.hops > 1)) {
      if (b.wet) say('划水', b.x, b.y, b.z, 0.35)
      else say('小跳', b.x, b.y, b.z, b.perch ? 0.5 : 1)
      if (b.visits > this.visits && this.chance() < 0.7) say('嘿咻', b.x, b.y, b.z, 0.7, 0.05)
    }
    this.hops = b.hops
    this.visits = b.visits
    this.aloft = aloft

    if (canopy.serial !== this.branch) {
      for (const e of canopy.events) {
        if (e.id < this.branch) continue
        const f = landing(e),
          late = Math.max(0, (f.tick - canopy.n) / 60)
        say('摇枝', e.x, e.y, e.z, 0.35 + 0.5 * e.amount)
        if (e.kind === 0) say('落雪团', f.x, f.y, f.z, 0.35 + 0.65 * e.amount, late)
        else if (e.kind === 1) say('抖水', f.x, f.y, f.z, 0.4 + 0.6 * e.amount, late)
        else say('踏叶', f.x, f.y, f.z, 0.4, Math.min(1.2, late * 1.6))
      }
      this.branch = canopy.serial
    }
    const newly = canopy.touch & ~this.touching
    if (newly)
      for (let i = 0; i < crownBough; i++)
        if (newly & (1 << i)) {
          const v =
            Math.abs(canopy.speed[i * 3]) +
            Math.abs(canopy.speed[i * 3 + 1]) +
            Math.abs(canopy.speed[i * 3 + 2])
          if (v > 0.35) say('摇枝', boughs[i].x, boughs[i].y, boughs[i].z, Math.min(1, 0.25 + v * 0.3))
        }
    this.touching = canopy.touch

    // A fruit keeps its id through every bounce. Ice ids restart in winter.
    // The canopy clock keeps advancing even when a season restarts its own
    // clock. Only the local steps since the last look can have new impacts.
    const { seasons } = canopy,
      elapsed = canopy.n - this.canopyStep
    this.canopyStep = canopy.n
    if (!seasons) return
    const { orchard, ice } = seasons
    if (elapsed > 0 && orchard?.sounds?.length) {
      for (const e of orchard.sounds)
        if (e.tick > orchard.n - elapsed && e.tick <= orchard.n)
          say(fruits[e.on] ?? '果草', e.x, e.y, e.z, Math.min(1, 0.3 + e.speed * 0.12))
    }
    if (elapsed > 0 && ice?.cracks?.length) {
      for (const e of ice.cracks)
        if (e.tick > ice.n - elapsed && e.tick <= ice.n)
          say('冰裂', e.x, y, e.z, Math.min(1, 0.4 + 0.6 * e.amount))
    }
    const gusts = seasons.fall?.gusts ?? 0
    if (gusts > this.leaves) say('踏叶', x, y, z, Math.min(1, 0.35 + (gusts - this.leaves) * 0.06))
    this.leaves = gusts
  }
  // 0..1, how content the kitten is right now. Seconds of rest build it up,
  // and a long rest slowly quietens into plain breathing.
  comfort(delta) {
    const { st, s } = this.kit
    this.rest = cosy.has(st.id) && !s.active ? this.rest + delta : 0
    const full = st.id === '熟睡' ? 0.62 : 1,
      come = Math.min(1, Math.max(0, (this.rest - 2.5) / 3)),
      go = Math.min(1, Math.max(0, (this.rest - 16) / 14))
    this.content = full * come * (1 - 0.72 * go)
  }
}
const thrown = { 鱼干: '鱼干', 纸团: '纸团', 响豆: '响豆', 铜钱: '铜钱', 传球: '弹球', 衔回: '弹球' }
