import { K, H, blend, mix, line, bend } from './courtyard-kit.mjs'
import { W } from './courtyard-props.mjs'
import { MID, WX, RIDGE, EAVE, slate, seal, board } from './house-plan.mjs'

// ---- roofs ---------------------------------------------------------------
// One slope in its own frame: d runs down towards local +z. `span` limits
// the timber below, `to(u)` where the underlay may go. Only the sheet that
// ends at `cast` throws a shadow, so the light under the eave stays calm.
function slope(
  b,
  {
    at,
    turn,
    u0,
    u1,
    cols,
    y,
    first = true,
    last = true,
    skip = null,
    wall,
    span = [u0, u1],
    eave = EAVE,
    to = () => eave,
    heavy = 4.2,
    offset = 1.6,
    flat = 0,
    cast = eave
  }
) {
  b.within(at[0], 0, at[1], turn, () => {
    const under = q => line(span[0], span[1], 2.4, q)
    b.barrels({ x0: u0, x1: u1, cols, d0: 0.35, d1: eave, y, palette: slate, first, last, skip })
    const nu = Math.ceil((u1 - u0) / 2.4)
    if (cast)
      b.as(K.plain, () => {
        for (const [k, s, most] of [
          [0.13, 1, eave],
          [0.3, -1, cast]
        ])
          b.sheet(
            nu,
            8,
            (i, j) => {
              const u = mix(u0, u1, i / nu),
                d = (Math.min(most, to(u)) * j) / 8
              return [u, y(u, d) - k, d, 0x33403f, 0.7]
            },
            { toward: [0, s, 0] }
          )
      })
    b.quiet(() => {
      const n = Math.ceil((span[1] - span[0]) / 2.4)
      b.as(K.wood, () => {
        b.sheet(
          n,
          4,
          (i, j) => {
            const u = mix(span[0], span[1], i / n),
              d = mix(wall - 0.3, eave - 0.2, j / 4)
            return [u, y(u, d) - 0.69, d, board, 0.92, u, d]
          },
          { toward: [0, -1, 0] }
        )
        // Eave board, then small round rafters, then the heavy tails below. The
        // board sits behind the leaning end tiles, never through them.
        b.band(
          W.warm,
          under(u => y(u, eave) - 0.14),
          0.56,
          0.16,
          { z: eave - 0.32 }
        )
        for (let u = span[0] + 0.6; u < span[1] - 0.2; u += 1.4) {
          const a = [u, y(u, wall) - 0.88, wall],
            e = [u, y(u, eave - 0.35) - 0.88, eave - 0.35]
          b.rod(blend(W.pale, W.warm, b.r()), a, e, 0.23, 0.21, {
            seg: 9,
            caps: 2,
            end: { kind: K.grain, color: 0xe0b67c }
          })
        }
        // The yard side carries level beam ends with a purlin across them.
        if (flat) {
          b.rod(W.warm, [span[0], flat + 0.94, eave - 1.25], [span[1], flat + 0.94, eave - 1.25], 0.4, 0.4, {
            seg: 12
          })
          for (let u = span[0] + offset; u < Math.min(span[1], WX - 0.8); u += heavy) {
            const c = blend(W.beam, W.warm, 0.35 + 0.45 * b.r()),
              l = eave - 0.55 - (wall - 0.2)
            b.box(c, u, flat, wall - 0.2 + l / 2, 1.12, 1.1, l, { b: 0.15 })
            b.box(blend(W.pale, W.warm, 0.3), u, flat, eave - 0.52, 0.82, 0.8, 0.12, { b: 0.05 })
          }
        } else
          for (let u = span[0] + offset; u < span[1] - 0.7; u += heavy) {
            const e0 = wall - 0.2,
              e1 = eave - 1.15,
              a = y(u, e0) - 1.52,
              e = y(u, e1) - 1.52,
              l = Math.hypot(e1 - e0, a - e)
            b.box(blend(W.beam, W.warm, 0.3 + 0.5 * b.r()), u, (a + e) / 2, (e0 + e1) / 2, 0.98, 1.02, l, {
              b: 0.13,
              r: [Math.atan2(a - e, e1 - e0), 0, 0]
            })
            b.box(blend(W.pale, W.warm, 0.35), u, e - 0.02, e1 + 0.03, 0.72, 0.76, 0.1, {
              b: 0.05,
              r: [Math.atan2(a - e, e1 - e0), 0, 0]
            })
          }
      })
    })
  })
}
// Barge boards along a gable edge; pts follow the roof line.
function verge(b, at, turn, y, u0, u1, { purlins = [], deep = 2 } = {}) {
  b.within(at[0], 0, at[1], turn, () => {
    const p = k => line(u0, u1, 1.2, u => y(u) - k)
    b.as(K.cement, () => b.band(seal, p(-0.02), 0.34, 0.4, { z: -0.36, back: true }))
    b.as(K.wood, () => {
      b.band(W.warm, p(0.32), 0.36, 0.62, { z: -0.42, back: true })
      b.band(W.beam, p(0.68), 1.18, 0.34, { z: -0.3, back: true })
      b.band(W.dark, p(1.8), 0.16, 0.4, { z: -0.3, back: true })
      const n = Math.ceil((u1 - u0) / 1.6)
      b.sheet(
        n,
        1,
        (i, j) => {
          const u = mix(u0, u1, i / n)
          return [u, y(u) - 0.6, -0.2 - deep * j, board, 0.86, u, j * deep]
        },
        { toward: [0, -1, 0] }
      )
      for (const u of purlins)
        b.rod(W.warm, [u, y(u) - 1.28, -deep - 0.4], [u, y(u) - 1.28, 0.22], 0.46, 0.46, {
          seg: 12,
          end: { kind: K.grain, color: 0xdcae74 }
        })
    })
  })
}
// Bedded ridge: two thin tile courses under heavy half-round caps, and a
// turned end that lifts a little.
function ridge(b, a, e, y, axis, { start = true, end = true } = {}) {
  const len = e - a,
    dir = Math.sign(len),
    pt = u => (axis === 'x' ? [u, 0, MID] : [RIDGE, 0, u]),
    yy = u => (axis === 'x' ? y(u, MID) : y(RIDGE, u))
  const turns = axis === 'x' ? [0, Math.PI] : [H, -H],
    lo = Math.min(a, e),
    hi = Math.max(a, e)
  for (const t of turns) {
    const s = axis === 'x' ? (t ? -1 : 1) : t > 0 ? -1 : 1,
      base = axis === 'x' ? [0, MID] : [RIDGE, 0]
    b.within(base[0], 0, base[1], t, () => {
      const p = k => line(s > 0 ? lo : -hi, s > 0 ? hi : -lo, 2.2, u => yy(s * u) + k)
      b.as(K.cement, () => b.band(0xbdb9a8, p(0.86), 1.1, 0.62))
      b.as(K.tile, () => {
        b.seed = 1.4
        b.band(slate[1], p(1.1), 0.22, 0.92)
        b.band(slate[3], p(1.34), 0.2, 0.78)
        b.seed = 0
      })
    })
  }
  const n = Math.round(Math.abs(len) / 2.75),
    st = len / n
  b.as(K.stone, () => {
    for (let i = 0; i < n; i++) {
      const u = a + i * st,
        v = u + st,
        p = pt(u),
        q = pt(v),
        c = blend(0x7f8f93, b.pick([0x96a09c, 0x6d8089, 0x8a9288]), 0.7),
        f = 0.9 + 0.2 * b.r()
      p[1] = yy(u) + 1.42
      q[1] = yy(v) + 1.42
      b.rod(c, p, q, 0.72, 0.76, { seg: 14, caps: 3, f })
      const m = k => p.map((g, j) => mix(g, q[j], k))
      b.rod(c, m(0.9), m(1.01), 0.86, 0.86, { seg: 14, f: f * 1.12 })
    }
    for (const [on, u, s] of [
      [start, a, -dir],
      [end, e, dir]
    ])
      if (on) {
        const p = pt(u),
          o = axis === 'x' ? [s, 0, 0] : [0, 0, s],
          c = 0x8b989a,
          Y = yy(u) + 1.45,
          g = (k, h) => [p[0] + o[0] * k, Y + h, p[2] + o[2] * k]
        b.tube(c, bend([g(-1.3, 0), g(-0.3, 0.04), g(0.5, 0.18), g(1.0, 0.36)]), 0.8, {
          seg: 16,
          taper: 0.95
        })
        // The round boss everybody sees from the yard.
        b.within(...g(1.12, 0.26), axis === 'x' ? [0, s * H, 0] : [0, s > 0 ? 0 : Math.PI, 0], () =>
          b.within(0, 0, 0, [H, 0, 0], () =>
            b.lathe(
              0x98a3a2,
              0,
              0,
              0,
              [
                [0, -0.42],
                [0.94, -0.42],
                [0.94, -0.42],
                [1.02, -0.3],
                [1.02, 0],
                [1.02, 0],
                [0.94, 0.12],
                [0.74, 0.12],
                [0.66, 0.0],
                [0.4, 0.02],
                [0.28, 0.16],
                [0, 0.2]
              ],
              { seg: 26, shade: [0.7, 0.8, 0.8, 0.9, 1, 1, 1.2, 1.1, 0.55, 0.75, 1.1, 1.2] }
            )
          )
        )
      }
  })
}
// Half-round tiles close the roof edge above a barge board.
function edgeTiles(b, at, turn, y, u0, u1) {
  b.within(at[0], 0, at[1], turn, () =>
    b.as(K.tile, () => {
      const n = Math.max(2, Math.round(Math.abs(u1 - u0) / 1.7)),
        st = (u1 - u0) / n
      for (let i = 0; i < n; i++) {
        const a = u0 + i * st,
          e = a + st * 1.08,
          lower = y(e) < y(a) ? 1 : 0,
          r = [0.6, 0.66]
        b.seed = 1 + b.r() * 0.98
        b.rod(
          b.pick(slate),
          [a, y(a) + 0.36 + (lower ? 0 : 0.1), -0.18],
          [e, y(e) + 0.36 + (lower ? 0.1 : 0), -0.18],
          lower ? r[0] : r[1],
          lower ? r[1] : r[0],
          { seg: 14, f: 0.95 + 0.25 * b.r() }
        )
      }
      b.seed = 0
    })
  )
}

export { slope, verge, ridge, edgeTiles }
