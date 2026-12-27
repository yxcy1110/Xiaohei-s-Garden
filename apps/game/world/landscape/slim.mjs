// Shorter vertex formats for telephones. Positions stay as they are, since the
// pointer, the camera and the foreground read them on the processor.
import { BufferAttribute, DataUtils, Float16BufferAttribute } from '#three/three.module.js'

const half = DataUtils.toHalfFloat
// Four bytes for a direction. The fourth keeps the next vertex aligned. Some
// builders leave a normal longer than one, which keeps its direction here.
function short(a) {
  const { array, count } = a,
    out = new Int8Array(4 * count)
  for (let i = 0; i < count; i++) {
    const x = array[3 * i],
      y = array[3 * i + 1],
      z = array[3 * i + 2],
      s = 127 / Math.max(1, Math.abs(x), Math.abs(y), Math.abs(z))
    out[4 * i] = Math.round(s * x)
    out[4 * i + 1] = Math.round(s * y)
    out[4 * i + 2] = Math.round(s * z)
  }
  return new BufferAttribute(out, 4, true)
}
// Half floats for the attributes named in `soft`. They have eleven bits, so
// this suits colours and shares, not lengths along a wall.
export function slim(mesh, ...soft) {
  const g = mesh.geometry
  if (g.attributes.normal.array instanceof Float32Array) g.setAttribute('normal', short(g.attributes.normal))
  for (const name of soft) {
    const { array, itemSize } = g.attributes[name],
      out = new Uint16Array(array.length)
    for (let i = 0; i < out.length; i++) out[i] = half(array[i])
    g.setAttribute(name, new Float16BufferAttribute(out, itemSize))
  }
  return mesh
}
