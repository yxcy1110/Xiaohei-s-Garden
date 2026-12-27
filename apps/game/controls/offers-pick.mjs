// From a pixel to the place the player means. The ray meets the same ground
// function that walking and rolling use, so the picture, the preview and the
// landing agree. Everything it crosses is listed from front to back. A deck, a
// parapet or a wall that currently makes way for the kitten doesn't count.
import { Vector3 } from '#three/three.module.js'
import {
  bridgeHalf,
  bridgeX,
  bridgeZ,
  deckHeight,
  blocks,
  earth,
  length,
  smooth,
  water
} from '#game/world/terrain/land.mjs'
import { curbAt, footHalf, footLength, stoneDepth, stoneTop } from '#game/world/camera/span-view.mjs'
import { K } from '#game/world/terrain/units.mjs'
import { bounded } from '#game/world/terrain/pot-line.mjs'
import { rail } from '#game/life/offer-ground.mjs'

const ceiling = 58,
  walkHalf = (rail.inner - 0.4) * K
// Everything but the bridge. Stepping stones and the quay are part of it.
function base(x, z) {
  const ground = Math.max(water, earth(x, z))
  return deckHeight(x, z) > -Infinity ? ground : Math.max(ground, blocks(x, z))
}
const at = (o, d, s) => ({ x: o.x + d.x * s, y: o.y + d.y * s, z: o.z + d.z * s })
// The first crossing between two distances. `inside` tells solid from air.
function refine(o, d, a, b, inside) {
  for (let i = 0; i < 14; i++) {
    const m = (a + b) / 2
    if (inside(at(o, d, m))) b = m
    else a = m
  }
  return b
}
function meetGround(o, d) {
  let s = d.y < 0 ? Math.max(0, (ceiling - o.y) / d.y) : 0
  const end = d.y < -1e-4 ? (water - 0.02 - o.y) / d.y : 520
  const solid = p => p.y <= base(p.x, p.z)
  let last = s
  for (let i = 0; i < 420 && s <= end + 0.5; i++) {
    const p = at(o, d, s)
    if (p.x * p.x + p.z * p.z < 40000) {
      const gap = p.y - base(p.x, p.z)
      if (gap <= 0) return i ? refine(o, d, last, s, solid) : s
      last = s
      s += Math.max(0.3, Math.min(5, gap * 0.42))
    } else {
      last = s
      s += 4
    }
  }
  return null
}
// Distances at which the ray enters and leaves a box.
function through(o, d, lo, hi) {
  let from = 0,
    to = Infinity
  for (const k of ['x', 'y', 'z']) {
    if (Math.abs(d[k]) < 1e-9) {
      if (o[k] < lo[k] || o[k] > hi[k]) return null
      continue
    }
    const a = (lo[k] - o[k]) / d[k],
      b = (hi[k] - o[k]) / d[k]
    from = Math.max(from, Math.min(a, b))
    to = Math.min(to, Math.max(a, b))
  }
  return to > from ? [from, to] : null
}
const spanLow = { x: bridgeX - footHalf, y: water - 5, z: bridgeZ - footLength },
  spanHigh = { x: bridgeX + footHalf, y: 18.6, z: bridgeZ + footLength }
function meetSpan(o, d) {
  const range = through(o, d, spanLow, spanHigh)
  if (!range) return null
  const [a, b] = range,
    n = Math.max(12, Math.min(160, Math.ceil((b - a) / 0.55)))
  const solid = p => stoneDepth(p.x, p.y, p.z) > 0
  let last = a
  for (let i = 0; i <= n; i++) {
    const s = a + ((b - a) * (i + 0.02)) / (n + 0.04)
    if (solid(at(o, d, s))) return i ? refine(o, d, last, s, solid) : s
    last = s
  }
  return null
}

