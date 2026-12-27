import { localize } from '#game/i18n/text.mjs'
// Keeps what happens while the kitten is on its own. One small part of the
// settings, and only there: start, finish, save. Nothing starts or downloads
// by itself, and who leads the kitten is not touched. The take is the ordinary
// one of w.tape, so the panel of the lead plays the very same file.
import { HZ } from '#core/time.mjs'
import { maxTicks } from '#game/replay/schema.mjs'

const meter = t => Math.floor(t / (60 * HZ)) + ':' + String(Math.floor(t / HZ) % 60).padStart(2, '0')
const long = run => (run.steps / HZ).toFixed(1) + ' 秒'

export function recordPanel(w) {
  const { tape, control } = w
  // Replacing a take that is in no file yet needs a second press. Whether it is
  // in one is known to the tape alone, since the panel of the lead exports too.
  let asked = false,
    note = '',
    drawn = ''
  const usable = () => control.auto && typeof tape.save === 'function'
  const kept = () => (!tape.recording && tape.run?.steps > 0 ? tape.run : null)
  const state = () => [tape.mode, kept()?.steps, asked, tape.unsaved, note].join('|')

  function body() {
    const run = kept()
    if (tape.recording)
      return `<div class="filecard"><div><b>正在记录 <span data-time>${meter(tape.t)}</span></b><small>最长 ${maxTicks / HZ / 60} 分钟，到时会自己收好。</small></div></div>
 <div class="actions"><button class="primary" data-record="stop">结束并保留</button></div>`
    const buttons = run
      ? `<button class="primary" data-record="save">保存到本机</button><button class="plain" data-record="start">${asked ? '确定替换这一段' : '重新记录'}</button>`
      : '<button class="plain" data-record="start">开始记录</button>'
    const text = run
      ? '回放在「录制与回放」里，换成手动带路就能看到。'
      : '把你和小猫的互动记成一个小文件，不录画面和声音。'
    return `${run ? `<div class="filecard"><div><b>记下了 ${long(run)}</b><small>${tape.unsaved ? '还没有保存，关掉页面就没有了。' : '已经保存过。'}</small></div></div>` : ''}
 <div class="actions">${buttons}</div><p role="status">${note || text}</p>`
  }
  const markup = () => (usable() ? '<hr><h3>记录互动</h3><section data-mount="record"></section>' : '')

  function act(what) {
    note = ''
    if (what === 'stop') tape.stop(false)
    else if (what === 'save') {
      const file = tape.save()
      note = file ? '已保存「' + file.name + '」' : '没有保存成功，再试一次。'
    } else if (kept() && tape.unsaved && !asked) {
      asked = true
      note = '上一段还没有保存，再点一次就会被替换。'
      return
    } else {
      asked = false
      // Starting closes the panel, so the garden is in full view.
      tape.record()
      w.ui.say('开始记录，结束和保存都在设置里', 2600)
      return
    }
    asked = false
  }
  function refresh(sheet) {
    const root = sheet.querySelector('[data-mount=record]')
    if (!root) return
    const now = state()
    if (now !== drawn || !root.firstChild) {
      const held = root.contains(document.activeElement)
      drawn = now
      root.innerHTML = body()
      localize(root)
      if (held) root.querySelector('button').focus({ preventScroll: true })
    }
    const time = root.querySelector('[data-time]')
    if (time && time.textContent !== meter(tape.t)) time.textContent = meter(tape.t)
  }
  function attach(sheet) {
    const root = sheet.querySelector('[data-mount=record]')
    asked = false
    note = ''
    if (!root) return
    root.addEventListener('click', e => {
      const what = e.target.closest('[data-record]')?.dataset.record
      if (!what) return
      act(what)
      refresh(sheet)
    })
    refresh(sheet)
  }
  // Three minutes are over, or the bar at the top was used.
  function done() {
    if (kept()) w.ui.say('记下了 ' + long(kept()) + '，在设置里可以保存', 3200)
  }
  return { markup, attach, refresh, done }
}
