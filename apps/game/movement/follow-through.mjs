// Follow-through on top of the stock clips: the trunk gives, ears and tail
// arrive later, everything comes to rest. A pure function of what the driver
// already keeps (phase, steering lags, distance, gaze), so a seek or a replay
// needs nothing extra. Added before the crossfade, which therefore also covers
// interruptions and a change to an imported clip.
//
// Paws, travel, spine and face are never touched. In a gait the suspension
// measures the height of the trunk, hence no body.depth there.
import { sampleTrack, channel } from '#animation/motion.mjs'
import { clamp, smooth } from '#game/world/terrain/land.mjs'
import { landGait } from './steering.mjs'

const tau = Math.PI * 2
const add = (p, key, v) => {
  p[key] = channel(key, p[key] + v)
}
// Small lags of a walk stay visible, those of a gallop don't grow with them.
const press = (v, knee) => ((1 + knee) * v) / (knee + Math.abs(v))
// Zero value and slope at both ends, peak at b.
export const pulse = (t, a, b, c) => smooth(a, b, t) * (1 - smooth(b, c, t))
// Once per stride: a short attack, a longer release, then nothing.
const beat = (phase, peak, end) => pulse(phase - Math.floor(phase), 0, peak, end)

// Frames of the 24 fps source, offsets in channel units. The paw side reacts
// first, the other ear one or two frames later, the end of the tail last.
// Between the push and the release the head tilts over what it has moved.
const scores = {
  轻推: {
    'earR.tilt': [
      [0, 0],
      [6, 13],
      [9, 9],
      [11, -13],
      [15, -1],
      [23, 3],
      [27, 10],
      [33, 0],
      [39, 0]
    ],
    'earL.tilt': [
      [0, 0],
      [7, 10],
      [10, 8],
      [13, -11],
      [18, 1],
      [24, 0],
      [29, 9],
      [35, 0],
      [39, 0]
    ],
    'earR.turn': [
      [0, 0],
      [7, -12],
      [11, -4],
      [17, 7],
      [23, 5],
      [30, 0],
      [39, 0]
    ],
    'earL.turn': [
      [0, 0],
      [8, -11],
      [13, -11],
      [20, -2],
      [32, 0],
      [39, 0]
    ],
    'head.cant': [
      [0, 0],
      [8, 0],
      [14, 8],
      [21, 9],
      [28, 0],
      [39, 0]
    ],
    'head.nod': [
      [0, 0],
      [6, 5],
      [10, -7],
      [15, -3],
      [22, -5],
      [30, 0],
      [39, 0]
    ],
    'head.reach': [
      [0, 0],
      [6, -0.02],
      [11, 0.03],
      [21, 0.024],
      [30, 0],
      [39, 0]
    ],
    'tail2.up': [
      [0, 0],
      [7, 9],
      [12, -7],
      [18, 0],
      [39, 0]
    ],
    'tail3.up': [
      [0, 0],
      [8, -10],
      [13, 24],
      [19, 6],
      [26, 15],
      [34, 0],
      [39, 0]
    ],
    'tail2.side': [
      [0, 0],
      [8, 12],
      [13, -13],
      [20, -2],
      [27, 7],
      [34, 0],
      [39, 0]
    ],
    'tail3.side': [
      [0, 0],
      [10, 18],
      [15, -24],
      [22, -4],
      [29, 12],
      [36, 0],
      [39, 0]
    ]
  },
  拨球: {
    'earR.tilt': [
      [0, 0],
      [7, 13],
      [10, 9],
      [13, -13],
      [17, -1],
      [21, 9],
      [26, 0]
    ],
    'earL.tilt': [
      [0, 0],
      [8, 11],
      [12, 8],
      [15, -11],
      [19, 0],
      [23, 7],
      [26, 0]
    ],
    'earR.turn': [
      [0, 0],
      [7, -12],
      [11, -5],
      [15, 11],
      [20, 11],
      [26, 0]
    ],
    'earL.turn': [
      [0, 0],
      [8, -11],
      [12, -8],
      [17, 10],
      [21, 10],
      [26, 0]
    ],
    'tail2.up': [
      [0, 0],
      [7, 9],
      [13, -7],
      [18, 3],
      [26, 0]
    ],
    'tail3.up': [
      [0, 0],
      [8, -10],
      [14, 24],
      [19, 7],
      [26, 0]
    ],
    'tail3.side': [
      [0, 0],
      [10, 18],
      [15, -22],
      [21, -5],
      [26, 0]
    ]
  },
  扑蝶: {
    'earL.tilt': [
      [0, 0],
      [6, 8],
      [13, -7],
      [18, 9],
      [24, 5],
      [31, 0]
    ],
    'earL.turn': [
      [0, 0],
      [7, -9],
      [17, -6],
      [24, 7],
      [31, 0]
    ],
    'tail3.up': [
      [0, 0],
      [6, -10],
      [13, 8],
      [18, 22],
      [24, 6],
      [31, 0]
    ],
    'tail3.side': [
      [0, 0],
      [8, 14],
      [16, -18],
      [23, 9],
      [31, 0]
    ]
  }
}
// A guard key outside either end gives the first and last pose zero slope.
const tables = Object.fromEntries(
  Object.entries(scores).map(([id, tracks]) => [
    id,
    Object.entries(tracks).map(([key, rows]) => [key, [[-1, 0], ...rows, [rows.at(-1)[0] + 1, 0]]])
  ])
)
export const scored = Object.keys(tables)
export const follows = id =>
  id === '站立' || id === '伸腰' || id === '坐姿' || landGait(id) || Object.hasOwn(tables, id)

