import { westBay, hallBay, wing } from './rooms.mjs'
import * as T from '#three/three.module.js'
import { House, clamp, lightVolume, openness, paint, shade, uniforms } from './courtyard-kit.mjs'
import * as life from './yard-life.mjs'
import { dish, dishes, dishSolid, dishStand, helping, meal as supper } from './kitten-dish.mjs'
import { awningPull, washHeight } from './awning-plan.mjs'
import { rigAwning } from './awning.mjs'
import { laundry } from './wash-day.mjs'
import { poles } from './cloth-wind.mjs'
import { rocker, rockerSolid, rockingChair, rockPose, rockIdle, rockAfter } from './rocker.mjs'
import { eaveDrips } from './eaves.mjs'
import { bulbs, flicker, lampLevels, shadePlan, shadeRound } from '#game/world/lighting/lamps.mjs'
import { shadeOf, shadeTexture } from '#game/world/lighting/lamp-shade.mjs'
import { mobile } from '#game/mobile.mjs'
import { parcel } from '#game/world/landscape/parcels.mjs'
import {
  ground,
  floor,
  X0,
  X1,
  FRONT,
  BACK,
  MID,
  WX,
  WE,
  WZ,
  RIDGE,
  CUT,
  mainY,
  wingY
} from './house-plan.mjs'

