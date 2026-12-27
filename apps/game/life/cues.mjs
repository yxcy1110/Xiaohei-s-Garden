// A pose runs on its own authoring timeline. The associated props and
// camera follow a piecewise clock anchored at named editor markers. Absent
// labels retain the original choreography in older files. No mesh or UI
// state enters this calculation.
export const bites = [25, 48]
const cues = {
  进食: [
    ['第一口', bites[0]],
    ['第二口', bites[1]]
  ],
  叼起: [['衔住', 20]],
  放球: [['放开', 19]],
  拨球: [['拨出', 11]],
  探爪: [
    ['一点', 22],
    ['二点', 38]
  ],
  扑蝶: [['探蝶', 15]],
  穿梭: [['穿过', 14]],
  引金: [
    ['引起', 15],
    ['托起', 39],
    ['散开', 51],
    ['落下', 61],
    ['绕爪', 74],
    ['归位', 112]
  ],
  翻金: [
    ['一拍', 22],
    ['二拍', 46],
    ['齐翻', 68]
  ],
  聚金: [
    ['落稳', 45],
    ['归拢', 51],
    ['按住', 72]
  ]
}
// 引金 was 64 frames long up to 0.5. Recordings and exported files of that
// length stay valid and only know the first four labels.
const earlier = { 引金: { end: 64, labels: 4 } }
export const earlierEnd = id => (Object.hasOwn(earlier, id) ? earlier[id].end : null)

export function effectClock(id, motion) {
  if (!Object.hasOwn(cues, id)) return null
  const table = motion.end === earlierEnd(id) ? cues[id].slice(0, earlier[id].labels) : cues[id]
  const knots = [[0, 0]]
  let shifted = false
  for (const [label, base] of table) {
    const matches = motion.markers?.filter(([, name]) => name === label) ?? []
    if (matches.length > 1) throw Error('「' + label + '」标记重复，请只保留一个')
    const at = matches[0]?.[0] ?? base
    if (at <= knots.at(-1)[0] || at >= motion.end)
      throw Error('请把「' + label + '」放在上一处互动之后、动作结束之前')
    knots.push([at, base])
    if (at !== base) shifted = true
  }
  if (!shifted) return null
  knots.push([motion.end, motion.end])
  return knots
}
export function phaseAt(knots, t) {
  // Five additions of 0.2 can miss an integer boundary by a few ulps.
  const frame = Math.round(t)
  if (Math.abs(frame - t) < 1e-8) t = frame
  if (!knots) return t
  for (let i = 1; i < knots.length; i++) {
    const [end, b] = knots[i]
    if (t > end) continue
    const [start, a] = knots[i - 1]
    return a + (b - a) * ((t - start) / (end - start))
  }
  return t
}

// A held tongue produces one ripple. Pick the strongest key on each
// stroke and re-arm only after the tongue has withdrawn far enough.
export function lapFrames(motion) {
  const taps = []
  let peak = 0
  for (const [at, value] of motion.expressions['mouth.tongue'] || []) {
    if (value < 45) peak = 0
    if (value < 85 || value <= peak) continue
    if (!peak) taps.push(at)
    else taps[taps.length - 1] = at
    peak = value
  }
  return taps
}
