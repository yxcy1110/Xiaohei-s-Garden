// Compare a black opening with its own footprint, drawn in front of the
// scene. The leaves, grass, terrain and camera stay real. This also
// catches a disc sunk under the soil, or a foreground object over the rim.
//
// The kitten is black too, so darkness alone proves nothing. Every picture
// is taken twice, once as shipped and once with the same disc in white. Only
// a pixel that follows the disc from black to white belongs to it, and it
// has to be real black in the shipped picture.
export function gateView() {
  const w = window.meadow,
    r = w.renderer,
    gl = r.getContext()
  const W = gl.drawingBufferWidth,
    H = gl.drawingBufferHeight
  const ends = []
  w.actors.traverse(o => {
    if (o.name === '墨洞') ends.push(o)
  })
  const take = () => {
    r.setRenderTarget(null)
    r.clear()
    r.render(w.scene, w.camera)
    const a = new Uint8Array(W * H * 4)
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, a)
    return a
  }
  const rows = []
  for (const [x, z, yaw, az, el, zoom] of [
    [2.8, 21, -1.84, -40, 18, 10],
    [2.8, 21, -1.84, -46, 21, 9.3],
    [6, 18.8, -1.1, -44, 15, 10],
    [9.44, 18.8, -1.4, -14, 24, 11]
  ]) {
    w.kit.reset({ x, z, yaw })
    w.env.life.reset()
    w.rig.reset()
    Object.assign(w.rig, { yaw: (az * Math.PI) / 180, angle: (el * Math.PI) / 180, zoom, pan: -0.15 })
    w.step(4)
    w.env.life.command('穿梭', w.kit)
    for (let i = 0; i < 250 && !(w.env.life.q.task?.frame > 13.6); i++) w.step(1)
    w.flush()
    if (!ends.every(o => o.visible) || ends.length !== 2) throw Error('未形成双门')
    for (const end of ends) {
      for (const o of ends) o.visible = o === end
      const black = end.material
      if (black.transparent || !black.depthTest || !black.depthWrite) throw Error('洞口应为不透明的实体')
      const white = black.clone()
      white.fragmentShader = 'void main(){gl_FragColor=vec4(1.);}'
      const pair = front => {
        // Drawn last and without a depth test, nothing can cover it.
        end.renderOrder = front ? 9999 : 0
        const shots = [black, white].map(m => {
          end.material = m
          m.transparent = front
          m.depthTest = !front
          return take()
        })
        return shots
      }
      const [dark, light] = pair(false),
        [solid, plain] = pair(true)
      end.renderOrder = 0
      black.transparent = false
      black.depthTest = true
      end.material = black
      white.dispose()
      const follows = (a, b, i) => b[i] - a[i] + b[i + 1] - a[i + 1] + b[i + 2] - a[i + 2] > 600
      const isBlack = (a, i) => Math.max(a[i], a[i + 1], a[i + 2]) <= 4
      let area = 0,
        seen = 0
      for (let i = 0; i < solid.length; i += 4) {
        if (!follows(solid, plain, i)) continue
        if (!isBlack(solid, i)) throw Error('洞口不是纯黑')
        area++
        if (follows(dark, light, i) && isBlack(dark, i)) seen++
      }
      rows.push({ az, area, seen, share: +(seen / area).toFixed(3) })
    }
    w.flush(134)
    if (ends.some(o => o.visible)) throw Error('穿梭后洞口没有合上')
    if (w.params.u.gateAt.value.some(g => g.w !== 0)) throw Error('穿梭后存在残留遮罩')
  }
  return rows
}
