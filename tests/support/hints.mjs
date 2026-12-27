// The words about the kitten are off on every fresh page. Checks that read them
// turn them on the way a player does, after making sure nothing was told before.
import assert from 'node:assert/strict'

export async function setHints(p, on) {
  await p.locator('#tuneButton').click()
  const box = p.locator('#sheet #hints')
  await box.setChecked(on)
  assert.equal(await p.evaluate(() => window.meadow.hints.on), on)
  await p.locator('#close').click()
}
export async function showHints(p) {
  assert.equal(await p.evaluate(() => window.meadow.hints.on), false, '行为提示应当默认关闭')
  assert.equal(await p.locator('#nametag').isVisible(), false, '默认不应出现名牌')
  assert.equal(await p.locator('#petState').isVisible(), false, '默认不应出现心情')
  // The tag also has a fixed label for who leads. Only the rest is about the
  // kitten, and that has to be gone, not just out of sight.
  for (const id of ['doing', 'tagMood', 'petState'])
    assert.equal(await p.locator('#' + id).textContent(), '', id + ' 里留着文字')
  await setHints(p, true)
}

// Everything on the page that can be read or is read out at this moment, next
// to what the kitten is really up to. Runs in the page.
export function reading() {
  const w = window.meadow,
    { q } = w.env.life,
    said = [document.body.innerText]
  for (const el of document.querySelectorAll('[aria-label],[title],[aria-valuetext],img[alt]'))
    if (el.checkVisibility({ visibilityProperty: true }))
      said.push(el.ariaLabel ?? '', el.title ?? '', el.getAttribute('aria-valuetext') ?? '', el.alt ?? '')
  return {
    said: said.join('\n'),
    doing: w.ui.play.doing(),
    action: w.kit.st.id,
    task: q.task?.id ?? '',
    chosen: !!q.task?.chosen
  }
}
const moods = ['困了', '口渴', '肚子饿', '闷闷的', '好奇', '安心', '心情 ·']
export function untold(now, where = '') {
  assert.ok(now.doing.length > 1)
  for (const word of [now.doing, ...moods])
    assert.ok(!now.said.includes(word), `${where} 说出了「${word}」\n${now.said}`)
}
