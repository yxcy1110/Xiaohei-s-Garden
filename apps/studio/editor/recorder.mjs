import { query as $ } from '#platform/dom.mjs'
import { TICKS_PER_FRAME } from '#core/time.mjs'
export class Recorder {
  constructor({ editor, sim, status, notify }) {
    Object.assign(this, { editor, sim, status, notify })
    this.on = false
    this.current = null
    this.takes = []
  }
  repaint() {
    const button = $('#record')
    button.setAttribute('aria-pressed', String(this.on))
    button.textContent = this.on ? (this.current ? '录制中' : '结束录制') : '录手势'
    document.body.classList.toggle('recording', this.on)
  }
  arm() {
    this.on = true
    this.current = null
    this.takes = []
    this.repaint()
    this.notify('从片头播放或直接抓猫开始录制 · 仅替换手势，可撤销')
  }
  grab(binding, whole) {
    if (!this.on) return
    this.drop()
    const startStep = Math.round(this.editor.frame * TICKS_PER_FRAME) + 1
    this.current = {
      type: whole ? 'lift' : 'force',
      binding: structuredClone(binding),
      startStep,
      releaseStep: startStep,
      targets: []
    }
    this.repaint()
  }
  capture(step) {
    const a = this.current,
      b = this.sim.body
    if (!a || step < a.startStep) return
    if (step >= this.editor.clip.end * TICKS_PER_FRAME || !this.sim.active) {
      this.drop()
      return
    }
    const g = b.grab
    const d = g
      ? [g.target.x - g.start.x, g.target.y - g.start.y, g.target.z - g.start.z]
      : this.sim.delta.slice()
    a.targets.push(d)
    a.releaseStep++
  }
  drop() {
    const a = this.current
    if (a?.targets.length) this.takes.push(a)
    if (a) {
      this.current = null
      this.repaint()
    }
  }
  stop() {
    if (!this.on) return false
    this.drop()
    this.on = false
    this.repaint()
    if (this.takes.length) {
      this.editor.perform(() => {
        this.editor.clip.grabEvents = this.takes
        delete this.editor.clip.range
      })
      this.status()
      this.notify('已记录 ' + this.takes.length + ' 段手势 · 从头播放可复现')
    } else this.notify('没有新手势，保留原记录')
    return true
  }
  bars(graph) {
    const m = this.editor.clip,
      bars = $('#takeBars')
    bars.replaceChildren()
    for (const a of m.grabEvents || []) {
      const u = Math.max(0, graph.ratio(a.startStep / TICKS_PER_FRAME)),
        v = Math.min(1, graph.ratio(a.releaseStep / TICKS_PER_FRAME))
      if (v <= u) continue
      const bar = document.createElement('span')
      bar.className = a.type
      bar.style.left = u * 100 + '%'
      bar.style.width = (v - u) * 100 + '%'
      bars.append(bar)
    }
    $('#eraseTakes').disabled = !m.grabEvents?.length
  }
}
