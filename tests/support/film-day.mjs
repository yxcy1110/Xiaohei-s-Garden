// The films without a page. Same director, controller, senses, things and
// weather as in the recording. Light by default: poses are not solved, since the
// timing of a chapter does not depend on the shape of the fur. `soft` runs the
// whole body as well and takes about ten times as long.
//   node tests/support/film-day.mjs [--soft] [岛 互动 章节 …]
import assert from 'node:assert/strict'
import { garden } from '#tests/support/replay-garden.mjs'
import { compare, director } from '#tools/media/director.mjs'
import { films } from '#tools/media/reel.mjs'
import { isMain } from '#tools/lib/paths.mjs'

export function rehearsal({ soft = false } = {}) {
  const { w } = garden({ delay: 0, auto: false }),
    { s, pipe } = w.kit
  w.step = (n = 1, keys = {}) => {
    for (let i = 0; i < n; i++) w.tape.tick(keys)
    return w.kit.st
  }
  if (!soft) {
    const toggle = s.toggle.bind(s)
    s.toggle = () => toggle(false)
    s.toggle(false)
    pipe.push = state => state
    s.tick = () => {}
  }
  return { w, stage: director(w) }
}
// Every chapter once, in the order of the films.
export function rehearse(wanted = [], options) {
  const { stage } = rehearsal(options)
  return films.flatMap(film => {
    let start = 0
    return film.chapters.flatMap(c => {
      const at = start
      start += c.count
      if (wanted.length && !wanted.includes(film.key) && !wanted.includes(c.id)) return []
      stage.open(c)
      for (let n = 0; n < c.count; n++) stage.frame(n)
      return {
        film: film.key,
        id: c.id,
        start: at,
        count: c.count,
        log: stage.log(),
        beats: compare(c.beats, stage.log())
      }
    })
  })
}

if (isMain(import.meta.url)) {
  const words = process.argv.slice(2),
    begun = performance.now(),
    rows = rehearse(
      words.filter(v => v !== '--soft'),
      { soft: words.includes('--soft') }
    )
  assert.ok(rows.length, '没有这个片名或章节')
  for (const r of rows) {
    const beats = r.beats.map(
      q => (q.ok ? '' : '✗ ') + q.fact + ' ' + q.want + (q.at === q.want ? '' : '→' + q.at)
    )
    console.log(r.film, String(r.start).padStart(4), r.id, r.count, '｜', beats.join('，'))
  }
  console.log(
    rows.length,
    '章',
    rows.reduce((n, r) => n + r.count, 0),
    '帧',
    Math.round(performance.now() - begun) / 1000,
    's'
  )
  const missed = rows.flatMap(r => r.beats.filter(q => !q.ok).map(q => r.id + ' ' + q.fact))
  assert.deepEqual(missed, [], '有时刻与分镜表对不上')
}
