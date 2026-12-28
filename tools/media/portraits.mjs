// The runtime uses small transparent WebP glyphs. Bake them from the same
// rig and shader as the player, directly into a square render target. The
// default writes only temporary review output. --write updates UI assets.
import assert from 'node:assert/strict'
import path from 'node:path'
import { open } from '#tools/qa/browser.mjs'
import { registerEvidence } from '#tools/qa/evidence.mjs'
import { asset, report, write } from '#tools/lib/paths.mjs'
import { artFile } from '#tools/lib/artwork.mjs'
import { gameLibrary } from '#tools/build/content.mjs'
import { sections } from '#game/movement/library.mjs'
import { Mood, moodKeys } from '#game/character/mood.mjs'
import { sample } from '#animation/motion.mjs'
import { DT } from '#core/time.mjs'

// Frame, view azimuth and elevation. Pick the silhouette of the push,
// strike or recovery, not the midpoint shared by several transitions.
const still = {
  站立: [0, 31, 9],
  慢走: [9, 49, 10],
  行走: [5, 55, 7],
  疾跑: [4, 66, 9],
  游泳: [8, 51, 16],
  起步: [15, 52, 15],
  停步: [17, 37, 10],
  起跑: [5, 47, 8],
  刹停: [9, 51, 8],
  左转: [12, 53, 15],
  右转: [12, -53, 15],
  回身: [19, 58, 18],
  右回身: [19, -58, 18],
  跳跃: [10, 38, -1],
  扑地: [22, 63, -13],
  扑后起身: [14, 46, 8],
  左翻滚: [13, -57, -6],
  右翻滚: [13, 57, -6],
  坐下: [13, 48, 5],
  坐姿: [21, 26, 6],
  起身: [9, 52, 9],
  伏地: [12, 43, 10],
  趴下: [20, 64, 14],
  撑起: [7, 64, 8],
  入睡: [27, 38, 19],
  熟睡: [27, 28, 22],
  梦中翻身: [40, 42, 24],
  睡醒: [10, 42, 10],
  睡醒伸腰: [115, 65, 11],
  轻推: [17, 43, 10],
  甩头: [16, 57, -6],
  伸腰: [28, 62, 6],
  喝水: [25, 57, -6],
  进食: [25, 31, 5],
  扑蝶: [14, 50, 8],
  拨球: [11, 23, 9],
  叼起: [28, 41, 4],
  放球: [17, 57, 6],
  舔爪: [23, -30, 5],
  闻闻: [42, 46, 6],
  探爪: [39, 55, -4],
  踩奶: [76, 42, -6],
  歪头: [40, 12, 5],
  受惊: [16, 47, 7],
  雀跃: [20, 40, 3],
  引金: [37, 14, 7],
  翻金: [66, 34, 4],
  聚金: [16, 40, 2],
  穿梭: [22, 50, 15],
  刨坑: [62, -48, 5],
  洗脸: [72, 35, 5],
  捉虫: [52, -18, 5],
  弓背: [43, -28, 8],
  晒肚皮: [40, -71, 68],
  伏猎: [46, 34, 10],
  追尾巴: [31, 86, 8],
  甩水: [22, 35, 13],
  蹭蹭: [46, -27, 10],
  打喷嚏: [36, 14, 1],
  打哈欠: [55, 14, 9],
  讨抱: [51, 23, 8],
  挠耳: [32, 39, 5],
  揣手: [58, -30, 5],
  连环拍: [13, 4, 7],
  螃蟹跳: [31, -43, 10]
}
const lib = gameLibrary()
const ids = sections.flatMap(([, slots]) => slots)
assert.deepEqual(Object.keys(still).sort(), ids.slice().sort())
const plans = ids.map(id => {
  const [frame, angle, tip] = still[id]
  assert.ok(frame <= lib[id].end, id)
  return { id, angle, tip, pose: sample(lib[id], frame) }
})
for (const id of [...moodKeys, '名片']) {
  const card = id === '名片'
  const actor = new Mood(),
    pose = sample(lib.站立, 0)
  actor.set(card ? '眨眼' : id)
  for (let i = 0; i < 130; i++) actor.apply(pose, '站立', DT)
  plans.push({ id, pose, bust: true, card, angle: card ? 16 : 0, tip: card ? 1 : -2 })
}
function portrait({ pose, angle, tip, bust, card }) {
  const w = window.meadow,
    { kit, cat, renderer, scene } = w
  const size = bust ? 140 : 180
  kit.reset({ x: 0, z: 0, yaw: 0 })
  kit.r.pose(pose)
  kit.s.seek()
  cat.update()
  cat.group.quaternion.identity()
  cat.group.position.set(0, 0, 0)
  cat.mesh.position.set(0, 0, 0)
  cat.group.updateMatrixWorld(true)
  scene.traverse(o => {
    if (o.isMesh || o.isPoints || o.isLine) o.visible = o === cat.mesh
    if (o.isLight) o.castShadow = false
  })
  renderer.shadowMap.enabled = false
  const m = cat.mesh,
    camera = w.camera.clone(),
    u = (angle * Math.PI) / 180,
    v = (tip * Math.PI) / 180
  const vec = () => camera.position.clone()
  const eye = vec().set(Math.sin(u) * Math.cos(v), Math.sin(v), Math.cos(u) * Math.cos(v))
  const X = vec().set(Math.cos(u), 0, -Math.sin(u)),
    Y = vec().crossVectors(eye, X)
  const p = vec()
  let x0 = Infinity,
    x1 = -Infinity,
    y0 = Infinity,
    y1 = -Infinity,
    z0 = Infinity,
    z1 = -Infinity
  for (let i = 0; i < cat.pos.length; i += 3) {
    p.fromArray(cat.pos, i).applyMatrix4(m.matrixWorld)
    const x = p.dot(X),
      y = p.dot(Y),
      z = p.dot(eye)
    x0 = Math.min(x0, x)
    x1 = Math.max(x1, x)
    y0 = Math.min(y0, y)
    y1 = Math.max(y1, y)
    z0 = Math.min(z0, z)
    z1 = Math.max(z1, z)
  }
  const span = bust ? (card ? 1.07 : 1.039) * (x1 - x0) : 1.07 * Math.max(x1 - x0, y1 - y0)
  const mid = vec()
    .copy(X)
    .multiplyScalar((x0 + x1) / 2)
    .addScaledVector(Y, bust ? y1 - span * 0.47 : (y0 + y1) / 2)
    .addScaledVector(eye, (z0 + z1) / 2)
  camera.clearViewOffset()
  camera.aspect = 1
  camera.fov = 9
  camera.position.copy(mid).addScaledVector(eye, (span * 0.5) / Math.tan((Math.PI * camera.fov) / 360))
  camera.lookAt(mid)
  camera.updateMatrixWorld()
  camera.updateProjectionMatrix()
  renderer.setPixelRatio(1)
  renderer.setSize(480, 480, false)
  renderer.setRenderTarget(null)
  renderer.setClearColor(0, 0)
  renderer.clear()
  renderer.render(scene, camera)
  const out = document.createElement('canvas')
  out.width = out.height = size
  const ctx = out.getContext('2d')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(renderer.domElement, 0, 0, size, size)
  const pixels = ctx.getImageData(0, 0, size, size).data
  let solid = 0
  for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 168) solid++
  if (solid < size * size * 0.14 || solid > size * size * 0.98) throw Error('角色离开画幅')
  return out.toDataURL('image/webp', 0.964).split(',')[1]
}
const folder = process.argv.includes('--write')
  ? asset('ui', 'game', 'portraits')
  : report('screens', 'portraits')
const { p, b, errors, remote } = await open({ width: 480, height: 480, query: 'test=1&sync=1&clean=1' })
try {
  const renders = []
  for (const plan of plans) {
    const data = await p.evaluate(portrait, plan)
    renders.push([plan.id, Buffer.from(data, 'base64')])
  }
  assert.deepEqual([...errors, ...remote], [])
  for (const [id, bytes] of renders) {
    const name = write(path.join(folder, artFile('portraits', id)), bytes)
    registerEvidence(name)
  }
  console.log(folder, renders.length)
} finally {
  await b.close()
}
