import { display } from '../english.mjs'
import { query as $ } from '#platform/dom.mjs'
import { TICKS_PER_FRAME } from '#core/time.mjs'
import { groups, fields, clamp, channel, sampleTrack, tangent, eventKey } from '#animation/motion.mjs'
const flag = (el, b) => el.setAttribute('aria-pressed', String(!!b))
const clean = n => +n.toFixed(6)
function opt(el, v, name) {
  const o = document.createElement('option')
  o.value = v
  o.textContent = name
  el.append(o)
}
export class Graph {
  constructor({ editor, key, edit, seek, pause, pose, finish, drawKeys, choose, notify, refresh }) {
    Object.assign(this, { editor, key, edit, seek, pause, pose, finish, drawKeys, choose, notify, refresh })
    this.zoom = false
    this.svg = $('#graph')
    this.ui = $('#graphPanel')
    this.curve = $('#whichCurve')
    this.drag = null
    for (const g of Object.values(groups)) {
      const heading = document.createElement('optgroup')
      heading.label = g.label
      for (const k of g.keys) if (!eventKey(k)) opt(heading, k, g.label + ' · ' + fields[k].title)
      this.curve.append(heading)
    }
    this.curve.onchange = () => choose(this.curve.value)
    this.svg.onpointerdown = e => this.start(e)
    this.svg.onpointermove = e => this.move(e)
    this.svg.onpointerup = this.svg.onpointercancel = this.svg.onlostpointercapture = e => this.end(e)
    this.svg.ondblclick = e => {
      if (e.target.dataset.idx) return
      const key = this.key(),
        a = this.coords(e)
      seek(a.t)
      edit(() => editor.write({ [key]: a.value }, true))
    }
    new ResizeObserver(() => this.paint()).observe(this.svg)
    for (const [id, panel] of [
      ['#curves', '#graphPanel'],
      ['#ranges', '#rangePanel']
    ]) {
      $(id).onclick = () => {
        $(panel).hidden = !$(panel).hidden
        flag($(id), !$(panel).hidden)
        document.body.classList.toggle(id.slice(1) + 'On', !$(panel).hidden)
        this.update()
      }
    }
    $('#priorKey').onclick = () =>
      seek(this.rows.filter(r => r[0] < editor.at).at(-1)?.[0] ?? this.rows.at(-1)?.[0] ?? 0)
    $('#nextKey').onclick = () => seek(this.rows.find(r => r[0] > editor.at)?.[0] ?? this.rows[0]?.[0] ?? 0)
    $('#graphKey').onclick = () =>
      edit(() => {
        const key = this.key()
        if (editor.has(key)) editor.remove(key)
        else editor.write({ [key]: editor.pose[key] }, true)
      })
    $('#graphValue').onchange = e => {
      const v = e.target.valueAsNumber
      if (Number.isFinite(v)) edit(() => editor.write({ [this.key()]: v }, true))
    }
    $('#method').onchange = e => {
      const i = this.idx,
        mode = e.target.value
      if (i < 0) return
      edit(() => {
        const r = this.rows[i]
        if (!mode && r.length <= 3) r.length = 2
        else r[2] = mode || null
      })
    }
    for (const [id, dir] of [
      ['#slopeIn', -1],
      ['#slopeOut', 1]
    ]) {
      $(id).onchange = e => {
        const v = e.target.valueAsNumber,
          i = this.idx
        if (Number.isFinite(v) && i >= 0) edit(() => this.setSlope(i, dir, v))
      }
    }
    $('#rangeClear').onclick = () => {
      this.zoom = false
      edit(() => delete editor.clip.range)
    }
    $('#rangeZoom').onclick = () => {
      this.zoom = !this.zoom
      drawKeys()
    }
    $('#setIn').onclick = () => this.setRange(0, editor.at)
    $('#setOut').onclick = () => this.setRange(1, editor.at)
    $('#inTime').onchange = e => this.setRange(0, e.target.valueAsNumber)
    $('#outTime').onchange = e => this.setRange(1, e.target.valueAsNumber)
    $('#clipEnd').onchange = e => {
      const end = e.target.valueAsNumber,
        m = editor.clip
      const last = Math.max(
        1,
        ...editor.frames,
        ...(m.markers || []).map(a => a[0]),
        ...(m.grabEvents || []).map(a => Math.ceil(a.releaseStep / TICKS_PER_FRAME))
      )
      if (!Number.isInteger(end) || end < last || end > 2400) {
        e.target.value = m.end
        notify('末帧应在 ' + last + ' 到 2400 之间，请先移动或移除超出的键和事件', true)
        return
      }
      edit(() => {
        m.end = end
        editor.frame = Math.min(end, editor.at)
        if (m.range && m.range[1] > end) delete m.range
      }, true)
    }
    $('#markerList').onchange = e => {
      if (e.target.value !== '') seek(+e.target.value)
    }
    $('#putMarker').onclick = () => {
      const value = $('#markerText').value.trim()
      const current = editor.clip.markers?.find(r => r[0] === editor.at)?.[1]
      const label = current && value === display(current) ? current : value
      edit(() => {
        const m = editor.clip
        m.markers = (m.markers || []).filter(r => r[0] !== editor.at)
        if (label) m.markers.push([editor.at, label])
        m.markers.sort((a, b) => a[0] - b[0])
      })
    }
    $('#markerText').onkeydown = e => {
      if (e.key === 'Enter') $('#putMarker').click()
    }
  }
  get extent() {
    return (this.zoom && this.editor.clip.range) || [0, this.editor.clip.end]
  }
  get rows() {
    return this.editor.rows(this.key())
  }
  get idx() {
    return this.rows.findIndex(r => r[0] === this.editor.at)
  }
  get mode() {
    return this.editor.clip.interpolation
  }
  ratio(t) {
    const [a, b] = this.extent
    return (t - a) / (b - a)
  }
  toTime(k) {
    const [a, b] = this.extent
    return Math.round(a + clamp(k, 0, 1) * (b - a))
  }
  setRange(side, t) {
    const m = this.editor.clip,
      r = m.range?.slice() || [0, m.end]
    if (!Number.isFinite(t)) {
      this.update()
      return
    }
    r[side] = Math.round(clamp(t, 0, m.end))
    if (r[0] >= r[1]) {
      if (side === 0) {
        r[0] = Math.min(m.end - 1, r[0])
        r[1] = m.end
      } else {
        r[1] = Math.max(1, r[1])
        r[0] = 0
      }
    }
    this.edit(() => (m.range = r))
  }
  setSlope(i, side, value) {
    const row = this.rows[i],
      a = side < 0 ? this.rows[i - 1] : row
    if (!a) return
    a[2] = 'curve'
    if (row.length < 3) row[2] = null
    if (side > 0 && row.length < 4) row[3] = null
    row[side < 0 ? 3 : 4] = clean(clamp(value, -10000, 10000))
  }
  update() {
    const m = this.editor.clip,
      r = m.range || [0, m.end]
    if (!m.range) this.zoom = false
    flag($('#rangeZoom'), this.zoom)
    $('#rangeZoom').disabled = !m.range
    $('#rangeZoom').textContent = this.zoom ? '缩回全段' : '放大选区'
    $('#ranges').classList.toggle('on', !!m.range)
    $('#rangeBand').hidden = !m.range
    $('#rangeBand').style.left = this.ratio(r[0]) * 100 + '%'
    $('#rangeBand').style.width = (this.ratio(r[1]) - this.ratio(r[0])) * 100 + '%'
    $('#clipEnd').value = m.end
    $('#inTime').value = r[0]
    $('#outTime').value = r[1]
    const list = $('#markerList')
    list.replaceChildren()
    opt(list, '', '跳到标记')
    for (const [t, label] of m.markers || []) opt(list, t, t + ' · ' + label)
    this.curve.value = this.key()
    this.paint()
    this.time(true)
  }
  time(force = false) {
    const t = this.editor.at,
      key = this.key()
    if (!force && this.last === t && this.lastKey === key) return
    this.last = t
    this.lastKey = key
    const marker = this.editor.clip.markers?.find(row => row[0] === t)
    if (document.activeElement !== $('#markerText')) $('#markerText').value = display(marker?.[1] || '')
    $('#markerList').value = marker ? t : ''
    if (this.ui.hidden) return
    const i = this.idx,
      r = this.rows[i],
      f = fields[key]
    const val = (id, v, disabled = false) => {
      const el = $(id)
      el.disabled = disabled
      if (el !== document.activeElement || force) el.value = v
    }
    val('#method', r?.[2] || '', !r || i === this.rows.length - 1)
    val('#graphValue', clean(this.editor.pose[key]))
    $('#graphValue').min = f.min
    $('#graphValue').max = f.max
    $('#graphKey').textContent = r ? '删键' : '加键'
    val(
      '#slopeIn',
      i > 0 ? clean(tangent(this.rows, i, -1, key, this.rows[i - 1]?.[2] || this.mode)) : '',
      i <= 0
    )
    val(
      '#slopeOut',
      r && i < this.rows.length - 1 ? clean(tangent(this.rows, i, 1, key, r[2] || this.mode)) : '',
      !r || i === this.rows.length - 1
    )
    this.cursor()
  }

