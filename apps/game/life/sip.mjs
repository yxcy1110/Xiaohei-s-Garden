// Extend the painted cyan tongue only during a lap. Its base follows the
// skinned muzzle in 3D. The end curls back towards the bowl of the tongue,
// reaching the same point used by the wave impulse.
import * as T from '#three/three.module.js'
import { smooth, clamp, water } from '#game/world/terrain/terrain.mjs'
import { wrap } from '#core/math.mjs'

export function lap(actors, cat) {
  const geo = new T.SphereGeometry(1, 24, 16)
  const p = geo.attributes.position
  for (let j = 0; j < p.count; j++) {
    const x = p.getX(j),
      y = p.getY(j),
      z = p.getZ(j)
    const u = 0.5 * (1 - y)
    p.setXYZ(
      j,
      x * (0.9 + 0.12 * u),
      y - 1,
      z * 0.27 + u * (1.34 - 0.43 * u) + 0.32 * Math.sin(u * Math.PI) - 0.14 * x * x
    )
  }
  geo.computeVertexNormals()
  const tongue = new T.Mesh(
    geo,
    new T.MeshStandardMaterial({
      color: 0x8de6f2,
      emissive: 0x175168,
      roughness: 0.4
    })
  )
  tongue.name = '舔水 · 舌尖'
  tongue.visible = false
  tongue.receiveShadow = true
  actors.add(tongue)
  const origin = new T.Vector3()
  const circles = new T.RingGeometry(0.93, 1, 52)
  const rings = Array.from({ length: 3 }, () => {
    const ring = new T.Mesh(
      circles,
      new T.MeshBasicMaterial({
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
        color: 0xdbfff6
      })
    )
    ring.rotation.x = -Math.PI / 2
    ring.name = '舔水 · 触点'
    ring.visible = false
    actors.add(ring)
    return ring
  })
  return (q, st) => {
    const a = q.task
    for (let i = 0; i < rings.length; i++) {
      const p = q.ripples[i],
        ring = rings[i]
      ring.visible = !!p
      if (p) {
        ring.position.set(p.x, water + 0.019, p.z)
        ring.scale.setScalar(0.071 + 0.69 * p.age)
        ring.material.opacity = 0.61 * smooth(0.59, 0.043, p.age)
      }
    }
    const flex = st.id === '喝水' && a?.clip === '喝水' ? smooth(2, 91, st.p['mouth.tongue']) : 0
    tongue.visible = flex > 0.002
    if (!tongue.visible) return
    actors.worldToLocal(origin.copy(cat.display.lipWorld))
    const tip = a.spot.target
    const dx = tip.x - origin.x,
      dz = tip.z - origin.z
    const depth = clamp(origin.y - water, 0.04, 0.189)
    const forward = clamp(Math.hypot(dx, dz), 0.048, 0.105)
    tongue.position.copy(origin)
    tongue.position.y += 0.021
    tongue.rotation.y = st.yaw + clamp(wrap(Math.atan2(dx, dz) - st.yaw), -0.45, 0.45)
    tongue.scale.set(0.063 * Math.sqrt(flex), (0.031 + depth) * 0.5 * flex, forward * 1.07 * flex)
  }
}
