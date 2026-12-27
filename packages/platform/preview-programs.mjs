// Reading a new program's log immediately can block the GPU service shared
// with other visible windows. Submit only the two materials used on entry.
// The first draw still performs Three's normal shader diagnostics.
export async function preparePreview(renderer, scene, camera, mesh, ground) {
  const gl = renderer.getContext()
  if (gl.isContextLost() || !renderer.extensions.has('KHR_parallel_shader_compile')) return
  const { info } = renderer
  renderer.compile(mesh, camera, scene)
  renderer.compile(ground, camera, scene)
  gl.flush()

  // A restore replaces info. Never query programs from the previous context,
  // and fall back to the regular draw if completion isn't reported.
  const deadline = performance.now() + 1000
  while (info === renderer.info && !gl.isContextLost() && performance.now() < deadline) {
    if (info.programs.every(program => program.isReady())) break
    await new Promise(resolve => setTimeout(resolve, 8))
  }
}
