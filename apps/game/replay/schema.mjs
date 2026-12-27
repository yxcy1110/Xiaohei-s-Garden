import { HZ } from '#core/time.mjs'
// A take contains 120 Hz gameplay inputs, never screenshots, video,
// keyboard text, filesystem paths or a baked surface. It can drive the
// same controller, terrain, hand binding and soft body in a fresh page.
import { handleEvents } from '#game/life/tease.mjs'
import { commands, daily, validNeeds } from '#game/life/needs.mjs'
import { validSeed } from '#game/life/chance.mjs'
import { checkOffer } from '#game/life/offers.mjs'
import { unpack } from './pack.mjs'
import { companions } from '#game/world/fauna/buddy.mjs'
import { locales, bounds } from '#game/world/terrain/terrain.mjs'
import { isClimate, renderLooks } from '#game/world/systems/weather.mjs'
import { moodKeys, faceKeys } from '#game/character/mood.mjs'
import { fields } from '#animation/motion.mjs'
import { checkMotion } from '#game/movement/library.mjs'
import { validSurfaceHit } from '#character/interaction/surface-hit.mjs'
import { BIND_FORMAT, RUN_FORMAT } from '#core/formats.mjs'

// Unmarked field.1 takes used the 0.5 stock motions. Explicit clips override either set.
export const motionSet = 2
// `origin` is the whole scene at the first tick, for this build of the solver.
// Raise the number when saveField changes its shape. Takes with another one
// still open and begin from a stand at `start`, as all takes before 0.6 do.
export const originVersion = 1
export const maxTicks = HZ * 180,
  maxEvents = maxTicks * 5,
  maxPerTick = 120
const bool = v => typeof v === 'boolean'
const word = (v, most = 24) => typeof v === 'string' && v.length <= most
const thing = v => index(v, 1e9) || (word(v) && v !== '')
function readable(tree, ok = () => true) {
  try {
    return ok(unpack(tree))
  } catch {
    return false
  }
}
// A job read from a file may be handed to the kitten. Whatever its stage walks
// to or performs has to be there.
const at = p => !!p && Number.isFinite(p.x + p.z)
const way = p => Array.isArray(p) && p.length > 0 && p.length < 99 && p.every(at)
const needed = {
  靠近: a => at(a.spot) && way(a.path),
  对准: a => at(a.spot),
  动作: a =>
    word(a.clip) &&
    Number.isFinite(a.issued + a.marker) &&
    (a.knots == null || Array.isArray(a.knots)) &&
    (a.clip !== '喝水' || (Array.isArray(a.sips) && at(a.spot?.target)))
}
const job = a =>
  !!a &&
  word(a.id) &&
  word(a.stage) &&
  Number.isFinite(a.age + a.time) &&
  [a.spot, a.next, a.target].every(p => p == null || at(p)) &&
  (!Object.hasOwn(needed, a.stage) || needed[a.stage](a))
const num = (v, a = -100, b = 100) => Number.isFinite(v) && v >= a && v <= b
const index = (v, end) => Number.isInteger(v) && v >= 0 && v < end
const list = (a, n) => Array.isArray(a) && a.length === n
const cam = a =>
  list(a, 4) && num(a[0], -12, 12) && num(a[1], -1.47, 1.5) && num(a[2], 3, 439) && num(a[3], -2, 6)
