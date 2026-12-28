import { rad, fade, clamp } from '#core/math.mjs'

// The head keeps its neutral section around this height of the rest pose.
const centre = 1.595
const skull = (q, w, k) => {
  w[k] = q.x
  w[k + 1] = q.y - centre
  w[k + 2] = q.z
}
export const chinZones = {
  lean: {
    width: 1,
    test: q => q.head > 0,
    row(q, w, k) {
      w[k] = q.head
    }
  },
  nod: {
    width: 1,
    test: q => q.y > 0.34,
    row(q, w, k) {
      w[k] = fade(q.y, 0.34, 0.65)
    }
  },
  jaw: {
    width: 4,
    test: q => q.jaw !== 0,
    row(q, w, k) {
      skull(q, w, k)
      w[k + 3] = q.jaw
    }
  },
  bowl: {
    width: 4,
    test: q => q.bowl !== 0 || q.frontJaw !== 0,
    row(q, w, k) {
      w[k] = q.bowl * (0.69 + 0.28 * fade(q.z, 0.1, 0.45))
      w[k + 1] = q.frontJaw
      w[k + 2] = 1 - fade(q.y, 0.679, 0.922)
      w[k + 3] = q.radius
    }
  },
  shell: {
    width: 2,
    test: q => q.shell !== 0,
    row(q, w, k) {
      w[k] = q.shell
      w[k + 1] = Math.min(1.027, q.radius)
    }
  },
  rim: {
    width: 1,
    test: q => q.rim !== 0,
    row(q, w, k) {
      w[k] = q.rim
    }
  },
  mask: {
    width: 4,
    test: q => q.maskCore !== 0,
    row(q, w, k) {
      skull(q, w, k)
      w[k + 3] = q.maskCore
    }
  }
}

export function articulateNeck(state, field, x) {
  lean(state, field.lean, x)
  if (state.nod) nod(state, field.nod, x)
}
function lean({ lean, headDy, headDz }, { count, ids, rest: w }, x) {
  const dy = headDy - 0.118 * lean,
    dz = headDz + 0.123 * lean
  // Most of the skull carries the full weight, so its angle repeats.
  let last = 0,
    si = 0,
    co = 1
  for (let n = 0; n < count; n++) {
    const i = ids[n],
      head = w[n]
    if (head !== last) {
      const angle = lean * head * rad * 26
      si = Math.sin(angle)
      co = Math.cos(angle)
      last = head
    }
    const b = x[i + 1] - 0.51,
      c = x[i + 2] + 0.115
    x[i + 1] = 0.51 + b * co - c * si + head * dy
    x[i + 2] = -0.115 + b * si + c * co + head * dz
  }
}
function nod({ angular, hub }, { count, ids, rest: w, integrate }, v) {
  // Flow a rigid angular velocity through a smoothly tapered neck. A
  // position-dependent turn evaluated only once may fold the back of the
  // head into the shoulders on a high look-up.
  const { x: wx, y: wy, z: wz } = angular,
    { x: hx, y: hy, z: hz } = hub
  if (integrate?.(v, wx, wy, wz, hx, hy, hz)) return
  for (let n = 0; n < count; n++) {
    const j = ids[n]
    v[j] -= hx
    v[j + 1] -= hy
    v[j + 2] -= hz
  }
  // One step for all points at a time. The steps of a single point wait for
  // each other, those of its neighbours don't.
  for (let i = 0; i < 7; i++)
    for (let n = 0; n < count; n++) {
      const j = ids[n],
        x = v[j],
        y = v[j + 1],
        z = v[j + 2]
      // The fade from 0.36 to 1.235, without a division on the skull itself.
      const s = hy + y + 0.31 * (hz + z)
      let u = w[n]
      if (s < 1.235) {
        const t = (s - 0.36) / (1.235 - 0.36)
        if (t <= 0) continue
        u *= t * t * (3 - 2 * t)
      }
      const dx = wy * z - wz * y,
        dy = wz * x - wx * z,
        dz = wx * y - wy * x,
        h = 0.5 * u * u
      v[j] = x + (u * dx + h * (wy * dz - wz * dy))
      v[j + 1] = y + (u * dy + h * (wz * dx - wx * dz))
      v[j + 2] = z + (u * dz + h * (wx * dy - wy * dx))
    }
  for (let n = 0; n < count; n++) {
    const j = ids[n]
    v[j] += hx
    v[j + 1] += hy
    v[j + 2] += hz
  }
}

