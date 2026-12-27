// Validate every word before running even the first matching case.
export function caseNames(cases, requested) {
  const available = Object.keys(cases)
  if (!available.length) throw new Error('没有可运行的用例')
  const unknown = requested.filter(name => !available.includes(name))
  if (unknown.length) {
    const bad = unknown.map(name => JSON.stringify(name)).join('、')
    throw new Error(`未知用例名或参数 ${bad}。可选用例有 ${available.join('、')}`)
  }
  return requested.length ? requested : available
}

export async function runCases(cases, requested = process.argv.slice(2)) {
  const names = caseNames(cases, requested)
  for (const [name, run] of Object.entries(cases)) {
    if (!names.includes(name)) continue
    const t = performance.now()
    await run()
    console.log('通过', name, ((performance.now() - t) / 1000).toFixed(1) + ' s')
  }
}
