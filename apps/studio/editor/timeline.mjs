import { query as $, all as $$ } from '#platform/dom.mjs'

import { referenceId } from '../reference/files.mjs'
import { shots } from '#studio/reference/chapters.mjs'

import { fields, clamp } from '#animation/motion.mjs'

import { button, notify } from './widgets.mjs'

const fmt = n => String(n).padStart(2, '0')
export function mountTimeline({
  editor,
  ref,
  take,
  graph,
  getChannel,
  isPlaying,
  playable,
  play,
  release,
  seekMark,
  seek,
  edit,
  insert
}) {
  let activeKey = null
  const chapter = $('#chapters')
  let cuts = [],
    activeFrame = -1
  function updateChapters() {
    const { reference: r, end } = editor.clip,
      start = r?.offset || 0
    cuts =
      end >= 300
        ? (shots[referenceId(r?.name)] || [])
            .filter(([t]) => t >= start && t <= start + end)
            .map(([t, title]) => [t - start, title])
        : []
    chapter.hidden = cuts.length < 2
    chapter.replaceChildren(...cuts.map(([t, title]) => new Option(fmt(t) + '　' + title, t)))
  }
  chapter.onchange = () => {
    if (!playable() || take.on) {
      frameText()
      return
    }
    const running = isPlaying(),
      t = +chapter.value
    const [a, b] = editor.clip.range || [0, editor.clip.end]
    release()
    seekMark(t)
    if (running && t >= a && t < b) play()
    chapter.blur()
  }
  function frameText() {
    ref.sync()
    const t = editor.at,
      end = editor.clip.end
    $('#frame').max = end
    if (!chapter.hidden) {
      const pos = cuts.findLastIndex(([at]) => at <= t)
      if (chapter.selectedIndex !== pos) chapter.selectedIndex = pos
      chapter.disabled = take.on || editor.dirty
    }
    if (document.activeElement !== $('#frame')) $('#frame').value = t
    $('#end').textContent = '/ ' + end + ' 帧'
    $('#frameBadge').textContent = 'F ' + fmt(t)
    const fraction = graph.ratio(Math.min(editor.frame, editor.clip.range?.[1] ?? end))
    $('#cursor').style.left = clamp(fraction, 0, 1) * 100 + '%'
    $('#cursor').hidden = fraction < 0 || fraction > 1
    graph.time()
    $('#cursor span').textContent = fmt(t)
    $('#timeline').setAttribute('aria-valuenow', t)
    $('#timeline').setAttribute('aria-valuemax', end)
    if (activeFrame !== t) {
      for (const b of $$('.key.here')) b.classList.remove('here')
      for (const b of $$('.key[data-frame="' + t + '"]')) b.classList.add('here')
      activeFrame = t
    }
  }
  function drawKeys() {
    const current = getChannel()
    updateChapters()
    activeFrame = -1
    const [startTime, endTime] = graph.extent,
      n = endTime - startTime
    $('#ticks').replaceChildren()
    const jump = Math.max(1, Math.ceil(n / Math.max(4, $('#timeline').clientWidth / 32)))
    for (let f = startTime; f <= endTime; f += jump) {
      const tick = document.createElement('div')
      tick.className = 'tick'
      tick.style.left = graph.ratio(f) * 100 + '%'
      if ((f - startTime) % (jump * 2) === 0 || f === endTime) tick.innerHTML = '<span>' + f + '</span>'
      $('#ticks').append(tick)
    }
    const key = (t, el) => {
      if (t < startTime || t > endTime) return
      const b = button('', 'frame', t, null)
      b.title = '第 ' + t + ' 帧 · 拖动移帧'
      b.setAttribute('aria-label', b.title)
      b.className = 'key'
      b.style.left = graph.ratio(t) * 100 + '%'
      b.style.width = clamp($('#timeline').clientWidth / n, 6, 22) + 'px'
      b.tabIndex = -1
      el.append(b)
    }
    $('#keys').replaceChildren()
    $('#lane').replaceChildren()
    for (const t of editor.frames) key(t, $('#keys'))
    for (const [t] of editor.rows(current)) key(t, $('#lane'))
    $('#channel').textContent = fields[current].title
    graph.update()
    take.bars(graph)
    frameText()
  }
  const timeline = $('#timeline')
  function timeAt(e) {
    const r = timeline.getBoundingClientRect()
    return graph.toTime((e.clientX - r.left) / r.width)
  }
  timeline.onpointerdown = e => {
    if (!playable()) return
    e.preventDefault()
    timeline.setPointerCapture(e.pointerId)
    const k = e.target.closest('.key'),
      t = k ? +k.dataset.frame : timeAt(e)
    seek(t)
    activeKey = { t, k, lane: k?.parentNode.id === 'lane', to: t }
  }
  timeline.onpointermove = e => {
    if (!activeKey) return
    const t = timeAt(e)
    if (t === activeKey.to) return
    activeKey.to = t
    if (activeKey.k) activeKey.k.style.left = graph.ratio(t) * 100 + '%'
    else seek(t)
  }
  timeline.onpointerup = () => {
    if (activeKey?.k) {
      const { t, to, lane } = activeKey
      if (t !== to) {
        try {
          edit(() => editor.moveFrame(t, to, lane ? getChannel() : null), true)
        } catch (err) {
          editor.initial = null
          notify(err.message, true)
          drawKeys()
        }
      }
    }
    activeKey = null
  }
  timeline.onpointercancel = () => {
    activeKey = null
    drawKeys()
  }
  timeline.ondblclick = () => {
    if (playable()) insert()
  }
  new ResizeObserver(drawKeys).observe(timeline)
  return { frameText, drawKeys, chapters: () => cuts }
}
