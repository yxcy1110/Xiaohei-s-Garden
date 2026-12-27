// In a test view, route just the specular factor into R. Use B as a
// water mask. Compare the same lake tiles after unprojecting the pixels.
export function waterHighlight({ K, view, sky }) {
  const w = window.meadow,
    el = w.renderer.domElement,
    sheet = w.land.pond.sheet,
    m = sheet.material
  // 高光写进红通道，水面其余部分写蓝，方便区分是否看得见水。
  const original = m.fragmentShader
  const at = m.fragmentShader.lastIndexOf('#include <colorspace_fragment>')
  m.fragmentShader =
    m.fragmentShader.slice(0, at) + 'gl_FragColor=vec4(gold,0.,1.,1.);\n' + m.fragmentShader.slice(at)
  m.needsUpdate = true
  w.setStyle('澄光')
  w.env.air.change({ preset: sky, cycle: false, season: '随天气', time: '随天气' }, true)
  const plan = view === 'plan'
  w.kit.reset(plan ? { x: -9 / K, z: 93 / K, yaw: 0 } : { x: -46 / K, z: 34 / K, yaw: 3.1 })
  w.rig.reset(0)
  if (plan) {
    w.rig.zoom = 20
    w.rig.exhibit()
  } else Object.assign(w.rig, { yaw: -1.98, angle: 0.3, zoom: 16 })
  const first = w.rig.yaw
  w.flush(60)
  for (let i = 0; i < 3; i++) w.flush()
  const o = document.createElement('canvas'),
    g = o.getContext('2d', { willReadFrequently: true })
  o.width = 450
  o.height = 300
  const rows = [],
    P = w.camera.position.clone(),
    Q = P.clone()
  for (let i = 0; i < 8; i++) {
    w.rig.yaw = first + (i * Math.PI) / 4
    w.flush()
    g.drawImage(el, 0, 0, 450, 300)
    const d = g.getImageData(0, 0, 450, 300).data,
      seen = {}
    let water = 0,
      sum = 0,
      X = 0,
      Z = 0
    for (let k = 0; k < 450 * 300; k++) {
      const R = d[4 * k],
        G = d[4 * k + 1],
        B = d[4 * k + 2]
      if (B < 150 || G > 0.62 * B) continue
      water++
      const v = Math.max(0, R - 40) / 215
      P.set(((k % 450) + 0.5) / 225 - 1, 1 - (Math.floor(k / 450) + 0.5) / 150, -0.5).unproject(w.camera)
      Q.set(((k % 450) + 0.5) / 225 - 1, 1 - (Math.floor(k / 450) + 0.5) / 150, 0.5).unproject(w.camera)
      const t = (-0.28 - P.y) / (Q.y - P.y),
        x = P.x + t * (Q.x - P.x),
        z = P.z + t * (Q.z - P.z)
      const id = Math.floor(x / 3) + ',' + Math.floor(z / 3)
      const c = (seen[id] ||= [0, 0])
      c[0] += v
      c[1]++
      sum += v
      X += v * x
      Z += v * z
    }
    const c = w.camera.position,
      s = w.params.u.sunVector.value
    rows.push({
      water,
      share: sum / water,
      at: [X / sum, Z / sum],
      cam: [c.x, c.z],
      sun: [s.x, s.z],
      seen: Object.fromEntries(Object.entries(seen).map(([k, v]) => [k, v[0] / v[1]]))
    })
  }
  m.fragmentShader = original
  m.needsUpdate = true
  return rows
}
export function lightResponse(rows, view) {
  const corr = (a, b) => {
    const k = Object.keys(a).filter(i => i in b),
      A = k.map(i => a[i]),
      B = k.map(i => b[i]),
      mean = v => v.reduce((s, x) => s + x, 0) / v.length
    const p = mean(A),
      q = mean(B)
    let ab = 0,
      aa = 0,
      bb = 0
    A.forEach((v, i) => {
      ab += (v - p) * (B[i] - q)
      aa += (v - p) ** 2
      bb += (B[i] - q) ** 2
    })
    return ab / Math.sqrt(aa * bb || 1)
  }
  const out = rows.map((r, i) => {
    const look = Math.atan2(-r.cam[0], -r.cam[1]),
      aim = view === 'plan' ? look : Math.atan2(-46 - r.cam[0], 34 - r.cam[1]),
      sun = Math.atan2(...r.sun)
    const off = Math.atan2(Math.sin(aim - sun), Math.cos(aim - sun)) * 57.3
    return {
      转: i * 45,
      视线离日: Math.round(off),
      高光占比: +(100 * r.share).toFixed(2),
      中心: r.at.map(v => +v.toFixed(1)),
      与下一方位相关: +corr(r.seen, rows[(i + 1) % 8].seen).toFixed(3)
    }
  })

  return out
}
