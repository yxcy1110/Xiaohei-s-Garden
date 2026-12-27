import assert from 'node:assert/strict'
export const dataset = p => p.locator('#stage').evaluate(el => ({ ...el.dataset }))
export async function stageState(p, props, timeout = 20000) {
  await p.waitForFunction(
    props => {
      const state = document.querySelector('#stage')?.dataset
      return state && Object.entries(props).every(([k, v]) => state[k] === String(v))
    },
    props,
    { timeout }
  )
  return dataset(p)
}
export async function drag(p, locator, dx, dy, { x = 0.5, y = 0.5, steps = 12, pressed } = {}) {
  const bounds = await locator.boundingBox()
  assert.ok(bounds?.width && bounds.height, '找不到可见的拖动目标')
  const sx = bounds.x + bounds.width * x,
    sy = bounds.y + bounds.height * y
  await p.mouse.move(sx, sy)
  await p.mouse.down()
  try {
    await p.mouse.move(sx + dx, sy + dy, { steps })
    return await pressed?.()
  } finally {
    await p.mouse.up()
  }
}
