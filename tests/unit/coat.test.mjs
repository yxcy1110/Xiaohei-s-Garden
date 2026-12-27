// The looks of the kitten without a graphics card: the table, what the browser
// remembers, the cards, and the curves of the real shader source.
import test from 'node:test'
import assert from 'node:assert/strict'
import { Color } from '#three/three.module.js'
import {
  coats,
  coatNames,
  coatLighting,
  coatShader,
  coatUniforms,
  defaultCoat,
  knownCoat,
  wearCoat
} from '#game/character/coat.mjs'
import { Coat, coatPanel } from '#game/controls/coat-panel.mjs'
import { guide } from '#game/controls/guide.mjs'
import { read, sha256 } from '#tools/lib/paths.mjs'

const avatar = read('apps/game/character/avatar.mjs')
const buddy = read('apps/game/world/fauna/buddy-skin.mjs')
const painted = coatNames.filter(id => !coats[id].plain)
const luminance = hex => {
  const c = new Color(hex)
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b
}
const clamp = (x, a, b) => Math.min(b, Math.max(a, x)),
  mix = (a, b, t) => a + (b - a) * t
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
// From the head of a function to its closing brace.
function body(source, head) {
  const at = source.indexOf(head)
  assert.ok(at >= 0 && source.indexOf(head, at + 1) < 0, head)
  const start = source.indexOf('{', at) + 1
  let end = start
  for (let depth = 1; depth; end++) {
    assert.ok(end < source.length, '括号不成对 ' + head)
    depth += { '{': 1, '}': -1 }[source[end]] ?? 0
  }
  return source.slice(start, end - 1)
}
// Functions of plain floats share their arithmetic with JavaScript. There is no
// copy of the curves in here.
const code = coatShader.replace(/\/\/.*$/gm, ''),
  curves = [...code.matchAll(/\bfloat (\w+)\(((?:float \w+,?)+)\)\{/g)].map(([head, name, args]) => {
    const text = body(code, head.slice(0, -1)).replace(/\bfloat (?=\w+=)/g, 'let ')
    assert.match(text, /^[\w\s.,;()=+\-*/]*$/, name)
    return { name, text: `function ${name}(${args.replaceAll('float ', '')}){${text}}` }
  }),
  gl = new Function(
    'clamp,min,max,mix,smoothstep',
    `'use strict'\n${curves.map(c => c.text).join('\n')}\nreturn {${curves.map(c => c.name)}}`
  )(clamp, Math.min, Math.max, mix, smoothstep)
const range = (a, b, n = 200) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n)

test('有四种画法，默认融景，柔光保留为其中一种', () => {
  assert.deepEqual(coatNames, ['融景', '色块', '彩铅', '柔光'])
  assert.equal(defaultCoat, '融景')
  assert.deepEqual(
    coatNames.filter(id => coats[id].plain),
    ['柔光']
  )
  for (const id of coatNames) {
    const look = coats[id]
    assert.ok(look.note && look.note.length <= 10, id + ' 的说明太长')
    const [shade, flat, light, trace] = ['shade', 'flat', 'light', 'trace'].map(k => luminance(look[k]))
    assert.ok(shade < flat && flat < light && flat < trace, id + ' 的明暗次序')
    // It stays the black kitten. Only edges and lines may take the light tones,
    // and the two steps of the fur stay far below the .153 from which 赛璐璐 in
    // the garden draws ink.
    assert.ok(shade < 0.02 && flat < 0.04, id + ' 不再是黑猫')
  }
  for (const id of ['', 'toString', '__proto__', null, 1, undefined]) assert.equal(knownCoat(id), false)
})

