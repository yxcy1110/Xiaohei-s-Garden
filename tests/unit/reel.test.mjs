// The script of the garden films and what the home page and the checks make of
// it. The chapters themselves are played in film-day.test.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { films } from '#tools/media/reel.mjs'
import { compare } from '#tools/media/director.mjs'
import { clock, timetable } from '#tools/media/timetable.mjs'
import { order } from '#tools/media/film.mjs'
import { filmLibrary } from '#tools/build/home.mjs'
import { previews } from '#tools/media/studio-film.mjs'

const all = films.flatMap(f => f.chapters)

test('两段小院影片保留 0.5 的全部章节，章名不重复', () => {
  const before =
    '溪畔小院 初次见面 草坡追风 溪边喝水 翻个身 莲池戏水 桥洞下 连跃叠石 桥上听雨 院里开饭 檐下伸腰 枫枝落雪 四种画法 夕阳小憩 碰个爪 羽毛轻摇 半空接住 衔球回来 铜钱起舞 穿过墨门'
  const names = all.map(c => c.id)
  assert.equal(new Set(names).size, names.length)
  assert.deepEqual(
    before.split(' ').filter(id => !names.includes(id)),
    []
  )
  const now =
    '拨开晨雾 跨过石桥 花间停步 睡前踩奶 雨来躲檐 黄昏点灯 夏夜萤火 秋叶随风 水上漂叶 岸边薄冰 轻轻探爪 一团纸 发现鱼干 响豆一跳 捡到落果 把球拍回来 铜钱翻浪 铜钱成摞'
  assert.deepEqual(
    now.split(' ').filter(id => !names.includes(id)),
    []
  )
  for (const id of names) assert.ok(id.length <= 5, id + ' 太长，盖住画面')
})

test('分镜里的帧号都落在章节内，起止机位完整', () => {
  for (const c of all) {
    assert.ok(Number.isInteger(c.count) && c.count >= 48 && c.count <= 270, c.id)
    assert.ok((c.spot != null) !== (c.example != null), c.id + ' 需要且只需要一个起点')
    const inside = n => Number.isInteger(n) && n >= 0 && n < c.count
    for (const [n] of c.beats || []) assert.ok(inside(n), c.id + ' 时刻 ' + n)
    for (const n of c.look || []) assert.ok(inside(n), c.id + ' 截图 ' + n)
    for (const [n] of c.events || []) assert.ok(n >= -(c.lead || 0) && n < c.count, c.id + ' 事件 ' + n)
    for (const list of [c.beats, c.moves, c.path])
      assert.ok(!list || list.every((row, i) => !i || row[0] >= list[i - 1][0]), c.id + ' 次序')
    if (c.path) assert.deepEqual([c.path[0][0], c.path.at(-1)[0]], [0, c.count - 1], c.id)
    else assert.ok(c.lens.length >= 3 && (!c.end || c.end.length >= 3), c.id)
    // Someone who opens the timetable sees the inside of every chapter.
    assert.ok((c.look?.length || 0) + (c.beats?.length || 0) > 0, c.id + ' 没有可查的时刻')
  }
})

test('首页的章节入口对准影片帧号，动作室四段片还在', () => {
  const library = filmLibrary()
  for (const f of films) {
    const entry = library[f.key]
    assert.equal(entry.path, 'media/' + f.name + '.mp4')
    assert.equal(entry.garden, true)
    let at = 0
    assert.deepEqual(
      entry.parts,
      f.chapters.map(c => {
        const row = [at, c.id]
        at += c.count
        return row
      })
    )
    assert.equal(f.count, at)
  }
  assert.equal(new Set(films.map(f => f.name)).size, films.length)
  assert.equal(previews.length, 4)
  const paths = Object.values(library).map(v => v.path)
  for (const v of previews) assert.ok(paths.includes('media/' + v.name + '.mp4'), v.name)
  for (const file of paths) assert.match(file, /^media\/[a-z-]+\.mp4$/)
  // Every film on the page is one that the release knows how to check.
  assert.equal(paths.length, films.length + previews.length)
})

test('时刻按次序逐一核对，缺少、太早和太晚都会指出', () => {
  const log = [
    [0, '动作 站立'],
    [12, '动作 跳跃'],
    [40, '动作 站立'],
    [58, '动作 跳跃']
  ]
  const ask = beats => compare(beats, log).map(q => [q.at, q.ok])
  assert.deepEqual(
    ask([
      [12, '动作 跳跃'],
      [55, '动作 跳跃']
    ]),
    [
      [12, true],
      [58, true]
    ]
  )
  assert.deepEqual(ask([[40, '动作 跳跃']]), [[12, false]])
  assert.deepEqual(ask([[12, '接触 衔起']]), [[null, false]])
  assert.deepEqual(compare(undefined, log), [])
})

test('命令行只认已有的片名和章节，点名章节不会误录全片', () => {
  assert.equal(order([]).mode, 'film')
  assert.deepEqual(
    order(['互动']).wanted.map(r => r.film.key),
    ['互动']
  )
  const one = order(['雨来躲檐'])
  assert.equal(one.mode, 'plan')
  assert.deepEqual(
    one.wanted.flatMap(r => r.list.map(c => c.id)),
    ['雨来躲檐']
  )
  assert.equal(order(['--strip', '雨来躲檐']).mode, 'strip')
  assert.throws(() => order(['没有这一章']), /没有这个/)
  assert.throws(() => order(['--full']), /没有这个/)
})

test('时间表写明片中时间，标出对不上的时刻', () => {
  const [film] = films,
    c = film.chapters[1]
  const row = {
    id: c.id,
    count: c.count,
    beats: [
      { fact: '动作 <站立>', want: 0, at: 0, ok: true },
      { fact: '动作 跳跃', want: 9, at: null, ok: false }
    ],
    shots: [{ n: 24, act: '站立', file: 'a b.jpg' }]
  }
  const html = timetable([{ film, rows: [row] }], 24)
  assert.equal(clock(61.04), '1:01.0')
  assert.ok(html.includes(clock((film.chapters[0].count + 24) / 24)))
  assert.ok(html.includes('class="off"') && html.includes('没有发生'))
  assert.ok(!html.includes('<站立>') && html.includes('a%20b.jpg'))
  assert.ok(!/https?:/.test(html))
})
