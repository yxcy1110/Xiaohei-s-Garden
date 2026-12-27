import { coatNames, coatUniforms } from '#game/character/coat.mjs'
import { screenshot } from '#tools/qa/evidence.mjs'
// Exercise keyboard and pointer input in a completely offline tab.
// Check against the actual display mesh at several sub-frame fractions.
import { open } from '#tools/qa/browser.mjs'
import fs from 'node:fs'
import assert from 'node:assert/strict'
const { p, b, errors, remote } = await open({ width: 1260, height: 822 })
const state = async (t = 0, show = false) =>
  p.evaluate(
    ({ t, show }) => {
      const w = window.meadow,
        k = w.kit
      if (!show) {
        document.getElementById('hud').hidden = true
        w.ui.say('')
      }
      w.flush(t)
      const q = w.env.buddy,
        o = w.friend.mesh,
        m = w.cat
      const c = o.position.clone().set(0, 0, 0),
        a = c.clone()
      for (const i of w.friend.scalp) c.add(a.fromArray(m.pos, i))
      c.divideScalar(w.friend.scalp.length)
        .add(m.mesh.position)
        .applyQuaternion(m.group.quaternion)
        .add(m.group.position)
      const d = o.position
      const pair = w.camera
      const centre = o.getWorldPosition(c.clone()).project(pair)
      return {
        id: k.st.id,
        mode: q.mode,
        state: q.state,
        visible: o.visible,
        doze: q.doze,
        eyes: q.blink,
        hops: q.hops,
        x: centre.x,
        y: centre.y,
        rest: Math.hypot(c.x - d.x, c.z - d.z, c.y - (d.y - o.scale.y + 0.014)),
        w: w.params.u.friendAt.value.w
      }
    },
    { t, show }
  )
try {
  const result = {}
  await p.keyboard.press('t')
  await p.locator('button[data-buddy="独处"]').click()
  result.alone = await state(26, true)
  assert.equal(result.alone.mode, '独处')
  assert.equal(result.alone.visible, false)
  assert.equal(result.alone.w, 0)
  await p.keyboard.press('Escape')
  await p.keyboard.press('Shift+b')
  result.follow = await state(86, true)
  assert.equal(result.follow.mode, '伴行')
  assert.equal(result.follow.visible, true)
  await p.keyboard.press('Shift+b')
  await p.evaluate(() => {
    meadow.rig.yaw = meadow.kit.st.yaw + 0.29
    meadow.rig.zoom = 5.64
    meadow.rig.angle = 0.18
  })
  result.perch = await state(164)
  assert.equal(result.perch.state, '头顶')
  assert.ok(result.perch.rest < 1e-5 && Math.abs(result.perch.y) < 0.91)
  // The companion has its own face and program but borrows the same live
  // holders as the cat. Cycling looks must not allocate any more programs.
  result.coats = await p.evaluate(
    ({ ids, keys }) => {
      const w = window.meadow,
        first = w.coat.id,
        info = w.renderer.info
      const cats = w.cat.skin.uniforms,
        buddy = w.friend.mesh.material
      const before = info.programs.length
      const rows = [...ids, first].map(id => {
        w.coat.set(id)
        w.flush()
        const mesh = w.friend.mesh
        return {
          id: w.coat.id,
          shared: keys.every(k => cats[k] && mesh.material.uniforms[k] === cats[k]),
          stable: mesh.visible && mesh.material === buddy && info.programs.length === before
        }
      })
      return rows
    },
    { ids: coatNames, keys: [...Object.keys(coatUniforms()), 'sunRay', 'sunTint', 'weather', 'albedo'] }
  )
  for (const [i, row] of result.coats.entries()) {
    assert.equal(row.id, coatNames[i] ?? coatNames[0])
    assert.ok(row.shared && row.stable, row.id)
  }
  result.walk = await p.evaluate(() => {
    const w = window.meadow
    let error = 0,
      off = 0
    const c = w.camera.position.clone(),
      a = c.clone(),
      m = w.cat,
      o = w.friend.mesh,
      d = o.position
    for (let i = 0; i < 40; i++) {
      w.step(4, { x: -0.68, z: 0.31 })
      w.cat.mark()
      w.step(1, { x: -0.68, z: 0.31 })
      const alpha = (i % 5) / 4
      m.update(alpha)
      w.friend.update(w.env.buddy)
      if (w.env.buddy.state !== '头顶') off++
      c.set(0, 0, 0)
      for (const k of w.friend.scalp) c.add(a.fromArray(m.pos, k))
      c.divideScalar(w.friend.scalp.length)
        .add(m.mesh.position)
        .applyQuaternion(m.group.quaternion)
        .add(m.group.position)
      error = Math.max(error, Math.hypot(c.x - d.x, c.z - d.z, c.y - (d.y - o.scale.y + 0.014)))
    }
    return { id: w.kit.st.id, error, off }
  })
  assert.ok(result.walk.error < 1e-5)
  assert.equal(result.walk.off, 0)
  await p.keyboard.press('r')
  result.roll = await state(96)
  assert.notEqual(result.roll.state, '头顶')
  await p.evaluate(() => {
    const w = meadow
    w.ui.buddy('伴行')
    w.kit.reset(0)
    w.rig.yaw = w.kit.d.a - 0.24
    w.rig.angle = 0.21
    w.rig.zoom = 5.45
    w.rig.pan = -0.49
  })
  await p.keyboard.press('z')
  result.night = await state(380)
  assert.ok(result.night.doze > 0.92 && result.night.eyes > 0.91 && result.night.state === '落地')
  if (process.argv[3]) await screenshot(p, { path: process.argv[3] })
  assert.deepEqual(errors, [])
  assert.deepEqual(remote, [])
  if (process.argv[2])
    fs.writeFileSync(process.argv[2], JSON.stringify({ result, errors, remote }, null, 1) + '\n')
  console.log(result)
} finally {
  await b.close()
}