test('三种新画法各有各的做法，不只是换颜色', () => {
  for (const id of painted) {
    for (const key of ['edge', 'mark', 'line', 'rim', 'air']) {
      assert.equal(coats[id][key].length, 4, id + key)
      assert.ok(
        coats[id][key].every(v => Number.isFinite(v) && v >= 0),
        id + key
      )
    }
    const [soft, first, cut, hollow] = coats[id].edge
    assert.ok(soft > 0 && first > 0.4 && first < 0.6 && cut <= 1 && hollow <= 1, id + ' 的边界')
  }
  const { 融景: scene, 色块: flat, 彩铅: pencil } = coats
  assert.ok(scene.edge[0] > 10 * flat.edge[0], '融景的过渡要柔，色块的边要利落')
  assert.ok(scene.air[0] > flat.air[0] && scene.air[1] > flat.air[1], '融景要最听环境光的')
  assert.ok(flat.line[0] > 0 && flat.mark[0] === 0, '色块有轮廓，没有笔触')
  assert.ok(pencil.mark[3] > 0 && !scene.mark[3] && !flat.mark[3], '只有彩铅排线')
  assert.equal(flat.edge[2], 0, '落影不该切碎色块')
  assert.ok(scene.line[2] > 0 && !flat.line[2] && !pencil.line[2], '只有融景铺一层日晒')
  // A lamp may warm the fur, not turn it brown: the fur itself gives back .02.
  for (const id of painted) assert.ok(coats[id].air[3] > 0 && coats[id].air[3] < 0.06, id + ' 灯下不像黑猫')
  assert.equal(scene.line[0], 0, '融景不描边')
})

test('换画法只改数值，不换绑定的对象', () => {
  const uniforms = coatUniforms(),
    kept = Object.entries(uniforms).map(([key, holder]) => [key, holder, holder.value])
  const seen = new Set()
  for (const id of [...coatNames, ...coatNames.toReversed()]) {
    wearCoat(uniforms, id)
    for (const [key, holder, value] of kept) {
      assert.equal(uniforms[key], holder)
      if (key !== 'painted') assert.equal(holder.value, value, key)
    }
    assert.equal(uniforms.painted.value, coats[id].plain ? 0 : 1)
    if (coats[id].plain) continue
    assert.deepEqual(uniforms.coatEdge.value.toArray(), coats[id].edge)
    const c = new Color(coats[id].light)
    assert.deepEqual(uniforms.coatLight.value.toArray(), [c.r, c.g, c.b])
    seen.add(JSON.stringify(kept.map(([, h]) => h.value)))
  }
  assert.equal(seen.size, painted.length)
})

test('着色器里声明的参数与绑定的一一对应', () => {
  const declared = [...code.matchAll(/uniform (int|vec3|vec4) ([\w,]+);/g)].flatMap(([, type, names]) =>
    names.split(',').map(name => [name, type])
  )
  const uniforms = coatUniforms(),
    type = v => (v.isVector4 ? 'vec4' : v.isVector3 ? 'vec3' : 'int')
  assert.deepEqual(
    Object.fromEntries(declared),
    Object.fromEntries(Object.entries(uniforms).map(([key, { value }]) => [key, type(value)]))
  )
  for (const [name] of declared) assert.ok((coatLighting + avatar).split(name).length > 2, name + ' 没有用到')
  // GLSL ES has no silent step from whole numbers to floats.
  const numbers = [...code.matchAll(/(?<![\w.])\d+(?![\w.])/g)].filter(m => {
    const line = code.slice(code.lastIndexOf('\n', m.index) + 1, code.indexOf('\n', m.index))
    return !line.trim().startsWith('#') && !line.includes('hemisphereLights[' + m[0] + ']')
  })
  assert.deepEqual(
    numbers.map(m => m[0]),
    []
  )
})

