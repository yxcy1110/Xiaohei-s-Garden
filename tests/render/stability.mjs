// Temporal regressions are measured on the real offline page. In-memory
// probes never modify source assets or take a dependency on old screenshots.
import assert from 'node:assert/strict'
import { open } from '#tools/qa/browser.mjs'
import { writeJson } from '#tools/lib/paths.mjs'
import { K } from '#game/world/terrain/units.mjs'
import { grassRings } from '#tests/support/grass-rings.mjs'
import { bankView } from '#tests/support/bank-view.mjs'
import { bridgeCase, bridgeView, checkBridge } from '#tests/support/bridge-view.mjs'
import { shore } from '#game/life/targets.mjs'
import { gateView } from '#tests/support/gate-view.mjs'
import { gardenDepth } from '#tests/support/garden-depth.mjs'
import { waterHighlight, lightResponse } from '#tests/support/water-light.mjs'
const { p, b, remote, errors } = await open({ width: 1000, height: 640, query: 'test=1&sync=1&clean=1' })
try {
  const grass = []
  for (const zoom of [42, 74, 140, 304]) {
    const row = await p.evaluate(grassRings, zoom)
    grass.push(row)
    console.log(zoom, '风', row.wind.slice(4, 20).join(' '), '跑', row.run.slice(4, 20).join(' '))
  }
  const depth = await p.evaluate(gardenDepth, K)
  console.log('菜地', depth.list?.map(r => [r.变焦, r.土面像素, r.被抢像素, r.帧间换手]) ?? depth)
  const lake = {}
  for (const view of ['near', 'plan']) {
    const rows = await p.evaluate(waterHighlight, { K, view, sky: '晴夏' })
    const response = (lake[view] = lightResponse(rows, view))
    console.log(
      view,
      '高光',
      response.map(q => q.高光占比).join(' '),
      '相关',
      response.map(q => q.与下一方位相关).join(' ')
    )
  }
  const gates = await p.evaluate(gateView)
  console.log('墨门可见占比', gates.map(g => g.share).join(' '))
  // Start from a fresh light/leaf state after the separate climate probes.
  await p.setViewportSize({ width: 640, height: 440 })
  await p.reload()
  await p.waitForSelector('#stage[data-ready=true]')
  const banks = await p.evaluate(bankView, {
    shore,
    K,
    angles: [-48, 0, 30, 45, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330],
    zooms: [11.72, 5.8, 18]
  })
  const faces = banks.filter(r => r.mouth != null)
  console.log(
    '饮水机位',
    banks.length,
    '最少轮廓',
    Math.min(...banks.map(r => r.share)),
    '嘴边',
    faces.length,
    Math.min(...faces.map(r => r.mouth))
  )
  const bridge = await p.evaluate(bridgeView, { K, ...bridgeCase })
  if (process.argv[2])
    writeJson(process.argv[2], { grass, depth, lake, gates, banks, bridge, errors, remote })
  checkBridge(bridge)
  assert.ok(banks.length === 504 && faces.length > 160, '饮水取景不足')
  assert.ok(
    banks.every(r => r.area > 1400 && r.share > 0.78),
    '岸边遮挡轮廓'
  )
  assert.ok(
    faces.every(r => r.mouth > 0.82),
    '嘴边被景物遮挡'
  )
  assert.ok(banks.reduce((s, r) => s + r.share, 0) / banks.length > 0.95)
  assert.ok(gates.length === 8 && gates.every(r => r.area > 2000 && r.share > 0.815), '门前植被遮挡')
  assert.deepEqual([...errors, ...remote], [])
  for (const row of grass)
    for (const i of [7, 14]) {
      assert.ok(row.run[i] > 0 && row.wind[i] > 0)
      assert.ok(row.motion[i] < 0.63, '固定同帧风场后仍有环 ' + row.zoom + ' / ' + i)
      assert.ok(row.run[i] < row.wind[i] + 0.78, '疾跑出现闪烁圈 ' + row.zoom + ' / ' + i)
    }
  assert.ok(depth.list.every(r => r.土面像素 > 10 && r.被抢像素 === 0 && r.帧间换手 === 0))
  for (const response of Object.values(lake)) {
    const values = response.map(q => q.高光占比)
    assert.ok(Math.max(...values) > 1.2 * Math.min(...values))
    assert.ok(response.some(q => Math.abs(q.与下一方位相关) < 0.6))
  }
} finally {
  await b.close()
}
