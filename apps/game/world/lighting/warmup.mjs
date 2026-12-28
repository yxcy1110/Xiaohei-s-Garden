// Every shader program is built and checked while the page is still loading.
// compile() asks for the paint of a mesh only. The program of its shadow is
// chosen by WebGLShadowMap in the middle of a draw, and three reads the link
// log of any program the first time it is used. Either one stops the picture
// when the lens first reaches a flower bed or the first snow falls.
import * as T from '#three/three.module.js'

// Main-thread share of one turn, and the pause while the driver is busy.
const slice = 7,
  pause = 8
const rest = ms => new Promise(resolve => setTimeout(resolve, ms))

// The shadow pass writes these values to a depth material before each caster,
// and each of them can select another program. Keep them in step with
// getDepthMaterial of WebGLShadowMap when three is updated (now r180).
const turned = { [T.FrontSide]: T.BackSide, [T.BackSide]: T.FrontSide, [T.DoubleSide]: T.DoubleSide }
function dress(depth, paint) {
  depth.side = paint.shadowSide ?? turned[paint.side]
  depth.map = paint.map
  depth.alphaMap = paint.alphaMap
  depth.alphaTest = paint.alphaToCoverage ? 0.5 : paint.alphaTest
  depth.displacementMap = paint.displacementMap
  return depth
}

export function warmup(renderer, camera) {
  // Stands in for the private depth material of the shadow map. Programs are
  // shared by their key, and this one keeps them alive. Never dispose of it.
  const plain = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking })

  // The same mesh in another state. Geometry, instancing and skin are
  // inherited, so the scene itself is neither changed nor copied.
  const like = (mesh, state) => Object.create(mesh, { children: { value: [] }, ...state })
  // The first setColorAt() gives a mesh its colours, and with them another
  // program. Footstep dust does this in the middle of a run.
  const versions = mesh =>
    mesh.isInstancedMesh && mesh.instanceColor === null
      ? [mesh, like(mesh, { instanceColor: { value: true } })]
      : [mesh]

  // A program can have several compiler jobs in flight. Leave some cores for
  // the page, the compositor and any other windows. A mesh with several
  // materials may cross this target, but is always submitted as a whole.
  const limit = Math.max(2, Math.floor((navigator.hardwareConcurrency || 4) / 2))
  let completed = -1,
    deadline = 0,
    stalled = false
  function pending() {
    if (stalled) return 0
    const { programs } = renderer.info,
      count = programs.filter(p => !p.isReady()).length,
      done = programs.length - count
    // A driver may advertise KHR_parallel_shader_compile and never report
    // completion. Fall back to the ordinary blocking link check in getUniforms.
    if (done !== completed) {
      completed = done
      deadline = performance.now() + 10000
    } else if (count && performance.now() >= deadline) stalled = true
    return stalled ? 0 : count
  }

  async function enqueue(root, onProgress, scene = root, shadow = false) {
    const gl = renderer.getContext()
    if (gl.isContextLost()) return
    function compile(objects) {
      // Keep the target lights for every batch. Only shadows have no fog,
      // and a yield must never expose that change to another task.
      const { fog } = scene
      if (shadow) scene.fog = null
      try {
        renderer.compile(objects, camera, scene)
      } finally {
        if (shadow) scene.fog = fog
      }
    }
    if (!renderer.extensions?.has('KHR_parallel_shader_compile') || stalled) {
      compile(root)
      onProgress?.(1)
      return
    }
    const meshes = [],
      batch = new T.Group()
    root.traverse(m => {
      if (m.isMesh || m.isPoints || m.isLine || m.isSprite) meshes.push(m.children.length ? like(m) : m)
    })
    let i = 0
    while (i < meshes.length && !gl.isContextLost()) {
      const { programs } = renderer.info,
        slots = limit - pending()
      if (slots <= 0) {
        await rest(pause)
        continue
      }
      // Many objects share a program. Fill all free slots before flushing.
      const stop = programs.length + slots
      do {
        batch.children = meshes.slice(i, i + stop - programs.length)
        i += batch.children.length
        compile(batch)
      } while (i < meshes.length && programs.length < stop)
      gl.flush()
      onProgress?.(i / meshes.length)
    }
  }

  // Submits what compile() leaves out, hidden meshes included: snow on the
  // boughs and coins are built long before they are first seen.
  async function submit(scene, onProgress) {
    const paints = new T.Group(),
      shadows = new T.Group()
    scene.traverse(mesh => {
      if (!(mesh.isMesh || mesh.isLine || mesh.isPoints)) return
      const all = versions(mesh)
      paints.children.push(...all.slice(1))
      if (!mesh.castShadow) return
      // Dressed when it is read, since several casters may share one material.
      for (const paint of [mesh.material].flat())
        for (const m of all)
          shadows.children.push(
            like(m, { material: { get: () => dress(mesh.customDepthMaterial ?? plain, paint) } })
          )
    })
    const cast = renderer.shadowMap.enabled
    await enqueue(paints, f => onProgress?.(cast ? f / 2 : f), scene)
    if (cast) await enqueue(shadows, f => onProgress?.((1 + f) / 2), scene, true)
  }

  // Waits for the driver without blocking on it. Asking whether a program is
  // linked returns at once, reading its log waits for all commands before it.
  // So the logs and slots are read when everything is linked, a few at a time:
  // diagnostics stay on, and the page can still paint.
  async function settle(onProgress = () => {}) {
    const gl = renderer.getContext(),
      read = new Set()
    let share = 0
    // A lost context never reports a program as linked.
    while (!gl.isContextLost()) {
      const { programs } = renderer.info,
        waiting = pending(),
        unread = programs.filter(p => !read.has(p))
      if (!unread.length) break
      const start = performance.now()
      while (!waiting && unread.length) {
        const p = unread.pop()
        p.getUniforms()
        read.add(p)
        if (!document.hidden && performance.now() - start > slice) break
      }
      // Programs may still be added on the way. The bar never runs back.
      share = Math.max(share, 1 - (waiting + unread.length) / (2 * programs.length))
      onProgress(share)
      await rest(waiting ? pause : 0)
    }
    onProgress(1)
  }
  return { enqueue, submit, settle }
}
