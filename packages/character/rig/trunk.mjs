import { fade } from '#core/math.mjs'
import { spineZone } from './spine-chain.mjs'

// Evaluate all support fields in the moving torso space, shared by the
// display cage and physical nodes. Every field walks its own zone: the points
// it can move, next to the weights that only depend on their rest position.
export const trunkZones = {
  spine: spineZone,
  // With the spine extended the abdomen draws up between the thighs and
  // the rib cage. Fade into both leg roots and leave the soles in place.
  waist: {
    width: 2,
    test: q => q.y > 0.06 && q.y < 0.68 && Math.abs(q.z + 0.335) < 0.426,
    row({ x, y, z }, w, k) {
      const waist = 1 - fade(Math.abs(z + 0.335), 0.065, 0.426)
      w[k] = 0.207 * waist * fade(y, 0.06, 0.207) * (1 - fade(y, 0.225, 0.68))
      w[k + 1] = 0.044 * waist * fade(y, 0.1, 0.35) * (1 - fade(y, 0.46, 0.68)) * x
    }
  },
  // A crouching cat flexes its ankles without ironing the sacrum flat.
  // Transfer weight to short shin arcs and keep a broad mound above
  // each hip. Use bind-space distances for both volume and skin points.
  loaf: {
    width: 17,
    test: q => q.y < 1.24 && (1 - fade(q.y, 0.716, 1.141)) * (1 - fade(q.tail, 0.34, 0.96)) > 0,
    row(q, w, k) {
      const { x, y, z } = q
      const hind = 1 - fade(z, -0.636, -0.137)
      const seat = fade(y, 0.082, 0.704)
      const dome = 1 - fade(Math.abs(z + 0.662), 0.012, 0.519)
      const inner = 1 - fade(Math.abs(x), 0.07, 0.504)
      const knee = fade(y, 0.053, 0.211) * (1 - fade(y, 0.249, 0.47))
      w[k] = 1 - fade(y, 0.716, 1.141)
      w[k + 1] = 1 - fade(q.tail, 0.34, 0.96)
      w[k + 2] = hind
      w[k + 3] = 1 - hind
      w[k + 4] = fade(y, 0.036, 0.42)
      w[k + 5] = 1 - fade(y, 0.43, 0.88)
      w[k + 6] = seat
      w[k + 7] = 0.041 + 0.135 * dome + 0.027 * inner
      w[k + 8] = knee
      // Around the soft front pad the original standing sole rotates into
      // the front rim. Give the bevel a continuous radius down to the floor.
      w[k + 9] = q.leg < 2 ? q.pad : 0
      w[k + 10] = q.leg
      w[k + 11] = 1 - fade(y, 0.024, 0.259)
      w[k + 12] = q.dome
      w[k + 13] = 0.024 - 0.023 * fade(z, 0.05, 0.211)
      w[k + 14] = fade(-z, 0.621, 1.12)
      w[k + 15] = 0.047 * seat + 0.054 * knee
      w[k + 16] = 0.092 * knee - 0.028 * seat
    }
  },
  perch: {
    width: 4,
    test: q => q.y < 1.24,
    row(q, w, k) {
      w[k] = (1 - fade(q.y, 0.09, 0.49)) * (1 - fade(q.z, -0.598, -0.32))
      w[k + 1] = q.sign
      w[k + 2] = q.thigh
      w[k + 3] = 1 - fade(q.y, 0.8, 1.24)
    }
  },
  sit: {
    width: 6,
    test: q => q.seat !== 0,
    row(q, w, k) {
      const sweep = fade(q.tail, 0.04, 0.93)
      w[k] = q.seat
      w[k + 1] = q.sign
      w[k + 2] = 0.04 * q.thigh + 0.01 * q.croup
      w[k + 3] = fade(q.y, 0.0, 0.294) + sweep * (1 - fade(q.y, 0.0, 0.294))
      w[k + 4] = 0.139 - 0.046 * q.croup + 0.014 * sweep
      w[k + 5] = 0.283 - 0.036 * q.thigh - 0.039 * q.croup - 0.031 * sweep
    }
  },
  nest: {
    width: 5,
    test: q => q.y < 1.04 && (1 - fade(q.z, -0.53, -0.169)) * (1 - fade(q.y, 0.62, 1.04)) > 0,
    row(q, w, k) {
      const toe = 1 - fade(q.y, 0.008, 0.326)
      const shin = 1 - fade(q.y, 0.037, 0.399)
      const cap = fade(q.y, 0.135, 0.345) * (1 - fade(q.y, 0.397, 0.682))
      const butt = fade(-q.z, 0.5, 0.938) * (1 - fade(q.tail, 0.1, 0.96))
      w[k] = (1 - fade(q.z, -0.53, -0.169)) * (1 - fade(q.y, 0.62, 1.04))
      w[k + 1] = 0.07 * cap - 0.35 * shin - 0.065 * toe
      w[k + 2] = 0.054 * shin - 0.046 * butt * cap
      w[k + 3] = fade(q.y, 0.09, 0.323)
      w[k + 4] = 0.084 * cap * butt
    }
  },
  stretch: {
    width: 3,
    test: q => q.torso18 !== 0,
    row(q, w, k) {
      w[k] = q.torso18
      w[k + 1] = fade(q.tail, 0.31, 0.98)
      w[k + 2] = 0.78 * q.keepSeat
    }
  },
  raise: {
    width: 4,
    test: () => true,
    row(q, w, k) {
      w[k] = 1 - q.fore
      w[k + 1] = q.torso18
      w[k + 2] = q.fore + (1 - q.fore) * q.carry
      w[k + 3] = q.belly
    }
  },
  sacrum: {
    width: 2,
    test: q => q.y < 1.18,
    row(q, w, k) {
      w[k] = 1 - fade(q.y, 0.793, 1.18)
      w[k + 1] = fade(q.y, 0.048, 0.363)
    }
  },
  curl: {
    width: 4,
    test: q => q.y < 1.19,
    row(q, w, k) {
      const knee = (1 - fade(q.y, 0.048, 0.383)) * (1 - fade(q.z, -0.596, -0.284))
      w[k] = 1 - fade(q.y, 0.79, 1.19)
      w[k + 1] = 0.041 * knee - 0.047 * q.belly
      w[k + 2] = knee
      w[k + 3] = 0.058 * q.croup - 0.079 * knee
    }
  },
  ribs: {
    width: 1,
    test: q => q.rib !== 0,
    row(q, w, k) {
      w[k] = q.rib
    }
  },
  arch: {
    width: 3,
    test: () => true,
    row(q, w, k) {
      w[k] = fade(q.tail, 0.04, 0.78)
      w[k + 1] = 1 - 0.83 * q.carry
      w[k + 2] = q.pelvic
    }
  },
  saddle: {
    width: 5,
    test: q => q.y < 1.245 && fade(-q.z, 0.325, 0.72) !== 0,
    row(q, w, k) {
      w[k] = fade(q.y, 0.583, 0.823)
      w[k + 1] = 1 - fade(q.y, 0.794, 1.245)
      w[k + 2] = fade(-q.z, 0.325, 0.72)
      w[k + 3] = 1 - fade(q.y, 0.897, 1.181)
      w[k + 4] = q.sign
    }
  },
  contour: {
    width: 2,
    test: q => q.y < 0.761 && q.tail < 0.78,
    row(q, w, k) {
      w[k] = (1 - fade(q.y, 0.464, 0.761)) * (1 - fade(q.tail, 0.015, 0.72))
      w[k + 1] = q.sign
    }
  },
  tread: {
    width: 4,
    test: q => q.y < 0.761 && q.tail < 0.78 && q.pad > 0 && q.dist > 0,
    row(q, w, k) {
      w[k] = q.leg
      w[k + 1] = q.pad
      w[k + 2] = fade(q.dist, 14, 48)
      w[k + 3] = fade(q.y, 0.035, 0.173)
    }
  },
  hug: {
    width: 2,
    test: q => q.leg < 2 && q.pad !== 0 && q.y < 0.464,
    row(q, w, k) {
      w[k] = q.pad * (1 - fade(q.y, 0.028, 0.464))
      w[k + 1] = q.sign
    }
  }
}

