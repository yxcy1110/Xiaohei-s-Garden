// World pinning is performed on the final sole band. A small amount of
// wrist smoothing or soft displacement after the controller can otherwise
// move that band even on flat ground. Use the unmodified signed stencils.
import { feet } from '#animation/motion.mjs'
import { smooth } from '#game/world/terrain/land.mjs'
import { hub } from '#game/movement/origin.mjs'

// Let high points leave the contact band gradually as the hock rises.
const lift = y => 0.14 * smooth(0.12, 0.26, y)
const lock = stance => smooth(57, 94, stance)

// When consecutive strips of a sleeve double back past a right angle
// they can touch even off the ground. Use the same response for either
// wrist, fading it out as soon as the fold opens.
function crease(ctrl, triples) {
  let fold = 0,
    low = Infinity
  for (let n = 0; n < triples.length; n += 3) {
    const a = triples[n],
      b = triples[n + 1],
      c = triples[n + 2]
    low = Math.min(low, ctrl[b + 1])
    let dot = 0,
      size = 0
    for (let k = 0; k < 3; k++) {
      const x = ctrl[a + k] - ctrl[b + k],
        y = ctrl[c + k] - ctrl[b + k]
      dot += x * y
      size += x * x + y * y
    }
    if (dot > 0) fold = Math.max(fold, (2 * dot) / size)
  }
  return Math.max(smooth(0.08, 0.045, low), smooth(0, 0.12, fold) * smooth(0.23, 0.11, low))
}

