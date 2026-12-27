// The order in which a painted eye closes. A lash that faded in over what was
// left of the pupil drew a second line across the eye. Evaluate the scalar
// functions of the real shader source, there is no copy of the curves here.
import test from 'node:test'
import assert from 'node:assert/strict'
import { eyelidShader } from '#character/render/eyelid.mjs'
import { faceShader } from '#character/render/face.mjs'
import { blinkKinds, lidState, startBlink, stepLids } from '#game/character/lids.mjs'
import { looks } from '#animation/expressions.mjs'
import { DT as dt } from '#core/time.mjs'

const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
const builtins = {
  clamp,
  min: Math.min,
  max: Math.max,
  abs: Math.abs,
  mix: (a, b, t) => a + (b - a) * t,
  smoothstep(a, b, x) {
    const t = clamp((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)
  }
}
// Functions with only float parameters, matched to their closing brace. They
// share the arithmetic of JavaScript once `float` is gone. Vectors are skipped.
function scalars(source) {
  const text = source.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, ''),
    list = []
  for (const head of text.matchAll(/\bfloat\s+(\w+)\s*\(([^)]*)\)\s*\{/g)) {
    const params = head[2].split(',').map(s => s.trim().split(/\s+/))
    if (params.some(([type, name, more]) => type !== 'float' || !name || more)) continue
    const start = head.index + head[0].length
    let end = start
    for (let depth = 1; depth; end++) {
      assert.ok(end < text.length, '括号不成对 ' + head[1])
      depth += { '{': 1, '}': -1 }[text[end]] ?? 0
    }
    list.push({ name: head[1], args: params.map(p => p[1]), body: text.slice(start, end - 1) })
  }
  return list
}
// The source is our own module. Still accept nothing but arithmetic on known
// names, so a later change of the shader fails here by name and not by result.
function evaluate(list) {
  const known = new Set([...Object.keys(builtins), ...list.map(f => f.name)])
  const code = list.map(({ name, args, body }) => {
    const locals = [...body.matchAll(/\bfloat\s+(\w+)\s*=/g)].map(m => m[1])
    const names = new Set([...known, ...args, ...locals, 'float', 'return'])
    for (const [word] of body.matchAll(/(?<![\w.])[A-Za-z_]\w*/g))
      assert.ok(names.has(word), name + ' 用到未支持的 ' + word)
    assert.match(body, /^[\w\s.,;()=+\-*/]*$/, name + ' 用到未支持的语法')
    return `function ${name}(${args}){${body.replace(/\bfloat\s+(?=\w+\s*=)/g, 'let ')}}`
  })
  const all = `'use strict'\n${code.join('\n')}\nreturn {${list.map(f => f.name)}}`
  return new Function(...Object.keys(builtins), all)(...Object.values(builtins))
}
const lids = evaluate(scalars(eyelidShader))

// Half the height of the open white and half the width of the lash, in units
// of the rest material.
const half = b => 0.6 * lids.lidHeight(b)
const lash = 0.012 + 0.005 * 0.96
const levels = Array.from({ length: 1001 }, (_, i) => i / 1000)
const gone = b => lids.irisInset(b) >= 1

test('读到的是着色器里的真实函数', () => {
  for (const name of [
    'lidHeight',
    'lidDome',
    'irisInset',
    'tipsDrawn',
    'lashDrawn',
    'whiteTurned',
    'lensOpen'
  ])
    assert.equal(typeof lids[name], 'function', name)
  // Half-way between .02 and .69 the iris has gained half of its .98.
  assert.ok(Math.abs(lids.irisHeight(0.355) - 1.49) < 1e-9)
  // Spacing, nesting and comments don't matter. Unknown names are refused.
  const f = evaluate(
    scalars(`// float no(float a){return 9.;}
 float  twice( float a ) { float b = a*2. ; return b; }
 vec2 pair(vec2 p){return p;}
 float size(vec2 p){return p.x;}
 float four(float a,float b){return twice(twice(a))+0.*b;}`)
  )
  assert.deepEqual(Object.keys(f), ['twice', 'four'])
  assert.equal(f.four(1.5, 1), 6)
  for (const body of ['return fwidth(a);', 'return a>0.?a:0.;', 'return p.x;'])
    assert.throws(() => evaluate(scalars(`float bad(float a){${body}}`)), /未支持/)
})