export function settleHips(state, field, x) {
  if (state.loaf) crouch(state, field.loaf, x)
  if (state.perch) perch(state.perch, field.perch, x)
  if (state.sit) sit(state.sit, field.sit, x)
  if (state.nest) nest(state.nest, state.perch, field.nest, x)
}
function crouch({ loaf, legs }, { count, ids, rest: w }, x) {
  for (let n = 0, k = 0; n < count; n++, k += 17) {
    const i = ids[n]
    const trunk = loaf * w[k] * w[k + 1]
    const haunch = trunk * w[k + 2]
    const shoulder = trunk * w[k + 3] * w[k + 4] * w[k + 5]
    const hip = haunch * w[k + 6]
    let b = x[i + 1],
      c = x[i + 2]
    b += hip * w[k + 7] + 0.046 * haunch * w[k + 8] + 0.047 * shoulder
    const pad = w[k + 9]
    if (pad) {
      const toe = trunk * pad * w[k + 3] * legs[w[k + 10]].tight
      if (toe) {
        c += toe * w[k + 11] * w[k + 12] * 0.038
        b += toe * w[k + 11] * w[k + 13]
      }
    }
    c -= haunch * w[k + 14] * w[k + 15]
    x[i] *= 1 + haunch * w[k + 16] + shoulder * 0.034
    x[i + 1] = b
    x[i + 2] = c
  }
}
function perch(u, { count, ids, rest: w }, x) {
  // Seat the hips by rotating through the lumbar arc. Integrate a
  // smooth angular velocity to protect the throat as the sternum rises.
  for (let n = 0, m = 0; n < count; n++, m += 4) {
    const i = ids[n]
    x[i] += 0.023 * u * w[m + 1] * w[m + 2]
    let y = x[i + 1] - 0.702,
      z = x[i + 2] + 0.088 * u * w[m] + 0.272
    const k = 0.123 * u * w[m + 3]
    for (let j = 0; j < 8; j++) {
      // Lower sternum follows the lumbar arc. Ease the field near the
      // animated throat so folding the breast cannot overtake the mandible.
      const s = k * (1 - fade(y - 0.152 * z, -0.295, 0.518))
      const t = s * s * 0.5
      const dy = s * z - t * y
      z -= s * y + t * z
      y += dy
    }
    x[i + 1] = 0.702 + y
    x[i + 2] = z - 0.272
  }
}
function sit(amount, { count, ids, rest: w }, x) {
  // Fold the hocks forward, lower the ilia and keep the knee cap on the
  // outside of the trunk. Transport the tail with the sacrum.
  for (let n = 0, k = 0; n < count; n++, k += 6) {
    const i = ids[n],
      s = amount * w[k]
    x[i] += s * w[k + 1] * w[k + 2]
    x[i + 1] -= s * w[k + 3] * w[k + 4]
    x[i + 2] += s * w[k + 5]
  }
}
function nest(amount, u, { count, ids, rest: w }, x) {
  // Draw both ankles under the haunch. Narrow the lower end, leave
  // the shaped knee cap outside and spread the supported rump over it.
  // Use the same field on embedded points and the simulation volume.
  for (let n = 0, k = 0; n < count; n++, k += 5) {
    const i = ids[n],
      b = x[i + 1],
      fold = amount * w[k]
    let a = x[i],
      c = x[i + 2]
    a *= 1 + fold * w[k + 1]
    c += fold * (1 - u) * w[k + 2]
    const base = 1 - fade(b, 0.111, 0.571)
    c += fold * u * ((-0.277 - c) * 0.569 * base * (0.21 + 0.79 * fade(c, -0.578, -0.18)))
    const fullness = fold * u * w[k + 3] * (1 - fade(b, 0.278, 0.71))
    c += fullness * (0.106 * fade(c, -0.301, -0.023) - 0.032 * (1 - fade(c, -0.5, -0.203)))
    a *= 1 + 0.048 * fullness
    x[i] = a
    x[i + 1] = b - fold * ((0.622 + 0.011 * u) * b * (1 - fade(b, 0.151, 0.473)) + w[k + 4] * (1 - 0.7 * u))
    x[i + 2] = c
  }
}

