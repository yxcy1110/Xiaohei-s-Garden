// One mesh may hold a whole house or a large patch of the ground. A pass needs only
// a part of it, and from afar with fewer faces. The faces of such a mesh lie in
// leaves: what is close in the index is close in the garden, too. There is one
// index for each version, all with the same leaves in the same order. This
// finds the leaves that a camera sees and sends them in few stretches. The
// mesh, its material and its vertices stay the same objects, and between two
// draws the index and the draw range are whole again for everybody else.
import { BufferAttribute, BufferGeometry, DoubleSide, Matrix4 } from '#three/three.module.js'
import { water } from '#game/world/terrain/land.mjs'
import { origin, sharpness } from './sight.mjs'

// One draw call less is worth this many faces more.
export const price = 2000
// Per node: box, second child or 0, leaf number.
const wide = 8,
  // Shadows are drawn for the next picture as well. Until then the lens moves
  // and turns at least this far, or as far as it did since the last ones.
  slack = 3,
  turn = 0.06

// A binary tree over the leaves `from` to `to`, written parent, first half,
// second half. `ends` has the first face of every leaf and the end of the last.
export function plant(position, index, ends, from = 0, to = ends.length - 1) {
  const t = new Float64Array(Math.max(0, 2 * (to - from) - 1) * wide)
  let used = 0
  function leaf(o, from, to) {
    t.fill(Infinity, o, o + 3)
    t.fill(-Infinity, o + 3, o + 6)
    for (let i = 3 * from; i < 3 * to; i++)
      for (let k = 0, v = 3 * index[i]; k < 3; k++) {
        const w = position[v + k]
        if (w < t[o + k]) t[o + k] = w
        if (w > t[o + 3 + k]) t[o + 3 + k] = w
      }
  }
  function grow(a, b) {
    const o = wide * used++
    if (b - a === 1) {
      leaf(o, ends[a], ends[b])
      t[o + 7] = a
      return o
    }
    const half = (a + b) >> 1,
      l = grow(a, half),
      r = grow(half, b)
    for (let k = 0; k < 3; k++) {
      t[o + k] = Math.min(t[l + k], t[r + k])
      t[o + 3 + k] = Math.max(t[l + 3 + k], t[r + 3 + k])
    }
    t[o + 6] = r / wide
    return o
  }
  if (to > from) grow(from, to)
  return t
}

