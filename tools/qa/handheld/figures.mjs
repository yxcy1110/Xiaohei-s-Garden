// Shared by the page on the phone and by the tests. Numbers in, numbers and
// sentences out. Nothing here touches a page, a file or a clock.
//
// The sentences say what was counted and what to compare next. A page can't see
// how busy a processor is or how warm, so none of them names a cause.
export const schema = 1
// Steps of the simulation in a second at full speed, HZ in core/time.mjs.
export const fullSpeed = 120

// A 60 Hz display holds a picture for 16.7, 33.3 or 50.0 ms and the clock of a
// page wavers by a tenth. Half a millisecond keeps whole steps on one side.
const slack = 0.5
export const reaches = (ms, limit) => ms + slack >= limit

// Nearest rank, so every figure is a gap that really occurred.
export const quantile = (sorted, share) =>
  sorted.length ? sorted[Math.max(0, Math.ceil(sorted.length * share) - 1)] : 0

const round = (v, digits = 1) => +v.toFixed(digits)
const total = list => {
  let sum = 0
  for (const v of list) sum += v
  return sum
}
const pace = (frames, ms) => (ms > 0 ? (1000 * frames) / ms : 0)

// Bars for the little chart. Each gap belongs to the bar it began in.
const bars = 30
export function stripes(gaps) {
  const span = total(gaps)
  if (!span) return []
  const width = Math.max(1000, span / bars),
    out = []
  let at = 0
  for (const gap of gaps) {
    const i = Math.min(bars - 1, Math.floor(at / width))
    const bar = (out[i] ??= { frames: 0, ms: 0, worst: 0 })
    bar.frames++
    bar.ms += gap
    bar.worst = Math.max(bar.worst, gap)
    at += gap
  }
  // A long gap can step over a whole bar. The one before it tells that story.
  const kept = out.filter(Boolean)
  // The last moments are too short for a pace of their own.
  if (kept.length > 1 && kept.at(-1).ms < width * 0.4) {
    const rest = kept.pop(),
      last = kept.at(-1)
    last.frames += rest.frames
    last.ms += rest.ms
    last.worst = Math.max(last.worst, rest.worst)
  }
  return kept.map(b => [round(pace(b.frames, b.ms)), round(b.worst)])
}

// The pace of the first and of the last third. The average alone would hide a
// garden that slows down over minutes.
function ends(gaps, span) {
  if (span < 20000) return null
  const third = span / 3
  let at = 0,
    first = 0,
    firstMs = 0,
    last = 0,
    lastMs = 0
  for (const gap of gaps) {
    if (at < third) {
      first++
      firstMs += gap
    } else if (at >= 2 * third) {
      last++
      lastMs += gap
    }
    at += gap
  }
  return [round(pace(first, firstMs)), round(pace(last, lastMs))]
}

// A garden may draw on every second turn or on three out of four, and a screen
// may offer no more than 30 or 45 turns. Such gaps can reach 33 ms without
// anything being dropped. A long gap counts as out of step when the page itself
// got a turn late or when the gap is more than one turn beyond the usual one.
//
// `owed` is a rough guess, for how many of these the garden may still have been
// at work on the picture before when the last turn they missed came by. It holds
// the time of that callback against the gap less one turn. When that picture was
// really drawn or shown is not known to a page. The second number is how many
// had such a time at all, which can be fewer than there are in `astray`.
function astray(gaps, waits, calls, usual) {
  if (waits.length !== gaps.length || !gaps.length) return { astray: null, owed: null }
  // The shortest waits show what the screen offers. A callback that comes in
  // right after a stall is shorter still, but rare.
  const beat = quantile(Float64Array.from(waits).sort(), 0.1)
  let over33 = 0,
    over50 = 0,
    own = 0,
    known = 0
  gaps.forEach((gap, i) => {
    if (!reaches(gap, 33)) return
    if (waits[i] <= 1.4 * beat && gap <= usual + 1.4 * beat + slack) return
    over33++
    if (reaches(gap, 50)) over50++
    if (!(calls[i] >= 0)) return
    known++
    if (reaches(calls[i], gap - beat)) own++
  })
  return { astray: [over33, over50], owed: [own, known] }
}

// The middle, 95 in a hundred and how many there were. What was not read is NaN.
// A clock too coarse to tell gives zeros, which is no reading either.
function digest(values) {
  const known = Float64Array.from(values)
    .filter(v => v >= 0)
    .sort()
  const middle = round(quantile(known, 0.5))
  return middle > 0 ? [middle, round(quantile(known, 0.95)), known.length] : null
}