export function extendTrunk(state, field, x) {
  state.spine.apply(field.spine, x)
  if (state.stretch) stretch(state, field.stretch, x)
  raise(state, field.raise, x)
  if (state.sacrum) tuck(state.sacrum, field.sacrum, x)
  if (state.curl) curl(state.curl, field.curl, x)
  if (state.ribs) {
    const { count, ids, rest: w } = field.ribs
    for (let n = 0; n < count; n++) x[ids[n] + 1] -= state.ribs * w[n]
  }
}
function stretch({ stretch, flow }, { count, ids, rest: w }, x) {
  for (let n = 0, k = 0; n < count; n++, k += 3) {
    const i = ids[n],
      c = x[i + 2],
      s = stretch * w[k]
    const scale = 1 / Math.sqrt(1 + s)
    const lock = flow * w[k + 1]
    const sc = scale + (1 - scale) * Math.max(lock, w[k + 2])
    x[i] *= sc
    x[i + 1] = 0.45 + (x[i + 1] - 0.45) * sc
    x[i + 2] = c + s * (c + 0.31 - lock * Math.min(0, c + 0.963))
  }
}
function raise({ rump, chest, belly }, { count, ids, rest: w }, x) {
  for (let n = 0, k = 0; n < count; n++, k += 4)
    x[ids[n] + 1] += rump * w[k] * w[k + 1] + chest * w[k + 2] - belly * w[k + 3]
}
function tuck(sacrum, { count, ids, rest: w }, x) {
  // Roll the pelvis under the haunch while the wrists and toes stay put.
  // A short sequence of rotations transports the whole socket. No tail
  // control changes any vertex of the trunk or its simulation volume.
  for (let n = 0, k = 0; n < count; n++, k += 2) {
    const i = ids[n],
      angle = (sacrum * w[k] * w[k + 1]) / 6
    let y = x[i + 1] - 0.425,
      z = x[i + 2] + 0.629
    for (let j = 0; j < 6; j++) {
      const d = angle * fade(-z, -0.148, 0.352) * fade(y, -0.312, -0.082)
      const dy = d * z - 0.5 * d * d * y
      z -= d * y + 0.5 * d * d * z
      y += dy
    }
    x[i + 1] = y + 0.425
    x[i + 2] = z - 0.629
  }
}
function curl(amount, { count, ids, rest: w }, x) {
  // Lying on the side: curl around the ventral lumbar hinge. Integrate a
  // local angular field so the shin follows the rounded hip, not the skull.
  for (let n = 0, k = 0; n < count; n++, k += 4) {
    const i = ids[n],
      s = amount * w[k]
    let y = x[i + 1] - 0.231,
      z = x[i + 2] + 0.264
    for (let j = 0; j < 7; j++) {
      const t = 0.103 * s * fade(-z, -0.065, 0.498)
      const dy = t * z - 0.5 * t * t * y
      z -= t * y + 0.5 * t * t * z
      y += dy
    }
    x[i] *= 1 + s * w[k + 3]
    x[i + 1] = y + 0.231 + s * w[k + 1]
    x[i + 2] = z - 0.264 + 0.064 * s * w[k + 2]
  }
}