export function roundJaw(state, field, x) {
  if (state.jawStrength) {
    if (!field.jaw.correct?.(state, x)) fitJaw(state, field.jaw, x)
    if (!field.bowl.correct?.(state, x)) fillBowl(state, field.bowl, x)
  }
  if (state.roundness) {
    if (!field.shell.correct?.(state, x)) fillShell(state, field.shell, x)
    fillRim(state, field.rim, x)
  }
}
function fitJaw({ jawStrength, rigidHead }, { count, ids, rest: w }, x) {
  const e = rigidHead.elements,
    unit = 1 / e[15]
  for (let n = 0, k = 0; n < count; n++, k += 4) {
    const i = ids[n],
      a = w[k],
      b = w[k + 1],
      c = w[k + 2],
      d = w[k + 3] * jawStrength
    x[i] += ((e[0] * a + e[4] * b + e[8] * c + e[12]) * unit - x[i]) * d
    x[i + 1] += ((e[1] * a + e[5] * b + e[9] * c + e[13]) * unit - x[i + 1]) * d
    x[i + 2] += ((e[2] * a + e[6] * b + e[10] * c + e[14]) * unit - x[i + 2]) * d
  }
}
function fillBowl({ jawStrength, perch, exposed, hub, rigidHead }, { count, ids, rest }, v) {
  // Match normalized radius in the moving head frame. Tangential motion can
  // slide over the neck, but the underside cannot collapse into the skull.
  const e = rigidHead.elements,
    { x: hx, y: hy, z: hz } = hub
  for (let n = 0, k = 0; n < count; n++, k += 4) {
    const i = ids[n],
      x = v[i] - hx,
      y = v[i + 1] - hy,
      z = v[i + 2] - hz
    const u = e[0] * x + e[1] * y + e[2] * z,
      s = (e[4] * x + e[5] * y + e[6] * z) / 0.853,
      w = (e[8] * x + e[9] * y + e[10] * z) / 0.904
    const len = Math.sqrt(u * u + s * s + w * w)
    const inset = perch * rest[k + 2]
    const gain = Math.max(rest[k], rest[k + 1] * exposed) * (1 - 0.91 * inset)
    const d = (clamp(rest[k + 3] - len, -0.086, 0.255) * gain * jawStrength) / Math.max(0.2, len)
    v[i] += x * d
    v[i + 1] += y * d
    v[i + 2] += z * d
  }
}
function fillShell({ roundness, hub, throat, rigidHead }, { count, ids, rest }, v) {
  // A convex skull over the whole moving throat. The smooth cone leaves
  // room only at the actual neck attachment, including during a full roll.
  const e = rigidHead.elements,
    { x: hx, y: hy, z: hz } = hub,
    { x: tx, y: ty, z: tz } = throat
  for (let n = 0, k = 0; n < count; n++, k += 2) {
    const i = ids[n],
      x = v[i] - hx,
      y = v[i + 1] - hy,
      z = v[i + 2] - hz
    const norm = Math.sqrt(x * x + y * y + z * z + 1e-10)
    const dot = (x * tx + y * ty + z * tz) / norm
    if (dot >= 0.968) continue
    const w = (1 - fade(dot, 0.652, 0.968)) * roundness * rest[k]
    const u = e[0] * x + e[1] * y + e[2] * z,
      s = (e[4] * x + e[5] * y + e[6] * z) / 0.905,
      l = (e[8] * x + e[9] * y + e[10] * z) / 0.916
    const r = Math.sqrt(u * u + s * s + l * l + 1e-12)
    const d = clamp((rest[k + 1] - r) / r, -0.17, 0.47) * w
    v[i] += d * x
    v[i + 1] += d * y
    v[i + 2] += d * z
  }
}
function fillRim({ roundness, hub, throat }, { count, ids, rest }, v) {
  // A radial minimum spans the front and side of the throat, including
  // the material between the chest and skull. The deformation is evaluated
  // on the volume as well as its surface, before contact with either paw.
  const { x: hx, y: hy, z: hz } = hub,
    { x: tx, y: ty, z: tz } = throat
  for (let j = 0; j < count; j++) {
    const i = ids[j],
      x = v[i] - hx,
      y = v[i + 1] - hy,
      z = v[i + 2] - hz
    const r = Math.sqrt(x * x + (y * y + z * z) / (0.91 * 0.91))
    // Nearly all of the surface is already outside of this radius.
    if (r >= 0.99) continue
    const n = Math.sqrt(x * x + y * y + z * z + 1e-9)
    const dot = (x * tx + y * ty + z * tz) / n
    const mask = (1 - fade(dot, 0.878, 0.998)) * fade(r, 0.34, 0.59) * rest[j] * roundness
    const pressure = (clamp(0.99 - r, 0, 0.28) * mask * 0.739) / Math.max(0.34, r)
    v[i] += x * pressure
    v[i + 1] += y * pressure
    v[i + 2] += z * pressure
  }
}

// The skull has its own corotated pose. A feathered collar keeps neck
// motion and soft cheek contact, while the forehead follows a rigid frame.
export function holdSkull({ module, rigidHead }, { count, ids, rest: w }, v) {
  const e = rigidHead.elements,
    unit = 1 / e[15]
  for (let n = 0, k = 0; n < count; n++, k += 4) {
    const i = ids[n],
      x = w[k],
      y = w[k + 1],
      z = w[k + 2]
    const dx = (e[0] * x + e[4] * y + e[8] * z + e[12]) * unit - v[i],
      dy = (e[1] * x + e[5] * y + e[9] * z + e[13]) * unit - v[i + 1],
      dz = (e[2] * x + e[6] * y + e[10] * z + e[14]) * unit - v[i + 2]
    const u = (module * w[k + 3] * 0.81) / Math.sqrt(1 + 105 * (dx * dx + dy * dy + dz * dz))
    v[i] += u * dx
    v[i + 1] += u * dy
    v[i + 2] += u * dz
  }
}
