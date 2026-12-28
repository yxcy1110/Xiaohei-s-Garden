// Joint skinning with the limb and trunk corrections of the stylised rig. All
// weights that only depend on the rest position are baked once per point.
import { clamp, smooth } from '#animation/motion.mjs'
import { rad } from '#core/math.mjs'
import { bake } from './zone.mjs'

export const height = (y, min, max) => smooth(clamp((y - min) / (max - min), 0, 1))
const limb = ({ index, a, c }, leg) => ({
  width: 17,
  test: q => q.leg === leg && q.lw > 0 && q.y < 0.72,
  row({ x, y, z, j, w, lw }, out, k) {
    const t = clamp((y - 0.035) / (a.y - 0.035), 0, 1),
      s1 = Math.sin(t * Math.PI),
      f = 1 - height(y, 0.235, 0.63),
      outer = height((z - c.z) * (leg < 2 ? 1 : -1), -0.15, 0.12)
    out[k] = x
    out[k + 1] = y
    out[k + 2] = z
    out[k + 3] = 1 - t
    out[k + 4] = 0.32 * s1 * s1
    out[k + 5] = s1
    out[k + 6] = x - c.x + 0.075 * (x >= 0 ? 1 : -1)
    out[k + 7] = z - c.z
    out[k + 8] = 1 - height(y, 0.035, 0.3)
    // A lifted pad retains its rounded toe profile further up the metacarpal.
    out[k + 9] = 1 - height(y, 0.12, 0.43)
    out[k + 10] = 0.56 + 0.41 * outer
    out[k + 11] = (1 - height(y, 0.016, 0.079)) * height(lw, 0.4, 0.82)
    // Replace only the limb share, preserving the authored torso and neck
    // shares. Joint and share, in the order of the original weights.
    let n = 0
    for (let i = 0; i < 4; i++) {
      if (!w[i] || (j[i] !== index && j[i] !== index + 1)) continue
      if (n === 2) throw Error('肢体关节权重重复')
      out[k + 12 + 2 * n] = j[i]
      out[k + 13 + 2 * n++] = w[i] * (0.82 + 0.18 * f)
    }
    out[k + 16] = n
  }
})
const torso = ({ j, w }) => j.reduce((sum, id, k) => (id === 1 || id === 2 ? sum + w[k] : sum), 0)
const trunk = {
  width: 10,
  test: q => q.y < 1.02 && (torso(q) > 0 || q.lw > 0),
  row(q, out, k) {
    const { x, y, z, lw } = q,
      body = torso(q),
      arch = Math.exp(-((z + 0.315) ** 2) / 0.115 - (y - 0.57) ** 2 / 0.18),
      h = height(y, 0.3, 0.81) * height(0.985 - y, 0, 0.32),
      blend = 1 - height(y, 0.05, 0.18)
    out[k] = x
    out[k + 1] = body + 0.27 * lw
    out[k + 2] = 1 - blend
    out[k + 3] = arch * body
    out[k + 4] = y - 0.53
    out[k + 5] = 0.42 + 0.58 * h
    out[k + 6] = y - 0.52
    out[k + 7] = body
    out[k + 8] = z + 0.32
    // Above the shoulder pivot, ease twist out before a lowered head
    // presses the side of the neck into the rising shoulder.
    out[k + 9] = height(y, 0.52, 0.69)
  }
}
// The rows of one matrix, x y z after each other.
function rows(m, out, k) {
  const e = m.elements
  for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) out[k + 4 * i + j] = e[4 * j + i]
}
const palette = new Float64Array(17 * 12),
  parent = new Float64Array(12),
  paw = new Float64Array(12)
