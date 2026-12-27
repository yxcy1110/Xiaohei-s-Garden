// 水波、草场与晨雾的提速必须逐位等于最直白的写法：录像、书签和回退都靠同样的数。
// 下面的对照就是原先逐格的写法，只供核对，不追求速度。
import assert from 'node:assert/strict'
import test from 'node:test'
import { MistField, mistDrift, mistPitch, mistSize } from '#game/world/systems/mist-field.mjs'
import { tint } from '#game/world/systems/mist-flow.mjs'
import { TurfField, turfPitch, turfSize, turfSpan } from '#game/world/systems/turf-field.mjs'
import { WaveField, wavePitch, waveSize } from '#game/world/systems/wave-field.mjs'
import { airPace } from '#game/world/systems/weather.mjs'
import { K } from '#game/world/terrain/units.mjs'
import {
  blocks,
  clamp,
  deckHeight,
  random,
  sat,
  smooth,
  water,
  waveBed
} from '#game/world/terrain/terrain.mjs'

const bytes = a => Buffer.from(a.buffer, a.byteOffset, a.byteLength)
function same(a, b, keys, where) {
  for (const k of keys) {
    if (bytes(a[k]).equals(bytes(b[k]))) continue
    const i = a[k].findIndex((v, i) => !Object.is(v, b[k][i]))
    assert.fail(`${where}：${k}[${i}] 应为 ${b[k][i]}，得到 ${a[k][i]}`)
  }
}

