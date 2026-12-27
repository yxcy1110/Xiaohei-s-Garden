import { lap } from './sip.mjs'
import { gates } from './gate.mjs'
import { earlierEnd } from './cues.mjs'
import { coinCount, coinStage, coinPose, coinAt, coinInWorld, coinLead } from './coin-acts.mjs'
import * as T from '#three/three.module.js'
import { smooth } from '#game/world/terrain/terrain.mjs'
const turn = 2 * Math.PI,
  C = Math.cos,
  S = Math.sin
function instances(parent, geometry, mat, n) {
  const batch = new T.InstancedMesh(geometry, mat, n)
  batch.frustumCulled = false
  batch.visible = false
  batch.instanceMatrix.setUsage(T.DynamicDrawUsage)
  parent.add(batch)
  return batch
}
function shimmers(parent, n) {
  return instances(parent, new T.OctahedronGeometry(0.037), new T.MeshBasicMaterial({ color: 0xffe289 }), n)
}
const temp = new T.Object3D()
function place(mesh, i, x, y, z, rx, ry, rz, sx, sy = sx, sz = sx) {
  temp.position.set(x, y, z)
  temp.rotation.set(rx, ry, rz)
  temp.scale.set(sx, sy, sz)
  temp.updateMatrix()
  mesh.setMatrixAt(i, temp.matrix)
}

const trail = 4
function coins(parent, cat) {
  // Punched square centres with a raised rounded edge. All seven pieces
  // are instances of this one mesh, including the bevel inside the hole.
  const shape = new T.Shape()
  shape.absarc(0, 0, 0.167, 0, turn, false)
  const hole = new T.Path()
  hole.moveTo(-0.055, -0.055)
  hole.lineTo(-0.055, 0.055)
  hole.lineTo(0.055, 0.055)
  hole.lineTo(0.055, -0.055)
  hole.closePath()
  shape.holes.push(hole)
  const geo = new T.ExtrudeGeometry(shape, {
    depth: 0.023,
    bevelSegments: 2,
    bevelSize: 0.012,
    bevelThickness: 0.008,
    curveSegments: 20
  })
  geo.center()
  const brass = new T.MeshStandardMaterial({
    color: 0xf6b13f,
    metalness: 0.51,
    roughness: 0.27,
    emissive: 0x613000
  })
  const money = instances(parent, geo, brass, coinCount)
  const sparks = shimmers(parent, coinCount * trail)
  money.name = '七枚铜钱'
  money.castShadow = true
  const stage = coinStage(),
    now = coinPose(),
    old = coinPose(),
    at = {}
  return (a, st, back = null) => {
    const { act, t, end } = stage(a, st, cat.kit.d.lib)
    money.visible = sparks.visible = act !== '' && t > 4 && t < end
    if (!money.visible) return
    // Heading first, then the flip about the coin's own width, then its roll.
    // The older file keeps the tumble it was made with.
    temp.rotation.order = end === earlierEnd(act) ? 'XYZ' : 'YXZ'
    const u = S(st.yaw),
      v = C(st.yaw)
    // The one from the ground is drawn there until it joins in. After a break it
    // lies there again, while the last poses of the trick are still on screen.
    const lead = a?.gift != null ? (a.lead ?? null) : null,
      waiting = a?.gift != null && !lead ? coinLead(act, end, st.yaw).i : -1,
      gone = !a && back && st.time <= back.time ? back.i : -1
    for (let i = 0; i < coinCount; i++) {
      const hidden = i === waiting || i === gone
      const { x, y, z, floor, size } = coinInWorld(act, end, i, t, st, lead, at)
      place(money, i, x, y, z, at.rx, at.ry, at.rz, hidden ? 0 : size)
      const q = coinAt(act, end, i, t, st.yaw, now),
        // Its wake belongs to the path, which it has not reached yet.
        still = hidden || (lead?.i === i && t < lead.at + lead.over + 2)
      for (let j = 0; j < trail; j++) {
        // The glints are a wake. They vanish where a coin lies still.
        coinAt(act, end, i, Math.max(0, t - 0.36 - 0.44 * j), st.yaw, old)
        const dx = old.side - q.side,
          dy = old.up - q.up,
          dz = old.ahead - q.ahead
        const pace = Math.sqrt(dx * dx + dy * dy + dz * dz) / (0.36 + 0.44 * j)
        const s = still ? 0 : q.size * (1 - j * 0.22) * smooth(0.04, 0.2, pace)
        place(
          sparks,
          trail * i + j,
          st.x + v * old.side + u * old.ahead,
          Math.max(y + dy + 0.11 * S(t * 0.17 + 2.1 * j + i), floor + 0.04),
          st.z - u * old.side + v * old.ahead,
          t * 0.19,
          i + t * 0.19,
          0,
          s,
          j === 0 ? 1.82 * s : s,
          s
        )
      }
    }
    money.instanceMatrix.needsUpdate = sparks.instanceMatrix.needsUpdate = true
  }
}
export function flourish(actors, cat, u) {
  const lick = lap(actors, cat)
  const money = coins(actors, cat),
    gate = gates(actors, cat, u.gateAt.value)
  return (q, st) => {
    const a = q.task
    lick(q, st)
    money(a, st, q.coinBack)
    // The body sinks as drawn. Anatomy, scale and the queued soft body stay
    // as they are, also after a seek into the middle of a crossing.
    gate(a, st)
  }
}