export function summarize(run) {
  const { gaps, works = [], waits = [], calls = [], trips = [], left = 0, tasks = null, turns = 0 } = run
  const sorted = Float64Array.from(gaps).sort(),
    used = Float64Array.from(works).sort(),
    span = total(sorted)
  const middle = quantile(used, 0.5),
    call = digest(calls),
    trip = digest(trips),
    late = astray(gaps, waits, calls, quantile(sorted, 0.5))
  return {
    seconds: round(span / 1000),
    frames: sorted.length,
    fps: round(pace(sorted.length, span)),
    p50: round(quantile(sorted, 0.5)),
    p95: round(quantile(sorted, 0.95)),
    worst: round(quantile(sorted, 1)),
    over33: sorted.filter(v => reaches(v, 33)).length,
    over50: sorted.filter(v => reaches(v, 50)).length,
    astray: late.astray,
    owed: call && late.owed,
    call,
    trip: trip && [...trip, left],
    tasks: tasks && [tasks[0], round(tasks[1])],
    turns: round(pace(turns, span)),
    // No garden is drawn in a third of a millisecond. Such a reading means the
    // watcher ran ahead of the game and has seen nothing of its work.
    work: middle >= 0.4 ? [round(middle), round(quantile(used, 0.95))] : null,
    ends: ends(gaps, span),
    bars: stripes(gaps)
  }
}

// Records come back from the browser's storage or from a file somebody picked.
// Copy the known fields only. Anything else never reaches the page. Whatever an
// older record doesn't know stays unknown and is not taken for a zero.
const dials = {
  quality: '分辨率',
  distance: '植被视距',
  lighting: '光影细节',
  particles: '雨雪密度',
  reflections: '水面倒影'
}
const amount = v => Number.isFinite(v) && v >= 0 && v < 1e7
const text = (v, length = 12) =>
  typeof v === 'string'
    ? Array.from(v.replace(/[\p{C}<>]/gu, ''))
        .slice(0, length)
        .join('')
    : ''
const list = (v, length) => (Array.isArray(v) && v.length === length && v.every(amount) ? [...v] : null)
export function accept(raw) {
  if (!raw || typeof raw !== 'object' || raw.schema !== schema) return null
  const out = { schema }
  for (const key of ['seconds', 'frames', 'fps', 'p50', 'p95', 'worst', 'over33', 'over50', 'turns']) {
    if (!amount(raw[key])) return null
    out[key] = raw[key]
  }
  if (!out.frames || !out.seconds) return null
  for (const key of ['no', 'pauses', 'losses', 'restarts', 'blanks', 'blankMax', 'blankSum', 'blankLost'])
    out[key] = amount(raw[key]) ? raw[key] : 0
  for (const key of ['late', 'poses', 'lost', 'rate', 'workers'])
    out[key] = amount(raw[key]) ? raw[key] : null
  // The first records only knew whether any of them had started.
  if (raw.helpers === false) out.workers ??= 0
  for (const key of ['astray', 'work', 'ends', 'canvas', 'canvasLow', 'owed', 'tasks'])
    out[key] = list(raw[key], 2)
  out.call = list(raw.call, 3)
  out.trip = list(raw.trip, 4)
  out.bars = Array.isArray(raw.bars)
    ? raw.bars
        .map(b => list(b, 2))
        .filter(Boolean)
        .slice(0, bars)
    : []
  out.code = text(raw.code, 8)
  out.label = text(raw.label)
  out.physics = ['on', 'off', 'mixed'].includes(raw.physics) ? raw.physics : ''
  out.stop = ['still', 'lost'].includes(raw.stop) ? raw.stop : ''
  out.quality = text(raw.quality)
  out.switched = raw.switched === true
  out.dials = {}
  for (const key of Object.keys(dials)) if (amount(raw.dials?.[key])) out.dials[key] = raw.dials[key]
  if (typeof raw.dials?.shade === 'boolean') out.dials.shade = raw.dials.shade
  return out
}

// ---- words ----------------------------------------------------------------------
const num = (v, digits = 1) => String(round(v, digits))
export const ms = v => num(v) + ' 毫秒'
const share = (part, whole) => {
  const v = whole ? (100 * part) / whole : 0
  return v && v < 0.1 ? '占不到 0.1%' : '占 ' + num(v) + '%'
}
const perMinute = (n, r) => (n * 60) / r.seconds
const size = c => c[0] + ' × ' + c[1]
const missing = '没读到'
export const title = r => (r.label ? r.label + ' · ' : '') + (r.no ? '第 ' + r.no + ' 次' : '这一次')
const physicsNames = { on: '开着', off: '关着', mixed: '中途换过' }

