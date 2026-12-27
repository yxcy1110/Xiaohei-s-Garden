// Unit checks for elastic grass, snow traces, wave propagation and wind.
// The integration check uses both the physical and purely posed kitten.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { TurfField, turfSpan } from '#game/world/systems/turf-field.mjs'
import { WaveField, wavePitch } from '#game/world/systems/wave-field.mjs'
import { Weather, windAt, isClimate, windDefault } from '#game/world/systems/weather.mjs'
import { Environment } from '#game/world/environment.mjs'
import { Kit } from '#game/simulation.mjs'
import { r, rest } from '#tests/support/character.mjs'
import { lib } from '#tests/support/traverse.mjs'
const f = x => +x.toFixed(6)
const info = {}
const turf = new TurfField()
for (let i = 0; i < 27; i++) {
  turf.stamp(0, 0, 0.53, 0.96, 0.46, -0.09, 1)
  turf.advance(0, 0, 1)
}
const peak = turf.read(0, 0)
assert(peak[0] > 0.12 && peak[2] > 0.78 && peak[3] > 0.91)
for (let i = 0; i < 98; i++) turf.advance(0, 0, 1)
const restAt = turf.read(0, 0)
assert(Math.abs(restAt[2]) < 0.038 && restAt[3] > 0.7)
const start = turf.save(),
  other = new TurfField()
other.restore(start)
assert.deepEqual(turf.data, other.data)
for (let i = 0; i < 188; i++) {
  other.advance(0.1, 0, 0)
  turf.advance(0.1, 0, 0)
}
assert.equal(turf.n, 0)
assert.equal(other.n, 0)
turf.restore(start)
turf.advance(turfSpan, 0, 0)
assert.deepEqual(turf.read(turfSpan, 0), [0, 0, 0, 0])
info.grass = { peak: peak.map(f), after1_63s: restAt.map(f), afterMelt: other.n }
const waves = new WaveField()
const x = -14,
  z = 2
waves.center(x, z)
waves.impact(x, z, 0.81, -2.23, 0.53)
let local = 0,
  remote = 0,
  first = -1,
  peakTime = 0
for (let i = 0; i < 187; i++) {
  waves.advance()
  local = Math.max(local, Math.abs(waves.read(x, z)))
  const q = Math.abs(waves.read(x + 2, z))
  if (q > 0.00031 && first < 0) first = i
  if (q > remote) {
    peakTime = i
    remote = q
  }
  if (i === 24) {
    const before = waves.save(),
      fresh = new WaveField()
    fresh.restore(before)
    assert.deepEqual(waves.tex, fresh.tex)
    fresh.advance()
    const value = fresh.save()
    fresh.restore(before)
    fresh.advance()
    assert.deepEqual(value, fresh.save())
  }
}
assert(local > 0.018 && remote > 0.00077 && first > 3 && peakTime < 68)
waves.advance()
assert.equal(waves.energy, 0)
info.waves = {
  pitch: wavePitch,
  peak: f(local),
  atTwoUnits: f(remote),
  arrival_s: f(first / 60),
  peak_s: f(peakTime / 60)
}
const air = new Weather()
assert(!isClimate({ ...windDefault, power: -0.01 }))
assert(!air.change({ power: 4 }))
assert(!air.change({ preset: '无效' }))
air.change({ power: 0 }, true)
const drift = air.run
for (let i = 0; i < 600; i++) air.update()
assert(air.run === drift && windAt(air, 34, 4) === 0)
air.change({ direction: 359, power: 1.5, cycle: true }, true)
const mark = air.mark,
  seq = []
for (let i = 0; i < 120 * 122; i++) {
  if (i === 41 * 120) air.change({ direction: 12 })
  air.update()
  if (seq.at(-1) !== air.preset) seq.push(air.preset)
}
assert.equal(air.mark, mark)
assert.deepEqual(seq, ['晴夏', '云涌', '山雨', '晨雾', '晴夏', '夕照', '晴夏'])
info.cycle = seq
for (const physics of [true, false]) {
  const k = new Kit(r, rest, lib, { physics }),
    env = (k.environment = new Environment())
  k.reset(0)
  env.air.change({ preset: '初雪' }, true)
  for (let i = 0; i < 164; i++) k.tick({ x: 0.39, z: -0.65 })
  let prints = 0,
    crush = 0
  for (let i = 0; i < env.turf.data.length; i += 4) {
    if (env.turf.data[i + 3] > 130) prints++
    crush = Math.max(crush, env.turf.data[i + 2])
  }
  assert(prints >= 32 && crush >= 115)
  k.reset(8)
  env.air.change({ preset: '晴夏' }, true)
  let maxWave = 0,
    events = 0
  for (let i = 0; i < 145; i++) {
    k.tick({ x: 1, z: 0.16 })
    maxWave = Math.max(maxWave, env.waves.energy || 0)
    events = Math.max(events, env.memo.events.length)
  }
  assert.equal(k.st.id, '游泳')
  assert(events > 0 && maxWave > 0.001)
  assert.equal(env.turf.n, 0)
  const arrival = env.save(),
    previous = env.waves.tex.slice()
  env.reset()
  env.restore(arrival)
  assert.deepEqual(env.waves.tex, previous)
  assert.deepEqual(env.save(), arrival)
  info[physics ? 'physics' : 'pose'] = { prints, crush, swimEnergy: f(maxWave), events, volume: k.s.volume() }
}
console.log(info)
if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify(info, null, 2) + '\n')
