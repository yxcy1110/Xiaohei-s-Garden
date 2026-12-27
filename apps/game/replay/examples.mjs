import { BIND_FORMAT, RUN_FORMAT } from '#core/formats.mjs'
import { HZ } from '#core/time.mjs'
// Ordinary, editable inputs for the transport. Times are 120 Hz ticks.
// Set a camera with an absolute heading, pitch, distance and focus offset.
import { locales, stones, smooth } from '#game/world/terrain/terrain.mjs'
import { windDefault } from '#game/world/systems/weather.mjs'

const rad = Math.PI / 180
const lens = (yaw, elevation, distance, pan = 0) => [yaw * rad, elevation * rad, distance, pan]
const startPoint = (x, z, deg) => ({ x, z, yaw: deg * rad })
const weather = (preset, power = 0.86) => ({ ...windDefault, preset, power })
function example(
  name,
  place,
  camera,
  steps,
  picture,
  events,
  { sky = '晴夏', style = '绘本', buddy = '伴行', wind = 0.86 } = {}
) {
  const { x, z, yaw } = Number.isInteger(place) ? locales[place] : place
  const start = {
    x,
    z,
    yaw,
    camera,
    enabled: true,
    soft: 0.71,
    delay: 0,
    name: '自然',
    track: true,
    values: {},
    buddy,
    style,
    weather: weather(sky, wind)
  }
  const rows = events.map(([at, key, angle, speed, ...args]) => {
    if (key !== 'move') return [at, key, angle, speed, ...args].filter(a => a !== undefined)
    const a = (angle || 0) * rad,
      walk = angle != null
    return [
      at,
      'input',
      walk ? Math.sin(a) : 0,
      walk ? Math.cos(a) : 0,
      speed === 1,
      camera[0],
      0,
      0,
      speed === -1
    ]
  })
  const take = { format: RUN_FORMAT, hz: HZ, bind: BIND_FORMAT, start, steps, events: rows, clips: {} }
  return { name, take, picture }
}
function lift(from, to) {
  // Material point at the nape on the neutral surface. The pickup is
  // solved in the moving cat frame, then returned to the current gait.
  const rows = [[from, 'grip', { face: -1, tri: [7535, 7535, 7535], bary: [1, 0, 0] }, true]]
  for (let t = from; t < to; t++) {
    const j = t - from
    rows.push([t, 'pull', 0.27 * smooth(72, 126, j), 1.55 * smooth(0, 71, j), 1.02 * smooth(40, 127, j)])
  }
  rows.push([to, 'drop'])
  return rows
}
export const examples = [
  example(
    '草坡追风',
    startPoint(-12.75, 22.14, -85),
    lens(-52, 9, 6.92, 0.31),
    607,
    304,
    [
      [0, 'move', -85, -1],
      [87, 'move', -87],
      [146, 'move', -88, 1],
      [227, 'move', -103, 1],
      [241, 'act', '跳跃'],
      [330, 'move', -97, 1],
      [399, 'move', -81],
      [466, 'move'],
      [519, 'blink']
    ],
    { buddy: '独处', wind: 1.23 }
  ),
  example(
    '莲池戏水',
    8,
    lens(49, 12, 6.74, -0.22),
    720,
    262,
    [
      [0, 'move', 78],
      [123, 'move', 60, 1],
      [214, 'act', '跳跃'],
      [263, 'move', 23, 1],
      [438, 'move', -6],
      [507, 'move', 47],
      [605, 'move'],
      [620, 'face', '好奇']
    ],
    { style: '澄光' }
  ),
  example(
    '连跃叠石',
    startPoint(stones[0][0], stones[0][1], 73),
    lens(16, 16, 7.55, 0.07),
    482,
    218,
    [
      [36, 'move', 73],
      [162, 'move', 94],
      [281, 'move'],
      [328, 'act', '坐下']
    ],
    { buddy: '独处', sky: '金秋' }
  ),
  example(
    '桥上听雨',
    6,
    lens(166, 13, 7.31, 0.09),
    733,
    432,
    [
      [0, 'move', 180],
      [114, 'move', 180, 1],
      [300, 'move', 180],
      [426, 'move'],
      [464, 'act', '坐下'],
      [492, 'weather', weather('晴夏')],
      [612, 'face', '眨眼'],
      [684, 'face', '自然']
    ],
    { sky: '山雨', wind: 1.37 }
  ),
  example(
    '半空接住',
    startPoint(-13.06, 22.31, -95),
    lens(-57, 9, 8.27, 0.58),
    630,
    265,
    [
      [0, 'move', -95, 1],
      [93, 'act', '跳跃'],
      ...lift(150, 296),
      [352, 'move', -98],
      [436, 'move'],
      [503, 'act', '坐下']
    ],
    { buddy: '独处' }
  ),
  example(
    '夕阳小憩',
    0,
    lens(-58, 12, 6.44, -0.05),
    980,
    375,
    [
      [48, 'act', '坐下'],
      [405, 'face', '犯困'],
      [500, 'face', '自然'],
      [537, 'act', '入睡']
    ],
    { sky: '夕照', wind: 0.58 }
  )
]