// The longest time without a new picture, whichever list it went into. The first
// records kept no length of the gaps beyond three seconds.
export const longest = r => Math.max(r.worst, r.blankMax, r.blanks ? 3000 : 0)
export const longestText = r =>
  r.blanks && !r.blankMax
    ? '超过 3 秒'
    : longest(r) < 1000
      ? ms(longest(r))
      : num(longest(r) / 1000, longest(r) < 10000 ? 2 : 1) + ' 秒'
const steps = r => (r.poses ? r.poses / r.seconds : null)

export const method = [
  '数的是小院每次画完的节奏，不能证明每一张都亮到了屏幕上。',
  '一帧用时从浏览器开始这一帧算到小院画完，只是估算，排队和各种等待都在里面。',
  '网页看不到处理器和显卡有多忙，也量不到温度。'
]

// What the garden was like. Shown on the card and, with more below, as text.
export function setting(r) {
  const pose = steps(r)
  return [
    ['软体物理', physicsNames[r.physics] ?? missing],
    ['画质', (r.quality || missing) + (r.switched ? '，中途换过' : '')],
    ['画布', !r.canvas ? missing : size(r.canvas) + (r.canvasLow ? '，最小到过 ' + size(r.canvasLow) : '')],
    [
      '每秒算完动作',
      pose === null
        ? missing
        : num(pose) + ' 步' + (r.rate ? '，满速 ' + num((fullSpeed * r.rate) / 100) + ' 步' : '')
    ],
    [
      '丢掉的时间',
      r.lost === null
        ? missing
        : num(r.lost, 2) + ' 秒' + (r.blankLost ? '，长间隔里另丢 ' + num(r.blankLost, 2) + ' 秒' : '')
    ],
    [
      '姿势当场补算',
      r.poses && r.late !== null ? num(r.late, 0) + ' 次，' + share(r.late, r.poses) : missing
    ],
    ['后台帮手', r.workers === null ? missing : r.workers ? r.workers + ' 个就绪' : '0 个，没有启动'],
    [
      '一帧用时估算',
      r.work ? '一半在 ' + num(r.work[0]) + ' 毫秒内，95% 在 ' + ms(r.work[1]) + '内' : '没有有效计时'
    ]
  ]
}
// Which side to look at next. Folded away on the card, and four lines are few
// enough to be read out over the phone.
export function clues(r) {
  const spread = ([half, most, n], unit) =>
    '一半在 ' + num(half) + ' 毫秒内，95% 在 ' + ms(most) + '内，' + n + ' ' + unit
  const { call, trip, tasks, owed, astray } = r
  // All of them, those that can be looked into, and the guess about these.
  const late = (all, [own, known]) => {
    if (!all) return '没有跳出节奏的'
    if (!known) return all + ' 次，都查不到上一帧处理了多久'
    const guess = '估计其中 ' + own + ' 次小院可能还在处理上一帧'
    return known < all ? '共 ' + all + ' 次，能查到 ' + known + ' 次，' + guess : all + ' 次，' + guess
  }
  const rows = [
    ['小院每帧处理', call ? spread(call, '帧') : missing],
    [
      '姿势往返后台',
      trip ? spread(trip, '次') + (trip[3] ? '，另有 ' + trip[3] + ' 次没算进去' : '') : missing
    ],
    [
      '网页腾不出手',
      !tasks ? missing : tasks[0] ? tasks[0] + ' 次 50 毫秒以上，最长 ' + ms(tasks[1]) : '没有 50 毫秒以上的'
    ]
  ]
  if (owed && astray) rows.push(['晚到的画面', late(astray[0], owed)])
  return rows
}
export const meaning = [
  '每帧处理从小院接手这一帧算到画完，往返从姿势交给后台算到网页收回来。中间的等待都在里面，不是处理器的占用。晚到的画面只拿上一帧处理了多久来粗略估计，看不到它真正画好和刷新的时刻，对得上也不代表就是原因。',
  '想找原因，一次只换一样再测。关掉软体物理，看每帧处理少不少。画质降一档，看晚到的画面少不少。'
]
// Only shown next to a line that has nothing to say.
const blanksHint = '没读到的，可能是没开手持优化、后台没启动、浏览器没有这项，或者小结是以前存下的。'
export const explain = r => [
  ...meaning,
  ...(clues(r).some(([, value]) => value === missing) ? [blanksHint] : [])
]
export function details(r) {
  const known = Object.entries(dials)
    .filter(([key]) => key in r.dials)
    .map(([key, name]) => name + ' ' + r.dials[key] + '%')
  if ('shade' in r.dials) known.push('日光阴影' + (r.dials.shade ? '开' : '关'))
  const over = (n, own) =>
    n + ' 次，' + share(n, r.frames) + (own != null && own < n ? '，其中 ' + (n - own) + ' 次合着节奏' : '')
  const rows = [
    ['量了', num(r.seconds) + ' 秒，' + r.frames + ' 张画面'],
    ['每秒画面', num(r.fps) + ' 张'],
    ['一半的间隔在', ms(r.p50) + '以内'],
    ['95% 的间隔在', ms(r.p95) + '以内'],
    ['33 毫秒以上', over(r.over33, r.astray?.[0])],
    ['50 毫秒以上', over(r.over50, r.astray?.[1])],
    ['最长一次', longestText(r)],
    ['网页每秒轮到', num(r.turns) + ' 次'],
    ...setting(r),
    ...clues(r)
  ]
  if (r.ends) rows.push(['开头和结尾', '每秒 ' + num(r.ends[0]) + ' 张，后来 ' + num(r.ends[1]) + ' 张'])
  if (known.length) rows.push(['画质各项', known.join('，')])
  if (r.pauses) rows.push(['中间停过', r.pauses + ' 次，没算进去'])
  if (r.losses) rows.push(['画面丢失过', r.losses + ' 次'])
  if (r.blanks)
    rows.push([
      '超过 3 秒的间隔',
      r.blanks +
        ' 次，' +
        (r.blankMax ? '最长 ' + longestText(r) + '，一共 ' + num(r.blankSum / 1000) + ' 秒' : '长度没记下') +
        '，没算进每秒画面'
    ])
  if (r.restarts) rows.push(['小院的计数', '重开过 ' + r.restarts + ' 次，那一下没算'])
  if (r.code) rows.push(['页面编号', r.code])
  return rows
}
// One readable file. The last line is the same record for the page to read back.
export const letter = r =>
  [
    '小院流畅度小结 ' + title(r),
    ...details(r).map(row => row.join(' ')),
    ...method,
    meaning[0],
    JSON.stringify(r)
  ].join('\n') + '\n'