const face = (k, v) => faceKeys.includes(k) && num(v, fields[k].min, fields[k].max)
const types = {
  input: a =>
    (list(a, 6) || (list(a, 7) && bool(a[6]))) &&
    num(a[0], -3, 3) &&
    num(a[1], -3, 3) &&
    bool(a[2]) &&
    num(a[3], -12, 12) &&
    num(a[4]) &&
    num(a[5]),
  decision: a => list(a, 1) && (a[0] === '等候' || daily.includes(a[0])),
  life: a =>
    (commands.includes(a[0]) || handleEvents.includes(a[0])) &&
    (a[0] === '落点' || a[0] === '牵羽'
      ? list(a, 4) && num(a[1], -64, 64) && num(a[2], -64, 64) && num(a[3], -16, 16)
      : list(a, 1)),
  // The throw as Life.offer accepted it, in the world and not on the screen.
  offer: a => list(a, 1) && !!a[0] && JSON.stringify(checkOffer(a[0])) === JSON.stringify(a[0]),
  // What came of it, see course.mjs.
  aim: a =>
    list(a, 1) &&
    !!a[0] &&
    word(a[0].id) &&
    index(a[0].turn, 1e9) &&
    num(a[0].seconds, 0, 1e9) &&
    word(a[0].coin) &&
    word(a[0].act) &&
    num(a[0].frame, 0, 1e4) &&
    word(a[0].pending) &&
    (a[0].toy === null || thing(a[0].toy)) &&
    readable(a[0].trace) &&
    readable(a[0].task, job),
  stage: a => list(a, 2) && word(a[0]) && word(a[1], 80),
  touch: a => list(a, 2) && thing(a[0]) && num(a[1], 0, 1),
  buddy: a => list(a, 1) && companions.includes(a[0]),
  weather: a => list(a, 1) && isClimate(a[0]),
  style: a => list(a, 1) && renderLooks.includes(a[0]),
  camera: cam,
  face: a => list(a, 1) && moodKeys.includes(a[0]),
  slider: a => list(a, 2) && face(...a),
  track: a => list(a, 1) && bool(a[0]),
  blink: a => !a.length,
  soft: a => list(a, 1) && num(a[0], 0, 1),
  physics: a => list(a, 1) && bool(a[0]),
  go: a => list(a, 1) && index(a[0], locales.length),
  reset: a => !a.length,
  point: a =>
    (list(a, 3) || (list(a, 4) && num(a[3]))) && num(a[0], -300, 300) && num(a[1], -300, 300) && bool(a[2]),
  grip: a => list(a, 2) && validSurfaceHit(a[0]) && bool(a[1]),
  pull: a => list(a, 3) && a.every(v => num(v, -80, 80)),
  drop: a => !a.length,
  act: (a, base) => list(a, 1) && typeof a[0] === 'string' && Object.hasOwn(base, a[0]),
  trial: (a, base) => list(a, 1) && typeof a[0] === 'string' && Object.hasOwn(base, a[0])
}
function ensure(ok, msg = '回放文件格式不正确') {
  if (!ok) throw Error(msg)
}
export function validateRun(take, base) {
  ensure(
    take?.format === RUN_FORMAT && take.hz === HZ && take.bind === BIND_FORMAT,
    '请选择活动场导出的操作记录'
  )
  ensure(take.motionSet === undefined || take.motionSet === motionSet, '不支持这份记录的动作版本')
  ensure(take.course === undefined || (take.course === 1 && take.motionSet === motionSet))
  if (take.origin != null) {
    ensure(take.motionSet === motionSet && index(take.origin.v, 1e6), '记录的起点无法读取')
    if (take.origin.v === originVersion)
      ensure(
        readable(take.origin.data, o => !!o?.sim && !!o.state),
        '记录的起点无法读取'
      )
  }
  const { steps, events, start: q, clips = take.motionSet === undefined ? {} : null } = take
  ensure(index(steps, maxTicks + 1) && steps > 0 && Array.isArray(events) && events.length <= maxEvents)
  ensure(
    q &&
      (q.y == null || num(q.y, -12, 12)) &&
      num(q.x, -bounds[0] - 0.2, bounds[0] + 0.2) &&
      num(q.z, -bounds[1] - 0.2, bounds[1] + 0.2) &&
      num(q.yaw, -12, 12)
  )
  ensure(
    q.life == null ||
      (bool(q.life.auto) &&
        validNeeds(q.life.needs) &&
        index(q.life.turn, 1e9) &&
        (q.life.seed == null || validSeed(q.life.seed)))
  )
  ensure(q.buddy == null || companions.includes(q.buddy))
  ensure((q.weather == null || isClimate(q.weather)) && (q.style == null || renderLooks.includes(q.style)))
  ensure(cam(q.camera) && bool(q.enabled) && num(q.soft, 0, 1) && index(q.delay, 7))
  ensure(
    moodKeys.includes(q.name) &&
      bool(q.track) &&
      q.values &&
      Object.entries(q.values).every(([k, v]) => face(k, v))
  )
  // v1 recordings can contain obsolete pickup data. It has no effect on motion.
  if (q.found != null)
    ensure(Array.isArray(q.found) && q.found.length <= 6 && q.found.every(i => index(i, 6)))
  ensure(clips && typeof clips === 'object' && !Array.isArray(clips))
  for (const [k, m] of Object.entries(clips)) {
    ensure(Object.hasOwn(base, k))
    checkMotion(base, k, m)
  }
  let last = 0,
    perTick = 0
  for (const row of events) {
    ensure(Array.isArray(row) && row.length >= 2 && row.length <= 9)
    const [at, tag, ...args] = row
    perTick = at === last ? perTick + 1 : 1
    ensure(
      index(at, steps) &&
        at >= last &&
        perTick <= maxPerTick &&
        typeof tag === 'string' &&
        Object.hasOwn(types, tag) &&
        types[tag](args, base),
      '操作事件或帧号无效'
    )
    last = at
  }
  return take
}
