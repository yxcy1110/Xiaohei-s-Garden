import { resolve } from '#tools/lib/paths.mjs'
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import * as T from '#three/three.module.js'
import { meadow } from '#game/world/biome.mjs'
import { height, water, radial, start, dist, unit as K } from '#game/world/terrain/terrain.mjs'
import { Environment } from '#game/world/environment.mjs'
import { landUniforms } from '#game/world/lighting/landscape-shader.mjs'
import { model } from '#game/world/plants/flora-species.mjs'
import { Weather, windDefault } from '#game/world/systems/weather.mjs'
import { anatomy, feet } from '#game/world/fauna/butterfly-model.mjs'
import * as F from '#game/world/fauna/butterfly-flight.mjs'
import { thickets } from '#game/world/fauna/butterfly-perches.mjs'
const here = resolve('apps/game/world/fauna')
const args = process.argv.slice(2)
const files = ['butterfly.mjs', 'butterfly-model.mjs', 'butterfly-flight.mjs', 'butterfly-perches.mjs']
const N = (v, n = 2) => +v.toFixed(n)

function sources() {
  let bytes = 0
  for (const f of files) {
    const code = fs.readFileSync(path.join(here, f), 'utf8')
    bytes += Buffer.byteLength(code)
    assert.ok(
      !/https?:|fetch\(|TextureLoader|Math\.random|Date\.|performance\.|requestAnimationFrame/.test(code),
      f + ' 含外部资源、随机数或时钟'
    )
    assert.ok(
      [...code.matchAll(/from\s*['"]([^'"]+)['"]/g)].every(m => /^(?:\.\.?\/|#game\/|#three\/)/.test(m[1])),
      f + ' 有非本地导入'
    )
  }
  for (const f of files.slice(2))
    assert.ok(
      !/document|window|three/.test(fs.readFileSync(path.join(here, f), 'utf8')),
      f + ' 应为纯数据模块'
    )
  console.log('四个模块', (bytes / 1024).toFixed(1) + ' KiB，无外部资源、随机数与时钟')
}
function bodies() {
  for (let b = 0; b < 3; b++)
    for (let lod = 0; lod < 2; lod++) {
      const g = anatomy(b, lod),
        n = g.p.length / 3
      let thin = 0,
        flip = 0,
        wide = 0,
        low = 9
      assert.ok([...g.p, ...g.n, ...g.r, ...g.w, ...g.u, ...g.c].every(Number.isFinite), '非法数值')
      assert.ok(
        g.i.every(i => i >= 0 && i < n),
        '索引越界'
      )
      for (let i = 0; i < n; i++) {
        if (g.r[i * 4] === 1) wide = Math.max(wide, g.p[i * 3])
        if (g.r[i * 4] === 4) low = Math.min(low, g.p[i * 3 + 1])
      }
      for (let i = 0; i < g.i.length; i += 3) {
        const [a, c, d] = g.i.slice(i, i + 3),
          side = g.r[a * 4] > 0 && g.r[a * 4] < 3 ? g.r[a * 4 + 1] : 1,
          P = k => [g.p[k * 3] * side, g.p[k * 3 + 1], g.p[k * 3 + 2]],
          [p, q, r] = [P(a), P(c), P(d)]
        const u = q.map((v, k) => v - p[k]),
          v = r.map((x, k) => x - p[k]),
          f = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]],
          l = Math.hypot(...f)
        if (l < 1e-9) {
          thin++
          continue
        }
        if (
          g.r[a * 4] !== 7 &&
          f[0] * g.n[a * 3] * side + f[1] * g.n[a * 3 + 1] + f[2] * g.n[a * 3 + 2] < -0.02 * l
        )
          flip++
      }
      console.log(
        F.breeds[b],
        lod ? '远' : '近',
        '三角形',
        g.triangles,
        '退化',
        thin,
        '反面',
        flip,
        '半翅',
        N(wide + 0.024, 3),
        lod ? '' : '足底 ' + N(low, 3) + ' / ' + -feet
      )
      assert.ok(flip < g.triangles * 0.012, '三角形朝向有误')
      assert.ok(Math.abs(wide + 0.024 - 0.48) < 0.03)
    }
}
// Flowers and shrubs as they are planted today.
function survey() {
  const scene = new T.Scene(),
    env = new Environment(),
    { u } = landUniforms(env)
  const field = meadow(scene, u),
    sockets = field.flowers.flowerSockets
  const beds = field.flowers.flowerHeads.map(([x, y, z, , , , , H], i) => [
    x / K,
    y / K,
    z / K,
    ...sockets[i],
    H,
    i
  ])
  return { field, beds }
}
const heads = new Map()
function headsOf(p) {
  const id = p.k + '/' + p.v
  if (!heads.has(id)) {
    const b = model(p.k, p.v, 1),
      m = new Map()
    for (let i = 0; i < b.h.length; i += 4)
      if (b.h[i + 3] === 1) {
        const h = b.h.slice(i, i + 3),
          n = h.map(q => q.toFixed(5)).join()
        if (!m.has(n)) m.set(n, { h, own: [] })
        m.get(n).own.push(h.map((v, j) => b.p[(i / 4) * 3 + j] - v))
      }
    // Which way the blossom faces, and how high its middle stands above the
    // end of the stem: that is where six feet belong.
    for (const o of m.values()) {
      const c = [0, 1, 2].map(j => o.own.reduce((a, q) => a + q[j], 0)),
        l = Math.hypot(...c),
        axis = c.map(v => v / l)
      let top = 0
      for (const q of o.own) {
        const up = q[0] * axis[0] + q[1] * axis[1] + q[2] * axis[2]
        if (Math.hypot(...q.map((v, j) => v - axis[j] * up)) < (p.k === 9 ? 0.1 : 0.045))
          top = Math.max(top, up)
      }
      o.top = axis.map(v => v * top)
    }
    heads.set(id, [...m.values()])
  }
  return heads.get(id)
}
// What each breed likes to sit on, so that it stands out from the blossom.
const taste = [
  { 0: 0.12, 1: 0.3, 3: -0.1, 9: 0.12 },
  { 0: -0.1, 1: 0.34, 3: 0.16, 9: -0.1 },
  { 0: 0.2, 1: 0.05, 3: 0.1, 9: 0.34 }
]
function table({ field, beds }) {
  const rows = [],
    shrubs = []
  F.homes.forEach(([hx, hz, range], home) => {
    const bush = []
    for (const [a, b, c] of field.solid) {
      const x = a / K,
        z = b / K,
        r = c / K
      if (dist(x - hx, z - hz) < range + 4.6 && r > 0.14) bush.push([home, x, z, r, 9])
    }
    shrubs.push(...bush)
    const list = []
    for (const q of field.flora.plants) {
      if (![0, 1, 3, 9].includes(q.k)) continue
      const p = { ...q, x: q.x / K, z: q.z / K, s: q.s / K }
      if (dist(p.x - hx, p.z - hz) > range * 1.25) continue
      const c = Math.cos(p.yaw),
        s = Math.sin(p.yaw),
        { h, top } = headsOf(p)
          .slice()
          .sort((a, b) => b.h[1] - a.h[1])[0]
      const world = q => [(c * q[0] + s * q[2]) * p.s, q[1] * p.s, (c * q[2] - s * q[0]) * p.s],
        y = h[1] * p.s
      if (y < 0.44 || bush.some(b => dist(p.x - b[1], p.z - b[2]) < b[3] + 0.54)) continue
      list.push({
        v: y + taste[F.homes[home][3]][p.k] - 0.05 * dist(p.x - hx, p.z - hz),
        row: [home, p.x, p.z, ...world(h), p.phase, p.flex, p.gx, p.gz, ...world(top)]
      })
    }
    for (const [x, y, z, ax, ay, az, H, i] of beds) {
      const h = y - height(x, z)
      if (
        dist(x - hx, z - hz) > range * 1.2 ||
        h < 0.47 ||
        h > 4.05 ||
        bush.some(b => dist(x - b[1], z - b[2]) < b[3] + 0.83)
      )
        continue
      list.push({
        v: h + 0.6 - 0.14 * dist(x - hx, z - hz),
        row: [home, x, z, 0, h, 0, i, 0, 0, 0, 0, 0, 0, ax, ay, az, H]
      })
    }
    list.sort((a, b) => b.v - a.v)
    const keep = []
    for (const o of list)
      if (keep.length < 8 && keep.every(q => dist(q.row[1] - o.row[1], q.row[2] - o.row[2]) > 0.74))
        keep.push(o)
    rows.push(...keep.map(o => o.row))
    console.log(
      '家',
      home,
      F.breeds[F.homes[home][3]],
      '落脚花',
      keep.length,
      '(候选',
      list.length + ')',
      '树干',
      bush.length
    )
  })
  const text = list => list.map(r => ' [' + r.map((v, i) => (i ? N(v, 6) : v)).join(',') + ']').join(',\n')
  return `// Generated by tests/render/butterflies.mjs --bake from the flowers planted in biome.mjs.
// flowers: home, x, z, head x,y,z from the root, phase, flex, slope x, slope z,
//          landing x,y,z from the head, optional art-space stem xyz and length
// thickets: home, x, z, radius, height above the lawn (shrubs, 9 = trunk)
export const flowers=[
${text(rows)}
]
export const thickets=[
${text(shrubs)}
]
`
}
const tick = (air, states, cat) => {
  air.update()
  air.update()
  F.advance(states, air, cat, 1 / 60)
}
function flight() {
  const air = new Weather({ ...windDefault, cycle: true }),
    states = F.hatch(),
    one = JSON.stringify(states)
  assert.equal(JSON.stringify(F.hatch()), one, '每次孵化应一致')
  for (const s of states) {
    assert.ok(Object.values(s).every(Number.isFinite), '状态须全为数字')
    assert.ok(s.size >= 0.38 && s.size <= 0.62)
    assert.ok(radial(F.homes[s.home][0], F.homes[s.home][1]) < 0.9, '家在盆景边缘外 ' + s.home)
  }
  for (const s of states) if (s.home !== 0) assert.ok(dist(s.x - start.x, s.z - start.z) > 3)
  // A kitten that rests, strolls and charges through one meadow after another.
  const cat = { x: start.x, y: height(start.x, start.z), z: start.z, speed: 0 }
  let goal = 0,
    rest = 600
  const log = {
      扇动: 0,
      滑翔: 0,
      停花: 0,
      拜访: 0,
      受惊: 0,
      最快: 0,
      最低离地: 9,
      最远离家: 0,
      离猫最近: 9,
      碰枝叶: 0,
      最大步长: 0,
      可玩范围占比: 0
    },
    seen = states.map(() => new Set())
  let corr = [0, 0, 0],
    old = states.map(s => s.vy)
  const ticks = 60 * 60 * 14,
    hits = new Map()
  for (let i = 0; i < ticks; i++) {
    if (rest > 0) {
      rest--
      cat.speed = 0
    } else {
      const [x, z] = F.homes[goal % F.homes.length],
        run = goal % 3 === 1 ? 7.18 : 1.746,
        d = dist(x - cat.x, z - cat.z)
      // Continuous travel at the actual walk / gallop speed, even between remote beds.
      if (d < 1) {
        goal++
        rest = 300 + (goal % 4) * 200
      } else {
        cat.speed = run
        cat.x += (((x - cat.x) / d) * run) / 60
        cat.z += (((z - cat.z) / d) * run) / 60
      }
    }
    cat.y = Math.max(height(cat.x, cat.z), water - 0.4)
    const before = states.map(s => [s.x, s.y, s.z, s.mode])
    tick(air, states, cat)
    states.forEach((s, j) => {
      const [x, y, z, m] = before[j],
        jump = Math.hypot(s.x - x, s.y - y, s.z - z),
        d = dist(s.x - cat.x, s.z - cat.z)
      seen[j].add(s.mode)
      assert.ok(Object.values(s).every(Number.isFinite), '数值失效 ' + j + ' @' + i)
      if (jump > 0.18 && jump > log.最大步长)
        console.log('大步', j, i, m, s.mode, [x, y, z], [s.x, s.y, s.z], s.cover, s.perch)
      log.最大步长 = Math.max(log.最大步长, jump)
      log.可玩范围占比 = Math.max(log.可玩范围占比, radial(s.x, s.z))
      log.最快 = Math.max(log.最快, Math.hypot(s.vx, s.vz))
      log.最远离家 = Math.max(log.最远离家, dist(s.x - F.homes[j][0], s.z - F.homes[j][1]) - F.homes[j][2])
      if (m !== 4 && s.mode === 4) log.受惊++
      if (s.mode === 3) log.停花++
      else {
        if (s.mode === 1) log.拜访++
        s.power > 0.35 ? log.扇动++ : log.滑翔++
        log.最低离地 = Math.min(log.最低离地, s.y - F.ground(s.x, s.z))
        if (s.mode < 2) {
          const a = (s.vy - old[j]) * 60,
            p = Math.max(0, Math.sin(s.beat)) * s.power
          corr[0] += a * p
          corr[1] += a * a
          corr[2] += p * p
        }
        for (const [, a, b, r] of thickets)
          if (dist(s.x - a, s.z - b) < r && s.y - F.ground(a, b) < 4) {
            log.碰枝叶++
            hits.set(j, (hits.get(j) || 0) + 1)
            break
          }
      }
      if (s.visible > 0.5)
        log.离猫最近 = Math.min(log.离猫最近, Math.hypot(d / 1.36, (s.y - cat.y - 1.3) / 1.62))
      old[j] = s.vy
    })
  }
  const air60 = log.扇动 + log.滑翔,
    all = ticks * states.length
  console.log(
    '14 分钟 天气轮转',
    Object.fromEntries(
      Object.entries(log).map(([k, v]) => [
        k,
        ['扇动', '滑翔'].includes(k)
          ? N((v / air60) * 100, 0) + '%'
          : ['停花', '拜访'].includes(k)
            ? N((v / all) * 100, 1) + '%'
            : N(v)
      ])
    ),
    '下拍与上升相关',
    N(corr[0] / Math.sqrt(corr[1] * corr[2])),
    '碰',
    [...hits].join(' ')
  )
  assert.ok(log.可玩范围占比 < 0.97, '飞出盆沿')
  assert.ok(log.最大步长 < 0.24, '有瞬移 ' + log.最大步长)
  assert.ok(log.最低离地 > 0.1, '贴地或入土')
  assert.ok(log.离猫最近 > 0.97, '进入猫身')
  assert.ok(log.碰枝叶 / air60 < 0.004, '穿枝叶过多')
  assert.ok(corr[0] / Math.sqrt(corr[1] * corr[2]) > 0.45, '升力没有跟随翅膀')
  assert.ok(log.滑翔 / air60 > 0.12 && log.滑翔 / air60 < 0.6, '滑翔比例')
  assert.ok(log.受惊 > 10)
  assert.ok(log.最远离家 < 6.5)
  console.log('用到的状态', seen.map(s => [...s].sort().join('')).join(' '))
}
function replay() {
  const run = (air, states, n, from = 0) => {
    for (let i = from; i < n; i++) {
      const t = i / 60
      tick(air, states, {
        x: start.x + Math.sin(t * 0.3) * 4,
        y: 0.2,
        z: start.z + Math.cos(t * 0.23) * 3,
        speed: 1.2 + 1.2 * Math.sin(t * 0.7)
      })
    }
    return states
  }
  const a = new Weather({ ...windDefault, cycle: true }),
    s = run(a, F.hatch(), 2400),
    save = s.map(o => ({ ...o })),
    sky = a.save()
  const end = JSON.stringify(run(a, s, 5400, 2400)),
    b = new Weather()
  b.restore(sky)
  assert.equal(
    JSON.stringify(run(b, JSON.parse(JSON.stringify(save)), 5400, 2400)),
    end,
    '存档续飞应逐位一致'
  )
  console.log('存档续飞 50 秒逐位一致，单只状态', Object.keys(save[0]).length, '个数字')
}
function seasons() {
  const cat = { x: start.x, y: height(start.x, start.z), z: start.z, speed: 0 },
    result = {}
  for (const preset of ['山雨', '初雪']) {
    const air = new Weather(),
      s = F.hatch()
    for (let i = 0; i < 900; i++) tick(air, s, cat)
    air.change({ preset })
    let calm = 0,
      hidden = 0
    for (let i = 1; i <= 1800; i++) {
      tick(air, s, cat)
      if (!calm && s.every(o => o.mode === 3 && o.open < 0.12 && o.rest > 0.95)) calm = i / 60
      if (!hidden && s.every(o => o.visible < 0.02)) hidden = i / 60
    }
    const low = Math.max(...s.map(o => o.y - F.ground(o.x, o.z)))
    air.change({ preset: '晴夏' })
    let back = 0
    for (let i = 1; i <= 2400 && !back; i++) {
      tick(air, s, cat)
      if (s.every(o => o.visible > 0.97 && !o.cover)) back = i / 60
    }
    result[preset] = { 全部收翅: N(calm), 全部隐去: N(hidden), 最高离地: N(low), 放晴后复出: N(back) }
    if (preset === '山雨') {
      assert.ok(calm > 0 && calm < 16, '雨中应收翅避雨 ' + calm)
      assert.equal(hidden, 0)
      assert.ok(low < 0.4)
    } else assert.ok(hidden > 0 && hidden < 8, '雪中应隐去')
    assert.ok(back > 0, '放晴应复出')
  }
  const air = new Weather({ ...windDefault, preset: '初雪' }),
    s = F.hatch()
  tick(air, s, cat)
  assert.ok(
    s.every(o => o.visible === 0),
    '雪天开场不应出现'
  )
  console.log(result)
}

function sprint(air, states, still) {
  const sky = air.save(),
    out = []
  for (const speed of [0.86, 1.746, 2.94, 4.08, 5.5, 6.84, 7.3]) {
    const w = new Weather(),
      s = structuredClone(states),
      cat = { ...still, speed }
    w.restore(sky)
    let min = 9,
      maxStep = 0,
      when
    for (let i = 0; i < 1500; i++) {
      const b = s[0],
        x = b.x - cat.x,
        z = b.z - cat.z,
        d = dist(x, z) || 1
      const r = Math.min(d, speed / 60)
      cat.x += (x / d) * r
      cat.z += (z / d) * r
      cat.y = height(cat.x, cat.z)
      const { x: bx, y: by, z: bz } = b
      tick(w, s, cat)
      const bd = Math.hypot(dist(b.x - cat.x, b.z - cat.z) / 1.36, (b.y - cat.y - 1.3) / 1.62)
      if (bd < min) {
        min = bd
        when = [i, cat.x, cat.z, cat.y, b.x, b.z, b.y, b.mode, b.visible]
      }
      maxStep = Math.max(maxStep, Math.hypot(b.x - bx, b.y - by, b.z - bz))
    }
    out.push({ speed, min, maxStep, when: when.map(q => +q.toFixed(2)).join(' ') })
  }
  console.log(
    '七档追逐',
    '最近猫身比例',
    N(Math.min(...out.map(r => r.min))),
    '最大步长',
    N(Math.max(...out.map(r => r.maxStep)))
  )
  for (const r of out) assert.ok(r.min > 1 && r.maxStep < 0.16, JSON.stringify(r))
}
function opening() {
  const air = new Weather(),
    s = F.hatch(),
    y = height(start.x, start.z),
    cat = { x: start.x, y, z: start.z, speed: 0 },
    yaw = -0.835,
    cam = [start.x + 11.72 * Math.sin(yaw), start.z + 11.72 * Math.cos(yaw)]
  let gaze = 0,
    wide = 0,
    close = 9,
    n = 720
  for (let i = 0; i < n; i++) {
    tick(air, s, cat)
    const b = s[0],
      x = b.x - cat.x,
      z = b.z - cat.z,
      r = dist(x, z),
      f = x * Math.sin(start.yaw) + z * Math.cos(start.yaw)
    close = Math.min(close, r)
    if (r < 5.37 && f > r * 0.55) gaze++
    const dx = cam[0] - b.x,
      dz = cam[1] - b.z,
      depth = dx * Math.sin(yaw) + dz * Math.cos(yaw)
    const u = (-dx * Math.cos(yaw) + dz * Math.sin(yaw)) / (depth * 0.374),
      v = (b.y - y - 1.72) / (depth * 0.374)
    if (Math.abs(u) < 1.4 && Math.abs(v) < 0.96) wide++
  }
  console.log(
    '开场 12 秒',
    '在猫视线弧内',
    N((gaze / n) * 100, 0) + '%',
    '在画面内',
    N((wide / n) * 100, 0) + '%',
    '离猫',
    N(close)
  )
  assert.ok(gaze / n > 0.6 && wide / n > 0.95)
  // Five quiet minutes, then a walk straight at the nearest butterfly.
  let near = 0,
    visits = 0,
    crowd = 0
  const m = 18000,
    was = s.map(b => b.mode)
  for (let i = 0; i < m; i++) {
    tick(air, s, cat)
    const k = s.filter(b => dist(b.x - cat.x, b.z - cat.z) < 5.37).length
    if (k) near++
    crowd = Math.max(crowd, k)
    s.forEach((b, j) => {
      if (b.mode === 1 && was[j] !== 1) visits++
      was[j] = b.mode
    })
  }
  sprint(air, s, cat)
  // Overhead is fine, inside the kitten is not: measure against its body.
  let least = 9,
    body = 9,
    over = 0
  for (let i = 0; i < 3600; i++) {
    const b = s[0],
      x = b.x - cat.x,
      z = b.z - cat.z,
      d = dist(x, z) || 1
    cat.speed = 1.746
    cat.x += ((x / d) * 1.746) / 60
    cat.z += ((z / d) * 1.746) / 60
    cat.y = height(cat.x, cat.z)
    tick(air, s, cat)
    const flat = dist(b.x - cat.x, b.z - cat.z)
    if (flat < least) {
      least = flat
      over = b.y - cat.y
    }
    body = Math.min(body, Math.hypot(flat / 1.36, (b.y - cat.y - 1.3) / 1.62))
  }
  console.log(
    '小猫静坐 5 分钟',
    '身边有蝶',
    N((near / m) * 100, 0) + '%',
    '来访',
    visits,
    '同时最多',
    crowd,
    '追一分钟',
    { 水平最近: N(least), 当时离脚底: N(over), 猫身比例: N(body) }
  )
  assert.ok(visits >= 4 && crowd <= 3)
  assert.ok(body > 0.97 && (least > 1.2 || over > 2.75), '被追上时进入猫身')
}
function cost() {
  const air = new Weather(),
    s = F.hatch()
  const t = process.hrtime.bigint()
  for (let i = 0; i < 6000; i++) tick(air, s, { x: 0, y: 0, z: 0, speed: 1 })
  return Number(process.hrtime.bigint() - t) / 6e9
}

const garden = survey(),
  code = table(garden)
const target = path.join(here, 'butterfly-perches.mjs')
if (args.includes('--bake')) {
  fs.writeFileSync(target, code)
  console.log('落点已写回')
} else {
  assert.equal(fs.readFileSync(target, 'utf8').replaceAll('\r', ''), code)
  sources()
  bodies()
  opening()
  seasons()
  replay()
  flight()
  console.log('每步 ms', cost())
}
