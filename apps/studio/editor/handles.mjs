import { query as $ } from '#platform/dom.mjs'
import { bindSkeleton } from './skeleton.mjs'
import { drawSkeleton } from './bones.mjs'
import { Vector3 as V } from '#three/three.module.js'
import { groups, fields, feet, clamp } from '#animation/motion.mjs'
import { faceIds } from '#animation/expressions.mjs'

export function handleLayer(view, cats) {
  const { sim, rig } = view
  // Screen-space widgets are projected from the same world targets for every camera.
  const overlay = $('#overlay'),
    widgets = new Map()
  let skeleton
  return function draw({ bones, tool, selected, shown, playing }) {
    const sk = $('#rigdraw')
    sk.hidden = !bones || tool !== 'pose'
    sk.toggleAttribute('hidden', sk.hidden)
    if (!sk.hidden) {
      skeleton ??= bindSkeleton(rig)
      drawSkeleton(sk, view.frames, sim, selected, skeleton(sim))
    }
    const visible =
      shown &&
      !faceIds.includes(selected) &&
      tool === 'pose' &&
      !playing &&
      !document.body.classList.contains('clean')
    overlay.hidden = !visible
    $('#dragopts').hidden = !visible
    const { triple } = view.camera()
    $('#hint').classList.toggle('limited', rig.limited)
    $('#hint').textContent = view.locked
      ? '参考镜头已锁定 · 切回自由视角可旋转'
      : rig.limited && tool === 'pose'
        ? rig.autoTailLift > 0.1
          ? '尾根自动抬高 ' + rig.autoTailLift.toFixed(1) + '°，避开后腿或地面'
          : '已限制目标范围，保护关节与地面接触'
        : triple
          ? ''
          : tool === 'lift'
            ? '按住小猫向上拖动 · 松手落地 · 拖空白处旋转'
            : tool === 'force'
              ? '按住小猫拖动 · 松手回弹'
              : playing
                ? ''
                : !visible
                  ? '拖动旋转 · 右键平移 · 滚轮缩放'
                  : '拖动手柄摆姿 · 空白处旋转 · 滚轮缩放'
    if (!visible) return
    for (const a of widgets.values()) a.el.hidden = a.line.hidden = true
    for (const [i, f] of view.frames.entries()) {
      const { cam, W, H, left, top } = f,
        placed = []
      const list = Object.keys(rig.handles).sort((a, b) => Number(b === selected) - Number(a === selected))
      if (feet.includes(selected)) list.splice(1, 0, 'pole')
      for (const id of list) {
        const active = id === selected,
          minor = ['spine', 'neck', 'tail2', 'root'].includes(id)
        if (!active && id === 'tail') continue
        if (selected === 'tail' && id === 'tail3') continue
        if (!active && minor && cats(id) !== cats(selected)) continue
        if (!active && triple && cats(id) !== cats(selected)) continue
        const key = i + id
        if (!widgets.has(key)) {
          const line = document.createElement('div'),
            el = document.createElement('button')
          line.className = 'leader'
          el.dataset.handle = id
          el.dataset.camera = i
          el.tabIndex = -1
          el.title = id === 'pole' ? '弯曲方向' : groups[id].label
          el.setAttribute('aria-label', '拖动' + el.title)
          el.innerHTML = '<span>' + el.title + '</span>'
          overlay.append(line, el)
          widgets.set(key, { el, line })
        }
        const { el, line } = widgets.get(key),
          p = (
            id === 'pole'
              ? rig.active18
                ? rig.art.map(
                    rig.states.find(l => l.id === selected).knee.clone(),
                    rig.legs.find(l => l.id === selected).b
                  )
                : rig.states.find(l => l.id === selected).knee
              : rig.handles[id]
          )
            .clone()
            .add(sim.body.offset)
            .project(cam)
        const ox = left + (0.5 + 0.5 * p.x) * W,
          oy = top + (0.5 - 0.5 * p.y) * H
        if (ox < left - 2 || ox > left + W + 2 || oy < top - 2 || oy > top + H + 2) continue
        let x = ox,
          y = oy
        if (id === 'pole') {
          x += selected[1] === 'L' ? 30 : -30
          y -= 20
        }
        if (id === 'body') {
          x += triple ? 0 : 24
          y -= triple ? 0 : 16
        }
        if (id === 'root') y += 16
        if (id === 'neck') y -= 7
        if (id === 'chest') x += 13
        if (id === 'hips') x -= 13
        if (feet.includes(id)) {
          y += 9
          x += id[1] === 'L' ? 5 : -5
        }
        if (id === 'earL' || id === 'earR') y += 6
        if (id === 'head' && !triple) y -= Math.min(40, 0.15 * f.unit)
        let u = 0,
          xx = x,
          yy = y
        while (placed.some(([a, b]) => (a - xx) ** 2 + (b - yy) ** 2 < 27 ** 2) && u < 26) {
          u++
          const theta = ((u % 8) * Math.PI) / 4,
            r = 28 * Math.ceil(u / 8)
          xx = x + r * Math.sin(theta)
          yy = y + r * Math.cos(theta)
        }
        x = clamp(xx, left + 13, left + W - 13)
        y = clamp(yy, top + 13, top + H - 13)
        placed.push([x, y])
        el.className =
          'handle' +
          (id === 'pole' ? ' guide' : '') +
          (active ? ' active' : '') +
          (minor ? ' minor' : '') +
          (feet.includes(id) ? ' paw' : '') +
          (x > left + W - 80 || (['hips', 'tail1', 'tail2', 'tail3'].includes(id) && x > left + 70)
            ? ' left'
            : '')
        el.style.left = x + 'px'
        el.style.top = y + 'px'
        el.hidden = false
        const len = Math.hypot(x - ox, y - oy)
        if (len > 12) {
          line.hidden = false
          line.style.left = ox + 'px'
          line.style.top = oy + 'px'
          line.style.width = len + 'px'
          line.style.transform = 'rotate(' + Math.atan2(y - oy, x - ox) + 'rad)'
        }
      }
    }
  }
}