export function readBack(source) {
  if (typeof source !== 'string' || source.length > 65536) return null
  const line = source
    .split(/\r?\n/)
    .reverse()
    .find(row => row.startsWith('{'))
  try {
    return accept(JSON.parse(line))
  } catch {
    return null
  }
}

// ---- judgement --------------------------------------------------------------------
export const shortest = 5 // seconds that say something at all
// The page had more turns than the garden took.
const skips = r => r.turns >= 1.2 * r.fps
// Gaps of 33 and 50 ms that are out of step. A record from before that was kept
// only shows by its spread whether the garden left out turns at an even pace.
function stumbles(r) {
  if (r.astray) return r.astray
  const even = skips(r) && r.p95 <= r.p50 + 1200 / r.turns
  return [even ? 0 : r.over33, even && reaches(r.p50, 50) ? 0 : r.over50]
}
// One change at a time is all a page can offer in search of a cause.
function next(r) {
  if (r.switched || r.physics === 'mixed') return '这次中途换过设置，先固定住再测一次。'
  if (r.physics === 'on') return '下次只换一样，比如关掉软体物理，看看数字变多少。'
  if (r.quality !== '轻量') return '下次只换一样，比如画质降一档，看看数字变多少。'
  return '换个时候再测一次，看看数字稳不稳。'
}
export function verdict(r) {
  const notes = []
  if (r.blanks)
    notes.push(
      '有 ' +
        r.blanks +
        ' 次超过 3 秒没有新画面' +
        (r.blankMax ? '，最长 ' + longestText(r) : '') +
        '。没收到切走或暂停的消息，分不出是卡住了还是手机睡着了。'
    )
  if (r.stop)
    notes.push(
      (r.stop === 'lost' ? '画面丢失后没有恢复' : '等不到新画面') + '，实测提前结束，后面的情况不知道。'
    )
  if (notes.length)
    return { level: 'gap', word: r.stop === 'lost' ? '画面没恢复' : '有过长间隔', note: notes.join('') }
  if (r.seconds < shortest)
    return { level: 'short', word: '玩得太短', note: '多玩一会儿再看，数字才靠得住。' }

  const [late, stalls] = stumbles(r),
    part = late / r.frames,
    often = perMinute(stalls, r)
  const steady = part < 0.01 && often <= 2
  let level = 'mixed'
  if (steady && r.fps >= 50) level = 'smooth'
  else if (steady && r.fps >= 25) level = 'even'
  else if (r.fps < 40 || part >= 0.1 || often >= 30) level = 'slow'

  if (level === 'even' && skips(r))
    notes.push(
      '网页每秒轮到 ' + num(r.turns) + ' 次，小院隔着画了 ' + num(r.fps) + ' 张。合着这个节奏的间隔不算掉帧。'
    )
  else if (level === 'even')
    notes.push(
      '网页每秒也只轮到 ' +
        num(r.turns) +
        ' 次。可能是屏幕或省电的上限，也可能张张都晚一点，这里分不出来。' +
        (r.quality === '轻量' ? '' : '画质降一档再测，张数不变就更像是上限。')
    )
  if (r.lost > 0.01 * r.seconds) notes.push('小院的时钟丢掉了 ' + num(r.lost, 2) + ' 秒，动作比真实时间慢。')
  if (r.ends && r.seconds >= 60 && r.ends[1] < r.ends[0] * 0.9)
    notes.push(
      '开头每秒 ' + num(r.ends[0]) + ' 张，结尾 ' + num(r.ends[1]) + ' 张。歇一会儿再测一次，看看会不会回来。'
    )
  if (level === 'mixed' || level === 'slow') notes.push(next(r))
  const word = { smooth: '很顺', even: '没有长停顿', mixed: '偶尔停顿', slow: '停顿明显' }[level]
  return { level, word, note: notes.join('') }
}

