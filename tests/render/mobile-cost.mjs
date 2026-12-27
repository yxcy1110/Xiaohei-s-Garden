// What the game costs when it is shown the way a phone shows it.
// node tests/render/mobile-cost.mjs
// node tests/render/mobile-cost.mjs --landscape --seconds 8
// node tests/render/mobile-cost.mjs --mobile 0 --out ../kitten-local/artifacts/render/mobile-off.json
// node tests/render/mobile-cost.mjs --file 旧版.html --out ../kitten-local/artifacts/render/mobile-old.json
// Two visits, one after the other. The first plays in real time and is only
// looked at from outside. The second counts WebGL commands.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import { parseArgs } from 'node:util'
import { launch } from '#tools/qa/browser.mjs'
import { artifacts, fileHash, json, page, resolve, writeJson } from '#tools/lib/paths.mjs'
import { observeFrames } from '#tests/render/frames/probe.mjs'
import { listenToDraws, namePasses, recordCommands } from '#tests/render/mobile/commands.mjs'
import {
  bodyProblems,
  ownFrames,
  ownProblems,
  refreshRate,
  sceneCosts,
  sceneProblems,
  tally
} from '#tests/render/mobile/cost.mjs'
import { kind, outputFile, print } from '#tests/render/mobile/output.mjs'
import {
  address,
  detect,
  differences,
  enter,
  modeOf,
  openPhone,
  phoneProblems
} from '#tests/render/mobile/page.mjs'
import * as route from '#tests/render/mobile/scenes.mjs'

const { values } = parseArgs({
  options: {
    file: { type: 'string', default: page('game') },
    landscape: { type: 'boolean', default: false },
    mobile: { type: 'string' },
    seconds: { type: 'string', default: '5' },
    out: { type: 'string' }
  }
})
const { landscape, mobile } = values,
  seconds = +values.seconds,
  file = resolve(values.file),
  out = outputFile(values.out)
assert.ok(seconds >= 2 && seconds <= 60, '--seconds 需要在 2 到 60 之间')
assert.ok(
  [undefined, '0', '1'].includes(mobile),
  '--mobile 只能是 1（强制开）或 0（强制关），不写则由网页判断'
)
assert.ok(
  /\.html?$/i.test(file) && fs.existsSync(file),
  '找不到网页，请先构建：node tools/build.mjs game\n' + file
)
const url = address(file, mobile)

// The version is only known for the page this tree has built last.
function source() {
  const hash = fileHash(file),
    { size, mtime } = fs.statSync(file),
    manifest = resolve(artifacts, 'build.json'),
    built = fs.existsSync(manifest) && json(manifest).game?.sha256 === hash
  return {
    file,
    hash,
    bytes: size,
    modified: mtime.toISOString(),
    version: built ? json('package.json').version : null
  }
}

// Notes are worth knowing and no reason to reject the sample.
const problems = [],
  notes = []
async function visit(b, options, act) {
  const view = await openPhone(b, { landscape, ...options })
  try {
    return await act(view)
  } finally {
    // Also when the visit broke off: the page's own error explains more.
    problems.push(...view.errors.map(e => '网页报错：' + e), ...view.remote.map(u => '请求了网络：' + u))
    await view.close()
  }
}

// What is really in use. Twice, since the first pass may only release what
// holds the rest.
async function settledHeap(cdp) {
  for (let i = 0; i < 2; i++) await cdp.send('HeapProfiler.collectGarbage')
  const { usedSize, backingStorageSize } = await cdp.send('Runtime.getHeapUsage')
  return { usedSize, backingStorageSize, at: performance.now() }
}

