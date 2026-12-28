import { Vector3 } from '#three/three.module.js'

const point = p => p.x.toFixed(2) + ',' + p.y.toFixed(2)
const dot = (p, r, cls) => `<circle class="${cls}" cx="${p.x.toFixed(2)}" cy="${p.y.toFixed(2)}" r="${r}"/>`
const guide = (a, b) => `<path class="path" d="M${point(a)} L${point(b)}"/>`

export function drawSkeleton(svg, frames, sim, selected, { chains, center }) {
  const rig = sim.authored,
    offset = sim.body.offset,
    tmp = new Vector3()
  let content = ''
  for (const { cam, left, top, W, H, unit } of frames) {
    const screen = (v, target = false) => {
      tmp.copy(v)
      if (target) tmp.add(offset)
      tmp.project(cam)
      return { x: (0.5 + 0.5 * tmp.x) * W, y: (0.5 - 0.5 * tmp.y) * H }
    }
    const small = unit < 145,
      projected = new Map(),
      at = v => {
        if (!projected.has(v)) projected.set(v, screen(v))
        return projected.get(v)
      }
    let links = '',
      joints = '',
      targets = ''
    for (const { id, group, points } of chains) {
      const active =
        id === selected ||
        (id === 'tail' && selected.startsWith('tail')) ||
        (id === 'spine' && ['hips', 'chest', 'body'].includes(selected)) ||
        (id === 'neck' && selected === 'head')
      const path = points.map(v => point(at(v))).join(' L')
      const cls = active ? 'focus' : group
      links += `<path class="edge" d="M${path}"/><path class="bone ${cls}" d="M${path}"/>`
      const radius = (small ? 2.05 : 2.85) * (group === 'tail' ? 0.78 : 1)
      for (const v of points.slice(id === 'spine' ? 0 : 1))
        joints += dot(at(v), active ? radius + 0.9 : radius, 'joint ' + cls)
    }
    const root = screen(rig.handles.root, true)
    targets += guide(root, at(center)) + dot(root, 3, 'joint')
    for (const [i, leg] of rig.states.entries()) {
      const pad = screen(rig.active18 ? rig.art.pads[i] : leg.center, true)
      targets += guide(screen(rig.handles[leg.id], true), pad)
      if ((leg.weight > 0 && !leg.fk) || rig.p[leg.id + '.stance'] >= 50) targets += dot(pad, 5, 'floor')
    }
    content += `<svg x="${left}" y="${top}" width="${W}" height="${H}" class="${small ? 'mini' : ''}">${targets}${links}${joints}</svg>`
  }
  svg.innerHTML = content
}