  paint() {
    if (this.ui.hidden || !this.svg.clientWidth) return
    const rows = this.rows,
      key = this.key(),
      f = fields[key],
      W = this.svg.clientWidth,
      H = this.svg.clientHeight
    const [from, to] = this.extent
    const samples = Math.max(160, Math.min(W, Math.ceil((to - from) * 7)))
    const path = Array.from({ length: samples + 1 }, (_, i) => from + ((to - from) * i) / samples).map(t => [
      t,
      sampleTrack(rows, t, key, this.mode)
    ])
    const ys = path.map(r => r[1])
    let lo = Math.min(...ys),
      hi = Math.max(...ys)
    const bias = Math.max((hi - lo) * 0.19, (f.max - f.min) * 0.065, f.step * 1.5)
    lo = Math.max(f.min, lo - bias)
    hi = Math.min(f.max, hi + bias)
    const plot = (this.plot = this.drag?.plot || {
      W,
      H,
      lo,
      hi,
      x0: 66,
      x1: W - 24,
      y0: H - 16,
      y1: 16,
      from,
      to
    })
    const { x0, x1, y0, y1 } = plot
    const x = (this.x = t => x0 + ((t - from) * (x1 - x0)) / (to - from))
    const y = (this.y = v => y0 + ((v - plot.lo) * (y1 - y0)) / (plot.hi - plot.lo))
    const svg = [
      '<defs><clipPath id="chartClip"><rect x="' +
        (x0 - 7) +
        '" y="1" width="' +
        (x1 - x0 + 14) +
        '" height="' +
        (H - 1) +
        '"/></clipPath></defs>'
    ]
    for (let i = 0; i <= 4; i++) {
      const value = plot.lo + ((plot.hi - plot.lo) * i) / 4,
        v = y(value)
      svg.push(
        '<text x="' +
          (x0 - 10) +
          '" y="' +
          (v + 3) +
          '" text-anchor="end">' +
          +value.toFixed(f.step < 0.01 ? 3 : 2) +
          '</text><path class="gridLine" d="M' +
          x0 +
          ' ' +
          v +
          'H' +
          x1 +
          '"/>'
      )
    }
    const inc = Math.max(1, Math.ceil((to - from) / ((x1 - x0) / 63)))
    for (let t = from; t <= to; t += inc)
      svg.push('<path class="gridLine" d="M' + x(t) + ' 8V' + (H - 9) + '"/>')
    if (plot.lo < 0 && plot.hi > 0)
      svg.push('<path class="baseline" d="M' + x0 + ' ' + y(0) + 'H' + x1 + '"/>')
    svg.push('<g clip-path="url(#chartClip)">')
    svg.push(
      '<path class="plot" d="' +
        path.map(([t, v], j) => (j ? 'L' : 'M') + x(t).toFixed(2) + ' ' + y(v).toFixed(2)).join('') +
        '"/>'
    )
    svg.push('<path id="playhead" d="M0 2V' + (H - 2) + '"/>')
    for (const [i, [t, v]] of rows.entries())
      if (t >= from && t <= to) {
        svg.push(
          '<circle class="knot" data-idx="' +
            i +
            '" cx="' +
            x(t) +
            '" cy="' +
            y(v) +
            '" r="4"><title>F ' +
            t +
            ' · ' +
            clean(v) +
            '</title></circle>'
        )
      }
    svg.push('<g id="tangentArms"></g></g>')
    this.svg.innerHTML = svg.join('')
    this.cursor()
  }
  cursor() {
    const head = $('#playhead')
    if (!head || this.ui.hidden) return
    const t = this.editor.at,
      rows = this.rows,
      i = this.idx,
      key = this.key()
    head.setAttribute('transform', 'translate(' + this.x(t) + ' 0)')
    this.svg.querySelector('.knot.focus')?.classList.remove('focus')
    this.svg.querySelector('.knot[data-idx="' + i + '"]')?.classList.add('focus')
    const arms = []
    this.handles = {}
    if (i >= 0 && this.ratio(t) >= 0 && this.ratio(t) <= 1) {
      const x = this.x(t),
        y = this.y(rows[i][1])
      for (const side of [-1, 1]) {
        const other = rows[i + side]
        if (!other) continue
        const method = rows[i + (side < 0 ? -1 : 0)][2] || this.mode
        const s = tangent(rows, i, side, key, method)
        const pixelDX = this.x(1) - this.x(0),
          pixelDY = this.y(1) - this.y(0)
        const span = Math.min(88, Math.max(22, Math.abs(this.x(other[0]) - x) * 0.34))
        const dt = (side * span) / Math.hypot(pixelDX, pixelDY * s)
        const a = this.x(t + dt),
          b = clamp(y + dt * pixelDY * s, 6, this.plot.H - 6)
        this.handles[side] = { dt }
        arms.push(
          '<path d="M' +
            x +
            ' ' +
            y +
            'L' +
            a +
            ' ' +
            b +
            '"/><circle class="tangent" data-dir="' +
            side +
            '" data-idx="' +
            i +
            '" cx="' +
            a +
            '" cy="' +
            b +
            '" r="4.7"><title>' +
            (side < 0 ? '入' : '出') +
            '切线 ' +
            clean(s) +
            '</title></circle>'
        )
      }
    }
    $('#tangentArms').innerHTML = arms.join('')
  }
  coords(e) {
    const rect = this.svg.getBoundingClientRect()
    const { from, to, x0, x1, y0, y1, lo, hi } = this.plot
    const x = e.clientX - rect.left,
      y = e.clientY - rect.top
    const rt = from + clamp((x - x0) / (x1 - x0), 0, 1) * (to - from)
    const value = channel(this.key(), lo + clamp((y - y0) / (y1 - y0), 0, 1) * (hi - lo))
    return { x, y, rt, t: Math.round(rt), value: clean(value) }
  }
  start(e) {
    e.preventDefault()
    this.svg.setPointerCapture(e.pointerId)
    const i = e.target.dataset.idx,
      side = +e.target.dataset.dir || 0
    if (i === undefined) {
      this.seek(this.coords(e).t)
      this.drag = { scrub: true }
      return
    }
    const row = this.rows[+i]
    if (!row) return
    this.pause()
    this.seek(row[0])
    this.editor.begin()
    this.drag = { row, side, i: +i, plot: this.plot, x: e.clientX, y: e.clientY }
  }
  move(e) {
    const d = this.drag
    if (!d || !this.svg.hasPointerCapture(e.pointerId)) return
    const q = this.coords(e)
    if (d.scrub) {
      this.seek(q.t)
      return
    }
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 2) return
    const { row, side, i } = d
    if (side) {
      const dx = side * Math.max(6, side * (q.x - this.x(row[0])))
      const slope = (((q.y - this.y(row[1])) / dx) * (this.x(1) - this.x(0))) / (this.y(1) - this.y(0))
      this.setSlope(i, side, slope)
    } else {
      const t = clamp(
        q.t,
        (this.rows[i - 1]?.[0] ?? -1) + 1,
        (this.rows[i + 1]?.[0] ?? this.editor.clip.end + 1) - 1
      )
      row[0] = t
      row[1] = q.value
      this.editor.frame = t
    }
    this.pose()
    this.refresh()
    this.paint()
    this.time(true)
  }
  end() {
    if (!this.drag) return
    const scrub = this.drag.scrub
    this.drag = null
    if (!scrub) this.finish()
  }
}
