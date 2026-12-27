// The lawn of a phone. Same blades, wind, paw prints, gates, snow and paint as
// sward.mjs; only which blades are sent, and in how many pieces, is different.
//
// Every tile numbers its blades once and for all. The first k of them are
// spread evenly over the tile for any k, so a tile that covers little of the
// picture is sent a shorter list and nothing is thrown away in the shader. A
// blade grows from its root as its turn comes near, at a size of its own.
// Fewer blades are broader ones, as on the large lawn.
//
// A blade has five triangles at the kitten's feet, three on the lawn and one
// on the slopes behind. Each cut is bent onto the next before it is dropped.
import * as T from '#three/three.module.js'
import { K } from '#game/world/terrain/units.mjs'
import { clamp, smooth } from '#game/world/terrain/land.mjs'
import { relayGLSL } from '#game/world/lighting/relay.mjs'
import { measure, pointsWithin, view } from '#game/world/trees/grain.mjs'
import { cornerShade } from '#game/world/trees/wash.mjs'
import { growth, layers, outer, patches, sorted, swardZones, tileSide } from './sward-rings.mjs'

// A tile here is a part of a large one, or half of what is sent would stand
// beside the picture, on a path or in the pond.
const cut = 1.5
export const side = tileSide / cut,
  // Blades of one page, the least that is sent at a time; of a full tile; and
  // of one at the feet of the kitten.
  page = 16,
  full = 800 / cut ** 2,
  most = Math.ceil((1.44 * full) / page) * page
// Points (CSS pixels) per drawing unit at which a tile is full, how fast it
// thins out below, and the share that always stands.
const ripe = 28,
  power = 1.25,
  thin = 0.14,
  band = 0.25,
  // Seen flat across the lawn one row hides the next. Half the blades cover
  // the ground there; all of them are needed where one looks down on it.
  // Sines of the angle at which this begins and ends, and the least share.
  flat = [0.12, 0.7, 0.5],
  // The eye rests on the kitten. Around it the lawn is as fine as the large
  // one: up to this many times the blades, from here on fewer, from there none.
  feet = [0.9, 0.5 * K, 5 * K]
// Points where a cut starts to bend and where it is the next one.
export const folds = [
  [20, 16],
  [11, 8],
  [0, 0]
]
// up: sine of the angle at which the lens looks down on the place.
export const share = (points, up = 1, lush = 1) =>
  lush * clamp((points / ripe) ** power * (flat[2] + (1 - flat[2]) * smooth(flat[0], flat[1], up)), thin, 1)
// How many times as dense the lawn is at this distance from the kitten.
export const nearby = (away, detail = 1) =>
  1 + feet[0] * detail * clamp((feet[2] - away) / (feet[2] - feet[1]), 0, 1)
// Pages that hold every blade standing or growing at this size on screen.
export const pagesAt = (points, up = 1, lush = 1, near = 1) =>
  Math.ceil(Math.min(most, full * share(points, up, lush) * near * (1 + band)) / page)
export const cutAt = points => (points > folds[0][1] ? 0 : points > folds[1][1] ? 1 : 2)
// Blades per tile of the layer that covers the whole garden on a desktop. The
// width of a blade follows the density against this one.
const usual = (layers[2].n / cut) ** 2

export const pageUniforms = `attribute vec4 leafPage; // tile, first blade, height of the ground
 attribute vec3 onto; // side and height in the next cut, straight there
 uniform vec3 fold; // points: starts to bend, is bent; share of the budget`
export const pageSite = `float number=leafPage.z+position.z;
  vec2 cell=leafPage.xy*32.+vec2(mod(number,32.),floor(number/32.));
  float a=hash2d(cell+.1621),b=hash2d(cell.yx+vec2(31.44,-81.12));
  // Any first part of this row fills a tile evenly.
  vec2 p=fract(leafPage.xy*vec2(.618034,.381966)+(number+.5)*vec2(.7548777,.5698403));
  p=(leafPage.xy+p+(vec2(a,b)-.5)*.8/sqrt(number+8.))*${side.toFixed(5)};
  float dist=length(p-centre);
  float seen=pointsAt(vec3(p.x,leafPage.w,p.y));
  vec3 ray=cameraPosition-vec3(p.x,leafPage.w,p.y);
  float down=mix(${flat[2].toFixed(2)},1.,smoothstep(${flat[0].toFixed(2)},${flat[1].toFixed(2)},ray.y/length(ray)));
  float part=clamp(pow(seen/${ripe.toFixed(1)},${power.toFixed(2)})*down,${thin.toFixed(2)},1.)*fold.z;
  float near=1.+${feet[0].toFixed(2)}*detail*clamp((${feet[2].toFixed(4)}-dist)/${(feet[2] - feet[1]).toFixed(4)},0.,1.);
  part*=near;
  float grown=clamp((part*${(1 + band).toFixed(2)}-(number+.5)/${full.toFixed(1)})/(${band.toFixed(2)}*part),0.,1.);
  // Thinned out by distance the blades grow broader. Those left out because
  // the rows hide each other are not missed, and the rest stay slender.
  // Around the kitten the lawn gains in cover as well as in fineness.
  float stand=part/(down*sqrt(near))*${((full * (1 + band / 2)) / usual).toFixed(4)};
  float bent=1.-smoothstep(fold.y,fold.x+.001,seen),line=onto.z*bent;
  float side=mix(position.x,onto.x,bent),q=mix(position.y,onto.y,bent);`
