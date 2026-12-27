// How finely a crown is cut on a phone. One draw call stays one draw call:
// both cuts of a leaf lie in the same index buffer, and the shader has bent
// the full one onto the outline of the coarse one before the range changes.
// A crown far away also keeps fewer, broader leaves. Each leaf leaves at a
// size of its own, so no tree ever changes as a whole and nothing pops.
//
// Sizes are measured in points: CSS pixels that one drawing unit covers. A
// tree therefore looks the same whatever the resolution the budget allows.
// The desktop never comes here; its geometry and shaders are as they were.
import * as T from '#three/three.module.js'
export const view = { value: 400 }
// Fewest leaves a crown may keep, and how much of the rest is in between.
const least = 0.55,
  band = 0.25
// Share of the leaves standing at s points per unit; all of them from `full`.
export const keepAt = (s, full) => Math.min(1, Math.max(least, (s / full) ** 0.7))
// Leaves that have to be submitted, those still shrinking included.
export const drawnAt = (s, full) => Math.min(1, keepAt(s, full) * (1 + band))

// at: place, rank: 0..1 in the order of thinning, cut: points where the full
// cut starts to bend, where it is the coarse one, and where thinning starts.
// Returns x: 0 full cut, 1 coarse; y: size of this leaf; z: extra breadth.
// SHADE is the breadth of the coarse leaves in the shadow map.
export const grainGLSL = `
 uniform float leafView;
 float pointsAt(vec3 at){
  float w=projectionMatrix[2][3]*(viewMatrix*vec4(at,1.)).z+projectionMatrix[3][3];
  return projectionMatrix[1][1]*leafView/max(.4,w);
 }
 vec3 grainOf(vec3 at,float rank,vec3 cut){
 #ifdef SHADE
  return vec3(1.,1.,SHADE);
 #else
  float s=pointsAt(at),keep=clamp(pow(s/cut.z,.7),${least.toFixed(2)},1.);
  // A leaf grows by .2 both ways and by .6 in breadth: the leaves that stay
  // cover exactly what all of them did, and the crown keeps its density.
  return vec3(1.-smoothstep(cut.y,cut.x,s),clamp((keep*${(1 + band).toFixed(2)}-rank)/(${band.toFixed(2)}*keep),0.,1.)*pow(keep,-.2),pow(keep,-.6));
 #endif
 }
`
// A leaf in the way folds back into its stalk as a whole. Nothing is
// discarded any more, so a tiled GPU may reject what the crown hides. The sun
// is a parallel projection, for which sightCut() leaves everything standing.
// reach: how far the leaf extends beyond that place. The nearer to the lens,
// the more of the kitten it covers. A leaf on the desktop is judged at every
// pixel and opens along its length; here one place decides for all of it, so
// way out of the clearing is longer by the leaf, at an even pace: asin() undoes
// the steep middle of smoothstep(). A leaf `reach` long that has come d beyond
// the inner rim then stands at less than d, so its tip never crosses that rim.
export const sparedGLSL = `
 float spared(vec3 at,float seed,float reach){
  float t=(viewMatrix*vec4(at,1.)).z/min(-.01,(viewMatrix*vec4(sightAt,1.)).z);
  float cut=sightCut(at,clearRim+vec2(0.,reach/clamp(t,.4,1.)),reach);
  if(cut<=0.||cut>=1.)return step(cut,.5);
  return 1.-clamp((.5-sin(asin(1.-2.*cut)/3.))*1.15-.15*fract(seed*7.31),0.,1.);
 }
 float spared(vec3 at,float seed){return spared(at,seed,0.);}
`
// Lays several cuts of one leaf behind each other. Returns the ranges too.
export function cuts(...list) {
  const template = {},
    index = [],
    ranges = []
  let base = 0
  for (const cut of list) {
    ranges.push([index.length, cut.index.length])
    for (const i of cut.index) index.push(i + base)
    let n = 0
    for (const [k, [size, a]] of Object.entries(cut.template)) {
      template[k] ??= [size, []]
      for (const x of a) template[k][1].push(x)
      n = a.length / size
    }
    base += n
  }
  return { template, index, ranges }
}
// The full cut of a leaf that knows where its corners go in the coarse one.
// Both are skins made by blade(): `rows` of three with one tip at either end
// each, against two triangles with their widest place at `wide`.
export function foldable(blade, strips, wide) {
  const at = (rows, t) => {
    let j = 1
    while (j < rows.length - 1 && rows[j][1][4] < t) j++
    const f = (t - rows[j - 1][1][4]) / (rows[j][1][4] - rows[j - 1][1][4])
    return rows[j].map((p, i) => p.map((x, q) => rows[j - 1][i][q] + (x - rows[j - 1][i][q]) * f))
  }
  const full = blade(strips),
    flat = { position: [3, []], normal: [3, []], guide: [3, []] },
    index = [],
    to = [],
    face = []
  let k = 0
  const { normal: N } = full.template
  strips.forEach(rows => {
    const [left, , right] = at(rows, wide),
      ends = [rows[0][1], rows[rows.length - 1][1]],
      corner = [ends[0], left, right, ends[1]],
      // One tone for the coarse leaf: the mean of the skin it stands for.
      n = [0, 1, 2].map(q => {
        let s = 0
        for (let i = 0; i < rows.length * 3; i++) s += N[1][(k + i) * 3 + q]
        return s
      }),
      l = Math.hypot(...n) || 1,
      mean = n.map(x => x / l),
      base = flat.position[1].length / 3
    for (const [x, y, z, u, t, lobe] of corner) {
      flat.position[1].push(x, y, z)
      flat.normal[1].push(...mean)
      flat.guide[1].push(u, t, lobe)
    }
    index.push(base, base + 1, base + 2, base + 1, base + 3, base + 2)
    rows.forEach((row, j) =>
      row.forEach((p, i) => {
        const q =
          j === 0
            ? ends[0]
            : j === rows.length - 1
              ? ends[1]
              : i === 1
                ? left.map((x, m) => (x + right[m]) / 2)
                : i
                  ? right
                  : left
        to.push(q[0], q[1], q[2], q[4])
        face.push(...mean)
      })
    )
    k += rows.length * 3
  })
  const n = flat.position[1].length / 3
  full.template.to = [4, to]
  full.template.toward = [3, face]
  flat.to = [4, []]
  flat.toward = [3, flat.normal[1].slice()]
  for (let i = 0; i < n; i++)
    flat.to[1].push(...flat.position[1].slice(i * 3, i * 3 + 3), flat.guide[1][i * 3 + 1])
  return cuts(full, { template: flat, index })
}