export function supportBack(state, field, x) {
  // Apply a smooth spatial support mode under the pelvis once the head
  // has turned. The arch decays along the current back, not across the
  // material seam at the base of the skull.
  if (state.bow) bow(state.bow, x)
  if (state.arch) arch(state.arch, field.arch, x)
  if (state.saddle) saddle(state, field.saddle, x)
}
function bow(amount, x) {
  // Dorsal lift above planted hocks. Integrate in current space so the
  // sliding back of the head never folds over the nape. Both sides of
  // the crease are transported by exactly the same velocity field.
  for (let i = 0; i < x.length; i += 3) {
    let a = x[i],
      b = x[i + 1],
      c = x[i + 2]
    if (c >= -0.41 || b >= 1.426) continue
    for (let j = 0; j < 4; j++) {
      const h = fade(b, 0.013, 0.456) * (1 - fade(b, 0.653, 1.426))
      const w = 0.25 * amount * fade(-c, 0.41, 1.023) * h
      b += w * (0.207 + 0.034 * fade(-c, 0.47, 1.02))
      c -= w * 0.128
      a *= 1 - 0.017 * w
    }
    x[i] = a
    x[i + 1] = b
    x[i + 2] = c
  }
}
function arch(amount, { count, ids, rest: w }, x) {
  for (let n = 0, k = 0; n < count; n++, k += 3) {
    const i = ids[n],
      b = x[i + 1],
      c = x[i + 2],
      tail = w[k]
    const rear = fade(-c, 0.137, 0.887)
    if (rear || tail) {
      const top = fade(b, 0.311, 0.795) * (1 - fade(b, 0.82, 1.66))
      const lower = 1 - fade(b, 0.245, 0.474)
      const cap = 1 - fade(Math.abs(c + 0.73), 0.134, 0.68)
      const gain = rear * (top * cap - 0.22 * lower * cap) * w[k + 1]
      const u = gain + (0.735 - gain) * tail
      x[i + 1] = b + amount * u
      x[i + 2] = c - amount * 0.218 * u
    }
    x[i] *= 1 + 0.208 * amount * w[k + 2]
  }
}
function saddle({ saddle, headDy }, { count, ids, rest: w }, x) {
  // Round the dorsal pelvis in front of the rim and soften the blend
  // onto the upper thigh. The old socket is carried by the same field
  // as its neighbouring body points, independent of all tail keys.
  const low = fade(-headDy, 0.275, 0.358)
  for (let n = 0, k = 0; n < count; n++, k += 5) {
    const i = ids[n],
      protect = 1 - low * w[k],
      hull = saddle * protect * w[k + 1] * w[k + 2]
    let a = x[i],
      b = x[i + 1],
      c = x[i + 2]
    const spine = fade(-c, 0.282, 0.637) * (1 - fade(-c, 0.664, 0.974))
    const crest = spine * fade(b, 0.322, 0.7) * (1 - fade(b, 0.972, 1.425)) * w[k + 3]
    const seat = fade(-c, 0.724, 1.014) * fade(b, 0.51, 0.875)
    const hip = 1 - fade(Math.abs(c + 0.653), 0.01, 0.587)
    const heel = fade(-c, 0.81, 1.324) * (1 - fade(b, 0.045, 0.39)) * (1 - fade(-c, 1.415, 1.785))
    b += hull * (0.118 * crest - 0.09 * seat + 0.042 * heel - 0.042 * hip * (1 - fade(b, -0.056, 0.23)))
    c += hull * (-0.083 * crest + 0.018 * seat)
    a += hull * w[k + 4] * 0.026 * hip * fade(Math.abs(a), 0.112, 0.424) * fade(b, 0.022, 0.4)
    x[i] = a
    x[i + 1] = b
    x[i + 2] = c
  }
}

