// What the player sees before letting go: the thing itself in the hand, the
// flight as a string of beads and a ring that lies on the slope. All of it is
// in the scene, in its perspective and scale. Where something stands in front,
// the line goes on as a pale trace, so a landing is never lost behind a tree.
import * as T from '#three/three.module.js'
import { clamp, mix, smooth } from '#game/world/terrain/terrain.mjs'
import { K } from '#game/world/terrain/units.mjs'
import { floorAt, slopeAt } from '#game/life/offer-ground.mjs'
import { offerSpecs } from '#game/life/offer-kinds.mjs'
import { yarnGeometry } from '#game/life/offer-models.mjs'

const beads = 46,
  arms = 56
const tones = {
  good: [0xfff3cf, 0x1f7461],
  water: [0xe4fbff, 0x2f86a0],
  bad: [0xffe3cf, 0xc9502b]
}
const ghost = (material, opacity) => {
  const m = material.clone()
  m.depthFunc = T.GreaterDepth
  m.opacity = opacity
  return m
}
const flat = o => new T.MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false, ...o })

export function offerView(w) {
  const { actors, camera } = w,
    { pose, models } = actors.userData.offers
  const root = new T.Group()
  root.name = '投放 · 预览'
  root.visible = false
  actors.add(root)
  // The scene leaves it out of the likeness in the pond.
  actors.userData.offers.preview = root
  const layer = (mesh, order) => {
    mesh.frustumCulled = false
    mesh.renderOrder = order
    mesh.raycast = () => {}
    root.add(mesh)
    return mesh
  }

  // Beads grow a little towards the landing and shrink again where it rolls.
  const grain = new T.IcosahedronGeometry(1, 1)
  const solid = flat({ color: 0xffffff, opacity: 0.96 })
  const line = layer(new T.InstancedMesh(grain, solid, beads), 40)
  line.setColorAt(0, new T.Color())
  const trace = layer(new T.InstancedMesh(grain, ghost(solid, 0.42), beads), 39)
  trace.instanceMatrix = line.instanceMatrix
  trace.instanceColor = line.instanceColor
  line.instanceMatrix.setUsage(T.DynamicDrawUsage)

  // Four strips around the point, pressed onto the ground vertex by vertex.
  const strip = (from, to) => {
    const g = new T.BufferGeometry(),
      ids = []
    g.setAttribute('position', new T.Float32BufferAttribute(new Float32Array((arms + 1) * 6), 3))
    for (let i = 0; i < arms; i++) ids.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2)
    g.setIndex(ids)
    return { g, from, to }
  }
  // Seen at a low angle most of it is behind blades of grass, so what is hidden
  // stays almost as strong. The dark rim carries it over sunlit yellow.
  const rings = [
    { ...strip(0.8, 1.26), tone: 1, alpha: 0.86, seen: 0.74 },
    { ...strip(0.91, 1.13), tone: 0, alpha: 1, seen: 0.86 },
    { ...strip(0, 0.8), tone: 0, alpha: 0.26, seen: 0.16 }
  ].map((r, i) => {
    const m = flat({ side: T.DoubleSide, opacity: r.alpha, polygonOffset: true })
    m.polygonOffsetFactor = m.polygonOffsetUnits = -4 - i
    return {
      ...r,
      mesh: layer(new T.Mesh(r.g, m), 36 + i),
      behind: layer(new T.Mesh(r.g, ghost(m, r.seen)), 33 + i)
    }
  })
  // A cross for a place where nothing fits.
  const cross = new T.Group()
  for (const a of [-1, 1]) {
    const bar = new T.Mesh(
      new T.BoxGeometry(1.1, 0.02, 0.17).rotateY((a * Math.PI) / 4),
      flat({ color: tones.bad[1], opacity: 0.9, depthTest: false })
    )
    bar.renderOrder = 41
    bar.raycast = () => {}
    bar.frustumCulled = false
    cross.add(bar)
  }
  root.add(cross)

  const hand = {}
  for (const kind of Object.keys(models.shelf)) {
    const { geometry, material } = models.shelf[kind]
    const mesh = new T.Mesh(geometry, material)
    mesh.name = '手里的' + kind
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.visible = false
    mesh.raycast = () => {}
    hand[kind] = mesh
    root.add(mesh)
  }
  // Where a ball comes to rest.
  const end = layer(
    new T.Mesh(yarnGeometry(''), flat({ vertexColors: true, opacity: 0.42, depthWrite: true })),
    38
  )

  // Rig units per pixel at a point. The preview keeps a minimum size on screen.
  const probe = new T.Vector3()
  function pixel(p) {
    probe.set(p.x * K, p.y * K, p.z * K).applyMatrix4(camera.matrixWorldInverse)
    const m = camera.projectionMatrix.elements
    const wide = (probe.z * m[11] + m[15]) / m[5]
    return Math.max(1e-5, (2 * wide) / w.renderer.domElement.clientHeight / K)
  }
  const one = new T.Object3D(),
    colour = new T.Color(),
    warm = new T.Color(0xf28a3a),
    pale = new T.Color(0xfff4d6)
  function drawRing(p, r, tone) {
    const low = !!p.low,
      surface = (x, z) => {
        const y = floorAt(x, z, low)
        // A ledge next to it doesn't tear the ring apart.
        return Math.abs(y - p.y) < 0.5 ? y : p.y
      }
    for (const s of rings) {
      const a = s.g.attributes.position
      for (let i = 0; i <= arms; i++) {
        const t = (i / arms) * Math.PI * 2,
          u = Math.sin(t),
          v = Math.cos(t)
        for (let j = 0; j < 2; j++) {
          const d = r * (j ? s.to : s.from),
            x = p.x + u * d,
            z = p.z + v * d
          a.setXYZ(2 * i + j, x, surface(x, z) + 0.035, z)
        }
      }
      a.needsUpdate = true
      s.mesh.material.color.set(tones[tone][s.tone])
      s.behind.material.color.set(tones[tone][s.tone])
    }
  }
  function drawPath(path, power, size) {
    // Even spacing along the way, whatever the speed.
    let total = 0
    const sum = [0]
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1],
        b = path[i]
      total += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)
      sum.push(total)
    }
    const step = Math.max(total / (beads - 1), size * 3.1)
    let k = 1,
      n = 0
    for (let d = step; d < total && n < beads; d += step) {
      while (k < path.length - 1 && sum[k] < d) k++
      const a = path[k - 1],
        b = path[k],
        t = clamp((d - sum[k - 1]) / Math.max(1e-6, sum[k] - sum[k - 1]), 0, 1)
      const rolled = b.u
      one.position.set(mix(a.x, b.x, t), mix(a.y, b.y, t) + 0.12, mix(a.z, b.z, t))
      one.scale.setScalar(size * (rolled ? 0.52 : 0.72 + 0.4 * (d / total)))
      one.updateMatrix()
      line.setMatrixAt(n, one.matrix)
      // Cream for a soft lob, orange for a strong one.
      line.setColorAt(n++, colour.copy(pale).lerp(warm, smooth(0.35, 0.95, power) * (rolled ? 0.5 : 1)))
    }
    line.count = trace.count = n
    line.instanceMatrix.needsUpdate = line.instanceColor.needsUpdate = true
  }

  let swing = 0,
    lastX = null
  // `plan` as from planOffer, `path` its flight. `time` only drives the sway.
  // Returns how far the ring reaches on the screen, for words that go beside it.
  function show({ kind, plan, path, place, power = 0.5, time = 0 }) {
    root.visible = true
    for (const mesh of Object.values(hand)) mesh.visible = false
    const spot = plan?.place ?? place
    if (!spot) {
      hide()
      return 0
    }
    const px = pixel(spot),
      gain = gainOf(w),
      spec = offerSpecs[kind]
    const r = Math.max(0.42 + spec.size, 17 * px)
    const tone = !plan ? 'bad' : spot.wet ? 'water' : 'good'
    drawRing(spot, r, tone)
    const reach = (1.26 * r) / px
    cross.visible = !plan
    if (!plan) {
      cross.position.set(spot.x, spot.y + 0.05, spot.z)
      cross.scale.setScalar(r * 0.9)
      line.count = trace.count = 0
      end.visible = false
      return reach
    }
    const tossed = plan.toss && path?.length > 2
    if (tossed) drawPath(path, power, Math.max(0.055, 2.6 * px))
    else line.count = trace.count = 0
    const mesh = hand[kind]
    mesh.visible = true
    const { from } = plan
    // The hand trails its load a little. Purely visual, it settles by itself.
    if (lastX != null) swing = mix(swing, clamp((from.x - lastX) * 3.4, -0.5, 0.5), 0.2)
    lastX = from.x
    pose(mesh, kind, {
      x: from.x,
      y: from.y - 0.6,
      z: from.z,
      lift: 0.6,
      yaw: (plan.payload.yaw ?? 0.6) + 0.12 * Math.sin(time * 1.9),
      q: null,
      slope: slopeAt(spot.x, spot.z, spot.low),
      flutter: spec.round ? 0 : 0.16 * Math.sin(time * 3.1) + swing,
      gain
    })
    const roll = plan.rest,
      far = tossed && roll && Math.hypot(roll.x - spot.x, roll.z - spot.z) > 0.55
    end.visible = far && spec.ball
    if (end.visible) {
      end.position.set(roll.x, roll.y + spec.size * gain, roll.z)
      end.scale.setScalar(gain)
    }
    return reach
  }
  function hide() {
    root.visible = false
    lastX = null
    swing = 0
  }
  return { show, hide, pixel, root }
}
// From afar a real fish is a few pixels long. Let small things grow with the
// overview up to twice their size, never in the view that follows the kitten.
export const gainOf = w => 1 + 1.05 * smooth(0.25, 0.95, w.rig.wide ?? 0)
