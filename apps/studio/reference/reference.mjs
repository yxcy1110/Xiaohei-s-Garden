import { currentLanguage } from '#platform/language.mjs'
import { referenceId, referenceFile } from './files.mjs'
import { query as $, all as $$ } from '#platform/dom.mjs'
import { FPS } from '#core/time.mjs'
import { movie } from './mp4.mjs'
import { clamp } from '#animation/motion.mjs'
const active = (el, on) => el.setAttribute('aria-pressed', on ? 'true' : 'false')
const num = (el, def) => (Number.isFinite(el.valueAsNumber) ? clamp(el.valueAsNumber, +el.min, +el.max) : def)
export const gateDefault = { yaw: 48, elev: 8, span: 4.5, dx: 0, dy: 9, aspect: 844 / 1116 }
export const defaultRef = () => ({ name: '', offset: 0, fps: FPS, opacity: 48, camera: { ...gateDefault } })
export function validateRef(r) {
  if (r == null) return
  if (
    typeof r !== 'object' ||
    Array.isArray(r) ||
    typeof r.name !== 'string' ||
    r.name.length > 255 ||
    r.fps !== 24 ||
    !Number.isInteger(r.offset) ||
    r.offset < -2400 ||
    r.offset > 99999 ||
    !Number.isFinite(r.opacity) ||
    r.opacity < 0 ||
    r.opacity > 100
  )
    throw Error('参考视频配置不完整')
  for (const [k, min, max] of [
    ['yaw', -360, 360],
    ['elev', -89, 89],
    ['span', 1.1, 16],
    ['aspect', 0.1, 6],
    ['dx', -200, 200],
    ['dy', -200, 200]
  ]) {
    if (!Number.isFinite(r.camera?.[k]) || r.camera[k] < min || r.camera[k] > max)
      throw Error('参考镜头参数无效')
  }
}
export class Reference {
  constructor({ view, editor, status, notify, pause, changed }) {
    Object.assign(this, { view, editor, status, notify, pause, changed })
    this.source = null
    this.key = ''
    this.next = null
    this.token = 0
    this.mode = 'free'
    this.video = $('#refFrame')
    this.ghost = $('#ghost')
    this.ctx = this.video.getContext('2d', { alpha: false })
    this.ghostCtx = this.ghost.getContext('2d', { alpha: false })
    this.panel = $('#reference')
    this.mat = $('#matte')
    $('#referenceToggle').onclick = () => this.show(this.panel.hidden)
    $('#refClose').onclick = () => this.show(false)
    const file = $('#refFile')
    $('#refChoose').onclick = $('#refEmpty').onclick = () => file.click()
    file.onchange = () => {
      const f = file.files[0]
      file.value = ''
      if (f) this.bind(f)
    }
    const edge = $('#monitor')
    edge.ondragover = e => {
      e.preventDefault()
      edge.classList.add('over')
    }
    edge.ondragleave = () => edge.classList.remove('over')
    edge.ondrop = e => {
      e.preventDefault()
      edge.classList.remove('over')
      const f = e.dataTransfer.files[0]
      if (f) this.bind(f)
    }
    for (const item of $$('.calibration input')) {
      item.onchange = () => {
        this.patch(r => (r.camera[item.dataset.gate] = num(item, r.camera[item.dataset.gate])))
        if (this.mode === 'free') this.switch('match')
      }
    }
    $('#refFromView').onclick = () => {
      const { yaw, elev } = view.camera(),
        scene = $('#stage')
      this.patch(r =>
        Object.assign(r.camera, {
          yaw: +((((yaw % 360) + 540) % 360) - 180).toFixed(2),
          elev: clamp(+elev.toFixed(2), -89, 89),
          span: clamp(
            +(
              Math.min(scene.clientHeight, scene.clientWidth / r.camera.aspect) /
              (view.frames[0]?.unit || 100)
            ).toFixed(4),
            1.1,
            16
          )
        })
      )
      this.switch('match')
    }
    $('#offset').onchange = e => this.patch(r => (r.offset = Math.round(num(e.target, r.offset))))
    $('#refAlign').onclick = () => {
      const now = this.editor.at + this.data.offset
      const t = prompt(
        currentLanguage() === 'en'
          ? 'Source frame for clip frame ' + this.editor.at + ' (starting at 0)'
          : '与当前动作第 ' + this.editor.at + ' 帧对应的原片帧号（从 0 起）',
        String(Math.max(0, now))
      )
      if (t === null || t === '') return
      if (!Number.isInteger(+t) || +t < 0 || +t >= (this.source?.count || 100000))
        return notify('原片帧号超出范围', true)
      this.patch(r => (r.offset = +t - editor.at))
    }
    $('#opacity').oninput = e => {
      if (!editor.initial) editor.begin()
      this.ensure().opacity = e.target.valueAsNumber
      this.fade()
      if (this.mode !== 'overlay') this.switch('overlay')
    }
    $('#opacity').onchange =
      $('#opacity').onpointercancel =
      $('#opacity').onblur =
        () => {
          if (editor.initial) {
            editor.end()
            status()
          }
        }
    for (const k of ['Free', 'Match', 'Overlay']) $('#ref' + k).onclick = () => this.switch(k.toLowerCase())
    new ResizeObserver(() => this.frameMatte()).observe($('#stage'))
    this.refresh()
  }
  get data() {
    return this.editor.clip.reference || defaultRef()
  }
  ensure() {
    return (this.editor.clip.reference ??= defaultRef())
  }
  patch(fn) {
    this.editor.perform(() => fn(this.ensure()))
    this.status()
    this.refresh()
  }
  show(on) {
    this.panel.hidden = !on
    active($('#referenceToggle'), on)
    document.body.classList.toggle('referenceOn', on)
    if (!on) this.switch('free')
    this.refresh()
  }
  switch(mode) {
    const { view } = this
    if (this.mode === 'free' && mode !== 'free') this.back = view.camera()
    if (mode === 'free' && this.mode !== 'free') {
      view.calibrate(null, false)
      if (this.back) view.restore(this.back)
    }
    this.mode = mode
    this.refresh()
  }
  fade() {
    const x = this.data.opacity
    $('#opacity').value = x
    $('#opacity').style.setProperty('--v', x + '%')
    $('output[for=opacity]').textContent = x + '%'
    this.ghost.style.opacity = String(x * 0.01)
  }
  refresh() {
    const r = this.data
    $('#offset').value = r.offset
    for (const el of $$('.calibration input')) el.value = r.camera[el.dataset.gate]
    this.fade()
    const name = referenceFile(r.name) || '仅在本机读取'
    $('#refName').textContent = name
    $('#refName').title = name
    for (const k of ['Free', 'Match', 'Overlay']) active($('#ref' + k), this.mode === k.toLowerCase())
    const lock = this.mode !== 'free'
    if (lock) this.view.calibrate(r.camera)
    document.body.classList.toggle('locked', lock)
    this.mat.hidden = !lock
    this.ghost.hidden = this.mode !== 'overlay'
    this.frameMatte()
    this.next = null
    this.sync()
    this.changed()
  }
  frameMatte() {
    if (this.mat.hidden) return
    const s = $('#stage'),
      a = this.data.camera.aspect,
      h = Math.min(s.clientHeight, s.clientWidth / a)
    this.mat.style.width = h * a + 'px'
    this.mat.style.height = h + 'px'
  }

