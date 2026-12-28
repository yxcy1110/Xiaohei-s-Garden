import { fade, rad } from '#core/math.mjs'

// Rising onto the haunches is a change of support, not a rotation of the
// whole cat. The two hind soles remain under Plant's control. In between
// them the pelvis drops and rolls back. The chest rises under a level
// skull and the existing shoulder, wrist and toe controls ride along.
const band = (v, a, b, c, d) => fade(v, a, b) * fade(v, d, c)
const width = 11
export const uprightZone = {
  width,
  test: () => true,
  row({ x, y, z, tail }, w, k) {
    // Above the collar the complete head (including the animated ears)
    // follows a single translation. The jaw keeps its own nod and cant.
    if (y > 1.36) {
      w[k] = -1
      return
    }
    const across = Math.abs(x),
      side = Math.sign(x),
      rear = -z,
      outer = fade(across, 0.054, 0.311)
    const foot = fade(rear, 0.278, 0.523) * fade(y, 0.474, 0.072)
    const fore = fade(z, -0.31, -0.044) * fade(y, 0.59, 0.09) * fade(across, 0.018, 0.193)
    w[k] = 1 - foot
    w[k + 1] = 1 - fore
    w[k + 2] = 0.048 * fade(Math.abs(z + 0.312), 0.255, 0.061) * fade(y, 0.56, 0.23)
    w[k + 3] = 0.185 * band(y, 0.12, 0.38, 0.58, 0.9) * fade(z, -0.655, -0.33)

    // Shoulder blade behind the chest, low elbow and a rounded pad.
    // Keep the inside of the raised foreleg clear of the chin.
    const shoulder = band(y, 0.246, 0.594, 0.6, 0.94) * fade(z, -0.58, -0.3)
    const nape = band(y, 0.46, 0.84, 0.895, 1.21) * fade(rear, 0.13, 0.432) * fade(tail, 0.6, 0.1)
    const elbow = fade(z, -0.226, -0.073) * band(y, 0.015, 0.21, 0.259, 0.506)
    const arm = fade(z, -0.265, -0.07) * fade(y, 0.519, 0.082)
    const pad = fade(across, 0.105, 0.23) * fade(z, -0.135, -0.03) * fade(y, 0.165, 0.006)
    const tip = pad * Math.max(0, 1 - ((z - 0.128) / 0.21) ** 2 - ((across - 0.305) / 0.21) ** 2)
    w[k + 4] = -0.098 * arm - 0.048 * elbow
    w[k + 5] = 0.158 * nape - 0.04 * shoulder - 0.06 * elbow + 0.067 * tip

    // Bind the inside of the elbow separately. Only the outside of an
    // opening arm should follow the paw all the way out to the side.
    w[k + 8] =
      band(across, 0.034, 0.092, 0.177, 0.319) * fade(z, -0.269, -0.061) * band(y, 0.038, 0.152, 0.261, 0.49)
    w[k + 9] = x
    w[k + 10] = fade(across, 0.076, 0.154)

    // Spread the thigh over the hock, lower the rump between the thighs,
    // leave a short shin and roll the toes forward onto the ground.
    const seat = band(y, 0.05, 0.23, 0.45, 0.87) * fade(rear, 0.19, 0.49) * fade(tail, 0.7, 0.05)
    const rump = band(y, 0.04, 0.2, 0.53, 0.93) * fade(rear, 0.5, 0.89) * fade(tail, 0.84, 0.17)
    const belly = band(y, 0.047, 0.224, 0.325, 0.504) * band(rear, 0.232, 0.433, 0.68, 0.916) * (1 - outer)
    const thigh = band(y, 0.149, 0.257, 0.309, 0.559) * band(rear, 0.307, 0.512, 0.665, 0.955) * outer
    const knee = band(y, 0.133, 0.202, 0.23, 0.385) * band(rear, 0.32, 0.48, 0.649, 0.81) * outer
    const shin = band(rear, 0.308, 0.479, 0.58, 0.874) * fade(y, 0.326, 0.173)
    const heel = band(y, 0.05, 0.176, 0.33, 0.52) * fade(rear, 0.385, 0.6) * fade(tail, 0.6, 0.09) * outer
    const sole = foot * fade(y, 0.2, 0.02)
    const toe = fade(y, 0.148, 0.08) * band(rear, 0.39, 0.49, 0.578, 0.75)
    const instep = band(y, 0.017, 0.094, 0.166, 0.25) * band(rear, 0.33, 0.454, 0.523, 0.785)
    const ankle = band(y, 0.059, 0.134, 0.159, 0.252) * fade(rear, 0.394, 0.61) * fade(across, 0.28, 0.53)
    w[k + 6] =
      side *
      (0.121 * thigh +
        0.008 * heel -
        0.143 * ankle -
        0.033 * sole * outer -
        0.019 * foot * fade(across, 0.372, 0.555))
    w[k + 6] += 0.037 * toe * fade(across, 0.11, 0.225) * Math.tanh(10 * (x - side * 0.358))
    w[k + 4] += 0.021 * thigh - 0.136 * rump - 0.04 * sole - 0.027 * seat - 0.025 * knee - 0.063 * belly
    w[k + 4] += 0.016 * toe * fade(y, 0.04, 0) + 0.083 * instep + 0.063 * heel
    w[k + 5] += 0.181 * knee + 0.102 * thigh - 0.018 * heel - 0.088 * rump
    w[k + 5] += 0.062 * toe + sole * (0.025 + 0.196 * (z + 0.716))
    w[k + 5] +=
      shin *
      (0.045 * band(y, 0.004, 0.043, 0.062, 0.122) -
        0.197 * band(y, 0.052, 0.126, 0.146, 0.221) +
        0.042 * band(y, 0.13, 0.201, 0.231, 0.28))
    // Independent tail geometry is replaced after posing. On a coupled
    // tail, carry the free end with the sacrum rather than tipping it down.
    w[k + 7] = fade(tail, 0.27, 0.97)
  }
}

