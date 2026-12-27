// Room for a game with a ball the player threw. The ball lies wherever it came
// to rest, beside a fence as well as in the open. It needs no more space than its
// own. The kitten needs a stand next to it, a way there that does not run over
// the ball, and for a pass a free lane to bat it along.
import { water } from '#game/world/terrain/terrain.mjs'
import { nearby } from '#game/movement/obstacles.mjs'
import { wrap } from '#core/math.mjs'
import { ahead, faceSpot, gap, heading, movableTo, point, reachSpot } from './targets.mjs'

export const swatReach = 1.051,
  biteReach = 1.447
// The clearances of the trail include the trunk of the kitten. This leaves a
// little more than the wool.
const wool = -0.25
const dry = p => p.y > water + 0.085
// At the very edge the water is a finger deep. Nothing floats there yet, see
// wetAt, and from the bank the ball is within reach.
const ashore = p => p.y > water - 0.07
const lies = (d, p) => dry(p) && d.trail.room(p.x, p.z, wool, -1, p.y)

// How close a straight run from `a` to `b` comes to the ball.
function passes(a, b, ball) {
  const dx = b.x - a.x,
    dz = b.z - a.z,
    n = dx * dx + dz * dz
  const u = n ? Math.max(0, Math.min(1, ((ball.x - a.x) * dx + (ball.z - a.z) * dz) / n)) : 0
  return Math.hypot(a.x + u * dx - ball.x, a.z + u * dz - ball.z)
}
// Round the ball on the side that is nearer, or on the free one.
function around(d, ball, station) {
  if (passes(d, station, ball) > 0.8 && d.trail.line(point(d.x, d.z, d.basis), station, 0.014, true))
    return {}
  const best = [1.35, 1.71, 2.1]
    .flatMap(a => [1.97, 1.6].flatMap(r => [a, -a].map(s => ahead(ball, station.yaw + s, r))))
    .filter(p => lies(d, p) && d.trail.room(p.x, p.z, 0.04, -1, p.y) && d.trail.line(p, station, 0.014, true))
    .sort((a, b) => gap(d, a) + gap(a, station) - gap(d, b) - gap(b, station))
    .find(p => passes(p, station, ball) > 0.8 && movableTo(d, p))
  return best ? { bypass: best } : null
}
// The way a ball takes off. It may lie right against a post, as long as it does
// not have to go through it.
const open = (d, ball, home) =>
  d.trail.line(ball, home, wool, true) &&
  nearby(d.solid, ball.x, ball.z).every(([x, z, r]) => passes(ball, home, { x, z }) > r + 0.2)
// Behind the ball, seen from where it is to go.
export function passSpot(d, ball, home) {
  const yaw = heading(ball, home),
    station = faceSpot(d, ball, swatReach, yaw)
  if (!station || Math.abs(wrap(station.yaw - yaw)) > 1.07) return null
  if (!open(d, ball, home)) return null
  const way = around(d, ball, station)
  return way && { ...station, ...way }
}
// Where to stand to put it down at home, for a kitten that can walk there from
// where it is.
export const wayBack = (d, home) => reachSpot(d, home, biteReach)
export function fetchSpot(d, ball, home, spot = reachSpot(d, ball, biteReach)) {
  // The hand that threw it may have been over a hedge. Look from the ball.
  return spot && wayBack({ x: spot.x, z: spot.z, basis: spot.y, trail: d.trail }, home) ? spot : null
}
export const spotFor = (id, d, ball, home, grab) =>
  id === '传球' ? passSpot(d, ball, home) : fetchSpot(d, ball, home, grab)

// Where the game may end: where the ball came from, where the kitten was, and
// then free places around it, first on this side and last beyond it.
const sides = [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3, Math.PI]
function* homes(d, ball, from) {
  if (from) yield point(from.x, from.z, from.y + 0.2)
  yield point(d.x, d.z, d.basis)
  const back = heading(ball, d)
  for (const r of [3.4, 2.5, 4.8]) for (const a of sides) yield ahead(ball, back + a, r)
}
// The game that was asked for, in any place that allows it. The other one only
// if there is none. Null when the ball is out of reach for both.
export function planGame(d, kind, ball, from = null) {
  if (!ashore(ball)) return null
  // The same for every place it may be taken to.
  const grab = reachSpot(d, ball, biteReach)
  for (const id of [kind, kind === '传球' ? '衔回' : '传球'])
    for (const home of homes(d, ball, from)) {
      const r = gap(home, ball)
      if (r < 1.9 || r > 11 || Math.abs(home.y - ball.y) > 1.2 || !lies(d, home)) continue
      const next = spotFor(id, d, ball, home, grab)
      if (next) return { id, home, next }
    }
  return null
}
