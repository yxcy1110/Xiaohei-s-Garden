import { BIND_FORMAT, DISPLAY_VERTICES } from '#core/formats.mjs'
import { kernelOf } from './kernel.mjs'
export function subdivide(K, controls, out) {
  // Pages that show the kitten have a kernel. It returns the same bits.
  const kernel = out instanceof Float32Array ? kernelOf(K) : null
  if (kernel) return kernel.subdivide(controls, out)
  const { renderOffsets: off, renderColumns: col, renderWeights: w } = K
  for (let r = 0; r < off.length - 1; r++) {
    let x = 0,
      y = 0,
      z = 0
    for (let j = off[r]; j < off[r + 1]; j++) {
      const c = 3 * col[j],
        k = w[j]
      x += controls[c] * k
      y += controls[c + 1] * k
      z += controls[c + 2] * k
    }
    out[3 * r] = x
    out[3 * r + 1] = y
    out[3 * r + 2] = z
  }
  return out
}
export function displacement(K, delta, base, out) {
  for (let c = 0; c < K.controls.length; c++) {
    const ids = K.bindIds[c],
      w = K.bindW[c],
      i = 3 * c
    let x = base[i],
      y = base[i + 1],
      z = base[i + 2]
    for (let j = 0; j < ids.length; j++) {
      const k = ids[j] * 3
      x += delta[k] * w[j]
      y += delta[k + 1] * w[j]
      z += delta[k + 2] * w[j]
    }
    out[i] = x
    out[i + 1] = y
    out[i + 2] = z
  }
  return out
}
export function error3(a, b, shift = [0, 0, 0]) {
  let max = 0
  for (let i = 0; i < a.length; i += 3)
    max = Math.max(
      max,
      Math.hypot(a[i] - b[i] - shift[0], a[i + 1] - b[i + 1] - shift[1], a[i + 2] - b[i + 2] - shift[2])
    )
  return max
}
export function six(x, a, b, c, d) {
  const ux = x[b] - x[a],
    uy = x[b + 1] - x[a + 1],
    uz = x[b + 2] - x[a + 2],
    vx = x[c] - x[a],
    vy = x[c + 1] - x[a + 1],
    vz = x[c + 2] - x[a + 2],
    wx = x[d] - x[a],
    wy = x[d + 1] - x[a + 1],
    wz = x[d + 2] - x[a + 2]
  return ux * (vy * wz - vz * wy) + uy * (vz * wx - vx * wz) + uz * (vx * wy - vy * wx)
}
export function verify(K, rest, skeleton) {
  if (
    !K ||
    K.schema !== BIND_FORMAT ||
    K.bones.length !== 17 ||
    K.nodes.length !== 905 ||
    K.tets.length !== 3804 ||
    K.controls.length !== 4395 ||
    rest.length !== DISPLAY_VERTICES * 3 ||
    K.renderOffsets.length !== DISPLAY_VERTICES + 1 ||
    K.renderOffsets[DISPLAY_VERTICES] !== 215355 ||
    K.bindW.some((w, i) => w.length !== 24 || K.bindIds[i].length !== 24) ||
    !K.bindW.some(row => row.some(x => x < 0))
  )
    throw Error('模型或绑定版本不匹配')
  if (
    skeleton &&
    K.bones.some(
      ({ name }, i) => skeleton.bones[i].name !== name.replaceAll('.', '') && skeleton.bones[i].name !== name
    )
  )
    throw Error('关节次序不符')
  const c = Float64Array.from(K.controls.flat()),
    n = Float64Array.from(K.nodes.flat())
  const out = subdivide(K, c, new Float64Array(rest.length)),
    restError = error3(out, rest)
  const v = K.tets.map(([a, b, c, d]) => six(n, 3 * a, 3 * b, 3 * c, 3 * d) / 6)
  const shift = [0.131, -0.263, 0.417],
    d = Float64Array.from(n, (_, i) => shift[i % 3])
  displacement(K, d, c, c)
  const translationError = error3(subdivide(K, c, out), rest, shift)
  if (!(restError < 1e-5 && translationError < 1e-5 && Math.min(...v) > 0))
    throw Error('静止重建、平移或四面体方向校验失败')
  return { restError, translationError, minVolume: Math.min(...v), volume: v.reduce((a, b) => a + b, 0) }
}