// ---- 水 ----
class PlainWaves {
  constructor() {
    for (const k of ['h', 'v', 'foam', 'material']) this[k] = new Float32Array(waveSize ** 2)
    this.tex = new Uint8Array(4 * waveSize ** 2)
    this.cx = this.cz = this.live = 0
    this.ready = false
  }
  slot(x, z) {
    return (x & (waveSize - 1)) + waveSize * (z & (waveSize - 1))
  }
  encode(i) {
    const t = this.tex,
      cell = clamp(128 + 715 * this.h[i], 0, 255)
    t[4 * i] = Math.round(cell)
    t[4 * i + 3] = Math.round(128 + 248 * (cell - t[4 * i]))
    t[4 * i + 1] = Math.round(Math.min(255, 255 * this.foam[i]))
    t[4 * i + 2] = Math.round(Math.min(255, 90 * Math.abs(this.v[i])))
  }
  center(x, z) {
    const H = waveSize / 2,
      X = Math.round(x / wavePitch),
      Z = Math.round(z / wavePitch),
      dx = X - this.cx,
      dz = Z - this.cz
    if (this.ready && Math.abs(dx) < 3 && Math.abs(dz) < 3) return
    const stays = d => d >= -H && d < H
    for (let b = -H; b < H; b++)
      for (let a = -H; a < H; a++) {
        if (this.ready && stays(a + dx) && stays(b + dz)) continue
        const i = this.slot(X + a, Z + b),
          u = (X + a) * wavePitch,
          w = (Z + b) * wavePitch
        this.v[i] = this.h[i] = this.foam[i] = 0
        let depth = water - waveBed(u, w)
        if (depth > 0 && blocks(u, w) > water && deckHeight(u, w) === -Infinity) depth = 0
        this.material[i] = depth > 0.004 ? 0.26 + 0.74 * smooth(0, 0.71, depth) : 0
        this.encode(i)
      }
    this.cx = X
    this.cz = Z
    this.ready = true
  }
  impact(x, z, r, vy, froth = 0) {
    const far = waveSize / 2 - 3
    for (let b = Math.ceil((z - r) / wavePitch); b <= (z + r) / wavePitch; b++)
      for (let a = Math.ceil((x - r) / wavePitch); a <= (x + r) / wavePitch; a++) {
        const j = this.slot(a, b)
        if (Math.abs(a - this.cx) > far || Math.abs(b - this.cz) > far || !this.material[j]) continue
        const q = ((a * wavePitch - x) ** 2 + (b * wavePitch - z) ** 2) / (r * r)
        if (q >= 1) continue
        const weight = (1 - q) ** 2
        this.v[j] = clamp(this.v[j] + vy * weight * (1 - 4 * q), -2.43, 2.43)
        this.foam[j] = Math.min(1, this.foam[j] + froth * weight)
        this.live = 188
      }
  }
  advance() {
    if (!this.live) return
    const { h, v, foam, material: m, cx, cz } = this,
      H = waveSize / 2
    for (let b = -H; b < H; b++)
      for (let a = -H; a < H; a++) {
        const i = this.slot(cx + a, cz + b),
          w = h[i]
        if (!m[i]) continue
        let lap = 0
        for (const [x, z] of [
          [-1, 0],
          [1, 0],
          [0, -1],
          [0, 1]
        ]) {
          const j = this.slot(cx + a + x, cz + b + z)
          lap += m[j] ? h[j] - w : 0
        }
        const edge = clamp((Math.max(Math.abs(a), Math.abs(b)) - 51) / 12, 0, 1)
        v[i] = (v[i] + m[i] * 12.61 * lap - 0.069 * w) * (0.957 + 0.019 * m[i] - 0.35 * edge)
        if (edge >= 0.99) v[i] = 0
      }
    this.live--
    this.energy = 0
    for (let i = 0; i < h.length; i++) {
      if (!m[i]) continue
      h[i] = clamp(h[i] + v[i] / 60, -0.151, 0.147)
      if (Math.abs(h[i]) > 0.146) v[i] *= 0.72
      foam[i] = Math.max(0, foam[i] * 0.933 - 0.001 + Math.max(0, h[i] - 0.058) * 0.62)
      if ((Math.abs(h[i]) < 0.000004 && Math.abs(v[i]) < 0.000081) || !this.live) h[i] = v[i] = 0
      if (!this.live) foam[i] = 0
      this.energy += h[i] * h[i] + v[i] * v[i] * 0.0006
      this.encode(i)
    }
  }
}
const waterKeys = ['h', 'v', 'foam', 'material', 'tex']
test('水波只算还在动的格子，与整窗逐格推进逐位相同，直到完全静止', () => {
  const roll = random(41),
    a = new WaveField(),
    b = new PlainWaves()
  // 睡莲池、桥下、石阶、上游，再跳回池里。
  for (const [n, [x, z]] of [
    [-44, 8.3],
    [7.2, 4],
    [-63, -14],
    [-44, 8.3]
  ].entries()) {
    let u = x / K,
      w = z / K
    for (let i = 0; i < 90; i++) {
      u += 0.11 * (roll() - 0.35)
      w += 0.11 * (roll() - 0.5)
      for (const f of [a, b]) f.center(u, w)
      if (i % 7 === 0) {
        // 有的落在窗边，有的强到把水位顶到头。
        const hit = [
          u + 22 * (roll() - 0.5),
          w + 22 * (roll() - 0.5),
          0.3 + roll(),
          6 * (roll() - 0.6),
          roll()
        ]
        for (const f of [a, b]) f.impact(...hit)
      }
      for (const f of [a, b]) f.advance()
      same(a, b, waterKeys, `第 ${n} 处第 ${i} 步`)
      assert.ok(Object.is(a.energy, b.energy) && a.live === b.live)
    }
  }
  // 同一处接连重击，先掀起再压下，直到水位顶到上下两头。
  let top = 0,
    low = 0
  for (let i = 0; i < 40; i++) {
    for (const f of [a, b]) {
      f.impact(b.cx * wavePitch, b.cz * wavePitch, 0.8, i < 16 ? 6 : -6, 0.2)
      f.advance()
    }
    same(a, b, waterKeys, `重击第 ${i} 下`)
    for (const v of b.h) {
      top = Math.max(top, v)
      low = Math.min(low, v)
    }
  }
  assert.deepEqual([top, low], [Math.fround(0.147), Math.fround(-0.151)])
  for (let i = 0; i < 190; i++) for (const f of [a, b]) f.advance()
  same(a, b, waterKeys, '静止后')
  assert.equal(a.energy, 0)
  assert.ok(a.live === 0 && a.h.every(v => v === 0))
})
test('读档后盖上旧贴图，下一步整窗重画；走近时预读水底不留下任何状态', () => {
  const a = new WaveField(),
    x = -44 / K,
    z = 8.3 / K
  a.center(x, z)
  a.impact(x, z, 0.8, -2, 0.5)
  for (let i = 0; i < 20; i++) a.advance()
  const early = a.save()
  const old = a.tex.slice()
  for (let i = 0; i < 60; i++) a.advance()
  const b = new WaveField()
  // 远处的旧水花此刻已不在存档里，只在旧贴图上。
  old.fill(77, 0, 4 * 500)
  b.restore(early)
  b.tex.set(old)
  const c = new WaveField()
  c.restore(early)
  for (const f of [b, c]) f.advance()
  const wet = i => c.material[i >> 2] > 0
  assert.ok(b.tex.every((v, i) => !wet(i) || v === c.tex[i]))
  const d = new WaveField(),
    before = d.save()
  for (let i = 0; i < 90; i++) d.approach(x + i * 0.1, z)
  assert.deepEqual(d.save(), before)
  assert.ok(!d.ready && d.material.every(v => v === 0))
  d.center(x, z)
  const e = new PlainWaves()
  e.center(x, z)
  same(d, e, waterKeys, '预读之后')
})

