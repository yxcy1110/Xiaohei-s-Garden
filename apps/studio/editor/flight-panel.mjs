import { sampleFlight } from '#character/playback/advance.mjs'
import { query as $ } from '#platform/dom.mjs'
import { H, dynamicsDefaults } from '#character/physics/body-motion.mjs'
import { clamp } from '#animation/motion.mjs'
const phases = {
  flight: '腾空',
  support: '地面支撑',
  held: '提起中',
  gripping: '正在抓取',
  fall: '下落',
  rebound: '离地回弹',
  impact: '触地缓冲',
  recover: '恢复动作'
}
const range = (el, v) => {
  el.value = v
  el.style.setProperty('--v', (100 * (v - Number(el.min))) / (Number(el.max) - Number(el.min)) + '%')
}
const parameters = ['gravity', 'rebound', 'friction']
const percent = x => ((Math.max(0, x) * 100) / H).toFixed(1) + '%'
export class FlightPanel {
  constructor(sim, editor, status, physics) {
    this.sim = sim
    this.editor = editor
    this.trace = []
    this.clear()
    this.soles = [...document.querySelectorAll('#soles span')]
    for (const k of parameters) {
      const bar = $('#' + k)
      bar.oninput = () => {
        if (!editor.initial) editor.begin()
        editor.clip.physics[k] = bar.valueAsNumber / (k === 'gravity' ? 1 : 100)
        physics()
      }
      bar.onchange =
        bar.onpointercancel =
        bar.onblur =
          () => {
            editor.end()
            status()
          }
    }
    $('#restoreDynamics').onclick = () => {
      editor.perform(() => Object.assign(editor.clip.physics, dynamicsDefaults))
      physics()
      status()
    }
  }
  clear() {
    this.trace.length = 0
    this.high = 0
    this.step = -1
    this.dirty = true
  }
  configure() {
    const s = this.sim
    s.configure(this.editor.clip.physics)
    for (const k of parameters) {
      const v = s.body.parameters[k]
      range($('#' + k), k === 'gravity' ? v : 100 * v)
      $('output[for=' + k + ']').textContent =
        k === 'gravity' ? v.toFixed(1) : k === 'friction' ? v.toFixed(2) : Math.round(v * 100) + '%'
    }
  }
  sample() {
    sampleFlight(this, this.sim.body)
  }
  render() {
    const b = this.sim.body,
      a = $('#fallState')
    const state = phases[b.phase] || phases.support
    if (a.textContent !== state) a.textContent = state
    a.dataset.state = b.grounded ? 'ground' : 'air'
    this.soles.forEach((el, i) => el.classList.toggle('on', b.footStats[i].active))
    $('#flightHeight').textContent = percent(b.minNode)
    $('#peakHeight').textContent = '最高 ' + percent(this.high)
    $('#landings').textContent = b.contacts
    if (!this.dirty) return
    this.dirty = false
    let line = 'M0 72',
      marks = ''
    for (const { step, y, contact } of this.trace) {
      const x = (259 - ((this.step - step) * 259) / 360).toFixed(1)
      line += 'L' + x + ' ' + clamp(72 - 43 * y, 3, 72).toFixed(1)
      if (contact) marks += '<circle cx="' + x + '" cy="72" r="3.3" stroke="#fff" fill="#dc8e3e"/>'
    }
    $('#fallTrack').setAttribute('d', line)
    $('#fallArea').setAttribute('d', line + 'L260 72Z')
    $('#falls').innerHTML = marks
  }
}
