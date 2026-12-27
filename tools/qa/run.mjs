import { spawn } from 'node:child_process'
import { availableParallelism } from 'node:os'
import { root, report, write } from '#tools/lib/paths.mjs'
import { performance } from 'node:perf_hooks'

export const jobs = Math.min(8, Math.max(1, Math.floor(availableParallelism() / 2)))
// No shell expansion; project paths can contain spaces and Chinese names.
export function node(args, { env = {}, log, echo = true } = {}) {
  const t = performance.now()
  const lines = []
  const child = spawn(process.execPath, args, {
    cwd: root,
    windowsHide: true,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe']
  })
  const append = out => {
    lines.push(out)
    if (echo) process.stdout.write(out)
  }
  child.stdout.on('data', append)
  child.stderr.on('data', append)
  return new Promise((resolve, reject) => {
    child.once('error', reject)
    child.once('close', (code, signal) => {
      const seconds = +(1e-3 * (performance.now() - t)).toFixed(3)
      const text = Buffer.concat(lines).toString()
      if (log) write(report('logs', log + '.log'), text)
      if (signal || code !== 0) {
        const error = new Error(
          'node ' + args.join(' ') + ' 中止 ' + (signal || code) + '\n' + text.slice(-1700)
        )
        error.detail = { seconds, signal, code, log }
        reject(error)
      } else resolve({ seconds, log })
    })
  })
}
export async function pool(items, concurrency, run) {
  const next = items.entries()
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    for (const [index, item] of next) await run(item, index)
  })
  // Let every started process release its browser/file handles before exiting.
  const done = await Promise.allSettled(workers)
  const failed = done.find(v => v.status === 'rejected')
  if (failed) throw failed.reason
}

// Longest jobs first, then always choose the batch with the least work.
// Disjoint groups keep their rigs, world contacts and scratch arrays local.
export function batchesByCost(entries, count) {
  if (!Number.isSafeInteger(count) || count < 1) throw Error('线程数必须是正整数')
  const sets = Array.from({ length: Math.min(count, entries.length) }, () => ({ weight: 0, names: [] }))
  for (const [id, weight] of [...entries].sort((a, b) => b[1] - a[1])) {
    if (!Number.isFinite(weight) || weight <= 0) throw Error('任务耗时权重错误 ' + id)
    const set = sets.reduce((a, b) => (a.weight <= b.weight ? a : b))
    set.names.push(id)
    set.weight += weight
  }
  return sets.map(v => v.names)
}