  async bind(file) {
    const own = ++this.token
    this.pause()
    $('#refStatus').hidden = false
    $('#refStatus').textContent = '读取中'
    const fail = err => {
      if (this.token === own) {
        this.notify('无法解码视频 · ' + err.message.slice(0, 48), true)
        $('#refStatus').hidden = true
      }
    }
    try {
      const src = await movie(
        file,
        (frame, t) => {
          if (this.token !== own || t !== this.next) return
          this.ctx.drawImage(frame, 0, 0, this.video.width, this.video.height)
          this.ghostCtx.drawImage(this.video, 0, 0)
          this.video.dataset.frame = t
          this.ghost.dataset.frame = t
          $('#refStatus').hidden = true
          this.video.hidden = false
          $('#refEmpty').hidden = true
          this.ghost.hidden = this.mode !== 'overlay'
        },
        fail
      )
      if (this.token !== own) {
        src.close()
        return
      }
      this.source?.close()
      this.source = src
      this.key = file.name
      const { width, height, count, fps, engine } = src
      for (const canvas of [this.video, this.ghost]) {
        canvas.width = width
        canvas.height = height
        canvas.dataset.engine = engine
        canvas.dataset.count = count
      }
      $('#refFPS').textContent = +fps.toFixed(3) + ' fps · ' + engine
      this.patch(r => {
        r.camera.aspect = width / height
        const before = referenceId(r.name),
          after = referenceId(file.name)
        if (before !== after) {
          const white = s => s.includes('白底')
          if (white(before) && after === '参考乙.mp4') r.offset += 396
          else if (before === '参考乙.mp4' && white(after)) r.offset = Math.max(-2400, r.offset - 396)
          else r.offset = 0
        }
        r.name = file.name
        r.fps = FPS
      })
      if (Math.abs(fps - FPS) > 0.02) this.notify('素材帧率与 24 fps 不同，按时间对齐', true)
    } catch (e) {
      fail(e)
    }
  }
  sync() {
    if (this.panel.hidden) return
    const r = this.data,
      s = this.source
    if (!s || referenceId(this.key) !== referenceId(r.name)) {
      this.video.hidden = this.ghost.hidden = true
      $('#refEmpty').hidden = false
      $('#refCounter').textContent = '—'
      $('#refStatus').hidden = true
      $('#refEmpty b').textContent = r.name ? '重新关联本地视频' : '拖入本地视频'
      return
    }
    const n = Math.round(((this.editor.at + r.offset) * s.fps) / FPS)
    if (this.next === n) return
    this.next = n
    $('#refCounter').textContent = 'F ' + n + ' / ' + (s.count - 1)
    const bad = n < 0 || n >= s.count
    if (bad) {
      this.video.hidden = this.ghost.hidden = true
      this.video.dataset.frame = ''
      this.ghost.dataset.frame = ''
    }
    $('#refEmpty').hidden = true
    $('#refStatus').hidden = false
    $('#refStatus').textContent = bad ? '超出参考时段' : '对帧中'
    if (!bad) s.request(n)
  }
}
