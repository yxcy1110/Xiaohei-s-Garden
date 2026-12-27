// Two round openings in the ground, solid black and nothing else. A disc
// follows the soil, so it reads as a circle lying in perspective from any
// side. The kitten drops through one and springs out of the other.
import * as T from '#three/three.module.js'
import { K } from '#game/world/terrain/units.mjs'
import { smooth, clamp, height } from '#game/world/terrain/terrain.mjs'
import { courtY, quayLine } from '#game/world/terrain/valley.mjs'

const turn = 2 * Math.PI
export const gateRadius = 1.5
// The foliage marker points just above the soil, in rig units.
export const gateFocus = 0.46
// Black sits a little above the soil to cover the stubble of the lawn.
const lift = 0.07
const below = 2.73

// Reference frames of the crossing. The body changes place at frame 14,
// while it is entirely out of sight.
export function gateOpening(side, t) {
  return side ? smooth(8, 13.5, t) * smooth(32.4, 27, t) : smooth(0.4, 5.4, t) * smooth(21.5, 15.5, t)
}
// Height of the paws over the ground: a small hop, a fall with constant
// acceleration, and the same in reverse with a landing at frame 25.
export function gateDrop(t) {
  if (t <= 5 || t >= 25) return 0
  const u = t - 5,
    v = 25 - t
  const y = t < 14 ? 0.225 * u - 0.0703 * u * u : 0.265 * v - 0.05 * v * v
  return Math.max(-below, y)
}
// The paws rest on the disc itself while it is open underneath them.
function rest(t) {
  return lift * (t < 14 ? smooth(1, 4, t) : smooth(31.5, 27, t))
}
// A walk or a grab during these frames would pull the body out of the
// ground. Callers may hold such input back until the kitten has landed.
export const gateBusy = a => a?.id === '穿梭' && a.frame > 4.5 && a.frame < 25

const rings = 9,
  sides = 72
