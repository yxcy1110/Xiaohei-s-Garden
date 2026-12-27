import { temporary } from '#tools/lib/temporary.mjs'
import { TICKS_PER_FRAME } from '#core/time.mjs'
// Optional: build lossless bookmarks from a fresh offline Chromium process.
// The embedded HTML is never an input to a future build. An independently
// evaluated, uninterrupted trajectory must match every restored step.
import assert from 'node:assert/strict'
import { openStudio } from '#tools/qa/browser.mjs'
import { model } from '#tools/lib/model.mjs'
import { solverSignature, saveMarks, clipHash } from '#tools/build/bookmarks.mjs'
import { studioLibrary } from '#tools/build/content.mjs'
import { bookmarked, markers } from './frames.mjs'
import { compilePage, build } from '#tools/build.mjs'
import { page, report, writeJson } from '#tools/lib/paths.mjs'
const { K, inverses } = model()
const current = () => solverSignature(compilePage('studio').graph)
const signature = current()
const sampleOnly = process.argv.includes('--sample')
const ids = process.argv.slice(2).filter(q => !q.startsWith('--'))
const selected = ids.length ? ids : bookmarked
await temporary('bake', async out => {
  build({ only: ['studio'], out, cold: true, manifest: false })
  const {
    page: p,
    browser,
    errors,
    remote
  } = await openStudio({ file: page('studio', out), width: 940, height: 660 })
  try {
    await p.evaluate(
      async ({ K, inverses }) => {
        kitten.pause()
        const { TICKS_PER_FRAME } = await import('kitten/core/time.mjs')
        const modules = await Promise.all(
          [
            'character/rig/rig.mjs',
            'character/physics/world-cat.mjs',
            'animation/motion.mjs',
            'character/playback/checkpoint.mjs',
            'studio/playback/bookmarks.mjs',
            'three/three.module.js',
            'character/playback/advance.mjs'
          ].map(s => import('kitten/' + s))
        )
        const [
          { Rig },
          { WorldCat },
          { sample },
          { snapshot, restoreCheckpoint },
          { compact, expand },
          { Matrix4 },
          { stepReview }
        ] = modules
        const rest = kitten.rest(),
          inverse = inverses.map(a => new Matrix4().fromArray(a))
        function make(m) {
          const r = new Rig(K, inverse)
          r.pose(sample(m, 0))
          const s = new WorldCat(r, rest)
          s.configure(m.physics)
          s.toggle(true)
          s.mix = 1
          s.seek()
          return { r, s, pos: rest.slice(), f: { trace: [], high: 0, step: -1 } }
        }
        const hash = a => {
          let n = 2166136261
          for (const v of new Uint32Array(a.buffer, a.byteOffset, a.byteLength / 4))
            n = Math.imul(n ^ v, 16777619)
          return n >>> 0
        }
        const compare = (a, b, kind, t) => {
          const u = new Uint32Array(a.buffer, a.byteOffset, a.byteLength / 4),
            v = new Uint32Array(b.buffer, b.byteOffset, b.byteLength / 4)
          for (let i = 0; i < u.length; i++)
            if (u[i] !== v[i]) throw Error(kind + ' 不一致 ' + t + ' #' + i + ' ' + u[i] + ' ' + v[i])
        }
        window.cook = m => {
          if (m.grabEvents?.length) throw Error('含手势的片段不预存')
          const a = make(m),
            b = make(m),
            extra = make(m)
          const tick = (q, j) => {
            const { r, s, f } = q
            stepReview(r, s, f, m, j)
          }
          const same = t => {
            for (const k of ['p', 'vel', 'off', 'velTarget', 'goal']) compare(a.s[k], b.s[k], k, t)
            if (a.s.body.step !== b.s.body.step) throw Error('时钟错误')
          }
          const shapes = t => {
            a.s.skin(a.pos)
            b.s.skin(b.pos)
            compare(a.pos, b.pos, '显示', t)
            if (JSON.stringify(a.s.body.events) !== JSON.stringify(b.s.body.events))
              throw Error('接触事件错误')
          }
          window.takeFrames = marks =>
            marks.map(t => {
              for (let j = a.s.body.step + 1; j <= TICKS_PER_FRAME * t; j++) {
                tick(a, j)
                tick(b, j)
                same(j)
                if (j % TICKS_PER_FRAME === 0) shapes(j)
              }
              const q = snapshot(a.s, a.f)
              if (!q) throw Error('无法复算 ' + t)
              const raw = compact(q),
                clean = expand(raw, extra.s, m, q.tick, q)
              restoreCheckpoint(b.s, m, clean, b.f)
              same(q.tick)
              shapes(q.tick)
              if (JSON.stringify(b.f.trace) !== JSON.stringify(a.f.trace)) throw Error('曲线历史不符')
              return [
                q.tick,
                raw,
                {
                  frame: t,
                  chars: raw.length,
                  geometry: hash(a.pos),
                  nodes: hash(a.s.p),
                  phase: a.s.body.phase,
                  events: q.events.length
                }
              ]
            })
        }
      },
      { K, inverses: inverses.map(m => m.elements) }
    )
    const list = studioLibrary({ covers: false })
    for (const id of selected) {
      const m = list.find(a => a.id === id)?.clip
      assert.ok(m, id)
      const rows = {},
        checks = []
      await p.evaluate(m => window.cook(m), m)
      const times = sampleOnly ? [1, 4, 12, 26, 32] : markers(id, m)
      for (let i = 0; i < times.length; i += 4) {
        const result = await p.evaluate(v => window.takeFrames(v), times.slice(i, i + 4))
        for (const [tick, raw, q] of result) {
          rows[tick] = raw
          checks.push(q)
        }
        if (i % 20 === 0) console.log(id, checks.length, checks.at(-1).frame, checks.at(-1).chars)
      }
      assert.deepEqual([...errors, ...remote], [])
      assert.equal(signature, current(), '代码已改变')
      if (!sampleOnly) {
        saveMarks(id, rows, m, signature)
        const stats = {
          id,
          signature,
          key: clipHash(m),
          browser: browser.version(),
          checks,
          steps: m.end * TICKS_PER_FRAME,
          frames: m.end,
          vertices: 17574,
          nodes: 905,
          errors,
          remote
        }
        writeJson(report('bake', id + '.json'), stats)
      }
      console.log(
        id,
        checks.length,
        checks.reduce((sum, c) => sum + c.chars, 0)
      )
    }
  } finally {
    await browser.close()
  }
})
