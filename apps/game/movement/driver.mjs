// Movement and clip dispatch are pure 120 Hz logic, shared by the demo and
// the headless tests. The actor origin lies between the four pads. Travel
// belongs to the landscape. Pose, planted pads and soft offsets stay local.
import { sample, feet, channel } from '#animation/motion.mjs'
import {
  height,
  water,
  mix,
  sat,
  smooth,
  clamp,
  dist,
  start,
  stones,
  place,
  locales
} from '#game/world/terrain/terrain.mjs'
import { arch } from '#game/character/suspension.mjs'
import { Trail } from './path.mjs'
import { approachWall } from './approach.mjs'
import { constrain } from './collision.mjs'
import { probeDrop, downPose } from './descent.mjs'
import { effectClock } from '#game/life/cues.mjs'
import { expressInterest } from '#game/life/notice.mjs'
import { Mood } from '#game/character/mood.mjs'
import { motionJump, carryJump, exitJump } from './jump-link.mjs'
import {
  bankDrop,
  bearing,
  flotation,
  boundSpeed,
  changeWater,
  fluidHeight,
  paddlePose
} from './swimming.mjs'
import { Steering, landGait as walking, rates as pace } from './steering.mjs'
import { followThrough, follows } from './follow-through.mjs'
import { DT as dt } from '#core/time.mjs'
import { rad, wrap, rot } from '#core/math.mjs'
import { free, rest, into, turns, sleep, spots, rates, movable } from './actions.mjs'
import { hub } from './origin.mjs'
import { onBeat, entryPhase, cadence, takeOver, follow, carryOver, rideOver, letGo } from './gait-entry.mjs'
import { rollRoom, collectPaws, ledgePaws, PawAnchors } from './footing.mjs'
import { pawPlan, transferPaws, unfoldPaws } from './paw-transfer.mjs'
import { blendPose, subtractTravel } from '#animation/blend.mjs'

const approach = (a, b, w) => a + clamp(b - a, -w, w)

