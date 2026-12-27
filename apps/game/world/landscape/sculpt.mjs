// Small, indexed vertex-colour batches for the miniature scenery.
// All geometry, colours and normals are constructed locally.
import * as T from '#three/three.module.js'
export const tau = Math.PI * 2,
  V = T.Vector3
export const v = (x = 0, y = 0, z = 0) => new V(x, y, z)
export const tint = (a, b, w) => new T.Color(a).lerp(new T.Color(b), w)
const up = v(0, 1, 0),
  ax = v(),
  n = v(),
  p = v(),
  color = new T.Color(),
  e = new T.Euler(),
  Q = new T.Quaternion()
const geos = new Map()
const cache = (key, fn) => (geos.has(key) ? geos.get(key) : (geos.set(key, fn()), geos.get(key)))
const sphere = k => cache('o' + k, () => new T.SphereGeometry(1, k, Math.max(4, Math.ceil(k * 0.62))))
const rounded = (w, h, d, r) => {
  const g = new T.BoxGeometry(w, h, d, 3, 3, 3),
    a = g.attributes.position,
    b = g.attributes.normal
  const bound = v(w / 2 - r, h / 2 - r, d / 2 - r)
  for (let i = 0; i < a.count; i++) {
    n.fromBufferAttribute(a, i)
    for (let k of ['x', 'y', 'z']) if (Math.abs(n[k]) < bound[k] + r * 0.4) n[k] = Math.sign(n[k]) * bound[k]
    p.copy(n).clamp(bound.clone().negate(), bound)
    n.sub(p).normalize()
    p.addScaledVector(n, r)
    a.setXYZ(i, p.x, p.y, p.z)
    b.setXYZ(i, n.x, n.y, n.z)
  }
  return g
}
export class Batch {
  constructor() {
    this.p = []
    this.n = []
    this.c = []
    this.idx = []
  }
  vertex(x, y, z, nx, ny, nz, c, f = 1) {
    const j = this.p.length / 3
    this.p.push(x, y, z)
    this.n.push(nx, ny, nz)
    this.c.push(c.r * f, c.g * f, c.b * f)
    return j
  }
  push(g, c, x, y, z, w, h, d, rotation = null, gain = 0) {
    const a = g.attributes.position,
      b = g.attributes.normal,
      offset = this.p.length / 3
    const q = rotation ? (rotation.isQuaternion ? rotation : Q.setFromEuler(e.set(...rotation))) : null
    color.set(c)
    for (let i = 0; i < a.count; i++) {
      p.set(a.getX(i) * w, a.getY(i) * h, a.getZ(i) * d)
      n.set(b.getX(i) / w, b.getY(i) / h, b.getZ(i) / d).normalize()
      if (q) {
        p.applyQuaternion(q)
        n.applyQuaternion(q)
      }
      const f = gain ? Math.max(0.34, 1 + gain * ((p.y / h) * 0.77 + n.y * 0.21)) : 1
      this.vertex(p.x + x, p.y + y, p.z + z, n.x, n.y, n.z, color, f)
    }
    const idx = g.index?.array
    if (idx) for (let i = 0; i < idx.length; i++) this.idx.push(offset + idx[i])
    else for (let i = 0; i < a.count; i++) this.idx.push(offset + i)
    return this
  }
  ball(c, x, y, z, w, h = w, d = w, rot = null, k = 12, shade = 0.19) {
    return this.push(sphere(k), c, x, y, z, w, h, d, rot, shade)
  }
  box(c, x, y, z, w, h, d, rot = null, bevel = 0) {
    if (bevel > 0) {
      const r = Math.min(0.49 * w, 0.49 * h, 0.49 * d, bevel)
      const g = cache('b' + [w, h, d, r].join(','), () => rounded(w, h, d, r))
      return this.push(g, c, x, y, z, 1, 1, 1, rot, 0.13)
    }
    return this.push(
      cache('b', () => new T.BoxGeometry()),
      c,
      x,
      y,
      z,
      w,
      h,
      d,
      rot
    )
  }
  cyl(c, x, y, z, lo, hi, h, rot = null, k = 12, shade = 0.16) {
    const a = hi / lo
    const g = cache('c' + a + ' ' + k, () => new T.CylinderGeometry(a, 1, 1, k))
    return this.push(g, c, x, y, z, lo, h, lo, rot, shade)
  }
  limb(c, a, b, r, t = r, k = 9) {
    ax.subVectors(b, a)
    const len = ax.length()
    if (len < 0.00001) return this
    Q.setFromUnitVectors(up, ax.normalize())
    return this.cyl(c, (a.x + b.x) * 0.5, (a.y + b.y) * 0.5, (a.z + b.z) * 0.5, r, t, len, Q, k)
  }
  hoop(c, x, y, z, r, t, rot = null, k = 20) {
    return this.push(
      cache('h' + t / r + ' ' + k, () => new T.TorusGeometry(1, t / r, 7, k)),
      c,
      x,
      y,
      z,
      r,
      r,
      r,
      rot
    )
  }
  // A six-point bent blade with a central rib. Its bottom is darker than
  // the tip and it remains legible viewed from the top.
  leaf(c, x, y, z, angle, len, w, high, lift = 0.2) {
    const a = Math.sin(angle),
      b = Math.cos(angle),
      u = b * w,
      d = -a * w
    const i = this.p.length / 3,
      l = len * 0.45
    color.set(c)
    this.vertex(x, y, z, 0, 1, 0, color, 0.52)
    this.vertex(x + l * a + u, y + high * 0.58, z + l * b + d, b * 0.59, 0.8, -a * 0.59, color)
    this.vertex(x + l * a, y + high * 0.58 + w * lift, z + l * b, 0, 1, 0, color, 1.13)
    this.vertex(x + l * a - u, y + high * 0.58, z + l * b - d, -b * 0.59, 0.8, a * 0.59, color)
    this.vertex(x + len * a, y + high, z + len * b, a * 0.31, 0.95, b * 0.31, color, 1.25)
    this.idx.push(i, i + 2, i + 1, i, i + 3, i + 2, i + 2, i + 4, i + 1, i + 2, i + 3, i + 4)
    return this
  }
  geo() {
    const g = new T.BufferGeometry()
    for (let [k, a] of [
      ['position', this.p],
      ['normal', this.n],
      ['color', this.c]
    ])
      g.setAttribute(k, new T.Float32BufferAttribute(a, 3))
    g.setIndex(this.idx)
    return g
  }
  send(parent, opts = {}) {
    if (!this.idx.length) return
    const g = this.geo(),
      C = opts.unlit ? T.MeshBasicMaterial : T.MeshLambertMaterial
    const mesh = new T.Mesh(
      g,
      opts.material ||
        new C({ vertexColors: true, side: opts.two ? T.DoubleSide : T.FrontSide, fog: opts.fog !== false })
    )
    mesh.receiveShadow = opts.receive !== false
    mesh.castShadow = opts.cast !== false && !opts.unlit
    mesh.name = opts.name || '草地'
    parent.add(mesh)
    this.p = []
    this.n = []
    this.c = []
    this.idx = []
    return mesh
  }
}
export function releaseTemplates() {
  geos.clear()
}