// Counts go by the minute, so a short run and a long one can stand side by side.
const measures = [
  ['每秒画面', r => r.fps, 1, 0.03, 1, v => num(v) + ' 张'],
  ['95% 的间隔', r => r.p95, 1, 0.05, -1, ms],
  ['33 毫秒以上', r => perMinute(r.over33, r), 2, 0.1, -1, v => '每分钟 ' + num(v, 0) + ' 次'],
  ['50 毫秒以上', r => perMinute(r.over50, r), 2, 0.1, -1, v => '每分钟 ' + num(v, 0) + ' 次'],
  ['最长一次', longest, 9, 0.15, -1, (v, r) => longestText(r)],
  ['超过 3 秒', r => r.blanks, 0, 0, -1, v => v + ' 次'],
  ['每秒算完动作', steps, 1, 0.02, 1, v => num(v) + ' 步'],
  ['丢掉的时间', r => r.lost && perMinute(r.lost, r), 0.1, 0.1, -1, v => '每分钟 ' + num(v, 2) + ' 秒'],
  [
    '姿势当场补算',
    r => (r.poses && r.late !== null ? (100 * r.late) / r.poses : null),
    0.5,
    0.1,
    -1,
    v => num(v) + '%'
  ],
  // Only an estimate, so it goes up or down and is never better or worse. The
  // same goes for a time with every wait in it.
  ['一帧用时估算', r => r.work?.[0], 0.5, 0.08, 0, ms],
  ['小院每帧处理', r => r.call?.[0], 0.5, 0.08, 0, ms]
]
export function compare(now, before) {
  const rows = []
  for (const [name, read, least, part, way, show] of measures) {
    const a = read(before),
      b = read(now)
    // Where a single one matters, two zeros need no row.
    if (a == null || b == null || (!least && !a && !b)) continue
    const step = b - a
    // Two runs of the same page never agree to the digit.
    const change = Math.abs(step) <= Math.max(least, part * a) ? 0 : Math.sign(step),
      sense = change * way || 0
    const word = (way ? ['差了', '差不多', '好了'] : ['少了', '差不多', '多了'])[(way ? sense : change) + 1]
    rows.push({ name, before: show(a, before), now: show(b, now), sense, word })
  }
  const other = []
  if (now.physics !== before.physics) other.push('软体物理')
  if (now.quality !== before.quality || JSON.stringify(now.dials) !== JSON.stringify(before.dials))
    other.push('画质')
  if (now.rate !== null && before.rate !== null && now.rate !== before.rate) other.push('动作速度')
  if (String(now.canvas) !== String(before.canvas)) other.push('画布')
  if (Math.max(now.seconds, before.seconds) > 2 * Math.min(now.seconds, before.seconds)) other.push('时长')
  return { rows, note: other.length ? '两次的' + other.join('、') + '不一样，差别不全是页面带来的。' : '' }
}
