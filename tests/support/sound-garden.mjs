// A garden without a page and somebody who listens to it.
import assert from 'node:assert/strict'
import { Kit } from '#game/simulation.mjs'
import { Environment } from '#game/world/environment.mjs'
import { Witness } from '#game/audio/witness.mjs'
import { gameLibrary } from '#tools/build/content.mjs'
import { r, rest } from '#tests/support/character.mjs'

export const lib = gameLibrary()
export function garden(physics = false) {
  const k = new Kit(r, rest, lib, { physics })
  k.environment = new Environment()
  k.reset()
  const heard = [],
    say = (id, x, y, z, power, delay = 0) => {
      assert.ok([x, y, z, power, delay].every(Number.isFinite), id + ' 数值')
      heard.push(id)
    },
    w = new Witness(k, () => 0.4)
  // Two simulation steps per drawn frame, as on a 60 Hz screen.
  const run = (frames, keys = {}) => {
    for (let i = 0; i < frames; i++) {
      k.tick(keys)
      k.tick(keys)
      w.look(say)
    }
  }
  const take = () => heard.splice(0)
  w.look(say)
  return { k, w, say, run, take, heard }
}
export const count = (list, id) => list.filter(a => a === id).length
export const paws = list => list.filter(a => a.startsWith('步'))
