import { bankElevation, bankLift, sipWeight } from './shore-view.mjs'
import * as T from '#three/three.module.js'
import { plan } from '#game/world/terrain/pot-line.mjs'
import { clamp, smooth, mix, dist, water } from '#game/world/terrain/terrain.mjs'
import {
  height as surface,
  earth,
  bridgeZ,
  bridgeX,
  bridgeHalf,
  length,
  deck
} from '#game/world/terrain/land.mjs'
import { spanCurb, spanToe } from '#game/world/bridge/span.mjs'
import { cameraAid, releaseAid } from './arch-view.mjs'
import { chestOver, overGround } from './foreground.mjs'
import { besideSpan, curbAt, railCover } from './span-view.mjs'
import {
  below,
  fall,
  lensSlope,
  sightOver,
  sightSlope,
  vaultEnd,
  vaultLift,
  vaultRoom,
  rounded,
  swing
} from './lens-slope.mjs'
import { K } from '#game/world/terrain/units.mjs'
const S = Math.sin,
  C = Math.cos
const wrap = a => Math.atan2(S(a), C(a))
const v = () => new T.Vector3()

// Required vertical clearance along the line from the lower part
// of the cat to the lens. Samples share the worn centre of the span.
function bridgeLens(sx, sz, x, z, h) {
  let rise = 0
  for (let i = 2; i <= 48; i++) {
    const t = i / 48,
      X = mix(sx, x, t),
      Z = mix(sz, z, t),
      lateral = Math.abs(X - bridgeX)
    if (lateral > bridgeHalf + 14 || Math.abs(Z - bridgeZ) > length + 9.4) continue
    const edge = smooth(7.61, 9.46, lateral)
    const d = Math.abs(Z - bridgeZ)
    // Beyond the outer face the requirement runs out along a slope.
    const floor =
      mix(deck(Z), curbAt(Z), edge * smooth(length + 9.4, length, d)) -
      fall * Math.max(0, lateral - bridgeHalf)
    rise = Math.max(rise, (floor + 0.63 - h) / t)
  }
  return rise
}

// Natural banks can be steeper than the built ledges are for the lens. Extend
// them by the same slope, or the boom takes the climb for a change of layer
// and slows down in the middle of it. Gentle ground is left as it is.
function besideBank(x, z) {
  let h = -Infinity
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4
    for (const r of [0.8, 1.6, 2.4, 3.2]) h = Math.max(h, earth(x + r * S(a), z + r * C(a)) - fall * r)
  }
  return h
}

// Test the finite lens-to-character segment. A projecting roof has a
// different footprint to its walls. Cover the near plane while entering a
// corner and leave a small margin at the character end of the ray.
const beam = new T.Ray(),
  shell = new T.Box3(),
  hit = v()
export function obscures(volumes, lens, target) {
  beam.origin.copy(lens)
  beam.direction.subVectors(target, lens)
  const reach = beam.direction.length()
  if (reach < 0.01) return false
  beam.direction.multiplyScalar(1 / reach)
  for (const box of volumes) {
    shell.copy(box).expandByScalar(1.76)
    if (shell.containsPoint(lens)) return true
    if (!beam.intersectBox(shell, hit)) continue
    if (hit.distanceTo(lens) < reach - 0.57 * K) return true
  }
  return false
}

