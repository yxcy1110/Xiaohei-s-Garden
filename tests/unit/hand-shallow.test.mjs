import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import * as T from '#three/three.module.js'
import { mobile } from '#game/mobile.mjs'
import { pageShader } from '#game/world/lighting/grading.mjs'
import { fieldGLSL } from '#game/world/lighting/landscape-shader.mjs'
import { lampFieldGLSL, lampParts } from '#game/world/lighting/lamps.mjs'
import { handLampGLSL, handTraits } from '#game/world/lighting/lamps-hand.mjs'
import { latticeGap, latticeGLSL, latticeShadows } from '#game/world/lighting/shade-hand.mjs'
import { shadowSize } from '#game/world/lighting/quality.mjs'
import { waters } from '#game/world/water/water.mjs'
import { handHead, handLikeness, handMain, handSheet, onlyLikeness } from '#game/world/water/water-hand.mjs'

// 手机画法里不靠显卡就能判定的部分：每像素读几次贴图、影子的边缘、倒影里留谁。
// 编译、画面和耗时在浏览器里查。
const v = () => ({ value: new T.Vector3() }),
  pond = waters(new T.Scene(), { focusAt: v(), overlook: { value: 0 } }),
  desk = pond.sheet.material.fragmentShader,
  hand = handHead(desk.slice(0, desk.lastIndexOf('void main(){'))) + handMain