async function play({ p, cdp }, browser) {
  try {
    await cdp.send('Performance.enable')
  } catch {
    notes.push('这个浏览器不提供主线程的 CPU 时间，只有整个网页进程的')
  }
  const watch = route.stopwatch(p, browser, cdp)
  await watch.opening(() => enter(p, url))
  const found = await detect(p),
    mode = modeOf(found, mobile)
  problems.push(...phoneProblems(found, landscape), ...mode.problems)
  let heap, refresh
  await route.tour(p, watch, seconds, async () => {
    refresh = refreshRate(await p.evaluate(route.refreshes, 40))
    heap = [{ name: '开场后', ...(await settledHeap(cdp)) }]
  })
  const data = await p.evaluate(() => window.frameProbe.finish())
  // The probe keeps a row for each picture. That is not the memory of the game.
  await p.evaluate(async () => {
    const { rows, long, events } = await window.frameProbe.finish()
    for (const list of [rows, long, events]) list.length = 0
  })
  heap.push({ name: '走完后', ...(await settledHeap(cdp)) })
  const scenes = sceneCosts(watch.scenes, data),
    { worker } = data.result
  problems.push(
    ...sceneProblems(scenes, route.live),
    ...route.tourProblems(watch.scenes, scenes),
    ...bodyProblems(watch.scenes, found.physics)
  )
  if (worker.error) problems.push('姿势线程出错：' + worker.error)
  for (const { name, from, to } of watch.scenes)
    if (from.buffer && String(from.buffer) !== String(to.buffer))
      notes.push(name + '：网页中途改了画布，' + from.buffer.join('×') + ' 变为 ' + to.buffer.join('×'))
  return { mode, found, refresh, scenes, heap }
}

async function count({ p }) {
  await enter(p, url)
  const opening = await p.evaluate(() => window.glRecord.stop())
  await p.evaluate(namePasses)
  await p.evaluate(listenToDraws)
  const views = [],
    own = []
  async function listen(name) {
    const act = route.own[name]
    if (!act) return
    const drawn = ownFrames(name, await route.listen(p, act))
    problems.push(...ownProblems(drawn, name === '近水埠头'))
    own.push(drawn)
  }
  await listen('开场')
  const opened = await p.evaluate(() => window.glRecord.memory())
  await p.evaluate(route.lead)
  for (const [name, view] of Object.entries(route.views)) {
    const { list, times, timer, error, lost, failed, ...rest } = await p.evaluate(route.drawView, {
      view,
      frames: route.frames
    })
    const sum = tally(list, times)
    if (error || lost) problems.push(name + '：WebGL ' + (lost ? '画面丢失' : '报错 ' + error))
    if (failed) problems.push(name + '：软体求解失败')
    if (!(sum.draws.min > 0 && sum.triangles.min > 0)) problems.push(name + '：有的帧什么也没有画')
    if (!timer) notes.push('这台电脑不提供 GPU 计时，逐遍只有命令数')
    else if (!times) notes.push(name + '：GPU 计时被打断，这个机位没有 GPU 毫秒')
    views.push({ name, ...rest, ...sum })
    await listen(name)
  }
  const after = await p.evaluate(() => window.glRecord.memory())
  return { opening, own, views, memory: { opened, after } }
}

const begun = performance.now(),
  result = {
    kind,
    schema: 2,
    time: new Date().toISOString(),
    page: source(),
    landscape,
    seconds,
    host: {
      cpu: os.cpus()[0]?.model,
      threads: os.cpus().length,
      memory: os.totalmem(),
      system: os.version()
    },
    differences
  }
const b = await launch()
try {
  result.browser = b.version()
  const browser = await b.newBrowserCDPSession()
  Object.assign(result, await visit(b, { script: observeFrames, arg: false }, view => play(view, browser)))
  result.commands = await visit(b, { script: recordCommands }, count)
} catch (error) {
  console.error(error)
  problems.push('没有测完：' + error.message.split('\n')[0])
} finally {
  await b.close()
}
Object.assign(result, {
  took: Math.round((performance.now() - begun) / 1000),
  valid: !problems.length,
  problems: [...new Set(problems)],
  notes: [...new Set(notes)]
})
writeJson(out, result)
print(result, out)
if (!result.valid) process.exitCode = 1
