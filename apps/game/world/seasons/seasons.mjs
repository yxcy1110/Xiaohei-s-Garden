// What the year leaves lying about: leaves, windfalls and shore ice.
// Owned and ticked by the Canopy, so the environment records, restores and
// seeks it together with the trees and needs no wiring of its own.
//   canopy.seasons.fall      LeafFall   canopy.seasons.orchard  Orchard
//   canopy.seasons.ice       IceField
// Entering a season by hand, by a reset or from an old file without this
// record primes all three from the weather and fixed dice alone: the same
// weather gives the same leaves, windfalls and ice, drawn or not.
import { LeafFall } from './leaf-fall.mjs'
import { Orchard } from './orchard.mjs'
import { IceField } from './ice-field.mjs'
const RATE = 60
// The fruit a lowered head is about to bite, up to the second dip on which a
// single mouthful is taken. Read off the job itself, so there is nothing to
// store, and a checkpoint or a replayed take comes to the same answer. The
// bowl has no gift. A clip that is over or never got to play claims nothing.
const bitten = ({ st, environment }) => {
  const a = environment?.life?.q?.task
  if (a?.clip !== '进食' || a.stage !== '动作' || a.marker > 1) return null
  return st?.id === a.clip || a.time < 1 ? a.gift : null
}
export class Seasons {
  constructor() {
    this.fall = new LeafFall()
    this.orchard = new Orchard()
    this.ice = new IceField()
    this.cat = { x: 0, y: 0, z: 0, vx: 0, vz: 0, speed: 0, yaw: 0, friend: null }
    this.reset()
  }
  reset() {
    this.ready = false
    this.last = null
    this.year = { autumn: 0, winter: 0, spring: 0 }
    this.fall.reset()
    this.orchard.reset()
    this.ice.reset()
  }
  prime(air, solid) {
    this.ice.prime(air)
    this.fall.prime(air, this.ice)
    this.orchard.prime(air, solid)
    this.jumped(air)
    this.ready = true
  }
  // A season that was switched between two steps, not one that is coming.
  // Notes the present one on the way.
  jumped(air) {
    const y = this.year
    let far = false
    for (const k of ['autumn', 'winter', 'spring']) {
      if (Math.abs((air[k] || 0) - y[k]) > 0.2) far = true
      y[k] = air[k] || 0
    }
    return far
  }
  observe(k) {
    const o = k.g.o,
      p = this.last,
      cat = this.cat
    cat.x = o.x
    // Its paws, above the ground while it leaps.
    cat.y = o.y + (k.s?.body?.h || 0) + (k.st?.p?.['travel.height'] || 0)
    cat.z = o.z
    cat.yaw = k.st?.yaw ?? 0
    let vx = p ? (o.x - p[0]) * RATE : 0,
      vz = p ? (o.z - p[2]) * RATE : 0
    // A bookmark or a portal is not a gust of wind.
    if (vx * vx + vz * vz > 14 * 14) vx = vz = 0
    cat.vx = vx
    cat.vz = vz
    cat.speed = Math.hypot(vx, vz)
    const b = k.environment?.buddy
    cat.friend = b?.visible ? b : null
    if (p) {
      p[0] = o.x
      p[1] = o.y
      p[2] = o.z
    } else this.last = [o.x, o.y, o.z]
    return cat
  }
  tick(k, air) {
    const solid = k.d?.solid
    if (this.jumped(air) || !this.ready) this.prime(air, solid)
    const cat = this.observe(k)
    this.ice.tick(air, cat)
    this.fall.tick(air, cat, k.environment?.waves, this.ice)
    this.orchard.tick(air, cat, solid, bitten(k))
    const gifts = k.environment?.life?.q?.gifts
    if (Array.isArray(gifts)) this.orchard.publish(gifts)
  }
  save() {
    return {
      ready: this.ready,
      last: this.last && [...this.last],
      year: { ...this.year },
      fall: this.fall.save(),
      orchard: this.orchard.save(),
      ice: this.ice.save()
    }
  }
  restore(data, air) {
    this.reset()
    if (!data) {
      // For the picture of a paused old take; the next step does it again
      // among the posts and stems it then knows.
      if (air) this.prime(air, null)
      this.ready = false
      return
    }
    this.ready = data.ready
    this.last = data.last && [...data.last]
    this.year = { ...data.year }
    this.fall.restore(data.fall)
    this.orchard.restore(data.orchard)
    this.ice.restore(data.ice)
  }
}