// ---- what one draw submits --------------------------------------------
const size = new T.Vector2(),
  spot = new T.Vector3()
// The likeness in the pond is small, rippled and drawn into a target of its
// own. Half the points are plenty for it.
export function measure(renderer) {
  renderer.getSize(size)
  const css = size.y,
    target = renderer.getRenderTarget(),
    inner = target ? target.height < renderer.getDrawingBufferSize(size).y * 0.9 : false
  view.value = 0.5 * css * (inner ? 0.5 : 1)
  return inner
}
// Most points per unit anywhere inside a ball.
export function pointsWithin(camera, { center, radius }) {
  const e = camera.projectionMatrix.elements,
    z = spot.copy(center).applyMatrix4(camera.matrixWorldInverse).z + radius
  return (e[5] * view.value) / Math.max(0.4, e[11] * z + e[15])
}
// grades: ranges [full, coarse, bare?], cut as in grainOf(), ranks when the
// instances are sorted by a random number of their own instead of 0..1.
export function submit(g, grades, points, out = 1) {
  const { ranges, cut, ranks } = grades,
    all = grades.all,
    share = Math.min(drawnAt(points, cut[2]), out)
  g.setDrawRange(...ranges[points > cut[1] ? 0 : 1])
  if (share >= 1) g.instanceCount = all
  else if (!ranks) g.instanceCount = Math.ceil(all * share)
  else {
    let a = 0,
      b = all
    while (a < b) {
      const m = (a + b) >> 1
      if (ranks[m] < share) a = m + 1
      else b = m
    }
    g.instanceCount = a
  }
}
// Gives an instanced mesh the two hooks that choose its cut for each pass.
export function graded(m, grades, shade) {
  const g = m.geometry
  grades.all = g.instanceCount
  g.userData.grades = grades
  m.onBeforeRender = (renderer, _, camera) => {
    m.material.depthWrite = true
    measure(renderer)
    submit(g, grades, pointsWithin(camera, grades.ball || g.boundingSphere), m.userData.out)
    if (m.userData.bare) g.setDrawRange(...grades.bare)
  }
  m.onBeforeShadow = () => {
    g.setDrawRange(...(m.userData.bare ? grades.bare : grades.ranges[1]))
    g.instanceCount = Math.ceil(grades.all * Math.min(shade, m.userData.out))
  }
  // Until the first picture, and for whoever counts what is standing.
  g.setDrawRange(...grades.ranges[0])
  return m
}

// ---- parts of a long hedge ----------------------------------------------
// Shrubs are laid round the island. Neighbours share a mesh, so the lens and
// the sun each leave out what they cannot see without a line of code per
// frame. spots: [x,z] of each shrub; returns the part each one belongs to.
export function parts(spots, reach = 46) {
  const own = new Array(spots.length).fill(-1),
    seeds = []
  spots.forEach(([x, z], i) => {
    let best = -1,
      near = reach
    seeds.forEach((s, k) => {
      const d = Math.hypot(s.x / s.n - x, s.z / s.n - z)
      if (d < near) {
        near = d
        best = k
      }
    })
    if (best < 0) best = seeds.push({ x: 0, z: 0, n: 0 }) - 1
    const s = seeds[best]
    s.x += x
    s.z += z
    s.n++
    own[i] = best
  })
  return { own, count: seeds.length }
}
// The ball round a list of [x,y,z,r,...] rows.
export function ballOf(seat, extra = 0, stride = 4) {
  const box = new T.Box3(),
    sphere = new T.Sphere()
  for (let i = 0; i < seat.length; i += stride) box.expandByPoint(spot.fromArray(seat, i))
  box.getBoundingSphere(sphere)
  sphere.radius += extra
  return sphere
}
