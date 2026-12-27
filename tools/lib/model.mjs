// 无需在 Node 中解码贴图。测试直接读取与浏览器相同的 GLB 坐标和逆绑定矩阵。
import fs from 'node:fs'
import { Matrix4 } from '#three/three.module.js'
import { model as glb, blend } from '#tools/lib/paths.mjs'
export const blendPath = blend
export function model(file = glb) {
  const g = fs.readFileSync(file)
  if (
    g.toString('ascii', 0, 4) !== 'glTF' ||
    g.readUInt32LE(4) !== 2 ||
    g.readUInt32LE(8) !== g.length ||
    g.toString('ascii', 16, 20) !== 'JSON'
  )
    throw Error('母模 GLB 文件头错误')
  const len = g.readUInt32LE(12),
    json = JSON.parse(g.subarray(20, 20 + len))
  function get(id) {
    const a = json.accessors[id],
      view = json.bufferViews[a.bufferView]
    const Type = { 5126: Float32Array, 5123: Uint16Array, 5125: Uint32Array }[a.componentType]
    if (view.byteStride) throw Error('不支持交错布局')
    return new Type(
      g.buffer,
      g.byteOffset + 28 + len + (view.byteOffset || 0) + (a.byteOffset || 0),
      a.count * { VEC2: 2, VEC3: 3, MAT4: 16, SCALAR: 1 }[a.type]
    )
  }
  const p = json.meshes[0].primitives[0],
    inv = get(json.skins[0].inverseBindMatrices)
  const inverses = json.skins[0].joints.map((i, j) => new Matrix4().fromArray(inv, j * 16))
  const image = json.bufferViews[json.images[0].bufferView],
    start = 28 + len + (image.byteOffset || 0)
  return {
    uv: get(p.attributes.TEXCOORD_0),
    image: g.subarray(start, start + image.byteLength),
    K: json.asset.extras.KittenBind,
    rest: get(p.attributes.POSITION),
    idx: get(p.indices),
    inverses,
    json
  }
}