// Circles just inside the outline, close enough to read as a straight wall.
function chain(list, a, b, r = 3.4, inset = r - 0.28, step = 3) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]),
    t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L],
    n = [-t[1], t[0]],
    m = Math.max(1, Math.round((L - 2 * inset) / step))
  for (let i = 0; i <= m; i++) {
    const s = inset + ((L - 2 * inset) * i) / m
    list.push([a[0] + t[0] * s + n[0] * inset, a[1] + t[1] * s + n[1] * inset, r])
  }
  list.push([a[0] + t[0] * 0.75 + n[0] * 0.75, a[1] + t[1] * 0.75 + n[1] * 0.75, 1])
}
// Clockwise seen from above, so the inner normal lies to the right-hand
// side of travel in x,z; the hall and the wing share one outline.
const outline = [
  [X0, FRONT],
  [X0, BACK],
  [X1, BACK],
  [X1, FRONT],
  [WE, FRONT],
  [WE, WZ],
  [WX, WZ],
  [WX, FRONT]
]
export function courtyard(parent, u = {}) {
  // Name, seed and builder of every separate mesh.
  const plan = [
    ['小院 · 正屋西间', 21, westBay],
    ['小院 · 堂屋', 34, hallBay],
    ['小院 · 厢房', 55, wing],
    ['小院 · 矮柜', 8, life.nearDoor],
    ['小院 · 茶座', 13, life.tea],
    ['小院 · 晾衣', 5, (b, closed) => laundry(b, ground, washHeight, closed), 'line'],
    ['小院 · 摇椅', 17, rockingChair],
    ['小院 · 晒匾', 29, life.drying, 'food'],
    ['小院 · 篾作', 31, life.craftwork],
    ['小院 · 食碗', 3, dishes],
    ['小院 · 猫饭', 11, supper],
    ['小院 · 檐下挂件', 44, life.onWall]
  ]
  const names = plan.map(p => p[0]),
    parts = plan.map(([, seed, fill]) => {
      const b = new House(seed)
      fill(b)
      return b
    })
  // The first three are the house itself, the rest stands around in it.
  const [bare, cells] = openness(parts, 3),
    shared = uniforms(lightVolume(cells), u)
  // The same cells say what stands in the way of the lamps. The table goes
  // into a uniform that every material of the garden already shares.
  shared.lampVeil.value = shadeTexture(shadeOf(cells, bare, shadePlan, shadeRound))
  for (const [i, k] of ['west', 'wing', 'eave', 'hall'].entries()) shared.uBulb.value[i].set(...bulbs[k])
  shared.uRoomA.value.set(CUT + 0.4, floor - 0.4, -93.8, 0)
  shared.uRoomB.value.set(31.6, 21.8, FRONT - 1.2, 0)
  shared.uLamp.value.set(22.6, 11.4, -89.6, 0.62)
  const dark = shade(shared)
  const meshes = parts.map((q, i) => {
    const m = new T.Mesh(q.geometry(), paint(shared))
    m.name = names[i]
    m.castShadow = m.receiveShadow = true
    m.customDepthMaterial = dark
    m.matrixAutoUpdate = false
    // The camera rig switches depth writing off while fading; the veil needs it.
    m.onBeforeRender = (_, __, ___, ____, p) => {
      p.depthWrite = true
    }
    m.geometry.computeBoundingBox()
    parent.add(m)
    m.updateMatrixWorld()
    q.p = q.n = q.t = q.s = q.i = null
    return m
  })
  const folds = plan.flatMap(([, seed, fill, folds], i) =>
    folds ? [rigAwning(meshes[i], seed, fill, folds === 'line')] : []
  )
  // The house and what always stands still. Quiet pieces, most of all the
  // single tiles, never had a shadow of their own. The strings of garlic and
  // peppers on the wall are nothing but specks.
  if (mobile)
    for (const i of [0, 1, 2, 3, 4, 8, 11]) {
      const skin = meshes[i].geometry.attributes.skin.array
      parcel(meshes[i], { margin: 1, unlit: v => skin[4 * v + 2] > 31.5, specks: i < 11 })
    }
  // When a region has faded out completely, a plain block keeps its shadow
  // on the yard, so the light does not jump while the cat walks behind.
  const hidden = new T.MeshBasicMaterial({ colorWrite: false, depthWrite: false })
  const proxy = [
    [[X0, CUT], [BACK, FRONT], [-15, CUT], mainY],
    [[CUT, X1], [BACK, FRONT], [CUT, 48], mainY],
    [[WX, WE], [FRONT, WZ], null, wingY]
  ].map(([x, z, ends, fn], i) => {
    const b = new House(1)
    b.box(0, (x[0] + x[1]) / 2, 10.5, (z[0] + z[1]) / 2, x[1] - x[0], 19, z[1] - z[0])
    if (ends)
      for (const s of [-1, 1])
        b.quad(
          0,
          [ends[0], fn(0, MID), MID],
          [ends[1], fn(0, MID), MID],
          [ends[1], fn(0, MID + s * 13), MID + s * 13],
          [ends[0], fn(0, MID + s * 13), MID + s * 13],
          { two: true }
        )
    else
      for (const s of [-1, 1])
        b.quad(
          0,
          [RIDGE, 28.9, -72],
          [RIDGE, 28.9, -44.5],
          [RIDGE + s * 16.5, 22, -44.5],
          [RIDGE + s * 16.5, 22, -72],
          { two: true }
        )
    const m = new T.Mesh(b.geometry(), hidden)
    m.name = names[i] + ' · 影'
    m.castShadow = true
    m.visible = false
    m.matrixAutoUpdate = false
    parent.add(m)
    return m
  })
  const [, , , , , , chair, , , bowl, meal, trim] = meshes
  // Both move as a whole. Their geometry stays in yard coordinates, where the
  // light volume is sampled; only the matrix is replaced.
  const pose = (mesh, fn, value) => {
    fn(value, mesh.matrix)
    mesh.matrixWorldNeedsUpdate = true
  }
  const rock = angle => pose(chair, rockPose, angle),
    help = share => {
      meal.visible = share > 0.02
      pose(meal, helping, share)
    }
  // The wing and the end of the hall are nearly rectangular. A circle
  // misses a corner exactly where the camera can pass through a window.
  // Separate the eaves so standing just under one keeps the facade visible.
  const room = (i, x0, x1, z0, z1, low) => {
    const mesh = meshes[i]
    const upper = mesh.geometry.boundingBox.clone()
    upper.min.y = low
    return { mesh, volumes: [new T.Box3(new T.Vector3(x0, -1.4, z0), new T.Vector3(x1, low, z1)), upper] }
  }
  const walls = [
    room(0, X0, CUT, BACK, FRONT, 22.4),
    room(1, CUT, X1, BACK, FRONT, 22.4),
    room(2, WX, WE, FRONT, WZ, 18.6)
  ]
  walls.push({ mesh: trim, volumes: walls[0].volumes })
  // Posts, corners and furniture make way for the line of sight in
  // camera/foreground.mjs and keep their shadows. The dish and the meal
  // stay whole, a kitten eats out of them.
  const open = meshes.filter(m => m !== bowl && m !== meal),
    furniture = open.filter(m => !walls.some(w => w.mesh === m))
  const solid = []
  outline.forEach((p, i) => chain(solid, p, outline[(i + 1) % outline.length]))
  // Fill the rooms, keep whiskers off the threshold, then the furniture.
  for (const x of [-4, 6, 16, 26, 36]) solid.push([x, -82.3, 7.6])
  solid.push([46.5, -58.8, 8.8], [38.4, -69.6, 6.2], [43.6, -68.4, 4.6], [33.4, -74.8, 1.6])
  for (const x of [17.4, 20.2, 22.8, 25.4, 28.2]) solid.push([x, FRONT - 1.2, 2.1])
  solid.push([-12, -68, 2.05], [31.5, -46.4, 1.8], ...life.solid, ...dishSolid, ...rockerSolid)
  for (const p of poles) solid.push([...p, 0.5])
  // Wetness and lying snow outlast the shower once the weather reports them.
  const v = (e, ...keys) => clamp(e?.[keys.find(k => e?.[k] != null)] ?? 0)
  return {
    walls,
    open,
    furniture,
    solid,
    meshes,
    outline,
    ground,
    // Tips of the drip tiles; `land` is what a drop hits below.
    eaves: eaveDrips(),
    // The kitten's dish: where it stands, where to stand, how full it is.
    dish: { ...dish, solid: dishSolid, stand: dishStand, fill: help },
    // The rocking chair. pose() holds until the next update(), so a caller that
    // drives it either sets env.rocker (radians on top of the breeze) or calls
    // pose() after update(). after(kick,t) is the swing left t seconds later.
    rocker: { ...rocker, mesh: chair, solid: rockerSolid, pose: rock, after: rockAfter },
    // A visitor stands in front of the threshold; the slabs rise 0.21.
    door: {
      x: 22.8,
      z: FRONT + 1.1,
      width: 10.5,
      height: 14,
      step: { x0: 14.7, x1: 31.2, z0: -69.6, z1: -66.8, y: ground + 0.21 }
    },
    update(time = 0, env = {}, push = env.rocker ?? 0) {
      const pull = awningPull(env)
      shared.shelterPull.value = pull
      for (const move of folds) move(pull)
      shared.uNow.value = time % 3600
      shared.uAir.value.set(env.windX ?? 0.8, env.windZ ?? 0.6, Math.min(2.2, env.wind ?? 0.4), 0)
      const lit = lampLevels(env.glow)
      shared.uGlow.value.set(lit[0] * flicker(0, time), lit[1], lit[2], lit[4])
      shared.uSky.value.set(
        v(env, 'wetness', 'rain'),
        v(env, 'snowPack', 'snow'),
        v(env, 'autumn'),
        v(env, 'cover')
      )
      if (!u.airDrift) {
        shared.uCloud.value.set(env.driftX ?? 0, env.driftZ ?? 0, time, 0)
        shared.airDrift.value.copy(shared.uCloud.value)
      }
      if (!u.groundWind)
        shared.groundWind.value.set(
          env.windX ?? 0.92,
          env.windZ ?? 0.39,
          env.wind ?? 0.6,
          env.run ?? time * 0.6
        )
      rock(rocker.rest + rockIdle(time, env.wind ?? 0.4) + push)
      for (let i = 0; i < 3; i++) proxy[i].visible = !meshes[i].visible
    }
  }
}