// How far the stone has opened at a point, from the values the shader of the
// bridge draws with. Reading them beats repeating the easing here: the answer
// is the frame on the screen. The opening counts a little wider, as nobody
// aims at the last stone beside the kitten.
const eye = new Vector3()
function stoneOpen(w, p) {
  const u = w.renderer.properties.get(w.land.bridgeMesh.deck.material)?.uniforms
  if (!u?.cutParams) return 0
  const cut = u.cutParams.value,
    c = u.cutAt.value
  if (!(cut.y > 0.02)) return 0
  const m = w.camera.projectionMatrix.elements
  eye.set(p.x, p.y, p.z).applyMatrix4(w.camera.matrixWorldInverse)
  const f = Math.max(0.001, (eye.z * m[11] + m[15]) * cut.x)
  const d = Math.hypot((eye.x / f - c.x) * 0.97, (eye.y / f - c.y) * 0.87) / (c.w * 1.32)
  return (1 - smooth(1, 1.3, d)) * smooth(0.2, 1.6, eye.z - c.z) * smooth(0.05, 0.4, cut.y)
}
// On the outline of the kitten, seen from above, even where the deck covers it.
export function overCat(w, x, y) {
  const c = w.cat.display.centre
  const p = screenOf(w, c.x, c.y, c.z),
    top = screenOf(w, c.x, c.y + 1, c.z)
  return Math.hypot(x - p.x, y - p.y) < 1.15 * Math.hypot(top.x - p.x, top.y - p.y)
}
const flat = new Vector3()
// Page pixels of a point in rig units. `behind` is set past the lens.
export function screenOf(w, x, y, z) {
  const r = w.renderer.domElement.getBoundingClientRect()
  flat.set(x * K, y * K, z * K).applyMatrix4(w.camera.matrixWorldInverse)
  const m = w.camera.projectionMatrix.elements,
    behind = flat.z * m[11] + m[15] <= 0.01
  flat.applyMatrix4(w.camera.projectionMatrix)
  return {
    x: r.left + ((flat.x + 1) * r.width) / 2,
    y: r.top + ((1 - flat.y) * r.height) / 2,
    depth: flat.z,
    behind
  }
}

// Rooms are boxes under their roof. A click on a wall or on the tiles means
// the foot of the wall on this side, and never the floor behind it.
function meetRooms(w, o, d) {
  let best = null
  for (const { mesh, volumes } of w.town?.walls ?? []) {
    if (!mesh.visible || mesh.material.opacity < 0.6) continue
    const [room, upper] = volumes
    const hi = { x: room.max.x, y: upper?.max.y ?? room.max.y, z: room.max.z }
    const range = through(o, d, room.min, hi)
    if (!range || range[0] <= 0 || (best && range[0] >= best.s)) continue
    best = { s: range[0], box: [room.min, hi] }
  }
  if (!best) return null
  // A wall that thins out in front of the kitten is no wall for the moment.
  const p = at(o, d, best.s),
    entry = w.nearby?.list.find(e => e.way.z > 0 && w.town.walls.some(r => r.mesh === e.mesh))
  if (entry) {
    const c = w.cat.display.centre
    const a = screenOf(w, c.x, c.y, c.z),
      t = screenOf(w, c.x, c.y + 1, c.z),
      q = screenOf(w, p.x / K, p.y / K, p.z / K)
    if (q.depth < a.depth && Math.hypot(q.x - a.x, q.y - a.y) < 2.1 * Math.hypot(t.x - a.x, t.y - a.y))
      return null
  }
  // Back along the view until outside.
  const n = Math.hypot(d.x, d.z) || 1,
    q = { ...p }
  const [lo, hi] = best.box
  for (let i = 0; i < 90; i++) {
    if (q.x < lo.x - 1.1 || q.x > hi.x + 1.1 || q.z < lo.z - 1.1 || q.z > hi.z + 1.1) break
    q.x -= (d.x / n) * 0.8
    q.z -= (d.z / n) * 0.8
  }
  return { s: best.s, x: q.x, y: base(q.x, q.z), z: q.z, on: '墙边' }
}

