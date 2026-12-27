import assert from 'node:assert/strict'
import fs from 'node:fs'
import test from 'node:test'
import { PNG } from 'pngjs'
import { Texture, LinearMipmapLinearFilter, SRGBColorSpace } from '#three/three.module.js'
import { compact, side } from '#game/character/palette.mjs'
import { model } from '#tools/lib/model.mjs'

const { image: png, uv, rest, idx } = model(),
  picture = PNG.sync.read(png)

// Just enough of a browser: bitmaps that can be closed, a canvas that takes the
// nearest texel, and a decoder that keeps what it was asked for.
class Bitmap {
  constructor(width, height, at) {
    Object.assign(this, { width, height, at, closed: 0 })
  }
  close() {
    this.closed++
    this.width = this.height = 0
  }
}
const original = () =>
  new Bitmap(picture.width, picture.height, (x, y) => {
    const i = 4 * (y * picture.width + x)
    return picture.data.subarray(i, i + 4)
  })
const resized = (image, { resizeWidth: w, resizeHeight: h }) => {
  const { width, height, at } = image
  return new Bitmap(w, h, (x, y) =>
    at(Math.floor(((x + 0.5) * width) / w), Math.floor(((y + 0.5) * height) / h))
  )
}
async function browser({ resize = resized, look = data => data } = {}, run) {
  const asked = [],
    canvases = []
  const kept = { document: globalThis.document, createImageBitmap: globalThis.createImageBitmap }
  globalThis.createImageBitmap = async (image, options) => {
    asked.push(options)
    return resize(image, options)
  }
  globalThis.document = {
    createElement(name) {
      assert.equal(name, 'canvas')
      let from
      const el = {
        getContext: () => ({
          clearRect() {},
          drawImage: image => (from = image),
          getImageData(x, y, w, h) {
            const data = new Uint8ClampedArray(4 * w * h)
            for (let j = 0; j < h; j++)
              for (let i = 0; i < w; i++)
                data.set(resized(from, { resizeWidth: w, resizeHeight: h }).at(i, j), 4 * (j * w + i))
            return { data: look(data) }
          }
        })
      }
      canvases.push(el)
      return el
    }
  }
  try {
    return await run({ asked, canvases })
  } finally {
    for (const key in kept) {
      if (kept[key] === undefined) delete globalThis[key]
      else globalThis[key] = kept[key]
    }
  }
}
function loaded(image = original()) {
  const map = new Texture(image)
  Object.assign(map, {
    flipY: false,
    colorSpace: SRGBColorSpace,
    minFilter: LinearMipmapLinearFilter,
    needsUpdate: true
  })
  return map
}
const untouched = (map, image, before) => {
  assert.equal(map.image, image)
  assert.equal(image.closed, 0, '没有换成时不能关掉原图')
  assert.deepEqual([map.version, map.source.version], before)
}

test('贴图只有五种纯色，缩到四分之一后除一行外没有一个像素跨过边界', () => {
  const { width, height, data } = picture,
    step = width / side
  assert.deepEqual([width, height, step], [2048, 2048, 4])
  const at = (x, y) => data.readUInt32LE(4 * (y * width + x)),
    colours = new Set(),
    mixed = new Set()
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const c = at(x, y)
      colours.add(c)
      if (c !== at(x - (x % step), y - (y % step))) mixed.add(Math.floor(y / step))
      assert.equal(c >>> 24, 255, '贴图不透明，预乘与否都一样')
    }
  assert.equal(colours.size, 5)
  assert.deepEqual([...mixed], [384], '只有毛与嘴之间那条边错开一行')
})

test('手机镜头贴到最近、分辨率调到最高，读到的仍是不大于小图的那级 mip', () => {
  // How fast a texture coordinate runs along the surface, at its slowest, over
  // all triangles in which two colours meet.
  const sub = (a, b) => [0, 1, 2].map(k => rest[3 * a + k] - rest[3 * b + k]),
    dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  let slowest = Infinity,
    crossed = 0
  for (let j = 0; j < idx.length; j += 3) {
    const [a, b, c] = idx.subarray(j, j + 3)
    for (const [k, line] of [
      [0, 0.25],
      [0, 0.75],
      [1, 0.25],
      [1, 1537 / 2048]
    ]) {
      const w = [a, b, c].map(i => uv[2 * i + k])
      if (Math.min(...w) >= line || Math.max(...w) < line) continue
      const e = sub(b, a),
        f = sub(c, a),
        [p, q] = [w[1] - w[0], w[2] - w[0]],
        [E, F, G] = [dot(e, e), dot(e, f), dot(f, f)]
      slowest = Math.min(slowest, Math.sqrt((p * p * G - 2 * p * q * F + q * q * E) / (E * G - F * F)))
      crossed++
    }
  }
  assert.ok(crossed > 800)
  // Pixels to a unit of the kitten: the lens at 3.12 from the middle of a head
  // 0.9 deep, 41 degrees high, and at most 1.176 million pixels times 1.25 in
  // each direction. Upright the lens stands back by 0.64.
  const density = (w, h) => {
    const ratio = Math.min(3, 1.75, Math.sqrt(1176000 / (w * h))) * 1.25,
      away = 3.12 / Math.min(1, Math.max(0.64, w / h / 0.78)) - 0.9
    return (h * ratio) / (2 * Math.tan((20.5 * Math.PI) / 180) * away)
  }
  const most = Math.max(
    ...[
      [412, 915],
      [915, 412],
      [768, 1024],
      [1024, 768],
      [1280, 800]
    ].map(size => density(...size))
  )
  assert.ok(
    most > 600 && most < slowest * side,
    `${most.toFixed(0)} 像素，界限 ${(slowest * side).toFixed(0)}`
  )
  assert.ok(most > (slowest * side) / 2, '再减半就会看得出，不要往下调')
})