test('不成数的位置和半径不碰任何格子', () => {
  const a = new WaveField(),
    b = new TurfField()
  a.center(-44 / K, 8.3 / K)
  b.center(0, 0)
  const calm = a.save()
  for (const [x, z, r] of [
    [0, 0, NaN],
    [NaN, 0, 1],
    [0, NaN, 1]
  ]) {
    a.impact(x, z, r, -1, 0.5)
    b.stamp(x, z, r, 1, 0, 0, 1)
  }
  assert.deepEqual(a.save(), calm)
  assert.ok(b.n === 0 && b.cells.every(v => v === 0))
})

// ---- 雾 ----
class PlainMist {
  constructor() {
    for (const k of ['gap', 'u', 'v', 'sx', 'sz', 'p']) this[k] = new Float32Array(mistSize ** 2)
    this.data = new Uint8Array(4 * mistSize ** 2).fill(128)
    for (let t = 3; t < this.data.length; t += 4) this.data[t] = 0
    this.next = [0, 0, 0, 0, 0].map(() => new Float32Array(mistSize ** 2))
    this.spread = new Float32Array(mistSize ** 2)
    this.box = null
  }
  slot(i, j) {
    return (i & (mistSize - 1)) + mistSize * (j & (mistSize - 1))
  }
  encode(k) {
    const a = this.data
    a[4 * k] = clamp(Math.round(128 + 110 * this.gap[k]), 0, 255)
    a[4 * k + 1] = clamp(Math.round(128 + 50 * this.sx[k]), 0, 255)
    a[4 * k + 2] = clamp(Math.round(128 + 50 * this.sz[k]), 0, 255)
    a[4 * k + 3] = clamp(Math.round(80 * Math.hypot(this.u[k], this.v[k])), 0, 255)
  }
  trim(b) {
    const lo = 3 - mistSize / 2,
      hi = mistSize / 2 - 4
    return [Math.max(b[0], lo), Math.min(b[1], hi), Math.max(b[2], lo), Math.min(b[3], hi)]
  }
  stir(x, z, r, vx, vz, share) {
    const h = mistPitch,
      R = r * 2.1,
      b = this.trim(
        [(x - R) / h, (x + R) / h, (z - R) / h, (z + R) / h].map((v, i) =>
          i % 2 ? Math.floor(v) : Math.ceil(v)
        )
      )
    const speed = Math.hypot(vx, vz),
      pace = Math.min(1, speed / 1.7),
      clear = share * (1 - Math.exp(-(0.75 + 8.5 * pace) / 60)),
      drag = share * (1 - Math.exp(-(2 + 22 * pace) / 60)),
      push = 0.12 + 0.62 * speed,
      fx = speed > 0.02 ? vx / speed : 0,
      fz = speed > 0.02 ? vz / speed : 0
    for (let j = b[2]; j <= b[3]; j++)
      for (let i = b[0]; i <= b[1]; i++) {
        const dx = (i * h - x) / r,
          dz = (j * h - z) / r,
          q = Math.hypot(dx, dz)
        if (q > 2.1) continue
        const k = this.slot(i, j),
          core = Math.exp(-1.5 * q * q),
          rim = Math.exp(-(((q - 1.42) / 0.34) ** 2)),
          nx = q > 0.05 ? dx / q : 0,
          nz = q > 0.05 ? dz / q : 0,
          ahead = 0.55 + 0.45 * (nx * fx + nz * fz)
        this.gap[k] += (1 - this.gap[k]) * core * clear
        this.gap[k] = Math.max(-0.75, this.gap[k] - 0.5 * rim * clear * pace * ahead)
        const w = drag * Math.min(1, core + 0.55 * rim)
        this.u[k] += (0.62 * vx * core + nx * push - this.u[k]) * w
        this.v[k] += (0.62 * vz * core + nz * push - this.v[k]) * w
        this.encode(k)
      }
    const o = this.box || b
    this.box = [Math.min(o[0], b[0]), Math.max(o[1], b[1]), Math.min(o[2], b[2]), Math.max(o[3], b[3])]
  }
  advance(air) {
    if (!this.box) return
    const h = mistPitch,
      dt = 1 / 30,
      { gap, u, v, sx, sz, p, next, spread } = this,
      at = this.slot,
      b = this.trim(this.box.map((v, i) => v + (i % 2 ? 3 : -3)))
    const each = f => {
      for (let j = b[2]; j <= b[3]; j++) for (let i = b[0]; i <= b[1]; i++) f(i, j, at(i, j))
    }
    each((i, j, k) => {
      spread[k] = 0.5 * h * (u[at(i + 1, j)] - u[at(i - 1, j)] + v[at(i, j + 1)] - v[at(i, j - 1)])
    })
    for (let turn = 0; turn < 20; turn++)
      each((i, j, k) => {
        if ((i + j + turn) & 1) return
        const goal =
          0.25 * (p[at(i - 1, j)] + p[at(i + 1, j)] + p[at(i, j - 1)] + p[at(i, j + 1)] - spread[k])
        p[k] += 1.62 * (goal - p[k])
      })
    each((i, j, k) => {
      u[k] -= (0.5 / h) * (p[at(i + 1, j)] - p[at(i - 1, j)])
      v[k] -= (0.5 / h) * (p[at(i, j + 1)] - p[at(i, j - 1)])
    })
    const pace = (airPace(air.wind) * mistDrift) / K,
      step = dt / h
    each((i, j, k) => {
      const x = i - clamp((u[k] + air.windX * pace) * step, -2.5, 2.5),
        y = j - clamp((v[k] + air.windZ * pace) * step, -2.5, 2.5),
        i0 = Math.floor(x),
        j0 = Math.floor(y),
        s = x - i0,
        t = y - j0
      for (const [n, f] of [gap, u, v, sx, sz].entries())
        next[n][k] =
          (f[at(i0, j0)] * (1 - s) + f[at(i0 + 1, j0)] * s) * (1 - t) +
          (f[at(i0, j0 + 1)] * (1 - s) + f[at(i0 + 1, j0 + 1)] * s) * t
    })
    const g = next[0],
      left = [Infinity, -Infinity, Infinity, -Infinity]
    each((i, j, k) => {
      const inside = i > b[0] && i < b[1] && j > b[2] && j < b[3]
      const around = inside
        ? g[at(i - 1, j)] + g[at(i + 1, j)] + g[at(i, j - 1)] + g[at(i, j + 1)] - 4 * g[k]
        : -g[k]
      gap[k] = (g[k] + 0.045 * around) * Math.exp(-dt / 6.6)
      u[k] = next[1][k] * Math.exp(-dt / 1.25)
      v[k] = next[2][k] * Math.exp(-dt / 1.25)
      sx[k] = (next[3][k] + u[k] * dt) * Math.exp(-dt / 4.4)
      sz[k] = (next[4][k] + v[k] * dt) * Math.exp(-dt / 4.4)
      if (
        Math.abs(gap[k]) < 0.004 &&
        Math.abs(u[k]) + Math.abs(v[k]) < 0.012 &&
        Math.abs(sx[k]) + Math.abs(sz[k]) < 0.01
      )
        gap[k] = u[k] = v[k] = sx[k] = sz[k] = p[k] = 0
      else {
        left[0] = Math.min(left[0], i)
        left[1] = Math.max(left[1], i)
        left[2] = Math.min(left[2], j)
        left[3] = Math.max(left[3], j)
      }
      this.encode(k)
    })
    this.box = left[0] <= left[1] ? left : null
    if (!this.box) p.fill(0)
  }
}
const fogKeys = ['gap', 'u', 'v', 'sx', 'sz', 'p', 'data']
test('雾的压力与平流逐位等于直白写法，同一步的几处搅动只画一次', () => {
  const a = new MistField(),
    b = new PlainMist(),
    air = { wind: 1.1, windX: 0.8, windZ: -0.6 }
  for (let i = 0; i < 260; i++) {
    // 绕圈冲到窗口边上再回来，两处身体互相重叠，停下后散尽。
    const x = 9 * Math.sin(i * 0.031),
      z = 7 * Math.sin(i * 0.023)
    if (i < 200)
      for (const [dx, r, share] of [
        [0.3, 1.02, 1],
        [-0.4, 0.86, 0.8],
        [0.1, 0.27, 0.6]
      ]) {
        const way = [x + dx, z, r, 5 * Math.cos(i * 0.031), 4 * Math.cos(i * 0.023), share]
        a.stir(...way, true)
        b.stir(...way)
      }
    if (i % 2) {
      a.advance(air)
      b.advance(air)
    } else a.show()
    same(a, b, fogKeys, `第 ${i} 步`)
    assert.deepEqual(a.box, b.box)
  }
  const other = new MistField(),
    kept = a.save()
  other.restore(structuredClone(kept))
  same(other, a, fogKeys, '读档')
  assert.deepEqual(other.save(), kept)
})
test('雾的风速着色与 hypot 取整相同，恰在半格附近也不例外', () => {
  const roll = random(7),
    plain = (u, v) => Math.min(255, Math.round(80 * Math.hypot(u, v)))
  for (let i = 0; i < 40000; i++) {
    const u = Math.fround(4 * (roll() - 0.5)),
      // 一半样本故意凑到 (n + 0.5) / 80 上。
      goal = (Math.floor(roll() * 250) + 0.5) / 80,
      v = i & 1 ? Math.fround(Math.sqrt(Math.max(0, goal * goal - u * u))) : Math.fround(4 * (roll() - 0.5))
    assert.equal(tint(u, v), plain(u, v), `${u} ${v}`)
  }
  for (const [u, v] of [
    [0, 0],
    [0.00625, 0],
    [0.01875, 0],
    [3.1875, 0],
    [3, 4]
  ])
    assert.equal(tint(u, v), plain(u, v))
})

