// A handset frame draws the garden once for the picture and, in turn, once more
// for the shadows or for the pond. Both keep the matrix they were drawn with,
// so a map that is one picture old still lies in its right place.
import * as T from '#three/three.module.js'

// Lowest point that can catch a shadow in a near view, in world units.
const floor = -14,
  // Swaying leaves, the soft edge and a lens that turns before the next map.
  slack = 3,
  turn = 0.06

// Things whose shadow cannot fall into the picture need not be in the map. A
// shadow lies somewhere along the light behind its object, so the object and
// its shadow at the lowest ground together must miss the view.
export function shadeCull(scene, sun, live = []) {
  const list = [],
    views = [new T.Frustum(), new T.Frustum()],
    m = new T.Matrix4(),
    down = new T.Vector3(),
    ball = new T.Sphere(),
    far = new T.Vector3(),
    point = new T.Vector3(),
    hidden = []
  const collect = o => {
    // What walks, flies or may still be built always casts.
    if (live.includes(o)) return
    // Without this flag nobody vouches for the bounds.
    if (o.isMesh && o.castShadow && o.frustumCulled) list.push({ o, box: null, matrix: new T.Matrix4() })
    for (const child of o.children) collect(child)
  }
  collect(scene)
  // The box of an instanced shape is that of a single leaf. Only its ball
  // surrounds them all.
  function corners(e) {
    const { o } = e,
      g = o.geometry
    if (o.isInstancedMesh || g.isInstancedBufferGeometry) return null
    const { version } = g.attributes.position
    if (!e.box || e.geometry !== g || e.version !== version || !e.matrix.equals(o.matrixWorld)) {
      if (!g.boundingBox || e.version !== version) g.computeBoundingBox()
      e.box ??= Array.from({ length: 8 }, () => new T.Vector3())
      const { min, max } = g.boundingBox
      e.box.forEach((p, i) =>
        p.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z).applyMatrix4(o.matrixWorld)
      )
      e.geometry = g
      e.version = version
      e.matrix.copy(o.matrixWorld)
    }
    return e.box
  }
  const fall = y => Math.min(400, Math.max(0, (y - floor) / Math.max(0.05, -down.y)))
  // Misses the view if all of it is beyond one and the same side.
  function misses(view, room, box) {
    for (const plane of view.planes) {
      if (Math.max(plane.distanceToPoint(ball.center), plane.distanceToPoint(far)) < -ball.radius - room)
        return true
      if (!box) continue
      let out = true
      for (const p of box) {
        if (
          plane.distanceToPoint(p) >= -room ||
          plane.distanceToPoint(point.copy(p).addScaledVector(down, fall(p.y))) >= -room
        ) {
          out = false
          break
        }
      }
      if (out) return true
    }
    return false
  }
  // Three only checks spheres against the light. Long, narrow meshes such
  // as the bridge can miss the map even when their spheres touch it.
  function outsideMap(light, box) {
    sides: for (const plane of light.planes) {
      for (const p of box) if (plane.distanceToPoint(p) >= -slack) continue sides
      return true
    }
    return false
  }
  return {
    list,
    // Marks what may stay out. Pair it with restore().
    apply(cameras, light = null) {
      down.subVectors(sun.target.position, sun.position).normalize()
      cameras.forEach((cam, i) =>
        views[i].setFromProjectionMatrix(m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse))
      )
      for (const e of list) {
        const { o } = e
        if (!o.castShadow || !o.visible) continue
        if (light) o.updateWorldMatrix(true, false)
        const own = o.isInstancedMesh ? o : o.geometry
        if (!own.boundingSphere) own.computeBoundingSphere()
        ball.copy(own.boundingSphere).applyMatrix4(o.matrixWorld)
        // Three already skips these, so save the corner tests and flag writes.
        if (light && !light.intersectsSphere(ball)) continue
        far.copy(ball.center).addScaledVector(down, fall(ball.center.y + ball.radius))
        const room = slack + turn * Math.max(0, cameras[0].position.distanceTo(ball.center) - ball.radius),
          box = corners(e)
        if (
          (light && box && outsideMap(light, box)) ||
          cameras.every((_, i) => misses(views[i], room, box))
        ) {
          o.castShadow = false
          hidden.push(o)
        }
      }
      return hidden.length
    },
    // A desktop refreshes the full resolution map every frame. Build its
    // frustum from this frame's light, after the pond has read the old map.
    paint(cameras, draw) {
      sun.updateWorldMatrix(true, false)
      sun.target.updateWorldMatrix(true, false)
      sun.shadow.updateMatrices(sun)
      try {
        this.apply(cameras, sun.shadow.getFrustum())
        draw()
      } finally {
        this.restore()
      }
    },
    restore() {
      for (const o of hidden) o.castShadow = true
      hidden.length = 0
    }
  }
}

export class Turns {
  constructor(renderer, sun, cull) {
    Object.assign(this, { pass: renderer.shadowMap, sun, cull })
    this.at = new T.Vector3(Infinity, 0, 0)
    this.shade = false
    this.pond = true
  }
  // A picture asked for by hand, the first one and a jump get both.
  next(focus, force = false) {
    const both = force || !(this.at.distanceTo(focus) < 3)
    this.at.copy(focus)
    this.shade = both || !this.shade
    this.pond = both || !this.shade
  }
  // Runs one render of the scene with the shadow map of this turn.
  paint(cameras, draw) {
    const { pass, sun, cull } = this,
      auto = pass.autoUpdate
    // Shadows switched off in the settings stay off. A map that was just
    // given up has to be drawn now.
    if (auto && (this.shade || !sun.shadow.map)) cull.apply(cameras)
    else pass.autoUpdate = false
    try {
      draw()
    } finally {
      pass.autoUpdate = auto
      cull.restore()
    }
  }
}