// A crossing moves the body in a single simulation tick. Before it sinks,
// frame both openings from the user's current direction. Project their
// separation onto the lens plane, including height and depth. The player's
// chosen zoom stays intact, as do the subject used by obstruction tests
// and the physical position used for picking and replay.
function crossing(rig, task, yaw, angle) {
  if (task?.id !== '穿梭' || !(task.frame > 0 && task.frame < 33)) return null
  const { home: a, target: b, frame: t } = task
  const shift = 0.5 * (smooth(0, 10, t) + smooth(16.5, 32.5, t))
  const x = b.x - a.x,
    z = b.z - a.z,
    y = b.y - a.y
  const along = S(yaw) * x + C(yaw) * z
  const across = Math.abs(C(yaw) * x - S(yaw) * z)
  const rise = Math.abs(y * C(angle) - along * S(angle))
  const depth = Math.abs(along * C(angle) + y * S(angle))
  const room = Math.tan((rig.camera.fov * Math.PI) / 360)
  const fit =
    (Math.max((across * 0.543 + 1.91) / rig.camera.aspect, rise * 0.54 + 2.13) / room + depth * 0.5 + 0.6) * K
  return {
    x: a.x + x * shift,
    z: a.z + z * shift,
    y: a.y + y * shift,
    fit,
    reach: smooth(0, 8.5, t) * smooth(32.5, 18, t)
  }
}