test('完全睁开与完全闭上的造型不受中间态影响', () => {
  assert.equal(lids.lidHeight(0), 1)
  assert.equal(lids.irisSunk(0), 0)
  assert.equal(lids.lashDrawn(0), 0)
  assert.equal(lids.whiteTurned(0), 0)
  assert.equal(lids.lensOpen(0), 1)
  assert.ok(Math.abs(lids.irisInset(0) - (0.121 - 1.2)) < 1e-12)
  assert.equal(lids.lashDrawn(1), 1)
  assert.equal(lids.lensOpen(1), 0)
  assert.ok(Math.abs(lids.lidHeight(1) - 0.012) < 1e-12)
  for (const arc of [-1, -0.38, 0, 0.53, 1])
    for (const u of [-1.1, 0, 0.9]) for (const b of [0, 1]) assert.ok(lids.lidDome(u, arc, b) === 0)
  for (const x of [0, 0.5, 1.3]) assert.equal(lids.tipsDrawn(x, 0.05, 0), 0)
})

test('先收瞳孔，再收眼白，最后只剩闭眼线', () => {
  const pupil = levels.find(gone)
  assert.ok(pupil > 0.85 && pupil < 0.92, '瞳孔收尽 ' + pupil)
  for (const b of levels) {
    // A pupil is only ever seen inside a white that covers the whole lash.
    if (!gone(b)) assert.ok(half(b) > 1.5 * lash, '瞳孔还在时眼白已盖不住闭眼线 ' + b)
    // The white may lose opacity only where the finished lash hides it.
    if (lids.lensOpen(b) < 1) {
      assert.ok(gone(b) && half(b) < 1.05 * lash, '仍看得见的眼白变透明 ' + b)
      assert.equal(lids.lashDrawn(b), 1, '闭眼线未到位 ' + b)
    }
  }
})

test('闭眼线画在眼白和瞳孔下面', () => {
  const at = text => {
    const i = faceShader.indexOf(text)
    assert.ok(i > 0 && faceShader.indexOf(text, i + 1) < 0, text)
    return i
  }
  assert.ok(at('face=mix(face,stroke,') < at('face=mix(face,mix(sclera,ink,'))
})

test('闭合过程单调而且没有跳变', () => {
  for (let i = 1; i < levels.length; i++) {
    const [a, b] = [levels[i - 1], levels[i]]
    const drop = lids.lidHeight(a) - lids.lidHeight(b)
    assert.ok(drop > 0 && drop < 0.004, '眼高 ' + b)
    for (const [name, most] of [
      ['irisInset', 0.014],
      ['lashDrawn', 0.012],
      ['whiteTurned', 0.016]
    ]) {
      const rise = lids[name](b) - lids[name](a)
      assert.ok(rise >= 0 && rise < most, name + ' ' + b)
    }
  }
})

test('各种快慢的眨眼都不停在又亮又空的眼白上', () => {
  for (const kind of blinkKinds) {
    const s = lidState()
    startBlink(s, kind)
    let run = 0,
      longest = 0
    while (s.kind) {
      const b = stepLids(s, dt)
      const empty = gone(b) && half(b) > 1.25 * lash
      longest = Math.max(longest, (run = empty ? run + 1 : 0))
      if (gone(b)) assert.ok(half(b) < 2.1 * lash, kind + ' 空眼白过厚 ' + b)
    }
    // Two ticks are a single frame at 60 Hz.
    assert.ok(longest <= 2, kind + ' 停留 ' + longest)
  }
})

test('半闭时上眼睑成拱，向下弯的睡眼不会中途翻转', () => {
  const [middle, tip] = [0, 1]
  for (const b of [0.4, 0.6, 0.8]) {
    assert.ok(lids.lidDome(middle, 0, b) > 0 && lids.lidDome(tip, 0, b) < 0)
    assert.equal(lids.lidDome(middle, looks.睡着['eyes.arc'] / 100, b), 0)
  }
})
