// The things in the yard as they are drawn: lit with the garden by day and by
// night, a ring for the player that never dims and never shows in the pond, and
// one single windfall from the twig to the last bite.
//   node tests/render/playthings.mjs [report.json] [受光|倒影|落果]
import assert from 'node:assert/strict'
import { writeJson } from '#tools/lib/paths.mjs'
import { gifts, offerTools, openOffers } from '#tests/support/offers.mjs'

const args = process.argv.slice(2),
  parts = args.filter(a => ['受光', '倒影', '落果'].includes(a)),
  output = args.find(a => a.endsWith('.json')),
  wanted = part => !parts.length || parts.includes(part),
  report = {}
const { p, b, errors, remote, snap } = await openOffers({
  width: 1000,
  height: 660,
  query: 'test=1&view=near&sync=1'
})
const { flush, card, clear, rest } = offerTools(p)

try {
  await p.evaluate(() => {
    const w = window.meadow,
      gl = w.renderer.getContext()
    window.lab = {
      sky(time, more = {}) {
        const now = {
          preset: '晴夏',
          power: 0.4,
          direction: 23,
          cycle: false,
          season: '随天气',
          time,
          ...more
        }
        w.env.air.reset(now)
      },
      frame() {
        w.draw(0, true)
        const width = gl.drawingBufferWidth,
          height = gl.drawingBufferHeight,
          data = new Uint8Array(width * height * 4)
        gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data)
        return { data, width, height }
      },
      lum: (d, i) => 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2],
      linear: v => (v <= 10 ? v / 3295 : ((v / 255 + 0.055) / 1.055) ** 2.4)
    }
  })

  if (wanted('受光')) {
    // Each thing alone on a clear ground, the same way as the trees and walls
    // in tests/render/nightfall.mjs, so both can be held against each other.
    const share = await p.evaluate(gifts => {
      const w = window.meadow,
        { lab } = window,
        { st } = w.kit
      gifts.forEach((kind, i) => {
        w.step(20, {})
        const a = st.yaw + 0.52 * (i - 2.5)
        const g = w.env.life.offer(w.kit, {
          kind,
          x: st.x + 1.9 * Math.sin(a),
          y: st.y,
          z: st.z + 1.9 * Math.cos(a),
          power: 0.1,
          source: 'player'
        })
        if (!g) throw Error('放不下 ' + kind)
      })
      w.step(240, {})
      Object.assign(w.rig, { angle: 0.7, zoom: 8, hard: true })
      w.flush(1, {})
      const masks = new Map(),
        out = {}
      w.scene.traverse(o => o.isLight || masks.set(o, o.layers.mask))
      const things = new Map(
        gifts.map(kind => [kind, w.actors.children.filter(o => o.name === '投放 · ' + kind && o.visible)])
      )
      for (const [kind, list] of things)
        if (list.length !== 1) throw Error(kind + ' 画了 ' + list.length + ' 份')
      // What stands around them, for comparison.
      const around = w.scene.children.filter(o => !o.isLight && o.visible && o !== w.actors)
      for (const [i, o] of around.entries()) things.set('景物 ' + (o.name || o.type + i), [o])
      w.rig.halo = '透明'
      for (const time of ['白天', '夜晚']) {
        lab.sky(time)
        w.env.air.glow = w.env.air.haze = 0
        for (const [name, list] of things) {
          for (const [o] of masks) o.layers.disableAll()
          for (const o of list) o.traverse(m => masks.has(m) && (m.layers.mask = masks.get(m)))
          const { data } = lab.frame()
          let n = 0,
            sum = 0
          for (let i = 0; i < data.length; i += 4)
            if (data[i + 3] === 255) {
              n++
              sum += lab.linear(lab.lum(data, i))
            }
          ;(out[name] ??= {})[time] = [n, sum / Math.max(1, n)]
        }
      }
      for (const [o, mask] of masks) o.layers.mask = mask
      w.rig.halo = '留白'
      return Object.entries(out)
        .filter(([, r]) => r.白天[0] > 150 && r.夜晚[0] > 150)
        .map(([name, r]) => ({ name, pixels: r.白天[0], share: r.夜晚[1] / r.白天[1] }))
    }, gifts)
    const mine = share.filter(r => gifts.includes(r.name)),
      rest = share
        .filter(r => !gifts.includes(r.name))
        .map(r => r.share)
        .sort((a, b) => a - b),
      middle = rest[rest.length >> 1]
    assert.equal(mine.length, gifts.length, '有道具没有画出来')
    assert.ok(rest.length >= 4)
    for (const r of mine)
      assert.ok(
        r.share > middle / 2.2 && r.share < middle * 2.2,
        `${r.name} 夜里保留 ${r.share}，景物为 ${middle}`
      )
    report.夜间保留亮度 = Object.fromEntries(mine.map(r => [r.name, +r.share.toFixed(3)]))
    report.夜间保留亮度.景物中位 = +middle.toFixed(3)
    console.log('✓ 道具随院子受光', JSON.stringify(report.夜间保留亮度))

    // The ring is a sign for the player. Night does not paint over it.
    await clear()
    await p.evaluate(() => {
      const w = window.meadow
      w.rig.reset()
      w.flush(8, {})
    })
    const ring = {}
    for (const time of ['白天', '夜晚']) {
      await p.evaluate(time => {
        window.lab.sky(time)
        window.meadow.flush(2, {})
      }, time)
      const from = await card('纸团')
      await p.mouse.move(...from)
      await p.mouse.down()
      await p.mouse.move(690, 500, { steps: 6 })
      await new Promise(done => setTimeout(done, 120))
      ring[time] = await p.evaluate(() => {
        const { lab, meadow: w } = window,
          root = w.actors.getObjectByName('投放 · 预览'),
          { air } = w.env
        const pair = () => {
          const { data: on } = lab.frame()
          root.visible = false
          const { data: off } = lab.frame()
          root.visible = true
          const list = []
          for (let i = 0; i < on.length; i += 4) {
            const far =
              Math.abs(on[i] - off[i]) + Math.abs(on[i + 1] - off[i + 1]) + Math.abs(on[i + 2] - off[i + 2])
            if (far > 12) list.push([lab.lum(on, i), lab.lum(off, i), on[i], on[i + 1], on[i + 2]])
          }
          return list.sort((a, b) => b[0] - a[0])
        }
        // In the garden, with everything that lies between.
        const seen = pair(),
          bright = seen.slice(0, Math.ceil(seen.length * 0.15)),
          gap = bright.reduce((sum, r) => sum + r[0] - r[1], 0) / bright.length
        // The sign alone. Low fog lies over the whole picture and has tests of
        // its own, so it is left out here.
        const masks = new Map(),
          { haze, glow } = air
        w.scene.traverse(o => o.isLight || masks.set(o, o.layers.mask))
        for (const [o] of masks) o.layers.disableAll()
        root.traverse(o => o.isMesh && !o.castShadow && (o.layers.mask = masks.get(o)))
        air.haze = air.glow = 0
        const own = pair()[0].slice(2)
        Object.assign(air, { haze, glow })
        for (const [o, mask] of masks) o.layers.mask = mask
        return { pixels: seen.length, gap, own }
      })
      await flush()
      await snap('落点圈 ' + time)
      await p.keyboard.press('Escape')
      await p.mouse.up()
    }
    const { 白天: day, 夜晚: night } = ring
    assert.ok(day.pixels > 400 && night.pixels > 400, JSON.stringify(ring))
    for (let i = 0; i < 3; i++)
      assert.ok(Math.abs(day.own[i] - night.own[i]) <= 3, '夜色改了落点圈的颜色 ' + JSON.stringify(ring))
    assert.ok(night.gap >= day.gap, '夜里落点圈不如白天清楚 ' + JSON.stringify(ring))
    report.落点圈 = {
      白天: { 自身颜色: day.own.join(), 与草地的亮度差: Math.round(day.gap) },
      夜晚: { 自身颜色: night.own.join(), 与草地的亮度差: Math.round(night.gap) }
    }
    console.log('✓ 落点圈不受夜色影响', JSON.stringify(report.落点圈))
  }

  if (wanted('倒影')) {
    await p.evaluate(() => {
      const w = window.meadow
      window.lab.sky('白天')
      w.offers.cancel()
      // The pond is only mirrored for a kitten that is near the bank.
      w.kit.reset({ x: -8, z: 13.6, yaw: Math.PI })
      w.rig.reset()
      Object.assign(w.rig, { yaw: 0, angle: 0.42, zoom: 11, hard: true })
      w.flush(8, {})
      const { st } = w.kit
      w.env.life.offer(w.kit, { kind: '纸团', x: st.x + 2, y: st.y, z: st.z, power: 0.1, source: 'player' })
      w.step(30, {})
      w.env.life.offer(w.kit, {
        kind: '鱼干',
        x: st.x - 4,
        y: st.y,
        z: st.z - 6,
        power: 0.1,
        source: 'player'
      })
      w.flush(300, {})
    })
    const from = await card('鱼干')
    await p.mouse.move(...from)
    await p.mouse.down()
    await p.mouse.move(690, 500, { steps: 6 })
    await rest(120)
    await flush()
    await snap('溪边')
    const seen = await p.evaluate(() => {
      const w = window.meadow,
        { rt } = w.land.pond.mirror,
        root = w.actors.getObjectByName('投放 · 预览'),
        count = { 预览_画面: 0, 预览_倒影: 0, 实物_倒影: 0 },
        undo = []
      const watch = (mesh, name) => {
        const { onBeforeRender } = mesh
        mesh.onBeforeRender = function (...a) {
          const where = w.renderer.getRenderTarget() === rt ? '_倒影' : '_画面'
          if (name + where in count) count[name + where]++
          return onBeforeRender.apply(this, a)
        }
        undo.push(() => (mesh.onBeforeRender = onBeforeRender))
      }
      root.traverse(m => m.isMesh && watch(m, '预览'))
      const real = w.actors.children.find(o => o.name === '投放 · 纸团' && o.visible)
      real.frustumCulled = false
      watch(real, '实物')
      for (let i = 0; i < 3; i++) w.draw(0.1, true)
      for (const f of undo) f()
      real.frustumCulled = true
      return count
    })
    await p.keyboard.press('Escape')
    await p.mouse.up()
    assert.ok(seen.预览_画面 > 0 && seen.实物_倒影 > 0, '没有画到倒影 ' + JSON.stringify(seen))
    assert.equal(seen.预览_倒影, 0, '落点圈照进了水里')
    report.倒影 = seen
    console.log('✓ 倒影里有实物，没有落点圈', JSON.stringify(seen))
    await clear()
  }

  if (wanted('落果')) {
    const fruit = await p.evaluate(async () => {
      const { K } = await import('kitten/game/world/terrain/units.mjs')
      const w = window.meadow,
        { q } = w.env.life,
        { orchard } = w.env.canopy.seasons
      window.lab.sky('白天', { preset: '金秋' })
      w.flush(4, {})
      let trip = null
      w.scene.traverse(o => (trip ??= o.geometry?.attributes?.trip))
      if (!trip) throw Error('找不到果树的果实')
      const own = () =>
        w.actors.children.filter(
          o =>
            o.name === '投放 · 落果' ||
            (o.name.startsWith('投放 · ') && o.isMesh && !o.isInstancedMesh && o.visible)
        ).length
      const out = { checks: 0, falling: 0, doubles: 0, apart: 0, drawn: 0, extra: 0 }
      const look = () => {
        w.draw(0, true)
        const list = q.gifts.filter(g => g.source === 'tree'),
          ids = list.map(g => g.id)
        out.checks++
        out.doubles += ids.length - new Set(ids).size
        out.extra += own()
        for (const g of list) {
          const f = orchard.fruit.find(f => f.id === g.id)
          if (!f) return void out.apart++
          if (!g.settled) out.falling++
          // The one instance of this seat is drawn at the place of the entry.
          const i = f.seat,
            far = Math.hypot(trip.getX(i) - g.x * K, trip.getZ(i) - g.z * K)
          if (trip.getW(i) > 0 && far < 1e-3 * K) out.drawn++
          else out.apart++
        }
      }
      // The next one lets go now instead of within the next forty seconds.
      orchard.due = Math.min(orchard.due, 0.6)
      const before = orchard.serial
      for (let i = 0; i < 260 && orchard.serial === before; i++) w.step(2, {})
      if (orchard.serial === before) throw Error('没有果子落下')
      const id = '落果-' + orchard.serial
      for (let i = 0; i < 160; i++) {
        look()
        if (q.gifts.find(g => g.id === id)?.settled) break
        w.step(6, {})
      }
      const g = q.gifts.find(g => g.id === id),
        { seat } = orchard.fruit.find(f => f.id === id)
      out.settled = g.settled
      g.consumed = true
      out.steps = 0
      while (q.gifts.some(g => g.id === id) && out.steps < 9) {
        w.step(1, {})
        out.steps++
      }
      w.draw(0, true)
      out.left = orchard.fruit.some(f => f.id === id) || trip.getW(seat) > 0
      return out
    })
    assert.ok(fruit.falling > 0 && fruit.settled, JSON.stringify(fruit))
    assert.deepEqual(
      [fruit.doubles, fruit.apart, fruit.extra],
      [0, 0, 0],
      '落果多画或错位 ' + JSON.stringify(fruit)
    )
    assert.ok(fruit.steps <= 2 && !fruit.left, '吃掉后仍留在画面里 ' + JSON.stringify(fruit))
    report.落果 = fruit
    console.log('✓ 落果从枝头到吃完只有一颗', JSON.stringify(fruit))

    // The crown opens for the line of sight. A fruit the kitten walks up to and
    // eats must not open with it: from all sides it stays the whole round thing
    // until the last bite. Its own pixels are held against the disc that a
    // sphere of this size covers in this lens.
    const meal = await p.evaluate(async () => {
      const { K } = await import('kitten/game/world/terrain/units.mjs')
      const { faceSpot } = await import('kitten/game/life/targets.mjs')
      const { hang } = await import('kitten/game/world/trees/fruit-seats.mjs')
      const w = window.meadow,
        { lab } = window,
        { life } = w.env,
        { orchard } = w.env.canopy.seasons
      let mesh
      w.scene.traverse(o => o.geometry?.attributes?.trip && (mesh = o))
      const { trip, seat, look } = mesh.geometry.attributes
      w.kit.reset()
      lab.sky('白天', { preset: '金秋', season: '秋' })
      life.q.needs.hunger = 0.6
      w.step(2, {})
      // Two lie there from the start. It sees both and takes the one it likes.
      const near = life.q.gifts.find(g => g.source === 'tree' && g.settled),
        { d } = w.kit
      const spot = [3.4, 4.2, 5]
        .flatMap(reach => [0, 1, 2, 3, 4, 5].map(a => faceSpot(d, near, reach, a)))
        .find(p => p && d.trail.line(p, faceSpot(d, near, 1.4, p.yaw), 0.05, true))
      if (!spot) throw Error('落果边上没有落脚处')
      d.reset(spot)
      life.command('自主', w.kit)
      let id = null
      const g = () => life.q.gifts.find(g => g.id === id)
      const until = frame => {
        for (let i = 0; i < 1500; i++) {
          const { st } = w.kit,
            eaten = st.id === '进食' && life.q.task?.gift
          if (eaten && st.t >= frame && orchard.fruit.some(f => f.id === eaten)) return void (id ??= eaten)
          w.step(1, {})
        }
        throw Error('没有吃到落果 ' + JSON.stringify([life.q.task, w.kit.st.id, life.q.gifts, life.q.deeds]))
      }
      const aim = (turn, angle, zoom) => {
        Object.assign(w.rig, { yaw: w.kit.st.yaw + turn, angle, zoom, hard: true })
        w.draw(0, true)
      }
      // The place of the disc in the picture, with the lens as it stands.
      const disc = ({ x, y, z, r }, W, H) => {
        const c = w.rig.camera,
          e = c.matrixWorldInverse.elements,
          m = c.projectionMatrix.elements,
          [a, b, h] = [0, 1, 2].map(i => e[i] * x + e[i + 4] * y + e[i + 8] * z + e[i + 12]),
          area =
            (Math.PI * r * r * Math.sqrt(a * a + b * b + h * h - r * r) * m[0] * m[5] * W * H) /
            (4 * (h * h - r * r) ** 1.5),
          R = 1.15 * Math.sqrt(area / Math.PI),
          at = [((m[0] * a) / -h - m[8] + 1) * 0.5 * W, ((m[5] * b) / -h - m[9] + 1) * 0.5 * H]
        return { area, R, at, inside: h < -r && at[0] > R && at[1] > R && at[0] < W - R && at[1] < H - R }
      }
      const body = i => {
        const off = trip.getW(i) > 0
        return Object.fromEntries([
          ...['X', 'Y', 'Z'].map(k => [k.toLowerCase(), (off ? trip : seat)['get' + k](i)]),
          ['r', seat.getW(i)]
        ])
      }
      const count = ({ data, width, height }, spot, hit) => {
        const { area, R, at, inside } = disc(spot, width, height)
        if (!inside) return null
        let n = 0
        for (let y = Math.floor(at[1] - R); y <= at[1] + R; y++)
          for (let x = Math.floor(at[0] - R); x <= at[0] + R; x++)
            if (Math.hypot(x - at[0], y - at[1]) < R && hit(data, 4 * (y * width + x))) n++
        return n / area
      }
      const alone = i => {
        const masks = new Map()
        w.scene.traverse(o => o.isLight || masks.set(o, o.layers.mask))
        for (const [o] of masks) o.layers.disableAll()
        mesh.layers.mask = masks.get(mesh)
        w.rig.halo = '透明'
        const share = count(lab.frame(), body(i), (d, k) => d[k + 3] > 127)
        for (const [o, mask] of masks) o.layers.mask = mask
        w.rig.halo = '留白'
        return share
      }
      until(25)
      const f = orchard.fruit.find(f => f.id === id),
        out = { views: 0, least: 9 }
      const round = () => {
        for (const [angle, zoom] of [
          [0.233, 7.8],
          [0.3, 26]
        ])
          for (let i = 0; i < 8; i++) {
            aim((i * Math.PI) / 4, angle, zoom)
            const share = alone(f.seat)
            if (share === null) continue
            out.views++
            out.least = Math.min(out.least, share)
          }
      }
      round()
      // In the full picture, next to the lowered head.
      aim(1.21, 0.233, 7.8)
      const on = lab.frame(),
        place = body(f.seat)
      f.gone = 1 - 1e-4
      const off = lab.frame()
      f.gone = 0
      out.beside = count(
        on,
        place,
        (d, k) =>
          Math.abs(d[k] - off.data[k]) +
            Math.abs(d[k + 1] - off.data[k + 1]) +
            Math.abs(d[k + 2] - off.data[k + 2]) >
          24
      )
      // The very same place seen from the front, for a fruit of the crown: that
      // one still draws back, or this check would prove nothing.
      aim(0, 0.233, 7.8)
      out.front = alone(f.seat)
      const twig = Array.from({ length: look.count }, (_, i) => i).find(
          i => look.getY(i) < hang && trip.getW(i) === -1
        ),
        home = [seat.getX(twig), seat.getY(twig), seat.getZ(twig)]
      seat.setXYZ(twig, place.x, place.y, place.z)
      seat.needsUpdate = true
      f.gone = 1 - 1e-4
      out.foliage = alone(twig)
      f.gone = 0
      seat.setXYZ(twig, ...home)
      seat.needsUpdate = true
      // Along the line from the lens to the kitten. Within reach it is whole,
      // right before the lens it leaves the view to the kitten altogether.
      const eye = w.rig.camera.position.clone().divideScalar(K),
        c = w.params.u.sightAt.value.clone().divideScalar(K),
        { x, y, z } = f
      const along = t => {
        Object.assign(f, {
          x: eye.x + (c.x - eye.x) * t,
          y: eye.y + (c.y - eye.y) * t,
          z: eye.z + (c.z - eye.z) * t
        })
        return alone(f.seat)
      }
      out.line = [0.75, 0.55, 0.24].map(along)
      Object.assign(f, { x, y, z })
      until(47.6)
      round()
      // Full size in every single picture up to the bite on frame 48.
      out.size = 1
      for (let i = 0; i < 9 && !out.gone; i++) {
        const size = trip.getW(f.seat)
        if (size > 0) out.size = Math.min(out.size, size)
        else out.gone = w.kit.st.t
        w.step(1, {})
        w.draw(0, true)
      }
      out.left = !!g() || trip.getW(f.seat) > 0
      return out
    })
    await snap('吃完落果')
    const told = JSON.stringify(meal)
    assert.ok(meal.views >= 24 && meal.least > 0.88 && meal.front > 0.88, '进食时果子缺了一块 ' + told)
    assert.ok(meal.beside > 0.85, '整幅画面里看不清嘴边的果子 ' + told)
    assert.ok(meal.foliage < 0.5, '树上的果子不再让开视线 ' + told)
    assert.ok(meal.line[0] > 0.88 && meal.line[1] > 0.88, '够得着的果子被提前收走 ' + told)
    assert.ok(meal.line[2] < 0.02, '贴近镜头的果子挡住了小猫 ' + told)
    assert.ok(
      meal.size === 1 && meal.gone >= 48 && meal.gone < 49 && !meal.left,
      '最后一口与画面不同步 ' + told
    )
    report.进食可见 = meal
    console.log('✓ 落果到最后一口都是完整的', told)
  }
  await flush()
  assert.deepEqual(errors, [])
  assert.deepEqual(remote, [])
  if (output) writeJson(output, report)
  console.log('院里物件的画面通过')
} finally {
  await b.close()
}