// A blade of one triangle is straight between its foot and its tip.
export const bend = `curve=mix(curve,q,line);`
// A blade is a few pixels wide and has more corners than it has colours. All
// of its light is therefore found there, the soft shadows included, and a
// pixel only lays down the result. For the lamps of the night it still notes
// its pigment, its place and the air before it.
const shares = 'varying vec3 lit,dyed,worldAt;varying float fogged;'
export const cornerLight = (glaze, inLight) => `${shares}
 vec3 paint,gloss;float tip,windLit;
 ${cornerShade}${glaze}
 void settle(float shade){
  vec3 c=paint;
  ${inLight}
  lit=c;dyed=lampDye;fogged=lampFog;
 }`
export const flatFragment = `${relayGLSL}
 ${shares}
 void main(){
  lampDye=dyed;lampSpot=worldAt;lampKnown=1.;lampFog=fogged;
  gl_FragColor=vec4(lit,1.);
  #include <colorspace_fragment>
 }`

// One page of blades with `steps` pieces each.
function leaves(steps) {
  const g = new T.InstancedBufferGeometry(),
    position = [],
    onto = [],
    index = [],
    wide = z => (1 - z * z) * (0.91 + 0.12 * Math.sin(z * 3.1))
  for (let b = 0; b < page; b++) {
    const k = position.length / 3
    for (let i = 0; i < steps; i++) {
      const z = i / steps,
        // Three pieces fold their two joints into the one of two pieces, and
        // that one ends up on the straight edge of a single triangle.
        at = i ? 0.5 : 0,
        s = i ? (steps > 2 ? wide(0.5) : wide(0) / 2) : wide(0),
        line = steps === 2 && i ? 1 : 0
      position.push(-wide(z), z, b, wide(z), z, b)
      onto.push(-s, at, line, s, at, line)
      const e = k + i * 2
      index.push(e, e + 1, e + 2)
      if (i < steps - 1) index.push(e + 1, e + 3, e + 2)
    }
    position.push(0, 1, b)
    onto.push(0, 1, 0)
  }
  g.setAttribute('position', new T.Float32BufferAttribute(position, 3))
  g.setAttribute('onto', new T.Float32BufferAttribute(onto, 3))
  g.setIndex(index)
  g.instanceCount = 0
  return g
}

