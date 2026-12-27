import { byId as $ } from '#platform/dom.mjs'
import * as T from '#three/three.module.js'
import { unit, clamp, dist } from '#game/world/terrain/terrain.mjs'
import { moodKeys } from '#game/character/mood.mjs'
import { rot, wrap } from '#core/math.mjs'
const map = {
  Space: '跳跃',
  KeyQ: '左转',
  KeyE: '右转',
  KeyU: '回身',
  KeyR: '左翻滚',
  KeyF: '扑地',
  KeyC: '坐下',
  KeyX: '伏地',
  KeyZ: '入睡',
  KeyV: '轻推'
}
const moveKeys = [
  'KeyA',
  'KeyD',
  'KeyW',
  'KeyS',
  'ArrowUp',
  'ArrowRight',
  'ArrowDown',
  'ArrowLeft',
  'ShiftLeft',
  'ShiftRight'
]
// Keys that move or pose the kitten. The rest only look around.
const leading = new Set([
  ...moveKeys.slice(0, 8),
  ...Object.keys(map),
  ...Array.from({ length: 10 }, (_, i) => 'Digit' + i),
  ...['KeyB', 'KeyG', 'KeyJ', 'KeyK', 'KeyL', 'KeyM', 'KeyN']
])
const shifted = new Set(['KeyL', 'KeyB'])
export function controls(w) {
  const { cat, camera, rig, kit, ui, control, basket } = w,
    { s, d } = kit
  const game = $('stage'),
    area = w.renderer.domElement
  const stick = $('stick'),
    head = stick.firstElementChild
  const down = new Set(),
    pointers = new Map()
  const tmp = new T.Vector3(),
    tmpQ = new T.Quaternion()
  let drag = null,
    prevTap = null,
    pinch = 0,
    stickId = -1,
    mx = 0,
    mz = 0,
    glance = [0, 0],
    glanceTime = 0
  // Even on a canvas that never scrolls, later moves can start a fling
  // that swallows the next tap. Keep canceling until the drag ends.
  function stopFling(e) {
    if (!drag?.moved || e.touches.length !== 1) return
    if (e.cancelable) e.preventDefault()
  }
  const cancel = () => {
    area.removeEventListener('touchmove', stopFling)
    if (drag?.grab) kit.release()
    if (drag?.leading && !w.tape.playing) w.env.life.command('松羽', kit)
    rig.dragging = false
    drag = null
    game.classList.remove('drag')
  }
  const stickOff = () => {
    stickId = -1
    mx = mz = 0
    head.style.transform = ''
  }
  function clear() {
    cancel()
    down.clear()
    pointers.clear()
    releaseThumbs()
    heldHeading = null
    latched = false
    glance = [0, 0]
    pinch = 0
  }
  const press = t => {
    if (!t?.grab || !s.active) return
    // Convert mouse motion into the material frame at the moment of the
    // grab. A following camera cannot amplify the displacement.
    const dx = t.x - t.x0,
      dy = t.y0 - t.y
    const k = t.scale
    tmp.copy(t.right).multiplyScalar(dx * k)
    if (t.whole) tmp.addScaledVector(t.up, dy * k)
    else {
      tmp.addScaledVector(t.view, Math.min(0.23, 0.131 + Math.hypot(dx, dy) * k * 0.23))
      tmp.addScaledVector(t.up, dy * k * 0.68).clampLength(0, 0.437)
    }
    tmp.applyQuaternion(t.inverse)
    kit.pull(tmp.x, tmp.y, tmp.z)
  }
  function begin(e) {
    if (ui.opened) {
      ui.close()
      return
    }
    if (e.button !== 0 && e.button !== 2 && e.button !== 1) return
    const x = e.clientX,
      y = e.clientY
    pointers.set(e.pointerId, [x, y])
    area.setPointerCapture(e.pointerId)
    if (pointers.size >= 2) {
      w.tape.orbit()
      w.finder.stop()
      cancel()
      pinch = separation()
      return
    }
    rig.dragging = true
    const seen = e.button === 0 && !e.altKey && !w.photo ? cat.hit(w.rayAt(x, y)) : null
    // Only the lead may lift the kitten. Otherwise the same press looks around.
    const h = control.auto ? null : seen
    const whole = !(w.press !== e.ctrlKey)
    drag = {
      id: e.pointerId,
      x0: x,
      y0: y,
      x,
      y,
      button: e.button,
      grab: false,
      wand: !h && !w.photo && e.button === 0 && !e.altKey && w.env.life.q.mode === '逗猫',
      hit: !!seen,
      whole,
      moved: false
    }
    if (h) {
      w.tape.takeOver()
      if (!s.enabled) {
        s.toggle(true)
        w.tape.note('physics', true)
        ui.say('已开启软体物理', 1170)
      }
      const distance = h.point.clone().applyMatrix4(camera.matrixWorldInverse).z
      const view = camera.getWorldDirection(new T.Vector3())
      Object.assign(drag, {
        grab: true,
        right: new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 0),
        up: whole ? new T.Vector3(0, 1, 0) : new T.Vector3().setFromMatrixColumn(camera.matrixWorld, 1),
        view,
        scale:
          (2 * (distance * camera.projectionMatrix.elements[11] + camera.projectionMatrix.elements[15])) /
          (unit * camera.projectionMatrix.elements[5] * area.clientHeight),
        inverse: tmpQ.copy(kit.g.q).invert().clone()
      })
      kit.attach(h.binding, whole)
      d.destination = null
      if (!whole) press(drag)
    }
    game.classList.add('drag')
    if (e.pointerType === 'touch') area.addEventListener('touchmove', stopFling, { passive: false })
  }
  function separation() {
    const [a, b] = pointers.values()
    return a && b ? dist(a[0] - b[0], a[1] - b[1]) : 0
  }
  function motion(e) {
    const x = e.clientX,
      y = e.clientY
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, [x, y])
    if (pointers.size >= 2) {
      const distance = separation()
      if (distance > 1 && pinch > 1) rig.wheel(Math.log(pinch / distance))
      pinch = distance
      return
    }
    if (!drag) {
      if (e.pointerType === 'mouse') {
        const now = performance.now()
        if (now - glanceTime > 33) {
          game.classList.toggle('hit', !w.photo && !!cat.hit(w.rayAt(x, y)))
          glance = [(x / innerWidth - 0.5) * 28, (0.5 - y / innerHeight) * 21]
          glanceTime = now
        }
      }
      return
    }
    if (drag.id !== e.pointerId) return
    const dx = x - drag.x,
      dy = y - drag.y
    drag.x = x
    drag.y = y
    drag.moved ||= dist(x - drag.x0, y - drag.y0) > 4
    if (drag.grab) press(drag)
    else if (drag.moved && drag.wand) {
      const pt = w.landscape(x, y)
      if (pt) {
        // The cursor follows the feather above the ground. Keep the world
        // point bounded even when the camera looks almost horizontally.
        const ray = w.rayAt(x, y).ray
        if (ray.direction.y < -0.14) {
          const offset = 0.66 / ray.direction.y
          pt.x += ray.direction.x * offset
          pt.z += ray.direction.z * offset
        }
        if (!drag.leading) w.tape.takeOver()
        drag.leading = w.env.life.command('牵羽', kit, pt)
      }
    } else if (drag.moved) {
      w.tape.orbit()
      w.finder.stop()
      if (drag.button === 1 || (e.shiftKey && w.photo)) rig.pan = clamp(rig.pan + dy * 0.004, -0.82, 1.82)
      else rig.orbit(dx, dy)
    }
  }
  function finish(e) {
    if (!pointers.has(e.pointerId)) return
    pointers.delete(e.pointerId)
    if (!drag || e.pointerId !== drag.id) return
    if (!drag.moved && e.type === 'pointerup' && drag.button === 0) {
      const { x, y, hit } = drag,
        now = performance.now()
      const twice =
        prevTap && prevTap.hit === hit && now - prevTap.t < 380 && dist(x - prevTap.x, y - prevTap.y) < 29
      if (hit && twice && !basket.kind) ui.front()
      else if (hit && !control.auto) ui.blink()
      else if (!w.photo) {
        const pt = w.landscape(x, y)
        if (pt && basket.kind) {
          basket.tap(pt, e)
          prevTap = null
          return cancel()
        }
        // A tap on the kitten itself never asked it to go anywhere.
        if (pt && !hit && control.leads()) {
          w.tape.takeOver()
          if (ui.play.aim(pt)) return cancel()
          const goal = d.point(pt.x, pt.z, twice || w.fast, pt.y)
          if (goal) w.fx?.mark(goal.x, goal.z, goal.y)
          else if (dist(d.x - pt.x, d.z - pt.z) > 0.92) ui.say('这里有些挤，试试旁边的空地', 1600)
        }
      }
      prevTap = { x, y, t: now, hit }
    }
    cancel()
  }
  area.addEventListener('pointerdown', begin)
  area.addEventListener('pointermove', motion)
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'])
    area.addEventListener(event, finish)
  area.addEventListener('pointerleave', () => {
    game.classList.remove('hit')
  })
  area.addEventListener(
    'wheel',
    e => {
      e.preventDefault()
      w.tape.orbit()
      w.finder.stop()
      rig.wheel(clamp(e.deltaY * (e.deltaMode === 1 ? 0.033 : 0.0011), -0.28, 0.28))
    },
    { passive: false }
  )
  area.addEventListener('contextmenu', e => e.preventDefault())
  // A tap made with the other thumb on the stick doesn't always get
  // a click. Keep native button activation for all ordinary taps, mouse,
  // keyboard and assistive technology. A chord can start on either side.
  const taps = new Map()
  function releaseThumbs() {
    stickOff()
    taps.clear()
  }
  function shortcut(e) {
    const button = e.target.closest('button[data-action], #fast')
    if (!button) return
    for (const touch of e.changedTouches) {
      if (!button.contains(touch.target)) continue
      const { identifier: id, clientX: x, clientY: y } = touch
      if (e.type === 'touchstart') {
        const paired = stickId !== -1
        taps.set(id, { x, y, paired, moved: false })
        // For the second finger the end event may already be non-cancelable.
        if (paired && e.cancelable) e.preventDefault()
        continue
      }
      const tap = taps.get(id)
      // Once dragged away, sliding back over the tile isn't a new tap.
      if (tap && dist(x - tap.x, y - tap.y) > 12) tap.moved = true
      if (e.type === 'touchmove') continue
      taps.delete(id)
      if (e.type !== 'touchend' || (tap && !tap.paired)) continue
      // Don't let a browser that also synthesizes a click act twice.
      if (e.cancelable) e.preventDefault()
      if (!tap || tap.moved || w.photo || control.auto || ui.opened) continue
      if (button.contains(document.elementFromPoint(x, y))) button.click()
    }
  }
  for (const group of [$('quick'), $('fast')])
    for (const type of ['touchstart', 'touchmove', 'touchcancel', 'touchend'])
      group.addEventListener(type, shortcut, { passive: type === 'touchmove' || type === 'touchcancel' })
  const point = e => {
    const b = stick.getBoundingClientRect(),
      k = b.width * 0.39
    const x = e.clientX - b.left - b.width * 0.5,
      z = e.clientY - b.top - b.height * 0.5
    const scale = Math.max(k, dist(x, z))
    mx = x / scale
    mz = z / scale
    head.style.transform = 'translate(' + mx * k + 'px,' + mz * k + 'px)'
  }
  stick.addEventListener('pointerdown', e => {
    if (stickId !== -1 || control.auto) return
    for (const tap of taps.values()) tap.paired = true
    stickId = e.pointerId
    stick.setPointerCapture(stickId)
    point(e)
  })
  stick.addEventListener('pointermove', e => {
    if (stickId === e.pointerId) point(e)
  })
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'])
    stick.addEventListener(event, e => {
      if (e.pointerId === stickId) stickOff()
    })
  const key = e => {
    const k = e.code
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (k === 'Escape') {
      if (w.photo) ui.photo(false)
      else if (ui.opened) ui.close()
      else if (w.tape.playing) w.tape.stop(false)
      else if (w.finder.skip() || basket.cancel() || control.auto) return
      else if (w.env.life.q.mode || w.env.life.q.task) ui.play.send('停下')
      else {
        d.pending = ''
        d.destination = null
        d.request('站立')
      }
      return
    }
    if (e.target.tagName === 'SELECT') return
    if (
      (e.target.tagName === 'INPUT' || e.target.tagName === 'BUTTON' || e.target.tagName === 'A') &&
      (k === 'Space' || k === 'Enter' || k.startsWith('Arrow'))
    )
      return
    // The photo desk has its own use for the space bar.
    if (control.auto && !w.photo) {
      const order = e.shiftKey ? !shifted.has(k) && (leading.has(k) || k === 'KeyY') : leading.has(k)
      if (order) {
        e.preventDefault()
        if (!e.repeat) control.leads()
        return
      }
    }
    if (moveKeys.includes(k)) {
      e.preventDefault()
      // A key still held from before a switch, a reset or another window
      // only repeats. It has to be pressed again to count.
      if (!e.repeat) down.add(k)
      return
    }
    if (e.repeat) return
    if (k === 'KeyL' && e.shiftKey && !w.photo) return ui.open('life')
    if (k === 'KeyK' && !w.photo) {
      if (w.tape.mode) w.tape.stop()
      else ui.open('tape')
      return
    }
    if (k === 'KeyO') {
      ui.overview()
      return
    }
    if (k === 'KeyP') {
      ui.photo()
      return
    }
    if (w.photo) {
      if (k === 'Space') {
        e.preventDefault()
        ui.freeze()
      }
      if (k === 'Enter') ui.save()
      return
    }
    if (k === 'KeyB' && e.shiftKey) {
      e.preventDefault()
      ui.buddy()
      return
    }
    if (k === 'KeyY' && e.shiftKey) {
      e.preventDefault()
      ui.act('伸腰')
      return
    }
    if (map[k]) {
      e.preventDefault()
      ui.act(k === 'KeyR' && e.shiftKey ? '右翻滚' : map[k])
      return
    }
    if (k.startsWith('Digit')) {
      ui.face(moodKeys[+k.slice(-1)])
      return
    }
    const action = {
      KeyH: 'help',
      KeyY: 'weather',
      KeyB: 'face',
      KeyT: 'settings',
      KeyM: 'map',
      KeyL: 'actions'
    }[k]
    if (action) ui.open(action)
    if (k === 'KeyG') ui.hand()
    if (k === 'KeyJ') ui.slow()
    if (k === 'KeyI') ui.front()
    if (k === 'KeyN') ui.blink()
  }
  addEventListener('keydown', key)
  addEventListener('keyup', e => {
    down.delete(e.code)
    if (!mx && !mz && !moveKeys.slice(0, 8).some(k => down.has(k))) {
      heldHeading = null
      latched = false
    }
  })
  addEventListener('blur', clear)
  addEventListener('pagehide', clear)
  document.addEventListener('visibilitychange', clear)
  const either = (a, b) => Number(down.has(a) || down.has(b))
  let heldHeading = null,
    latched = false
  // Whatever may still be held down, a kitten on its own gets no direction.
  const idle = { x: 0, z: 0, cam: 0, slow: false, fast: false, u: 0, v: 0 }
  function get() {
    if (control.auto) {
      idle.cam = rig.yaw
      return idle
    }
    const x = mx + either('KeyD', 'ArrowRight') - either('KeyA', 'ArrowLeft')
    const z = mz + either('KeyS', 'ArrowDown') - either('KeyW', 'ArrowUp')
    // Keep a continuous stroke in world space until the player releases it,
    // including when the view levels out again on the far bank.
    const current = rig.assist > 0.001 ? rig.viewYaw : rig.yaw
    if ((!x && !z) || rig.dragging) {
      heldHeading = null
      latched = false
    } else {
      if (rig.assist > 0.0001) latched = true
      if (!latched || heldHeading == null) heldHeading = current
    }
    const [wx, wz] = rot(x, z, heldHeading ?? current)
    return {
      x: wx,
      z: wz,
      cam: rig.yaw,
      slow: w.slow,
      fast: w.fast || !!either('ShiftLeft', 'ShiftRight'),
      u: x,
      v: z
    }
  }
  function update(delta) {
    if (w.tape.playing) return
    const seen = performance.now() - glanceTime < 1580,
      alpha = 1 - Math.exp(-11 * delta)
    for (let i = 0; i < 2; i++) d.mood.look[i] += ((seen ? glance[i] : 0) - d.mood.look[i]) * alpha
    if (w.follow && rig.zoom < 90 && !rig.dragging && !w.photo && kit.st.speed > 0.1) {
      const axes = get()
      if ((axes.v < -0.32 && Math.abs(axes.u) < 0.6) || d.destination) {
        const angle = wrap(kit.st.yaw + Math.PI - rig.yaw)
        rig.yaw = wrap(rig.yaw + clamp(angle, -0.84, 0.84) * (1 - Math.exp(-delta * 2.63)))
      }
    }
  }
  return {
    get,
    clear,
    releaseThumbs,
    update,
    get gripped() {
      return drag?.grab || false
    }
  }
}