function foot(p) {
  // A face of the masonry. Near the top the deck is meant, further down the
  // ground or the water in front of that face.
  const side = Math.sign(p.x - bridgeX) || 1
  if (p.y > curbAt(p.z) - 2.4) {
    // The masonry reaches a little past the last tread at either end.
    const x = bridgeX + side * walkHalf,
      z = Math.max(bridgeZ - length + 0.1, Math.min(bridgeZ + length - 0.1, p.z))
    return { x, y: deckHeight(x, z), z, on: '桥上' }
  }
  if (Math.abs(p.z - bridgeZ) > length) return { x: p.x, y: base(p.x, p.z), z: p.z, on: '地上' }
  const x = bridgeX + side * (footHalf + 1.5)
  return { x, y: base(x, p.z), z: p.z, on: '桥边' }
}

// Returns {x,y,z,on} in rig units or null off the island. `past` tells that the
// pixel missed the rim and the point on it stands in. `hold` is the last
// answer of the same drag. At the rim of an opening it decides between two
// floors, or the ring would jump up and down between them.
export function pickGround(w, px, py, hold = null) {
  const { origin: o, direction: d } = w.rayAt(px, py).ray
  const list = []
  const span = meetSpan(o, d)
  if (span != null) {
    const p = at(o, d, span),
      top = stoneTop(p.x, p.z)
    const deck = p.y > top - 0.5 && Math.abs(p.x - bridgeX) < bridgeHalf - 0.6
    let open = stoneOpen(w, p)
    if (w.cat.display.centre.y * K < 3.6 && overCat(w, px, py)) {
      const c = w.cat.display.centre
      if (Math.abs(c.x * K - bridgeX) < bridgeHalf + 2 && Math.abs(c.z * K - bridgeZ) < 24) open = 1
    }
    const limit = hold && hold.on !== '桥上' && hold.through ? 0.3 : 0.5
    const spot = deck
      ? {
          x: Math.max(bridgeX - walkHalf, Math.min(bridgeX + walkHalf, p.x)),
          y: deckHeight(p.x, p.z),
          z: p.z,
          on: '桥上'
        }
      : foot(p)
    list.push({ s: span, open: open >= limit, ...spot })
  }
  const room = meetRooms(w, o, d)
  if (room) list.push(room)
  const s = meetGround(o, d)
  if (s != null) {
    const p = at(o, d, s)
    // Seen through an opened pier the ray ends inside its footing. The ground
    // that is meant lies next to it, on the side where the kitten stands.
    if (stoneDepth(p.x, p.y + 0.4, p.z) > 0) {
      const side = Math.sign(w.cat.display.centre.x * K - bridgeX) || 1
      p.x = bridgeX + side * (footHalf + 1.5)
    }
    const wet = earth(p.x, p.z) < water && base(p.x, p.z) <= water
    list.push({ s, x: p.x, y: base(p.x, p.z), z: p.z, on: wet ? '水面' : '地上' })
  }
  list.sort((a, b) => a.s - b.s)
  let hit = list.find(h => !h.open)
  if (!hit) return null
  let { x, y, z, on } = hit
  const seen = list.some(h => h.open && h.s < hit.s)
  // The bowl of the island ends in a rim. A near miss lands on its edge.
  const [u, v] = bounded(x, z),
    past = Math.hypot(u - x, v - z) > 0.01
  if (past) {
    if (Math.hypot(u - x, v - z) > 20) return null
    x = u
    z = v
    y = base(u, v)
  }
  return { x: x / K, y: y / K, z: z / K, on, through: seen, past }
}
// Nobody has to hit the ground exactly. From the sky or from past the rim the
// point slides towards the kitten until there is something to stand on.
export function pickNear(w, px, py, hold = null) {
  const direct = pickGround(w, px, py, hold)
  if (direct) return direct
  const c = w.cat.display.centre,
    p = screenOf(w, c.x, c.y - 0.6, c.z)
  if (p.behind) return null
  for (let i = 1; i <= 14; i++) {
    const t = i / 14
    const hit = pickGround(w, px + (p.x - px) * t, py + (p.y - py) * t, hold)
    if (hit) return hit
  }
  return null
}
