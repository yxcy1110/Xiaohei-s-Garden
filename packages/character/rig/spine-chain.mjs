import { Matrix4, Quaternion, Vector3 } from '#three/three.module.js'
import { clamp, fade, mix, rad } from '#core/math.mjs'

// The end frames share the pelvis and chest pivots with Rig.compute. Keep the
// GLB palette untouched: the six shorter links articulate the soft trunk in
// bind space, before the neck, ground constraints and independent tail.
const links = 6,
  hip = -0.665,
  span = 0.67
export const spineRest = Array.from({ length: links + 1 }, (_, i) => [
  0,
  mix(0.54, 0.525, i / links),
  hip + span * (i / links)
])

// Quadratic B-spline weights across three adjacent sections. Both ends carry
// the upper limb, fading into the planted paw, the skull and the tail sleeve.
export const spineZone = {
  width: 10,
  test: q => q.y > 0.17 && q.y < 1.02 && q.tail < 0.96,
  row({ x, y, z, tail }, w, k) {
    const s = clamp(((z - hip) * links) / span, -0.5, links + 0.5),
      i = Math.round(s),
      t = s - i
    // The front rim of a flexed elbow folds up against the breast during
    // grooming. Keep its keyed arc intact and take up load above the crease.
    const breast = fade(z, -0.12, 0.18)
    const gain =
      fade(y, 0.17 + 0.34 * breast, 0.48 + 0.21 * breast) *
      (1 - fade(y + 0.23 * Math.max(0, z) + 0.1 * Math.abs(x), 0.675, 1.02)) *
      (1 - fade(tail, 0.34, 0.96))
    w[k] = x
    w[k + 1] = y
    w[k + 2] = z
    w[k + 3] = clamp(i - 1, 0, links)
    w[k + 4] = gain * 0.5 * (0.5 - t) ** 2
    w[k + 5] = Math.min(links, i)
    w[k + 6] = gain * (0.75 - t * t)
    w[k + 7] = Math.min(links, i + 1)
    w[k + 8] = gain * 0.5 * (0.5 + t) ** 2
    w[k + 9] = fade(y, 0.66, 0.84) * fade(z, -0.87, -0.6)
  }
}

// Swing and clearance are continuous through a contact change. Stance alone
// must not snap the shoulder on the frame that its pad acquires a ground pin.
function load(p, left, right) {
  const lift = p[right + '.y'] - p[left + '.y'] + 0.6 * (p[right + '.raise'] - p[left + '.raise'])
  const support = (p[left + '.stance'] - p[right + '.stance']) * 0.01
  return 0.8 * Math.tanh(11 * lift) + 0.2 * support * fade(Math.abs(lift), 0, 0.09)
}
function protraction(p, left, right) {
  return Math.tanh(
    2.2 * (p[left + '.z'] - p[right + '.z']) + 0.016 * (p[left + '.swing'] - p[right + '.swing'])
  )
}

const forward = new Vector3(0, 0, 1)
export class SpineChain {
  constructor() {
    this.sections = spineRest.map(() => new Matrix4())
    this.turn = new Quaternion()
    this.roll = new Quaternion()
    this.axis = new Vector3()
    this.scale = new Vector3()
  }
  update(p) {
    // The seated / curled shapes already rotate the lumbar column around a
    // lowered pivot. Hand over to those fields as the hocks tuck underneath.
    const gain = 1 - fade(Math.max(p['action.perch'], p['action.sit'], p['action.curl']), 10, 76)
    const front = gain * load(p, 'FL', 'FR'),
      rear = gain * load(p, 'HL', 'HR')
    const shoulder = -0.083 * protraction(p, 'FL', 'FR') + 0.4 * rad * p['chest.yaw'],
      pelvis = -0.092 * protraction(p, 'HL', 'HR') + 0.4 * rad * p['hips.yaw']
    const reach =
      gain *
      fade(Math.max(p['FL.swing'], p['FR.swing']), 17, 52) *
      fade(Math.abs(p['FL.swing'] - p['FR.swing']), 12, 42)
    const bow = p['action.bow'] * 0.01
    const flex = gain * clamp(10 * p['spine.arch'] - 0.048 * p['action.long'], -1, 1)
    this.active = !!(front || rear || gain * (Math.abs(shoulder) + Math.abs(pelvis)) || reach || bow || flex)
    // A deep crouch at a ledge tucks both chin and neck. Keep the nape
    // with the keyed neck so the rising withers cannot fold under it.
    this.tuck = fade(-p['action.reach'], 0.07, 0.18) * fade(-p['action.chin'], 0.04, 0.12)
    if (!this.active) return

    // As the weight passes directly above one paw its girdle rises. Squaring
    // the load makes that pulse independent of which side bears the weight.
    const xH = 0.025 * rear,
      xF = 0.028 * front,
      yH = 0.025 * bow + 0.011 * rear * rear,
      yF = -0.023 * bow - 0.01 * reach + 0.011 * front * front,
      yawH = gain * clamp(pelvis, -0.13, 0.13),
      yawF = gain * clamp(shoulder, -0.13, 0.13)
    const arch = 0.021 * flex + 0.009 * bow,
      extend = -0.042 * flex,
      shift = 0.018 * reach + 0.016 * bow
    for (let i = 0; i <= links; i++) {
      const t = i / links,
        u = 1 - t,
        h = t * t * (3 - 2 * t),
        dh = (6 * t * u) / span
      // A Hermite curve joins the two load-bearing girdles. The tangent at
      // either end follows that pair of paws, independently of the other.
      const dx = mix(xH, xF, h) + span * t * u * (yawH * u - yawF * t),
        dy = mix(yH, yF, h) + 4 * t * u * arch,
        dz = extend * (t - 0.5) + shift * h
      const axis = this.axis.set(
        dh * (xF - xH) + yawH * u * (1 - 3 * t) + yawF * t * (3 * t - 2),
        dh * (yF - yH) + (4 * (u - t) * arch) / span,
        1 + extend / span + shift * dh
      )
      // Transport a whole cross-section. Retain its approximate volume even
      // as the cat gathers or the shoulders and pelvis separate in flight.
      const radius = 1 / Math.sqrt(axis.length())
      this.turn.setFromUnitVectors(forward, axis.normalize())
      this.turn.multiply(this.roll.setFromAxisAngle(forward, mix(-0.043 * rear, -0.038 * front, h)))
      const m = this.sections[i]
        .makeRotationFromQuaternion(this.turn)
        .scale(this.scale.set(radius, radius, 1))
      const e = m.elements,
        [, y, z] = spineRest[i]
      // Store only the displacement to add to the keyed pose.
      e[0] -= 1
      e[5] -= 1
      e[10] -= 1
      m.setPosition(dx - e[4] * y - e[8] * z, dy - e[5] * y - e[9] * z, dz - e[6] * y - e[10] * z)
    }
  }
  apply({ count, ids, rest: w }, points) {
    if (!this.active) return
    for (let n = 0, k = 0; n < count; n++, k += spineZone.width) {
      const i = ids[n],
        x = w[k],
        y = w[k + 1],
        z = w[k + 2],
        weight = 1 - this.tuck * w[k + 9]
      for (let j = k + 3; j < k + 9; j += 2) {
        const s = weight * w[j + 1]
        if (!s) continue
        const e = this.sections[w[j]].elements
        points[i] += s * (e[0] * x + e[4] * y + e[8] * z + e[12])
        points[i + 1] += s * (e[1] * x + e[5] * y + e[9] * z + e[13])
        points[i + 2] += s * (e[2] * x + e[6] * y + e[10] * z + e[14])
      }
    }
  }
}