export class Driver {
  // The clips this library came with. An imported or recorded one plays as drawn.
  // Private, so that a bookmark doesn't copy the whole library.
  #stock
  constructor(lib, extra = []) {
    this.lib = lib
    this.#stock = { ...lib }
    // Turn off for takes from 0.5, which must keep looking the way they did.
    this.lively = true
    this.setObstacles(extra)
    this.mood = new Mood()
    this.plants = new PawAnchors()
    this.motor = new Steering()
    this.strides = {}
    this.base = sample(lib.站立, 0)
    for (const id of ['慢走', '行走', '疾跑'])
      this.strides[id] = sample(lib[id], lib[id].end)['travel.forward']
    this.sights = []
    this.time = 0
    this.total = 0
    this.reset(start)
  }
  stock(id, clip = this.lib[id]) {
    return this.lively && clip === this.#stock[id]
  }
  // Whether the clip on stage gets more than its drawn pose right now: a
  // follow-through, or other times for its paws. A replay asks on handing over.
  get following() {
    const clip = this.lib[this.id]
    return this.stock(this.id, clip) && (follows(this.id) || !!pawPlan(clip))
  }
  // Ease the pose when the follow-through comes or goes in mid-stride, as when the
  // player takes over a replay. Clock and paw anchors carry on.
  fade(blend = 0.18) {
    if (!this.lastBody) return
    this.oldY = this.arcY
    this.oldW = this.arcW
    this.from = this.lastBody
    this.unfold = ''
    this.swap = null
    this.mixTime = 0
    this.duration = blend
  }
  setObstacles(extra) {
    this.solid = extra.slice()
    this.trail = new Trail(this.solid)
  }
  reset(loc = start) {
    if (typeof loc === 'number') loc = locales[loc] || start
    this.sights = []
    this.x = loc.x
    this.z = loc.z
    this.a = loc.yaw
    this.speed = 0
    this.motor.reset()
    this.mood.reset()
    this.phase = 0
    this.lastStride = 0
    this.drift = 0
    this.t = 0
    this.id = '站立'
    this.coin = null
    this.pending = ''
    this.destination = null
    this.demo = null
    this.airStart = null
    this.landing = null
    this.descent = null
    this.jump = null
    this.caught = null
    this.held = false
    this.walk = 0
    this.run = 0
    this.lastMove = 0
    this.basis = bearing(this.x, this.z, loc.y)
    this.float = flotation(this)
    this.clearance = 0
    this.drop = 0
    this.air = 0
    this.wx = 0
    this.wz = 0
    this.steer = 0
    this.facing = this.a
    this.turnScale = 1
    this.rollRoom = 1
    this.arcY = this.arcW = this.oldY = this.oldW = 0
    this.lastBody = null
    this.from = null
    this.unfold = ''
    this.swap = null
    this.mixTime = 0
    this.mode = 0
    this.stuck = 0
    this.pivot = false
    this.plants.clear()
    this.interest = null
    this.attend = loc === start || loc === locales[0] ? 17 : 0
    if (this.float.depth >= 0.405) this.id = '游泳'
    this.ready = this.output(
      this.id === '游泳' ? sample(this.lib.游泳, 0) : this.idleLook(sample(this.lib.站立, 0)),
      0
    )
    return this.ready
  }
  // Preview a library entry with its actual approach/exit. Exits first
  // go through the matching seated, lying or sleeping state, and a gait
  // is driven by the ordinary speed controller. Real input takes over.
  preview(id) {
    if (!Object.hasOwn(this.lib, id)) return false
    this.onInput?.()
    this.event?.('trial', id)
    this.destination = null
    this.pending = ''
    const before = { 起身: '坐姿', 撑起: '趴下', 睡醒: '熟睡', 扑后起身: '扑地', 停步: '慢走', 刹停: '疾跑' }[
      id
    ]
    this.demo = { id, before, stage: 0, time: 0 }
    return true
  }
  cue(axis) {
    const a = this.demo
    if (!a) return axis
    if (Math.abs(axis.x || 0) + Math.abs(axis.z || 0) > 0.045 || this.held) {
      this.demo = null
      return axis
    }
    const id = a.before && !a.stage ? a.before : a.id
    const here = this.id
    if (here === id) {
      a.time += dt
      const wait =
        id === '游泳'
          ? 1.9
          : walking(id)
            ? (id === '慢走' ? 0.98 : 0.65) * (a.stage || !a.before ? 2.17 : 1)
            : 0.18
      if (a.time >= wait) {
        if (a.before && !a.stage) {
          a.stage = 1
          a.time = 0
        } else this.demo = null
      }
    } else if (!this.pending && (free(here) || rest[here])) {
      const key = spots[id] || id
      if (walking(key)) {
        if (rest[here]) this.pending = '站立'
      } else if (rest[here] === key) this.pending = '站立'
      else if (id !== '扑后起身') this.pending = key
    }
    if (walking(id) || id === '游泳')
      return { ...axis, x: Math.sin(this.a), z: Math.cos(this.a), fast: id === '疾跑', slow: id === '慢走' }
    return axis
  }
  request(id) {
    if (!Object.hasOwn(this.lib, id)) return false
    if (this.id === '游泳' && !['站立', '跳跃', '游泳'].includes(id)) return false
    this.onInput?.()
    this.event?.('act', id)
    this.demo = null
    if (id === '起身' || id === '撑起' || id === '睡醒') id = '站立'
    this.destination = null
    const s = spots[this.id]
    if (s === id || (id === this.id && into[id] && id !== '梦中翻身')) id = '站立'
    this.pending = spots[id] || id
    return true
  }
  point(x, z, fast = false, level = Infinity, retry = 0) {
    if (!retry) {
      this.onInput?.()
      this.event?.('point', x, z, !!fast, ...(Number.isFinite(level) ? [level] : []))
    }
    return this.navigate(x, z, fast, level, retry)
  }
  navigate(x, z, fast = false, level = Infinity, retry = 0) {
    this.pending = ''
    this.stuck = 0
    this.demo = null
    const path = this.trail.find(this.x, this.z, x, z, this.basis, level)
    const end = path.at(-1)
    this.destination = end ? { x: end.x, z: end.z, y: end.y, fast, path, i: 0, retry, age: 0 } : null
    return this.destination
  }
  input(axis) {
    let x = axis.x || 0,
      z = axis.z || 0,
      fast = !!axis.fast,
      n = dist(x, z),
      hop = null
    if (n > 0.045) this.destination = null
    else if (this.destination) {
      const d = this.destination
      const target = () => {
        const q = d.path[d.i]
        x = q.x - this.x
        z = q.z - this.z
        n = dist(x, z)
        hop = q.hop ? q : null
        fast = d.fast && (n > 0.945 || (this.speed > 1.76 && n > 0.342))
      }
      target()
      if (!this.held && (free(this.id) || this.id === '跳跃' || turns[this.id])) {
        d.age += dt
        const next = d.path[d.i + 1]
        if (n < (hop ? 0.153 : !next ? 0.115 : next.hop ? 0.147 : 0.205)) {
          this.stuck = 0
          d.age = 0
          d.best = null
          if (next) {
            d.i++
            target()
          } else {
            this.destination = null
            hop = null
            n = 0
          }
        } else {
          if (!d.best || n < d.best - 0.042) {
            d.best = n
            d.age = 0
          }
          if (this.stuck > 0.294 || d.age > 2.78) {
            if (d.retry < 2) this.point(d.x, d.z, d.fast, d.y, d.retry + 1)
            else this.destination = null
            n = 0
            hop = null
          }
        }
      }
      if (n > 0.045) n = Math.max(n, 0.28)
    }
    let moving = n > 0.045 && !this.held
    let aim = moving ? Math.atan2(x, z) : this.a
    const h = height(this.x, this.z, this.basis),
      wet = h < water - 0.04
    const slow = !fast && (!!axis.slow || (!this.destination && n < 0.56))
    const gain = this.destination ? 1 : sat(n)
    let speed = (wet ? 0.72 : 1) * (fast ? pace.疾跑 : slow ? pace.慢走 : pace.行走) * gain
    if (this.destination && !fast && !hop) speed = Math.min(speed, Math.sqrt(Math.max(0, 11 * (n - 0.06))))
    if (this.destination && fast) speed = Math.min(speed, Math.sqrt(Math.max(0, 29 * (n - 0.196))))
    const cmd = { moving, aim, fast, slow, hop, speed: moving ? speed : 0, delta: wrap(aim - this.a), wet }
    if (free(this.id)) {
      approachWall(this, cmd, h)
      if (cmd.speed > 1.93 && !wet && !cmd.hop) {
        // Match the actual distance along the slope. Project a paw-length
        // ahead to start decelerating before a descent steepens.
        const x = Math.sin(this.a + this.motor.slip),
          z = Math.cos(this.a + this.motor.slip)
        const near = height(this.x - 0.18 * x, this.z - 0.18 * z, this.basis)
        const far = height(this.x + 0.91 * x, this.z + 0.91 * z, this.basis)
        const tilt = (far - near) / 1.09
        cmd.speed /= Math.sqrt(1 + Math.min(2.4, tilt * tilt) * 0.914)
      }
    }
    boundSpeed(this, cmd)
    return cmd
  }
  start(id, blend = 0.115, scale = 1) {
    const clip = this.lib[id]
    if (!clip) throw Error('未知动作 ' + id)
    this.oldY = this.arcY
    this.oldW = this.arcW
    this.from = blend > 0 ? this.lastBody : null
    this.unfold = ''
    this.swap = null
    this.mixTime = 0
    this.duration = blend
    this.rollRoom = rollRoom(this, id)
    this.plants.clear()
    this.id = id
    // A replay can hand control back mid-performance. Pin this motion until
    // it finishes, even if the restored library has a different 引金.
    this.coin = id === '引金' ? { clip, timing: { end: clip.end, knots: effectClock(id, clip) } } : null
    this.t = 0
    this.wx = this.wz = 0
    this.facing = this.a
    this.turnScale = scale
    this.pivot = false
    this.air = 0
    this.hop = null
    this.descent = null
    this.caught = null
    this.jump = id === '跳跃' ? motionJump(this) : null
    if (id === '跳跃') {
      this.landing = null
      this.lx = this.speed * Math.sin(this.a)
      this.lz = this.speed * Math.cos(this.a)
    }
    if (!walking(id) && id !== '跳跃') this.speed = 0
    if (!free(id)) this.steer = 0
  }
  transition(k, falling, settlingPaws) {
    const id = this.id,
      held = this.held
    if (held) return
    if (changeWater(this, k, free(id))) return
    // A spontaneous gesture is already blending back to a supported
    // stance. Let the paws settle before a second blend into the stride.
    if (settlingPaws && id === '站立') return
    // Leave a jump in the usual queue until the paws can push. Another
    // request or handing back control still replaces it in the meantime.
    if (falling && (this.pending === '跳跃' || k.hop)) return
    if (this.descent && this.t < 4.1) {
      // During anticipation, a player can still stop short of the edge,
      // turn away, or request a full jump. Past liftoff the feet already
      // have an agreed landing patch, so finish the bound first.
      if (this.pending === '跳跃') {
        this.pending = ''
        this.start('跳跃', 0.1)
        return
      }
      if (this.pending || !k.moving || Math.abs(k.delta) > 1.045) {
        this.start('站立', 0.156)
        return
      }
    }
    if (id === '跳跃' && exitJump(this, k)) return
    if (rest[id]) {
      if (id === '熟睡' && sleep(this.pending)) {
        this.start(this.pending, 0.145)
        this.pending = ''
        return
      }
      if (this.pending || k.moving) {
        if (this.pending === '站立') this.pending = ''
        this.start(rest[id], 0.14)
      }
      return
    }
    if (!free(id)) return
    if (this.pending) {
      const q = this.pending
      if (q === '站立') {
        this.pending = ''
        if (walking(id)) this.start('站立', 0.17)
        return
      }
      if (walking(q) || q === '游泳') {
        this.pending = ''
        return
      }
      if (sleep(q)) {
        this.start('入睡', 0.16)
        return
      }
      this.pending = ''
      const prints = this.plants.pads
      this.start(q, walking(id) ? 0.142 : q === '甩头' || q === '轻推' || q === '扑地' ? 0.18 : 0.1)
      // When the walk is still slow enough to jump in place, the same
      // hind paws carry the turn through the blend into the crouch.
      if (this.lively && walking(id) && this.jump && !this.jump.moving) {
        this.plants.pads[2] = prints[2]
        this.plants.pads[3] = prints[3]
      }
      return
    }
    if (k.moving && k.hop && Math.abs(k.delta) > 0.21) {
      k.speed = 0
      k.fast = false
      if (id === '站立') {
        this.start('行走', 0.13)
        this.phase = 0.71
      }
      return
    }
    if (k.moving && k.hop) {
      this.start('跳跃', walking(id) ? 0.143 : 0.088)
      this.hop = k.hop
      return
    }
    if (k.moving && walking(id)) {
      const descent = probeDrop(this, k)
      if (descent) {
        this.start('跳跃', 0.143)
        this.descent = descent
        return
      }
    }
    if (k.moving && id === '站立') {
      this.start(k.slow ? '慢走' : '行走', 0.145)
      this.phase = this.motor.sign > 0 ? 0.709 : 0.209
    } else if (!k.moving && walking(id) && this.speed < 0.06 && Math.abs(this.motor.rate) < 0.18)
      this.start('站立', 0.185)
  }
  finish() {
    const id = this.id
    if (id === '右翻滚' || id === '左翻滚') this.lastBody['travel.bank'] = 0
    if (into[id]) {
      this.start(into[id], id === '梦中翻身' ? 0.14 : 0.012)
    } else if (id === '起步' || id === '起跑') {
      this.start(id === '起步' ? '慢走' : '疾跑', 0.13)
      this.phase = 0
      this.speed = id === '起步' ? 0.91 : 3.81
    } else
      this.start(
        '站立',
        id === '轻推' || id === '甩头' || id === '睡醒伸腰' || id === '刹停' || id === '停步' ? 0.21 : 0.058
      )
  }

