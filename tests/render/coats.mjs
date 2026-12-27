// The four looks of the kitten on the real page: what a change costs, how well
// each reads in every light, from every side and in every look of the garden,
// whether the marks stay on the fur, and whether the choice is kept. Build first.
//   node tests/render/coats.mjs [report.json] [切换|首次|天气|视角|画风|笔触|眼睛|设置]
// Without a name all parts run. Pictures go to the QA folder under screens/coats.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { capture, monitor, open } from '#tools/qa/browser.mjs'
import { registerEvidence, screenshot } from '#tools/qa/evidence.mjs'
import { mkdir, page, report, writeJson } from '#tools/lib/paths.mjs'
import { coatNames, defaultCoat } from '#game/character/coat.mjs'
import { renderLooks } from '#game/world/systems/weather.mjs'

const all = ['切换', '首次', '天气', '视角', '画风', '笔触', '眼睛', '设置'],
  args = process.argv.slice(2),
  file = args.find(a => a.endsWith('.json')),
  only = args.filter(a => a !== file),
  part = name => !only.length || only.includes(name)
assert.ok(
  only.every(name => all.includes(name)),
  '没有这一段 ' + only.join('、')
)
const shots = report('screens', 'coats')
const { p, b, errors, remote } = await open({
  width: 900,
  height: 640,
  query: 'test=1&sync=1&clean=1',
  screens: shots
})
const hours = [
  ['晴日', '晴夏', '白天'],
  ['山雨', '山雨', '白天'],
  ['夕照', '夕照', '黄昏'],
  ['月夜', '晴夏', '夜晚']
]
// Turned from the face of the kitten, in degrees, then height and distance.
const views = {
  正面: [16, 5, 4.7],
  侧后: [128, 11, 5.6],
  俯看: [40, 48, 6.5],
  远看: [32, 16, 15]
}
const result = {}
const sheet = (name, url) => {
  const target = path.join(mkdir(shots), name + '.png')
  fs.writeFileSync(target, Buffer.from(url.split(',')[1], 'base64'))
  registerEvidence(target)
  console.log('  图', target)
}

