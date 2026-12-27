import { K, tau, blend, mix } from './courtyard-kit.mjs'
import * as P from './courtyard-props.mjs'
import { W } from './courtyard-props.mjs'
import { ground, stone } from './house-plan.mjs'

// ---- walls ---------------------------------------------------------------
const plinth = (b, a, e, y0 = 0.2, rows = 5, z = 0) => b.blocks(stone, a, e, y0, 6.45, z, { rows })
function frameWindow(
  b,
  [x0, y0, x1, y1, d],
  { bars = 0, seed = 1.7, glass = false, cols = 2, surround = 0.72 } = {}
) {
  const w = x1 - x0,
    h = y1 - y0,
    cx = (x0 + x1) / 2,
    cy = (y0 + y1) / 2,
    t = surround
  b.as(K.wood, () => {
    for (const e of [-1, 1]) {
      b.box(W.beam, cx + e * (w / 2 + t * 0.2), cy, 0.06, t, h + t * 1.2, 0.72, { b: 0.1, foot: 0.92 })
      b.box(e > 0 ? W.warm : W.beam, cx, cy + e * (h / 2 + t * 0.2), 0.12, w + t * 2.1, t, 0.84, { b: 0.11 })
    }
  })
  const back = (z, uv = [0, 0, 1, 1]) => {
    const old = b.seed
    b.seed = seed
    b.as(K.glass, () =>
      b.quad(0xffffff, [x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], {
        uv: [
          [uv[0], uv[1]],
          [uv[2], uv[1]],
          [uv[2], uv[3]],
          [uv[0], uv[3]]
        ]
      })
    )
    b.seed = old
  }
  back(-d + 0.02)
  if (bars)
    b.as(K.wood, () => {
      for (let i = 0; i < bars; i++) {
        const x = x0 + (w * (i + 0.7)) / (bars + 0.4)
        b.box(blend(W.warm, W.beam, b.r()), x, cy, -0.2 + (b.r() - 0.5) * 0.04, 0.5, h, 0.5, {
          b: 0.08,
          r: [0, (b.r() - 0.5) * 0.1, 0],
          f: 0.9 + 0.2 * b.r()
        })
      }
      b.box(W.beam, cx, cy + h * 0.02, -0.42, w, 0.34, 0.2, { b: 0.05, f: 0.8 })
    })
  if (glass)
    b.as(K.wood, () => {
      const iw = (w - t * 0.6) / cols
      for (let i = 0; i < cols; i++)
        b.within(x0 + t * 0.3 + iw * i, y0 + t * 0.3, -0.34 + (i % 2 ? 0.1 : 0), 0, () => {
          const hh = h - t * 0.6,
            q = 0.42
          for (const e of [0, 1]) {
            b.box(W.warm, q / 2 + e * (iw - q), hh / 2, 0, q, hh, 0.3, { b: 0.06 })
            b.box(W.warm, iw / 2, q / 2 + e * (hh - q), 0, iw - q * 2 + 0.03, q, 0.28, { b: 0.06 })
          }
          b.box(W.warm, iw / 2, hh * 0.5, 0, 0.2, hh - q * 2, 0.18, { b: 0.04 })
          b.box(W.warm, iw / 2, hh * 0.62, 0, iw - q * 2, 0.2, 0.18, { b: 0.04 })
        })
    })
}
function shutter(b, w, h) {
  b.as(K.wood, () => {
    const n = 3
    for (let i = 0; i < n; i++)
      b.box(blend(W.warm, W.pale, 0.15 + 0.5 * b.r()), (w * (i + 0.5)) / n, h / 2, 0, w / n - 0.05, h, 0.26, {
        b: 0.05,
        f: 0.94 + 0.14 * b.r()
      })
    for (const y of [0.17, 0.83]) b.box(W.beam, w / 2, h * y, 0.2, w - 0.12, 0.62, 0.2, { b: 0.06 })
    b.box(W.beam, w / 2, h / 2, 0.19, 0.52, h * 0.92, 0.18, {
      b: 0.05,
      r: [0, 0, Math.atan2(w * 0.72, h * 0.66)]
    })
  })
  b.as(K.metal, () => {
    for (const y of [0.17, 0.83]) b.box(0x4a4642, 0.34, h * y, 0.33, 0.6, 0.2, 0.06, { b: 0.02 })
  })
}

