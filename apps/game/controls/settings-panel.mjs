import { languageLink } from '#platform/language.mjs'
import { writeText } from '#game/i18n/text.mjs'
import { byId as $ } from '#platform/dom.mjs'
import { companions } from '#game/world/fauna/buddy.mjs'
import { ROAM, LEAD } from './control.mjs'
import { icon } from './icons.mjs'
import { coatPanel } from './coat-panel.mjs'

const choices = [
  [ROAM, 'cat', '小猫自己拿主意。你可以递玩具、逗它、转镜头。'],
  [LEAD, 'paw', '你来走跑跳跃，选动作和表情，也能提起它。']
]
const tools = [
  ['actions', 'speed', '动作'],
  ['face', 'cat', '表情'],
  ['map', 'map', '地图'],
  ['life', 'ball', '互动'],
  ['tape', 'film', '录制与回放'],
  ['files', 'file', '动作文件']
]
export const backdrops = ['留白', '透明']
const segment = (name, ids, on, extra = '') =>
  `<div class="backdrops ${extra}">${ids.map(id => `<button class="plain" data-${name}="${id}" aria-pressed="${id === on}">${id}</button>`).join('')}</div>`

export function settingsPanel(w, { slider, toggle, graphics, physics, record, mounts }) {
  const { kit, rig, control, hints } = w
  const coat = coatPanel(w.coat)
  const pages = JSON.parse($('pages').textContent)
  const row = ([id, mark, note]) =>
    `<label class="leadCard"><input type="radio" name="control" value="${id}" ${id === control.mode ? 'checked' : ''}>${icon(mark)}<span><b>${id}</b><small>${note}</small></span></label>`
  const hintNote = () =>
    hints.stored
      ? '写出小猫在做什么、心情怎样。关着就留给你猜。'
      : '只在这次有效。浏览器不让保存，下次打开会恢复原样。'
  const hintRow = () =>
    `<label class="formrow hintRow"><span><b id="hintName">行为提示</b><small id="hintNote">${hintNote()}</small></span><input type="checkbox" role="switch" id="hints" aria-labelledby="hintName" aria-describedby="hintNote" ${hints.on ? 'checked' : ''}></label>`
  // Plain links in a new tab. The garden keeps its place behind them.
  const link = ([title, href, note]) =>
    `<a href="${encodeURI(languageLink(href))}" target="_blank" rel="noopener"><span><b>${title}</b><small>${note}</small></span>${icon('open')}</a>`
  // Links generated after a switch need the current language on file URLs.
  const others = () =>
    pages.length
      ? `<div class="pages">${pages.map(link).join('')}</div>
 <p>以上页面与小院放在同一文件夹时可以打开。</p>`
      : ''
  function markup() {
    const { auto } = control
    const sound = mounts.get('sound')
    return `<fieldset class="leads"><legend>谁来带路</legend>${choices.map(row).join('')}</fieldset>
 ${
   auto
     ? ''
     : `<div class="leadTools">${tools.map(([id, mark, name]) => `<button data-panel="${id}">${icon(mark)}${name}</button>`).join('')}</div>`
 }
 <p class="leadNote">${auto ? '下方可以记录互动。换成手动带路，就能用摇杆、选动作和表情、看地图和回放。' : '小猫现在听你的。'}每次重新打开，都从自主活动开始。</p>
 <hr>${hintRow()}
 <hr>${coat.markup()}
 <hr><h3>画面背景</h3>${segment('halo', backdrops, rig.halo)}
 ${toggle('track', '随行镜头', w.follow)}${toggle('fx', '草屑、涟漪和星光', w.effects)}
 ${graphics.markup()}
 ${physics.markup()}
 ${sound ? `<hr><section data-mount="sound">${sound.markup()}</section>` : ''}
 <hr><h3>小伙伴嘿咻</h3>${segment('buddy', companions, w.env.buddy.mode, 'mates')}
 ${
   auto
     ? ''
     : `<hr><h3>手感</h3>${slider('soft', '柔软度', 15, 100, Math.round(100 * kit.s.soft))}${slider('rate', '动作速度', 25, 125, Math.round(100 * w.timeScale), 5)}
 <div class="actions"><button class="plain" id="home">回到草地</button></div>`
 }
 ${record.markup()}
 <hr><h3>说明与工具</h3>
 <div class="actions"><button class="plain" data-panel="help">玩法说明</button></div>
 ${others()}
 ${toggle('markers', '显示性能与落地状态', w.stats)}`
  }
  function attach(sheet) {
    mounts.get('sound')?.attach?.(sheet.querySelector('[data-mount=sound]'))
    graphics.refresh()
    coat.attach(sheet)
    record.attach(sheet)
    physics.attach(sheet)
    for (const el of sheet.querySelectorAll('input[name=control]'))
      el.addEventListener('change', () => {
        if (!control.change(el.value)) return
        // The sheet was drawn for the other mode. Keep the keyboard in place.
        w.ui.open('settings', true)
        document.querySelector('input[name=control]:checked').focus({ preventScroll: true })
      })
  }
  function refresh(sheet) {
    for (const el of sheet.querySelectorAll('[data-buddy]')) {
      const on = String(el.dataset.buddy === w.env.buddy.mode)
      if (el.getAttribute('aria-pressed') !== on) el.setAttribute('aria-pressed', on)
    }
    const box = sheet.querySelector('#hints'),
      note = sheet.querySelector('#hintNote'),
      line = hintNote()
    if (box.checked !== hints.on) box.checked = hints.on
    writeText(note, line)
    graphics.watch()
    coat.refresh(sheet)
    record.refresh(sheet)
    physics.refresh(sheet)
    mounts.get('sound')?.refresh?.()
  }
  return { markup, attach, refresh }
}