await p.evaluate(() => {
  const w = window.meadow,
    { kit, rig, renderer, scene, env } = w,
    gl = renderer.getContext()
  const lab = (window.lab = {
    lum: (d, i) => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2],
    at: (list, k) => list[Math.floor((list.length - 1) * k)],
    // The same kitten on the same open meadow, one second after it was put there.
    stage([, preset, time]) {
      env.air.reset({ preset, power: 0.4, direction: 23, cycle: false, season: '随天气', time })
      kit.reset({ x: 0, z: 18, yaw: 0 })
      w.ui.buddy('独处')
      kit.d.mood.set('自然')
      w.step(120, {})
    },
    view([yaw, angle, zoom]) {
      rig.reset()
      Object.assign(rig, { yaw: kit.d.a + (yaw * Math.PI) / 180, angle: (angle * Math.PI) / 180, zoom })
      w.draw(1, true)
    },
    read() {
      const width = gl.drawingBufferWidth,
        height = gl.drawingBufferHeight,
        data = new Uint8Array(width * height * 4)
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data)
      if (gl.getError() !== gl.NO_ERROR) throw Error('读取帧失败')
      return { data, width, height }
    },
    frame(id) {
      w.coat.set(id)
      w.draw(0, true)
      return lab.read()
    },
    // Where the kitten is in the picture: it alone, before a clear background.
    mask() {
      const kept = new Map()
      scene.traverse(o => {
        if (o.isLight) return
        kept.set(o, o.layers.mask)
        if (o !== w.cat.mesh) o.layers.disableAll()
      })
      rig.halo = '透明'
      w.draw(0, true)
      const { data } = lab.read()
      rig.halo = '留白'
      for (const [o, mask] of kept) o.layers.mask = mask
      return Uint8Array.from({ length: data.length / 4 }, (_, i) => +(data[4 * i + 3] === 255))
    },
    // Fur against what lies around it, and how much shape is left in the fur.
    measure({ data, width, height }, mask) {
      const fur = [],
        around = []
      const r = 6
      for (let y = r; y < height - r; y++)
        for (let x = r; x < width - r; x++) {
          const i = x + y * width
          if (mask[i]) fur.push(lab.lum(data, 4 * i))
          else if (mask[i - r] || mask[i + r] || mask[i - r * width] || mask[i + r * width])
            around.push(lab.lum(data, 4 * i))
        }
      fur.sort((a, b) => a - b)
      around.sort((a, b) => a - b)
      const coat = lab.at(fur, 0.3)
      const dark = fur.filter(v => v < 130)
      return {
        pixels: fur.length,
        coat,
        ground: lab.at(around, 0.5),
        form: lab.at(dark, 0.95) - lab.at(dark, 0.1),
        eye: lab.at(fur, 0.985)
      }
    },
    apart(a, b, mask) {
      let sum = 0,
        n = 0
      for (let i = 0; i < mask.length; i++)
        if (mask[i]) {
          for (let c = 0; c < 3; c++) sum += Math.abs(a.data[4 * i + c] - b.data[4 * i + c])
          n += 3
        }
      return sum / n
    },
    // Red against blue on the fur, as a share of its light.
    warmth({ data }, mask) {
      let red = 0,
        blue = 0,
        sum = 0
      for (let i = 0; i < mask.length; i++)
        if (mask[i] && lab.lum(data, 4 * i) < 130) {
          red += data[4 * i]
          blue += data[4 * i + 2]
          sum += data[4 * i] + data[4 * i + 1] + data[4 * i + 2]
        }
      return (red - blue) / sum
    },
    // One picture with a row and a column for each choice.
    grid(rows, columns, draw) {
      const el = document.createElement('canvas'),
        c = el.getContext('2d'),
        [W, H, left, top] = [360, 256, 74, 30]
      el.width = left + W * columns.length
      el.height = top + H * rows.length
      c.fillStyle = '#fffdf2'
      c.fillRect(0, 0, el.width, el.height)
      c.font = '16px "Microsoft YaHei UI", sans-serif'
      c.fillStyle = '#263b31'
      columns.forEach((name, i) => c.fillText(name, left + W * i + 8, 21))
      rows.forEach((name, j) => c.fillText(name, 6, top + H * j + 24))
      rows.forEach((row, j) =>
        columns.forEach((column, i) => {
          draw(row, column)
          // Still in the task of the draw, before the browser clears the buffer.
          c.drawImage(renderer.domElement, left + W * i, top + H * j, W - 4, H - 4)
        })
      )
      return el.toDataURL('image/png')
    }
  })
})