function eaveBeam(b, a, e, z, caps = 0) {
  b.as(K.wood, () => {
    b.box(W.beam, (a + e) / 2, 21.0, z, e - a, 1.72, 1.25, { b: 0.16 })
    b.rod(W.warm, [a - 0.3, 22.42, z], [e, 22.42, z], 0.56, 0.56, {
      seg: 14,
      caps,
      end: { kind: K.grain, color: 0xdcae74 }
    })
    b.box(W.warm, (a + e) / 2, 20.0, z, e - a - 0.2, 0.32, 0.7, { b: 0.07 })
  })
}
function column(b, x, z, y1, r = 0.98, { drum = 2.0 } = {}) {
  b.as(K.stone, () => {
    b.box(stone[0], x, ground - 0.1, z, drum * 2.05, 0.8, drum * 2.05, { b: 0.16, foot: 0.6 })
    b.lathe(
      stone[3],
      x,
      ground + 0.25,
      z,
      [
        [drum * 0.72, 0],
        [drum * 0.9, 0.12],
        [drum * 1.0, 0.62],
        [drum * 1.0, 1.1],
        [drum * 0.9, 1.62],
        [drum * 0.72, 1.8],
        [drum * 0.7, 1.8],
        [drum * 0.66, 1.98],
        [0, 1.98]
      ],
      { seg: 26, shade: [0.55, 0.72, 0.98, 1.08, 1.1, 1.02, 0.7, 1.05, 1] }
    )
    for (const [h, n] of [
      [0.42, 18],
      [1.42, 18]
    ])
      for (let i = 0; i < n; i++) {
        const a = (i / n) * tau
        b.ball(
          stone[1],
          x + Math.sin(a) * drum * 0.965,
          ground + 0.25 + h,
          z + Math.cos(a) * drum * 0.965,
          0.12,
          0.12,
          0.12,
          {
            seg: 6
          }
        )
      }
  })
  b.as(K.wood, () =>
    b.tube(
      W.post,
      [
        [x, ground + 2.15, z],
        [x + 0.03, ground + 7, z],
        [x - 0.02, ground + 13, z + 0.02],
        [x, y1, z]
      ],
      r,
      { seg: 18, taper: 0.9 }
    )
  )
}

function sill(b, w) {
  const cx = (w[0] + w[2]) / 2
  b.as(K.stone, () => {
    b.box(stone[3], cx, w[1] - 0.86, 0.95, w[2] - w[0] + 3.0, 0.82, 2.7, { b: 0.15, foot: 0.8 })
    for (const e of [-1, 1])
      b.box(stone[0], cx + e * 4.6, w[1] - 1.66, 0.6, 1.2, 0.9, 1.5, { b: 0.14, foot: 0.75 })
  })
  P.potted(b, 43.2, w[1] - 0.45, 1.05, 1.15, { n: 54, size: 1.15, tall: 1.9 })
  P.potted(b, 46.7, w[1] - 0.45, 1.0, 1.05, { c: 0xa95a35, n: 50, size: 1.0, tall: 1.7, flower: 0xf3a3a0 })
  P.potted(b, 49.9, w[1] - 0.45, 1.05, 1.0, { c: 0xc0764a, n: 50, size: 1.1, tall: 1.8 })
}
// Split-bamboo blind hung from the eave, its foot propped out a little.
function blind(b, a, e, top, z) {
  const len = 8.9,
    n = 34,
    flex = b.flex,
    old = b.seed
  b.as(K.wood, () => {
    b.rod(W.warm, [a - 0.4, top, z], [e + 0.4, top, z], 0.22, 0.22, { seg: 9 })
  })
  const at = t => [top - len * t * (0.985 - 0.02 * t), z + 0.2 + 1.55 * t * t]
  b.as(K.slat, () => {
    for (let i = 0; i < n; i++) {
      const t = (i + 0.6) / n,
        [y, q] = at(t),
        j = (b.r() - 0.5) * 0.14
      b.seed = b.r()
      b.flex = 0.12 * t
      b.within((a + e) / 2 + j, y, q, [-0.1 - 0.24 * t, 0, (b.r() - 0.5) * 0.004], () =>
        b.box(b.pick([0xd9ab5f, 0xcb9a4e, 0xe3b96e, 0xc08c44]), 0, 0, 0, e - a, 0.225, 0.1, {
          b: 0.04,
          f: 0.88 + 0.24 * b.r()
        })
      )
    }
  })
  b.seed = old
  b.as(K.wood, () => {
    for (const u of [0.1, 0.5, 0.9]) {
      const x = mix(a, e, u)
      b.flex = 0.1
      b.tube(
        0x7a4a26,
        [0, 0.2, 0.4, 0.6, 0.8, 1].map(t => {
          const [y, q] = at(t)
          return [x, y, q + 0.09]
        }),
        0.06,
        { seg: 5 }
      )
    }
    const [y, q] = at(1)
    b.flex = 0.12
    b.rod(W.warm, [a - 0.15, y - 0.12, q], [e + 0.15, y - 0.12, q], 0.21, 0.21, { seg: 9 })
    b.flex = 0
    for (const x of [a + 0.5, e - 0.5])
      b.rod(W.cane, [x, y - 0.1, q], [x, y - 1.3, 0.32], 0.1, 0.1, { seg: 6 })
  })
  b.flex = flex
}

export { plinth, frameWindow, shutter, eaveBeam, column, sill, blind }