// 一个像素最多读几次贴图：沿 main 展开函数和定长循环，分支都算走到。
function reads(source) {
  const text = source.replace(/\/\/.*$/gm, '').replace(/^\s*#.*$/gm, ''),
    end = from => {
      let depth = 0
      for (let i = from; i < text.length; i++) {
        if (text[i] === '{') depth++
        if (text[i] === '}' && !--depth) return i
      }
      assert.fail('缺少右花括号')
    },
    bodies = new Map()
  for (const m of text.matchAll(/\b(?:void|float|vec[234]|mat[234])\s+(\w+)\s*\([^(){};]*\)\s*\{/g)) {
    const at = m.index + m[0].length - 1
    bodies.set(m[1], text.slice(at + 1, end(at)))
  }
  const count = body => {
    const loop = body.match(/for\((?:int|float) (\w+)=(\d+)\.?;\1(<|>=)(\d+)\.?;\1(?:\+\+|--)\)(\{)?/)
    if (loop) {
      const [head, , a, sign, b, brace] = loop,
        times = sign === '<' ? b - a : a - b + 1,
        start = loop.index + head.length
      let stop = body.indexOf(';', start)
      if (brace) {
        let depth = 1
        for (stop = start; depth; stop++) depth += body[stop] === '{' ? 1 : body[stop] === '}' ? -1 : 0
        stop--
      }
      return (
        count(body.slice(0, loop.index)) +
        times * count(body.slice(start, stop)) +
        count(body.slice(stop + 1))
      )
    }
    let sum = 0
    for (const [, name] of body.matchAll(/\b(\w+)\s*\(/g))
      if (/^texture(?:2D|Lod)?$/.test(name)) sum++
      else if (bodies.has(name)) sum += count(bodies.get(name))
    return sum
  }
  return count(bodies.get('main'))
}

test('电脑上仍是原来的水面、网格和后期，手机画法一处也不混入', () => {
  assert.equal(mobile, false, '没有页面就不是手机')
  assert.doesNotMatch(desk, /hand[A-Z]/)
  const { ripples, pebbles } = pond.sheet.material.uniforms
  assert.deepEqual([ripples.value.anisotropy, pebbles.value.anisotropy], [8, 8])
  const [skin] = pond.sheet.children
  assert.ok(!Object.is(skin.geometry, pond.sheet.geometry), '桌面水面的两层网格不应共用几何体')
  assert.ok(pond.sheet.geometry.index.count > 4 * skin.geometry.index.count)
  assert.ok(handSheet >= 0.9)
  for (const part of Object.values(lampParts)) assert.ok(lampFieldGLSL.includes(part))
  assert.match(pageShader(false), /i<8;i\+\+/)
})

test('手机的水面和后期每个像素读贴图不到电脑的六成', t => {
  // 水面连同影子：原来十七次，格点四次，见下面一项。
  const water = [reads(desk) + 17, reads(hand) + 4],
    page = [reads(pageShader(false)), reads(pageShader(true))]
  t.diagnostic(`水面 ${water.join(' → ')}，后期 ${page.join(' → ')}`)
  assert.ok(water[1] <= 27 && water[1] < 0.6 * water[0], '水面 ' + water)
  // 把互斥的风格分支也相加。桌面绘本四个角共用，省下四次采样。
  assert.ok(page[0] <= 62, '桌面后期 ' + page[0])
  assert.ok(page[1] <= 34 && page[1] < 0.6 * page[0], '后期 ' + page)
})

test('手机后期同样写明第 0 级，不用变量下标，四种画法仍在一个程序里', () => {
  const source = pageShader(true).replace(/\/\/.*$/gm, '')
  assert.doesNotMatch(source, /\btexture(?!Lod\()(?:2D)?\(|dFdx|dFdy|fwidth/)
  for (const [text, , index] of source.matchAll(/(\w+)\[([^\]]*)\]/g)) assert.match(index, /^\d+$/, text)
  for (const name of ['book', 'art', 'ink', 'wash']) assert.match(source, new RegExp('\\b' + name + '='))
})

test('格点阴影只读四次，小猫仍读十七次，其余阴影类型一字不改', () => {
  const chunk = T.ShaderChunk.shadowmap_pars_fragment,
    now = latticeShadows(chunk),
    tail = s => s.slice(s.indexOf('#elif defined( SHADOWMAP_TYPE_PCF_SOFT )')),
    [, fur, rest] = now.match(/#ifdef LAMP_FUR\n([^]*?)\n#else\n([^]*?)\n#endif/),
    n = s => s.split('texture2DCompare(').length - 1
  assert.deepEqual([n(fur), n(rest)], [17, 4])
  assert.equal(tail(now), tail(chunk))
  assert.ok(chunk.includes(fur))
  assert.throws(() => latticeShadows(now.replace('SHADOWMAP_TYPE_PCF )', 'X )')), /核对/)
  // 太阳按格移动，两边的格距必须是同一个数。
  const [, least, per, half] = latticeGLSL.match(
    /max\( ([\d.]+), floor\( shadowMapSize\.x \/ ([\d.]+) \+ ([\d.]+) \) \)/
  )
  for (const lighting of [30, 75, 100]) {
    const size = shadowSize(lighting)
    assert.equal(latticeGap(size), Math.max(+least, Math.floor(size / per + +half)))
  }
})

test('格点之间过渡连续，半影宽度随阴影图大小基本不变', () => {
  // 一道直边，阴影图左边挡光。
  const shade = (x, size) => {
      const gap = latticeGap(size),
        seat = (x * size - 0.5) / gap,
        cell = Math.floor(seat),
        part = seat - cell,
        w = part * part * (3 - 2 * part),
        lit = i => +((i * gap + 0.5) / size > 0.5)
      return lit(cell) * (1 - w) + lit(cell + 1) * w
    },
    wide = size => {
      const row = Array.from({ length: 4001 }, (_, i) => shade(0.49 + (i / 4000) * 0.02, size))
      for (let i = 1; i < row.length; i++) {
        assert.ok(row[i] >= row[i - 1], '半影来回跳')
        assert.ok(row[i] - row[i - 1] < 0.02, '半影有台阶')
      }
      assert.deepEqual([row[0], row.at(-1)], [0, 1])
      return row.filter(s => s > 0 && s < 1).length
    },
    all = [1024, 1536, 2048].map(wide)
  assert.ok(Math.max(...all) < 1.25 * Math.min(...all), '半影宽 ' + all)
})

test('真实倒影只留会动的和立在水里的，画完一件不差地还原', () => {
  const scene = new T.Scene(),
    named = (o, name) => Object.assign(o, { name }),
    kitten = named(new T.Group(), '小院 · 母模坐标'),
    boat = named(new T.Mesh(), '小木舟'),
    house = named(new T.Mesh(), '小院 · 堂屋'),
    away = named(new T.Mesh(), '看不见的'),
    sun = new T.DirectionalLight()
  away.visible = false
  scene.add(sun, kitten, boat, house, away)
  const few = onlyLikeness(scene)
  few.hide()
  assert.deepEqual(
    [sun, kitten, boat, house, away].map(o => o.visible),
    [true, true, true, false, false]
  )
  few.show()
  assert.deepEqual(
    [sun, kitten, boat, house, away].map(o => o.visible),
    [true, true, true, true, false]
  )
  // 名字若改了，倒影里的船就会不见。
  const world = new URL('../../apps/game/world/', import.meta.url),
    all = fs
      .readdirSync(world, { recursive: true })
      .filter(f => f.endsWith('.mjs') && !f.endsWith('water-hand.mjs'))
      .map(f => fs.readFileSync(new URL(f.replaceAll('\\', '/'), world), 'utf8'))
      .join('\n')
  for (const name of handLikeness) assert.ok(all.includes(`'${name}'`), '场景里没有 ' + name)
})

test('材质只带用得上的灯光：雨雪花瓣不带，会反光的才带反光', () => {
  const plain = 'void main(){gl_FragColor=vec4(1.);}',
    paint = 'void main(){vec3 c=vec3(1.);gl_FragColor=vec4(airlight(c,vec3(0.)),1.);}',
    glazed = 'void main(){lampGloss=.6;gl_FragColor=vec4(airlight(vec3(1.),vec3(0.)),1.);}'
  assert.deepEqual(handTraits(plain), { lit: false, gloss: false })
  // 公用代码里的定义不算用到。
  assert.deepEqual(handTraits(fieldGLSL + plain), { lit: false, gloss: false })
  assert.deepEqual(handTraits(fieldGLSL + paint), { lit: true, gloss: false })
  assert.deepEqual(handTraits('lampKnown = 2.; lampGloss = .5;'), { lit: true, gloss: true })
  assert.deepEqual(handTraits(fieldGLSL + glazed), { lit: true, gloss: true })
  // 六盏灯和流萤一盏不少。
  for (let i = 0; i < 6; i++) assert.ok(handLampGLSL.includes(`lampRow[${i}]`), '少了第 ' + i + ' 盏')
  assert.match(handLampGLSL, /flyAt\[i\]/)
})
