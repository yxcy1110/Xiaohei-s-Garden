// Keep the print in the same coordinate frame as the garden. Only the
// moving character, its trail and destination are in kitten units.
import {
  height,
  water,
  locales,
  bank,
  random,
  deckHeight,
  paths,
  blocks,
  bridgeX,
  bridgeZ,
  length,
  bridgeHalf
} from '#game/world/terrain/land.mjs'
import { paving, kitchen } from '#game/world/terrain/valley.mjs'
import { K } from '#game/world/terrain/units.mjs'
import { point, metric } from '#game/world/terrain/pot-line.mjs'
import { mooring } from '#game/world/water/quay-motion.mjs'
const side = 576,
  units = 289,
  scale = side / units,
  tau = 2 * Math.PI
// Label positions are separate from their narrow, playable landmarks.
const labels = [
  [10, 108],
  [-45, 88],
  [30, 81],
  [-7, 1],
  [-91, 47],
  [7, -67],
  [0, 28],
  [78, -44],
  [-44, 13],
  [56, 35],
  [-50, -55],
  [-69, -30]
]
function dot(g, x, y, r, color, line, w = 0.8) {
  g.beginPath()
  g.arc(x, y, r, 0, tau)
  g.fillStyle = color
  g.fill()
  if (line) {
    g.strokeStyle = line
    g.lineWidth = w
    g.stroke()
  }
}
function segment(g, a, b, c, d, w, col) {
  g.strokeStyle = col
  g.lineWidth = w
  g.beginPath()
  g.moveTo(a, b)
  g.lineTo(c, d)
  g.stroke()
}
function leaf(g, x, z, d, i) {
  const colors = [
    ['#47774e', '#6aa957', '#a8c750'],
    ['#a14728', '#e46a36', '#ffa64a'],
    ['#437053', '#629248', '#abc34d']
  ][i]
  dot(g, x + 0.8, z + 2, d, '#31482055')
  for (let j = 0; j < 7; j++) {
    const s = j * 2.399,
      m = j === 6 ? 0 : d * 0.59
    const u = x + m * Math.cos(s),
      v = z + m * Math.sin(s)
    dot(g, u, v, d * 0.576, colors[0])
    dot(g, u - 0.27, v - 1.44, d * 0.53, colors[1])
    dot(g, u - 0.61, v - d * 0.204, d * 0.31, colors[2])
  }
}
function baseMap(w) {
  const el = document.createElement('canvas')
  el.width = el.height = side
  const g = el.getContext('2d'),
    pixels = g.createImageData(side, side),
    rand = random(4985)
  for (let j = 0, i = 0; j < side; j++)
    for (let k = 0; k < side; k++) {
      const x = (k - side / 2) / scale,
        z = (j - side / 2) / scale,
        f = metric(x, z)
      const h = f < 1 ? height(x, z) : 0
      let rgb
      if (f > 1.044) rgb = [248, 243, 223]
      else if (f > 1.018) rgb = [229, 218, 185]
      else if (f > 1) rgb = [163, 131, 90]
      else if (h < water) rgb = h < water - 1.24 ? [51, 154, 158] : [108, 197, 182]
      else if (deckHeight(x, z) > -1 || blocks(x, z) > -2 || paths(x, z) < 1.03) rgb = [236, 212, 161]
      else if (kitchen(x, z) < 1) rgb = [175, 128, 75]
      else if (paving(x, z)) rgb = [239, 211, 164]
      else if (bank(x, z) < 1.92) rgb = [229, 218, 156]
      else rgb = h > 2.5 ? [175, 201, 96] : [141, 184, 98]
      const v =
        (rand() - 0.5) * (f > 1 ? 5 : 12) +
        Math.max(-11, Math.min(9, h * 2.6)) +
        (f > 1 ? 0 : Math.sin(x * 0.36 + z * 0.38) * 4 + Math.cos(z * 0.87 + x * 0.109) * 3)
      for (let c = 0; c < 3; c++) pixels.data[i++] = rgb[c] + v
      pixels.data[i++] = 255
    }
  g.putImageData(pixels, 0, 0)
  g.translate(side / 2, side / 2)
  g.scale(scale, scale)
  g.lineJoin = 'round'
  g.lineCap = 'round'
  for (let i = 0; i < 840; i++) {
    const x = rand() * 216 - 112,
      z = rand() * 110 - 64
    if (height(x, z) < water - 0.13) segment(g, x, z, x + 1.2 + rand() * 3.9, z - 0.42, 0.76, '#fff7bd68')
  }
  // Grass cap and darker hedgerows follow the same rim as the model.
  for (let i = 0; i < 207; i++) {
    const a = (i * tau) / 207,
      [x, z] = point(a, 0.944 + 0.027 * Math.cos(a * 12))
    if ((z < -10 && x > -108) || (z < 26 && x > 76)) leaf(g, x, z, 2.6 + 4.46 * rand(), 2)
    else dot(g, x, z, 1 + rand() * 1.58, '#cfdb67')
  }
  for (let i = 0; i < 57; i++) {
    const x = -69 + (i % 8) * 4.4,
      z = -63 + Math.floor(i / 8) * 4.34
    if (kitchen(x, z) < 0.88) dot(g, x, z, 2.06, rand() < 0.17 ? '#ecaa32' : '#648d32')
  }
  function wing(x, z, w, h, t) {
    g.save()
    g.translate(x, z)
    g.rotate(t)
    g.fillStyle = '#895f39'
    g.fillRect(-w / 2 - 1.2, -h / 2 + 1.2, w + 3.4, h + 1.8)
    g.fillStyle = '#597c7d'
    g.fillRect(-w / 2, -h / 2, w, h)
    g.fillStyle = '#344f5e'
    g.fillRect(-w / 2, 0, w, h / 2)
    for (let a = -w * 0.5; a < w * 0.5; a += 2.65) segment(g, a, -h / 2, a, h / 2, 0.68, '#eff3d252')
    segment(g, -w * 0.51, 0, w * 0.51, 0, 1.87, '#a3b3a3')
    g.restore()
  }
  wing(16.5, -81, 65, 28, 0)
  wing(46.5, -62.3, 37, 31, Math.PI / 2)
  dot(g, -6, -48, 5.16, '#325c5a', '#958357', 3)
  for (const s of [-1, 1]) {
    const x = bridgeX + s * (bridgeHalf - 0.79)
    segment(g, x, bridgeZ - length, x, bridgeZ + length, 2.44, '#836743')
    segment(g, x - 0.37, bridgeZ - length, x - 0.37, bridgeZ + length, 1.47, '#ffedc4')
    for (let j = 0; j <= 6; j++)
      dot(g, x, bridgeZ - length + (j * length) / 3, 1.32, '#fff7d6', '#9e815a', 0.54)
  }
  g.save()
  g.translate(mooring.x, mooring.z)
  g.rotate(-mooring.yaw)
  g.fillStyle = '#88552a'
  g.beginPath()
  g.ellipse(0, 0, 13.4, 3.7, 0, 0, tau)
  g.fill()
  g.strokeStyle = '#f2ba6a'
  g.lineWidth = 1.49
  g.stroke()
  for (const x of [-6, 0, 6]) segment(g, x, -2.4, x, 2.4, 1.48, '#eca858')
  g.restore()
  for (let i = 0; i < 13; i++)
    dot(g, -53 + rand() * 29, 15 + 8 * rand(), 1.3 + rand(), i === 6 ? '#ffaf98' : '#a0c446', '#427d53', 0.46)
  w.field.trees.forEach(({ x, z }, i) => leaf(g, x, z, [16, 10.2, 12.4][i] || 8, i % 3))
  return el
}
export class Atlas {
  constructor(w) {
    this.w = w
    this.base = baseMap(w)
  }
  draw(el, full = false) {
    if (!el) return
    const ctx = el.getContext('2d'),
      { kit, rig } = this.w,
      { d, st } = kit
    const w = el.width,
      h = el.height,
      k = w / units,
      x = st.x * K,
      z = st.z * K
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.drawImage(this.base, 0, (h - w) * 0.5, w, w)
    ctx.translate(w * 0.5, h * 0.5)
    ctx.scale(k, k)
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    if (!full) {
      const a = -Math.PI * 0.5 - rig.viewYaw
      ctx.beginPath()
      ctx.moveTo(x, z)
      ctx.arc(x, z, 67, a - 0.54, a + 0.54)
      ctx.closePath()
      ctx.fillStyle = '#fffbe896'
      ctx.fill()
    }
    // Where the kitten goes by its own choice is for the player to find out.
    if (d.destination && (this.w.hints.on || !this.w.env.life.q.task?.chosen)) {
      const q = d.destination
      ctx.beginPath()
      ctx.moveTo(x, z)
      for (const p of q.path.slice(q.i)) ctx.lineTo(p.x * K, p.z * K)
      ctx.lineWidth = full ? 1.9 : 4
      ctx.strokeStyle = '#115451a3'
      ctx.stroke()
      ctx.setLineDash([3, 3])
      ctx.strokeStyle = '#fff7aa'
      ctx.stroke()
      ctx.setLineDash([])
      dot(ctx, q.x * K, q.z * K, full ? 3.1 : 6, '#f6954d', '#fff5ca', 1.48)
    }
    if (full) {
      ctx.font = 'bold 8.64px system-ui'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      for (const [i, p] of locales.entries()) {
        const [u, v] = labels[i]
        segment(ctx, p.x, p.z, u, v, 1.63, '#fff8de')
        dot(ctx, p.x, p.z, 1.96, '#fff8de', '#476141', 0.63)
        dot(ctx, u, v, 8.87, i === st.area ? '#ffe39b' : '#175349', '#fffbe6', 1.32)
        ctx.fillStyle = i === st.area ? '#174336' : '#fffbea'
        ctx.fillText(String(i + 1), u, v + 0.18)
      }
    }
    const t = full ? 4 : 12
    ctx.translate(x, z)
    ctx.rotate(-st.yaw)
    ctx.beginPath()
    ctx.moveTo(0, t * 1.52)
    ctx.lineTo(-t, -t)
    ctx.lineTo(0, -t * 0.44)
    ctx.lineTo(t, -t)
    ctx.closePath()
    ctx.fillStyle = '#e55e23'
    ctx.fill()
    ctx.strokeStyle = '#fffcec'
    ctx.lineWidth = 0.4 * t
    ctx.stroke()
    ctx.restore()
  }
  select(el, event) {
    const b = el.getBoundingClientRect(),
      x = ((event.clientX - b.left) / b.width - 0.5) * units,
      z = ((event.clientY - b.top - b.height / 2) / b.width) * units
    let i = -1,
      m = 11.3
    for (let k = 0; k < locales.length; k++) {
      const a = locales[k],
        [u, v] = labels[k],
        r = Math.min(Math.hypot(x - u, z - v), Math.hypot(x - a.x, z - a.z) + 1.1)
      if (r < m) {
        i = k
        m = r
      }
    }
    return i
  }
}