export class Stretches {
  // `ends` has the bounds of the leaves for every version, the full one first.
  // A level is good enough from where its error `rises[level]` is too small to
  // be seen, and draws `version[level]`. Leaves of the second tree never cast a
  // shadow. `margin` covers what the vertex shader moves.
  constructor({ trees, ends, rises, version, margin }) {
    const leaves = ends[0].length - 1
    Object.assign(this, { trees, ends, rises, version, margin })
    // Tells the box of a leaf that needs the full version all the same.
    this.dense = null
    this.planes = new Float64Array(24)
    this.view = new Float64Array(24)
    this.light = new Float64Array(3)
    this.eye = new Float64Array(3)
    this.lens = new Float64Array(9)
    this.from = new Float64Array(rises.length)
    // The leaves in sight and the coarsest version each may be drawn with.
    this.seen = new Int32Array(leaves)
    this.least = new Uint8Array(leaves)
    this.best = new Float64Array(ends.length)
    this.back = new Int8Array(leaves * ends.length)
    // First and last face of each stretch, once for the full index and once
    // for the one of all other versions.
    this.runs = [0, 1].map(() => ({ from: new Int32Array(leaves), to: new Int32Array(leaves), length: 0 }))
  }
  // Fills the runs with what `camera` can see. `scale` is the sharpness of the
  // picture and `eye` where it is looked at from. A shadow is never fine.
  look(camera, scale = Infinity, shadow = false, eye = camera) {
    planes(camera, this.margin, this.planes)
    this.shadow = shadow
    if (shadow) this.follow(camera, eye)
    origin(eye, this.eye)
    for (let i = 0; i < this.from.length; i++) this.from[i] = (this.rises[i] * scale) ** 2 || 0
    if (shadow && this.from.length > 1) this.from[1] = 0
    this.count = 0
    for (const t of this.trees) {
      if (t.length) this.walk(t, 0, 63)
      if (shadow) break
    }
    this.join()
  }
  // What the next picture may see of these shadows.
  follow(light, eye) {
    const { lens } = this,
      l = light.matrixWorld.elements,
      e = eye.matrixWorld.elements
    let moved = 0,
      turned = 0
    planes(eye, this.margin, this.view)
    for (let k = 0; k < 3; k++) {
      this.light[k] = -l[8 + k]
      moved += (e[12 + k] - lens[k]) ** 2
      turned += (e[k] - lens[3 + k]) ** 2 + (e[8 + k] - lens[6 + k]) ** 2
      lens[k] = e[12 + k]
      lens[3 + k] = e[k]
      lens[6 + k] = e[8 + k]
    }
    this.room = Math.max(slack, Math.sqrt(moved))
    this.turn = Math.max(turn, Math.sqrt(turned))
  }
  walk(t, node, mask) {
    const o = node * wide,
      { planes: p, eye } = this
    for (let i = 0; i < 6; i++) {
      if (!(mask & (1 << i))) continue
      const a = p[4 * i],
        b = p[4 * i + 1],
        c = p[4 * i + 2],
        d = p[4 * i + 3],
        x = a > 0 ? 3 : 0,
        y = b > 0 ? 4 : 1,
        z = c > 0 ? 5 : 2
      if (t[o + x] * a + t[o + y] * b + t[o + z] * c + d < 0) return
      if (t[o + 3 - x] * a + t[o + 5 - y] * b + t[o + 7 - z] * c + d >= 0) mask &= ~(1 << i)
    }
    if (this.shadow && this.idle(t, o)) return
    if (t[o + 6]) {
      this.walk(t, node + 1, mask)
      this.walk(t, t[o + 6], mask)
      return
    }
    const near = away(t, o, eye),
      leaf = t[o + 7]
    let level = this.rises.length - 1
    while (level && near < this.from[level]) level--
    const version = this.dense?.(t, o) ? 0 : this.version[level],
      list = this.ends[version]
    // From afar nothing may be left of a leaf.
    if (list[leaf] === list[leaf + 1]) return
    this.seen[this.count] = leaf
    this.least[this.count++] = version
  }
  // Whether the shadow of a box falls neither into the picture nor into what
  // the pond may mirror. It does when the box lies behind one side of the
  // view and the light carries its shadow farther away from there.
  idle(t, o) {
    const { view: p, light } = this
    let room = 0
    for (let flip = 1; flip > -2; flip -= 2) {
      let out = false
      for (let i = 0; i < 24 && !out; i += 4) {
        const a = p[i],
          b = flip * p[i + 1],
          c = p[i + 2],
          d = p[i + 3] + (flip < 0 ? 2 * water * p[i + 1] : 0)
        if (a * light[0] + b * light[1] + c * light[2] > 0) continue
        const past = a * t[o + (a > 0 ? 3 : 0)] + b * t[o + (b > 0 ? 4 : 1)] + c * t[o + (c > 0 ? 5 : 2)] + d
        if (past >= 0) continue
        room ||= this.room + this.turn * Math.sqrt(away(t, o, this.lens))
        out = past + room < 0
      }
      if (!out) return false
    }
    return true
  }
  // Leaves in sight are drawn in one go as long as the hidden ones between them,
  // or a finer version than needed, cost less than another draw call. Goes
  // through them once and keeps the cheapest way to end in each version.
  join() {
    const { ends, seen, least, best, back, runs, count } = this,
      n = ends.length
    // With a single index the only decision is whether to bridge each gap.
    // Emit in the original order so translucent surfaces blend as before.
    if (n === 1) {
      const r = runs[0],
        cuts = ends[0]
      r.length = 0
      for (let i = 0; i < count; i++) {
        const leaf = seen[i]
        if (!r.length || cuts[leaf] - r.to[r.length - 1] > price) r.from[r.length++] = cuts[leaf]
        r.to[r.length - 1] = cuts[leaf + 1]
      }
      return
    }
    let low = 0,
      last = 0
    best.fill(Infinity)
    for (let i = 0; i < count; i++) {
      const leaf = seen[i],
        jump = low + price,
        old = last
      low = Infinity
      for (let v = 0; v < n; v++) {
        if (v > least[i]) {
          best[v] = Infinity
          continue
        }
        const stay = i ? best[v] + ends[v][leaf] - ends[v][seen[i - 1] + 1] : Infinity
        back[n * i + v] = stay <= jump ? -1 : old
        best[v] = Math.min(stay, jump) + ends[v][leaf + 1] - ends[v][leaf]
        if (best[v] < low) {
          low = best[v]
          last = v
        }
      }
    }
    for (const r of runs) r.length = 0
    for (let i = count - 1, end = i; i >= 0; i--) {
      const from = back[n * i + last]
      if (from < 0) continue
      const r = runs[+!!last]
      r.from[r.length] = ends[last][seen[i]]
      r.to[r.length++] = ends[last][seen[end] + 1]
      end = i - 1
      last = from
    }
  }
}
// Square of the distance from a point to a box.
function away(t, o, at) {
  let sum = 0
  for (let k = 0; k < 3; k++) sum += Math.max(0, t[o + k] - at[k], at[k] - t[o + 3 + k]) ** 2
  return sum
}
const clip = new Matrix4()
// The six sides of what a camera sees, each moved out by `margin`.
function planes(camera, margin, p) {
  const e = clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements
  for (let i = 0; i < 6; i++) {
    const k = i >> 1,
      s = i & 1 ? 1 : -1,
      o = 4 * i
    for (let j = 0; j < 4; j++) p[o + j] = e[4 * j + 3] + s * e[4 * j + k]
    const l = Math.sqrt(p[o] ** 2 + p[o + 1] ** 2 + p[o + 2] ** 2) || 1
    for (let j = 0; j < 4; j++) p[o + j] /= l
    p[o + 3] += margin
  }
}

