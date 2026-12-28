import { writeText } from '#game/i18n/text.mjs'
import { handset, modes } from '#game/mobile.mjs'
import { presets, ranges, profileName, shadowSize } from '#game/world/lighting/quality.mjs'

export function qualityPanel(w, slider, toggle) {
  const { graphics } = w,
    hand = graphics.handset,
    all = presets(hand)
  const reasons = {
    网址: '由网址里的 mobile 参数指定',
    选择: '按你的选择',
    设备: hand ? '认出这是手机或平板' : '认出这是电脑'
  }
  // The mode this page opened with, and whether the last choice was kept.
  const opened = handset.mode
  let kept = true
  // The handset level gives way by itself. The same numbers set by hand do not,
  // so they go by another name and the button is there to be pressed.
  const level = v => {
    const id = profileName(v, all)
    return id === '手持' && !graphics.auto ? '自定义' : id
  }
  const description = v => {
    const words = [level(v), v.shade ? shadowSize(v.lighting) + ' 阴影' : '阴影已关']
    if (graphics.share < 1) words.push('自动降到 ' + Math.round(100 * graphics.share) + '% 清晰度')
    return words.join(' · ')
  }
  const adaptNote = () =>
    graphics.auto
      ? '画面持续卡顿时会试着降低清晰度，没有改善就还原。自己改过画质后不再自动调。'
      : '画质按你的设定，不会自动调。点「手持」恢复自动调节。'
  const now = () => (hand ? '正在使用手持优化，' : '正在使用电脑画质，') + reasons[handset.by] + '。'
  function handsetNote() {
    if (!kept) return now() + '浏览器不让保存选择。可以在网址末尾加 ?mobile=1 开启，或加 ?mobile=0 关闭。'
    if (handset.mode === opened)
      return now() + (hand ? '默认会限制高刷屏的绘制次数，简化远景和水面。' : '卡顿的手机或平板可以开启。')
    return handset.by === '网址'
      ? '已记住。去掉网址里的 mobile 参数后，下次打开生效。'
      : '已记住，下次打开生效。这一次照旧，不会打断小猫和正在录的内容。'
  }
  const handsetRow = () =>
    `<h3>手持优化</h3><div class="backdrops mates">${modes.map(id => `<button class="plain" data-handset="${id}" aria-pressed="${id === handset.mode}">${id}</button>`).join('')}</div><p id="handsetNote" aria-live="polite">${handsetNote()}</p>`
  function markup() {
    const v = graphics.values
    const buttons = Object.keys(all)
      .map(k => `<button class="plain" data-budget="${k}" aria-pressed="${level(v) === k}">${k}</button>`)
      .join('')
    const controls = Object.entries(ranges)
      .map(([k, [label, min, max]]) => slider(k, label, min, max, v[k], 5))
      .join('')
    const adapts = hand ? `<p id="adaptNote" aria-live="polite">${adaptNote()}</p>` : ''
    const extra = hand
      ? toggle('everyRefresh', '跟满高刷屏（绘制次数更多）', graphics.every)
      : `<label><span class="formrow"><b id="depthName">景深</b><input type="checkbox" role="switch" id="depthOfField" aria-labelledby="depthName" aria-describedby="depthNote" ${w.depthOfField ? 'checked' : ''}></span><small id="depthNote">小猫保持清晰，远景轻轻虚化。拉到全景时，虚化会自动淡出。</small></label>`
    return `<div class="climateTitle"><b>画质</b><small id="qualityNote">${description(v)}</small></div><div class="backdrops budgets"${hand ? ' style="grid-template-columns:repeat(5,minmax(0,1fr))"' : ''}>${buttons}</div>${adapts}${controls}${toggle('shade', '日光阴影', v.shade)}${extra}${handsetRow()}`
  }
  // Called with every frame while the settings are open. The resolution may give
  // way in the meantime.
  function watch() {
    const lines = { qualityNote: description(graphics.values), adaptNote: adaptNote() }
    for (const [id, line] of Object.entries(lines)) {
      const el = document.getElementById(id)
      if (el) writeText(el, line)
    }
  }
  function refresh() {
    if (!document.getElementById('qualityNote')) return
    watch()
    const v = graphics.values
    for (const key of Object.keys(ranges)) {
      const el = document.querySelector('#sheet input[data-key="' + key + '"]')
      if (!el) continue
      if (+el.value !== v[key]) el.value = v[key]
      el.nextElementSibling.value = v[key] + '%'
    }
    document.getElementById('shade').checked = v.shade
    for (const button of document.querySelectorAll('button[data-budget]'))
      button.setAttribute('aria-pressed', String(button.dataset.budget === level(v)))
  }
  function change(k, value) {
    if (k === 'preset' && value === '手持' && hand) graphics.adapt()
    else if (k === 'preset' && Object.hasOwn(all, value)) graphics.apply(all[value])
    else if (k === 'shade' || Object.hasOwn(ranges, k)) graphics.apply({ [k]: value })
    else return false
    refresh()
    return true
  }
  // These choices are independent of the graphics budget.
  document.addEventListener('click', e => {
    const mode = e.target.closest?.('button[data-handset]')?.dataset.handset
    if (!mode) return
    kept = handset.choose(mode)
    for (const button of document.querySelectorAll('button[data-handset]'))
      button.setAttribute('aria-pressed', String(button.dataset.handset === handset.mode))
    writeText(document.getElementById('handsetNote'), handsetNote())
  })
  document.addEventListener('input', e => {
    if (e.target.id === 'everyRefresh') graphics.every = e.target.checked
    if (!hand && e.target.id === 'depthOfField') {
      if (!graphics.setDepthOfField(e.target.checked))
        w.ui.say('只在这次有效。浏览器不让保存，下次打开会恢复原样。')
      if (!w.running) w.flush()
    }
  })
  return { markup, change, refresh, watch }
}