  // A solid is a vertical support or a post, not a screen-space fence.
  // Small steps can be taken on foot. A jump adds its current clearance.
  move(dx, dz, flight = 0, onFoot = false) {
    if (this.held || !Number.isFinite(dx + dz)) return 0
    const px = this.x,
      pz = this.z,
      h = height(px, pz, this.basis)
    if (Math.abs(dx) + Math.abs(dz) < 1e-9) return 0
    const [x, z] = constrain(
      px,
      pz,
      px + dx,
      pz + dz,
      h,
      this.basis + this.clearance,
      flight,
      this.solid,
      null,
      onFoot
    )
    this.x = x
    this.z = z
    const r = dist(x - px, z - pz)
    this.total += r
    this.stuck = r < dist(dx, dz) * 0.14 ? this.stuck + dt : 0
    return r
  }
  ground(elapsed) {
    const h = fluidHeight(this, height(this.x, this.z, this.basis), elapsed)
    if (this.descent && this.t < 22.01) {
      const b = this.descent
      this.basis = h
      this.clearance = mix(b.h, b.y, sat((this.t - 5) / 17)) - h
      this.airStart = null
      this.drop = 0
      return
    }
    if (this.air > 0.001 && !this.airStart) this.airStart = { y: this.basis + this.clearance }
    if (this.air <= 0.001) this.airStart = null
    // Carry the take-off plane through the apex. Move the landing plane
    // only in the last part of the jump, keeping the paws above obstacles.
    const start = this.airStart?.y
    let y = h
    const leap =
      this.id === '跳跃' && this.jump && !this.descent && !this.hop && !this.caught && !this.landing
    if (start !== undefined) {
      if (leap) {
        // Estimate the touchdown patch throughout flight. Turn corrections
        // move it gradually. Blend to the actual bank before the forefoot
        // loads, instead of keeping a take-off plane over a falling slope.
        const remaining = clamp((22 - this.t) / 25.2, 0, 0.69)
        const end = bearing(
          this.x + this.lx * remaining * 0.94,
          this.z + this.lz * remaining * 0.94,
          this.basis
        )
        const q = this.airStart
        q.to = mix(q.to ?? end, end, 0.19)
        const arch = mix(start, q.to, clamp((this.t - 5) / 17, 0, 1))
        y = mix(h, clamp(arch, h - 0.78 * this.air, h + 0.82 * this.air), smooth(0.01, 0.38, this.air))
        if (this.lively) {
          y = mix(y, Math.max(h - 0.78 * this.air, arch), bankDrop(start, q.to))
          // Crossing a raised stone in the first part of a jump must
          // not add its full height on top of the takeoff trajectory.
          if (this.t < 11 && h > start + 0.1)
            y = mix(y, arch, smooth(0.1, 0.26, h - start) * smooth(11, 7, this.t))
        }
      } else y = mix(h, start, smooth(0.015, 0.62, this.air))
    }
    // The ground under the chest can disappear before the rear pair
    // pushes off. Keep the launch plane through the lip and into the arc.
    const prev = this.basis + this.clearance
    if (this.lively && leap && start === undefined && this.t < 6) y = mix(y, prev, bankDrop(prev, h))
    this.basis = h
    // Gravity handles a discrete drop off a ledge. A continuous grade
    // or the last arc of a jump already supplies its own vertical speed.
    const walkable = 0.058 + Math.min(0.082, this.speed * dt * 1.11)
    if (prev > y + walkable && this.air < 0.3 && !(leap && this.t >= 5 && this.t <= 22.32)) {
      this.drop = Math.max(-8, this.drop - 24.6 * dt)
      y = Math.max(y, prev + this.drop * dt)
    } else this.drop = 0
    this.clearance = y - h
  }
  gait(k) {
    const motor = this.motor,
      spot = { x: this.x, z: this.z, a: this.a }
    if (this.swap) follow(this.swap, spot)
    this.lastStride = motor.advance(this, k)
    const running = this.id === '疾跑'
    let next = this.id
    if (k.moving) {
      if (!running && this.speed > 3.02 && k.fast && Math.abs(k.delta) < 0.58) next = '疾跑'
      else if (running && this.speed < 2.25) next = k.slow ? '慢走' : '行走'
      else if (!running) next = k.slow ? '慢走' : '行走'
    } else if (running && this.speed < 2.2) next = '行走'
    if (next !== this.id) {
      const prev = this.phase,
        before = this.id
      const match = next === '疾跑' || running,
        clip = this.lively && this.lib[next]
      this.start(next, match ? 0.162 : 0.154)
      // enter gallop on the contacting pair, retain the phase of a four beat walk
      this.phase = match ? entryPhase(prev, next, clip) : prev
      // The old gait hands over where the new one is known to have its feet down.
      if (match && this.from && onBeat(prev, next, clip)) this.swap = takeOver(this, before, prev, spot)
    }
    const id = this.id,
      clip = this.lib[id],
      travel = this.strides[id]
    const hz = cadence(this, id)
    this.phase = (this.phase + hz * dt) % 1
    this.t = clip.end * this.phase
    const p = subtractTravel(sample(clip, this.t), 0, travel * this.phase + (id === '疾跑' ? 0.189 : 0))
    motor.arc(p, this, hz, travel, hub)
    this.steer = motor.look
    return p
  }
  special(k) {
    const id = this.id,
      m = this.coin?.clip ?? this.lib[id],
      end = m.end
    if (this.held && this.descent) {
      // Keep the shortened arc, phase and pose. The hand now owns travel.
      this.caught = this.descent
      this.descent = null
      this.landing = null
    }
    const arc = this.descent || this.caught
    const rate = arc ? (this.t < 5 ? 1.28 : this.t < 22 ? arc.rate : 1.53) : rates[id] || 1
    this.t += dt * m.fps * rate
    if ((id === '站立' || rest[id]) && this.t >= end) this.t -= end
    const t = (this.t = Math.min(end, this.t))
    const p = sample(m, t)
    if (this.lively && m === this.#stock[id]) transferPaws(m, t, p)
    if (turns[id]) {
      const a = p['travel.yaw'] * rad
      this.a = wrap(this.facing + a * this.turnScale)
      p['travel.yaw'] = 0
      for (const f of feet) {
        const X = f + '.groundX',
          Z = f + '.groundZ'
        const [x, z] = rot(p[X], p[Z] + hub, -a)
        const theta = Math.atan2(p[X], p[Z] + hub) - Math.atan2(this.base[X], this.base[Z] + hub)
        let angle = wrap(theta)
        if (Math.abs(angle - a) > Math.PI) angle += Math.sign(a - angle) * 2 * Math.PI
        const v = rot(x, z, (this.turnScale - 1) * (angle - a))
        p[X] = v[0]
        p[Z] = v[1] - hub
      }
    } else if (arc) {
      downPose(this, p, t, k)
    } else if (id === '跳跃') {
      // Spring and land in the current direction. A stationary jump has
      // no forced forward drift. Mid-air steering is deliberately limited.
      this.air = smooth(5, 11, t) * (1 - smooth(16, 22, t))
      if (!this.hop) {
        const authority = mix(0.59, 0.84, smooth(20.5, 25.5, t))
        this.motor.yaw(this, k, authority)
      }
      if (k.moving) {
        const v = k.fast ? pace.疾跑 : k.slow ? 1.41 : 2.26
        // A small air correction carries the existing velocity vector.
        // Clamp its norm, so diagonals and axes have the same response.
        const vx = v * Math.sin(k.aim) - this.lx,
          vz = v * Math.cos(k.aim) - this.lz
        const gain = Math.min(1, (dt * (t < 5 ? 15.1 : 5.18)) / Math.max(0.00001, dist(vx, vz)))
        this.lx += gain * vx
        this.lz += gain * vz
      }
      // Near the small stone tops, reserve the intended landing patch
      // at liftoff. The player can break away by changing direction.
      if (t >= 4.83 && t < 5.06 && k.moving && this.hop && this.destination) {
        const duration = (22 - 5 - 1.755) / (m.fps * rate)
        this.landing = {
          x: (this.hop.x - this.x) / duration,
          z: (this.hop.z - this.z) / duration,
          dir: k.aim,
          planned: true
        }
      } else if (t >= 4.83 && t < 5.06 && k.moving) {
        const flightTime = (22 - 5 - 1.755) / (m.fps * rate)
        let score = 1.81
        const x = this.x + flightTime * this.lx,
          z = this.z + flightTime * this.lz
        for (const [a, b] of stones) {
          const da = wrap(Math.atan2(a - this.x, b - this.z) - k.aim)
          if (Math.abs(da) > 0.71 || dist(a - this.x, b - this.z) < 0.76) continue
          const q = dist(a - x, b - z) + Math.abs(da) * 0.5
          if (q > score) continue
          this.landing = { x: (a - this.x) / flightTime, z: (b - this.z) / flightTime, dir: k.aim }
          score = q
        }
        if (!this.landing) {
          let u = x,
            v = z
          for (let j = 0; j < 3; j++)
            for (const [a, b, r, top] of stones) {
              const dx = u - a,
                dz = v - b,
                w = dist(dx, dz)
              if (w < 0.002 || w >= r + 0.723 || (top - height(u, v) < 0.26 && w > r)) continue
              const step = w < r ? Math.min(w, r * 0.29) : r + 0.723
              u = a + (dx * step) / w
              v = b + (dz * step) / w
            }
          if (dist(x - u, z - v) > 0.004)
            this.landing = { x: (u - this.x) / flightTime, z: (v - this.z) / flightTime, dir: k.aim }
        }
      }
      if (this.landing?.planned && !this.destination && k.moving) this.landing = null
      if (this.landing && !this.landing.planned && k.moving && Math.abs(wrap(k.aim - this.landing.dir)) > 0.7)
        this.landing = null
      if (this.landing) {
        this.lx = this.landing.x
        this.lz = this.landing.z
      }
      if (this.jump?.moving && !this.hop) subtractTravel(p, 0, 0.127 * smooth(0, 2, t) * smooth(30, 26, t))
      if (!carryJump(this, k, p, t)) {
        const w = smooth(5, 6.51, t) * (1 - smooth(20, 22, t))
        this.move(dt * w * this.lx, dt * w * this.lz, 1.27 * this.air)
      }
      collectPaws(p, this)
    } else if (movable.has(id)) {
      const x = p['travel.side'],
        z = p['travel.forward']
      const [dx, dz] = rot(x - this.wx, z - this.wz, this.a)
      this.wx = x
      this.wz = z
      if (id === '扑地') this.air = smooth(10, 17, t) * (1 - smooth(21, 28, t))
      this.move(dx * this.rollRoom, dz * this.rollRoom, 1.06 * this.air)
      subtractTravel(p, x, z)
    }
    return p
  }
  output(p, elapsed = dt, k = null) {
    this.ground(elapsed)
    ledgePaws(p, this)
    const standingJump =
      this.jump && !this.jump.moving && this.t < 5 && !this.hop && !this.held && !this.descent && !this.caught
    const pin = this.plants.pin(
      p,
      this.x,
      this.z,
      this.a,
      walking(this.id) || (this.id === '跳跃' && this.speed > 0.24),
      this.lively,
      standingJump
    )
    this.lastBody = { ...p }
    if (k) this.motor.body(this, k, p, this.id === '游泳')
    expressInterest(this, p)
    this.mood.apply(p, this.id, elapsed, this, k)
    const y = this.basis + this.clearance
    const target = arch(this.id, this.phase),
      factor = this.from ? smooth(0, this.duration, this.mixTime) : 1
    this.arcW = mix(this.oldW, +!!target, factor)
    this.arcY = this.arcW ? (this.oldY * this.oldW * (1 - factor) + target * factor) / this.arcW : 0
    if (this.swap && this.oldW > 0) this.arcY = rideOver(this, target, factor)
    return {
      arch: this.arcY,
      bearing: this.arcW,
      tick: Math.round(this.time / dt),
      time: this.time,
      id: this.id,
      t: this.t,
      coin: this.coin?.timing,
      p,
      x: this.x,
      z: this.z,
      y,
      yaw: this.a,
      air: this.air,
      waterWeight: this.float.weight,
      depth: this.float.depth,
      splash: this.float.impulse,
      stroke: this.float.stroke,
      speed: this.speed,
      move: this.lastMove,
      pin,
      wet: this.basis < water - 0.01 && this.air < 0.055,
      area: place(this.x, this.z)
    }
  }
  idleLook(p) {
    collectPaws(p, this)
    p['head.turn'] = channel('head.turn', p['head.turn'] + this.attend)
    p['head.nod'] -= 8
    p['head.cant'] += 1.22
    p['tail1.up'] += 19
    p['tail2.up'] += 10
    p['tail3.up'] += 12
    return p
  }
  step(axis = {}, falling = false, settlingPaws = false) {
    axis = this.cue(axis)
    const k = this.input(axis),
      q = this.total
    this.time += dt
    const clip = this.coin?.clip ?? this.lib[this.id]
    if (this.t >= clip.end && !free(this.id) && !rest[this.id]) this.finish()
    this.transition(k, falling, settlingPaws)
    const before = this.id,
      prints = this.plants.pads
    let p = walking(this.id) ? this.gait(k) : this.id === '游泳' ? paddlePose(this, k) : this.special(k)
    const look = wrap((axis.cam ?? -0.082) - this.a)
    const target = clamp((look / rad) * 0.444, -21, 21) * (1 - smooth(0.93, 1.994, Math.abs(look)))
    this.attend = approach(this.attend, target, dt * 34)
    if (this.id === '站立') this.idleLook(p)
    if (this.following) followThrough(this, p)
    if (this.from) {
      this.mixTime += dt
      const w = smooth(0, this.duration, this.mixTime)
      const target = p
      // Loading a clip in mid-change starts the crossfade over from another pose.
      if (this.swap && this.mixTime <= this.swap.age) this.swap = null
      if (this.swap) p = carryOver(this, target, w)
      else {
        if (this.id === '行走' || this.id === '慢走') collectPaws(target, this)
        p = blendPose(this.from, target, w)
        if (w < 1) {
          letGo(p, this.from, target, w)
          if (this.unfold && this.stock(this.id)) unfoldPaws(this.unfold, p, this.from, w)
        }
        // The four-beat walks share a phase. A pad still loaded after the
        // blend continues the same support beat. Don't bring a departing
        // pad back, or add the old wrist offset already in the fading pose.
        if (this.lively && before !== this.id && before !== '疾跑' && this.id !== '疾跑') {
          for (let i = 0; i < feet.length; i++) {
            const load = feet[i] + '.stance'
            if (this.from[load] >= 99.9 && p[load] >= 99.9) this.plants.pads[i] = prints[i]
          }
        }
      }
      if (this.mixTime >= this.duration) {
        this.from = this.swap = null
        this.unfold = ''
      }
    }
    this.lastMove = (this.total - q) / dt
    return this.output(p, dt, k)
  }
}
