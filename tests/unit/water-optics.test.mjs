import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '#three/three.module.js'
import { bank } from '#game/world/terrain/land.mjs'
import { facetSlope, slopeLoss, skyGap, rippleTexels, opticsGLSL } from '#game/world/water/water-optics.mjs'
import { causticVolume, causticSize, causticFrames } from '#game/world/water/water-caustics.mjs'
import { weatherUniforms, Weather } from '#game/world/systems/weather.mjs'
import { waters } from '#game/world/water/water.mjs'
import { equalArray } from '#tests/support/equal-array.mjs'

const unit = v => {
  const l = Math.hypot(...v)
  return v.map(a => a / l)
}
const day = unit([42, 41, 18])

test('所需坡度确实把光线送进镜头', () => {
  for (const bearing of [0, 0.9, 2.1, 3.7, 5.2]) {
    const view = unit([Math.sin(bearing), 0.45, Math.cos(bearing)]),
      [x, z] = facetSlope(view, day),
      n = unit([-x, 1, -z]),
      d = 2 * view.reduce((s, v, i) => s + v * n[i], 0),
      out = view.map((v, i) => d * n[i] - v)
    out.forEach((v, i) => assert.ok(Math.abs(v - day[i]) < 1e-9))
  }
})

test('高光随绕镜移动，背光侧自然消失', () => {
  // 固定镜头距离绕一圈，找出水面上坡度需求最小的一点。
  const brightest = bearing => {
    const eye = [40 * Math.sin(bearing), 20, 40 * Math.cos(bearing)]
    let best = [Infinity]
    for (let x = -60; x <= 60; x += 2)
      for (let z = -60; z <= 60; z += 2) {
        const slope = Math.hypot(...facetSlope(unit([eye[0] - x, eye[1], eye[2] - z]), day))
        if (slope < best[0]) best = [slope, x, z]
      }
    return best
  }
  const sunward = Math.atan2(-day[0], -day[2])
  const a = brightest(sunward),
    b = brightest(sunward + Math.PI / 2)
  assert.ok(a[0] < 0.06 && b[0] < 0.06)
  assert.ok(Math.hypot(a[1] - b[1], a[2] - b[2]) > 35, '绕四分之一圈应移动一大段')
  // 同一水面点从向阳侧看几乎是镜面，从背阳侧看要倾斜四十度以上。
  const at = s => Math.hypot(...facetSlope(unit([s * -day[0], 0.6, s * -day[2]]), day))
  assert.ok(at(1) < 0.12 && at(-1) > 0.8)
})

test('全景机位的天光倒影落在桥洞口', () => {
  const eye = [-103, 70, 93],
    p = [-6.7, -0.28, 4.1]
  const slope = facetSlope(unit(eye.map((v, i) => v - p[i])), unit(skyGap.map((v, i) => v - p[i])))
  assert.ok(Math.hypot(...slope) < 0.06)
})

test('像素变大时损失的坡度方差与真实贴图相符', () => {
  bank(0, 0)
  const v = () => ({ value: new T.Vector3() }),
    W = waters(new T.Scene(), { focusAt: v(), overlook: { value: 0 } }),
    { ripples, caustics } = W.sheet.material.uniforms,
    n = rippleTexels,
    data = ripples.value.image.data
  assert.equal(ripples.value.image.width, n)
  assert.ok(caustics.value.isData3DTexture)
  let field = Float32Array.from({ length: n * n * 2 }, (_, i) => data[4 * (i >> 1) + (i & 1)] - 128),
    size = n
  const power = f => f.reduce((s, v) => s + v * v, 0) / f.length,
    whole = power(field)
  for (let level = 0; level <= 7; level++) {
    const lost = 1 - power(field) / whole
    assert.ok(Math.abs(lost - slopeLoss(1, 2 ** level / n)) < 0.13, level + ' 级 ' + lost.toFixed(3))
    const half = size / 2,
      next = new Float32Array(half * half * 2)
    for (let j = 0; j < half; j++)
      for (let i = 0; i < half; i++)
        for (let c = 0; c < 2; c++)
          next[2 * (i + j * half) + c] =
            (field[2 * (2 * i + 2 * j * size) + c] +
              field[2 * (2 * i + 1 + 2 * j * size) + c] +
              field[2 * (2 * i + (2 * j + 1) * size) + c] +
              field[2 * (2 * i + 1 + (2 * j + 1) * size) + c]) /
            4
    field = next
    size = half
  }
})

test('水面共用气候和画质，关倒影不再多画一遍场景', () => {
  const { a, sync } = weatherUniforms(T)
  const w = waters(new T.Scene(), { ...a, focusAt: { value: new T.Vector3() }, overlook: { value: 0 } })
  const air = new Weather()
  air.change({ preset: '初雪' }, true)
  sync(air)
  const u = w.sheet.material.uniforms
  assert.strictEqual(u.climateState, a.climateState)
  assert.equal(u.climateState.value.w, 1)
  assert.match(opticsGLSL, /climateState\.w/)
  u.renderBudget.value.w = 0
  w.update(null, { position: { y: 1 } }, 1)
  assert.equal(w.calls, 0)
  assert.equal(u.reflected.value, 0)
})

test('焦散体首尾相接、逐帧连续且总亮度稳定', () => {
  const n = causticSize,
    { data } = causticVolume().image
  assert.equal(data.length, n * n * causticFrames)
  equalArray(causticVolume().image.data, data, '重复生成应一致')
  const mean = [],
    step = []
  for (let f = 0; f < causticFrames; f++) {
    const g = (f + 1) % causticFrames
    let sum = 0,
      change = 0
    for (let i = 0; i < n * n; i++) {
      sum += data[f * n * n + i]
      change += Math.abs(data[f * n * n + i] - data[g * n * n + i])
    }
    mean.push(sum / n / n)
    step.push(change / n / n)
  }
  assert.ok(Math.max(...mean) - Math.min(...mean) < 6)
  const typical = [...step].sort((a, b) => a - b)[causticFrames >> 1]
  assert.ok(typical > 3, '网纹应当在动')
  assert.ok(step.at(-1) < typical * 1.35, '循环接缝不应跳变')
})
