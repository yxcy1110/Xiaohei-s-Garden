// Draw planting soil alone in red, then with the turf in green. Keep the
// actual offset settings and mesh. Count depth losses on the inside only,
// while sliding the real zoomed camera through six subpixel increments.
export function gardenDepth(K) {
  const w = window.meadow,
    r = w.renderer,
    gl = r.getContext(),
    found = {}
  w.scene.traverse(o => {
    if (!o.isMesh) return
    if (o.name === '菜园·种植土') found.soil = o
    if (o.name === '小院 · 草坡') (found.ground ||= []).push(o)
    if (o.name?.endsWith('· 影')) found.basic = o.material.constructor
  })
  const { soil, ground, basic: Basic } = found
  if (!soil || !ground || !Basic) return { error: Object.keys(found) }
  const red = new Basic({ color: 0xff0000, fog: false }),
    green = new Basic({ color: 0x00ff00, fog: false }),
    list = []
  for (const key of ['polygonOffset', 'polygonOffsetUnits', 'polygonOffsetFactor'])
    red[key] = soil.material[key]
  const W = gl.drawingBufferWidth,
    H = gl.drawingBufferHeight
  const shoot = () => {
    r.setRenderTarget(null)
    r.autoClear = true
    r.clear()
    r.render(w.scene, w.camera)
    const a = new Uint8Array(W * H * 4)
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, a)
    return a
  }
  const isRed = (a, k) => a[k] > 120 && a[k + 1] < 90,
    isGreen = (a, k) => a[k + 1] > 120 && a[k] < 90
  const place = (az, el, zoom, sky) => {
    w.kit.reset({ x: -40 / K, z: -38 / K, yaw: 0 })
    w.rig.reset()
    w.env.air.change({ preset: sky, cycle: false, season: '随天气', time: '随天气' }, true)
    w.step(2)
    Object.assign(w.rig, { yaw: (az * Math.PI) / 180, angle: (el * Math.PI) / 180, zoom })
    w.flush()
  }
  const measure = () => {
    // 相机矩阵已由 rig 算好，这里只换可见性和材质。
    const keep = []
    w.scene.traverse(o => {
      if (!o.isMesh && !o.isPoints && !o.isLine) return
      keep.push([o, o.visible, o.material, o.onBeforeRender])
      o.visible = o === soil || ground.includes(o)
      if (o === soil) o.material = red
      else if (ground.includes(o)) o.material = green
      o.onBeforeRender = () => {}
    })
    const bg = w.scene.background,
      fog = w.scene.fog
    w.scene.background = null
    w.scene.fog = null
    let holes = 0,
      area = 0,
      flips = 0,
      last = null
    const yaw = w.camera.matrixWorld.clone()
    for (let f = 0; f < 6; f++) {
      // 相机沿自身横轴平移千分之几单位。
      const e = w.camera.matrixWorld.elements,
        d = 0.004 * f
      e[12] = yaw.elements[12] + yaw.elements[0] * d
      e[14] = yaw.elements[14] + yaw.elements[2] * d
      w.camera.matrixWorldInverse.copy(w.camera.matrixWorld).invert()
      w.camera.matrixWorldAutoUpdate = false
      for (const g of ground) g.visible = false
      const alone = shoot()
      for (const g of ground) g.visible = true
      const both = shoot(),
        lost = new Uint8Array(W * H)
      const inv = w.camera.projectionMatrix.clone().invert().premultiply(w.camera.matrixWorld).elements,
        far = (px, py, pz) => {
          const q = inv[3] * px + inv[7] * py + inv[11] * pz + inv[15]
          return [0, 1, 2].map(n => (inv[n] * px + inv[n + 4] * py + inv[n + 8] * pz + inv[n + 12]) / q)
        }
      // 超椭圆 0.96 以外是埋进坡地的收边，不算。
      const inside = i => {
        const px = (((i % W) + 0.5) / W) * 2 - 1,
          py = ((Math.floor(i / W) + 0.5) / H) * 2 - 1,
          A = far(px, py, -0.9),
          B = far(px, py, 0.9),
          t = (1.68 - A[1]) / (B[1] - A[1]),
          x = A[0] + (B[0] - A[0]) * t,
          z = A[2] + (B[2] - A[2]) * t
        return (Math.abs(x + 53.4) / 22.6) ** 3.1 + (Math.abs(z + 49.65) / 19.8) ** 3.1 < 0.96 ** 3.1
      }
      for (let i = 0, k = 0; i < lost.length; i++, k += 4)
        if (isRed(alone, k) && inside(i)) {
          area++
          if (isGreen(both, k)) {
            lost[i] = 1
            holes++
          }
        }
      if (last) for (let i = 0; i < lost.length; i++) if (lost[i] !== last[i]) flips++
      last = lost
    }
    w.camera.matrixWorld.copy(yaw)
    w.camera.matrixWorldInverse.copy(yaw).invert()
    w.camera.matrixWorldAutoUpdate = true

    w.scene.background = bg
    w.scene.fog = fog
    for (const [o, v, m, f] of keep) Object.assign(o, { visible: v, material: m, onBeforeRender: f })
    return {
      土面像素: Math.round(area / 6),
      被抢像素: Math.round(holes / 6),
      帧间换手: Math.round(flips / 5)
    }
  }
  for (const [az, el, zoom] of [
    [60, 24, 16],
    [40, 28, 40],
    [40, 8, 48],
    [40, 8, 56],
    [40, 8, 64],
    [40, 10, 80],
    [30, 12, 140],
    [-55, 27, 304]
  ]) {
    place(az, el, zoom, '晴夏')
    const c = w.camera
    const far = Math.hypot(
      c.matrixWorld.elements[12] + 53,
      c.matrixWorld.elements[13],
      c.matrixWorld.elements[14] + 50
    )
    list.push({
      方位: az,
      仰角: el,
      变焦: zoom,
      相机到菜地: +far.toFixed(0),
      near: +c.near.toFixed(3),
      ...measure()
    })
  }
  return {
    depth: gl.getContextAttributes().depth,
    bits: gl.getParameter(gl.DEPTH_BITS),
    W,
    H,
    tiles: ground.length,
    list
  }
}
