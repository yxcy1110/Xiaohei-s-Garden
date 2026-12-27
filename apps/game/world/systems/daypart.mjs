// Hours of the day beside the weather. The day is a ring of four: dawn 0,
// day 1, dusk 2, night 3. "随天气" keeps to the hour a sky preset has always
// shown, so every recording and preset from before still looks the same.
import { smooth } from '#game/world/terrain/land.mjs'
export const times = ['随天气', '清晨', '白天', '黄昏', '夜晚']
// Not one of the hours: the name for letting them pass, see passHour.
export const flow = '流转'
const clock = { 清晨: 0, 白天: 1, 黄昏: 2, 夜晚: 3 }
const usual = { 夕照: '黄昏', 晨雾: '清晨' }
const pace = 0.32
const follows = time => time === undefined || time === times[0]
// Where the light goes. For a flow, where it begins or waits.
export const hourFor = (preset, time) => clock[time] ?? (preset === '夕照' ? 2 : 1)
// An evening glow picked by hand is a time of day: the flow waits there. As a
// part of the flowing weather it only passes and leaves the hour alone.
export const waitsAtDusk = o => o.time === flow && !o.cycle && o.preset === '夕照'
export function timeFor(preset, time, hour = 1) {
  if (follows(time)) return usual[preset] ?? '白天'
  return time === flow ? times[1 + (Math.round(hour) % 4)] : time
}
// Share of dawn, dusk and night at an hour. Day is what is left.
export const dawnAt = h => Math.max(smooth(0.85, 0.1, h), smooth(3.3, 3.95, h))
export const duskAt = h => smooth(1.15, 1.9, h) * smooth(2.75, 2.1, h)
export const nightAt = h => smooth(2.1, 2.9, h) * smooth(3.9, 3.1, h)
// The shorter way round, so dusk goes back to day without a night between.
// From day to night the light passes through dusk, back again through dawn.
export function turnHour(hour, goal, dt) {
  let way = (goal - hour + 4) % 4
  if (way > 2) way -= 4
  if (Math.abs(way) < 0.0004) return goal
  const step = Math.sign(way) * Math.min(Math.abs(way), dt * Math.min(pace, 0.05 + 1.5 * Math.abs(way)))
  return (hour + step + 4) % 4
}
// One day of the flow from noon on: up to this hour, in that many seconds.
// It lingers in full daylight, dusk, night and dawn. The pace only changes
// there, where the light stands still, so the change is never seen.
const day = [
  [1.13, 28],
  [1.9, 14],
  [2.1, 8],
  [2.9, 12],
  [3.1, 15],
  [3.95, 11],
  [4.1, 6],
  [4.87, 9],
  [5, 2]
]
const legs = day.map(([to, seconds], i) => {
  const from = i ? day[i - 1][0] : 1
  return { from, to, seconds, rate: (to - from) / seconds }
})
export const dayLength = day.reduce((sum, [, seconds]) => sum + seconds, 0)
// Always forward, and from any hour: a flow goes on where a choice has left it.
// A leg takes only the time up to its end and leaves the rest to the next, so a
// day is equally long in steps of any size. Whole days change nothing, which
// keeps the loop within one round.
export function passHour(hour, dt) {
  if (!(dt > 0)) return hour
  let h = hour < 1 ? hour + 4 : hour,
    left = dt % dayLength,
    i = 0
  while (i < legs.length - 1 && h >= legs[i].to) i++
  let need = (legs[i].to - h) / legs[i].rate
  while (left >= need) {
    left -= need
    i = (i + 1) % legs.length
    h = legs[i].from
    need = legs[i].seconds
  }
  return (h + left * legs[i].rate) % 4
}
// Dusk of a chosen hour is dimmer behind rain and snow. By day the small
// warmth of golden autumn and first snow stays.
export const sunsetFor = (sky, hour, time) =>
  follows(time)
    ? sky[5]
    : Math.max(
        Math.min(sky[5], 0.2) * (1 - nightAt(hour)),
        duskAt(hour) * (1 - 0.42 * sky[1] - 0.24 * sky[2])
      )
// People light the lamps for darkness, for rain and a little for fog.
export const lampsFor = air =>
  Math.max(
    air.night,
    0.86 * smooth(0.35, 0.95, air.sunset),
    0.92 * smooth(0.2, 0.7, air.rain),
    0.6 * smooth(0.3, 0.9, air.snow),
    0.42 * air.dawn,
    0.36 * smooth(0.6, 0.85, air.mist)
  )
// Ground fog: the misty preset, any dawn, a thin sheet at night. Rain beats
// it down and a fresh wind thins it out.
export const hazeFor = air =>
  Math.max(0.96 * smooth(0.34, 0.84, air.mist), 0.8 * air.dawn, 0.33 * air.night) *
  (1 - 0.68 * air.rain) *
  (1 - 0.45 * air.snow) *
  (1 - 0.4 * smooth(0.75, 1.9, air.wind))
