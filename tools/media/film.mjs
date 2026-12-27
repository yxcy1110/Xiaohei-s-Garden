// The two garden films, 24 fps, from single offline WebGL frames. No footage,
// no sound, nothing from outside. One browser, one tab.
//
//   node tools/media/film.mjs                    both films, full length
//   node tools/media/film.mjs 岛                  one of them: 岛 or 互动
//   node tools/media/film.mjs --plan [岛 章节 …]   timetable: skips from one key
//                                                moment to the next, draws only those
//   node tools/media/film.mjs --strip 章节 …      draws every frame, keeps a sheet
//                                                of twelve to judge lens and motion
// Naming a chapter without a flag means --plan. Results go to the QA folder under reel.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { FPS } from '#core/time.mjs'
import { open } from '#tools/qa/browser.mjs'
import { registerEvidence } from '#tools/qa/evidence.mjs'
import { isMain, mkdir, page, report, writeJson } from '#tools/lib/paths.mjs'
import { films } from './reel.mjs'
import { compare, director } from './director.mjs'
import { slate } from './slate.mjs'
import { movie } from './encoder.mjs'
import { timetable } from './timetable.mjs'

// What a command line asks for: the mode, and the chapters of each film.
export function order(words) {
  const known = new Set(films.flatMap(f => [f.key, ...f.chapters.map(c => c.id)])),
    picks = words.filter(v => !v.startsWith('--')),
    odd = words.filter(v => (v.startsWith('--') ? !['--plan', '--strip'].includes(v) : !known.has(v)))
  assert.deepEqual(odd, [], '没有这个片名、章节或参数')
  const mode = words.includes('--strip')
    ? 'strip'
    : words.includes('--plan') || picks.some(v => !films.some(f => f.key === v))
      ? 'plan'
      : 'film'
  const wanted = films.map(film => ({
    film,
    list: film.chapters.filter(c => !picks.length || picks.includes(film.key) || picks.includes(c.id))
  }))
  return { mode, wanted: wanted.filter(row => row.list.length) }
}

function sheet(files, target) {
  const wide = 4,
    [w, h] = [400, 250]
  const graph =
    files.map((_, i) => `[${i}:v]scale=${w}:${h}[p${i}]`).join(';') +
    ';' +
    files.map((_, i) => `[p${i}]`).join('') +
    `xstack=inputs=${files.length}:fill=white:layout=` +
    files.map((_, i) => (w + 4) * (i % wide) + '_' + (h + 4) * Math.floor(i / wide)).join('|')
  execFileSync('ffmpeg', [
    ...['-loglevel', 'error', '-y'],
    ...files.flatMap(v => ['-i', v]),
    ...['-filter_complex', graph, '-frames:v', '1', '-q:v', '3', target]
  ])
  registerEvidence(target)
}

export async function shoot(words = []) {
  const { mode, wanted } = order(words),
    folder = mkdir(report('reel')),
    size = mode === 'film' ? films[0] : { width: 976, height: 610 },
    missed = []
  const { p, b, errors, remote } = await open({ ...size, query: 'test=1&sync=1&clean=1' })
  const picture = async (name, quality = 84) => {
    const file = path.join(folder, name + '.jpg')
    fs.writeFileSync(file, await p.screenshot({ type: 'jpeg', quality }))
    registerEvidence(file)
    return file
  }
  const sound = (c, n, row) => assert.equal(row.flip, 0, c.id + ' 第 ' + n + ' 帧有反转的四面体')
  // Use the chapter's index in the full reel even when recording only one shot.
  const shotName = (film, c) => film.name + '-' + String(film.chapters.indexOf(c) + 1).padStart(2, '0')
  // The facts of a chapter against its beats.
  async function verdict(c, last) {
    const log = await p.evaluate(() => window.stage.log()),
      beats = compare(c.beats, log),
      off = beats.filter(q => !q.ok)
    missed.push(...off.map(q => ({ id: c.id, ...q })))
    console.log(
      c.id,
      c.count,
      last.x.toFixed(1),
      last.z.toFixed(1),
      off.length ? '对不上 ' + off.map(q => `${q.fact} ${q.want}→${q.at}`).join('，') : ''
    )
    return { log, beats }
  }

  // Every frame.
  async function roll(c, each) {
    await p.evaluate(c => window.stage.open(c), c)
    let row
    for (let n = 0; n < c.count; n++) {
      row = await p.evaluate(
        ([c, n]) => {
          window.stage.frame(n)
          window.picture(c, n)
          return window.stage.read()
        },
        [c, n]
      )
      sound(c, n, row)
      await each(n)
    }
    return { ...(await verdict(c, row)), last: row }
  }
  // From moment to moment. The simulation runs all the way, the picture does not.
  async function skim(film, c) {
    const begun = Date.now(),
      moments = new Set([0, ...(c.beats || []).map(q => q[0]), ...(c.look || []), c.count - 1])
    await p.evaluate(c => window.stage.open(c), c)
    const shots = []
    let from = 0,
      row
    for (const n of [...moments].sort((a, b) => a - b)) {
      row = await p.evaluate(
        ([c, from, n]) => {
          const row = window.stage.run(from, n + 1)
          window.picture(c, n, true)
          return row
        },
        [c, from, n]
      )
      sound(c, n, row)
      from = n + 1
      shots.push({
        n,
        task: row.task,
        act: row.id,
        file: path.basename(await picture(`moment-${shotName(film, c)}-${n}`))
      })
    }
    return { id: c.id, count: c.count, shots, ...(await verdict(c, row)), ms: Date.now() - begun }
  }

  const jobs = {
    async film(film) {
      const rows = []
      const result = await movie({ ...film, source: page('game') }, async write => {
        for (const c of film.chapters) {
          const { beats, last } = await roll(c, async () =>
            write(await p.screenshot({ type: 'jpeg', quality: 96 }))
          )
          rows.push({ id: c.id, count: c.count, beats, last })
        }
        // A film that no longer shows what it says is not published.
        assert.deepEqual(missed, [], '影片与分镜表不符，保留原来的影片')
        assert.deepEqual([...errors, ...remote], [])
      })
      writeJson(path.join(folder, film.name + '.json'), { ...result, chapters: rows, errors, remote })
      console.log(film.name, result.stream.duration + ' s', Math.round(result.bytes / 1048576) + ' MiB')
    },
    async strip(film, list) {
      for (const c of list) {
        const files = [],
          at = new Set(Array.from({ length: 12 }, (_, i) => Math.round(((c.count - 1) * i) / 11)))
        await roll(c, async n => {
          if (at.has(n)) files.push(await picture(`frame-${shotName(film, c)}-${n}`, 90))
        })
        sheet(files, path.join(folder, 'strip-' + shotName(film, c) + '.jpg'))
      }
    },
    async plan(film, list) {
      const rows = []
      for (const c of list) rows.push(await skim(film, c))
      return { film, rows }
    }
  }
  try {
    await p.evaluate(`window.stage=(${director})(window.meadow);window.picture=(${slate})()`)
    const table = []
    for (const { film, list } of wanted) table.push(await jobs[mode](film, list))
    if (mode === 'plan') {
      const file = path.join(folder, 'timetable.html')
      fs.writeFileSync(file, timetable(table, FPS))
      writeJson(path.join(folder, 'timetable.json'), { table, errors, remote })
      console.log(file)
    }
    assert.deepEqual([...errors, ...remote], [])
    assert.deepEqual(missed, [], '有时刻与分镜表对不上')
  } finally {
    await b.close()
  }
}
if (isMain(import.meta.url)) await shoot(process.argv.slice(2))