// In all three swats the right paw is about to lift. Load the opposite
// shoulder first, turn the pelvis against the reach, then let it unwind
// before the paw lands. Keep the keyed reach and the contact event intact.
function brace(p, t) {
  const plant = pulse(t, 0, 0.16, 0.47),
    reach = pulse(t, 0.13, 0.44, 0.76),
    release = pulse(t, 0.54, 0.73, 0.97)
  add(p, 'chest.x', 0.025 * plant + 0.012 * reach)
  add(p, 'chest.yaw', 2.4 * reach)
  add(p, 'hips.x', 0.019 * plant - 0.014 * release)
  add(p, 'hips.yaw', -3.8 * reach + 1.7 * release)
  add(p, 'hips.roll', -1.8 * (plant + 0.6 * reach))
  add(p, 'tail1.side', -10 * plant + 12 * reach - 5 * release)
}

// The held part of the stretch lasts almost a second. Sink onto each
// shoulder in turn without shifting either planted pad.
function stretch(p, t) {
  const lean = pulse(t, 12, 23, 35) - pulse(t, 27, 38, 50),
    deep = pulse(t, 12, 32, 51)
  add(p, 'chest.x', 0.046 * lean)
  add(p, 'chest.roll', -3.2 * lean)
  add(p, 'hips.x', -0.029 * lean)
  add(p, 'hips.yaw', 3.7 * lean)
  add(p, 'chest.z', 0.03 * deep)
  add(p, 'hips.z', -0.025 * deep)
  add(p, 'head.cant', 2.6 * lean)
  add(p, 'tail1.side', 13 * lean)
  add(p, 'tail2.side', 12 * (pulse(t, 15, 26, 38) - pulse(t, 30, 41, 54)))
  add(p, 'tail3.up', 19 * pulse(t, 34, 43, 56))
}

// The seated clip has two glances. The ribs follow the head by three
// frames, with the haunches at rest and a small last flick at the tip.
function seated(p, t) {
  const look = pulse(t, 11, 25, 44) - pulse(t, 44, 56, 77)
  add(p, 'chest.x', -0.027 * look)
  add(p, 'chest.yaw', -3.1 * look)
  add(p, 'chest.roll', -1.9 * look)
  add(p, 'tail2.side', 9 * look)
  add(p, 'tail3.side', 19 * (pulse(t, 24, 33, 47) - pulse(t, 52, 62, 76)))
  add(p, 'tail3.up', 17 * pulse(t, 20, 28, 41) + 12 * pulse(t, 53, 61, 72))
}