test('首次上传前原地换成小图：原图关闭，采样设置不变，不留下画布', async () => {
  await browser({}, async ({ asked, canvases }) => {
    const image = original(),
      map = loaded(image),
      { source } = map
    assert.equal(await compact(map), true)
    assert.deepEqual([map.image.width, map.image.height], [side, side])
    assert.notEqual(map.source, source, '旧来源不再被引用')
    assert.equal(image.closed, 1)
    assert.equal(map.image.closed, 0, '小图要留着，恢复显卡时靠它重传')
    assert.ok(map.version > 0 && map.source.version > 0, '要上传')
    assert.deepEqual(
      [map.flipY, map.colorSpace, map.minFilter],
      [false, SRGBColorSpace, LinearMipmapLinearFilter]
    )
    assert.deepEqual(asked, [
      { resizeWidth: side, resizeHeight: side, premultiplyAlpha: 'none', colorSpaceConversion: 'none' }
    ])
    assert.deepEqual(
      canvases.map(c => [c.width, c.height]),
      [[8, 8]]
    )
    // Once is enough.
    const small = map.image
    assert.equal(await compact(map), false)
    assert.equal(map.image, small)
    assert.equal(small.closed, 0)
  })
})

test('浏览器做不到、做错或不让看时保留原图，小图不泄漏', async () => {
  const upright = resized
  const cases = {
    不支持缩放选项: { resize: image => new Bitmap(image.width, image.height, image.at) },
    解码失败: {
      resize() {
        throw new DOMException('nope', 'InvalidStateError')
      }
    },
    结果是空的: { resize: (_, o) => new Bitmap(o.resizeWidth, o.resizeHeight, () => [0, 0, 0, 0]) },
    上下翻转: {
      resize(image, o) {
        const small = upright(image, o)
        return new Bitmap(side, side, (x, y) => small.at(x, side - 1 - y))
      }
    },
    左右翻转: {
      resize(image, o) {
        const small = upright(image, o)
        return new Bitmap(side, side, (x, y) => small.at(side - 1 - x, y))
      }
    },
    颜色被转换: {
      resize(image, o) {
        const small = upright(image, o)
        return new Bitmap(side, side, (x, y) => Uint8ClampedArray.from(small.at(x, y), v => v * 0.96))
      }
    },
    读回被打乱: { look: data => data.map(() => Math.floor(256 * Math.random())) },
    不给画布: {
      look() {
        throw new DOMException('blocked', 'SecurityError')
      }
    }
  }
  for (const [name, { resize = upright, look }] of Object.entries(cases)) {
    const made = []
    const record = (image, options) => {
      const small = resize(image, options)
      made.push(small)
      return small
    }
    await browser({ resize: record, ...(look && { look }) }, async () => {
      const image = original(),
        map = loaded(image),
        before = [map.version, map.source.version]
      assert.equal(await compact(map), false, name)
      untouched(map, image, before)
      assert.ok(
        made.every(small => small.closed === 1),
        name + ' 的小图没有释放'
      )
    })
  }
  // No such function at all.
  await browser({}, async () => {
    delete globalThis.createImageBitmap
    const image = original(),
      map = loaded(image),
      before = [map.version, map.source.version]
    assert.equal(await compact(map), false)
    untouched(map, image, before)
  })
})

test('不是加载器解出的位图、要翻转、不方或已经够小的贴图都不动', async () => {
  await browser({}, async ({ asked }) => {
    const element = { width: 2048, height: 2048 },
      plain = new Texture(element)
    plain.flipY = false
    assert.equal(await compact(plain), false)
    assert.equal(plain.image, element)
    assert.equal(await compact(new Texture()), false)
    for (const [image, flipY] of [
      [original(), true],
      [new Bitmap(2048, 1024), false],
      [new Bitmap(side, side), false]
    ]) {
      const map = loaded(image)
      map.flipY = flipY
      const before = [map.version, map.source.version]
      assert.equal(await compact(map), false)
      untouched(map, image, before)
    }
    assert.deepEqual(asked, [])
  })
})

test('只有手机模式的游戏才换，动作室和展台照旧用原图', () => {
  const read = file => fs.readFileSync(new URL('../../' + file, import.meta.url), 'utf8')
  const avatar = read('apps/game/character/avatar.mjs')
  assert.match(avatar, /if \(mobile\) await compact\(source\.material\.map\)/)
  assert.equal(avatar.match(/compact\(/g).length, 1)
  // Before anything holds or draws the texture.
  assert.ok(avatar.indexOf('await compact(') < avatar.indexOf('albedo: {'))
  for (const file of ['packages/character/mesh/load.mjs', 'apps/studio/renderer.mjs', 'apps/stand/main.mjs'])
    assert.doesNotMatch(read(file), /palette\.mjs|compact\(/, file)
})
