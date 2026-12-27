export function distribution(data) {
  const a = data.filter(Number.isFinite).sort((a, b) => a - b)
  if (!a.length) return null
  const at = fraction => +a[Math.floor(a.length * fraction)].toFixed(2)
  return { n: a.length, p50: at(0.5), p95: at(0.95), p99: at(0.99), worst: +a.at(-1).toFixed(2) }
}

export function summarize(rows, loads, origin, initial) {
  const phases = new Map()
  let previous = initial
  for (const row of rows) {
    if (!phases.has(row.phase)) phases.set(row.phase, { start: previous || row, list: [] })
    phases.get(row.phase).list.push(row)
    previous = row
  }
  return Array.from(phases, ([phase, { start, list }]) => {
    const last = list.at(-1)
    const peak = list.reduce((a, b) => (b.interval > a.interval ? b : a))
    let streak = 0,
      consecutive = 0,
      slow = 0,
      long = 0
    for (const row of list) {
      if (row.interval > 20) {
        slow++
        consecutive = Math.max(consecutive, ++streak)
      } else streak = 0
      if (row.interval >= 50) long++
    }
    const host = loads.filter(([t]) => t >= origin + start.end && t <= origin + last.end)
    return {
      phase,
      frames: list.length,
      peak: peak.frame,
      slow,
      consecutive,
      long,
      interval: distribution(list.map(r => r.interval)),
      main: distribution(list.map(r => r.main)),
      outside: distribution(list.map(r => (r.interval == null ? null : r.interval - r.main))),
      gpu: distribution(list.map(r => r.gpu)),
      host: distribution(host.map(([, x]) => x)),
      hits: last.hits - start.hits,
      misses: last.misses - start.misses,
      lost: +(last.lost - start.lost).toFixed(5)
    }
  })
}
