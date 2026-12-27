import { writeText } from '#game/i18n/text.mjs'
// Soft physics on or off, whoever leads. On at first, off at first on a phone or
// tablet, where it is the largest single cost of a step. Only this switch writes
// the choice down: a lift, a take or an example may change the solver as well,
// and the next visit still opens the way the player left the switch.
import { mobile } from '#game/mobile.mjs'

// Turning it off and on again on the computer says nothing about a phone, and
// nothing a phone opens with by itself is written down as a choice.
const keys = { computer: 'kitten.physics.06', handset: 'kitten.physics.handset.06' }

function recall(key, usual) {
  try {
    const kept = localStorage.getItem(key)
    return usual ? kept !== 'false' : kept === 'true'
  } catch {
    return usual
  }
}
function remember(key, on) {
  try {
    localStorage.setItem(key, String(on))
    return true
  } catch {
    // Private windows and some file: pages refuse. It lasts for this visit.
    return false
  }
}

export function physicsSwitch(w, keep, handset = mobile) {
  const { s } = w.kit,
    key = handset ? keys.handset : keys.computer
  // False once a choice could not be written down. The note says so.
  let stored = true,
    wanted = keep ? recall(key, !handset) : !handset,
    calm = 0
  if (!wanted) {
    // Nothing has moved yet, so there is nothing to blend from.
    s.toggle(false)
    s.mix = 0
  }
  const note = () => {
    if (!stored) return '只在这次有效。浏览器不让保存，下次打开会恢复原样。'
    if (!handset) return '卡顿时可以关掉，动作照常。手动提起小猫会开启。'
    return wanted
      ? '手持时默认关闭，现在按你的选择一直开着。'
      : '手持时默认关闭，提起时临时开启，放稳后再关闭。'
  }
  // The note is part of the label, so a finger has more than the knob to hit.
  const markup = () =>
    `<label><span class="formrow"><span id="physName">软体物理</span><input type="checkbox" role="switch" id="phys" aria-labelledby="physName" aria-describedby="physNote" ${s.enabled ? 'checked' : ''}></span><small id="physNote">${note()}</small></label>`
  function refresh(sheet) {
    const box = sheet.querySelector('#phys'),
      line = sheet.querySelector('#physNote')
    // A take that is full ends with the last entry and brings up its own panel.
    if (!box) return
    if (box.checked !== s.enabled) box.checked = s.enabled
    writeText(line, note())
  }
  // Not an order to the kitten. It goes on with whatever it is doing.
  function choose(on) {
    w.tape.takeOver()
    w.tape.note('physics', on)
    s.toggle(on)
    wanted = on
    if (keep) stored = remember(key, on)
    w.ui.say(on ? '软体物理已开启' : '软体物理已关闭')
  }
  function attach(sheet) {
    sheet.querySelector('#phys').addEventListener('input', e => {
      choose(e.target.checked)
      refresh(sheet)
    })
  }
  // A lift needs the soft body. On a handset it would then stay on for the rest
  // of the visit. Once the kitten has stood quietly for a moment, the switch
  // returns to where the player left it. The note makes a recording do the same.
  function settle() {
    if (!handset || wanted || !s.enabled || w.tape.mode === 'play') {
      calm = 0
      return
    }
    const { kit } = w,
      busy = s.active || kit.hand || s.body.carry || s.body.override || kit.landShift
    calm = busy ? 0 : calm + 1
    if (calm < 60) return
    calm = 0
    w.tape.note('physics', false)
    s.toggle(false)
  }
  // The loop calls it before each step.
  w.softness = { settle }
  return { markup, attach, refresh }
}
