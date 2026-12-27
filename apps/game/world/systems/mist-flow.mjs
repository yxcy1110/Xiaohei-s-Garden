// The arithmetic of mist-field.mjs, where nearly all of its time goes. In fog,
// rain, snow and at night the trail soon fills the window: 15 000 cells, each
// of them in motion, thirty times a second.
//
// The results are defined by the plain loops one would write down: operations
// in that order, rounded to single precision wherever a layer is stored. Takes
// and bookmarks rely on the very same bits. What differs is how the numbers are
// brought together:
//  - A cell of one colour only reads cells of the other. A row may therefore be
//    relaxed for the n-th time as soon as its neighbours have had n-1 turns, and
//    all sweeps run down the window in one wave of some twenty rows.
//  - The wind brings air from three rows away at most. A few rows copied before
//    they are written over are enough, no second set of layers is needed.
//  - Those rows lie flat, without wrapping, and hold the rounded values in
//    double precision: converted once, not on each of their dozen uses.
export const cells = 128,
  pitch = 0.16
const N = cells,
  M = N - 1,
  dt = 1 / 30,
  turns = 20, // ten sweeps, two colours each
  over = 1.62,
  grad = 0.5 / pitch,
  width = 0.5 * pitch,
  step = dt / pitch,
  farthest = 2.5
const f32 = Math.fround
// Shared by all fields: nothing in here outlives a call.
const late = 32, // rows in the wave: the turns, and one on either side
  P = new Float64Array(late * N),
  S = new Float64Array(late * N),
  near = 8, // rows of air, more than the wind can cross
  line = 5 * N,
  F = new Float64Array(near * line),
  lines = [0, 1, 2].map(() => new Float64Array(line)),
  reach = new Int32Array(4)
// Exactly min(255, round(80 * hypot(u, v))). A plain root is only off in the
// last few bits, which can matter right at a half and nowhere else. There the
// slow function has the say.
export function tint(u, v) {
  const r = 80 * Math.sqrt(u * u + v * v) + 0.5
  if (r > 255.5) return 255
  const whole = r | 0,
    part = r - whole
  return part > 1e-9 && part < 1 - 1e-9 ? whole : Math.round(80 * Math.hypot(u, v))
}
// Math.ceil(-0.3) is -0, which no integer can be. One such corner is enough to
// have the engine count cells and work out addresses in floating point from
// then on, at three times the price.
const corner = new Int32Array(4)
function whole(box) {
  corner.set(box)
  return corner
}
const rowOf = j => N * (j & (late - 1))
function press(p, j, i0, i1, ox) {
  const row = N * (j & M)
  for (let i = i0, q = rowOf(j) + i0 - ox; i <= i1; i++, q++) P[q] = p[row + (i & M)]
}
function diverge(u, v, j, i0, i1, ox) {
  const row = N * (j & M),
    up = N * ((j - 1) & M),
    down = N * ((j + 1) & M)
  for (let i = i0, q = rowOf(j) + i0 - ox; i <= i1; i++, q++) {
    const c = i & M
    S[q] = f32(width * (u[row + ((i + 1) & M)] - u[row + ((i - 1) & M)] + v[down + c] - v[up + c]))
  }
}
function relax(row, up, down, c, last) {
  for (; c <= last; c += 2) {
    const q = row + c,
      old = P[q]
    P[q] = f32(old + over * (0.25 * (P[q - 1] + P[q + 1] + P[up + c] + P[down + c] - S[q]) - old))
  }
}
function steer(u, v, p, j, i0, i1, ox) {
  const row = N * (j & M),
    here = rowOf(j),
    up = rowOf(j - 1),
    down = rowOf(j + 1)
  for (let i = i0, c = i0 - ox; i <= i1; i++, c++) {
    const k = row + (i & M)
    u[k] -= grad * (P[here + c + 1] - P[here + c - 1])
    v[k] -= grad * (P[down + c] - P[up + c])
    p[k] = P[here + c]
  }
}
// Removes the divergence: air parts around a body and closes behind it.
export function settle({ u, v, p, cu }, box) {
  const [i0, i1, j0, j1] = whole(box),
    ox = (cu - N / 2) | 0
  press(p, j0 - 1, i0 - 1, i1 + 1, ox)
  press(p, j0, i0 - 1, i1 + 1, ox)
  for (let wave = j0; wave <= j1 + turns; wave++) {
    if (wave <= j1) {
      press(p, wave + 1, i0 - 1, i1 + 1, ox)
      diverge(u, v, wave, i0, i1, ox)
    }
    const last = Math.min(turns - 1, wave - j0)
    for (let t = Math.max(0, wave - j1); t <= last; t++) {
      const j = wave - t
      relax(rowOf(j), rowOf(j - 1), rowOf(j + 1), i0 - ox + ((i0 + j + t) & 1), i1 - ox)
    }
    // This row and both its neighbours have had all their turns.
    if (wave - turns >= j0) steer(u, v, p, wave - turns, i0, i1, ox)
  }
}
function load({ gap, u, v, sx, sz }, j, i0, i1, ox) {
  const row = N * (j & M)
  for (let i = i0, q = line * (j & (near - 1)) + 5 * (i0 - ox); i <= i1; i++, q += 5) {
    const k = row + (i & M)
    F[q] = gap[k]
    F[q + 1] = u[k]
    F[q + 2] = v[k]
    F[q + 3] = sx[k]
    F[q + 4] = sz[k]
  }
}
// One row of what the wind brings: where did this air come from?
function trace(to, i0, i1, j, ox, wx, wz) {
  const row = line * (j & (near - 1))
  for (let i = i0, o = 5 * (i0 - ox); i <= i1; i++, o += 5) {
    let dx = (F[row + o + 1] + wx) * step,
      dz = (F[row + o + 2] + wz) * step
    if (dx > farthest) dx = farthest
    else if (dx < -farthest) dx = -farthest
    if (dz > farthest) dz = farthest
    else if (dz < -farthest) dz = -farthest
    const x = i - dx,
      y = j - dz,
      x0 = Math.floor(x),
      y0 = Math.floor(y),
      s = x - x0,
      t = y - y0,
      s1 = 1 - s,
      t1 = 1 - t
    const left = 5 * (x0 - ox),
      a = line * (y0 & (near - 1)) + left,
      c = a + 5,
      d = line * ((y0 + 1) & (near - 1)) + left,
      e = d + 5
    to[o] = f32((F[a] * s1 + F[c] * s) * t1 + (F[d] * s1 + F[e] * s) * t)
    to[o + 1] = f32((F[a + 1] * s1 + F[c + 1] * s) * t1 + (F[d + 1] * s1 + F[e + 1] * s) * t)
    to[o + 2] = f32((F[a + 2] * s1 + F[c + 2] * s) * t1 + (F[d + 2] * s1 + F[e + 2] * s) * t)
    to[o + 3] = f32((F[a + 3] * s1 + F[c + 3] * s) * t1 + (F[d + 3] * s1 + F[e + 3] * s) * t)
    to[o + 4] = f32((F[a + 4] * s1 + F[c + 4] * s) * t1 + (F[d + 4] * s1 + F[e + 4] * s) * t)
  }
}
// Fog creeps back from the sides and settles; the stir dies down first.
const fill = Math.exp(-dt / 6.6),
  calm = Math.exp(-dt / 1.25),
  rest = Math.exp(-dt / 4.4),
  soft = 0.045
