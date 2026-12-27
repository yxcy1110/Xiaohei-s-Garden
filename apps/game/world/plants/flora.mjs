// Wild flowers and undergrowth, planted in natural drifts.
//
//  const flora=blooms(scene,[{x,z,kind:kinds.meadow,scale:1,radius:3,count:24,seed:7}])
//  flora.update(seconds,weather,{x,y,z})
//
// Instances are re-sorted by species and level whenever the camera moves.
// The bed is a T.LOD-like node, so three hands it the camera during its own
// scene traversal: lists are always right for the frame being drawn.
import * as T from '#three/three.module.js'
import { mobile } from '#game/mobile.mjs'
import { earth, paths, blocks, water, radial, stones } from '#game/world/terrain/land.mjs'
import { paving, kitchen } from '#game/world/terrain/valley.mjs'
import { K } from '#game/world/terrain/units.mjs'
import { gateRadius, gateFocus } from '#game/life/gate.mjs'
import { dice, mix, smooth, sat, tau, materials } from './flora-kit.mjs'
import { species, model } from './flora-species.mjs'
export const kinds = {
  daisy: 0,
  aster: 1,
  salvia: 2,
  buttercup: 3,
  bellflower: 4,
  poppy: 5,
  broadleaf: 6,
  fern: 7,
  dandelion: 8,
  lace: 9,
  meadow: 10,
  woodland: 11,
  edge: 12
}
// Shares of each species in a mixed patch, by the numbers above.
const mixes = {
  10: [
    [0, 0.46],
    [3, 0.12],
    [1, 0.13],
    [2, 0.07],
    [8, 0.07],
    [4, 0.05],
    [9, 0.05],
    [5, 0.025],
    [6, 0.025]
  ],
  11: [
    [7, 0.3],
    [6, 0.3],
    [4, 0.16],
    [0, 0.16],
    [9, 0.08]
  ],
  12: [
    [0, 0.34],
    [6, 0.2],
    [1, 0.14],
    [4, 0.1],
    [7, 0.09],
    [2, 0.07],
    [3, 0.06]
  ]
}
// When each species is in flower besides summer: 1 spring, 2 autumn.
// Daisies last, asters and lace wait, dandelions and poppies go early.
const flowering = [3, 2, 0, 1, 1, 1, 3, 3, 1, 2]
const stride = 16
const draw = (list, u) => {
  for (const [k, w] of list) {
    u -= w
    if (u <= 0) return k
  }
  return list[0][0]
}
export function usable(x, z, reach = 0) {
  if (radial(x, z) > 0.989 || paving(x, z) > 0.1 || kitchen(x, z) < 1.03) return false
  if (paths(x, z) < 1.1 + reach * 0.45 || blocks(x, z) !== -Infinity) return false
  if (earth(x, z) < water + 0.04) return false
  for (const [a, b, r] of stones)
    if ((x - a) ** 2 + (z - b) ** 2 < (r + 0.247 + 0.55 * reach) ** 2) return false
  return true
}
// Plants stand in small same-species drifts inside each patch. Everything
// depends on the patch seed only, so adding patches never moves old ones
// except where two patches would overlap.
export function plant(patches) {
  const unit = Math.max(K, ...patches.map(p => (p.scale || 1) * 1.03)),
    rows = [],
    beds = [],
    cells = new Map()
  const cell = (x, z) => Math.floor(x / unit) * 4096 + Math.floor(z / unit)
  const crowded = (x, z, gap) => {
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (const o of cells.get(cell(x + i * unit, z + j * unit)) || []) {
          const g = (gap + o[2]) * 0.5
          if ((x - o[0]) ** 2 + (z - o[1]) ** 2 < g * g) return true
        }
    return false
  }
  patches.forEach((p, index) => {
    const { x, z, kind = 10, scale = 1, radius = 2.5, count = 16, seed = index * 31 + 7 } = p,
      from = rows.length
    const recipe = mixes[kind] || (species[kind] ? [[kind, 1]] : null)
    if (!recipe) throw Error('flora: 未知 kind ' + kind)
    let left = Math.round(count)
    // Each drift owns its dice: a path moved through one leaves the rest alone.
    for (let drift = 0, most = left * 4 + 12; left > 0 && drift < most; drift++) {
      const r = dice(seed * 7919 + drift * 31),
        k = draw(recipe, r()),
        s = species[k],
        a = r() * tau,
        d = Math.sqrt(r()) * radius * 0.86
      const cx = x + Math.sin(a) * d,
        cz = z + Math.cos(a) * d,
        wide = s.gap * scale
      const n = Math.min(
        left,
        (recipe.length > 1 && s.gap > 0.6) || r() < 0.28 ? 1 : 2 + ((r() * (recipe.length > 1 ? 4 : 6)) | 0)
      )
      const tone = r(),
        leafTone = r()
      for (let i = 0, go = n * 3; i < n && go > 0; go--) {
        const e = i ? wide * (0.75 + Math.sqrt(i) * 0.85) * (0.75 + 0.9 * r()) : 0,
          b = r() * tau
        const px = cx + Math.sin(b) * e,
          pz = cz + Math.cos(b) * e,
          far = Math.hypot(px - x, pz - z) / radius
        const roll = [r(), r(), r(), r(), r(), r()]
        if (far > 1 || roll[5] > 1.12 - smooth(0.72, 1, far) * 0.7) {
          if (!i) break
          continue
        }
        if (crowded(px, pz, wide) || !usable(px, pz, s.reach * scale)) {
          if (!i) break
          continue
        }
        const y = earth(px, pz),
          q = 0.22,
          gx = (earth(px + q, pz) - earth(px - q, pz)) / (2 * q),
          gz = (earth(px, pz + q) - earth(px, pz - q)) / (2 * q)
        const steep = Math.hypot(gx, gz)
        if (steep > 1.35) {
          if (!i) break
          continue
        }
        const c = s.dyes,
          f = sat(tone + (roll[2] - 0.5) * 0.5) * (c.length - 1),
          j = Math.min(c.length - 2, Math.floor(f)),
          dye = c[j].map((v, m) => mix(v, c[j + 1][m], f - j) * (0.95 + 0.1 * roll[3]))
        rows.push({
          k,
          v: Math.floor(roll[4] * s.variants),
          x: px,
          y,
          z: pz,
          s: scale * (0.82 + 0.36 * roll[0]) * (1 - 0.14 * smooth(0.55, 1, far)),
          yaw: roll[1] * tau,
          phase: roll[2] * tau + px * 0.7 + pz * 0.4,
          dye,
          leaf: sat(leafTone * 0.7 + roll[3] * 0.3),
          gx,
          gz,
          flex: s.flex * (0.9 + 0.2 * roll[4])
        })
        const id = cell(px, pz)
        if (!cells.has(id)) cells.set(id, [])
        cells.get(id).push([px, pz, wide])
        i++
        left--
      }
    }
    if (rows.length > from) {
      const own = rows.slice(from),
        low = Math.min(...own.map(o => o.y)),
        high = Math.max(...own.map(o => o.y))
      const c = new T.Vector3(x, (low + high) / 2 + 0.6 * scale, z)
      beds.push({
        center: c,
        r: Math.max(...own.map(o => Math.hypot(o.x - c.x, o.y - c.y, o.z - c.z))) + 1.45 * scale,
        from,
        to: rows.length
      })
    }
  })
  return { rows, beds }
}

