import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '#three/three.module.js'
import { grading } from '#game/world/lighting/grading.mjs'
import { valleyMist } from '#game/world/lighting/valley-mist.mjs'
import { mistSize } from '#game/world/systems/mist-field.mjs'

// The real passes on a renderer that only takes notes. What is checked here
// holds for every driver. Pixels and program logs belong to tests/render.
const canvas = new T.Vector2(1536, 1024),
  budget = new T.Vector4(1, 1, 1, 1),
  camera = new T.PerspectiveCamera(41, 1.5, 0.1, 900)
let drawn = []
const renderer = {
  extensions: { has: () => true },
  shadowMap: { autoUpdate: false },
  info: { render: { calls: 0, triangles: 0 } },
  getDrawingBufferSize: v => v.copy(canvas),
  setRenderTarget() {},
  render: scene => drawn.push(scene)
}
const grade = grading(renderer, camera),
  mist = valleyMist(
    renderer,
    camera,
    { renderBudget: { value: budget } },
    { mist: { data: new Uint8Array(mistSize * mistSize * 4) } },
    { shadow: { matrix: new T.Matrix4() } }
  )
grade.mist = mist
function frame(foggy = true, head = null) {
  drawn = []
  mist.active = foggy
  grade(new T.Scene(), 4, { snow: 0, sunset: 0, rain: 0, night: 0 }, budget.y, false, head)
  return drawn.at(-1).children[0].material
}
// Real frames at both sizes of the small picture: a half and a third.
function* frames(sizes) {
  for (budget.y of [1, 0.5])
    for (const [W, H] of sizes) {
      canvas.set(W, H)
      frame()
      yield { W, H, w: mist.target.width, h: mist.target.height }
    }
}