// The underside of the rib cage and croup remains convex. Radius corrections
// are transported in the body frame and confined to the adjacent limbs.
export function shapeUnderside(state, field, x) {
  if (state.stretch > 0.028) drawWaist(fade(state.stretch, 0.028, 0.192), field.waist, x)
  if (state.domeF || state.domeH) contour(state, field.contour, x)
  if (state.pawRound) tread(state, field.tread, x)
  if (state.hug || state.cuddle || state.offset) hug(state, field.hug, x)
}
function drawWaist(lift, { count, ids, rest: w }, x) {
  for (let n = 0, k = 0; n < count; n++, k += 2) {
    const i = ids[n]
    x[i + 1] += lift * w[k]
    x[i] -= lift * w[k + 1]
  }
}
function contour({ domeF, domeH }, { count, ids, rest: w }, x) {
  for (let n = 0, k = 0; n < count; n++, k += 2) {
    const i = ids[n],
      a = x[i],
      b = x[i + 1],
      c = x[i + 2]
    const rib = 1 - fade(Math.abs(c + 0.132), 0.044, 0.576)
    const hip = 1 - fade(Math.abs(c + 0.656), 0.037, 0.49)
    const low = 1 - fade(b, 0.047, 0.47)
    const dx = fade(Math.abs(a), 0.0, 0.32)
    const top = fade(b, 0.37, 0.85)
    const anchor = w[k] * fade(b, -0.4, -0.02)
    x[i] = a + anchor * w[k + 1] * dx * (0.033 * domeH * hip + 0.027 * domeF * rib)
    x[i + 1] =
      b + anchor * (domeF * rib * (-0.098 * low + 0.026 * top) + domeH * hip * (0.058 * top - 0.061 * low))
  }
}
function tread({ pawRound, legs }, { count, ids, rest: w }, x) {
  for (let n = 0, k = 0; n < count; n++, k += 4) {
    const i = ids[n],
      leg = w[k],
      b = x[i + 1],
      c = x[i + 2]
    const weight = pawRound * legs[leg].tight * w[k + 1] * w[k + 2]
    if (!weight) continue
    if (leg >= 2) {
      const heel = (1 - fade(Math.abs(c + 1.124), 0.018, 0.48)) * w[k + 3]
      x[i + 1] = b + weight * heel * (0.119 * (1 - fade(b, 0.015, 0.285)) - 0.024 * fade(b, 0.268, 0.498))
    } else {
      const joint = 1 - fade(Math.abs(c - 0.48), 0.0, 0.32)
      const palm = fade(c, 0.495, 0.869)
      x[i + 1] = b + weight * (0.011 * joint - 0.037 * palm)
    }
  }
}
function hug({ hug, offset, cuddle, hub }, { count, ids, rest }, v) {
  // Slide each pad on arcs about the moving cheek, keeping the cheek-to-pad
  // distance invariant. Attenuation extends from wrist to shoulder.
  for (let n = 0, k = 0; n < count; n++, k += 2) {
    const i = ids[n],
      w = rest[k],
      sign = rest[k + 1]
    const theta = w * (hug - offset * sign)
    const ca = Math.cos(theta),
      sa = Math.sin(theta)
    const cb = Math.cos(w * cuddle),
      sb = Math.sin(w * cuddle)
    const x = (v[i] - hub.x) * sign,
      y = v[i + 1] - hub.y,
      z = v[i + 2] - hub.z
    const u = x * ca - z * sa
    const extend = w * fade(cuddle, 0.055, 0.392) * fade(Math.abs(u), 0.42, 1.05)
    v[i] = hub.x + sign * (u * cb - y * sb + 0.104 * extend)
    v[i + 1] = hub.y + u * sb + y * cb
    v[i + 2] = hub.z + z * ca + x * sa
  }
}