class Bed extends T.Object3D {
  constructor(sort) {
    super()
    this.isLOD = true
    this.autoUpdate = true
    this.update = sort
    this.name = '野花与林下'
  }
  raycast() {}
}
// opts: levels [near,middle,far] in units at a 41 degree lens, shadows,
// glsl/uniforms/gust/light to share another module's wind and cloud code.
export function blooms(parent, patches, opts = {}) {
  const { rows, beds } = plant(patches),
    unit = opts.unit || 1,
    levels = opts.levels || [mobile ? 8 : 11.5, 26, 110]
  const uniforms = {
    fWind: { value: new T.Vector4(0.92, 0.39, 0.6, 0) },
    fAir: { value: new T.Vector4() },
    fAge: { value: new T.Vector4() },
    fYear: { value: new T.Vector4() }, // wet, lying snow, spring, winter
    // A cat well above the plants parts nothing; away is therefore high up.
    fCat: { value: new T.Vector4(0, 999, 0, 1.27 * unit) },
    fLag: { value: new T.Vector4(0, 999, 0, 1.17 * unit) },
    fFace: { value: new T.Vector2(-0.77, 0.64).multiplyScalar(opts.sunward ?? 0.3) }
  }
  const { look, depth } = materials(uniforms, opts),
    data = new Float32Array(rows.length * stride),
    slot = [],
    reach = new Float32Array(rows.length)
  const lists = [],
    meshes = [],
    found = new Map()
  const bed = new Bed(sort)
  rows.forEach((o, i) => {
    data.set(
      [
        o.x,
        o.y,
        o.z,
        o.s,
        Math.cos(o.yaw),
        Math.sin(o.yaw),
        o.phase % (tau * 50),
        0,
        ...o.dye,
        o.leaf,
        o.gx,
        o.gz,
        o.flex,
        flowering[o.k] ?? 3
      ],
      i * stride
    )
    // Every plant swaps level at its own distance, so no ring sweeps the lawn.
    reach[i] = 0.88 + 0.24 * ((i * 0.61803) % 1)
    slot.push(
      [0, 1, 2].map(lod => {
        const v = lod === 2 ? 0 : o.v,
          id = o.k + '/' + v + '/' + lod
        if (!found.has(id)) {
          found.set(id, lists.length)
          lists.push({ k: o.k, v, lod, most: 0, n: 0 })
        }
        const at = found.get(id)
        lists[at].most++
        return at
      })
    )
  })
  function shape(e) {
    const b = model(e.k, e.v, e.lod),
      g = b.geometry()
    e.triangles = b.triangles
    e.buffer = new T.InstancedInterleavedBuffer(new Float32Array(e.most * stride), stride, 1).setUsage(
      T.DynamicDrawUsage
    )
    ;['seat', 'turn', 'dye', 'lie'].forEach((k, i) =>
      g.setAttribute(k, new T.InterleavedBufferAttribute(e.buffer, 4, i * 4))
    )
    return g
  }
  for (const e of lists) {
    // The close models are four fifths of all the corners, and a walk sees few
    // of them. A phone makes each when the first plant of its kind comes near.
    const late = mobile && e.lod === 0
    const mesh = (e.mesh = new T.Mesh(late ? new T.InstancedBufferGeometry() : shape(e), look))
    mesh.customDepthMaterial = depth
    mesh.frustumCulled = false
    mesh.matrixAutoUpdate = false
    mesh.visible = false
    mesh.receiveShadow = true
    mesh.castShadow = opts.shadows !== false && e.lod < 2
    mesh.raycast = () => {}
    mesh.name = species[e.k].name + [' 近', ' 中', ' 远'][e.lod]
    meshes.push(mesh)
    bed.add(mesh)
  }
  const view = new T.Matrix4(),
    last = new Float64Array(32),
    frustum = new T.Frustum(),
    ball = new T.Sphere(),
    eye = new T.Vector3()
  const stats = { plants: rows.length, triangles: 0, shown: 0, near: 0, middle: 0, far: 0 }
  const gates = opts.uniforms?.gateAt?.value
  let ready = false,
    wasOpen = false,
    mirrored = false,
    waiting = false
  function sort(camera) {
    const a = camera.matrixWorld.elements,
      b = camera.projectionMatrix.elements
    if (mobile) {
      // Only the likeness in the pond stands on its head. On a phone it does
      // without the small flowers: no second sorting and no second upload of
      // the same lists within one frame, and none at all while the lens rests.
      const under = a[5] < 0
      if (under !== mirrored) for (const e of lists) e.mesh.visible = !under && e.n > 0
      mirrored = under
      if (under) return
    }
    let same = ready && !waiting
    for (let i = 0; i < 16; i++) {
      if (last[i] !== a[i] || last[i + 16] !== b[i]) same = false
      last[i] = a[i]
      last[i + 16] = b[i]
    }
    const open = gates && gates[0].w + gates[1].w > 0
    if (same && !open && !wasOpen) return
    wasOpen = open
    ready = true
    frustum.setFromProjectionMatrix(
      view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
      camera.coordinateSystem
    )
    eye.setFromMatrixPosition(camera.matrixWorld)
    // A blended perspective/parallel projection uses clip W for the
    // projected lens scale. Its object type is perspective in both cases.
    const zoom = 2.6746 / b[5] / unit
    for (const e of lists) e.n = 0
    // One new model a frame; until then a plant stands in its middle one.
    let spare = 1
    waiting = false
    for (const p of beds) {
      ball.center.copy(p.center)
      ball.radius = p.r
      if (!frustum.intersectsSphere(ball)) continue
      for (let i = p.from; i < p.to; i++) {
        const o = i * stride,
          dx = data[o] - eye.x,
          dy = data[o + 1] + 0.5 * unit - eye.y,
          dz = data[o + 2] - eye.z
        const vz = dx * a[8] + dy * a[9] + dz * a[10],
          real = Math.hypot(dx, dy, dz) / unit
        const d = (Math.max(0.01, b[11] * vz + b[15]) * zoom) / reach[i],
          lod = d < levels[0] ? 0 : d < levels[1] ? 1 : 2
        // Shrink into the grass at the far limit and right in front of the lens.
        let size = (1 - smooth(levels[2] * 0.84, levels[2], d)) * smooth(0.55, 1.5, real)
        // Fold only plants whose roots are in the opening on this level.
        // The same instance data feeds the shadow and the reflected image.
        if (open)
          for (const g of gates) {
            if (!g.w || Math.abs((data[o + 1] - g.y) / unit + gateFocus) > 0.75) continue
            const edge = Math.hypot(data[o] - g.x, data[o + 2] - g.z) / unit - gateRadius * g.w
            size *= smooth(-0.2, 0, edge)
          }
        if (size < 0.03) continue
        let e = lists[slot[i][lod]]
        if (!e.buffer) {
          if (spare-- > 0) e.mesh.geometry = shape(e)
          else {
            waiting = true
            e = lists[slot[i][1]]
          }
        }
        const to = e.n++ * stride,
          out = e.buffer.array
        for (let j = 0; j < stride; j++) out[to + j] = data[o + j]
        out[to + 3] *= size
      }
    }
    stats.triangles = stats.shown = stats.near = stats.middle = stats.far = 0
    for (const e of lists) {
      e.mesh.visible = e.n > 0
      e.mesh.geometry.instanceCount = e.n
      if (!e.n) continue
      e.buffer.clearUpdateRanges()
      e.buffer.addUpdateRange(0, e.n * stride)
      e.buffer.needsUpdate = true
      stats.triangles += e.triangles * e.n
      stats.shown += e.n
      stats[['near', 'middle', 'far'][e.lod]] += e.n
    }
  }
  let before = null,
    run = 0,
    dx = 0,
    dz = 0
  function update(time = 0, env = {}, cat = null) {
    const dt = before === null ? 0 : time - before,
      jump = before === null || dt < 0 || dt > 0.5
    before = time
    let x = env.windX ?? 0.92,
      z = env.windZ ?? 0.39
    const wind = Math.min(2.2, Math.max(0, env.wind ?? 0.6)),
      l = Math.hypot(x, z) || 1
    x /= l
    z /= l
    // Standalone clocks only for callers without weather.mjs drift values.
    if (!jump) {
      run += dt * wind
      dx += dt * x * wind
      dz += dt * z * wind
    }
    uniforms.fWind.value.set(x, z, wind, env.run ?? run)
    uniforms.fAir.value.set(env.driftX ?? dx, env.driftZ ?? dz, time, 0)
    uniforms.fAge.value.set(sat(env.cover || 0), sat(env.rain || 0), sat(env.snow || 0), sat(env.autumn || 0))
    uniforms.fYear.value.set(
      sat(env.wetness || 0),
      sat(env.snowPack || 0),
      sat(env.spring || 0),
      sat(env.winter || 0)
    )
    const a = uniforms.fCat.value,
      b = uniforms.fLag.value
    if (cat) {
      a.x = cat.x
      a.y = cat.y
      a.z = cat.z
      // Stems right themselves a moment after the cat has gone by.
      const f = opts.footprints || jump || b.y > 900 ? 1 : 1 - Math.exp(-dt * 2.1)
      b.x = mix(b.x, cat.x, f)
      b.y = mix(b.y, cat.y, f)
      b.z = mix(b.z, cat.z, f)
    } else a.y = b.y = 999
  }
  function dispose() {
    bed.removeFromParent()
    for (const m of meshes) m.geometry.dispose()
    look.dispose()
    depth.dispose()
  }
  parent.add(bed)
  return { meshes, update, root: bed, plants: rows, stats, uniforms, material: look, dispose }
}
