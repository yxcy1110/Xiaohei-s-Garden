// A fixed 24-node stencil per control, as checked by verify(). Accumulate
// x and y side by side, z on its own, in the exact order of displacement().
// Use this before normal paw fitting and subdivision, never after them.
import { assemble, define, flow, f64, f64x2, i32, instantiate } from './wasm.mjs'

const int = i32.const
const width = 24
const bytes = 3 * Float64Array.BYTES_PER_ELEMENT

function stencil(at, count) {
  return define(
    {},
    [],
    { i: 'i32', k: 'i32', node: 'i32', xy: 'v128', z: 'f64', w: 'f64' },
    (get, set, step) => {
      const term = j => [
        ...set('node', i32.half(get.k, at.nodes + 2 * j)),
        ...set('w', f64.load(i32.shl(get.k, int(2)), at.weights + 8 * j)),
        ...set('xy', f64x2.add(get.xy, f64x2.mul(f64x2.splat(get.w), f64x2.load(get.node, at.delta)))),
        ...set('z', f64.add(get.z, f64.mul(get.w, f64.load(get.node, at.delta + 16))))
      ]
      // i advances by one control (24 bytes), k by 24 node offsets (48 bytes).
      return flow.loop(
        ...set('xy', f64x2.load(get.i, at.controls)),
        ...set('z', f64.load(get.i, at.controls + 16)),
        ...flow.loop(
          ...Array.from({ length: 8 }, (_, j) => term(j)).flat(),
          ...flow.jump(0, i32.lt(step('k', 16), i32.add(i32.add(get.i, get.i), int(2 * width))))
        ),
        ...f64x2.store(get.i, get.xy, at.controls),
        ...f64.store(get.i, get.z, at.controls + 16),
        ...flow.jump(0, i32.lt(step('i', bytes), int(count * bytes)))
      )
    }
  )
}
export function makeDisplacement(s) {
  const { n, nc, ids, weights, bindOffsets } = s
  if (
    typeof WebAssembly === 'undefined' ||
    !nc ||
    n * bytes > 65536 ||
    weights.length !== nc * width ||
    bindOffsets.some((to, i) => to !== i * width)
  )
    return null
  const at = { nodes: 0, weights: ids.byteLength, delta: ids.byteLength + weights.byteLength }
  at.controls = at.delta + n * bytes
  const pages = Math.ceil((at.controls + nc * bytes) / 65536)
  const run = instantiate(assemble({ apply: stencil(at, nc) }, pages))
  if (!run) return null
  const { buffer } = run.memory
  const nodes = new Uint16Array(buffer, at.nodes, ids.length),
    table = new Float64Array(buffer, at.weights, weights.length),
    delta = new Float64Array(buffer, at.delta, n * 3),
    controls = new Float64Array(buffer, at.controls, nc * 3)
  for (let i = 0; i < ids.length; i++) nodes[i] = bytes * ids[i]
  table.set(weights)
  controls.set(s.rig.c0)
  return {
    weights: table,
    controls,
    displace(offsets, base) {
      delta.set(offsets)
      controls.set(base)
      run.apply()
    }
  }
}