test('仍是一份材质、一次绘制，分支里不求导也不取贴图', () => {
  assert.equal(avatar.match(/new THREE\.ShaderMaterial\(/g).length, 1)
  assert.equal(avatar.match(/new THREE\.Mesh\(/g).length, 1)
  assert.doesNotMatch(code, /texture|discard/)
  const costly = /dFdx|dFdy|fwidth|texture/
  assert.match(body(code, 'vec4 coatGauge('), costly)
  assert.match(body(code, 'vec3 coatPace('), costly)
  const inside = [
    'vec3 paintedCoat(',
    'vec2 coatHatch(',
    'vec2 coatLane(',
    'float coatGrain(',
    'vec3 coatLay('
  ]
  for (const head of inside) assert.doesNotMatch(body(code, head), costly, head)
  const main = body(coatLighting, 'vec3 shadeCoat(')
  const choice = main.indexOf('if(painted==1)')
  for (const name of ['coatGauge(', 'coatPace('])
    assert.ok(main.includes(name) && choice > main.indexOf(name), name)
  assert.doesNotMatch(main.slice(choice), costly)
  assert.ok(coatLighting.indexOf('uniform vec4 weather') < coatLighting.indexOf(coatShader))
  for (const [source, face] of [
    [avatar, 'faceColor('],
    [buddy, 'pupilInk(']
  ]) {
    assert.ok(source.includes('${coatLighting}'))
    const frag = source.slice(source.lastIndexOf('void main(){'))
    assert.ok(frag.includes(face) && frag.indexOf(face) < frag.indexOf('shadeCoat('))
  }
  assert.equal(buddy.match(/new T\.Mesh\(/g).length, 1)
  assert.equal(buddy.match(/= shaded\(/g).length, 1)
})

test('原来的柔光没有被顺手改动', () => {
  // Taken from the material before the other looks came in. To change the old
  // look on purpose, compare it in the page first and then renew this line.
  const old = body(coatLighting, 'vec3 softCoat(').replace(/\s+/g, '')
  assert.equal(sha256(old).slice(0, 16), 'dfe5bba4d3ef4d60')
})

test('读到的是着色器里的真实曲线', () => {
  assert.deepEqual(
    curves.map(c => c.name),
    [
      'coatSunny',
      'coatValue',
      'coatDim',
      'coatStep',
      'coatWidth',
      'coatContour',
      'coatCalm',
      'coatStroke',
      'coatInk',
      'coatShare'
    ]
  )
})

test('受光越多越亮，影子和背光面都暗下来', () => {
  const at = (facing, more = {}) => {
    const { high = 0.5, open = 1, seen = 1, sunny = 1, hollow = 0 } = more
    return gl.coatValue(facing, high, open, seen, sunny, hollow)
  }
  for (const more of [{}, { seen: 0.4 }, { sunny: 0.5 }, { open: 0.6, hollow: 0.6 }]) {
    const row = range(-1, 1).map(f => at(f, more))
    assert.ok(
      row.every((v, i) => !i || v >= row[i - 1] - 1e-12),
      JSON.stringify(more)
    )
  }
  for (const id of painted) {
    const [soft, first, cut, hollow] = coats[id].edge
    // The shadow reaches the step only as far as the look lets it, as in main().
    const lit = more =>
      gl.coatStep(first, soft, at(more.facing, { hollow, ...more, seen: mix(1, more.seen ?? 1, cut) }))
    const dim = seen => gl.coatDim(seen, cut, 1)
    assert.ok(lit({ facing: 1 }) > 0.99 && dim(1) === 1, id + ' 正对太阳要亮')
    assert.ok(lit({ facing: 1, seen: 0 }) * dim(0) < 0.81, id + ' 影子里没有暗下来')
    assert.ok(cut ? lit({ facing: 1, seen: 0 }) < 0.35 : dim(0) < 0.81, id + ' 的影子')
    assert.ok(lit({ facing: -0.2 }) < 0.25, id + ' 背光面不该是亮面')
    // Under cloud the sky decides: the back is lit, the belly is not.
    assert.ok(lit({ facing: 0, sunny: 0, high: 1 }) > 0.9, id + ' 阴天的背')
    assert.ok(lit({ facing: 0, sunny: 0, high: 0.12 }) < 0.1, id + ' 阴天的肚子')
    // A crisp step must not pick up the ragged border of the shadow map.
    if (soft < 0.05) assert.equal(cut, 0, id + ' 会露出阴影锯齿')
    assert.equal(gl.coatDim(0, cut, 0), 1, id + ' 阴天没有落影')
  }
  assert.equal(gl.coatSunny(0), 0)
  assert.equal(gl.coatSunny(1), 1)
})

test('圈出额头、眼周和脸颊，头顶、身子和背面不算', () => {
  // On the front only, in rig units of the rest pose.
  for (const y of [1.1, 1.58, 2]) assert.equal(gl.coatCalm(y, 0.7), 1)
  // The painted eye reaches up to 2.29 and back to .36 at its outer corner. A
  // lit edge inside that shows up as a second lid in render/eyes.
  assert.equal(gl.coatCalm(2.29, 0.5), 1)
  assert.equal(gl.coatCalm(1.58, 0.36), 1)
  for (const [y, z] of [
    [0.6, 0.7],
    [2.6, 0.6],
    [2.45, 0],
    [1.58, 0],
    [1.58, -0.8]
  ])
    assert.equal(gl.coatCalm(y, z), 0)
})

test('轮廓近处够细，远处自己收走，身体内侧不描线', () => {
  for (const id of painted.filter(id => coats[id].line[0])) {
    const wide = pitch => gl.coatWidth(coats[id].line[0], pitch)
    // Rig units per pixel: a close-up, the usual view, the whole garden.
    const [close, usual, far] = [0.002, 0.008, 0.12].map(wide)
    assert.ok(close > usual && usual > 1.5 && far < 0.3, [id, close, usual, far].join())
    const line = (away, w, facing = 0.1) => gl.coatContour(away, w, facing)
    assert.ok(line(0, close) > 0.99 && line(4.2, close) < 0.01, id + ' 最宽三像素多')
    assert.ok(line(0, far) < 0.35, id + ' 远处的线还很重')
    for (const w of [close, usual, far]) {
      const row = range(0, 6).map(away => line(away, w))
      assert.ok(row.every((v, i) => v >= 0 && v <= 1 && (!i || v <= row[i - 1] + 1e-12)))
      assert.equal(line(0, w, 0.6), 0, id + ' 正对镜头的面也描了线')
    }
  }
  assert.equal(gl.coatContour(0, gl.coatWidth(0, 0.004), 0), 0, '融景不该有轮廓')
})

test('铅笔线越受光越长越宽，彼此总留着缝', () => {
  for (const [press, tooth] of [
    [0, 0.5],
    [0.5, 0.2],
    [1, 0.9]
  ]) {
    const row = range(0, 1).map(tone => gl.coatStroke(tone, press, tooth))
    assert.ok(row[0] === 0 && row.every((v, i) => !i || v >= row[i - 1]))
  }
  assert.equal(gl.coatStroke(0.4, 0.6, 1), 0, '光少的地方要断笔')
  assert.ok(gl.coatStroke(1, 0.5, 0.5) < 0.4, '线和线之间没有缝了')
  // No light, no line, not even the blur of one.
  assert.equal(gl.coatInk(0, 0, 0.09, 1), 0)
})

test('远处化成平涂时，浓淡和画着线时一样', () => {
  // A fixed series. The press of the hand and the tooth of the paper are noise
  // between random corners, as in the shader.
  let seed = 7
  const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647,
    ease = f => f * f * (3 - 2 * f)
  const noise = n => {
    let row = Array.from({ length: 2 ** n }, r)
    while (row.length > 1) {
      const f = ease(r())
      row = Array.from({ length: row.length / 2 }, (_, i) => mix(row[2 * i], row[2 * i + 1], f))
    }
    return row[0]
  }
  for (const tone of [0, 0.2, 0.4, 0.55, 0.7, 0.85, 1]) {
    let sum = 0
    const n = 20000
    for (let i = 0; i < n; i++)
      sum += gl.coatInk(Math.abs(r() - 0.5), gl.coatStroke(tone, noise(1), noise(3)), 0.09, r())
    const share = gl.coatShare(tone)
    assert.ok(Math.abs(sum / n - share) < 0.012, [tone, sum / n, share].join())
  }
})

test('铅笔线的走向只看静置的小猫，不看镜头', () => {
  const lens = /cameraPosition|gl_FragCoord|coatPoint|toLens|viewMatrix|resolution/
  for (const head of ['vec3 coatLay(', 'vec3 coatPace(', 'vec2 coatLane(', 'vec2 coatHatch('])
    assert.doesNotMatch(body(code, head), lens, head)
})

function storage(value, run) {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, ...value })
  try {
    return run()
  } finally {
    if (old) Object.defineProperty(globalThis, 'localStorage', old)
    else delete globalThis.localStorage
  }
}
const key = 'kitten.coat.06',
  box = new Map(),
  shelf = { getItem: k => box.get(k) ?? null, setItem: (k, v) => box.set(k, String(v)) }

test('首次打开是融景，选过的会记住，也立刻画出来', () => {
  box.clear()
  storage({ value: shelf }, () => {
    const uniforms = coatUniforms(),
      coat = new Coat(uniforms, true)
    assert.equal(coat.id, defaultCoat)
    assert.equal(coat.set(defaultCoat), false)
    assert.equal(box.size, 0, '没有改动就不该写入')
    for (const id of ['色块', '柔光', '彩铅']) {
      assert.equal(coat.set(id), true)
      assert.equal(uniforms.painted.value, coats[id].plain ? 0 : 1)
      assert.equal(box.get(key), id)
      const again = coatUniforms()
      assert.equal(new Coat(again, true).id, id)
      assert.deepEqual(
        again.coatEdge.value,
        coats[id].plain ? coatUniforms().coatEdge.value : uniforms.coatEdge.value
      )
    }
    for (const id of ['油画', '', 'constructor', undefined]) assert.equal(coat.set(id), false)
    assert.equal(coat.id, '彩铅')
    assert.ok(coat.stored)
  })
})

test('读到不认识的名字时回到融景，检查页不读也不写', () => {
  storage({ value: shelf }, () => {
    for (const value of ['', '油画', 'constructor', '{"id":"色块"}', 'null']) {
      box.clear()
      box.set(key, value)
      assert.equal(new Coat(coatUniforms(), true).id, defaultCoat, value)
    }
    box.set(key, '色块')
    const coat = new Coat(coatUniforms(), false)
    assert.equal(coat.id, defaultCoat)
    assert.ok(coat.set('彩铅'))
    assert.equal(box.get(key), '色块')
  })
})

test('不能存储时当次照样能换，并说明没有保存', () => {
  const refuse = () => {
    throw new DOMException('denied', 'SecurityError')
  }
  for (const value of [
    { get: refuse },
    { value: { getItem: refuse, setItem: refuse } },
    { value: { getItem: () => null, setItem: refuse } },
    { value: null }
  ])
    storage(value, () => {
      const coat = new Coat(coatUniforms(), true)
      assert.deepEqual([coat.id, coat.stored], [defaultCoat, true])
      assert.doesNotMatch(coatPanel(coat).markup(), /不让保存/)
      assert.ok(coat.set('色块') && coat.id === '色块' && !coat.stored)
      assert.match(coatPanel(coat).markup(), /不让保存/)
    })
})

test('设置里是一组单选，图样用的就是画法自己的颜色', () => {
  const coat = new Coat(coatUniforms(), false),
    html = coatPanel(coat).markup()
  assert.match(html, /<fieldset[^>]*aria-describedby="coatNote"[^>]*><legend>角色画法<\/legend>/)
  assert.match(html, /<p id="coatNote">[^<]*天色与画风/)
  const cards = [...html.matchAll(/<label class="coatCard">([\s\S]*?)<\/label>/g)].map(m => m[1])
  assert.equal(cards.length, coatNames.length)
  cards.forEach((card, i) => {
    const id = coatNames[i]
    assert.match(
      card,
      new RegExp(`<input type="radio" name="coat" value="${id}" ${id === coat.id ? 'checked' : ''}>`)
    )
    assert.ok(card.includes(`<b>${id}</b>`) && card.includes(coats[id].note))
    assert.equal(card.includes('默认'), id === defaultCoat)
    assert.match(card, /<svg [^>]*aria-hidden="true"/)
    for (const tone of ['shade', 'flat', 'light']) assert.ok(card.includes(coats[id][tone]), id + tone)
    assert.doesNotMatch(card, /<image|<filter|clip-path|https?:/)
  })
  const ids = [...html.matchAll(/ id="(\w+)"/g)].map(m => m[1])
  assert.equal(new Set(ids).size, ids.length)
})

test('点选立刻生效，面板开着时没有变化就不碰页面', () => {
  const coat = new Coat(coatUniforms(), false),
    panel = coatPanel(coat)
  let writes = 0,
    line = ''
  const radios = coatNames.map(value => {
    let checked = value === coat.id
    return {
      value,
      get checked() {
        return checked
      },
      set checked(on) {
        writes++
        checked = on
      },
      addEventListener(type, fn) {
        this[type] = fn
      }
    }
  })
  const note = {
    get textContent() {
      return line
    },
    set textContent(text) {
      writes++
      line = text
    }
  }
  const sheet = { querySelectorAll: () => radios, querySelector: () => note }
  panel.attach(sheet)
  panel.refresh(sheet)
  assert.equal(writes, 1)
  for (let i = 0; i < 3; i++) panel.refresh(sheet)
  assert.equal(writes, 1)
  radios[1].change()
  assert.equal(coat.id, '色块')
  assert.deepEqual(
    radios.map(r => r.checked),
    [false, true, false, false]
  )
})

test('两份说明都指得到角色画法', () => {
  for (const text of [guide(true, false), guide(true, true), guide(false, false)])
    assert.match(text, /角色画法<\/dt><dd>在设置里/)
})
