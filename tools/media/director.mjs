// Runs one chapter of a film in the real garden: puts the kitten where the
// chapter begins, lets the day go on until the cue, then feeds the inputs and
// moves the lens. Everything goes through the recorder's own entry points, so
// a film can do nothing that a player or a replay could not.
//
// The function is sent to the page as text and must not reach outside itself.
// It draws nothing. The same code runs without a page for the timetable.
export function director(w) {
  const { kit: k, rig, env, tape } = w,
    unit = 3.24,
    rad = Math.PI / 180
  const seasons = () => env.canopy.seasons
  let c = null,
    was = null,
    log = []

  const ease = (from, to, n) => {
    const s = Math.min(1, Math.max(0, (n - from) / Math.max(1, to - from)))
    return s * s * (3 - 2 * s)
  }

  // ---- what happens ------------------------------------------------------
  // A chapter is checked by facts, not by looks: poses on display, contacts
  // from the list of deeds and turns of the weather, each with its frame.
  function state() {
    const { q } = env.life,
      { fall, ice, orchard } = seasons(),
      { air } = env
    return {
      act: k.st.id,
      t: k.st.t,
      deed: q.deedNo,
      gusts: fall.gusts,
      cracks: ice.serial,
      // Those that lay there when the chapter began are older.
      drops: Math.max(0, ...orchard.fruit.filter(f => f.age < 2).map(f => +f.id.split('-')[1])),
      lamps: air.glow > 0.5,
      night: air.night > 0.85,
      haze: air.haze > 0.4,
      rain: air.rain > 0.3,
      crown: Math.hypot(k.st.x - 7.2 / unit, k.st.z - 4 / unit) < 2 && k.st.y > 1.6,
      carried: !!q.toy?.carried
    }
  }
  const turns = [
    ['lamps', '点灯', '熄灯'],
    ['night', '入夜', '天亮'],
    ['haze', '起雾', '雾散'],
    ['rain', '下雨', '雨停'],
    ['crown', '到桥顶', ''],
    ['carried', '球在嘴里', '球放下']
  ]
  const counts = [
    ['gusts', '卷叶'],
    ['cracks', '裂冰'],
    ['drops', '落果']
  ]
  function watch(n) {
    const now = state()
    const say = fact => log.push([n, fact])
    if (now.act !== was.act || (now.act === '跳跃' && now.t < was.t)) say('动作 ' + now.act)
    for (const e of env.life.q.deeds) if (e.n > was.deed) say('接触 ' + e.act)
    for (const [key, up, down] of turns) {
      const word = now[key] ? up : down
      if (now[key] !== was[key] && word) say('环境 ' + word)
    }
    for (const [key, name] of counts) if (now[key] > was[key]) say('环境 ' + name)
    was = now
  }

  // ---- the beginning -----------------------------------------------------
  // Everything in a cue has to be true at once.
  const signs = {
    act: v => k.st.id === v,
    task: v => env.life.q.task?.id === v,
    stage: v => env.life.q.task?.stage === v,
    place: v => env.life.q.task?.trip?.place === v,
    kind: v => env.life.q.task?.kind === v,
    // Half a second before a fruit lets go of its twig.
    fruit: v => seasons().orchard.next >= 0 === v,
    near: ([x, z, r]) => Math.hypot(k.st.x * unit - x, k.st.z * unit - z) < r
  }
  const ready = cue => Object.entries(cue).every(([key, v]) => signs[key](v))
  function open(chapter) {
    c = chapter
    tape.stop(false)
    // A finished take hands the lead back on the next step. Let it do so now.
    w.control?.settle?.()
    if (c.example != null) tape.preview(c.example)
    else {
      k.reset(c.spot)
      // A visit like the one the page opens, with all that the kitten has learnt
      // by now. It has a mind of its own only where the chapter says so.
      const { seed = 1, needs, turn = 0, auto = !!c.life, coin, coins } = c.life || {}
      env.life.begin(seed, auto)
      const visit = { ...env.life.start(), turn, coin, coins }
      tape.init({
        ...tape.snapshot(),
        soft: 0.71,
        enabled: true,
        delay: 0,
        name: '自然',
        track: true,
        values: {},
        style: c.style || '绘本',
        buddy: c.buddy || '伴行',
        life: visit,
        weather: {
          direction: c.from ?? 23,
          preset: c.weather || '晴夏',
          season: c.season || '随天气',
          time: c.time || '随天气',
          cycle: false,
          power: c.wind ?? 0.86
        }
      })
      if (needs) Object.assign(env.life.q.needs, needs)
    }
    lens(0)
    // Off camera the same simulation runs on: a walk to the bowl, a ball that
    // is still in the air. Nothing is set down in the middle of an action.
    for (let n = -(c.lead || 0); n < 0; n++) beat(n)
    for (let i = 0; c.cue && !ready(c.cue); i++) {
      if (i >= 4800) throw Error('未到达镜头起点 ' + c.id)
      w.step(1, {})
    }
    was = state()
    log = [[0, '动作 ' + was.act]]
  }

  // ---- one frame ---------------------------------------------------------
  // Paces ahead of the kitten and to its left, and a height above its paws.
  function beside([ahead, side, up = 0]) {
    const { x, y, z, yaw } = k.st,
      s = Math.sin(yaw),
      o = Math.cos(yaw)
    return { x: x + ahead * s + side * o, y: y + up, z: z + ahead * o - side * s }
  }
  // Out of a hand beside the lens, through the same door as the player's.
  function toss([kind, to, hand, power = 0.3]) {
    const { q } = env.life,
      n = q.giftNo
    tape.event('offer', [{ kind, ...beside(to), power, source: 'player', from: beside(hand) }])
    if (q.giftNo === n) throw Error(c.id + ' 没有接住投放的' + kind)
  }
  function beat(n) {
    for (const [at, type, ...args] of c.events || [])
      if (n === at) type === 'toss' ? toss(args) : tape.event(type, args)
    const cam = rig.yaw
    // [from, heading, speed], each until the next. No speed stands still.
    const [, heading, speed] = (c.moves || []).findLast(row => n >= row[0]) || []
    if (!speed) return w.step(5, { cam })
    const a = heading * rad
    w.step(5, { x: Math.sin(a), z: Math.cos(a), fast: speed > 1, slow: speed < 1, cam })
  }
  function lens(n) {
    const rows = c.path || [
      [0, ...c.lens],
      [c.count - 1, ...(c.end || c.lens)]
    ]
    let i = 0
    while (i < rows.length - 2 && n >= rows[i + 1][0]) i++
    const [from, ...a] = rows[i],
      [to, ...b] = rows[i + 1] || rows[i],
      s = ease(from, to, n),
      mix = j => (a[j] || 0) + ((b[j] || 0) - (a[j] || 0)) * s
    rig.yaw = mix(0) * rad
    rig.angle = mix(1) * rad
    // Equal ratios look like an even approach, from the whole garden down.
    rig.zoom = a[2] * Math.pow(b[2] / a[2], s)
    rig.pan = mix(3)
    for (const [amount, up, top, fall, end] of c.raise || [])
      rig.pan += amount * ease(up, top, n) * (1 - ease(fall, end, n))
  }
  function frame(n) {
    lens(n)
    beat(n)
    watch(n)
  }
  function read() {
    const { q } = env.life
    return {
      id: k.st.id,
      t: k.st.t,
      h: k.s.body.h,
      x: k.st.x * unit,
      z: k.st.z * unit,
      yaw: k.st.yaw / rad,
      focus: k.d.mood.focus.focus,
      flip: k.s.volume().flipped,
      task: q.task ? q.task.id + ' ' + q.task.stage : '',
      gifts: q.gifts
        .filter(g => !g.taken)
        .map(g => [g.kind, g.x * unit, g.z * unit, g.lift, g.settled, g.wet ? 1 : 0])
    }
  }
  // Up to the frame before `end`, without a picture.
  function run(from, end) {
    for (let n = from; n < end; n++) frame(n)
    return read()
  }
  return { open, frame, run, read, log: () => log }
}

// Frames named in the script against the frames in which it really happened.
// Every beat takes the first unused fact of its name, in order.
export function compare(beats = [], log, slack = 12) {
  const rest = [...log]
  return beats.map(([want, fact]) => {
    const i = rest.findIndex(row => row[1] === fact),
      at = i < 0 ? null : rest[i][0]
    if (i >= 0) rest.splice(0, i + 1)
    return { fact, want, at, ok: at != null && Math.abs(at - want) <= slack }
  })
}
