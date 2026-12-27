import { Vector3 as V } from '#three/three.module.js'
export function drawSkeleton(svg, frames, rig, selected, offset = new V()) {
  let content = ''
  for (const { cam, left, top, W, H } of frames) {
    const screen = v => {
      const p = v.clone().add(offset).project(cam)
      return { x: (0.5 + 0.5 * p.x) * W, y: (0.5 - 0.5 * p.y) * H }
    }
    const at = (a, i) => {
      const v = new V(...a).applyMatrix4(rig.matrices[i])
      return screen(rig.active18 ? rig.art.map(v, new V(...a)) : v)
    }
    const point = p => p.x.toFixed(2) + ',' + p.y.toFixed(2)
    const link = (a, b) => '<path class="path" d="M' + point(a) + ' L' + point(b) + '"/>'
    const joint = (a, r = 3) => '<circle class="joint" cx="' + a.x + '" cy="' + a.y + '" r="' + r + '"/>'
    let chain = '',
      joints = ''
    for (let i = 0; i < 17; i++) {
      const k = rig.K.bones[i],
        a = at(k.head, i),
        b = at(k.tail, i)
      const dx = b.x - a.x,
        dy = b.y - a.y,
        len = Math.max(0.01, Math.hypot(dx, dy))
      const w = Math.min(7, Math.max(2, len * 0.105))
      const wing = sign =>
        point({ x: a.x + 0.28 * dx + (sign * w * dy) / len, y: a.y + 0.28 * dy - (sign * w * dx) / len })
      const active = rig.states.some(l => l.id === selected && (i === l.index || i === l.index + 1))
      const cls = active ? 'focus' : i >= 9 ? 'limb' : ''
      chain +=
        '<path class="bone ' +
        cls +
        '" d="M' +
        point(a) +
        ' L' +
        wing(1) +
        ' ' +
        point(b) +
        ' ' +
        wing(-1) +
        'Z"/>'
      if (i > 0) {
        const parent = rig.K.bones.findIndex(b => b.name === k.parent)
        chain += link(at(rig.K.bones[parent].tail, parent), a)
      }
      joints += joint(a) + joint(b, 2.4)
    }
    for (const l of rig.states) {
      const a = screen(rig.handles[l.id]),
        b = screen(rig.active18 ? rig.art.pads[rig.states.indexOf(l)] : l.center)
      chain += link(a, b)
      if (l.weight > 0 && !l.fk) joints += '<circle class="floor" cx="' + b.x + '" cy="' + b.y + '" r="5"/>'
    }
    content +=
      '<svg x="' +
      left +
      '" y="' +
      top +
      '" width="' +
      W +
      '" height="' +
      H +
      '">' +
      chain +
      joints +
      '</svg>'
  }
  svg.innerHTML = content
}