const headY = 0.24,
  headZ = -0.582,
  hipY = -0.154,
  hipZ = -0.308
export function sitUpright(u, { count, ids, rest: w }, x) {
  // Integrate the lumbar rotation in small steps. Evaluate the transition
  // in the moving neck frame at each step so the inside of the collar
  // cannot fold over the breast as it would in a linear cross-fade.
  const steps = 10,
    dt = u / steps,
    turn = 59 * rad * dt
  for (let j = 0, k = 0; j < count; j++, k += width) {
    const i = ids[j]
    if (w[k] < 0) {
      x[i + 1] += headY * u
      x[i + 2] += headZ * u
      continue
    }
    let y = x[i + 1] + u * w[k + 2],
      z = x[i + 2]
    for (let n = 0; n < steps; n++) {
      const t = n * dt,
        c = z - headZ * t
      const skull = fade(y - headY * t + 0.14 * c - 0.27 * Math.max(0, -c - 0.165), 0.295, 0.912) * w[k + 1]
      const spine = (1 - skull) * w[k],
        angle = turn * spine * (1 - w[k + 7])
      const by = y - 0.46 - t * hipY,
        cz = z + 0.72 - t * hipZ
      y += dt * (headY * skull + spine * hipY) + angle * cz - 0.5 * angle * angle * by
      z += dt * (headZ * skull + spine * hipZ) - angle * by - 0.5 * angle * angle * cz
    }
    if (w[k + 8]) {
      const bindX = w[k + 9],
        side = Math.sign(bindX),
        outward = side * (x[i] - bindX)
      const open = u * w[k + 8] * fade(outward, 0.046, 0.191)
      x[i] -= side * open * 0.76 * outward
      y -= open * w[k + 10] * 0.068
      z += open * (-0.089 + 0.205 * w[k + 10])
    }
    x[i] += u * (w[k + 6] - x[i] * w[k + 3])
    x[i + 1] = y + u * w[k + 4]
    x[i + 2] = z + u * w[k + 5]
  }
}
