import { localize, writeText, writeAttr, t as uiText } from '#game/i18n/text.mjs'
import { HZ, TICKS_PER_FRAME } from '#core/time.mjs'
import { originVersion, validateRun } from './schema.mjs'
import { examples } from './examples.mjs'
// Takes from before 0.6 always began from a stand. Newer ones carry the scene.
const opens = run => !run.origin || run.origin.v === originVersion
const meter = t =>
  String(Math.floor(t / (60 * HZ))).padStart(2, '0') + ':' + String(Math.floor(t / HZ) % 60).padStart(2, '0')

// Small in-game transport bar. A paused take can still be inspected from
// any angle. One press of "next frame" advances exactly five solver ticks.
export function transport(w) {
  const covers = JSON.parse(document.getElementById('covers').textContent)
  const $ = key => document.getElementById(key),
    rec = w.tape,
    bar = $('transport')
  let last = '',
    preview,
    seeking,
    free,
    warning = '',
    ticket = 0
  const show = () => {
    const track = rec.run
    const record = rec.recording,
      replay = rec.playing
    const have = track && track.steps > 0
    const length = have ? Number(track.steps / HZ).toFixed(2) + ' 秒' : '还没有录制'
    const title = record ? '正在记录' : replay ? rec.example?.name || '正在回放' : length
    const details = have
      ? track.steps +
        ' 个物理步 · ' +
        track.events.length +
        ' 条操作与状态' +
        (replay && rec.strays ? ' · ' + rec.strays + ' 处想法和录制时不同，按记录的目标继续' : '')
      : '每秒 120 步 · 最长 3 分钟'
    const file = have && !record ? '<button id="tapeSave" class="plain">导出 JSON</button>' : ''
    return (
      '<div class="filecard"><div><b>' +
      title +
      '</b><small>' +
      details +
      '</small></div></div>' +
      (record || replay
        ? '<div class="actions"><button class="primary" id="tapeFinish">' +
          (record ? '停止并保留' : '退出回放') +
          '</button></div>'
        : '<div class="actions"><button id="tapeBegin" class="primary">' +
          (have ? '重新录制' : '开始录制') +
          '</button><button id="tapePlay" class="secondary" ' +
          (have ? '' : 'disabled') +
          '>从头回放</button></div>' +
          '<div class="actions">' +
          file +
          '<button id="tapeLoad" class="plain">载入记录</button><input type="file" hidden accept=".json,application/json" id="replayFile"></div>') +
      '<p id="tapeNote" role="status"></p>' +
      (!rec.mode
        ? '<h3>看示范，随时接手</h3><div class="exampleGrid">' +
          examples
            .map(
              ({ name, take }, i) =>
                '<button type="button" data-example="' +
                i +
                '">' +
                (covers[name] ? '<img src="' + covers[name] + '" alt="">' : '') +
                '<span>' +
                name +
                '</span><small>' +
                (take.steps / HZ).toFixed(1) +
                ' 秒</small></button>'
            )
            .join('') +
          '</div><p>退出示范后继续原来的互动或自主活动。手动时若没有互动，小猫会回到原地站好。示范不覆盖你的记录。</p>'
        : '') +
      '<hr><p>录制从此刻接着开始，小猫手上的事和地上的东西都会留在记录里。只保留最近一段，重录或离开前可导出到本机。</p>' +
      '<p>回放中拖空白处绕看，暂停后可逐帧检查。移动、选动作或抓住小猫即可重新接手。</p><p><kbd>K</kbd> 打开记录面板，录制时按下可结束。</p>'
    )
  }
  function attach() {
    const file = $('replayFile'),
      msg = $('tapeNote')
    const token = ++ticket
    writeText(msg, warning)
    warning = ''
    if ($('tapeFinish')) {
      $('tapeFinish').onclick = () => rec.stop()
      return
    }
    for (const button of document.querySelectorAll('#sheet [data-example]')) {
      button.onclick = () => {
        try {
          rec.preview(Number(button.dataset.example))
        } catch (e) {
          writeText(msg, e.message)
        }
      }
    }
    // There is only one take. One that isn't in a file yet is not replaced by a
    // single click.
    let asked = false
    const sure = () => {
      if (!rec.unsaved || asked) return true
      asked = true
      writeText(msg, '上一段还没有导出，再点一次就会换掉它。')
      return false
    }
    $('tapeBegin').onclick = () => sure() && rec.record()
    $('tapePlay').onclick = () => {
      try {
        rec.play()
      } catch (e) {
        writeText(msg, e.message)
      }
    }
    if ($('tapeSave'))
      $('tapeSave').onclick = () => {
        writeText(msg, '已导出活动记录 · ' + rec.save().kb + ' KB')
      }
    $('tapeLoad').onclick = () => sure() && file.click()
    file.onchange = async () => {
      const f = file.files[0]
      file.value = ''
      if (!f) return
      try {
        if (f.size > 18 * 1024 * 1024) throw Error('文件过大，请选择活动记录')
        const run = validateRun(JSON.parse((await f.text()).replace(/^\ufeff/, '')), rec.factory)
        if (token !== ticket || !file.isConnected) return
        rec.run = run
        rec.unsaved = false
        warning = opens(run)
          ? '已载入记录，可以从头回放。'
          : '已载入记录。它来自另一个版本，回放会从当时的地点站好开始。'
        w.ui.open('tape', true)
      } catch (e) {
        writeText(msg, e instanceof SyntaxError ? '请载入活动场导出的记录。' : String(e.message).slice(0, 64))
      }
    }
  }
  function click(e) {
    const tag = e.target.closest('button')?.id
    if (!tag) return
    if (tag === 'recEnd') rec.stop()
    if (tag === 'recPrev') {
      rec.seek((rec.seeking ?? rec.t) - 5)
      return
    }
    if (tag === 'recNext') rec.forward()
    if (tag === 'recView') {
      rec.free = !rec.free
      if (!rec.free) rec.camera(rec.cam)
    }
    if (tag === 'recPause') {
      rec.cancelSeek()
      if (rec.t >= rec.run.steps) rec.play()
      else rec.paused = !rec.paused
    }
    rec.render()
  }
  // Writes the take to a file, only ever on a click. Null without a finished
  // one. The tape panel and the recorder in the settings both call this.
  rec.save = () => {
    if (rec.mode || !rec.run) return null
    const link = document.createElement('a')
    const data = new Blob([JSON.stringify(rec.run)], { type: 'application/json;charset=utf-8' }),
      url = URL.createObjectURL(data)
    link.href = url
    link.download = uiText(
      '小猫活动记录 · ' + new Date().toISOString().slice(0, 19).replaceAll(':', '-') + '.json'
    )
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 7000)
    rec.unsaved = false
    return { name: link.download, kb: Math.ceil(data.size / 1024) }
  }
  bar.addEventListener('click', click)
  bar.addEventListener('input', e => {
    if (e.target.id !== 'recPosition' || !rec.playing) return
    rec.previewTick = Number(e.target.value)
    rec.render()
  })
  bar.addEventListener('change', e => {
    if (e.target.id !== 'recPosition' || !rec.playing) return
    rec.previewTick = null
    rec.seek(Number(e.target.value))
  })
  rec.render = () => {
    const hidden = !rec.mode || !!w.photo
    if (bar.hidden !== hidden) bar.hidden = hidden
    if (hidden) {
      last = ''
      return
    }
    // Only a different set of controls calls for new elements. A camera
    // drag, a seek or a step can all leave the same slider in focus.
    const review = rec.playing && rec.paused
    const state = review ? 'review' + rec.run.steps : rec.mode
    if (state !== last) {
      const focus = bar.contains(document.activeElement) && document.activeElement.id
      last = state
      rec.elapsed = -1
      free = rec.free
      bar.dataset.mode = rec.mode
      const stop = '<button id="recEnd">' + (rec.recording ? '停止' : '退出') + '</button>'
      const time = '<span id="recTime"></span>'
      const action = rec.t >= rec.run.steps ? '重播' : rec.paused ? '继续' : '暂停'
      const controls =
        '<button id="recPause">' +
        action +
        '</button>' +
        '<button id="recView">' +
        (rec.free ? '原镜头' : '绕看') +
        '</button>' +
        '<button id="recEnd">退出</button>'
      const track = review
        ? '<div class="recReview">' +
          '<button id="recPrev" title="后退一帧">上一帧</button>' +
          '<input id="recPosition" type="range" aria-label="回放位置" aria-valuemin="0" min="0" max="' +
          rec.run.steps +
          '" step="1" value="' +
          rec.t +
          '">' +
          '<button id="recNext" title="前进一帧">下一帧</button></div>'
        : ''
      bar.dataset.review = String(review)
      rec.previewTick = null
      bar.innerHTML = (rec.recording ? '<i></i>' : '') + time + (rec.recording ? stop : controls) + track
      localize(bar)
      if (focus) $(focus)?.focus({ preventScroll: true })
    }
    if (rec.playing && rec.free !== free) {
      free = rec.free
      writeText($('recView'), free ? '原镜头' : '绕看')
    }
    // A preview moves without advancing the tape. A seek may also finish
    // at the same tick, changing the readout and enabling the next step.
    if (rec.elapsed !== rec.t || preview !== rec.previewTick || seeking !== rec.seeking) {
      rec.elapsed = rec.t
      preview = rec.previewTick
      seeking = rec.seeking
      const pos = $('recPosition')
      if (pos) {
        const pause = $('recPause'),
          label = rec.t >= rec.run.steps ? '重播' : '继续'
        writeText(pause, label)
        const v = rec.previewTick ?? rec.seeking ?? rec.t
        if (rec.previewTick == null) pos.value = v
        writeAttr(
          pos,
          'aria-valuetext',
          (v / TICKS_PER_FRAME).toFixed(1) + ' 帧，共 ' + (rec.run.steps / TICKS_PER_FRAME).toFixed(1) + ' 帧'
        )
        $('recPrev').disabled = v <= 0
        $('recNext').disabled = v >= rec.run.steps || rec.seeking != null
        writeText(
          $('recTime'),
          rec.seeking != null
            ? '定位 ' + Math.round((100 * rec.t) / Math.max(1, v)) + '%'
            : (v / TICKS_PER_FRAME).toFixed(1) + ' 帧'
        )
      } else writeText($('recTime'), (rec.example ? '示范 ' : rec.playing ? '回放 ' : '录制 ') + meter(rec.t))
    }
  }
  return { show, attach }
}
