import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isDeepStrictEqual } from 'node:util'
import {
  BoxGeometry,
  BufferAttribute,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  PerspectiveCamera,
  Scene,
  ShaderMaterial,
  Vector3
} from '#three/three.module.js'
import { foreground, manner, overGround } from '#game/world/camera/foreground.mjs'
import { covering, occupancy, probes } from '#game/world/camera/occluder.mjs'
import { CameraRig } from '#game/world/camera/camera-rig.mjs'
import { Environment } from '#game/world/environment.mjs'
import { landUniforms } from '#game/world/lighting/landscape-shader.mjs'
import { courtyard } from '#game/world/courtyard/courtyard.mjs'
import { earth, water, mix, bridgeX, bridgeZ } from '#game/world/terrain/land.mjs'
import { K } from '#game/world/terrain/units.mjs'

const compile = mat => {
  const shader = { uniforms: {}, vertexShader: 'void main() {\n}', fragmentShader: 'void main() {\n}' }
  if (mat.isShaderMaterial)
    Object.assign(shader, { fragmentShader: mat.fragmentShader, uniforms: mat.uniforms })
  mat.onBeforeCompile(shader, null)
  return shader
}
const kitten = (centre, support) => ({
  mesh: { geometry: { boundingSphere: { center: centre } }, matrixWorld: new Matrix4() },
  display: { support: support / K }
})

// 一口柜子大小的方块，底面落在院坝上。
const box = (x, z, material = new MeshLambertMaterial(), size = [8, 12, 4]) =>
  new Mesh(new BoxGeometry(...size).translate(x, 1.65 + size[1] / 2, z), material)

