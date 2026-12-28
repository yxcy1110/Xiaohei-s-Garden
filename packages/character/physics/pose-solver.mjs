import { makeDisplacement } from '#character/mesh/displacement-kernel.mjs'
import { makeConstraints } from './constraint-kernel.mjs'
import { HZ } from '#core/time.mjs'
import { makeTailContact } from './tail-contact.mjs'
import { SoftCat } from './xpbd.mjs'
import { displacement, subdivide, six } from '#character/mesh/binding.mjs'
import { clamp } from '#animation/motion.mjs'

// Project penetration through the signed R·B stencil of the current pose.
// The broad phase tracks the lowest control in each subdivision stencil.
function contacts(sim) {
  const { offsets: off, cols: col, coeff: w, bindOffsets, ids, weights } = sim
  const rows = new Array(sim.nv),
    active = []
  // A grip widens the contact band at once. Reuse a node-to-slot table
  // across rows, keeping the original first-seen order and signed sums.
  const slot = new Uint32Array(sim.n),
    order = new Uint16Array(sim.n),
    sums = new Float64Array(sim.n)
  const down = new Float64Array(9)
  function stencil(r) {
    let size = 0
    for (let j = off[r]; j < off[r + 1]; j++) {
      const c = col[j]
      for (let k = bindOffsets[c]; k < bindOffsets[c + 1]; k++) {
        const id = ids[k]
        if (!slot[id]) {
          order[size] = id
          sums[size] = 0
          slot[id] = ++size
        }
        sums[slot[id] - 1] += w[j] * weights[k]
      }
    }
    let part = 0,
      largest = 0
    for (let j = 0; j < size; j++) {
      slot[order[j]] = 0
      if (sums[j] > largest) {
        largest = sums[j]
        part = sim.kind[order[j]]
      }
    }
    // Separate the dominant body part from the rest, and the negative
    // coefficients from both. A swinging leg cannot pull all soles down.
    let own = 0,
      other = 0,
      negative = 0
    for (let j = 0; j < size; j++) {
      if (sums[j] < 0) negative -= sums[j]
      else if (sim.kind[order[j]] === part) own += sums[j]
      else other += sums[j]
    }
    return (rows[r] = {
      ids: order.slice(0, size),
      a: sums.slice(0, size),
      part,
      own,
      other,
      negative,
      h: 0,
      next: null
    })
  }
  // Only R acts on cPose here. Prove the empty-band shortcut for both
  // limits by projecting a constant height in exactly the normal order.
  // Nonnegative R makes each sum monotone. B can still be signed.
  function clearance(limit) {
    const y = limit + 1e-6
    for (let r = 0; r < sim.nv; r++) {
      let h = 0
      for (let j = off[r]; j < off[r + 1]; j++) {
        if (w[j] < 0) return Infinity
        h += w[j] * y
      }
      if (!(h >= limit)) return Infinity
    }
    return y
  }
  const free = 0.065,
    held = 0.145,
    freeClear = clearance(free),
    heldClear = clearance(held)
  const buckets = new Array(1024)
  function sortContacts(count) {
    // Reverse both the bin order and each chain to preserve mesh order on
    // ties. The bins only partition work. Compare the original doubles.
    active.length = count
    if (!count) return
    let right = count
    for (let i = buckets.length - 1; i >= 0; i--) {
      for (let s = buckets[i]; s; s = s.next) active[--right] = s
    }
    let moves = 0
    for (let i = 1; i < count; i++) {
      const s = active[i]
      let j = i
      while (j && active[j - 1].h > s.h) {
        active[j] = active[j - 1]
        j--
      }
      active[j] = s
      moves += i - j
      // A concentrated contact patch can fill a single bin. Bound the
      // insertion work and finish with the original stable sort.
      if (moves > count * 4) {
        active.sort((a, b) => a.h - b.h)
        break
      }
    }
  }
  const candidates = new Uint32Array(sim.nv)
  let size = 0
  for (let r = 0; r < sim.nv; r++) if (sim.surfaceRest[3 * r + 1] < 0.54) candidates[size++] = r
  // The rows that each control takes part in. The proof above holds for any
  // single row too, so one without a low control needs no sum of its own.
  const first = new Uint32Array(sim.nc + 1),
    users = new Uint16Array(col.length),
    near = new Uint8Array(sim.nv)
  for (const c of col) first[c + 1]++
  for (let c = 0; c < sim.nc; c++) first[c + 1] += first[c]
  const next = first.slice()
  for (let r = 0; r < sim.nv; r++) for (let j = off[r]; j < off[r + 1]; j++) users[next[col[j]]++] = r
  const prepare = (cPose, full = false) => {
    const limit = sim.active ? held : free,
      clear = sim.active ? heldClear : freeClear
    let i = 1
    while (i < cPose.length && cPose[i] >= clear) i += 3
    if (i >= cPose.length) {
      active.length = 0
      return
    }
    near.fill(0)
    for (; i < cPose.length; i += 3) {
      if (cPose[i] >= clear) continue
      const c = (i - 1) / 3
      for (let j = first[c]; j < first[c + 1]; j++) near[users[j]] = 1
    }
    buckets.fill(null)
    const scale = (buckets.length - 1) / limit
    let count = 0
    const end = full ? sim.nv : size
    for (let k = 0; k < end; k++) {
      const r = full ? k : candidates[k]
      if (!near[r] || sim.detached?.render[r]) continue
      let h = 0
      for (let j = off[r]; j < off[r + 1]; j++) h += w[j] * cPose[3 * col[j] + 1]
      if (h >= limit) continue
      const s = rows[r] || stencil(r)
      s.h = h
      const bin = (Math.max(0, h) * scale) | 0
      s.next = buckets[bin]
      buckets[bin] = s
      count++
    }
    sortContacts(count)
  }
  const lift = new Float64Array(sim.n)
  let rise = 0,
    drop = 0
  function refresh(i, d) {
    lift[i] = d
    if (d > rise) rise = d
    if (d < 0) {
      const part = sim.kind[i]
      if (-d > drop) drop = -d
      if (-d > down[part]) down[part] = -d
    }
  }
  function solve(x, g, m) {
    if (!active.length) return
    // A positive term can only move down with its node. A negative term
    // can only move down as its node rises. Widen the bounds after every
    // correction, including its rounding to Float32.
    rise = drop = 0
    down.fill(0)
    for (let y = 1, i = 0; y < x.length; y += 3, i++) {
      refresh(i, x[y] - g[y])
    }
    for (let j = 0; j < active.length; j++) {
      const { ids, a, h, own, part, other, negative } = active[j]
      if (h > own * down[part] + other * drop + negative * rise + 1e-10) continue
      let gap = h
      for (let k = 0; k < ids.length; k++) gap += a[k] * lift[ids[k]]
      if (gap >= -1e-9) continue
      let denom = 0
      for (let k = 0; k < ids.length; k++) denom += m[ids[k]] * a[k] * a[k]
      const dl = -gap / (denom + 1e-12)
      for (let k = 0; k < ids.length; k++) {
        const i = ids[k],
          y = 3 * i + 1
        x[y] += m[i] * a[k] * dl
        refresh(i, x[y] - g[y])
      }
    }
  }
  return { prepare, solve }
}
// Follow-through of each part while its target moves. Filled in place.
const lags = new Float64Array(9),
  bend = new Float32Array(3)
