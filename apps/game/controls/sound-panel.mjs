import { localize, writeAttr } from '#game/i18n/text.mjs'
// The tag that silences the garden and the four sliders in the settings.
// Both only talk to w.sound; neither touches who leads the kitten.
import { icon } from './icons.mjs'

const rows = [
  ['master', '总音量'],
  ['voice', '小猫'],
  ['foley', '动作'],
  ['nature', '环境']
]
export function soundPanel(w) {
  const { sound } = w,
    slot = document.querySelector('[data-slot=sound]')
  let section = null
  slot.innerHTML = '<button class="circle" id="soundButton" role="switch" aria-label="声音"></button>'
  localize(slot)
  const button = slot.firstChild
  button.addEventListener('click', () => {
    sound.toggle()
    w.ui.say(sound.prefs.on ? '声音已打开' : '已静音', 1100)
  })

  function markup() {
    const { prefs } = sound
    const slider = ([id, name]) =>
      `<label class="formrow"><span>${name}</span><input type="range" min="0" max="100" value="${prefs[id]}" data-sound="${id}"><output>${prefs[id]}</output></label>`
    return `<h3>声音</h3>
 <label class="formrow">播放声音<input type="checkbox" role="switch" data-sound="on" ${prefs.on ? 'checked' : ''}></label>
 ${rows.map(slider).join('')}
 <p>${sound.supported ? '点一下画面或按任意键后开始。切到别处、暂停或定格时会安静下来。' : '这个浏览器不能播放合成声音，其余玩法不受影响。'}</p>`
  }
  function attach(root) {
    section = root
    root.addEventListener('input', e => {
      const id = e.target.dataset.sound
      if (id) sound.set(id, id === 'on' ? e.target.checked : +e.target.value)
    })
  }
  function show() {
    const { on } = sound.prefs
    // The first pointerdown can wake the sound system. Keep its target
    // connected until click, even when the user pressed the icon or text.
    if (button.getAttribute('aria-checked') !== String(on)) {
      button.innerHTML = icon(on ? 'sound' : 'mute') + '<b>声音</b>'
      localize(button)
      button.setAttribute('aria-checked', String(on))
      writeAttr(button, 'title', on ? '静音' : '打开声音')
    }
    button.hidden = !sound.supported
    if (!section?.isConnected) return
    for (const el of section.querySelectorAll('[data-sound]')) {
      const value = sound.prefs[el.dataset.sound]
      if (el.type === 'checkbox') el.checked = value
      else {
        el.value = value
        el.nextElementSibling.value = value
      }
    }
  }
  sound.change(show)
  show()
  w.ui.mount('sound', { markup, attach })
}