// Draws `mesh` in stretches from now on. Its index is the full version and
// `rest` has all others. Its world matrix has to be the unit matrix. A hook
// that is already there keeps running first. `early` sends the full index to
// the graphics card with the very first picture, before anybody comes close.
export function stretch(mesh, rows, rest, early = true) {
  const g = mesh.geometry,
    // Shares the vertices, so the other versions cost no switching of buffers.
    low = rest && new BufferGeometry()
  if (low) {
    low.attributes = g.attributes
    low.setIndex(new BufferAttribute(rest, 1))
  }
  rows.rest = rest
  // Another mesh over the same geometry can draw the same stretches.
  rows.lend = twin => hook(twin, g, low, rows, early)
  mesh.userData.parcels = rows
  return rows.lend(mesh)
}
const range = (g, { from, to }, i) => g.setDrawRange(3 * from[i], 3 * (to[i] - from[i]))
function hook(mesh, g, low, rows, early) {
  const [full, coarse] = rows.runs,
    before = mesh.onBeforeRender
  // Three itself draws the first stretch of the full index. A range below zero
  // makes it prepare the material and skip the empty draw call.
  function first() {
    if (full.length) range(g, full, 0)
    else g.setDrawRange(0, early ? 0 : -1)
    early = false
  }
  function rest(renderer, scene, camera, material, group) {
    for (let i = 1; i < full.length; i++) {
      range(g, full, i)
      renderer.renderBufferDirect(camera, scene, g, material, mesh, group)
    }
    g.setDrawRange(0, Infinity)
    for (let i = 0; i < coarse.length; i++) {
      range(low, coarse, i)
      renderer.renderBufferDirect(camera, scene, low, material, mesh, group)
    }
  }
  mesh.onBeforeRender = function (renderer, scene, camera, geometry, material, group) {
    before.call(this, renderer, scene, camera, geometry, material, group)
    // Both sides of a glaze are two draws of their own inside three.
    if (material.transparent && material.side === DoubleSide && !material.forceSinglePass) return
    rows.look(camera, sharpness(renderer, camera))
    first()
  }
  mesh.onAfterRender = (renderer, scene, camera, geometry, material, group) => {
    if (g.drawRange.count !== Infinity) rest(renderer, scene, camera, material, group)
  }
  mesh.onBeforeShadow = (renderer, object, camera, light) => {
    // Judged by the page it falls on; the current target is the shadow map.
    // The edge of a shadow is soft and hides twice the error.
    rows.look(light, sharpness(renderer, camera, null) / 2, true, camera)
    first()
  }
  mesh.onAfterShadow = (renderer, object, camera, light, geometry, material, group) =>
    rest(renderer, null, light, material, group)
  return mesh
}
