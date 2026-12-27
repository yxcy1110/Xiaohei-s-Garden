// Shared by the routes that lead the kitten by hand. Orders go through the
// real keyboard and mouse. Only the return to a fixed spot is staged, always
// in a phase of its own so that it never counts as part of a measured one.
export const mark = (p, name) => p.evaluate(n => window.frameProbe.mark(n), name)
export const until = (p, tick) => p.waitForFunction(n => meadow.kit.st.tick >= n, tick)

export async function takeLead(p, trace) {
  await mark(p, '切换手动')
  // The opening ride moves the lens on every frame until it is over.
  await p.waitForFunction(() => !meadow.finder.ride)
  await p.keyboard.press('t')
  await p.locator('label.leadCard', { hasText: '手动带路' }).first().click()
  await p.keyboard.press('Escape')
  await p.waitForFunction(() => !meadow.control.auto && !meadow.ui.opened)
  if (!trace) return
  // The probe adds up cpu.path inside a game frame. A click asks for its
  // route in the pointer handler, between two frames, so log each call.
  await p.evaluate(() => {
    const { trail } = meadow.kit.d,
      { find } = trail
    trail.find = function (...args) {
      const start = performance.now(),
        path = find.apply(this, args)
      window.frameProbe.events.push(['寻路', start, performance.now() - start, path.length])
      return path
    }
  })
}

// A reset does not restart the simulation clock. Count the ticks from there.
// The lens has to arrive at once. While it still eases into the overview, the
// same pixel lands on another spot from one click to the next.
export async function place(p, spot, view = {}) {
  const tick = await p.evaluate(
    ([spot, view]) => {
      const { kit, rig } = meadow
      kit.reset(spot)
      Object.assign(rig, view, { pan: 0, hard: true })
      return kit.st.tick
    },
    [spot, view]
  )
  await until(p, tick + 60)
}

// Work done between two frames delays the first one that completes after it.
export const frameAfter = (rows, at) => rows.find(r => r.end >= at)

// null without --trace. Nobody listened then, which is not the same as no call.
export function pathCalls({ rows, events, inputSupported }) {
  if (inputSupported === null) return null
  return events
    .filter(([id]) => id === '寻路')
    .map(([, at, ms, points]) => {
      const row = frameAfter(rows, at)
      return { phase: row?.phase, frame: row?.frame, interval: row?.interval ?? null, at, ms, points }
    })
}
