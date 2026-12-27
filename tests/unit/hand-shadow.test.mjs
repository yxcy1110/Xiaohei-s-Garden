import assert from 'node:assert/strict'
import test from 'node:test'
import { Group, Vector3 } from '#three/three.module.js'
import { shadow } from '#game/world/scene.mjs'
import {
  archFloor,
  archHalf,
  bridgeX,
  bridgeZ,
  height,
  smooth,
  stairs,
  start,
  water
} from '#game/world/terrain/terrain.mjs'

// 每次都按未经缓存的地形查询重铺整张网格，连命中时的四爪和强度一起对照。
function check(handset) {
  const actors = new Group(),
    update = shadow(actors, handset),
    [mesh] = actors.children,
    { position } = mesh.geometry.attributes,
    { pins, strength } = mesh.material.uniforms,
    count = handset ? 21 : 33,
    n = count - 1,
    expected = new Float32Array(count * count * 3)
  const g = {
    o: new Vector3(2, 3, -1),
    toWorld(v) {
      return v.set(v.z, v.y, -v.x).add(this.o)
    }
  }
  let frame = 0
  return ({ x, z, y: hint, h = 0, override = false, wet = false }, redraw = true) => {
    frame++
    const footStats = Array.from({ length: 4 }, (_, i) => ({
        x: (i + frame) / 16,
        y: ((i + frame) % 8) / 32,
        z: (i - frame) / 8
      })),
      version = position.version
    update({ g, s: { body: { footStats, h, override } } }, { wet }, { x, y: hint, z })
    assert.equal(position.version, version + Number(redraw))
    assert.deepEqual(
      pins.value.map(p => p.toArray()),
      footStats.map(f => [f.z, 1 - smooth(0.02, 0.31, f.y), -f.x])
    )
    const y = wet ? water : height(x, z, hint),
      elevation = Math.max(0, h + (override ? hint - y : 0)),
      k = 1 + elevation * 0.125
    assert.deepEqual(mesh.position.toArray(), [x, y + 0.019, z])
    assert.equal(strength.value, (0.57 / (1 + 1.56 * elevation)) * (wet ? 0.42 : 1))
    for (let i = 0; i < count; i++)
      for (let j = 0; j < count; j++) {
        const dx = ((j * 2) / n - 1) * k * 2.34,
          dz = ((i * 2) / n - 1) * k * 2.34
        expected.set([dx, Math.max(water, height(x + dx, z + dz, hint)) - y, dz], 3 * (i * count + j))
      }
    assert.deepEqual(position.array, expected)
  }
}

for (const handset of [true, false]) {
  const mode = handset ? '手机' : '电脑'
  test(mode + '站立微动、踏岸与水下同层复用，提起、移动和水面变化重新贴地', () => {
    const draw = check(handset),
      y = height(start.x, start.z)
    draw({ ...start, y })
    draw({ ...start, y: y + 0.001 }, false)
    draw({ ...start, y, h: Number.EPSILON }, false)
    draw({ ...start, y, h: 0.25 })
    draw({ ...start, y: y - 0.002, h: 0.25 }, false)
    draw({ ...start, y: y + 0.3, override: true })
    draw({ ...start, y: y + 0.301, override: true })
    const shore = { x: stairs.x, z: stairs.z, y: water }
    draw(shore)
    draw({ ...shore, wet: true })
    draw({ ...shore, wet: true, y: water - 0.04 }, false)
    draw({ ...shore, wet: true, x: shore.x + 1e-9 })
    draw({ ...shore, wet: true, x: shore.x + 1e-9, z: shore.z - 1e-9 })
  })

  test(mode + '桥上与桥下分层，只有阴影边缘伸进桥洞也要更新', () => {
    const draw = check(handset),
      low = archFloor - 1e-12,
      lowerAtEdge = height(bridgeX, bridgeZ, archFloor) === height(bridgeX, bridgeZ, low)
    for (const z of [bridgeZ, bridgeZ + archHalf + 0.15]) {
      const spot = { x: bridgeX, z }
      draw({ ...spot, y: water, wet: true })
      draw({ ...spot, y: low, wet: true }, false)
      draw({ ...spot, y: archFloor, wet: true }, !lowerAtEdge)
      draw({ ...spot, y: archFloor + 0.001, wet: true }, lowerAtEdge)
      draw({ ...spot, y: low, wet: true })
      draw({ ...spot, y: low })
      draw({ ...spot, y: archFloor }, !lowerAtEdge)
    }
  })
}