export function pagesOf(parent, u, paint) {
  const tiles = patches(u.terra.value, side),
    ordered = sorted(tiles),
    // All but the first blades stand this close to their tile.
    edge = side * 0.54,
    halfTile = edge * Math.SQRT2
  for (const t of tiles) {
    // The size of a blade is taken where it stands, on this plane. The box is
    // far larger, it also holds the tips in the wind.
    t.ground = t.box.min.y + 0.76
    t.ball = new T.Sphere(new T.Vector3(t.x, t.ground, t.z), halfTile)
  }
  const shared = {
    centre: { value: new T.Vector2() },
    zones: { value: new T.Vector4() },
    reach: { value: new T.Vector2() },
    overview: { value: 0 },
    detail: { value: 1 },
    pixelSize: { value: 0.002 },
    leafView: view
  }
  const matrix = new T.Matrix4(),
    frustum = new T.Frustum(),
    canvas = new T.Vector2(),
    stats = { blocks: tiles.length, triangles: 0, blades: 0, tiles: [0, 0, 0], heightScale: K }
  // At the feet only a handful of tiles is large enough for the finest cut.
  const room = [Math.min(tiles.length, 220), tiles.length, tiles.length],
    levels = layers.map(({ name }, l) => {
      const fold = { value: new T.Vector3(...folds[l], 1) },
        g = leaves(3 - l),
        rows = new T.InstancedBufferAttribute(
          new Float32Array(Math.min((room[l] * most) / page, 6144) * 4),
          4
        )
      rows.setUsage(T.DynamicDrawUsage)
      // The initial upload (including context restoration) sends the whole
      // array. Three clears the ranges by itself only on partial uploads.
      rows.onUpload(() => rows.clearUpdateRanges())
      g.setAttribute('leafPage', rows)
      const mesh = new T.Mesh(
        g,
        paint(
          {
            ...u,
            ...shared,
            fold,
            patchRing: { value: new T.Vector4(0, 0, growth, 0) }
          },
          { side: T.DoubleSide }
        )
      )
      mesh.name = '风吹草甸 · ' + name
      mesh.receiveShadow = true
      mesh.castShadow = false
      mesh.frustumCulled = false
      mesh.userData = { rows, fold, count: 0 }
      mesh.onBeforeRender = renderer => {
        // The rippled likeness in the pond shows the bank, not its blades.
        g.instanceCount = measure(renderer) ? 0 : mesh.userData.count
        shared.pixelSize.value = 2 / Math.max(1, renderer.getDrawingBufferSize(canvas).y)
      }
      parent.add(mesh)
      return mesh
    })
  // Keep the inputs to the page list, not a camera whose matrices change in place.
  const last = { projection: new T.Matrix4(), eye: new T.Matrix4(), at: new T.Vector3(), key: [] },
    count = [0, 0, 0],
    first = [0, 0, 0]
  return {
    levels,
    stats,
    update(p, cam, quality = 1, lens = null) {
      const dx = cam.position.x - p.x,
        dz = cam.position.z - p.z,
        offset = Math.min(0.137, (1.6 * K) / Math.max(Math.hypot(dx, dz), 0.1)),
        f = shared.centre.value.set(p.x + dx * offset, p.z + dz * offset)
      const m = cam.matrixWorldInverse.elements,
        M = cam.projectionMatrix.elements,
        z = p.x * m[2] + p.y * m[6] + p.z * m[10] + m[14],
        apparent = ((M[11] * (lens == null ? z : -lens) + M[15]) * 2.6746) / M[5] / K,
        budget = u.renderBudget.value.x,
        zones = swardZones(apparent, quality, budget)
      shared.zones.value.set(...zones.near, ...zones.mid)
      shared.overview.value = zones.overview
      shared.detail.value = zones.detail
      shared.reach.value.set(...zones.whole)
      const lush = clamp(budget, 0.6, 1),
        limit = outer(zones.whole) + halfTile,
        order = ordered(-m[2], -m[10]),
        key = [f.x, f.y, lush, zones.detail, limit, view.value, order, cam.coordinateSystem]
      if (
        key.every((v, i) => last.key[i] === v) &&
        last.at.equals(cam.position) &&
        last.eye.equals(cam.matrixWorldInverse) &&
        last.projection.equals(cam.projectionMatrix)
      ) {
        // The reflection can leave instanceCount at zero.
        for (const mesh of levels) {
          mesh.visible = mesh.userData.count > 0
          mesh.geometry.instanceCount = mesh.userData.count
        }
        return
      }
      last.key = key
      last.at.copy(cam.position)
      last.eye.copy(cam.matrixWorldInverse)
      last.projection.copy(cam.projectionMatrix)
      frustum.setFromProjectionMatrix(
        matrix.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse),
        cam.coordinateSystem
      )
      count.fill(0)
      first.fill(Infinity)
      const sparse = pagesAt(0, 1, lush)
      stats.tiles.fill(0)
      for (const t of order) {
        if (!frustum.intersectsBox(t.box)) continue
        const x = Math.abs(t.x - f.x),
          z = Math.abs(t.z - f.y)
        const span = Math.max(x, z)
        if (span > limit * 0.5 && Math.hypot(x, z) > limit) continue
        const points = pointsWithin(cam, t.ball),
          l = cutAt(points),
          { rows, count: old } = levels[l].userData
        stats.tiles[l]++
        if (count[l] === rows.count) continue
        // Distance to the square itself. Outside the boost it has no effect.
        const near =
          span - edge >= feet[2] || !zones.detail
            ? 1
            : nearby(Math.hypot(Math.max(0, x - edge), Math.max(0, z - edge)), zones.detail)
        // With power > 1, below ripe * thin even a top view hits the lower clamp.
        let n = sparse
        if (near !== 1 || points > ripe * thin) {
          const rise = cam.position.y - t.ground,
            away = Math.max(0, Math.hypot(t.x - cam.position.x, t.z - cam.position.z) - halfTile),
            up = rise / Math.max(0.01, Math.hypot(rise, away))
          n = pagesAt(points, up, lush, near)
        }
        const a = count[l],
          b = Math.min(rows.count, a + n)
        count[l] = b
        // Skip the unchanged prefix. A tile starts at blade zero, so its
        // last page gives its start. Never trust the old unused tail.
        if (first[l] === Infinity) {
          if (
            b <= old &&
            rows.getX(a) === t.i &&
            rows.getY(a) === t.j &&
            rows.getZ(b - 1) === (b - a - 1) * page
          )
            continue
          first[l] = a
        }
        for (let i = a; i < b; i++) rows.setXYZW(i, t.i, t.j, (i - a) * page, t.ground)
      }
      stats.blades = stats.triangles = 0
      levels.forEach((mesh, l) => {
        const { rows, fold } = mesh.userData,
          g = mesh.geometry,
          n = count[l]
        fold.value.z = lush
        mesh.visible = n > 0
        mesh.userData.count = g.instanceCount = n
        stats.blades += n * page
        stats.triangles += (n * g.index.count) / 3
        if (!n) return
        // Several rewrites may precede one upload. Keep the earliest change
        // but trim to the live suffix. If it vanished completely, send one
        // row: a zero length tells WebGL to send the rest of the array.
        const pending = rows.updateRanges[0]
        if (pending) {
          pending.start = Math.min(pending.start, first[l] * 4, (n - 1) * 4)
          pending.count = n * 4 - pending.start
        } else if (first[l] < n) rows.addUpdateRange(first[l] * 4, (n - first[l]) * 4)
        if (first[l] < n) rows.needsUpdate = true
      })
    }
  }
}