export function dragFields(drag, axis, rig, dx, dy) {
  const { unit, right, up, forward, base, id, alt } = drag
  const dir = new V().addScaledVector(right, dx / unit).addScaledVector(up, -dy / unit)
  if (alt) dir.copy(forward).multiplyScalar(dy / unit)
  if (axis !== 'free') {
    const visible = Math.hypot(right[axis], up[axis])
    const amount = visible > 0.3 ? dir[axis] / (visible * visible) : -dy / unit
    dir.set(0, 0, 0)
    dir[axis] = amount
  }
  const out = {},
    add = (name, d) => {
      const key = id + '.' + name
      if (!fields[key]) return
      const step = fields[key].step
      if (Math.abs(d) > 1e-9 || Object.hasOwn(drag.touched, key)) {
        out[key] = +(Math.round((base[key] + d) / step) * step).toFixed(5)
        drag.touched[key] = true
      }
    }
  const x = dx / unit,
    y = -dy / unit
  if (drag.guide) {
    add('pole', ((id[1] === 'L' ? x : -x) + y) * 125)
  } else if (id === 'body') {
    add('depth', -y)
    if (axis === 'x' || alt) add('squash', x * 38)
  } else if (id === 'spine') {
    add('arch', dir.y)
    add('side', dir.x)
  } else if (id === 'head' || id === 'neck') {
    add('yaw', x * 74)
    add(alt ? 'roll' : 'pitch', y * 48)
  } else if (id.startsWith('ear')) {
    add('fold', x * (id === 'earL' ? 58 : -58) - y * 20)
    add('tilt', -y * 42)
  } else if (id === 'tail') {
    // In a side view the lateral arc is nearly perpendicular to the screen.
    if (Math.abs(right.x) < 0.35 || axis === 'y') add('drape', -y * 290)
    else add('arc', x * 216 * (right.x < 0 ? -1 : 1))
  } else if (id.startsWith('tail')) {
    add('up', y * 94)
    add('side', x * 76)
  } else if (feet.includes(id) && base[id + '.fk']) {
    add('upper', x * 100)
    add('bend', y * 130)
  } else {
    if (feet.includes(id) && !base[id + '.lock']) {
      const len = dir.length()
      dir.transformDirection(rig.root.clone().invert()).multiplyScalar(len)
    }
    for (const a of ['x', 'y', 'z']) add(a, dir[a])
  }
  return out
}