function finish({ gap, u, v, sx, sz, p, paint }, up, here, down, i0, i1, j, ox, inner) {
  const row = N * (j & M)
  for (let i = i0, o = 5 * (i0 - ox); i <= i1; i++, o += 5) {
    const k = row + (i & M),
      t = 4 * k,
      g = here[o]
    const around = inner && i > i0 && i < i1 ? here[o - 5] + here[o + 5] + up[o] + down[o] - 4 * g : -g
    const G = f32((g + soft * around) * fill),
      U = f32(here[o + 1] * calm),
      V = f32(here[o + 2] * calm),
      X = f32((here[o + 3] + U * dt) * rest),
      Z = f32((here[o + 4] + V * dt) * rest)
    if (Math.abs(G) < 0.004 && Math.abs(U) + Math.abs(V) < 0.012 && Math.abs(X) + Math.abs(Z) < 0.01) {
      gap[k] = u[k] = v[k] = sx[k] = sz[k] = p[k] = 0
      paint[t] = paint[t + 1] = paint[t + 2] = 128
      paint[t + 3] = 0
      continue
    }
    gap[k] = G
    u[k] = U
    v[k] = V
    sx[k] = X
    sz[k] = Z
    if (i < reach[0]) reach[0] = i
    if (i > reach[1]) reach[1] = i
    if (j < reach[2]) reach[2] = j
    reach[3] = j
    // Cutting off after adding a half is Math.round() for all that is not clipped.
    paint[t] = (128 + 110 * G + 0.5) | 0
    paint[t + 1] = (128 + 50 * X + 0.5) | 0
    paint[t + 2] = (128 + 50 * Z + 0.5) | 0
    paint[t + 3] = tint(U, V)
  }
}
// Moves all layers with the wind and draws them. The box keeps three cells away
// from the edge of the window, so a row is read without wrapping. Returns the
// box of the cells still disturbed, or null.
export function carry(field, box, wx, wz) {
  const [i0, i1, j0, j1] = whole(box),
    ox = (field.cu - N / 2) | 0
  for (let j = j0 - 3; j < j0 + 3; j++) load(field, j, i0 - 3, i1 + 3, ox)
  reach[0] = reach[2] = 1 << 30
  reach[1] = reach[3] = -(1 << 30)
  let [up, here, down] = lines
  for (let j = j0; j <= j1 + 1; j++) {
    if (j <= j1) {
      load(field, j + 3, i0 - 3, i1 + 3, ox)
      trace(down, i0, i1, j, ox, wx, wz)
    }
    if (j > j0) finish(field, up, here, down, i0, i1, j - 1, ox, j - 1 > j0 && j <= j1)
    const free = up
    up = here
    here = down
    down = free
  }
  return reach[0] <= reach[1] ? [...reach] : null
}
