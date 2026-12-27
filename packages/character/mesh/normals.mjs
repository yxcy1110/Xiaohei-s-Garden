import { Sphere, Box3 } from '#three/three.module.js'
import { kernelBehind } from './kernel.mjs'
// One indexed pass, equivalent to area-weighted computeVertexNormals() for this closed mesh.
// Position is already in model space. Refit both bounds so ray-picking follows the posed paw.
export function updateGeometry(geo) {
  const p = geo.attributes.position.array,
    idx = geo.index.array,
    n = geo.attributes.normal.array
  geo.boundingBox ??= new Box3()
  geo.boundingSphere ??= new Sphere()
  const kernel = kernelBehind(p, n)
  if (kernel) {
    kernel.normals()
    const { bounds, reach } = kernel
    geo.attributes.normal.needsUpdate = true
    geo.boundingBox.min.fromArray(bounds, 0)
    geo.boundingBox.max.fromArray(bounds, 4)
    geo.boundingBox.getCenter(geo.boundingSphere.center)
    geo.boundingSphere.radius = Math.sqrt(reach[0])
    return
  }
  n.fill(0)
  for (let i = 0; i < idx.length; i += 3) {
    const a = 3 * idx[i],
      b = 3 * idx[i + 1],
      c = 3 * idx[i + 2]
    const ux = p[b] - p[a],
      uy = p[b + 1] - p[a + 1],
      uz = p[b + 2] - p[a + 2],
      vx = p[c] - p[a],
      vy = p[c + 1] - p[a + 1],
      vz = p[c + 2] - p[a + 2]
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx
    n[a] += x
    n[b] += x
    n[c] += x
    n[a + 1] += y
    n[b + 1] += y
    n[c + 1] += y
    n[a + 2] += z
    n[b + 2] += z
    n[c + 2] += z
  }
  let x = Infinity,
    y = Infinity,
    z = Infinity,
    X = -Infinity,
    Y = -Infinity,
    Z = -Infinity
  for (let i = 0; i < p.length; i += 3) {
    x = Math.min(x, p[i])
    y = Math.min(y, p[i + 1])
    z = Math.min(z, p[i + 2])
    X = Math.max(X, p[i])
    Y = Math.max(Y, p[i + 1])
    Z = Math.max(Z, p[i + 2])
    const length = Math.sqrt(n[i] ** 2 + n[i + 1] ** 2 + n[i + 2] ** 2) || 1
    n[i] /= length
    n[i + 1] /= length
    n[i + 2] /= length
  }
  geo.attributes.normal.needsUpdate = true
  geo.boundingBox.min.set(x, y, z)
  geo.boundingBox.max.set(X, Y, Z)
  // Keep the same tight sphere as Three's computeBoundingSphere().
  // We already have the posed box, so only the squared distances remain.
  const { center } = geo.boundingSphere
  geo.boundingBox.getCenter(center)
  let d2 = 0
  for (let i = 0; i < p.length; i += 3) {
    const dx = p[i] - center.x,
      dy = p[i + 1] - center.y,
      dz = p[i + 2] - center.z
    d2 = Math.max(d2, dx * dx + dy * dy + dz * dz)
  }
  geo.boundingSphere.radius = Math.sqrt(d2)
}