try {
  if (part('切换')) {
    const cost = await p.evaluate(
      ({ ids, looks, hours }) => {
        const w = window.meadow,
          { lab } = window,
          gl = Object.getPrototypeOf(w.renderer.getContext()),
          count = { late: 0, draws: 0, items: 0, made: 0 },
          undo = []
        const wrap = (name, fn) => {
          const call = gl[name]
          gl[name] = function (...a) {
            fn(...a)
            return call.apply(this, a)
          }
          undo.push(() => (gl[name] = call))
        }
        for (const name of ['createProgram', 'linkProgram', 'compileShader', 'getProgramInfoLog'])
          wrap(name, () => count.late++)
        // Anything that takes new room on the card.
        for (const name of [
          'createTexture',
          'createBuffer',
          'createFramebuffer',
          'createRenderbuffer',
          'createVertexArray',
          'texImage2D',
          'texStorage2D',
          'bufferData',
          'renderbufferStorage',
          'renderbufferStorageMultisample'
        ])
          wrap(name, () => count.made++)
        const add = n => {
          count.draws++
          count.items += n
        }
        wrap('drawElements', (_, n) => add(n))
        wrap('drawArrays', (_, first, n) => add(n))
        wrap('drawElementsInstanced', (_, n, type, offset, k) => add(n * k))
        wrap('drawArraysInstanced', (_, first, n, k) => add(n * k))
        const programs = () => w.renderer.info.programs.length,
          before = programs(),
          rows = []
        try {
          for (const hour of hours) {
            lab.stage(hour)
            lab.view([16, 5, 4.7])
            for (const look of looks) {
              w.setStyle(look)
              // A few frames, in case something is refreshed in turns.
              const frames = id => {
                w.coat.set(id)
                count.draws = count.items = count.made = 0
                for (let i = 0; i < 4; i++) w.draw(0, true)
                const { geometries, textures } = w.renderer.info.memory
                return [count.draws, count.items, count.made, geometries, textures]
              }
              frames(ids.at(-1))
              rows.push({ at: hour[0] + look, load: ids.map(frames) })
            }
          }
          w.setStyle('绘本')
        } finally {
          for (const fn of undo) fn()
        }
        return { late: count.late, before, after: programs(), rows }
      },
      { ids: coatNames, looks: renderLooks, hours }
    )
    console.log(
      '切换',
      cost.rows.length * coatNames.length,
      '次，新编译',
      cost.late,
      '程序',
      cost.before,
      cost.after
    )
    assert.equal(cost.late, 0, '换画法时又编译了着色器')
    assert.equal(cost.after, cost.before)
    for (const { at, load } of cost.rows)
      for (const row of load) {
        assert.deepEqual(row, load[0], at + ' 换画法后多画了东西，或多占了显存')
        assert.equal(row[2], 0, at + ' 换画法时新建了显存对象')
      }
    const [draws, , made, geometries, textures] = cost.rows[0].load[0]
    console.log('  每四帧绘制', draws, '新建显存对象', made, '几何', geometries, '贴图', textures)

    // Only a record, taken in turns so that a busy machine is shared fairly.
    // Reading one pixel waits for the card.
    const clock = (hour, view) =>
      p.evaluate(
        ({ ids, hour, view }) => {
          const w = window.meadow,
            { lab } = window,
            gl = w.renderer.getContext(),
            one = new Uint8Array(4),
            rows = Object.fromEntries(ids.map(id => [id, []]))
          lab.stage(hour)
          lab.view(view)
          for (let i = 0; i < 44; i++)
            for (const id of ids) {
              w.coat.set(id)
              const t = performance.now()
              w.draw(0, true)
              gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one)
              if (i > 3) rows[id].push(performance.now() - t)
            }
          return Object.fromEntries(
            ids.map(id => [
              id,
              +lab
                .at(
                  rows[id].sort((a, b) => a - b),
                  0.5
                )
                .toFixed(2)
            ])
          )
        },
        { ids: coatNames, hour, view }
      )
    const time = { 贴近: await clock(hours[0], [16, 5, 3.6]), 远看: await clock(hours[0], views.远看) }
    console.log('整帧毫秒中位数，只作记录', JSON.stringify(time))
    result.cost = { ...cost, time }
  }

  if (part('首次')) {
    // Every look once as the one the page opens with, in the shipping page with
    // its clock running. The gate counts driver calls after the loading screen,
    // like render/warmup. Afterwards the other looks are put on in turn.
    const url = pathToFileURL(page('game')).href
    const start = async id => {
      const c = await b.newContext({
        viewport: { width: 1280, height: 800 },
        offline: true,
        reducedMotion: 'reduce'
      })
      await c.addInitScript(
        ({ id, key }) => {
          if (id) localStorage.setItem(key, id)
          window.__late = []
          const gl = WebGL2RenderingContext.prototype
          for (const name of ['createProgram', 'linkProgram', 'getProgramInfoLog']) {
            const call = gl[name]
            gl[name] = function (...a) {
              if (performance.getEntriesByName('材质就绪').length) window.__late.push(name)
              return call.apply(this, a)
            }
          }
        },
        { id: id === defaultCoat ? '' : id, key: 'kitten.coat.06' }
      )
      const q = await c.newPage()
      monitor(q, { errors, remote })
      await q.goto(url)
      await q.waitForSelector('#stage[data-ready=true]')
      const row = await q.evaluate(async ids => {
        const w = window.meadow
        const frames = async n => {
          const from = w.frames
          while (w.frames < from + n) await new Promise(requestAnimationFrame)
        }
        await frames(20)
        const { memory, programs } = w.renderer.info,
          first = w.coat.id,
          painted = w.cat.skin.uniforms.painted.value,
          before = programs.length
        for (const id of [...ids, first]) {
          w.coat.set(id)
          await frames(6)
        }
        return {
          first,
          painted,
          before,
          after: programs.length,
          late: window.__late,
          geometries: memory.geometries,
          textures: memory.textures,
          ready: Math.round(performance.getEntriesByName('材质就绪')[0].startTime)
        }
      }, coatNames)
      await c.close()
      return row
    }
    result.first = []
    // Two pages at a time.
    for (const pair of [coatNames.slice(0, 2), coatNames.slice(2)])
      result.first.push(...(await Promise.all(pair.map(start))))
    for (const [i, r] of result.first.entries()) {
      console.log('首次', JSON.stringify(r))
      assert.deepEqual([r.first, r.painted], [coatNames[i], coatNames[i] === '柔光' ? 0 : 1])
      assert.deepEqual(r.late, [], r.first + ' 开局后又编译了着色器')
      assert.deepEqual([r.before, r.after], [result.first[0].before, r.before], r.first + ' 的程序数不同')
    }
  }

  // The same questions for each light and for each side.
  const survey = (list, name) =>
    p
      .evaluate(
        ({ list, ids }) => {
          const { lab } = window,
            rows = []
          for (const { name, hour, view } of list) {
            lab.stage(hour)
            lab.view(view)
            const mask = lab.mask(),
              frames = ids.map(id => lab.frame(id))
            const apart = []
            for (let i = 0; i < ids.length; i++)
              for (let j = i + 1; j < ids.length; j++)
                apart.push([ids[i] + '与' + ids[j], +lab.apart(frames[i], frames[j], mask).toFixed(2)])
            rows.push({
              name,
              apart,
              looks: frames.map((f, i) => ({
                id: ids[i],
                warmth: lab.warmth(f, mask),
                ...lab.measure(f, mask)
              }))
            })
          }
          return rows
        },
        { list, ids: coatNames }
      )
      .then(rows => {
        for (const row of rows) {
          const night = row.name === '月夜',
            far = row.name === '远看'
          console.log(name, row.name, row.apart.map(a => a.join(' ')).join(' · '))
          for (const [pair, value] of row.apart)
            assert.ok(value > (night ? 1.6 : 3.2), `${row.name} ${pair} 太像 ${value}`)
          for (const s of row.looks) {
            const text = `${row.name} ${s.id} ${JSON.stringify(s)}`
            console.log(
              '  ',
              s.id,
              '毛',
              s.coat.toFixed(1),
              '背景',
              s.ground.toFixed(1),
              '起伏',
              s.form.toFixed(1)
            )
            assert.ok(s.pixels > (far ? 700 : 5000), '小猫太小 ' + text)
            assert.ok(s.coat < (night ? 50 : 78), '黑毛发灰 ' + text)
            assert.ok(s.ground - s.coat > (night ? 22 : 30), '轮廓与背景分不开 ' + text)
            assert.ok(s.form > (night ? 5 : 11), '看不出厚度 ' + text)
          }
        }
        return rows
      })

  if (part('天气')) {
    const rows = await survey(
      hours.map(hour => ({ name: hour[0], hour, view: views.正面 })),
      '天气'
    )
    // The default takes the most from the light: warmer at dusk than in the
    // rain. Seen from the front the low sun stands behind the kitten, so this
    // looks at the flank it shines on.
    const sides = await p.evaluate(
      ({ list, ids, view }) => {
        const { lab } = window
        return list.map(hour => {
          lab.stage(hour)
          lab.view(view)
          const mask = lab.mask()
          return Object.fromEntries(ids.map(id => [id, lab.warmth(lab.frame(id), mask)]))
        })
      },
      { list: [hours[1], hours[2]], ids: coatNames, view: [-60, 9, 5.6] }
    )
    const follows = Object.fromEntries(coatNames.map(id => [id, +(sides[1][id] - sides[0][id]).toFixed(3)]))
    console.log('受光一侧从山雨到夕照变暖', follows)
    assert.ok(follows[defaultCoat] > 0.03 && follows[defaultCoat] > follows.色块, '融景没有跟着天色变')
    result.weather = { rows, follows }
    const picture = await p.evaluate(
      ({ hours, ids, view }) => {
        const { lab } = window
        let last = ''
        return lab.grid(
          hours.map(h => h[0]),
          ids,
          (name, id) => {
            if (name !== last) {
              lab.stage(hours.find(h => h[0] === name))
              lab.view(view)
              last = name
            }
            lab.frame(id)
          }
        )
      },
      { hours, ids: coatNames, view: views.正面 }
    )
    sheet('天气对照', picture)
  }

  if (part('视角')) {
    result.views = await survey(
      Object.entries(views).map(([name, view]) => ({ name, hour: hours[0], view })),
      '视角'
    )
    const picture = await p.evaluate(
      ({ views, ids, hour }) => {
        const { lab } = window
        lab.stage(hour)
        return lab.grid(Object.keys(views), ids, (name, id) => {
          lab.view(views[name])
          lab.frame(id)
        })
      },
      { views, ids: coatNames, hour: hours[0] }
    )
    sheet('视角对照', picture)
  }

  if (part('画风')) {
    // The garden's own looks work on the finished picture. None of them may
    // swallow the kitten, nor draw its ink lines along the steps of the coat.
    const styles = await p.evaluate(
      ({ ids, looks, hour, view }) => {
        const w = window.meadow,
          { lab } = window
        lab.stage(hour)
        lab.view(view)
        const mask = lab.mask(),
          { width } = w.renderer.domElement
        const inside = i => {
          for (const d of [1, 5, 9])
            if (!(mask[i - d] && mask[i + d] && mask[i - d * width] && mask[i + d * width])) return false
          return true
        }
        const core = [...mask.keys()].filter(i => mask[i] && inside(i))
        const rows = []
        for (const look of looks) {
          w.setStyle(look)
          for (const id of ids) {
            const f = lab.frame(id)
            // Thin dark lines on the body: darker than both sides by a good deal.
            let lines = 0
            for (const i of core) {
              const v = lab.lum(f.data, 4 * i)
              const across = d => Math.min(lab.lum(f.data, 4 * (i - d)), lab.lum(f.data, 4 * (i + d))) - v
              if (Math.max(across(3), across(3 * width)) > 16) lines++
            }
            rows.push({ look, id, lines: lines / core.length, ...lab.measure(f, mask) })
          }
        }
        w.setStyle('绘本')
        return rows
      },
      { ids: coatNames, looks: renderLooks, hour: hours[0], view: views.侧后 }
    )
    for (const s of styles) {
      console.log(
        s.look,
        s.id,
        '毛',
        s.coat.toFixed(1),
        '背景',
        s.ground.toFixed(1),
        '细黑线',
        s.lines.toFixed(4)
      )
    }
    result.styles = styles
    const picture = await p.evaluate(
      ({ ids, looks, hour, view }) => {
        const w = window.meadow,
          { lab } = window
        lab.stage(hour)
        lab.view(view)
        const url = lab.grid(looks, ids, (look, id) => {
          w.setStyle(look)
          lab.frame(id)
        })
        w.setStyle('绘本')
        return url
      },
      { ids: coatNames, looks: renderLooks, hour: hours[0], view: views.正面 }
    )
    sheet('画风对照', picture)
    for (const s of styles) {
      const plain = styles.find(r => r.look === s.look && r.id === '柔光')
      // 水彩 washes out every dark tone. There the look of 0.5 itself stands only
      // 24.5 levels off the ground; elsewhere it is 33 or more.
      const apart = r => r.ground - r.coat
      assert.ok(apart(s) > Math.min(24, apart(plain) - 3), `${s.look} ${s.id} 与背景分不开`)
      // 彩铅 has gaps between its own strokes.
      if (s.id !== '彩铅')
        assert.ok(s.lines < plain.lines + 0.012, `${s.look} ${s.id} 身上多出描线 ${s.lines}`)
    }
  }

  if (part('笔触')) {
    // Take the marks alone, as the difference to the same coat without them.
    // Follow points of the skin from one direction of the lens to another. The
    // same place on the screen instead serves as the counter-test.
    const marks = await p.evaluate(
      ({ hour, looks }) => {
        const w = window.meadow,
          { lab } = window,
          { mesh, skin } = w.cat,
          rows = []
        lab.stage(hour)
        const { position, normal } = mesh.geometry.attributes,
          V = mesh.position.constructor,
          count = Math.floor(position.count / 3)
        const take = (yaw, zoom) => {
          const { value } = skin.uniforms.coatMark,
            kept = value.clone()
          lab.view([yaw, 9, zoom])
          const camera = w.rig.camera
          const shot = () => {
            w.renderer.render(w.scene, camera)
            return lab.read()
          }
          const drawn = shot()
          value.y = value.z = value.w = 0
          const bare = shot()
          value.copy(kept)
          const { width, height } = drawn,
            u = new V(),
            n = new V(),
            eye = new V()
          const mark = (x, y) => {
            const i = 4 * (x + y * width)
            return lab.lum(drawn.data, i) - lab.lum(bare.data, i)
          }
          // Between the four pixels around the point.
          const read = ([x, y]) => {
            const i = Math.floor(x),
              j = Math.floor(y),
              [s, t] = [x - i, y - j]
            return (
              (mark(i, j) * (1 - s) + mark(i + 1, j) * s) * (1 - t) +
              (mark(i, j + 1) * (1 - s) + mark(i + 1, j + 1) * s) * t
            )
          }
          const points = Array.from({ length: count }, (_, k) => {
            u.fromBufferAttribute(position, 3 * k).applyMatrix4(mesh.matrixWorld)
            n.fromBufferAttribute(normal, 3 * k).transformDirection(mesh.matrixWorld)
            if (n.dot(eye.copy(camera.position).sub(u).normalize()) < 0.55) return null
            u.project(camera)
            const at = [(u.x * 0.5 + 0.5) * width - 0.5, (u.y * 0.5 + 0.5) * height - 0.5]
            if (at[0] < 1 || at[1] < 1 || at[0] >= width - 2 || at[1] >= height - 2) return null
            if (lab.lum(bare.data, 4 * (Math.round(at[0]) + Math.round(at[1]) * width)) > 110) return null
            return { at, mark: read(at) }
          })
          return { points, read }
        }
        const mean = row => row.reduce((s, v) => s + v, 0) / row.length,
          spread = row => Math.sqrt(mean(row.map(v => (v - mean(row)) ** 2)))
        const alike = (f, g) => {
          const [a, b] = [mean(f), mean(g)]
          return mean(f.map((v, i) => (v - a) * (g[i] - b))) / (spread(f) * spread(g))
        }
        const pairs = (one, two) =>
          one.points.flatMap((a, k) =>
            a && two.points[k] ? [[a.mark, two.points[k].mark, two.read(a.at)]] : []
          )
        const column = (list, i) => list.map(q => q[i])
        for (const id of looks) {
          w.coat.set(id)
          const list = pairs(take(118, 4.6), take(134, 4.6))
          const row = {
            id,
            points: list.length,
            strength: spread(column(list, 0)),
            skin: alike(column(list, 0), column(list, 1)),
            screen: alike(column(list, 0), column(list, 2)),
            turning: []
          }
          // A slow turn, near and far: what a point of the skin sees change from
          // one picture to the next, in levels of 255.
          for (const zoom of [4.6, 8, 14, 22]) {
            let last
            const steps = []
            for (let i = 0; i < 5; i++) {
              const next = take(118 + 0.4 * i, zoom)
              if (last) steps.push(...pairs(last, next))
              last = next
            }
            row.turning.push({
              zoom,
              strength: spread(column(steps, 0)),
              change: spread(steps.map(q => q[1] - q[0]))
            })
          }
          rows.push(row)
        }
        return rows
      },
      { hour: hours[0], looks: ['融景', '彩铅'] }
    )
    for (const r of marks) {
      console.log(
        '笔触',
        r.id,
        r.points,
        '点',
        '浓淡',
        r.strength.toFixed(1),
        '随皮肤',
        r.skin.toFixed(3),
        '随屏幕',
        r.screen.toFixed(3)
      )
      for (const t of r.turning)
        console.log('  距离', t.zoom, '浓淡', t.strength.toFixed(2), '每次微转的变化', t.change.toFixed(2))
      // Measured: 2.3 levels at most, close up. Lines that ran through noise far
      // away would change by as much as they are strong, 15 levels.
      for (const t of r.turning) assert.ok(t.change < 4, r.id + ' 转镜时笔触在皮肤上闪 ' + JSON.stringify(t))
      assert.ok(r.points > 600 && r.strength > 0.8, r.id + ' 看不出笔触 ' + JSON.stringify(r))
      assert.ok(r.skin > 0.5 && r.skin > r.screen + 0.3, r.id + ' 的笔触没有贴在毛上 ' + JSON.stringify(r))
    }
    // Small turns of the lens: how many pixels of the fur jump.
    const calm = await p.evaluate(
      ({ hour, ids }) => {
        const { lab } = window
        lab.stage(hour)
        return [5.6, 11, 18].map(zoom => {
          const jumps = ids.map(() => 0)
          let n = 0,
            last = null
          for (let i = 0; i < 9; i++) {
            lab.view([30 + 0.35 * i, 12, zoom])
            const mask = lab.mask(),
              frames = ids.map(id => lab.frame(id).data)
            if (last)
              for (let j = 0; j < mask.length; j++)
                if (mask[j] && last.mask[j]) {
                  n++
                  frames.forEach((data, k) => {
                    jumps[k] += Math.abs(lab.lum(data, 4 * j) - lab.lum(last.frames[k], 4 * j)) > 30
                  })
                }
            last = { frames, mask }
          }
          return { zoom, share: Object.fromEntries(ids.map((id, k) => [id, jumps[k] / n])) }
        })
      },
      { hour: hours[0], ids: coatNames }
    )
    for (const { zoom, share } of calm) {
      console.log(
        '慢转镜头时跳变的像素 距离',
        zoom,
        coatNames.map(id => id + ' ' + (100 * share[id]).toFixed(2) + '%').join(' · ')
      )
      for (const id of coatNames)
        assert.ok(share[id] < share.柔光 + 0.025, id + ' 转镜时闪烁 ' + JSON.stringify(share))
    }
    result.marks = { marks, calm }
  }

  if (part('眼睛')) {
    // Shrink the pupil and take the difference: what turned white is the pupil.
    const eyes = await p.evaluate(
      ({ hours, ids }) => {
        const w = window.meadow,
          { lab } = window,
          u = w.cat.skin.uniforms,
          rows = []
        for (const hour of hours) {
          lab.stage(hour)
          for (const yaw of [0, 38]) {
            lab.view([yaw, 3, 4])
            for (const id of ids) {
              w.coat.set(id)
              w.draw(0, true)
              const paint = size => {
                if (size) u.face_look.value.x = size
                w.renderer.render(w.scene, w.rig.camera)
                return lab.read()
              }
              const full = paint(0),
                tiny = paint(0.05),
                { width } = full
              const change = i => lab.lum(tiny.data, 4 * i) - lab.lum(full.data, 4 * i) > 40
              let n = 0,
                pupil = 0,
                white = 0,
                worst = 0
              for (let i = 3 * width; i < full.data.length / 4 - 3 * width; i++) {
                if (![i, i - 2, i + 2, i - 2 * width, i + 2 * width].every(change)) continue
                const v = lab.lum(full.data, 4 * i)
                n++
                pupil += v
                white += lab.lum(tiny.data, 4 * i)
                worst = Math.max(worst, v)
              }
              rows.push({ hour: hour[0], yaw, id, n, pupil: pupil / n, white: white / n, worst })
            }
          }
        }
        return rows
      },
      { hours, ids: coatNames }
    )
    for (const r of eyes) {
      const text = JSON.stringify(r)
      assert.ok(r.n > 300, '眼区过小 ' + text)
      assert.ok(r.pupil < 35 && r.worst < 79, '瞳孔发灰 ' + text)
      assert.ok(r.white - r.pupil > 60, '眼白和瞳孔分不开 ' + text)
    }
    for (const id of coatNames) {
      const list = eyes.filter(r => r.id === id)
      console.log(
        '眼睛',
        id,
        '瞳孔最亮',
        Math.max(...list.map(r => r.pupil)).toFixed(1),
        '眼白最暗',
        Math.min(...list.map(r => r.white)).toFixed(1)
      )
    }
    result.eyes = eyes
  }

  if (part('设置')) {
    // The page people open, with its clock running. By hand and by keyboard,
    // kept through a reload, left alone by a check page.
    const url = pathToFileURL(page('game')).href,
      key = 'kitten.coat.06'
    const visit = async ({ width = 1280, height = 800, touch = false, before, query = '', context } = {}) => {
      const c =
        context ??
        (await b.newContext({
          viewport: { width, height },
          offline: true,
          hasTouch: touch,
          isMobile: touch,
          reducedMotion: 'reduce'
        }))
      if (before) await c.addInitScript(before)
      const q = await c.newPage()
      monitor(q, { errors, remote })
      await q.goto(url + query)
      await q.waitForSelector('#stage[data-ready=true]')
      return { q, c }
    }
    const snap = async (q, name) => {
      if (capture(name)) await screenshot(q, { path: path.join(mkdir(shots), name + '.png') })
    }
    const now = q =>
      q.evaluate(k => [meadow.coat.id, localStorage.getItem(k), meadow.cat.skin.uniforms.painted.value], key)
    const radio = (q, id) => q.getByRole('radio', { name: new RegExp('^' + id) })

    const { q, c } = await visit()
    assert.deepEqual(await now(q), [defaultCoat, null, 1])
    await q.keyboard.press('KeyT')
    assert.equal(await q.locator('input[name=coat]').count(), coatNames.length)
    assert.ok(await radio(q, defaultCoat).isChecked())
    await q.locator('.coats').scrollIntoViewIfNeeded()
    await snap(q, '设置 · 默认')
    await q.locator('.coatCard', { hasText: '色块' }).click()
    assert.deepEqual(await now(q), ['色块', '色块', 1], '点整张卡片应立刻换上')
    await q.keyboard.press('ArrowRight')
    assert.deepEqual(await now(q), ['彩铅', '彩铅', 1], '方向键应能接着换')
    assert.ok(await radio(q, '彩铅').isChecked())
    await snap(q, '设置 · 彩铅')
    await q.reload()
    await q.waitForSelector('#stage[data-ready=true]')
    assert.deepEqual(await now(q), ['彩铅', '彩铅', 1], '重新打开没有记住')
    await q.keyboard.press('KeyT')
    await radio(q, '柔光').check()
    assert.deepEqual(await now(q), ['柔光', '柔光', 0])
    const { q: check } = await visit({ query: '?test=1', context: c })
    assert.deepEqual(await now(check), [defaultCoat, '柔光', 1], '检查页不该读取玩家的选择')
    await c.close()

    const { q: shut, c: d } = await visit({
      before: () => {
        Storage.prototype.setItem = () => {
          throw new DOMException('full', 'QuotaExceededError')
        }
      }
    })
    await shut.keyboard.press('KeyT')
    await radio(shut, '色块').check()
    assert.match(await shut.locator('#coatNote').innerText(), /不让保存/)
    assert.equal((await now(shut))[0], '色块')
    await d.close()

    const { q: phone, c: e } = await visit({ width: 390, height: 844, touch: true })
    const layouts = []
    for (const [width, height] of [
      [390, 844],
      [320, 640],
      [480, 320]
    ]) {
      await phone.setViewportSize({ width, height })
      await phone.locator('#tuneButton').tap()
      await phone.locator('.coats').scrollIntoViewIfNeeded()
      const cards = await phone.locator('.coatCard').evaluateAll(els =>
        els.map(el => {
          const r = el.getBoundingClientRect()
          return { x: r.x, right: r.right, height: r.height, over: el.scrollWidth - el.clientWidth }
        })
      )
      const over = await phone.locator('#sheet').evaluate(el => el.scrollWidth - el.clientWidth)
      const text = width + '×' + height + JSON.stringify({ cards, over })
      assert.ok(over <= 1 && cards.every(r => r.x >= 0 && r.right <= width && r.over <= 0), text)
      assert.ok(
        cards.every(r => r.height >= 44),
        text
      )
      await snap(phone, `设置 · 窄屏 ${width}`)
      await phone.locator('.coatCard', { hasText: '彩铅' }).tap()
      assert.equal((await now(phone))[0], '彩铅')
      await phone.locator('.coatCard', { hasText: '融景' }).tap()
      await phone.locator('#close').tap()
      layouts.push([width, height, Math.round(cards[0].height)])
    }
    await e.close()
    console.log('设置 点选、键盘、重载、不能保存与窄屏', JSON.stringify(layouts))
    result.settings = layouts
  }
  assert.deepEqual([errors, remote], [[], []])
  if (file) writeJson(file, result)
  console.log('小猫画法通过')
} finally {
  await b.close()
}
