// Measure the underside in side view, on the same subdivided skin as the game.
// The reference axis runs from the two hind pads to the two forepads, so
// rearing up cannot turn a straight belly into an apparent elbow notch.
import { isMain } from '#tools/lib/paths.mjs'

const bins = 384
const centre = (points, rows, axis) => {
  let sum = 0
  for (const i of rows) sum += points[3 * i + axis]
  return sum / rows.length
}

export function sideProfile(rig, index) {
  const { regions: region, controls } = rig.K
  const surface = ids => rig.art.plant.rowsFor(ids)
  const pair = name => [...region[name + '.L'], ...region[name + '.R']]
  const fore = pair('fore'),
    hind = pair('hind')
  const sole = i => controls[i][1] < 0.055
  const toes = surface(fore.filter(sole)),
    heels = surface(hind.filter(sole))
  const trunk = test => surface(region.body.filter(i => test(...controls[i])))
  const chest = trunk((x, y, z) => z > -0.035 && y > 0.37 && y < 0.69)
  const hips = trunk((x, y, z) => z < -0.64 && y > 0.39 && y < 0.8)

  // Taking the union before applying the skin weights keeps the joint seams.
  // Exclude ears, head and tail, which can cross an arm in this projection.
  const rows = surface([...region.body, ...fore, ...hind])
  const inside = new Set(rows)
  const edges = []
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i],
      b = index[i + 1],
      c = index[i + 2]
    if (inside.has(a) && inside.has(b) && inside.has(c)) edges.push(a, b, b, c, c, a)
  }
  const u = new Float64Array(rig.K.renderOffsets.length - 1),
    v = new Float64Array(u.length)
  const bottom = new Float64Array(bins + 1)
  const hull = []

  return points => {
    const dy = (a, b) => centre(points, a, 1) - centre(points, b, 1)
    const dz = (a, b) => centre(points, a, 2) - centre(points, b, 2)
    const angle = (Math.atan2(dy(chest, hips), dz(chest, hips)) * 180) / Math.PI
    const z = centre(points, heels, 2),
      y = centre(points, heels, 1)
    const height = dy(toes, heels),
      reach = dz(toes, heels)
    const length = Math.hypot(height, reach)
    if (!(length > 0.05)) throw Error('无法区分前后掌的侧视投影')
    const cos = reach / length,
      sin = height / length
    let lo = Infinity,
      hi = -Infinity
    for (const i of rows) {
      const x = points[3 * i + 2] - z,
        h = points[3 * i + 1] - y
      u[i] = cos * x + sin * h
      v[i] = cos * h - sin * x
      lo = Math.min(lo, u[i])
      hi = Math.max(hi, u[i])
    }
    const dx = (hi - lo) / bins
    for (const i of rows) u[i] = (u[i] - lo) / dx
    // Intersect each projected edge with the scan lines. Vertex minima alone
    // leave holes in the profile whenever a limb stretches.
    bottom.fill(Infinity)
    for (let i = 0; i < edges.length; i += 2) {
      let a = edges[i],
        b = edges[i + 1]
      if (u[b] < u[a]) [a, b] = [b, a]
      if (u[b] === u[a]) continue
      const slope = (v[b] - v[a]) / (u[b] - u[a])
      for (let j = Math.ceil(u[a]); j <= u[b]; j++) bottom[j] = Math.min(bottom[j], v[a] + (j - u[a]) * slope)
    }
    // The lower convex hull bridges the spaces under the wrist and hock.
    hull.length = 0
    for (let i = 0; i <= bins; i++) {
      if (!Number.isFinite(bottom[i])) continue
      while (hull.length >= 2) {
        const a = hull.at(-2),
          b = hull.at(-1)
        if ((bottom[i] - bottom[b]) * (b - a) > (bottom[b] - bottom[a]) * (i - b)) break
        hull.pop()
      }
      hull.push(i)
    }
    // Ignore the round toe caps. The first third belongs to the hock.
    // Measure area as well as depth so an isolated crease cannot stand in
    // for an arm that is visibly separated from the abdomen.
    let frontGap = 0,
      rearGap = 0,
      frontArea = 0
    for (let k = 1; k < hull.length; k++) {
      const a = hull[k - 1],
        b = hull[k]
      const slope = (bottom[b] - bottom[a]) / (b - a)
      for (let i = a; i < b; i++) {
        const along = (lo + i * dx) / length
        if (along < 0.11 || along > 0.89 || !Number.isFinite(bottom[i])) continue
        const gap = bottom[i] - bottom[a] - (i - a) * slope
        if (along < 1 / 3) rearGap = Math.max(rearGap, gap)
        else {
          frontGap = Math.max(frontGap, gap)
          frontArea += gap * dx
        }
      }
    }
    return { frontGap, rearGap, frontArea, angle }
  }
}

// node tests/support/profile.mjs 讨抱 33 52 69
if (isMain(import.meta.url)) {
  const { K, idx, r, out } = await import('#tests/support/character.mjs')
  const { sample } = await import('#animation/motion.mjs')
  const { subdivide } = await import('#character/mesh/binding.mjs')
  const { loadClip } = await import('#tools/build/content.mjs')
  const [id = '讨抱', ...frames] = process.argv.slice(2)
  const clip = loadClip('game', id)
  const profile = sideProfile(r, idx)
  for (const t of frames.length ? frames.map(Number) : clip.markers.map(([t]) => t)) {
    if (!(t >= 0 && t <= clip.end)) throw Error('帧号超出动作范围')
    r.pose(sample(clip, t))
    subdivide(K, r.cPose, out)
    console.log(id, t, profile(out))
  }
}
