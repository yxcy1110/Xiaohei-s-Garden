// Bamboo rails and a length of oiled cotton. The cloth lies in pleats
// against the back rail when the sun is out. The weighted bar slides
// down both rails when a shower reaches the yard.
import { House, K, mix } from './courtyard-kit.mjs'
import { lineLength } from './cloth-wind.mjs'
import { overLine } from './awning-plan.mjs'
import { DynamicDrawUsage } from '#three/three.module.js'

export function awning(b, plan, closed) {
  const { width, depth, turn, x, z, back, pitch, roll } = plan
  const first = -depth / 2,
    last = depth / 2
  const w = width / 2,
    line = plan === overLine
  const span = depth * mix(roll, 1, closed)
  const pale = 0xd8b77d,
    dark = 0x986339,
    straw = 0xb99350
  b.within(x, back, z, turn, () => {
    const top = u => -pitch * u
    const front = top(depth)
    b.as(K.wood, () => {
      const rail = (a, b1, c = straw, r = 0.089) => b.rod(c, a, b1, r, r, { seg: 8 })
      for (const end of [-1, 1]) {
        const side = end * (w - 0.046)
        rail([side, -0.05, first - 0.13], [side, front - 0.05, last + 0.1], pale)
        if (line) {
          for (const q of [first, last])
            rail([1.59, -2.33, q * 0.6], [side, top(q - first) - 0.09, q], dark, 0.073)
        } else {
          for (const q of [first, last])
            rail([end * 4.39, -1.96, (q < 0 ? -1 : 1) * 1.47], [side, top(q - first) - 0.09, q], straw, 0.112)
        }
      }
      rail([-w - 0.15, 0, first], [w + 0.15, 0, first], dark, 0.12)
      rail([-w - 0.18, top(span), first + span], [w + 0.18, top(span), first + span], pale, 0.096)
      for (const end of [-1, 1]) {
        const knot = end * (w - 0.05)
        rail([knot - 0.118, top(span), first + span], [knot + 0.118, top(span), first + span], dark, 0.125)
      }
    })
    const cloth = line ? 0xb1c3b9 : 0xd7ad73
    const border = line ? 0x435f65 : 0x904332
    const steps = line ? 24 : 44
    b.as(K.cloth, () =>
      b.sheet(
        steps,
        32,
        (i, j) => {
          const u = i / steps,
            v = j / 32,
            d = v * span
          const flap = Math.sin(v * Math.PI)
          const sag = 0.089 * (1 - 4 * (u - 0.5) ** 2) * flap
          const crease = (0.112 - 0.098 * closed) * Math.sin(8 * v * Math.PI) ** 2
          const y = top(d) + 0.105 + crease - sag + 0.021 * flap * Math.sin(23 * u + 2 * v)
          const edge = i === 1 || i === steps - 1 || j === 30 || j === 27
          return [
            (u - 0.5) * width,
            y,
            first + d,
            edge ? border : cloth,
            0.95 + 0.052 * Math.cos(1.57 * j),
            u * width,
            v * depth
          ]
        },
        { toward: [0, 1, 0], two: true }
      )
    )
  })
}

// Update just the changed range of each attribute. Normals and flex use
// the same packed bytes as the house. Geometry, depth, wetness and shadow
// all use the same fold, including on a seek or a sudden weather change.
export function rigAwning(mesh, seed, draw, wash = false) {
  const rig = new House(seed)
  draw(rig, 1)
  const source = mesh.geometry,
    wet = rig.geometry()
  source.boundingBox.union(wet.boundingBox)
  source.boundingBox.getBoundingSphere(source.boundingSphere)
  const tracks = []
  for (const name of ['position', 'normal', 'tone']) {
    const a = source.attributes[name],
      x = a.array,
      y = wet.attributes[name].array
    if (x.length !== y.length) throw Error('雨棚收放点序不一致')
    let lo = 0,
      hi = x.length
    while (lo < hi && x[lo] === y[lo]) lo++
    while (lo < hi && x[hi - 1] === y[hi - 1]) hi--
    if (lo === hi) continue
    lo -= lo % a.itemSize
    hi = Math.ceil(hi / a.itemSize) * a.itemSize
    a.setUsage(DynamicDrawUsage)
    tracks.push({ lo, a, dry: x.slice(lo, hi), wet: y.slice(lo, hi) })
  }
  // The line hangs in a parabola. Interpolating just its two end poses
  // would float the pegs above the line midway through a slide. Subtract
  // the chord error for every point travelling along that same parabola.
  const lengths = []
  if (wash) {
    const { position: a } = source.attributes,
      b = wet.attributes.position
    for (let i = 0; i < a.count; i++) {
      const dx = b.getX(i) - a.getX(i),
        dz = b.getZ(i) - a.getZ(i)
      const slide = (dx * Math.cos(overLine.turn) - dz * Math.sin(overLine.turn)) / lineLength
      if (Math.abs(slide) > 0.001) lengths.push([i, 4 * slide * slide])
    }
  }
  wet.dispose()
  let last = 0
  return pull => {
    if (last === pull) return
    for (const { lo, a, dry, wet } of tracks) {
      for (let i = 0; i < dry.length; i++) a.array[lo + i] = mix(dry[i], wet[i], pull)
      a.clearUpdateRanges()
      a.addUpdateRange(lo, dry.length)
      a.needsUpdate = true
    }
    const pos = source.attributes.position
    for (const [i, h] of lengths) pos.setY(i, pos.getY(i) - h * pull * (1 - pull))
    last = pull
  }
}
