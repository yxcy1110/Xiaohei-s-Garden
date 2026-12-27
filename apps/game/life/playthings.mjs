import * as T from '#three/three.module.js'
import { ballRadius, woolOf } from './toys.mjs'
import { offerShow } from './offer-show.mjs'
import { smooth } from '#game/world/terrain/terrain.mjs'
const pi = Math.PI,
  S = Math.sin,
  C = Math.cos
const material = color => new T.MeshStandardMaterial({ color, roughness: 0.78 })
function part(parent, geo, mat) {
  const obj = new T.Mesh(geo, mat)
  obj.castShadow = true
  obj.receiveShadow = true
  parent.add(obj)
  return obj
}
function thread(group, rows, r, mat) {
  const curve = new T.CatmullRomCurve3(rows.map(v => new T.Vector3(...v)))
  return part(group, new T.TubeGeometry(curve, Math.max(12, rows.length * 3), r, 5), mat)
}
// The wool is one mesh, see offer-models.mjs. Both colours share its material.
function yarn(shelf) {
  const root = new T.Group()
  root.name = '橘子毛线球'
  const ball = part(root, shelf.传球.geometry, shelf.传球.material)
  const wear = tint => {
    ball.geometry = (tint === '松' ? shelf.衔回 : shelf.传球).geometry
  }
  return { root, ball, wear }
}

function plume(group, angle, height, width, base, tip) {
  const wing = new T.Group()
  group.add(wing)
  wing.rotation.z = angle
  wing.rotation.x = 0.19 * C(angle * 4)
  const colour = new T.Color()
  const pos = [],
    rgb = [],
    ids = []
  for (let i = 0; i <= 21; i++) {
    const t = i / 21
    const span = width * Math.sin(pi * t) ** 0.72 * (0.84 + 0.24 * t)
    const x = 0.096 * S(t * 2),
      y = -t * height,
      z = t * t * 0.115
    for (let j = -1; j <= 1; j++) {
      const notch = (i + (j > 0 ? 1 : 0)) % 5 === 0 ? 0.63 : 1
      pos.push(x + j * span * notch, y + Math.abs(j) * span * 0.24, z + (j ? 0 : 0.034))
      colour
        .set(base)
        .lerp(new T.Color(tip), smooth(0.48, 0.91, t))
        .multiplyScalar(j === 0 ? 1.2 : j === 1 ? 0.81 : 1)
      rgb.push(colour.r, colour.g, colour.b)
    }
    const h = i * 3
    if (i) for (let j = h - 3; j < h - 1; j++) ids.push(j, j + 1, j + 3, j + 3, j + 1, j + 4)
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  g.setIndex(ids)
  g.computeVertexNormals()
  part(wing, g, new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide }))
  return wing
}
function wand() {
  const root = new T.Group(),
    end = new T.Group()
  const swivel = new T.Group()
  root.add(swivel)
  swivel.add(end)
  root.name = '竹柄逗猫棒'
  const gold = material(0xf3ae42)
  const a = plume(end, 0.54, 0.678, 0.132, 0xf99035, 0xffe4b8)
  const b = plume(end, -0.64, 0.79, 0.149, 0x34aba5, 0xe0f9d4)
  const c = plume(end, -0.16, 0.717, 0.137, 0xe8563f, 0xfedd79)
  part(end, new T.SphereGeometry(0.076, 17, 12), gold)
  thread(
    root,
    [
      [0, 0, 0],
      [0.213, 0.54, 0.02],
      [0.438, 0.91, 0],
      [0.618, 1.39, 0]
    ],
    0.011,
    material(0xb37a32)
  )
  thread(
    root,
    [
      [0.618, 1.39, 0],
      [1.04, 1.47, 0],
      [1.29, 1.38, 0],
      [1.79, 1.11, 0]
    ],
    0.036,
    material(0xe6a24c)
  )
  thread(
    root,
    [
      [1.68, 1.18, 0],
      [1.84, 1.08, 0],
      [1.99, 0.98, 0]
    ],
    0.051,
    material(0x384c4c)
  )
  return { root, swivel, end, a, b, c }
}
export function playthings(actors, cat) {
  const gifts = offerShow(actors, cat)
  const { root: y, ball, wear } = yarn(gifts.models.shelf),
    w = wand()
  const lip = new T.Vector3(),
    floor = new T.Vector3(),
    axis = new T.Vector3(),
    roll = new T.Quaternion()
  y.visible = w.root.visible = false
  actors.add(y, w.root)
  return (q, st) => {
    const b = q.toy
    y.visible = b?.kind === '球'
    w.root.visible = b?.kind === '羽毛'
    // A ball from the player outlives the game it is used in. Only while the
    // kitten plays with it or carries it, this yarn stands in for that gift.
    const gift = y.visible && q.gifts?.find(g => g.ball === b)
    if (gift && !q.task && !b.carried) y.visible = false
    gifts.draw(q, y.visible ? b : null)
    if (!b) return
    const fade = q.task || gift ? 1 : smooth(0, 0.28, q.keep - q.seconds)
    if (w.root.visible) {
      const slack = 0.457 + 0.074 * C(5 * b.age)
      w.root.position.set(b.x + S(b.bearing) * slack, b.y + 0.408, b.z + C(b.bearing) * slack)
      w.root.rotation.y = b.bearing - 1.96
      w.swivel.rotation.z = -0.77 + 0.116 * S(6 * b.age)
      w.root.scale.setScalar(fade)
      w.end.rotation.y = 1.6 * b.age
      w.a.rotation.z = 0.54 + 0.18 * S(b.age * 8.2)
      w.b.rotation.z = -0.64 + 0.09 * C(b.age * 7.5)
      w.c.rotation.z = -0.16 + 0.136 * S(b.age * 9.3)
      return
    }
    if (b.carried) {
      actors.worldToLocal(lip.copy(cat.display.lipWorld))
      const t = q.task?.clip === st.id ? (q.task.frame ?? st.t) : st.t
      const ease = st.id === '叼起' ? smooth(20, 30, t) : st.id === '放球' ? smooth(19, 10, t) : 1
      const reach = 0.085 + 0.04 * ease
      y.position.copy(lip)
      y.position.x += S(st.yaw) * reach
      y.position.z += C(st.yaw) * reach
      y.position.y -= 0.132 + 0.016 * ease
      if (st.id === '叼起') {
        const p = b.pick ?? b
        floor.set(p.x, p.y, p.z)
        y.position.lerp(floor, 1 - smooth(20, 23.6, t))
      } else if (st.id === '放球' && q.task?.release) {
        const p = q.task.release
        floor.set(p.x, p.y + ballRadius, p.z)
        y.position.lerp(floor, smooth(15.4, 19, t))
      }
    } else y.position.set(b.x, b.y, b.z)
    const s = b.squash
    y.scale.set(1 + s * 0.54, 1 - s, 1 + s * 0.54).multiplyScalar(fade)
    wear(b.tint)
    if (b.body || b.wool) {
      y.rotation.set(0, 0, 0)
      ball.quaternion.fromArray(woolOf(b))
      return
    }
    const initial = b.firstRoll ?? b
    y.rotation.set(0, initial.angle, 0)
    if (b.firstRoll) {
      axis.set(C(b.angle), 0, -S(b.angle))
      y.quaternion.premultiply(roll.setFromAxisAngle(axis, b.spin))
    }
    ball.rotation.set(initial.spin, 0, 0.74)
  }
}
