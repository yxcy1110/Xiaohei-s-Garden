import * as T from '#three/three.module.js'
import { height, water, random } from '#game/world/terrain/terrain.mjs'
import { v, tau } from './sculpt.mjs'
// Small visual reactions use the measured support and impact state. They
// never feed forces back to the solver, even if a frame is skipped.
const S = Math.sin,
  C = Math.cos
export function effects(w) {
  const { kit, actors: scene } = w,
    { s, d } = kit,
    r = random(409)
  const obj = new T.Object3D(),
    c = new T.Color()
  const dots = new T.InstancedMesh(
    new T.IcosahedronGeometry(1, 0),
    new T.MeshBasicMaterial({ vertexColors: false }),
    180
  )
  dots.frustumCulled = false
  dots.count = 0
  scene.add(dots)
  const target = new T.Mesh(
    new T.TorusGeometry(0.27, 0.031, 9, 31),
    new T.MeshBasicMaterial({ color: 0xfffbe1, transparent: true, opacity: 0.95 })
  )
  target.rotation.x = Math.PI * 0.5
  target.visible = false
  scene.add(target)
  const bits = []
  let last = 0,
    step = 0,
    fall = false
  function mark(x, z, hint) {
    target.position.set(x, Math.max(water, height(x, z, hint)) + 0.062, z)
  }
  function emit(x, y, z, n, type) {
    const splash = type === 'splash'
    for (let i = 0; i < n; i++) {
      const a = r() * tau,
        d = 0.19 + r() * 0.88,
        t = 0.24 + r() * 0.29
      const color = splash ? 0xddfff6 : i % 2 ? 0xf4db9a : 0xffedc8
      bits.push({
        x,
        y,
        z,
        a,
        dx: S(a) * d,
        dz: C(a) * d,
        w: (splash ? 0.034 : 0.043) * (0.55 + r()),
        dy: splash ? 0.42 + r() * 1.58 : 0.28 + r() * 0.57,
        age: 0,
        t,
        color
      })
    }
  }
  let markAt = -1,
    memo = null
  function update(delta) {
    const st = kit.st,
      b = s.body,
      t = st.time
    target.visible = !!d.destination
    target.scale.setScalar(1 + S(t * 5.3) * 0.134)
    if (t < last || last === 0 || !w.effects) {
      bits.length = 0
      markAt = -1
      step = 0
      fall = false
    }
    last = t
    dots.visible = w.effects
    if (!w.effects) return
    const g = kit.g
    if (b.h > 0.36) fall = true
    const touchdown = fall && b.h <= 0.025
    if (touchdown) {
      fall = false
      emit(st.x, g.o.y + 0.037 + (st.wet ? 0.21 : 0), st.z, 16, st.wet ? 'splash' : 'dust')
    }
    const journal = kit.environment?.memo
    if (journal) {
      if (journal !== memo) {
        memo = journal
        markAt = journal.n - 6
      }
      for (const evt of journal.events) {
        if (evt.tick <= markAt || journal.n - evt.tick > 17) continue
        emit(evt.x, water + 0.012, evt.z, evt.foam > 0.6 ? 18 : Math.floor(3 + evt.vy * 2.1), 'splash')
      }
      markAt = journal.n
    }
    if (!st.wet && st.move > 2.24 && b.grounded && t > step) {
      step = t + 0.081
      const f = b.footStats.reduce((a, b) => (a.y < b.y ? a : b))
      const p = g.toWorld(v(f.x, f.y + 0.034, f.z))
      emit(p.x, p.y, p.z, 4, 'dust')
    }
    let n = 0
    for (let j = bits.length - 1; j >= 0; j--) {
      const q = bits[j],
        u = (q.age += delta)
      const a = 1 - u / q.t
      if (a < 0 || n >= 179) {
        bits.splice(j, 1)
        continue
      }
      const y = q.y + u * (q.dy - u * 2.026)
      obj.position.set(q.x + q.dx * u, y, q.z + q.dz * u)
      obj.rotation.set(u * 3 + q.a, u * 2, 0.45 + q.a + u * 3.6)
      const size = q.w * Math.sqrt(a)
      obj.scale.set(size, size, size)
      obj.updateMatrix()
      dots.setMatrixAt(n, obj.matrix)
      dots.setColorAt(n, c.set(q.color))
      n++
    }
    dots.count = n
    dots.instanceMatrix.needsUpdate = true
    if (dots.instanceColor) dots.instanceColor.needsUpdate = true
  }
  return { mark, update }
}
