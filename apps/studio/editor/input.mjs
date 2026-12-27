import { query as $, all as $$ } from '#platform/dom.mjs'
import { Vector3 as V } from '#three/three.module.js'
import { clamp } from '#animation/motion.mjs'
import { select } from './widgets.mjs'
import { dragFields } from './handles.mjs'
export function mountInput({
  view,
  editor,
  take,
  flight,
  stage: s,
  getTool,
  getSelection,
  isPlaying,
  resetClock,
  unfreeze,
  release,
  pause,
  play,
  pose,
  begin,
  apply,
  finish,
  focusChannel,
  group
}) {
  const { rig, sim } = view
  let axis = 'free',
    drag = null,
    pinch = null
  for (const b of $$('[data-axis]')) b.onclick = () => select('axis', (axis = b.dataset.axis))
  const touches = new Map()
  const distance = () => {
    const [a, b] = [...touches.values()]
    return Math.hypot(a.x - b.x, a.y - b.y)
  }
  function stop() {
    if (drag?.type === 'pose') finish()
    if (drag?.type === 'force') release()
    drag = pinch = null
    s.classList.remove('busy')
  }
  s.onpointerdown = e => {
    e.preventDefault()
    view.auto(false)
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
    s.setPointerCapture(e.pointerId)
    if (touches.size > 1) {
      stop()
      pinch = { d: Math.max(1, distance()) }
      return
    }
    const box = s.getBoundingClientRect(),
      x = e.clientX - box.left,
      y = e.clientY - box.top
    const f = view.frames.find(f => x >= f.left && x <= f.left + f.W && y >= f.top && y <= f.top + f.H)
    if (!f) return
    const { cam, unit } = f
    const tool = getTool(),
      h = e.target.closest('[data-handle]'),
      state = view.camera()
    const common = {
      x: e.clientX,
      y: e.clientY,
      unit,
      alt: e.altKey,
      right: new V().setFromMatrixColumn(cam.matrixWorld, 0),
      up: new V().setFromMatrixColumn(cam.matrixWorld, 1),
      forward: new V().setFromMatrixColumn(cam.matrixWorld, 2)
    }
    if (e.button !== 0) drag = { ...common, type: 'pan', pan: new V(...state.pan) }
    else if (h && tool === 'pose' && !e.shiftKey) {
      begin()
      const guide = h.dataset.handle === 'pole'
      if (guide) focusChannel(getSelection() + '.pole')
      else group(h.dataset.handle)
      pose()
      drag = { ...common, type: 'pose', guide, base: { ...rig.p }, id: getSelection(), touched: {} }
    } else if (tool !== 'pose' && !e.shiftKey) {
      const pick = view.pick(f, x, y)
      if (pick) {
        release()
        unfreeze()
        if (tool === 'lift') flight.clear()
        if (take.on && !isPlaying()) play()
        const grip = sim.attach(pick.binding, tool === 'lift')
        take.grab(pick.binding, tool === 'lift')
        drag = { ...common, type: 'force', id: grip.source, lifting: tool === 'lift' }
        $('#marker').classList.toggle('lifting', tool === 'lift')
        const mark = $('#marker')
        mark.hidden = false
        mark.style.left = x + 'px'
        mark.style.top = y + 'px'
      }
    }
    if (!drag && !state.triple && !view.locked) drag = { ...common, type: 'orbit', ...state }
    if (drag) s.classList.add('busy')
  }
  s.onpointermove = e => {
    if (!touches.has(e.pointerId)) return
    touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pinch && touches.size > 1) {
      const d = Math.max(1, distance())
      view.scale(d / pinch.d)
      pinch.d = d
      return
    }
    if (!drag) return
    const { type, x, y, unit, right, up, id } = drag,
      dx = e.clientX - x,
      dy = e.clientY - y
    if (type === 'pose') apply(dragFields(drag, axis, rig, dx, dy))
    if (type === 'pan')
      view.movePan(
        drag.pan
          .clone()
          .addScaledVector(right, -dx / unit)
          .addScaledVector(up, dy / unit)
      )
    if (type === 'orbit') view.orbit(drag.yaw - (dx * 66) / unit, drag.elev + (dy * 66) / unit)
    if (type === 'force') {
      const force = new V().addScaledVector(right, dx / unit).addScaledVector(up, -dy / unit)
      const limit = [0.38, 0.54, 0.32, 0.32, 0.42, 0.28, 0.28, 0.28, 0.28][sim.kind[id]]
      if (drag.lifting) {
        // Even looking straight down, a vertical drag can raise the cat.
        if (drag.alt) force.copy(drag.forward).multiplyScalar(-dy / unit)
        else if (Math.abs(up.y) < 0.48)
          force
            .copy(right)
            .multiplyScalar(dx / unit)
            .setY(-dy / unit)
      } else force.clampLength(0, limit)
      sim.pull(force.x, force.y, force.z)
      const box = s.getBoundingClientRect()
      $('#marker').style.left = clamp(e.clientX - box.left, 5, box.width - 5) + 'px'
      $('#marker').style.top = clamp(e.clientY - box.top, 5, box.height - 5) + 'px'
    }
  }
  function lift(e) {
    if (touches.delete(e.pointerId)) stop()
  }
  s.onpointerup = lift
  s.onpointercancel = lift
  s.onlostpointercapture = lift
  s.oncontextmenu = e => e.preventDefault()
  s.addEventListener(
    'wheel',
    e => {
      e.preventDefault()
      view.scale(Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.035 : 0.00165)))
    },
    { passive: false }
  )
  function blur() {
    touches.clear()
    stop()
    release()
    if (editor.initial) finish()
  }
  window.addEventListener('blur', blur)
  document.addEventListener('visibilitychange', () => {
    resetClock()
    if (document.hidden) {
      blur()
      pause()
    }
  })
  window.addEventListener('keydown', e => {
    if (
      document.body.classList.contains('pairing') ||
      document.querySelector('dialog[open]') ||
      e.target.matches('input:not([type=range]),select') ||
      e.altKey
    )
      return
    if (e.ctrlKey || e.metaKey) {
      const id = { s: 'save', z: e.shiftKey ? 'redo' : 'undo', y: 'redo', c: 'copy', v: 'paste' }[
        e.key.toLowerCase()
      ]
      if (id) {
        e.preventDefault()
        $('#' + id).click()
      }
      return
    }
    const k = e.key.toLowerCase()
    if (k === ' ' || k === 'arrowleft' || k === 'arrowright' || k === 'tab' || k === 'delete')
      e.preventDefault()
    const id = {
      ' ': 'play',
      arrowleft: 'prev',
      arrowright: 'next',
      tab: 'clean',
      delete: 'remove',
      i: 'setIn',
      o: 'setOut',
      k: 'insert',
      b: 'bones',
      h: 'handles'
    }[k]
    if (id) $('#' + id).click()
    if (k === 'r') view.orient('home')
    if (k === 'escape') {
      blur()
      if (document.body.classList.contains('clean')) $('#clean').click()
    }
    if (['1', '2', '3', '4'].includes(k)) view.setMode(['skin', 'clay', 'wire', 'nodes'][+k - 1])
    if (['x', 'y', 'z'].includes(k)) select('axis', (axis = axis === k ? 'free' : k))
  })
  return { stop }
}
