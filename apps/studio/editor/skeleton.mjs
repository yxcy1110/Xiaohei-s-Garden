import { Vector3 } from '#three/three.module.js'
import { six } from '#character/mesh/binding.mjs'
import { spineRest } from '#character/rig/spine-chain.mjs'

// Embed the joint centres in the neutral volume once. The GLB matrices alone
// miss the long stride, torso compression, ground correction and soft motion.
// Interpolate the same four nodes at every frame, even when the animal rolls.
function jointBinder(rig) {
  const { x0, tets, vol0 } = rig,
    end = x0.length,
    x = new Float64Array(end + 3)
  x.set(x0)
  const probes = []
  function bind(point) {
    x.set(point, end)
    for (let i = 0, j = 0; i < vol0.length; i++, j += 4) {
      const a = tets[j],
        b = tets[j + 1],
        c = tets[j + 2],
        d = tets[j + 3]
      const wa = six(x, end, b, c, d) / vol0[i]
      if (wa < 0 || wa > 1) continue
      const wb = six(x, a, end, c, d) / vol0[i]
      if (wb < 0 || wa + wb > 1) continue
      const wc = six(x, a, b, end, d) / vol0[i]
      if (wc < 0 || wa + wb + wc > 1) continue
      const v = new Vector3()
      probes.push({ v, node: [a, b, c, d], weight: [wa, wb, wc, 1 - wa - wb - wc] })
      return v
    }
    throw Error('骨架关节超出绑定体积 ' + point.join(', '))
  }
  function read({ rig: { xPose }, off }, mix) {
    for (const { v, node, weight } of probes) {
      v.set(0, 0, 0)
      for (let i = 0; i < 4; i++) {
        const j = node[i],
          w = weight[i]
        v.x += w * (xPose[j] + mix * off[j])
        v.y += w * (xPose[j + 1] + mix * off[j + 1])
        v.z += w * (xPose[j + 2] + mix * off[j + 2])
      }
    }
  }
  return { bind, read }
}

// The overlay follows the resulting shape. Handles remain the editable
// targets, so neither selecting a limb nor showing bones changes its pose.
export function bindSkeleton(rig) {
  const { bind, read } = jointBinder(rig),
    { bones, regions } = rig.K,
    spine = spineRest.map(bind),
    hips = spine[0],
    chest = spine.at(-1),
    skull = bind(bones[3].tail)
  const chains = [
    { id: 'spine', group: 'spine', points: spine },
    { id: 'neck', group: 'spine', points: [chest, bind([0, 0.71, -0.25]), bind(bones[3].head), skull] }
  ]
  for (const [i, id] of ['earL', 'earR'].entries()) {
    const ear = bones[4 + i]
    chains.push({ id, group: 'ear', points: [skull, bind(ear.head), bind(ear.tail)] })
  }
  for (const { id, a, b, c } of rig.legs) {
    const front = id[0] === 'F',
      side = Math.sign(a.x),
      points = front ? [chest, bind([side * 0.214, 0.614, -0.07])] : [hips]
    points.push(
      bind(a.toArray()),
      bind(b.toArray()),
      bind(front ? [side * 0.324, 0.155, 0.096] : [side * 0.355, 0.183, -0.781]),
      bind(c.toArray()),
      bind(front ? [side * 0.328, 0.048, 0.239] : [side * 0.362, 0.05, -0.607])
    )
    chains.push({ id, group: side > 0 ? 'left' : 'right', points })
  }
  // All twelve rings already carry contact, inertia and curvature limits.
  // The three keyable tail bones only specify the intended direction.
  const rings = [rig.unit.rim, ...rig.unit.links.map(({ i }) => regions.tail.slice(20 * i, 20 * (i + 1)))]
  const tail = rings.map(() => new Vector3())
  chains.push({ id: 'tail', group: 'tail', points: [hips, ...tail] })
  const model = { chains, center: spine[Math.floor(spine.length / 2)] },
    tmp = new Vector3()
  return sim => {
    // view.deform has already skinned this frame. Use the same cage, including
    // residuals at the tail socket and the detached rings' contact correction.
    const mix = sim.active || sim.moving ? sim.mix : 0,
      cage = mix ? sim.ctrl : sim.rig.cPose
    read(sim, mix)
    rings.forEach((ids, i) => {
      const v = tail[i].set(0, 0, 0)
      for (const k of ids) v.add(tmp.fromArray(cage, k * 3))
      v.multiplyScalar(1 / ids.length)
    })
    return model
  }
}
