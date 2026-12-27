import assert from 'node:assert/strict'

// Run only after the normal, uninterrupted resource budget checks. DOM
// listener counts cannot see a Three asset retaining an old GL manager.
export async function checkRecovery(p, cdp) {
  const probe = await p.evaluateHandle(() => {
    const { renderer, scene, cat, kit } = meadow
    const canvas = renderer.domElement,
      gl = renderer.getContext(),
      geometry = cat.mesh.geometry
    const old = []
    let calls = 0
    function onGeometryDispose() {
      calls++
    }
    // A business listener can have the same name and be added mid-render.
    const before = scene.onBeforeRender
    scene.onBeforeRender = function () {
      geometry.addEventListener('dispose', onGeometryDispose)
      return before.apply(this, arguments)
    }
    try {
      meadow.flush()
    } finally {
      scene.onBeforeRender = before
    }
    const tick = kit.st.tick
    function once(name) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(Error(name)), 20000)
        canvas.addEventListener(
          name,
          e => {
            clearTimeout(timer)
            if (e.isTrusted) resolve()
            else reject(Error(name))
          },
          { once: true }
        )
      })
    }
    return {
      async cycle() {
        for (const object of [renderer.info, renderer.properties, ...renderer.info.programs])
          old.push(new WeakRef(object))
        const ext = gl.getExtension('WEBGL_lose_context')
        const lost = once('webglcontextlost')
        ext.loseContext()
        await lost
        await new Promise(requestAnimationFrame)
        const restored = once('webglcontextrestored')
        ext.restoreContext()
        await restored
      },
      read() {
        return {
          held: old.filter(ref => ref.deref()).length,
          tickChange: kit.st.tick - tick,
          triangles: renderer.info.render.triangles,
          subscribed: geometry.hasEventListener('dispose', onGeometryDispose),
          calls,
          lost: gl.isContextLost(),
          glError: gl.getError()
        }
      },
      close: () => geometry.removeEventListener('dispose', onGeometryDispose)
    }
  })
  const rows = []
  try {
    for (let n = 0; n < 2; n++) {
      await probe.evaluate(state => state.cycle())
      await p.waitForSelector('#stage[data-ready=true]')
      await p.evaluate(async () => {
        await new Promise(requestAnimationFrame)
        meadow.flush()
        meadow.renderer.getContext().finish()
      })
      await cdp.send('HeapProfiler.collectGarbage')
      const r = await probe.evaluate(state => state.read())
      rows.push(r)
      assert.equal(r.held, 0, '恢复后仍持有上一代 GL 管理器或程序')
      assert.ok(r.subscribed && !r.calls, '业务回调不应被释放或执行')
      assert.ok(!r.lost && !r.glError && r.triangles > 10000 && !r.tickChange, JSON.stringify(r))
    }
    return rows
  } finally {
    await probe.evaluate(state => state.close())
    await probe.dispose()
  }
}