export class CameraRig {
  constructor() {
    this.camera = new T.PerspectiveCamera(41, 1, 0.065, 1750)
    this.halo = '留白'
    this.wide = 0
    this.previous = null
    this.pivot = v()
    this.subject = v()
    this.shiftX = 0
    this.shiftY = 0
    this.tx = 0
    this.ty = 0
    this.reset()
  }
  reset(yaw = -0.835) {
    this.yaw = yaw
    this.angle = 0.107
    this.distance = 11.72 * K
    this.zoom = 11.72
    this.assist = 0
    this.sipping = 0
    this.bankPitch = 0
    this.lensPitch = null
    this.boom = {}
    this.levelling = false
    this.freeBank = false
    this.freeArch = false
    this.inTunnel = false
    this.side = null
    this.viewYaw = yaw
    this.viewPitch = this.angle
    this.hard = true
    this.previous = null
    this.pan = 0
    this.afloat = 0
    this.above = false
    this.dragging = false
  }
  framePanel(panel) {
    this.tx = this.ty = 0
    if (!panel || panel.hidden) return
    const w = innerWidth,
      h = innerHeight,
      rect = panel.getBoundingClientRect()
    if (h > w && rect.width > w * 0.46 && rect.top > h * 0.27) {
      this.ty = Math.max(0, 0.5 * h - (0.52 * rect.top + Math.min(106, h * 0.14) * 0.43))
    } else if (rect.width > w * 0.24 && rect.width < w * 0.68) {
      this.tx = rect.width * (rect.left < w * 0.24 ? -0.463 : 0.463)
    }
  }
  orbit(dx, dy) {
    if (!this.freeBank && this.levelling && this.sipping > 0.01 && (dy || this.assist > 0.001)) {
      this.freeBank = true
      this.lensRate = 0
      this.angle = this.lastTilt = this.viewPitch = this.lensPitch
      this.bankPitch = 0
    }
    releaseAid(this)
    this.yaw = wrap(this.yaw - dx * 0.0064)
    this.angle = clamp(this.angle + dy * 0.0058, this.zoom > 195 ? -1.46 : -0.12, 1.498)
  }
  wheel(delta) {
    this.zoom = clamp(this.zoom * Math.exp(delta * (this.zoom > 38 ? 1.32 : 1)), 3.12, 438)
    if (this.zoom < 195) this.angle = Math.max(this.angle, -0.12)
  }
  exhibit() {
    if (this.zoom < 140) {
      this.previous = [this.yaw, this.angle, this.zoom, this.pan]
      this.angle = plan.angle
      this.yaw = plan.yaw
      this.zoom = 304
      this.pan = 0
    } else {
      ;[this.yaw, this.angle, this.zoom, this.pan] = this.previous || [-0.835, 0.107, 11.72, 0]
      this.previous = null
    }
  }
  follow(kit, delta, force = false, display = null) {
    const hard = this.hard || force,
      g = kit.g,
      b = kit.s.body,
      st = kit.st
    const target = display?.centre || g.o
    const lerp = hz => (hard ? 1 : 1 - Math.exp(-hz * delta))
    // Do not drag the lens across a ledge simply because the local
    // physics origin changes. Ease the camera towards the new support.
    if (g.heldPlane && b.carry) this.handY = g.heldPlane.origin
    else if (!b.override || hard) this.handY = null
    else if (this.handY != null) this.handY = mix(this.handY, target.y, lerp(6.8))
    // Follow the terrain under the actor. A toe lifting or a gallop's
    // short suspension phase belongs in the animation, not the lens.
    const base = this.handY ?? display?.support ?? g.raise
    const leap = st.id === '跳跃' || st.id === '扑地' || b.override || b.carry
    const extra = leap ? Math.max(0, b.h + target.y - base) : 0
    const lift = kit.s.active ? 0.24 : 0.42
    this.afloat = mix(this.afloat, Math.min(extra, 2.07) * lift, lerp(7))
    const q = kit.environment?.life?.q
    const activity = q?.task
    const bank = (activity?.id === '喝水' && activity.spot) || q?.bank
    if (!bank) this.freeBank = false
    const weight = sipWeight(bank, target, this.zoom)
    const eased = mix(this.sipping, weight, lerp(6.4))
    const sip = (this.sipping = !weight && eased < 0.0001 ? 0 : eased)
    const { f: help, yaw, angle: requested, pass } = cameraAid(this, target, base, delta, hard, sip)
    const wanted =
      weight && !this.freeBank ? weight * Math.max(0, bankElevation(bank, yaw, this.zoom * K) - requested) : 0
    this.bankPitch = mix(this.bankPitch, wanted, lerp(6.1))
    let angle = Math.min(1.498, requested + this.bankPitch)
    const width = clamp(this.camera.aspect / 0.78, 0.64, 1)
    const req = smooth(38, 230, this.zoom)
    const track = kit.s.active ? 0.78 : 10.8
    const close = this.zoom + (K - 1) * Math.min(23, this.zoom) * (1 - smooth(23, 261, this.zoom))
    const portal = crossing(this, activity, yaw, angle)
    const frame = portal || target
    let desired =
      close * mix(1 / width, Math.max(1.5 / this.camera.aspect, 1), req) +
      Math.min(1.41, extra * 0.8) * K * (1 - req)
    if (portal && portal.fit > desired) desired *= Math.pow(portal.fit / desired, portal.reach)
    this.distance = mix(
      this.distance,
      mix(desired, Math.min(desired, mix(9.61 / width, 7.68, pass) * K), help),
      lerp(req > 0 || this.wide > 0.04 ? 4.38 : 13)
    )
    const wide = (this.wide = smooth(
      38 + 23 * (K - 1),
      230,
      this.distance / Math.max(1, 0.96 / this.camera.aspect)
    ))
    this.pivot.x = mix(this.pivot.x, K * frame.x * (1 - wide), lerp(track))
    this.pivot.z = mix(this.pivot.z, K * frame.z * (1 - wide), lerp(track))
    this.subject.set(target.x, base + 1.32 + this.afloat, target.z).multiplyScalar(K)
    const guest = (kit.environment?.buddy?.perch || 0) * 0.31 * (1 - smooth(6.1, 10.6, this.zoom))
    const focus = mix(
      K *
        ((portal?.y ?? base) +
          1.21 -
          0.44 * sip +
          guest +
          0.135 * clamp(this.zoom - 8.05, 0, 10.1) +
          this.afloat),
      (plan.v - plan.height / 2) / (plan.scale * C(plan.angle)),
      wide
    )
    this.pivot.y = mix(this.pivot.y, focus + K * this.pan, lerp(8.6))
    const dx = S(yaw),
      dz = C(yaw)
    // A lens looking *up* the ramp belongs above the deck, even
    // when the low bank has the same elevation as the water route.
    // Choose one layer from the subject, not independently for each
    // sample along the ray. Otherwise the camera enters the abutment.
    const sx = target.x * K,
      sz = target.z * K
    const ramp =
      Math.abs(sx - bridgeX) < bridgeHalf + 2.1 && Math.abs(sz - bridgeZ) < length + 19 && target.y * K > 0.6
    const hint = ramp || Math.abs(sz - bridgeZ) > 26.6 ? Infinity : base * K
    // While the arch guide holds the lens it may also bend a little lower. A view
    // that fits below the vault doesn't have to climb over the deck and return.
    if (help && below(hint)) {
      const far = this.distance * C(angle),
        room = vaultRoom(this.subject, { x: this.pivot.x + far * dx, z: this.pivot.z + far * dz })
      const duck = Math.asin(clamp((room - this.pivot.y) / this.distance, -0.12, 1))
      angle = mix(angle, Math.min(angle, duck), smooth(0, 0.4, help))
    }
    this.viewPitch = angle
    const gap = this.distance * C(angle)
    const cam = this.camera
    const near = 0.065 + wide * 1.54
    if (Math.abs(near - cam.near) > 0.0001) {
      cam.near = near
      cam.updateProjectionMatrix()
    }
    let x = this.pivot.x + gap * dx,
      z = this.pivot.z + gap * dz
    let y = this.pivot.y + S(angle) * this.distance
    const own =
      wide < 0.01
        ? Math.max(
            lensSlope(surface(x, z, hint), x, z, hint, 0.661 * K, 0.7),
            besideBank(x, z) + 0.661 * K,
            (water + 0.44) * K
          )
        : -Infinity
    let need = own
    // Two more samples, exactly where the line leaves the opening. Otherwise
    // the ramp behind it is met by one fixed sample after the other.
    for (let i = 3; i <= 17 && wide < 0.94; i++) {
      const w = i < 16 ? i / 16 : vaultEnd(this.pivot.z, z, hint, 2 * i - 33)
      if (!w) continue
      const X = x * w + this.pivot.x * (1 - w),
        Z = z * w + this.pivot.z * (1 - w)
      need = Math.max(
        need,
        this.pivot.y +
          (sightSlope(surface(X, Z, hint), X, Z, hint) + 0.765 * K - this.pivot.y) / w -
          36 * wide
      )
    }
    y = rounded(y, need, 2)
    const spare = this.above && !hard ? 0.6 : 0,
      free = y
    if (wide < 0.01) y = vaultLift(x, y, z, hint, 0.7, spare)
    this.above = y > free
    // Use the real subject for this ray, since the pivot follows with lag.
    // The side treads are higher than the worn path used for locomotion.
    let limit = y
    if (ramp && wide < 0.36) {
      const h = base * K + 0.28 * K
      let rise = bridgeLens(sx, sz, x, z, h)
      limit = mix(Math.max(y, h + rise), y, smooth(0.01, 0.36, wide))
      if (!hard && delta > 0.0001 && this.sx != null) {
        // A short look ahead gives the lens time to clear the next pier.
        // Only the boom responds. Input heading and aim stay on the cat.
        const vx = sx - this.sx,
          vz = sz - this.sz
        const u = Math.min(1 / delta, 24 / Math.max(0.00001, Math.hypot(vx, vz)))
        for (const t of [0.058, 0.116, 0.174, 0.232]) {
          const dx = u * t * vx,
            dz = u * t * vz
          const future = bridgeLens(sx + dx, sz + dz, x + dx, z + dz, h + deck(sz + dz) - deck(sz))
          rise = Math.max(rise, future - 0.61 * t * gap)
        }
      }
      y = mix(Math.max(y, h + rise), y, smooth(0.01, 0.36, wide))
    }
    // Beside the bridge the stone can only hide the body, never carry it. This
    // lift is soft and yields to the view of a drinking cat, which already looks
    // over the curb. A swimmer counts from the waterline up.
    const aside = ramp ? 0 : besideSpan(sx, sz) * (1 - sip) * smooth(0.36, 0.01, wide)
    if (aside) {
      const body = { x: sx, y: Math.max((base + 0.35) * K, water), z: sz }
      const over = sightOver(body, this.subject.y, { x, y, z }, below(hint) && !this.above, spare)
      this.above ||= over > -Infinity
      y += aside * (rounded(y, over, 2) - y)
    }
    this.sx = sx
    this.sz = sz
    // A ridge in front of the body is a soft demand as well and never part of
    // the limit. Open ground asks for nothing, or the rounded corner would lift
    // a low lens. The arch and the drinking shot set their own height.
    const open = (1 - help) * (1 - sip) * smooth(0.36, 0.01, wide)
    if (open > 0) {
      const over = overGround(sx, sz, base * K, x, z)
      y += open * smooth(0, 1, over - chestOver(base * K)) * (rounded(y, over, 2) - y)
    }
    // Filter just the correction generated by the scenery. Pointer
    // motion and a change of heading are still immediate. Keep a small
    // margin for the filter inside the conservative bridge envelope.
    const aim = this.pivot.y + S(angle) * this.distance
    const grade = Math.max(0, (y - aim) / Math.max(1, gap))
    const previous = this.liftGrade ?? grade
    const climb = grade > previous
    const hz = climb ? 16.5 : 8.6
    const roll = lerp(hz)
    this.liftGoal = mix(this.liftGoal ?? grade, grade, roll)
    let gradeNow = mix(previous, this.liftGoal, roll)
    gradeNow = Math.max(gradeNow, (limit - aim) / Math.max(1, gap) - (ramp ? 0.049 : 0))
    // That margin grows with the zoom. The lens itself stays above the treads.
    gradeNow = Math.max(gradeNow, (own - 0.35 - aim) / Math.max(1, gap))
    this.liftGrade = gradeNow
    y = aim + gradeNow * gap
    const demand = Math.atan2(y - this.pivot.y, gap)
    // Distance covered by the lens in this frame. The turn and the shorter boom
    // of the arch guide are passive. They don't entitle the pitch to their pace.
    const old = (this.swept ??= { x, z, yaw: this.yaw, gap, pivot: this.pivot.clone() })
    const drop = Math.abs(this.pivot.y - old.pivot.y),
      swept = Math.hypot(x - old.x, z - old.z),
      turned = gap * Math.abs(wrap(this.yaw - old.yaw)) + (help ? 0 : Math.abs(gap - old.gap)),
      walked = Math.hypot(this.pivot.x - old.pivot.x, this.pivot.z - old.pivot.z)
    Object.assign(old, { x, z, yaw: this.yaw, gap })
    old.pivot.copy(this.pivot)
    if (bank && Math.hypot(target.x - bank.x, target.z - bank.z) < 5.18) this.levelling = true
    const level = this.levelling && !ramp && wide < 0.01
    if (this.levelling && !level) this.boom.pitch = this.lensPitch
    // A degree of heading moves the lens by gap / 57. Its pitch may follow the
    // slopes at that pace. Anything faster is a change of layer.
    const pace = 1.45 / Math.max(1, gap),
      turn = pace * (Math.min(swept, turned) + drop),
      stride = pace * (Math.min(swept, turned + walked) + drop),
      sole = Math.atan2(own - 0.35 - this.pivot.y, gap)
    const boom = swing(this.boom, this.angle, demand, sole, turn, stride, delta, hard)
    y = this.pivot.y + Math.tan(boom) * gap
    if (level) {
      this.lensPitch = bankLift(this, this.angle, boom, delta, hard)
      // Keep the optical distance fixed as the arm tilts. Rescaling
      // just y would push the face into or out of the lens.
      // The aim rises faster than an arm that is already held up by a pier.
      // Its shorter footprint must not pull in the lens in one step either.
      const whole = Math.hypot(gap, y - this.pivot.y) / this.distance
      this.reach = hard ? whole : clamp(whole, this.reach - 1.5 * delta, this.reach + 1.5 * delta)
      const reach = this.reach * this.distance
      x = this.pivot.x + dx * C(this.lensPitch) * reach
      z = this.pivot.z + dz * C(this.lensPitch) * reach
      y = this.pivot.y + S(this.lensPitch) * reach
      if (!bank && this.bankPitch < 0.0005 && Math.abs(boom - this.lensPitch) < 0.001) this.levelling = false
    } else {
      this.levelling = false
      this.lensPitch = boom
      this.lensRate = this.boom.rate
      this.reach = Math.hypot(gap, y - this.pivot.y) / this.distance
    }
    this.lastTilt = this.angle
    this.shiftX = mix(this.shiftX, this.tx, lerp(13))
    this.shiftY = mix(this.shiftY, this.ty, lerp(13))
    if (Math.abs(this.shiftX) + Math.abs(this.shiftY) > 0.12)
      cam.setViewOffset(innerWidth, innerHeight, this.shiftX, this.shiftY, innerWidth, innerHeight)
    else if (cam.view?.enabled) cam.clearViewOffset()
    cam.position.set(x, y, z)
    cam.lookAt(this.pivot)
    cam.updateMatrixWorld()
    cam.updateProjectionMatrix()
    // A continuous perspective to parallel projection, calibrated at the
    // pivot. Keep the footprint stable while bringing the rear into view.
    if (wide > 0) {
      const k = (1 - wide) / this.distance,
        n = cam.near,
        f = cam.far
      const a = (2 * wide + k * (f + n)) / (f - n),
        b = -(wide + k * n) - n * a
      const H = mix(
        2 * this.distance * Math.tan((Math.PI * cam.fov) / 360),
        ((this.distance / 304) * plan.height) / plan.scale,
        wide
      )
      const dx = this.shiftX ? (-2 * this.shiftX) / innerWidth : 0,
        dy = this.shiftY ? (2 * this.shiftY) / innerHeight : 0
      cam.projectionMatrix.set(
        2 / H / cam.aspect,
        0,
        -dx * k,
        dx * wide,
        0,
        2 / H,
        -dy * k,
        dy * wide,
        0,
        0,
        -a,
        b,
        0,
        0,
        -k,
        wide
      )
      cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert()
    }
    this.hard = false
  }
  fade(mesh, fade, delta, min = 0) {
    const mat = mesh.material
    mat.opacity = mix(mat.opacity, fade ? min : 1, 1 - Math.exp(-25 * delta))
    if ((fade || mat.opacity < 0.98) !== mat.transparent) {
      mat.transparent = fade || mat.opacity < 0.98
      mat.depthWrite = !mat.transparent
      mat.needsUpdate = true
    }
    mesh.visible = mat.opacity > 0.027
  }
  hide(trees, delta, rails) {
    const p = this.camera.position,
      q = this.pivot,
      u = p.x - q.x,
      w = p.z - q.z
    for (const t of trees) {
      if (t.volumes) {
        this.fade(t.mesh, this.wide < 0.34 && obscures(t.volumes, p, this.subject), delta)
        continue
      }
      const dot = ((t.x - q.x) * u + (t.z - q.z) * w) / Math.max(0.001, u * u + w * w)
      const f = clamp(dot, 0, 1)
      const y = q.y + f * (p.y - q.y),
        near = dist(t.x - (q.x + u * f), t.z - (q.z + w * f))
      const fade =
        (dot > 0 && near < t.r + 0.77 && y < t.y + t.h + 0.52) ||
        (dist(t.x - p.x, t.z - p.z) < Math.max(1.12, t.r * 0.47) && p.y < t.y + t.h + 0.91)
      this.fade(t.mesh, fade && this.wide < 0.34, delta)
    }
    for (const { x, mesh } of rails) {
      const at = (x - q.x) / (u || 0.001)
      const z = q.z + at * w
      const alongside = Math.abs(x - q.x) < 1.29 * K && Math.abs(q.z - 4) < 34 + spanToe
      const fade =
        (at > 0 &&
          at < 1.02 &&
          Math.abs(z - 4) < 34 + spanToe &&
          p.y * at + q.y * (1 - at) < spanCurb(z) + 5.54) ||
        (alongside && at > 0) ||
        railCover(x, this.subject, p)
      this.fade(mesh, fade && this.wide < 0.34, delta, 0)
    }
  }
}