test('只在登记的物体上开视线，重复登记不叠加，阴影材质保持原样', () => {
  const view = foreground(),
    scene = new Scene(),
    shade = new MeshLambertMaterial(),
    cabinet = box(4, -72),
    aside = box(40, -72),
    dish = box(4, -66),
    rock = box(
      4,
      -86,
      new ShaderMaterial({
        fragmentShader: 'varying vec3 p;\n void main(){\n }',
        uniforms: { sun: { value: 1 } },
        lights: true
      })
    )
  cabinet.customDepthMaterial = shade
  scene.add(cabinet, aside, dish, rock)
  const before = shade.onBeforeCompile
  view.add([cabinet, aside, dish], { only: [cabinet, aside], way: () => manner.piece })
  view.add([cabinet])
  view.add([rock], { eye: '(viewMatrix*vec4(p,1.)).xyz', carry: 'varying vec3 p;' })
  assert.equal(shade.onBeforeCompile, before)
  assert.ok(
    isDeepStrictEqual(
      view.list.map(o => o.mesh),
      [cabinet, aside, rock]
    ),
    '登记的遮挡网格或顺序不符'
  )
  // 每个让位的物体多两层薄色和一遍只写深度，食碗没有。
  assert.equal(view.veils.length, 9)
  assert.equal(scene.children.length, 4 + 9)
  for (const o of view.list) {
    const [back, face, sink] = o.glaze
    assert.ok(back.renderOrder < face.renderOrder && face.renderOrder < sink.renderOrder)
    for (const g of [back, face]) assert.ok(g.material.transparent && !g.material.depthWrite)
    assert.ok(sink.material.depthWrite && !sink.material.colorWrite)
    assert.ok(o.glaze.every(g => !g.castShadow && !g.visible && g.matrixWorld === o.mesh.matrixWorld))
  }
  const layers = view.list[2].glaze.map(g => g.material)
  assert.equal(layers[0].uniforms.sun, rock.material.uniforms.sun, '天气要同时到达两份材质')
  assert.ok(rock.material.lights && !layers[2].lights, '只写深度的一遍不接灯光')

  const [a, b, c] = [cabinet, dish, rock].map(m => compile(m.material))
  for (const s of [a, b, c])
    assert.equal(s.fragmentShader.match(/ ?nearSolid\(/g).length, 2, '一处定义，一处调用')
  assert.equal(a.fragmentShader, b.fragmentShader)
  assert.equal(cabinet.material.customProgramCacheKey(), dish.material.customProgramCacheKey())
  assert.notEqual(cabinet.material.customProgramCacheKey(), rock.material.customProgramCacheKey())

  const camera = new PerspectiveCamera(41, 1.6, 0.065, 1750),
    centre = new Vector3(4, 5.8, -58)
  camera.position.set(4, 12, -110)
  camera.lookAt(4, 7, -58)
  camera.updateMatrixWorld()
  view.update(camera, kitten(centre, 1.65), 0)
  const [front, off, stone] = view.list
  assert.ok(front.veil[0] > 0.9 && front.way.z === 1 && front.glaze.every(g => g.visible))
  assert.ok(off.veil[0] === 0 && off.way.z === 0 && !off.glaze.some(g => g.visible), '旁边的家具不受影响')
  assert.ok(stone.veil[0] > 0.9)
  assert.equal(a.uniforms.nearVeil.value, front.veil)
  const lens = a.uniforms.nearLens.value,
    at = a.uniforms.nearAt.value
  // 镜头处为 0，小猫处为 1，中间按视深线性变化。
  const share = z => z * lens.x + lens.y
  assert.ok(Math.abs(share(at.z) - 1) < 1e-9 && Math.abs(share(0)) < 1e-9)
  assert.ok(Math.abs(share(at.z / 2) - 0.5) < 1e-9)
  assert.equal(lens.z, 1)
  assert.equal(c.uniforms.nearLens.value, lens)
  assert.equal(b.uniforms.nearLens.value.z, 0, '食碗不参与')
  view.update(camera, kitten(centre, -3), 0.2)
  assert.ok(lens.z > 0 && lens.z < 1)
  assert.equal(lens.w, water, '游泳时以水面为准')
  view.update(camera, kitten(centre, 1.65), 0.5)
  assert.equal(lens.z, 0, '全景不剔除')
  assert.ok(!view.veils.some(v => v.visible))
  // 镜头进到房间里时整间淡出，由薄色层接手，网点不再出现。
  aside.material.opacity = 0.5
  view.update(camera, kitten(centre, 1.65), 0)
  assert.equal(off.way.w, 0.5)
  assert.ok(off.glaze.every(g => g.visible && g.material.opacity === 1))
  aside.material.opacity = 1
  view.update(camera, kitten(centre, 1.65), 0)
  assert.ok(off.way.w === 1 && !off.glaze.some(g => g.visible))
  // 重新转到柜子背后时逐帧变淡，不是一帧到位。
  let last = 1
  front.veil[0] = 0
  for (let i = 0; i < 90; i++) {
    const was = front.veil[0]
    view.update(camera, kitten(centre, 1.65), 0, 1 / 60)
    last = front.veil[0]
    assert.ok(last >= was && last - was < 0.18, i + ' ' + was + ' ' + last)
  }
  assert.equal(last, 1)
})
test('遮挡按实际形状判断，空当、脚下和身旁的物件不算', () => {
  assert.ok(Math.abs(probes.reduce((s, p) => s + p[2], 0) - 1) < 1e-9)
  const sight = {
      eye: new Vector3(0, 6, 40),
      centre: new Vector3(0, 6, 0),
      right: new Vector3(1, 0, 0),
      up: new Vector3(0, 1, 0),
      radius: 1.5 * K,
      foot: 1.9
    },
    still = new Matrix4(),
    grid = (w, h, d, x, y, z) => occupancy(new BoxGeometry(w, h, d).translate(x, y, z), 0.3)
  const cover = g => covering(g, still, sight)
  assert.ok(Math.abs(cover(grid(12, 12, 1, 0, 6, 20)) - 1) < 1e-9)
  const half = cover(grid(12, 12, 1, 6, 6, 20))
  assert.ok(half > 0.35 && half < 0.65, '挡住半身 ' + half)
  // 墙沿刚碰到外圈，还没挡住身体。
  assert.ok(cover(grid(12, 12, 1, 6 + 1.12 * 0.5 * sight.radius, 6, 20)) < 0.02)
  assert.ok(sight.rim > 0.05 && sight.rim < 0.3, '外圈 ' + sight.rim)
  assert.equal(cover(grid(12, 12, 1, 30, 6, 20)), -1)
  assert.equal(sight.rim, 0)
  assert.equal(cover(grid(12, 12, 1, 0, 6, -20)), -1, '小猫身后')
  assert.equal(cover(grid(2, 2, 1, 0, 6, 0.6)), -1, '贴着身体')
  assert.equal(cover(grid(40, 1, 60, 0, 1, 10)), -1, '脚下的地面')
  assert.equal(cover(grid(0.6, 0.6, 0.6, 1.8, 6, 40)), 0, '贴近镜头但不在视线上')
  // 四条腿的凳子只有腿挡住一小部分，外框却把小猫整个罩住。
  const leg = x => new BoxGeometry(0.5, 12, 0.5).translate(x, 6, 20),
    [p, q] = [leg(-1.6), leg(1.6)]
  const n = p.attributes.position.count,
    frame = new BoxGeometry()
  frame.setAttribute(
    'position',
    new BufferAttribute(new Float32Array([...p.attributes.position.array, ...q.attributes.position.array]), 3)
  )
  frame.setIndex([...p.index.array, ...[...q.index.array].map(i => i + n)])
  const legs = cover(occupancy(frame, 0.3))
  assert.ok(legs > 0 && legs < 0.6, '空当 ' + legs)
  // 物件跟着矩阵走，摇椅和雨棚不必重建格子。
  const moved = covering(grid(12, 12, 1, 0, 6, 20), new Matrix4().makeTranslation(30, 0, 0), sight)
  assert.equal(moved, -1)
})
test('桌面物件与承托它的家具同号，任何一组都落在地上', () => {
  const house = courtyard(new Scene(), landUniforms(new Environment()).u)
  let groups = 0
  for (const mesh of house.furniture) {
    const { position, piece } = mesh.geometry.attributes,
      low = new Map()
    for (let i = 0; i < position.count; i++) {
      const id = piece ? piece.getX(i) : 0
      low.set(id, Math.min(low.get(id) ?? Infinity, position.getY(i)))
    }
    for (const [id, y] of low) assert.ok(y < 1.65 + 0.35, [mesh.name, id, '悬空', y].join(' '))
    assert.deepEqual(
      [...low.keys()].sort(),
      [...low.keys()].map((_, i) => i),
      '编号要连续 ' + mesh.name
    )
    groups += low.size
  }
  assert.ok(groups > house.furniture.length, '一组里的独立家具没有分开')
})
test('食碗和猫饭保持完整，墙上挂件与西间共用遮挡体积，家具不随房间淡出', () => {
  const house = courtyard(new Scene(), landUniforms(new Environment()).u)
  assert.equal(house.furniture.length, 6)
  assert.ok(house.furniture.every(m => house.open.includes(m)))
  const names = house.open.map(m => m.name)
  assert.equal(names.length, house.meshes.length - 2)
  assert.ok(!names.includes('小院 · 食碗') && !names.includes('小院 · 猫饭'))
  const [west, , , trim] = house.walls
  assert.equal(house.walls.length, 4)
  assert.equal(trim.mesh.name, '小院 · 檐下挂件')
  assert.equal(trim.volumes, west.volumes)
  assert.ok(house.walls.every(w => w.volumes))
})
test('坡脊后的小猫由臂杆抬高看见，平地不抬镜，桥面不算地形', () => {
  const chest = base => Math.max(base, water) + 0.62 * K
  // 院子是平的，任何方位都不需要抬高。
  for (let a = 0; a < 6.28; a += 0.2)
    assert.ok(overGround(19, -52, 1.65, 19 + 9 * Math.sin(a), -52 + 9 * Math.cos(a)) <= chest(1.65) + 1e-9)
  // 隔着整座桥看过去，桥面高 15，不能把镜头顶上去。
  const across = overGround(bridgeX, bridgeZ - 42, 1.65, bridgeX, bridgeZ + 30)
  assert.ok(across < 9, '桥被当成地形 ' + across)
  let raised = 0
  for (const [x, z] of [
    [76.5, -26.3],
    [62, -27],
    [82, -46],
    [72, -50],
    [49.7, -23.9]
  ]) {
    const base = earth(x, z)
    for (let deg = 0; deg <= 720; deg++) {
      const a = (deg * Math.PI) / 360,
        X = x + 58 * Math.sin(a),
        Z = z + 58 * Math.cos(a)
      const y = overGround(x, z, base, X, Z),
        eye = chest(base)
      if (y > eye + 58 * 0.14) raised++
      // 抬到这个高度后，身体到镜头的连线高于沿途地面。
      if ((y - eye) / 58 < 0.899)
        for (let i = 3; i < 40; i++) {
          const t = i / 40
          if (t * 58 < 2.4 * K) continue
          assert.ok(mix(eye, y, t) > earth(mix(x, X, t), mix(z, Z, t)), [x, z, deg, t].join(' '))
        }
    }
  }
  assert.ok(raised > 100, '样本没有真正被坡脊挡住 ' + raised)
})
test('野外绕镜、缩放和跑动时镜头连续，方位、缩放和仰角输入不被改写', () => {
  const r = new CameraRig(),
    target = r.pivot.clone(),
    display = { centre: target, support: 0 }
  const kit = { g: { o: target }, s: { body: {} }, st: { id: '行走' } }
  r.camera.aspect = 1.61
  let peak = 0
  // 院坝的竖直墙角会一下子进入视线，东岸五处都要经过它。
  for (const [x, z] of [
    [76.5, -26.3],
    [62, -27],
    [82, -46],
    [49.7, -23.9],
    [72, -50],
    [74, 26],
    [-80, -27]
  ])
    for (const zoom of [6.2, 11.72, 19, 30]) {
      let last
      r.reset(0)
      r.angle = 0.107
      for (let i = 0; i < 480; i++) {
        const d = 0.21 * Math.min(i, 60),
          yaw = i * 0.013
        display.support = earth(x - d, z) / K
        target.set((x - d) / K, display.support, z / K)
        r.yaw = yaw
        r.zoom = zoom * (1 + 0.2 * Math.sin(i * 0.03))
        const asked = [r.yaw, r.zoom, r.angle]
        r.follow(kit, 1 / 60, i === 0, display)
        assert.deepEqual([r.yaw, r.zoom, r.angle], asked)
        const p = r.camera.position,
          v = r.pivot
        const pitch = (Math.atan2(p.y - v.y, Math.hypot(p.x - v.x, p.z - v.z)) * 180) / Math.PI
        assert.ok(p.y > earth(p.x, p.z) + 0.5 * K, '镜头进入地面')
        if (last != null) peak = Math.max(peak, Math.abs(pitch - last))
        last = pitch
      }
    }
  assert.ok(peak < 1.55, '俯仰单步 ' + peak)
})
