// 焦散体。Sunlight bent by one looping patch of open water, gathered photon
// by photon on the bed. The third axis is time, so the net folds and opens
// instead of sliding, and one fetch blends two moments. Computed once.
import * as T from '#three/three.module.js'
import { random } from '#game/world/terrain/land.mjs'
const TAU = Math.PI * 2
export const causticSize = 128,
  causticFrames = 32

// Whole waves per tile and whole turns per loop: seamless in all three axes.
function modes(count = 26) {
  const r = random(7127)
  return Array.from({ length: count }, (_, m) => {
    const k = 1.6 * (7.5 / 1.6) ** ((m + r()) / count),
      a = r() * TAU,
      u = Math.round(k * Math.cos(a)) || 1,
      v = Math.round(k * Math.sin(a)),
      l = Math.hypot(u, v)
    // Longer waves travel faster, but every phase turns slowly: 1 to 3 turns.
    return { u, v, amp: l ** -2.05, turns: Math.min(3, Math.round(Math.sqrt(l))), phase: r() * TAU }
  })
}
function slopes(n, list, time) {
  const sx = new Float32Array(n * n),
    sz = new Float32Array(n * n),
    s = new Float32Array(n),
    c = new Float32Array(n)
  for (const { u, v, amp, turns, phase } of list) {
    for (let i = 0; i < n; i++) {
      const a = (TAU * u * i) / n + phase - TAU * turns * time
      s[i] = Math.sin(a)
      c[i] = Math.cos(a)
    }
    for (let j = 0, q = 0; j < n; j++) {
      const b = (TAU * v * j) / n,
        cb = Math.cos(b),
        sb = Math.sin(b)
      for (let i = 0; i < n; i++, q++) {
        const w = amp * (s[i] * cb + c[i] * sb)
        sx[q] -= u * w
        sz[q] -= v * w
      }
    }
  }
  return [sx, sz]
}
export function causticVolume(n = causticSize, frames = causticFrames, throwing = 4.7) {
  const list = modes(),
    data = new Uint8Array(n * n * frames),
    light = new Float32Array(n * n),
    per = 2, // photons a side in each texel
    M = n - 1
  // One scale for the whole loop, or the net would breathe.
  let energy = 0
  for (const { u, v, amp } of list) energy += (amp * amp * (u * u + v * v)) / 4
  const reach = throwing / Math.sqrt(energy)
  for (let f = 0; f < frames; f++) {
    const [sx, sz] = slopes(n, list, f / frames)
    light.fill(0)
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const p = i + j * n,
          q = ((i + 1) & M) + j * n,
          r = i + ((j + 1) & M) * n,
          s = ((i + 1) & M) + ((j + 1) & M) * n
        for (let y = 0; y < per; y++)
          for (let x = 0; x < per; x++) {
            const a = (x + 0.5) / per,
              b = (y + 0.5) / per,
              w0 = (1 - a) * (1 - b),
              w1 = a * (1 - b),
              w2 = (1 - a) * b,
              w3 = a * b
            const X = i + a + reach * (sx[p] * w0 + sx[q] * w1 + sx[r] * w2 + sx[s] * w3),
              Z = j + b + reach * (sz[p] * w0 + sz[q] * w1 + sz[r] * w2 + sz[s] * w3),
              I = Math.floor(X),
              J = Math.floor(Z),
              g = X - I,
              h = Z - J
            light[(I & M) + (J & M) * n] += (1 - g) * (1 - h)
            light[((I + 1) & M) + (J & M) * n] += g * (1 - h)
            light[(I & M) + ((J + 1) & M) * n] += (1 - g) * h
            light[((I + 1) & M) + ((J + 1) & M) * n] += g * h
          }
      }
    // Equal light in every moment, however tightly the folds are gathered.
    let sum = 0
    for (let i = 0; i < n * n; i++) sum += light[i] = 1 - Math.exp((-0.62 * light[i]) / (per * per))
    const gain = (255 * 0.335 * n * n) / sum
    for (let i = 0, o = f * n * n; i < n * n; i++) data[o + i] = Math.min(255, gain * light[i])
  }
  const t = new T.Data3DTexture(data, n, n, frames)
  t.format = T.RedFormat
  t.wrapS = t.wrapT = t.wrapR = T.RepeatWrapping
  t.magFilter = T.LinearFilter
  t.minFilter = T.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.unpackAlignment = 1
  t.needsUpdate = true
  return t
}
