// How coarse a surface may be without anybody noticing.
import { Vector2 } from '#three/three.module.js'

// Largest error in pixels before the next finer shape is taken.
export const blur = 1.7
const size = new Vector2(),
  // A parallel projection counts as a view from very far away.
  least = 1e-7

// Where the rays of a camera start. In the overview the projection turns
// parallel step by step, which moves this point back from the lens.
export function origin(camera, out) {
  const m = camera.matrixWorld.elements,
    p = camera.projectionMatrix.elements,
    back = p[15] / Math.max(least, -p[11])
  for (let k = 0; k < 3; k++) out[k] = m[12 + k] + back * m[8 + k]
  return out
}
// Distance from there, per unit of error, that keeps it below `blur` in the
// picture that is being drawn, or in another target; null is the page itself.
export function sharpness(renderer, camera, target = renderer.getRenderTarget()) {
  const p = camera.projectionMatrix.elements,
    height = target ? target.height : renderer.getDrawingBufferSize(size).y
  return (height * p[5]) / (2 * blur * Math.max(least, -p[11]))
}