class Sole {
  constructor(r, ids, leg) {
    this.leg = leg
    this.name = feet[leg]
    const rows = r.art.plant.rowsFor(ids),
      controls = []
    for (let i = 0; i < r.controlInfo.length; i++) {
      const q = r.controlInfo[i]
      if (q.leg === leg && q.plant > 0.00001) controls.push(i)
    }
    this.ids = rows
    this.zone = Uint16Array.from(controls)
    this.buf = new Float64Array(rows.length * 3)
    this.seam = []
    if (leg >= 2) {
      // Two opposing strips of the same skin. Select them once from the
      // rig's material weights, independently for the left and right legs.
      const shin = [],
        belly = [],
        fold = [],
        weight = []
      for (const [i] of r.art.smooth) {
        const q = r.controlInfo[i / 3]
        if (!q.belly || (q.leg !== leg && q.leg !== leg - 2)) continue
        if (q.leg === leg) {
          if (q.lw > 0.85 && q.belly > 0.18) shin.push(i)
          if (q.lw < 0.29 && q.belly > 0.89 && Math.abs(q.x) > 0.19) belly.push(i)
        }
        // The belly spans the nearest-leg boundary. Fade along it
        // towards the wrist, without dragging the front leg with it.
        const along = q.leg === leg ? 1 - 2 * q.lw : Math.max(0, 1 - 2 * q.lw) * smooth(-0.08, -0.32, q.z)
        if (!along) continue
        fold.push(i)
        weight.push(q.belly * along * smooth(0.05, 0.25, Math.abs(q.x)))
      }
      this.shin = Uint16Array.from(shin)
      this.belly = Uint16Array.from(belly)
      this.fold = Uint16Array.from(fold)
      this.weight = Float32Array.from(weight)
    }
  }
  // A gathering hind paw can carry the front of its hock through the
  // underside after the last tangent correction. Spread that compression
  // between the two sides of the fold, leaving the planted band in place.
  ease(data, amount) {
    const { shin, belly, fold, weight } = this
    let front = -Infinity,
      back = Infinity
    for (let j = 0; j < shin.length; j++) {
      const i = shin[j]
      front = Math.max(front, data[i + 2] - lift(data[i + 1]))
    }
    for (let j = 0; j < belly.length; j++) {
      const i = belly[j]
      back = Math.min(back, data[i + 2] + lift(data[i + 1]))
    }
    // Reserve a narrow margin for the subdivision stencil. As the strips
    // approach, share the relief across the ankle and the underside.
    const load = 0.04 * amount * smooth(-0.016, 0.069, front - back)
    if (!load) return
    for (let n = 0; n < fold.length; n++) {
      const i = fold[n],
        y = data[i + 1]
      data[i + 2] += load * weight[n] * smooth(0.23, 0.11, y) * smooth(0.01, 0.055, y)
    }
  }
  // A backward lock can draw the wrist past the belly. The two rows may
  // still pass at different heights. Check for a tight fold along the seam,
  // then ease that side together so adjacent strips do not shear.
  unfold(data, travel, mix) {
    let load = 0
    for (const { rear, mid, wrist } of this.seam) {
      // If the rear row has already passed the middle one, reserve that
      // much extra clearance along the diagonal of the crease.
      const overlap = Math.max(0, data[rear] - data[mid])
      const fold = data[mid] + overlap - data[wrist]
      if (fold <= 0.004) continue
      const rise = data[wrist - 1] - data[rear - 1] + overlap
      load = Math.max(load, smooth(0.004, 0.006, fold) * smooth(-0.004, 0, rise))
    }
    if (!load) return
    for (const { rear, mid, wrist, gain } of this.seam) {
      const fold = data[mid] - data[wrist]
      if (fold <= 0) continue
      // Move the two belly rows together unless the rear one has also
      // folded over. Never undo more than the lock added, or move the pad.
      const pressure = mix * load * (fold / (fold + 0.001))
      const retreat = Math.max(fold, data[rear] - data[wrist])
      data[mid] -= pressure * Math.min(0.024, travel * gain, fold)
      data[rear] -= pressure * Math.min(0.024, travel, retreat)
    }
  }
  fit(g, p, data, e, ca, sa, r, landing) {
    const id = this.name
    const { planted, anchor } = g.plane,
      i = this.leg
    const w = lock(p[id + '.stance']) * (planted[i] && (g.relief > 0.08 || g.jumping) ? 1 : g.relief)
    if (w < 0.0001) return
    const { renderOffsets: o, renderColumns: c, renderWeights: a } = r.K
    const { ids, buf, zone } = this
    let low = 10
    if (g.plane.sampler) low = g.plane.sampler.sole(data, ids, buf)
    else {
      for (let j = 0, k = 0; j < ids.length; j++, k += 3) {
        const i = ids[j]
        let x = 0,
          y = 0,
          z = 0
        for (let m = o[i]; m < o[i + 1]; m++) {
          const b = a[m],
            u = 3 * c[m]
          x += data[u] * b
          y += data[u + 1] * b
          z += data[u + 2] * b
        }
        buf[k] = x
        buf[k + 1] = y
        buf[k + 2] = z
        low = Math.min(low, y)
      }
    }
    if (low > 0.195) return
    let x = 0,
      y = 0,
      z = 0,
      mass = 0
    for (let i = 0; i < buf.length; i += 3) {
      const h = (buf[i + 1] - low) * 45
      if (h > 10) continue
      const v = Math.exp(-h)
      x += v * buf[i]
      y += v * buf[i + 1]
      z += v * buf[i + 2]
      mass += v
    }
    x = x / mass - g.ox
    y = low
    z = z / mass + hub - g.oz
    const X = p[id + '.groundX'],
      Z = p[id + '.groundZ'] + hub
    const ax = planted[i] ? anchor[2 * i] - g.o.x : ca * X + sa * Z
    const az = planted[i] ? anchor[2 * i + 1] - g.o.z : -sa * X + ca * Z
    const dx = ax - (x * e[0] + y * e[4] + z * e[8])
    const dz = az - (x * e[2] + y * e[6] + z * e[10])
    // Correct in the planted tangent so closing the last lateral error
    // does not introduce a new vertical gap on a grade.
    const v = w * Math.min(1, 0.052 / Math.max(0.0001, Math.hypot(dx, dz))) * smooth(0.195, 0.101, low)
    const dy = dx * g.leanX + dz * g.leanZ
    const lx = v * (dx * e[0] + dy * e[1] + dz * e[2]),
      ly = v * (dx * e[4] + dy * e[5] + dz * e[6]),
      lz = v * (dx * e[8] + dy * e[9] + dz * e[10])
    for (let i = 0; i < zone.length; i++) {
      const j = zone[i],
        f = r.controlInfo[j].plant
      data[3 * j] += lx * f
      data[3 * j + 1] += ly * f
      data[3 * j + 2] += lz * f
    }
    if (landing && i < 2 && lz < 0) this.unfold(data, -lz, landing)
  }
}
export class Soles {
  constructor(r, lists) {
    this.rows = lists.map((ids, leg) => new Sole(r, ids, leg))
    const ribs = [],
      lower = [],
      strips = [[], []],
      gap = [],
      weights = [],
      clearance = []
    const down = new Uint16Array(r.controlInfo.length)
    for (const [i, , row] of r.art.smooth) {
      const q = r.controlInfo[i / 3]
      if (!q.fore || q.lw <= 0.15) continue
      for (const j of row) {
        const a = r.controlInfo[j / 3]
        if (a.leg === q.leg && a.lw > q.lw + 0.1 && a.y < q.y) {
          down[i / 3] = j
          break
        }
      }
      // Follow the same quad strip back across the fore/hind boundary.
      const wrist = down[i / 3]
      if (wrist && q.leg < 2 && q.belly && q.plant) {
        const gain = r.controlInfo[wrist / 3].plant - q.plant
        const rear = row.find(j => r.controlInfo[j / 3].leg === q.leg + 2)
        if (rear !== undefined && gain > 0)
          this.rows[q.leg].seam.push({ rear: rear + 2, mid: i + 2, wrist: wrist + 2, gain })
      }
    }
    for (const [i] of r.art.smooth) {
      const q = r.controlInfo[i / 3]
      // Only the narrow strip between the forelegs. Including the outer
      // ribs would tug on the pad when the wrist rolls onto its edge.
      const w = smooth(0, 0.55, q.rib) * smooth(0.45, 0.85, q.fore) * smooth(0.16, 0.1, Math.abs(q.x))
      if (!w) continue
      ribs.push(i + 1)
      clearance.push(0.018 * w)
      // Follow the cage towards the wrist, away from the centre seam.
      // A folded wrist can overtake this ring even above the floor.
      const next = down[i / 3] || i
      if (q.lw > 0.5 && q.lw < 0.72 && next !== i) {
        const toe = down[next / 3]
        if (toe) strips[q.leg].push(i, next, toe)
      }
      lower.push(next + 1)
      gap.push(0.25 * (q.y - r.controlInfo[next / 3].y))
      weights.push(
        0.65 * smooth(0, 0.25, q.rib) * smooth(0.45, 0.85, q.fore) * smooth(0.16, 0.12, Math.abs(q.x))
      )
    }
    this.ribs = Uint16Array.from(ribs)
    this.clearance = Float32Array.from(clearance)
    this.strips = strips.map(row => Uint16Array.from(row))
    this.lower = Uint16Array.from(lower)
    this.gap = Float32Array.from(gap)
    this.weights = Float32Array.from(weights)
  }
  fit(g, s, ctrl, lively) {
    if (g.relief < 0.001 && !g.jumping) return
    const c = Math.cos(g.yaw),
      v = Math.sin(g.yaw),
      p = s.authored.p,
      e = g.plane.m.elements
    const landing = g.jumping && lively ? s.mix : 0
    for (const row of this.rows) row.fit(g, p, ctrl, e, c, v, g.r, landing)
    if (lively && g.sleeve && g.relief) {
      const amount = g.sleeve * smooth(0, 0.4, g.relief)
      this.rows[2].ease(ctrl, amount)
      this.rows[3].ease(ctrl, amount)
      // A fully compressed chest can fold below the inside of the wrist.
      // Let the chest yield to the same lock as soon as either forepaw
      // takes the weight, so its contact patch stays exactly in place.
      const chest = amount * (1 - lock(Math.max(p['FL.stance'], p['FR.stance'])))
      if (!chest) return
      const { ribs, lower, gap, weights, clearance, strips } = this
      const left = crease(ctrl, strips[0]),
        right = crease(ctrl, strips[1])
      for (let j = 0; j < ribs.length; j++) {
        const i = ribs[j],
          y = ctrl[lower[j]],
          bend = g.r.controlInfo[(i - 1) / 3].leg ? right : left
        // Under load, let the upper ring yield, leaving the pad in place.
        const fold = weights[j] * (y + gap[j] - ctrl[i]) * bend
        const d = Math.max(clearance[j] - ctrl[i], fold)
        if (d > 0) ctrl[i] += chest * Math.min(0.018, (d * d) / (d + 0.001))
      }
    }
  }
}