export class Skin {
  // Limit a skin to some of the points by their index.
  constructor(points, legs, subset = points.map((_, i) => i)) {
    const list = subset.map(i => points[i]),
      joints = [],
      weights = []
    this.ids = Uint16Array.from(subset, i => 3 * i)
    this.rest = new Float64Array(3 * list.length)
    list.forEach(({ x, y, z }, i) => this.rest.set([x, y, z], 3 * i))
    this.offsets = new Uint16Array(list.length + 1)
    list.forEach(({ j, w }, i) => {
      for (let k = 0; k < 4; k++)
        if (w[k] !== 0) {
          joints.push(j[k])
          weights.push(w[k])
        }
      this.offsets[i + 1] = joints.length
    })
    this.joints = Uint8Array.from(joints)
    this.weights = Float64Array.from(weights)
    const own = zone => {
      for (let i = 0; i < zone.count; i++) zone.ids[i] = this.ids[zone.ids[i] / 3]
      return zone
    }
    this.limbs = legs.map((l, leg) => own(bake(limb(l, leg), list)))
    this.trunk = own(bake(trunk, list))
  }
  apply({ p, matrices, states, root }, out) {
    const pin = p['head.pinna'] * 0.01
    matrices.forEach((m, i) => rows(pin === 1 && (i === 4 || i === 5) ? matrices[3] : m, palette, 12 * i))
    const partial = pin > 0 && pin < 1
    const pass = !partial && this.compiled?.target === out ? this.compiled : null
    if (pass) pass.blend(palette)
    else this.blend(partial ? pin : 0, out)
    const e = root.elements,
      girth = p['body.width']
    for (let leg = 0; leg < 4; leg++) this.bend(states[leg], this.limbs[leg], e, girth, out, pass, leg)
    this.sway(p, e, out)
  }
  blend(pin, out) {
    const { ids, rest, offsets, joints, weights } = this,
      m = palette
    for (let n = 0, r = 0, k = 0; n < ids.length; n++, r += 3) {
      const x = rest[r],
        y = rest[r + 1],
        z = rest[r + 2],
        end = offsets[n + 1]
      let xx = 0,
        yy = 0,
        zz = 0
      for (; k < end; k++) {
        const i = 12 * joints[k],
          w = weights[k]
        let a = m[i] * x + m[i + 1] * y + m[i + 2] * z + m[i + 3],
          b = m[i + 4] * x + m[i + 5] * y + m[i + 6] * z + m[i + 7],
          c = m[i + 8] * x + m[i + 9] * y + m[i + 10] * z + m[i + 11]
        // A partly independent ear follows the head by the same share.
        if (pin && (i === 48 || i === 60)) {
          a += (m[36] * x + m[37] * y + m[38] * z + m[39] - a) * pin
          b += (m[40] * x + m[41] * y + m[42] * z + m[43] - b) * pin
          c += (m[44] * x + m[45] * y + m[46] * z + m[47] - c) * pin
        }
        xx += a * w
        yy += b * w
        zz += c * w
      }
      const i = ids[n]
      out[i] = xx
      out[i + 1] = yy
      out[i + 2] = zz
    }
  }
  // 短而厚的腿需要脚掌独立调平。用同一条 IK 折线在两端做连续补偿，
  // 在肘膝处保留弯曲轮廓，避免短腿用普通线性蒙皮时脚尖穿地。
  bend(l, { count, ids, rest: w }, e, girth, out, pass, leg) {
    const shorten = clamp((l.pivot.distanceTo(l.tip) / l.a.distanceTo(l.c) - 1) * -0.48, -0.1, 0.25)
    const raised = height(l.center.y, 0.005, 0.11) * height(l.delta.y, 0.01, 0.135)
    if (pass) return pass.bend(leg, e, l, shorten, raised, girth)
    const m = palette,
      { x: dx, y: dy, z: dz } = l.delta,
      { x: bx, y: by, z: bz } = l.bow
    rows(l.parent, parent, 0)
    rows(l.pawM, paw, 0)
    for (let n = 0, k = 0; n < count; n++, k += 17) {
      const i = ids[n],
        x = w[k],
        y = w[k + 1],
        z = w[k + 2],
        s0 = w[k + 3],
        s1 = w[k + 4],
        side = w[k + 6],
        rz = w[k + 7],
        rest = w[k + 8]
      const ax = parent[0] * x + parent[1] * y + parent[2] * z + parent[3],
        ay = parent[4] * x + parent[5] * y + parent[6] * z + parent[7],
        az = parent[8] * x + parent[9] * y + parent[10] * z + parent[11]
      const px = paw[0] * x + paw[1] * y + paw[2] * z + paw[3],
        py = paw[4] * x + paw[5] * y + paw[6] * z + paw[7],
        pz = paw[8] * x + paw[9] * y + paw[10] * z + paw[11]
      const bulk = shorten * w[k + 5] * girth * 0.01
      let u = ax + dx * s0 + bx * s1 + (e[0] * side + e[8] * rz) * bulk + (px - ax - dx) * rest,
        v = ay + dy * s0 + by * s1 + (e[1] * side + e[9] * rz) * bulk + (py - ay - dy) * rest,
        s = az + dz * s0 + bz * s1 + (e[2] * side + e[10] * rz) * bulk + (pz - az - dz) * rest
      if (raised) {
        const lift = raised * w[k + 9] * w[k + 10]
        u += (px - u) * lift
        v += (py - v) * lift
        s += (pz - s) * lift
      }
      let xx = out[i],
        yy = out[i + 1],
        zz = out[i + 2]
      for (let j = k + 12, end = j + 2 * w[k + 16]; j < end; j += 2) {
        const h = 12 * w[j],
          r = w[j + 1]
        xx += (u - (m[h] * x + m[h + 1] * y + m[h + 2] * z + m[h + 3])) * r
        yy += (v - (m[h + 4] * x + m[h + 5] * y + m[h + 6] * z + m[h + 7])) * r
        zz += (s - (m[h + 8] * x + m[h + 9] * y + m[h + 10] * z + m[h + 11])) * r
      }
      const flat = w[k + 11]
      out[i] = xx + flat * (px - xx)
      out[i + 1] = yy + flat * (py - yy)
      out[i + 2] = zz + flat * (pz - zz)
    }
  }
  // Squash, arch, lean and twist of the torso, in the frame of the root.
  sway(p, e, out) {
    const { count, ids, rest: w } = this.trunk,
      squash = p['body.squash'] * 0.01,
      width = (p['body.depth'] * 0.36 - squash * 0.48) * p['body.width'] * 0.01,
      twist = p['spine.twist'] * rad,
      tuck = twist && height(-p['action.chin'], 0.025, 0.085),
      lean = p['spine.side'],
      arch = p['spine.arch']
    if (!(squash || width || twist || lean || arch)) return
    for (let n = 0, k = 0; n < count; n++, k += trunk.width) {
      const i = ids[n],
        x = w[k],
        q = w[k + 3],
        body = w[k + 7]
      let dx = x * width * w[k + 1] * w[k + 2] + q * lean
      let dy = q * arch * w[k + 5] + squash * w[k + 6] * body
      if (twist) {
        // Rotate each section about the spine. A tangent offset alone would
        // widen both flanks as the shoulders twist away from the pelvis.
        const y = w[k + 4],
          tw = twist * q * (1 - tuck * w[k + 9]),
          sn = Math.sin(tw),
          cs = Math.cos(tw) - 1
        dx = dx + x * cs - y * sn
        dy = dy + x * sn + y * cs
      }
      const dz = width * 0.48 * w[k + 8] * body
      out[i] += e[0] * dx + e[4] * dy + e[8] * dz
      out[i + 1] += e[1] * dx + e[5] * dy + e[9] * dz
      out[i + 2] += e[2] * dx + e[6] * dy + e[10] * dz
    }
  }
}
