import { Box3, BufferGeometry, Matrix4, Mesh, Ray } from '#three/three.module.js'
// The ground meshes are laid out in strips of nearby faces. Keep their
// original order, including ties along shared edges and across materials.
const span = 256 * 3
function ranges(index, position) {
  const boxes = new Float64Array(6 * Math.ceil(index.count / span))
  const points = position.array,
    links = index.array
  for (let start = 0, j = 0; start < index.count; start += span, j += 6) {
    const end = Math.min(start + span, index.count)
    let x0 = Infinity,
      y0 = Infinity,
      z0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity,
      z1 = -Infinity
    for (let i = start; i < end; i++) {
      const id = links[i] * 3,
        x = points[id],
        y = points[id + 1],
        z = points[id + 2]
      if (x < x0) x0 = x
      if (y < y0) y0 = y
      if (z < z0) z0 = z
      if (x > x1) x1 = x
      if (y > y1) y1 = y
      if (z > z1) z1 = z
    }
    // Give grazing rays and flat water a little room for roundoff. The
    // final triangle test is still the renderer's exact test.
    const pad = 1e-6
    boxes[j] = x0 - pad
    boxes[j + 1] = y0 - pad
    boxes[j + 2] = z0 - pad
    boxes[j + 3] = x1 + pad
    boxes[j + 4] = y1 + pad
    boxes[j + 5] = z1 + pad
  }
  return boxes
}
// The typed reads above match getX/Y/Z only for ordinary packed buffers.
// Keep identity weak so that changing an attribute can release the old buffer
// even if the camera never points at the replacement.
function prepare(g) {
  const index = g.index,
    pos = g.attributes.position
  if (
    !index?.isBufferAttribute ||
    index.itemSize !== 1 ||
    index.normalized ||
    index.isFloat16BufferAttribute ||
    !(index.array instanceof Uint16Array || index.array instanceof Uint32Array) ||
    !pos?.isBufferAttribute ||
    pos.itemSize !== 3 ||
    pos.normalized ||
    !(pos.array instanceof Float32Array)
  )
    return null
  return {
    buffers: new WeakSet([g, index, pos, index.array, pos.array]),
    indexVersion: index.version,
    vertexVersion: pos.version,
    boxes: ranges(index, pos)
  }
}

// Build once for the fixed land.pick meshes. Only this private mesh changes
// draw range. It shares the source buffers and never enters the scene.
export function pickRanges(objects) {
  const local = new Ray(),
    inverse = new Matrix4(),
    box = new Box3(),
    slice = new BufferGeometry(),
    empty = slice.attributes,
    probe = new Mesh(slice, null)
  return objects.map(source => {
    if (source.raycast !== Mesh.prototype.raycast) return source
    const data = prepare(source.geometry)
    if (!data) return source
    const { buffers, boxes, vertexVersion, indexVersion } = data
    let sphere = null
    return {
      get layers() {
        return source.layers
      },
      raycast(ray, hits) {
        const g = source.geometry,
          index = g.index,
          pos = g.attributes.position
        if (
          !buffers.has(g) ||
          !buffers.has(index) ||
          !buffers.has(pos) ||
          !buffers.has(index.array) ||
          !buffers.has(pos.array) ||
          pos.version !== vertexVersion ||
          index.version !== indexVersion ||
          g.drawRange.start ||
          g.drawRange.count < index.count ||
          Array.isArray(source.material) ||
          g.morphAttributes.position ||
          source.getVertexPosition !== Mesh.prototype.getVertexPosition ||
          source.raycast !== Mesh.prototype.raycast
        )
          return source.raycast(ray, hits)
        local.copy(ray.ray).applyMatrix4(inverse.copy(source.matrixWorld).invert())
        if (g.boundingBox && !local.intersectsBox(g.boundingBox)) return
        const before = hits.length
        slice.setIndex(index)
        slice.attributes = g.attributes
        slice.boundingSphere = g.boundingSphere || sphere
        slice.boundingBox = g.boundingBox
        probe.material = source.material
        probe.matrixWorld.copy(source.matrixWorld)
        try {
          for (let j = 0, start = 0; j < boxes.length; j += 6, start += span) {
            box.min.fromArray(boxes, j)
            box.max.fromArray(boxes, j + 3)
            if (!local.intersectsBox(box)) continue
            slice.setDrawRange(start, span)
            probe.raycast(ray, hits)
          }
          sphere = slice.boundingSphere
          for (let j = before; j < hits.length; j++) hits[j].object = source
        } finally {
          slice.setIndex(null)
          slice.attributes = empty
          slice.boundingSphere = slice.boundingBox = probe.material = null
        }
      }
    }
  })
}
