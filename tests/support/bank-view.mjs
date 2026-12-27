// Measure the actual offline scene against the kitten alone, using the
// same pose and projection. A temporary flat colour keeps black fur
// distinct from a deep shadow. Layer 30 never enters the shipped page.
export function bankView({ shore, K, angles, zooms }) {
  const w = window.meadow,
    k = w.kit,
    c = w.cat.mesh,
    r = w.renderer,
    cam = w.camera
  const gl = r.getContext(),
    W = gl.drawingBufferWidth,
    H = gl.drawingBufferHeight
  const pixels = new Uint8Array(W * H * 4)
  const take = (only, mask) => {
    const { x, y, r2 } = mask
    cam.layers.mask = only ? 1 << 30 : worldLayers
    r.setRenderTarget(null)
    r.clear()
    r.render(w.scene, cam)
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
    let count = 0,
      face = 0
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] < 230 || pixels[i + 1] > 10 || pixels[i + 2] < 235) continue
      count++
      const j = i / 4
      if (((j % W) - x) ** 2 + (Math.floor(j / W) - y) ** 2 < r2) face++
    }
    return { count, face }
  }
  const original = c.material.fragmentShader,
    order = c.renderOrder,
    layer = c.layers.mask,
    worldLayers = cam.layers.mask
  const rows = []
  try {
    c.material.fragmentShader = 'void main(){gl_FragColor=vec4(1.,0.,1.,1.);}'
    c.material.needsUpdate = true
    c.renderOrder = 10000
    c.layers.enable(30)
    // The walks take a minute and a half. Wind and light stay as they are.
    w.env.air.change({ preset: '晴夏', cycle: false, season: '随天气', time: '随天气' }, true)
    for (const [i, spot] of shore.entries()) {
      k.reset(spot)
      w.env.life.reset()
      w.rig.reset()
      w.step(35, {})
      w.env.life.command('喝水', k)
      for (let j = 0; j < 830 && !(k.st.id === '喝水' && k.st.t > 30.9); j++) w.step(1, {})
      if (k.st.id !== '喝水') throw Error('未到饮水帧 ' + i)
      for (const zoom of zooms)
        for (const az of angles) {
          const yaw = (az * Math.PI) / 180
          Object.assign(w.rig, { yaw, angle: 0.107, zoom, pan: 0, hard: true })
          cam.layers.mask = worldLayers
          w.flush()
          const lip = w.cat.display.lipWorld.clone().project(cam)
          const mask = {
            x: ((lip.x + 1) * W) / 2,
            y: ((lip.y + 1) * H) / 2,
            r2: ((K * H * 1.24) / (w.rig.distance * 0.748)) ** 2
          }
          const seen = take(false, mask),
            full = take(true, mask)
          const share = (a, b) => +(a / b).toFixed(4)
          const frontal = Math.cos(yaw - spot.yaw) > 0.33
          rows.push({
            i,
            zoom,
            az,
            area: full.count,
            share: share(seen.count, full.count),
            mouth: frontal && full.face > 128 ? share(seen.face, full.face) : null
          })
        }
    }
  } finally {
    c.material.fragmentShader = original
    c.material.needsUpdate = true
    c.renderOrder = order
    c.layers.mask = layer
    cam.layers.mask = worldLayers
  }
  return rows
}