// ---- 草 ----
class PlainTurf {
  constructor() {
    this.cells = new Float32Array(12 * turfSize ** 2)
    this.data = new Uint8Array(4 * turfSize ** 2)
    for (let i = 0; i < turfSize ** 2; i++) this.data[4 * i] = this.data[4 * i + 1] = 128
    this.list = []
  }
  slot(u, v) {
    return (u & (turfSize - 1)) + turfSize * (v & (turfSize - 1))
  }
  stamp(x, z, r, pressure, dx, dz, sole = 0) {
    const f = this.cells
    for (let v = Math.ceil((z - r) / turfPitch); v <= Math.floor((z + r) / turfPitch); v++)
      for (let u = Math.ceil((x - r) / turfPitch); u <= Math.floor((x + r) / turfPitch); u++) {
        const a = (u * turfPitch - x) / r,
          b = (v * turfPitch - z) / r,
          r2 = a * a + b * b,
          j = this.slot(u, v),
          k = 12 * j
        if (r2 >= 1) continue
        if (!this.list.includes(j)) this.list.push(j)
        if (f[k] !== u || f[k + 1] !== v) {
          f.fill(0, k, k + 12)
          f[k] = u
          f[k + 1] = v
        }
        const w = pressure * (1 - r2) ** 1.13
        if (w > f[k + 9]) {
          f[k + 9] = w
          f[k + 10] = w * (2.48 * a + dx)
          f[k + 11] = w * (2.48 * b + dz)
        }
        if (sole) f[k + 8] = Math.max(f[k + 8], sole * smooth(1, 0.26, r2))
      }
  }
  advance(cx, cz, snow = 0) {
    const s = this.cells,
      reach = turfSpan * 0.496
    this.list = this.list.filter(j => {
      const k = 12 * j,
        weight = s[k + 9],
        loading = weight > s[k + 6] - 0.024 && weight > 0.0001,
        f = loading ? 15.14 : 1.31,
        d = loading ? 0.371 : 0.824
      const nearby = Math.abs(s[k] * turfPitch - cx) < reach && Math.abs(s[k + 1] * turfPitch - cz) < reach
      const vx = (s[k + 4] = s[k + 4] * d + (s[k + 10] - s[k + 2]) * f),
        vz = (s[k + 5] = s[k + 5] * d + (s[k + 11] - s[k + 3]) * f),
        vc = (s[k + 7] =
          s[k + 7] * (loading ? 0.341 : 0.701) + (weight - s[k + 6]) * (loading ? 14.6 : 0.786)),
        x = (s[k + 2] += vx / 60),
        z = (s[k + 3] += vz / 60),
        press = (s[k + 6] = Math.max(0, s[k + 6] + vc / 60))
      s[k + 8] = Math.max(0, s[k + 8] - (snow > 0.12 ? 0.00093 : 0.069))
      s[k + 9] = s[k + 10] = s[k + 11] = 0
      const stays =
        nearby &&
        (s[k + 8] > 0.002 ||
          press + Math.abs(x) + Math.abs(z) + 0.051 * (Math.abs(vx) + Math.abs(vz) + Math.abs(vc)) > 0.003)
      if (!stays) s.fill(0, k, k + 12)
      this.data[4 * j] = clamp(Math.round(128 + 117 * s[k + 2]), 0, 255)
      this.data[4 * j + 1] = clamp(Math.round(128 + 117 * s[k + 3]), 0, 255)
      this.data[4 * j + 2] = Math.round(255 * sat(s[k + 6]))
      this.data[4 * j + 3] = Math.round(255 * sat(s[k + 8]))
      return stays
    })
  }
}
test('草和雪痕逐位等于直白写法，重叠的压痕、超界的弯曲与融雪都在内', () => {
  const roll = random(5),
    a = new TurfField(),
    b = new PlainTurf()
  for (let i = 0; i < 240; i++) {
    const x = i * 0.05,
      z = Math.sin(i * 0.07),
      snow = i < 150 ? 1 : 0
    if (i < 170)
      for (const [r, press, sole] of [
        [0.9, 0.7, 0],
        [0.4, 1, 0.9],
        [0.27, 0.3 * roll(), 0]
      ]) {
        const at = [
          x + 0.6 * (roll() - 0.5),
          z + 0.6 * (roll() - 0.5),
          r,
          press,
          1.1 * roll(),
          -0.9 * roll(),
          sole
        ]
        for (const f of [a, b]) f.stamp(...at)
      }
    for (const f of [a, b]) f.advance(x, z, snow)
    same(a, b, ['cells', 'data'], `第 ${i} 步`)
    assert.deepEqual([...a.active.subarray(0, a.n)], b.list)
  }
  assert.ok(a.data.includes(255) || a.data.includes(0), '没有压到头的样本')
})
