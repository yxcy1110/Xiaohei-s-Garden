// Project each probe onto the paw support plane and group by radial
// distance. Compare fixed-camera running against natural wind at rest.
export function grassRings(zoom) {
  const w = window.meadow,
    U = w.unit,
    gl = w.renderer.getContext()
  const G = {
    place(x, z, yaw, air = {}) {
      w.ui.buddy('独处')
      w.kit.reset({ x: x / U, z: z / U, yaw })
      w.rig.reset()
      const fixed = { cycle: false, season: '随天气', time: '随天气' }
      w.env.air.change({ power: 0.86, preset: '晴夏', direction: 23, ...fixed, ...air }, true)
    },
    aim(yaw, angle, zoom) {
      w.rig.yaw = (yaw * Math.PI) / 180
      w.rig.angle = (angle * Math.PI) / 180
      w.rig.zoom = zoom
      w.flush()
    },
    pixels(render = () => w.flush()) {
      render()
      const W = gl.drawingBufferWidth,
        H = gl.drawingBufferHeight,
        a = new Uint8Array(W * H * 4)
      gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, a)
      return { a, W, H }
    },
    // 每个像素在小猫脚下平面上离小猫的距离（母模单位），-1 为无效
    map(W, H, s = 2) {
      const c = w.camera,
        V = c.position.constructor,
        f = w.kit.g.o,
        y = f.y * U
      const r = new Float32Array(Math.ceil(W / s) * Math.ceil(H / s)).fill(-1),
        A = new V(),
        B = new V()
      let k = 0
      for (let j = 0; j < H; j += s)
        for (let i = 0; i < W; i += s, k++) {
          const u = ((i + 0.5) / W) * 2 - 1,
            v = ((j + 0.5) / H) * 2 - 1
          A.set(u, v, -1).unproject(c)
          B.set(u, v, 0.6).unproject(c)
          const t = (y - A.y) / (B.y - A.y)
          if (!(t > 0) || t > 1e6) continue
          r[k] = Math.hypot(A.x + (B.x - A.x) * t - f.x * U, A.z + (B.z - A.z) * t - f.z * U) / U
        }
      return r
    },
    // 按离小猫的距离分环统计三通道绝对差之和的均值
    diff(x, y, r, s = 2, bin = 1, most = 40) {
      const e = new Float64Array(most / bin),
        n = new Float64Array(most / bin)
      let k = 0
      for (let j = 0; j < x.H; j += s)
        for (let i = 0; i < x.W; i += s, k++) {
          if (r[k] < 0 || r[k] >= most) continue
          const o = 4 * (j * x.W + i),
            q = Math.floor(r[k] / bin)
          e[q] +=
            Math.abs(x.a[o] - y.a[o]) + Math.abs(x.a[o + 1] - y.a[o + 1]) + Math.abs(x.a[o + 2] - y.a[o + 2])
          n[q]++
        }
      return [...e].map((v, i) => (n[i] > 60 ? +(v / n[i]).toFixed(2) : null))
    }
  }
  G.place(-44.45, 59, Math.PI / 2)
  const axis = { x: 1, z: 0, fast: true }
  w.step(10, {})
  w.step(60, axis)
  G.aim(-48, 32, zoom)
  const follow = w.rig.follow
  w.rig.follow = () => {}
  const sum = { wind: [], run: [], motion: [] },
    frames = 16
  function add(id, a, b, map) {
    G.diff(a, b, map, 3).forEach((value, i) => {
      const row = (sum[id][i] ??= [0, 0])
      if (value != null) {
        row[0] += value
        row[1]++
      }
    })
  }
  try {
    let a = G.pixels()
    for (let i = 0; i < frames; i++) {
      const sky = w.env.air.save()
      w.env.air.update()
      w.env.air.update()
      const breeze = G.pixels()
      w.env.air.restore(sky)
      w.step(2, axis)
      const next = G.pixels()
      const map = G.map(a.W, a.H, 3)
      add('wind', a, breeze, map)
      add('run', a, next, map)
      add('motion', breeze, next, map)
      a = next
    }
  } finally {
    w.rig.follow = follow
  }
  const row = { zoom }
  for (const key in sum) row[key] = sum[key].map(([v, n]) => (n > frames / 2 ? +(v / n).toFixed(2) : null))
  return row
}