// Speed changes. swing lags the acceleration, bob lags swing: their difference
// points along the push, crosses zero and comes back as the recoil after it.
function inertia(d, p, calm) {
  const m = d.motor,
    // At a gallop the neck is low and stretched already: sitting back as deep as
    // out of a walk would fold it onto itself. The rest comes with the stop.
    room = d.id === '站立' ? 1 : 1 - 0.88 * smooth(0.25, 0.7, m.effort),
    push = press(m.swing, 0.6),
    recoil = press(m.swing - m.bob, 0.3),
    first = press((clamp(m.surge / 19, -1.1, 1.1) - m.bob) * 0.5, 0.45),
    launch = Math.max(0, push),
    brake = Math.max(0, -push)
  add(p, 'chest.z', 0.034 * launch - 0.085 * room * brake)
  add(p, 'hips.z', -0.034 * launch - 0.058 * brake)
  add(p, 'action.lean', 10 * launch - 13 * room * brake)
  // Tuck the chin into the stop, pop up out of it.
  add(p, 'action.chin', -0.04 * brake + 0.034 * Math.max(0, recoil) * (1 - launch))
  add(p, 'head.nod', -7 * recoil * (recoil < 0 ? room : 1))
  // The ears are thrown the other way, one a little ahead of its neighbour.
  add(p, 'earR.tilt', -19 * first * calm)
  add(p, 'earL.tilt', -19 * recoil * calm)
  add(p, 'tail1.up', 12 * brake - 5 * launch)
  add(p, 'tail2.up', -12 * recoil)
  add(p, 'tail3.up', -20 * recoil)
  // Eyes, then ears, then head. Steering already turns the other two.
  const seek = 15 * (m.look - m.rib) * calm
  add(p, 'earL.turn', seek)
  add(p, 'earR.turn', seek)
  add(p, 'tail3.side', -12 * (m.back - m.tip))
}

// A walk transfers weight twice per cycle. The shoulder rides over its
// planted paw a quarter turn after the hip. Behind a leading shoulder the
// pelvis rotates the other way. Keep the gaze steadier than the withers.
// Use distance phase, including on a turn in place, never display time.
function stepOver(d, p, calm) {
  const { phase, motor } = d,
    t = tau * phase,
    creep = d.id === '慢走',
    weight = smooth(0.09, 0.82, d.speed + Math.abs(motor.rate) * 0.32) * (creep ? 0.68 : 1),
    front = -Math.cos(t + 0.26) * weight,
    hind = Math.sin(t + 0.26) * weight,
    reach = Math.sin(t + 0.07) * weight,
    rise = Math.cos(2 * t - 0.37) * weight
  add(p, 'chest.x', 0.018 * front)
  add(p, 'hips.x', 0.026 * hind)
  add(p, 'chest.roll', 1.24 * front)
  add(p, 'hips.roll', 1.48 * hind)
  add(p, 'chest.yaw', -1.85 * reach)
  add(p, 'hips.yaw', 1.55 * reach)
  add(p, 'chest.z', 0.017 * Math.sin(2 * t - 0.52) * weight)
  add(p, 'hips.z', -0.012 * rise)
  add(p, 'head.lift', 0.012 * rise)
  add(p, 'head.cant', -0.92 * front)
  add(p, 'head.turn', 1.35 * reach)
  add(p, 'head.nod', 1.58 * weight * Math.sin(2 * t - 0.94) * calm)
  // Outside of the turn first, then counter the hips as the next paw lands.
  add(p, 'tail1.side', -9 * hind - 6 * motor.bend)
  add(p, 'tail2.side', -8 * Math.sin(t - 0.67) * weight)
}

// The two pairs push almost together at speed. Preserve a lead shoulder
// through the flight, then pass the impulse back as the forelegs fold.
function bound(d, p, w) {
  const t = tau * d.phase,
    lead = w * Math.sin(t + 0.46),
    trail = w * Math.sin(t - 0.69),
    flight = w * Math.cos(t + 0.16)
  add(p, 'chest.yaw', -3.75 * lead)
  add(p, 'hips.yaw', 3.1 * trail)
  add(p, 'chest.roll', 1.72 * trail)
  add(p, 'hips.roll', -1.52 * lead)
  add(p, 'head.turn', 2.85 * lead)
  add(p, 'head.cant', -1.15 * trail)
  add(p, 'chest.z', 0.034 * flight)
  add(p, 'hips.z', -0.036 * flight)
  add(p, 'tail.extend', 9 * w + 4 * flight)
}