export class PoseCat extends SoftCat {
  constructor(rig, rest) {
    const K = rig.K
    super(K, rest)
    this.rig = rig
    this.K = K
    this.x0 = rig.x0.slice()
    this.neutralEdges = this.rest.slice()
    this.velTarget = new Float32Array(this.p.length)
    this.poseVolumes = this.vol.slice()
    this.constraints = makeConstraints(this)
    // The contact solver and the accelerated binding share the same weights.
    this.binding = makeDisplacement(this)
    if (this.binding) this.weights = this.binding.weights
    this.ctrl = this.binding?.controls ?? rig.c0.slice()
    this.mix = 0
    this.enabled = false
    this.tracking = false
    this.boundary = Uint16Array.from(K.boundary.flat(), i => 3 * i)
    this.gradient = new Float32Array(this.p.length)
    this.neutralV = this.vol.reduce((v, w) => v + w, 0)
    // On plain bones nobody solves, so what only the solver reads is owed
    // until settle(). An object, because checkpoints copy every scalar here.
    const load = (this.load = { due: false, volume: 0, firm: 0, stance: new Float64Array(4) })
    // One of those scalars is this sum. Whoever reads it gets it settled.
    Object.defineProperty(this, 'poseV', {
      enumerable: true,
      configurable: true,
      get: () => {
        this.settle()
        return load.volume
      },
      // A restored value stands until the next pose, so no debt may outlive it.
      set: v => {
        this.settle()
        load.volume = v
      }
    })
    this.ground = contacts(this)
    this.tailContact = makeTailContact(rig, this)
    this.floor = (x, g, m) => {
      if (this.active || this.strain > 0.025) this.pressure(x)
      if (!this.detached && !this.rig.active18 && (this.active || this.strain > 0.014))
        this.tailContact(x, g, m)
      this.ground.solve(x, g, m)
    }
    this.restSole = this.sole.slice()
    this.baseSpeed = this.speed.slice()
    this.retarget(false)
    this.home()
  }
  // Boundary-area gradients distribute pressure over the free surface.
  // A grab can change the local shape, but should not deflate the entire head.
  pressure(x) {
    const tri = this.detached?.tri || this.boundary,
      grad = this.gradient
    grad.fill(0)
    let actual = 0
    for (let k = 0; k < tri.length; k += 3) {
      const a = tri[k],
        b = tri[k + 1],
        c = tri[k + 2]
      const ux = x[b] - x[a],
        uy = x[b + 1] - x[a + 1],
        uz = x[b + 2] - x[a + 2]
      const vx = x[c] - x[a],
        vy = x[c + 1] - x[a + 1],
        vz = x[c + 2] - x[a + 2]
      const nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx
      actual += x[a] * nx + x[a + 1] * ny + x[a + 2] * nz
      for (let j = k; j < k + 3; j++) {
        const t = tri[j]
        grad[t] += nx
        grad[t + 1] += ny
        grad[t + 2] += nz
      }
    }
    const ref = this.detached?.total || this.neutralV
    const goal = clamp(this.poseV, ref * 0.99, ref * 1.01)
    const error = goal - actual
    if (Math.abs(error) < 0.001 * ref) return
    let den = 0
    for (let i = 0; i < x.length; i += 3) {
      const w = clamp((x[i + 1] - 0.22) * 3, 0, 1) * (1 - this.grab[i / 3] * 0.92)
      den += w * (grad[i] ** 2 + grad[i + 1] ** 2 + grad[i + 2] ** 2)
      grad[i] *= w
      grad[i + 1] *= w
      grad[i + 2] *= w
    }
    const lambda = clamp((0.86 * error) / (den + 1e-10), -0.015, 0.015)
    for (let j = 0; j < x.length; j++) x[j] += grad[j] * lambda
  }
  // Explicit seek can discard simulation history. Changing a live pose never calls home().
  seek() {
    this.retarget(false)
    this.home()
    this.velTarget.fill(0)
    this.tracking = false
  }
  toggle(enabled) {
    if (this.enabled === enabled) return
    if (!enabled && this.active) this.release()
    if (enabled) this.settle()
    if (enabled && this.mix === 0) {
      this.p.set(this.goal)
      this.prev.set(this.goal)
      this.off.fill(0)
      this.vel.fill(0)
      this.velTarget.fill(0)
    }
    this.enabled = enabled
  }
  retarget(dynamic = true) {
    const { xPose: g, p } = this.rig
    const isolated = this.note()
    lags[0] = 0.042
    lags[1] = 0.031
    lags[2] = 0.52 * p['earL.lag'] * 0.01
    lags[3] = 0.52 * p['earR.lag'] * 0.01
    lags[4] = 0.4 * p['tail2.lag'] * 0.01
    lags[5] = lags[6] = lags[7] = lags[8] = 0.021
    bend[0] = p['tail1.lag']
    bend[1] = p['tail2.lag']
    bend[2] = p['tail3.lag']
    let changed = false
    for (let i = 0, k = 0; i < this.n; i++, k += 3) {
      if (isolated?.nodes[i]) {
        for (let j = k; j < k + 3; j++) {
          this.p[j] = this.goal[j] = g[j]
          this.velTarget[j] = this.vel[j] = this.off[j] = 0
        }
        continue
      }
      const part = this.kind[i]
      const lag =
        part === 4 ? 0.005 * bend[this.x0[k + 2] > -1.108 ? 0 : this.x0[k + 2] > -1.25 ? 1 : 2] : lags[part]
      const inertia = lag * this.soft * this.mix
      for (let j = k; j < k + 3; j++) {
        const next = Math.fround(g[j]),
          d = next - this.goal[j]
        const bound = this.body ? 13 : 4
        const v = dynamic ? clamp(d * HZ, -bound, bound) : 0
        if (dynamic && this.enabled) {
          const free =
            this.body && !this.body.grounded && j === k + 1 ? -this.body.parameters.gravity / HZ : 0
          this.vel[j] += inertia * clamp(this.velTarget[j] - v + free, -2.6, 2.6)
          if (d || this.velTarget[j]) changed = true
        }
        this.velTarget[j] = v
        this.p[j] = next + this.off[j]
        this.goal[j] = next
      }
    }
    this.bear()
    this.tracking = changed
    if (changed) this.moving = true
  }
  // Whatever the load takes from the rig besides the points. Noted at once, as
  // the rig may already be in its next pose when the solver comes back.
  note() {
    const { p, states, active18, unit } = this.rig,
      { load } = this
    for (let i = 0; i < states.length; i++) {
      const s = states[i]
      load.stance[i] = s.fk ? 0 : Math.max(s.weight, p[s.id + '.stance'] * 0.01)
    }
    load.firm = active18 ? p['head.firm'] * 0.01 : 0
    return (this.detached = p['tail.unit'] ? unit.detached : null)
  }
  // Plain bones without a residual. The nodes sit on the rig and are at rest.
  // Drawing, footprints and checkpoints need no more than that, so all the
  // rest of the step is owed.
  follow() {
    this.note()
    this.goal.set(this.rig.xPose)
    this.p.set(this.goal)
    this.off.fill(0)
    this.vel.fill(0)
    this.velTarget.fill(0)
    this.tracking = false
    this.moving = false
    this.strain = 0
    this.load.due = true
  }
  // Pay what follow() owes, from the pose it left behind. Every way back to
  // the solver goes through here: the switch, a grip, a step.
  settle() {
    if (this.load.due) this.bear()
  }
  // How the pose loads the solver: support and firmness of the nodes, target
  // volumes, edge lengths and the rows near the floor. Keeps no history.
  bear() {
    const { xPose: g, cPose, tets: t } = this.rig
    const { load, detached: isolated } = this,
      e = this.data.edges
    load.due = false
    if (this.body) this.mass.set(isolated?.inv || this.body.inv)
    let full = false
    for (let i = 0, k = 0; i < this.n; i++, k += 3) {
      if (isolated?.nodes[i]) {
        this.sole[i] = this.contact[i] = 0
        continue
      }
      const part = this.kind[i]
      if (this.x0[k + 1] > 0.47 && g[k + 1] < 0.21) full = true
      this.sole[i] = clamp(g[k + 1], 0, this.restSole[i])
      const ground = clamp(1 - g[k + 1] / 0.185, 0, 1)
      this.contact[i] = part >= 5 ? load.stance[part - 5] * ground * ground : 0
      this.speed[i] =
        part >= 5 ? 13 + 35 * this.contact[i] : this.baseSpeed[i] * (1 + 0.53 * (part === 1 ? load.firm : 0))
    }
    // Keep a neutral volume barrier even while the elastic targets follow muscle motion.
    let volume = 0
    for (let l = 0, k = 0; l < this.poseVolumes.length; l++, k += 4) {
      const V = six(g, t[k], t[k + 1], t[k + 2], t[k + 3])
      if (!isolated?.tet[l]) volume += V
      this.poseVolumes[l] = clamp(V, 0.35 * this.vol[l], 1.95 * this.vol[l])
    }
    load.volume = volume
    for (let l = 0, k = 0; l < this.rest.length; l++, k += 2) {
      const a = 3 * e[k],
        b = 3 * e[k + 1]
      this.rest[l] = Math.sqrt((g[b] - g[a]) ** 2 + (g[b + 1] - g[a + 1]) ** 2 + (g[b + 2] - g[a + 2]) ** 2)
    }
    this.ground.prepare(cPose, full)
  }
  step() {
    this.settle()
    super.step()
  }
  hold(id, radius = 0) {
    this.settle()
    super.hold(id, radius)
    this.ground.prepare(this.rig.cPose, true)
  }
  release() {
    super.release()
    this.tracking = false
  }
  tick(dynamic = false) {
    if (this.enabled) this.mix = Math.min(1, this.mix + 1 / 14)
    else this.mix = Math.max(0, this.mix - 1 / 14)
    if (dynamic || this.tracking) this.retarget(dynamic)
    if (this.enabled && (this.moving || this.active)) super.step()
    if (!this.enabled && this.mix === 0 && this.moving) {
      this.moving = false
      this.off.fill(0)
      this.p.set(this.goal)
      this.vel.fill(0)
      this.velTarget.fill(0)
      this.strain = 0
      this.tracking = false
    }
  }
  displace() {
    const base = this.rig.cPose
    if (this.binding) this.binding.displace(this.off, base)
    else displacement(this.K, this.off, base, this.ctrl)
  }
  skin(out) {
    const c = this.rig.cPose
    if (!this.mix || (!this.moving && !this.active)) return subdivide(this.K, c, out)
    this.displace()
    if (this.mix < 1)
      for (let i = 0; i < c.length; i++) this.ctrl[i] = c[i] + (this.ctrl[i] - c[i]) * this.mix
    if (this.detached) this.ctrl.set(c.subarray(3 * 3146, 3 * 3402), 3 * 3146)
    return subdivide(this.K, this.ctrl, out)
  }
}
