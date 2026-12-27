// What the machine did while the garden ran, on a clock that can be laid next to
// the one of the page. A thread of its own wakes every 50 ms, notes how late it
// was and reads the load of all cores four times a second. It is no part of the
// browser, and writing a report on the main thread cannot hold it up. Chromium
// adds the CPU time of its processes at the same pace, without asking the page.
//
// Windows counts CPU time in steps of about 16 ms. Shares over less than a
// quarter of a second would be noise, so a short frame gets the readings around
// it, with their span, and never a figure of its own.
import os from 'node:os'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'

const beat = 50,
  span = 250
// One monotonic clock for all threads of this process, in milliseconds.
export const now = () => Number(process.hrtime.bigint()) / 1e6
const round = (v, k = 10) => Math.round(v * k) / k

function times() {
  let all = 0,
    idle = 0
  for (const { times } of os.cpus()) {
    for (const t of Object.values(times)) all += t
    idle += times.idle
  }
  return { all, idle }
}
function pulse() {
  let from = now(),
    last = times(),
    beats = []
  const wake = due => {
    const t = now()
    beats.push([t, Math.max(0, t - due)])
    if (t - from >= span) {
      const c = times(),
        to = now(),
        all = c.all - last.all
      parentPort.postMessage({ from, to, busy: all > 0 ? 100 * (1 - (c.idle - last.idle) / all) : 0, beats })
      from = to
      last = c
      beats = []
    }
    setTimeout(wake, beat, now() + beat)
  }
  setTimeout(wake, beat, from + beat)
}
if (!isMainThread && workerData === 'endurance-pulse') pulse()

// ---- reading it ----------------------------------------------------------------------
const long = r => r.to - r.from
const total = (rows, get) => rows.reduce((n, r) => n + get(r), 0)
const busy = rows => (rows.length ? total(rows, r => r.busy * long(r)) / total(rows, long) : null)
// The busiest stretch of at least a second.
export function peak(rows) {
  let most = null
  for (let i = 0; i < rows.length; i++) {
    let j = i
    while (j < rows.length - 1 && rows[j].to - rows[i].from < 1000) j++
    if (most === null || rows[j].to - rows[i].from >= 1000)
      most = Math.max(most ?? 0, busy(rows.slice(i, j + 1)))
  }
  return most
}
// CPU seconds of a process at any time, between the two nearest polls.
function spentAt(polls, t, key) {
  const i = polls.findIndex(p => p.at >= t)
  if (i < 0 || (i === 0 && polls[0].at > t)) return null
  const b = polls[i],
    a = polls[i - 1] ?? b
  return a === b ? b[key] : a[key] + ((b[key] - a[key]) * (t - a.at)) / (b.at - a.at)
}
export function cores(polls, from, to, key) {
  const a = spentAt(polls, from, key),
    b = spentAt(polls, to, key)
  return a === null || b === null || to <= from ? null : round((1000 * (b - a)) / (to - from), 100)
}
// Everything known about the time from `a` to `b`. `from` and `to` say what the
// load really covers. The processes use the closest polls outside the frame.
export function around(rows, polls, a, b) {
  const near = rows.filter(r => r.to > a && r.from < b)
  const p = polls.findLast(q => q.at + q.within <= a),
    q = polls.find(q => q.at - q.within >= b)
  // Late from t - lag to t: only what overlaps the frame bears on it.
  const late = near.flatMap(r => r.beats).filter(([t, lag]) => t > a && t - lag < b)
  return {
    from: near.length ? near[0].from : null,
    to: near.length ? near.at(-1).to : null,
    busy: near.length ? round(busy(near)) : null,
    lag: near.length ? round(late.reduce((n, [, lag]) => Math.max(n, lag), 0)) : null,
    page: p && q ? Math.round(1000 * (q.page - p.page)) : null,
    gpu: p && q ? Math.round(1000 * (q.gpu - p.gpu)) : null,
    over: p && q ? Math.round(q.at - p.at) : null
  }
}

export class Host {
  constructor(system) {
    this.system = system
    this.cores = os.cpus().length
    this.rows = []
    this.polls = []
    this.used = process.cpuUsage()
    this.at = now()
    this.worker = new Worker(new URL(import.meta.url), { workerData: 'endurance-pulse' })
    this.worker.on('message', row => this.rows.push(row))
    // Losing the thread costs these readings, not the run. The gaps show up as such.
    this.worker.on('error', error => console.warn('主机采样停了', error.message))
    this.timer = setInterval(() => this.poll(), span)
    this.poll()
  }
  async poll() {
    if (this.asking) return
    this.asking = true
    const sent = now()
    try {
      const { processInfo } = await this.system.send('SystemInfo.getProcessInfo')
      const got = now(),
        most = type => processInfo.reduce((n, p) => (p.type === type ? Math.max(n, p.cpuTime) : n), 0)
      // The garden is by far the hardest working of the renderers.
      this.polls.push({
        at: (sent + got) / 2,
        within: (got - sent) / 2,
        page: most('renderer'),
        gpu: most('GPU'),
        all: total(processInfo, p => p.cpuTime)
      })
    } catch {
      // The browser is closing. The run itself notices that.
    } finally {
      this.asking = false
    }
  }
  // Wait until both have reported beyond `t`, but not for long.
  async reach(t) {
    const until = now() + 1500
    while (
      now() < until &&
      !(this.rows.at(-1)?.to >= t && this.polls.at(-1)?.at - this.polls.at(-1)?.within >= t)
    )
      await new Promise(r => setTimeout(r, 20))
  }
  during(a, b) {
    return around(this.rows, this.polls, a, b)
  }
  // The segment from `a` to `b`. Its readings stay for during(), older ones go.
  cut(a, b) {
    const { rows, polls } = this,
      near = rows.filter(r => r.to > a && r.from < b),
      lags = near.flatMap(r => r.beats.map(x => x[1])).sort((x, y) => x - y)
    const used = process.cpuUsage(this.used),
      share = cores(polls, a, b, 'all')
    const row = {
      mean: near.length ? round(busy(near)) : null,
      peak: near.length ? round(peak(near)) : null,
      own: share === null ? null : round((100 * share) / this.cores),
      tool: round((100 * (used.user + used.system)) / 1000 / (now() - this.at) / this.cores, 100),
      free: Math.round(os.freemem() / 1048576),
      page: cores(polls, a, b, 'page'),
      gpu: cores(polls, a, b, 'gpu'),
      lag: lags.length ? { p50: round(lags[lags.length >> 1]), max: round(lags.at(-1)) } : null,
      columns: ['from', 'to', 'busy', 'lag', 'page', 'gpu'],
      samples: near.map(r => [
        r.from,
        r.to,
        round(r.busy),
        round(r.beats.reduce((n, x) => Math.max(n, x[1]), 0)),
        cores(polls, r.from, r.to, 'page'),
        cores(polls, r.from, r.to, 'gpu')
      ])
    }
    this.used = process.cpuUsage()
    this.at = now()
    this.rows = rows.filter(r => r.to > a - 1000)
    this.polls = polls.filter(p => p.at > a - 1000)
    return row
  }
  async stop() {
    clearInterval(this.timer)
    await this.worker.terminate()
  }
}