function stride(d, p, calm) {
  const { phase, speed } = d
  if (d.id === '疾跑') {
    // The clip owns the big flaps. Part the two ears and let the tip trail.
    const w = smooth(3, 6.5, speed)
    bound(d, p, w)
    add(p, 'earL.tilt', -7 * w * beat(phase + 0.58, 0.3, 0.8) * calm)
    add(p, 'earR.tilt', -7 * w * beat(phase + 0.42, 0.3, 0.8) * calm)
    add(p, 'tail2.side', 6 * w * Math.sin(tau * phase - 0.6))
    add(p, 'tail3.side', 12 * w * Math.sin(tau * phase - 1.7))
    return
  }
  stepOver(d, p, calm)
  const { effort } = d.motor,
    amble = d.id === '慢走' ? 0.4 : 1,
    // Effort follows the speed late, and so the tail follows the body.
    w = amble * smooth(0.01, 0.23, effort) * smooth(0.86, 0.3, effort),
    // Livelier for some metres, then quieter. Distance needs no clock.
    mood = 0.35 + 0.65 * smooth(-0.5, 0.6, Math.sin(d.total * 0.7))
  // Each ear gives as the forepaw below it takes the load.
  const left = beat(phase - 0.25, 0.14, 0.55) * w * mood * calm,
    right = beat(phase - 0.75, 0.14, 0.55) * w * mood * calm
  add(p, 'earL.tilt', -8 * left)
  add(p, 'earR.tilt', -8 * right)
  add(p, 'earL.fold', 5 * left)
  add(p, 'earR.fold', 5 * right)
  // A strolling cat carries the tail up with a hook at the end. Creeping keeps
  // it low, a gallop streams it out, so the three gaits differ at a glance.
  add(p, 'tail.root', 14 * w)
  add(p, 'tail.extend', 16 * w)
  add(p, 'tail1.up', 24 * w)
  add(p, 'tail2.up', 27 * w)
  add(p, 'tail3.up', 8 * w)
  add(p, 'tail.tuck', (18 + 16 * mood * beat(phase - 0.1, 0.24, 0.8)) * w)
  add(p, 'tail3.side', 13 * w * mood * Math.sin(tau * phase - 1.9))
  // The eyes check the next foothold now and then. The head comes along late.
  const q = d.mood.focus,
    look = q.scan > 0 ? pulse(0.354 - q.scan, 0.05, 0.19, 0.35) * q.take * calm : 0
  add(p, 'head.turn', 5 * q.side * look)
  add(p, 'head.cant', 3 * q.side * look)
  add(p, q.side > 0 ? 'earL.tilt' : 'earR.tilt', 7 * look)
}

// The second after a stop, on the clock of the gaze: eyes up at once, trunk
// down and back, one ear, the other, and the tip of the tail once all is still.
function settle(q, p, calm) {
  if (q.settle > 0) {
    const t = 0.95 - q.settle,
      w = 0.8 + 0.5 * q.effort
    add(p, 'body.depth', 0.05 * w * pulse(t, 0.03, 0.15, 0.42))
    add(p, 'hips.z', -0.03 * w * pulse(t, 0.03, 0.17, 0.46))
    add(p, 'head.nod', 5 * w * pulse(t, 0.16, 0.36, 0.78))
    const right = calm * w * pulse(t, 0.12, 0.24, 0.58),
      left = calm * w * pulse(t, 0.24, 0.38, 0.8)
    add(p, 'earR.tilt', 13 * right)
    add(p, 'earR.stand', 0.07 * right)
    add(p, 'earL.tilt', 13 * left)
    add(p, 'earL.turn', 9 * left)
    add(p, 'earL.stand', 0.07 * left)
    const tip = w * pulse(t, 0.28, 0.6, 0.94)
    add(p, 'tail3.up', 16 * tip)
    add(p, 'tail.tuck', 30 * tip)
    add(p, 'tail3.side', 12 * tip)
  }
  // Out of breath: the flanks keep working while the paws are still.
  const heave = q.take * q.effort * Math.sin(q.breath)
  add(p, 'body.depth', 0.013 * heave)
  add(p, 'chest.z', 0.01 * heave)
  add(p, 'tail2.up', 4 * heave)
}

export function followThrough(d, p) {
  if (!follows(d.id)) return
  if (d.id === '伸腰') return stretch(p, d.t)
  if (d.id === '坐姿') return seated(p, d.t)
  // An ear already pricked at, or folded by, something keeps that meaning.
  const f = d.interest,
    calm = f ? 1 - clamp(Math.max(0.5 * f.w, f.fear ?? 0, 0.6 * Math.abs(f.ear ?? 0)), 0, 1) : 1
  const tracks = Object.hasOwn(tables, d.id) && tables[d.id]
  if (tracks) {
    brace(p, d.t / d.lib[d.id].end)
    for (const [key, rows] of tracks) {
      const v = sampleTrack(rows, d.t, key, 'auto')
      add(p, key, key.startsWith('ear') ? v * calm : v)
    }
    return
  }
  inertia(d, p, calm)
  if (landGait(d.id)) stride(d, p, calm)
  else settle(d.mood.focus, p, calm)
}