// A radial strip crossing the paved quay would paint its vertical wall.
// Stop the ink at that waterline. Leave steps, bridge and
// jumping stones alone: they need the full circle on both sides.
function quayRim(p, u, v, i) {
  const onQuay = t => {
    const r = (gateRadius * t) / rings
    return (p.z + v * r) * K < quayLine((p.x + u * r) * K)
  }
  let lo = i - 1,
    hi = i
  if (!onQuay(lo) || onQuay(hi)) return gateRadius
  for (let n = 0; n < 8; n++) {
    const t = (lo + hi) / 2
    if (onQuay(t)) lo = t
    else hi = t
  }
  return (gateRadius * lo) / rings
}
const direction = (dx, dz) => ((Math.atan2(dx, dz) / turn + 1) * sides) % sides
function disc() {
  const n = 1 + rings * sides
  const at = new Float32Array(3 * n),
    index = []
  for (let j = 0; j < sides; j++) {
    const k = (j + 1) % sides
    index.push(0, 1 + j, 1 + k)
    for (let i = 1; i < rings; i++) {
      const a = 1 + (i - 1) * sides,
        b = a + sides
      index.push(a + j, b + j, b + k, a + j, b + k, a + k)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.BufferAttribute(at, 3).setUsage(T.DynamicDrawUsage))
  geo.setIndex(index)
  return geo
}
const vertexShader = `
void main(){
 vec4 eye=modelViewMatrix*vec4(position,1.);
 // Move along the line of sight only. The outline stays where it is, and
 // the last cut blades of grass do not prick through the black.
 eye.xyz*=1.-${(0.1 * K).toFixed(3)}/max(1.,length(eye.xyz));
 gl_Position=projectionMatrix*eye;
}`
// A tag in the intermediate buffer only. In RGBA16F the next value above
// opaque leaves the neighbouring brush samples unchanged. RGBA8 has to
// use the neighbouring value below opaque. Both display at full alpha.
export const gateAlpha = floating => (floating ? 1 + 1 / 1024 : 254 / 255)
const fragmentShader = `
uniform float inkAlpha;
void main(){gl_FragColor=vec4(vec3(-.5),inkAlpha);}`

function opening(parent, material) {
  const mesh = new T.Mesh(disc(), material)
  mesh.name = '墨洞'
  mesh.frustumCulled = false
  mesh.visible = false
  parent.add(mesh)
  const at = mesh.geometry.attributes.position
  // Heights along each ray at the full radius, sampled once per place.
  const soil = new Float32Array((rings + 1) * sides)
  const rim = new Float32Array(sides)
  const hole = { mesh, x: NaN, y: NaN, z: NaN, level: 0, open: 0, clipped: false }
  hole.place = p => {
    if (p.x === hole.x && p.z === hole.z && p.y === hole.y) return
    hole.x = p.x
    hole.y = p.y
    hole.z = p.z
    const mid = (hole.level = height(p.x, p.z, p.y))
    hole.clipped = false
    for (let j = 0; j < sides; j++) {
      const u = Math.sin((turn * j) / sides),
        v = Math.cos((turn * j) / sides)
      rim[j] = gateRadius
      let last = mid
      for (let i = 0; i <= rings; i++) {
        const r = (gateRadius * i) / rings
        const y = height(p.x + u * r, p.z + v * r, mid)
        // Use the last supported height for both ink and the hidden
        // skin. Neither should extend down the face of the quay.
        if (mid === courtY / K && last === mid && last - y > gateRadius / rings) {
          rim[j] = quayRim(p, u, v, i)
          if (rim[j] < gateRadius) {
            hole.clipped = true
            for (; i <= rings; i++) soil[i * sides + j] = 0
            break
          }
        }
        soil[i * sides + j] = clamp(y - mid, -0.42, 0.42)
        last = y
      }
    }
  }
  hole.radius = way => {
    const j = Math.floor(way),
      g = way - j
    return rim[j] * (1 - g) + rim[(j + 1) % sides] * g
  }
  // Soil under a point of the opening, relative to its centre.
  hole.ground = (dx, dz, way = direction(dx, dz)) => {
    const ray = Math.min(rings - 0.001, (Math.hypot(dx, dz) * rings) / gateRadius),
      a = Math.floor(ray),
      f = ray - a
    const j = Math.floor(way) % sides,
      k = (j + 1) % sides,
      g = way - Math.floor(way)
    const near = soil[a * sides + j] * (1 - g) + soil[a * sides + k] * g,
      far = soil[(a + 1) * sides + j] * (1 - g) + soil[(a + 1) * sides + k] * g
    return near * (1 - f) + far * f
  }
  hole.show = open => {
    hole.open = open
    mesh.visible = open > 0.004
    if (!mesh.visible) return
    mesh.position.set(hole.x, hole.level + lift, hole.z)
    at.setXYZ(0, 0, soil[0], 0)
    for (let i = 1; i <= rings; i++) {
      const ray = open * i,
        a = Math.min(rings - 1, Math.floor(ray)),
        f = ray - a,
        r = (gateRadius * ray) / rings
      for (let j = 0; j < sides; j++) {
        const radius = Math.min(r, rim[j])
        const h = soil[a * sides + j] * (1 - f) + soil[(a + 1) * sides + j] * f
        at.setXYZ(
          1 + (i - 1) * sides + j,
          radius * Math.sin((turn * j) / sides),
          h,
          radius * Math.cos((turn * j) / sides)
        )
      }
    }
    at.needsUpdate = true
  }
  return hole
}

// The displayed skin only. What is under the disc is laid flat just below
// the soil, so nothing hangs out of a slope, a bank or the bridge, and it
// casts no shadow either. Near the surface the outline is drawn in, and no
// part of the body crosses the ground beside the opening.
const under = 0.26
function swallow(cat, hole, depth) {
  const { mesh, pos } = cat
  const m = mesh.matrixWorld.elements,
    scale = m[0] * m[0] + m[1] * m[1] + m[2] * m[2]
  const wide = gateRadius * 0.93 * hole.open,
    grip = smooth(0, 0.16, depth)
  for (let i = 0; i < pos.length; i += 3) {
    const a = pos[i],
      b = pos[i + 1],
      c = pos[i + 2]
    // Actor units from the centre of the opening.
    const y = (m[1] * a + m[5] * b + m[9] * c + m[13]) / K - hole.level
    if (y > 1.6) continue
    const x = (m[0] * a + m[4] * b + m[8] * c + m[12]) / K - hole.x,
      z = (m[2] * a + m[6] * b + m[10] * c + m[14]) / K - hole.z
    const r = Math.hypot(x, z),
      way = direction(x, z),
      h = y - hole.ground(x, z, way)
    let room = wide + 1.1 * Math.max(0, h)
    // Contain the hidden part inside the shortened edge. Release this
    // extra constraint over one skin depth so the face keeps its shape.
    if (hole.clipped && h < lift + under)
      room = Math.min(room, 0.93 * hole.radius(way) + (gateRadius / under) * Math.max(0, h - lift))
    const pull = r > room ? grip * (room / r - 1) : 0
    const u = K * x * pull,
      w = K * z * pull,
      v = K * Math.max(0, hole.ground(x * (1 + pull), z * (1 + pull)) - under - y)
    if (!v && !pull) continue
    pos[i] = a + (m[0] * u + m[1] * v + m[2] * w) / scale
    pos[i + 1] = b + (m[4] * u + m[5] * v + m[6] * w) / scale
    pos[i + 2] = c + (m[8] * u + m[9] * v + m[10] * w) / scale
  }
  mesh.geometry.attributes.position.needsUpdate = true
}

export function gates(parent, cat, markers) {
  const ink = new T.ShaderMaterial({
    uniforms: { inkAlpha: { value: 1 } },
    vertexShader,
    fragmentShader,
    side: T.DoubleSide,
    toneMapped: false,
    blending: T.NoBlending
  })
  ink.onBeforeCompile = (shader, renderer) => {
    shader.uniforms.inkAlpha.value = gateAlpha(renderer.extensions.has('EXT_color_buffer_float'))
  }
  const ends = [opening(parent, ink), opening(parent, ink)]
  // An interrupted crossing has no task left to read. Remember the last
  // picture and let it run out over a third of a second of game time.
  const seen = { tick: -1, side: 0, drop: 0, open: [0, 0] }
  const linger = 40
  return (a, st) => {
    const live = a?.id === '穿梭' && a.frame > 0 && a.frame < 34
    let drop = 0,
      side = 0,
      stand = 0
    if (live) {
      const t = a.frame
      side = +(t >= 14)
      drop = gateDrop(t)
      stand = rest(t)
      for (let i = 0; i < 2; i++) {
        ends[i].place(i ? a.target : a.home)
        ends[i].show((seen.open[i] = gateOpening(i, t)))
      }
      seen.tick = st.tick
      seen.side = side
      seen.drop = drop + stand
    } else {
      const age = st.tick - seen.tick
      const hole = ends[seen.side]
      const near = Math.abs(st.x - hole.x) + Math.abs(st.z - hole.z) < 2.6
      if (seen.tick < 0 || age < 0 || age >= linger || !near) seen.tick = -1
      if (seen.tick < 0) {
        if (ends[0].open || ends[1].open) for (const e of ends) e.show(0)
      } else {
        side = seen.side
        drop = seen.drop * smooth(22, 0, age)
        for (let i = 0; i < 2; i++)
          ends[i].show(seen.open[i] * (i === side ? smooth(linger, 20, age) : smooth(18, 0, age)))
      }
    }
    for (let i = 0; i < 2; i++) {
      const { x, z, level, open, mesh } = ends[i]
      if (mesh.visible) markers[i].set(K * x, K * (level + gateFocus), K * z, open)
      else markers[i].w = 0
    }
    if (!drop && !stand) return
    cat.group.position.y += drop + stand
    cat.group.updateMatrixWorld(true)
    if (drop < 0) swallow(cat, ends[side], -drop)
  }
}
