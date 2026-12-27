// Every chapter of the films, played without a page. A change to the senses,
// the weather or a motion that moves a moment out of its chapter shows here in
// seconds instead of after a night of rendering.
import test from 'node:test'
import assert from 'node:assert/strict'
import { runInThisContext } from 'node:vm'
import { director } from '#tools/media/director.mjs'
import { films } from '#tools/media/reel.mjs'
import { rehearsal, rehearse } from '#tests/support/film-day.mjs'

for (const film of films)
  test(film.title + '：每个登记的时刻都真的发生', () => {
    const rows = rehearse([film.key])
    assert.equal(rows.length, film.chapters.length)
    const missed = rows.flatMap(r =>
      r.beats.filter(q => !q.ok).map(q => `${r.id} ${q.fact} ${q.want}→${q.at}`)
    )
    assert.deepEqual(missed, [])
  })

test('导演只靠送进页面的文字工作，重复开拍结果相同', () => {
  const { w } = rehearsal(),
    // Outside the module, as in the page: nothing imported is within reach.
    stage = runInThisContext(`(${director})`)(w),
    [fresh, known] = ['轻轻探爪', '一团纸'].map(id => films[1].chapters.find(c => c.id === id))
  const take = (c, end) => {
    stage.open(c)
    const row = stage.run(0, end)
    return [stage.log(), row]
  }
  const first = take(fresh, 160)
  // A kitten that has just learnt what paper is, in between. The next take of
  // the first chapter must meet it for the first time again.
  const later = take(known, 160)
  assert.deepEqual(take(fresh, 160), first)
  const acts = ([log]) => log.map(row => row[1])
  assert.ok(acts(first).includes('动作 探爪') && !acts(first).includes('动作 拨球'))
  assert.ok(acts(later).includes('动作 拨球') && !acts(later).includes('动作 探爪'))
  assert.throws(() => stage.open({ ...fresh, cue: { act: '没有这个动作' } }), /未到达镜头起点/)
})

test('没写来访的章节由玩家带路，写了的才自己拿主意，本事都和开门时一样', () => {
  const { w, stage } = rehearsal(),
    { life } = w.env
  for (const c of films.flatMap(f => f.chapters).filter(c => c.example == null && !c.cue && !c.lead)) {
    stage.open(c)
    life.begin(c.life?.seed ?? 1, true)
    const { skills } = life.start()
    assert.ok(skills > 0)
    stage.open(c)
    assert.equal(life.start().skills, skills, c.id)
    assert.equal(life.q.auto, c.life ? (c.life.auto ?? true) : false, c.id)
  }
})