// Comments, spaces and the spelling of a number carry no meaning: `0.`, `0.0`
// and `.0` all read as `0` from here on.
const plain = source =>
  source
    .replace(/\/\/.*$|\/\*[^]*?\*\//gm, ' ')
    .replace(/(?<![\w.])(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/gi, n => String(Number(n)))
    .replace(/\s+/g, ' ')
    .replace(/ ?([^\w ]) ?/g, '$1')
const paint = frame(),
  lens = frame(true, new T.Vector3(0, 0, -35)),
  passes = { 着色: paint, 晨雾: mist.material, 景深: lens },
  code = Object.fromEntries(Object.entries(passes).map(([k, v]) => [k, plain(v.fragmentShader)]))

// The arguments of each call, split at the commas of the outer level.
function calls(source, name) {
  return [...source.matchAll(new RegExp('\\b' + name + '\\(', 'g'))].map(({ 0: head, index }) => {
    const args = ['']
    let depth = 1
    for (const c of source.slice(index + head.length)) {
      if (c === '(') depth++
      if (c === ')' && !--depth) return args
      if (c === ',' && depth === 1) args.push('')
      else args[args.length - 1] += c
    }
    assert.fail(name + ' 缺少右括号 ' + source.slice(index, index + 60))
  })
}
// What a uniform holds in this frame, as the shader names it: `size`, `grid.zw`.
function held(material, text) {
  const [id, parts = 'xy'] = text.split('.'),
    value = material.uniforms[id]?.value
  assert.ok(value, '不是已赋值的参数 ' + text)
  return [...parts].map(k => value[k])
}

test('后期两遍的每次取样都写明第 0 级，不依赖循环和分支里的导数', () => {
  for (const [name, source] of Object.entries(code)) {
    const loose = source.match(/\b(?:texture(?!Lod\(|Size\()\w*|dFdx|dFdy|fwidth)\([^;]*/)
    assert.ok(!loose, name + ' 依赖隐式导数 ' + loose?.[0])
    const reads = calls(source, 'textureLod'),
      maps = [...source.matchAll(/\bsampler2D ([^;()]+);/g)].flatMap(m => m[1].split(','))
    for (const args of reads) assert.deepEqual(args.slice(2), ['0'], name + ' ' + args)
    // Every declared picture is among the reads, so none went unnoticed.
    assert.ok(maps.length)
    for (const map of maps)
      assert.ok(
        reads.some(args => args[0] === map),
        name + ' 没有找到读取 ' + map
      )
  }
})

test('被读取的贴图都没有更小的层级，写明第 0 级不会丢掉过滤', () => {
  let seen = 0
  for (const [name, { uniforms }] of Object.entries(passes))
    for (const [key, uniform] of Object.entries(uniforms)) {
      const value = uniform?.value
      if (!value?.isTexture) continue
      seen++
      assert.equal(value.generateMipmaps, false, name + ' ' + key)
      assert.ok([T.NearestFilter, T.LinearFilter].includes(value.minFilter), name + ' ' + key)
      assert.equal(value.mipmaps?.length ?? 0, 0, name + ' ' + key)
    }
  assert.ok(seen >= 8, '只检查到 ' + seen + ' 张')
})

test('着色不用变量下标访问向量，只有声明过长度的数组可以', () => {
  for (const [name, source] of Object.entries(code)) {
    const uniforms = source.match(/\buniform [^;]+/g).join(),
      arrays = new Set([...uniforms.matchAll(/(\w+)\[\d+\]/g)].map(m => m[1]))
    for (const [text, id, index] of source.matchAll(/(\w+)\[([^\]]*)\]/g))
      assert.ok(arrays.has(id) || /^\d+$/.test(index), name + ' ' + text)
  }
})

// The texel of the full depth that stands for one cell of the small picture,
// and the same formula as the shaders have it, with a, b, c for the arguments.
const seat = (cell, part, pixel) => (Math.ceil((cell + 0.5) * part) - 0.5) * pixel,
  seatText = '(ceil((a+0.5)*b)-0.5)*c'
function seatName(source) {
  for (const [, name, a, b, c, body] of source.matchAll(
    /vec2 (\w+)\(vec2 (\w+),vec2 (\w+),vec2 (\w+)\)\{return ?([^;]+);\}/g
  ))
    if (body.replace(/\b[a-z]\w*/gi, id => 'abc'[[a, b, c].indexOf(id)] ?? id) === seatText) return name
  assert.fail('没有找到 ' + seatText)
}
test('雾和着色两遍用同一公式和同一比例指定深度像素，奇数尺寸和两档小图也一样', () => {
  const uses = Object.entries(code).map(([name, source]) => {
    const found = calls(source, seatName(source)).filter(args => !args[0].startsWith('vec2 '))
    assert.equal(found.length, 1, name)
    return [passes[name], ...found[0]]
  })
  const [[, painted], [fog, fogged]] = uses,
    depth = Object.keys(fog.uniforms).find(k => fog.uniforms[k]?.value?.isDepthTexture)
  // The fog names its own pixel and reads the depth nowhere else. The paint
  // asks for the depth of the very cell whose fog it reads.
  assert.equal(fogged, 'floor(gl_FragCoord.xy)')
  for (const args of calls(code.晨雾, 'textureLod'))
    if (args[0] === depth) assert.ok(args[1].startsWith(seatName(code.晨雾) + '('), args[1])
  assert.ok(code.着色.includes('(' + painted + '+0.5)/'), painted)
  for (const { W, H, w, h } of frames([
    [1536, 1024],
    [1440, 900],
    [1367, 771],
    [1708, 963],
    [2085, 1390],
    [682, 1477],
    [1025, 578],
    [1, 1]
  ])) {
    for (const [material, , part, pixel] of uses) {
      assert.deepEqual(held(material, part), [W / w, H / h])
      assert.deepEqual(held(material, pixel), [1 / W, 1 / H])
    }
    for (const [full, small] of [
      [W, w],
      [H, h]
    ])
      for (let i = 0; i < small; i++) {
        // Uniforms reach the shader as 32 bit floats.
        const x = seat(i, Math.fround(full / small), Math.fround(1 / full)) * full,
          texel = Math.floor(x),
          label = [full, small, i, x].join(' ')
        // The middle of a texel is as far as it can be from any rounding.
        assert.ok(Math.abs(x - texel - 0.5) < 0.01, label)
        assert.ok(texel >= 0 && texel < full, label)
        // It holds the centre of the fog texel. On a seam it is the lower
        // one wherever the ratio is a whole number.
        const twice = (2 * i + 1) * full,
          seam = twice % (2 * small) === 0,
          low = Math.ceil(twice / (2 * small)) - 1
        assert.ok(texel === low || (seam && full % small && texel === low + 1), label)
      }
  }
})

test('整数倍的小图上，任何像素都不落在换格的边界上', () => {
  // Where the paint goes from the screen to cells: `uv * size - shift`.
  const steps = [...code.着色.matchAll(/(?:\w+\*)?(\w+\.xy)(?:\*\w+)?-([\d.]+)/g)]
  let seen = 0
  for (const { W, H, w, h } of frames([
    [1536, 1024],
    [1440, 900],
    [1152, 768],
    [1080, 675]
  ])) {
    const [, , text] = steps.find(([, size]) => {
      const id = size.split('.')[0]
      return paint.uniforms[id] && held(paint, size).join() === [w, h].join()
    })
    const shift = Number(text)
    assert.ok(Math.abs(shift - 0.5) < 0.005, '雾被挪动 ' + shift)
    for (const [full, small] of [
      [W, w],
      [H, h]
    ]) {
      if (full % small) continue
      seen++
      for (let x = 0; x < full; x++) {
        const s = ((x + 0.5) / full) * small - shift
        assert.ok(Math.abs(s - Math.round(s)) > 5e-4, [full, small, x, s].join(' '))
      }
    }
  }
  assert.ok(seen >= 8, '只检查到 ' + seen + ' 组')
})

test('没有雾和灯晕时不多画一遍，也不读雾图', () => {
  // The early way out of the shader, and the number that decides on it.
  const [, size, limit] = code.着色.match(/if\((\w+\.\w)<([\d.]+)\)return vec4\(0\);/)
  const reads = () => Object.values(paint.uniforms).some(u => u.value === mist.target.texture)
  frame(true)
  assert.equal(drawn.length, 3)
  assert.ok(reads())
  assert.ok(held(paint, size)[0] >= Number(limit))
  frame(false)
  assert.equal(drawn.length, 2)
  assert.ok(!reads())
  assert.ok(held(paint, size)[0] < Number(limit))
})

test('景深跟随猫头的镜头深度，共用色深缓冲和上屏绘制，平行视角回到原画面', () => {
  const head = new T.Vector3(2, 1, -1)
  camera.position.set(13, 11, 23)
  camera.lookAt(-4, 0, 2)
  camera.updateMatrixWorld()
  try {
    assert.notEqual(lens, paint)
    assert.equal(frame(false, head), lens)
    assert.equal(drawn.length, 2)
    const expected = -head.clone().applyMatrix4(camera.matrixWorldInverse).z
    assert.ok(Math.abs(lens.uniforms.focalDepth.value - expected) < 1e-6)
    assert.ok(Math.abs(expected - camera.position.distanceTo(head)) > 0.1)
    for (const k of ['colour', 'depth', 'hazeMap']) assert.equal(lens.uniforms[k], paint.uniforms[k])
    assert.equal(frame(true), paint)
    assert.equal(drawn.length, 3)
    assert.equal(frame(true, head), lens)
    assert.equal(drawn.length, 3)
    camera.projectionMatrix.elements[11] = 0
    camera.projectionMatrix.elements[15] = 1
    assert.equal(frame(true, head), paint)
  } finally {
    camera.position.set(0, 0, 0)
    camera.quaternion.identity()
    camera.updateMatrixWorld()
    camera.updateProjectionMatrix()
  }
})

test('恢复上下文时，上一次画的是普通画面或景深都要预热两种上屏材质', async () => {
  const compiled = new Set()
  const draw = grading(
    {
      ...renderer,
      info: { ...renderer.info, programs: [] },
      getContext: () => ({ isContextLost: () => false, flush() {} }),
      compile(scene, view) {
        if (view.isOrthographicCamera) compiled.add(!!scene.children[0].material.uniforms.focalDepth)
      }
    },
    camera
  )
  const source = new T.Scene()
  for (const head of [null, new T.Vector3(0, 0, -35)]) {
    draw(source, 0, { snow: 0, rain: 0, sunset: 0 }, 1, false, head)
    compiled.clear()
    await draw.prepare(source)
    assert.deepEqual(compiled, new Set([false, true]))
  }
})
