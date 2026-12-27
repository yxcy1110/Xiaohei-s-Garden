// One group of memory evidence, always taken in the same order: heap as found,
// forced collection, heap and DOM again, the renderer's own counts, then a
// Chromium MemoryInfra dump. It halts the page for a moment, so the caller
// books the frames of this stretch apart from the ordinary windows.
const mebi = 1048576
export const toMiB = n => Math.round((n / mebi) * 100) / 100

const shown = /^(gpu|skia|cc|webgl|v8|malloc|partition_alloc|blink_gc|shared_memory|font_caches|web_cache)$/
// Names carry addresses and ids. With a # in their place the same store of two
// dumps, or of several contexts, falls into one row.
const plain = key => key.replace(/(?:_|\b)(?:0x[0-9a-f]+|-?\d+)\b/gi, '#')
export function allocations(dump) {
  const out = {}
  for (const [key, { attrs }] of Object.entries(dump ?? {})) {
    const parts = key.split('/')
    if (!shown.test(parts[0]) || parts.length > (parts[0] === 'webgl' ? 3 : 2)) continue
    if (parts[0] === 'shared_memory' && parts.length > 1) continue
    const size = parseInt(attrs?.size?.value ?? '0', 16)
    if (size > 0) out[plain(key)] = (out[plain(key)] ?? 0) + size
  }
  for (const key of Object.keys(out)) {
    if (out[key] < 0.02 * mebi) delete out[key]
    else out[key] = toMiB(out[key])
  }
  return out
}
// The page is the renderer with the most entries. Others are Chromium's own.
export function readDump(events, processes) {
  const pick = type => {
    const ids = new Set(processes.filter(p => p.type === type).map(p => p.id))
    let best = null
    for (const { pid, args } of events) {
      const all = args.dumps.allocators
      if (!ids.has(pid) || !all) continue
      const items = Object.keys(all).length
      if (!best || items > best.items) best = { pid, items, all }
    }
    if (!best) return null
    const totals = events.find(e => e.pid === best.pid && e.args.dumps.process_totals)?.args.dumps
    const own = parseInt(totals?.process_totals.private_footprint_bytes ?? '', 16)
    return {
      pid: best.pid,
      footprint: Number.isFinite(own) ? toMiB(own) : null,
      parts: allocations(best.all)
    }
  }
  return { page: pick('renderer'), gpu: pick('GPU') }
}

const within = (work, ms, what) => {
  let timer
  const late = new Promise((_, reject) => (timer = setTimeout(() => reject(Error(what + '超时')), ms)))
  return Promise.race([work, late]).finally(() => clearTimeout(timer))
}
async function infra(system) {
  const events = [],
    listen = ({ value }) => {
      for (const e of value) if (e.ph === 'v' && e.args?.dumps) events.push(e)
    }
  system.on('Tracing.dataCollected', listen)
  let open = false
  try {
    const finished = new Promise(resolve => system.once('Tracing.tracingComplete', resolve))
    await system.send('Tracing.start', {
      transferMode: 'ReportEvents',
      traceConfig: {
        includedCategories: ['disabled-by-default-memory-infra'],
        excludedCategories: ['*'],
        memoryDumpConfig: { allowedDumpModes: ['background', 'light'], triggers: [] }
      }
    })
    open = true
    const { success } = await within(
      system.send('Tracing.requestMemoryDump', { deterministic: true, levelOfDetail: 'light' }),
      20000,
      '内存快照'
    )
    await system.send('Tracing.end')
    open = false
    await within(finished, 20000, '内存快照')
    if (!success) throw Error('Chromium 没有完成内存快照')
    const { processInfo } = await system.send('SystemInfo.getProcessInfo')
    const { page, gpu } = readDump(events, processInfo)
    if (!page || !gpu) throw Error('快照里缺少' + (page ? '显卡进程' : '页面进程'))
    return { ok: true, page, gpu }
  } catch (error) {
    if (open) await system.send('Tracing.end').catch(() => {})
    return { ok: false, reason: String(error.message).split('\n')[0] }
  } finally {
    system.off('Tracing.dataCollected', listen)
  }
}

// `cdp` belongs to the page, `system` to the whole browser.
export async function takeEvidence(page, cdp, system) {
  const start = performance.now()
  const found = await cdp.send('Runtime.getHeapUsage')
  await cdp.send('HeapProfiler.collectGarbage')
  const heap = await cdp.send('Runtime.getHeapUsage')
  const dom = await cdp.send('Memory.getDOMCounters')
  const three = await page.evaluate(() => {
    const { memory, programs } = window.meadow.renderer.info
    return { geometries: memory.geometries, textures: memory.textures, programs: programs.length }
  })
  const chromium = await infra(system)
  return {
    took: Math.round(performance.now() - start),
    heap: {
      found: toMiB(found.usedSize),
      used: toMiB(heap.usedSize),
      total: toMiB(heap.totalSize),
      embedder: toMiB(heap.embedderHeapUsedSize ?? 0),
      buffers: toMiB(heap.backingStorageSize ?? 0)
    },
    dom: { nodes: dom.nodes, listeners: dom.jsEventListeners, documents: dom.documents },
    three,
    chromium
  }
}
