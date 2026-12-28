import { mountLanguage } from '#platform/language.mjs'
import { display, translateStudio } from './english.mjs'
import { referenceId } from './reference/files.mjs'
import { mountControls } from './editor/controls.mjs'
import { categoryOf } from './editor/control-groups.mjs'
import { shortcuts } from './catalog.mjs'
import { stepReview } from '#character/playback/advance.mjs'
import { nextPlayback, playbackRange } from '#animation/playhead.mjs'
import { query as $, all as $$, pressed } from '#platform/dom.mjs'
import { TICKS_PER_FRAME, HZ } from '#core/time.mjs'
import { shots } from '#studio/reference/chapters.mjs'
import { compare } from '#studio/reference/compare.mjs'
import { ExactSeek } from '#studio/playback/exact-seek.mjs'
import { Bookmarks } from '#studio/playback/bookmarks.mjs'
import { snapshot } from '#character/playback/checkpoint.mjs'
import { PoseStream } from '#studio/playback/pose-stream.mjs'
import { handleLayer } from '#studio/editor/handles.mjs'
import { mount, icon } from './renderer.mjs'
import { sample, fields, clamp, validate, sweepClip, centeredClip } from '#animation/motion.mjs'
import { facesClip } from '#studio/editor/faces-demo.mjs'
import { Reference, validateRef } from '#studio/reference/reference.mjs'
import { Recorder } from '#studio/editor/recorder.mjs'
import { shelf } from '#studio/editor/library-panel.mjs'
import { Graph } from '#studio/editor/curves.mjs'
import { Editor } from '#studio/editor/editor.mjs'
import { FlightPanel } from '#studio/editor/flight-panel.mjs'
import {
  takeStep,
  demoPath,
  releaseAt,
  gripSpot,
  liftExample,
  validateTakes
} from '#character/interaction/takes.mjs'

import { select, range, notify } from './editor/widgets.mjs'

import { mountTimeline } from './editor/timeline.mjs'

import { mountInspector } from './reference/inspector.mjs'

import { mountInput } from './editor/input.mjs'

let repaintLabels
mountLanguage({
  translate: translateStudio,
  button: $('#languageToggle'),
  onChange: () => repaintLabels?.()
})

async function start() {
  const view = await mount(),
    { rig, sim, rest, pos, K } = view
  const preset = location.hash.slice(1)
  const editor = new Editor(
      preset === 'sweep'
        ? sweepClip()
        : preset === 'center'
          ? centeredClip()
          : JSON.parse($('#clip').textContent)
    ),
    s = $('#stage')
  if (preset === 'faces') editor.clip = facesClip()
  if (preset === 'landing') editor.clip = liftExample(rest)
  validateTakes(editor.clip)
  const stream = new PoseStream(rig, !location.search.includes('sync=1'))
  const flight = new FlightPanel(sim, editor, status, physics)
  const progress = (step, end) => {
    const btn = $('#freeze'),
      busy = step !== undefined
    const percent = busy && end > 0 ? Math.floor((100 * step) / end) : 0
    if (busy) {
      $('#cpProgress').value = percent
      $('#cpStep').textContent =
        '正在复算第 ' +
        Math.floor(step / TICKS_PER_FRAME) +
        ' / ' +
        Math.floor(end / TICKS_PER_FRAME) +
        ' 帧 · ' +
        percent +
        '%'
    }
    btn.setAttribute('aria-busy', String(busy))
    btn.textContent = busy ? '取消 ' + percent + '%' : '逐步复算'
    $('#reviewNote').textContent = busy
      ? '已算 ' + Math.floor(step / TICKS_PER_FRAME) + ' / ' + end / TICKS_PER_FRAME
      : '拖动时预览姿势'
  }
  const exact = new ExactSeek(sim, rest, progress, !location.search.includes('sync=1'))
  let cleanReplay = false
  const labels = ['腹部', '头部', '左耳', '右耳', '尾巴', '左前爪', '右前爪', '左后爪', '右后爪']
  let playing = false,
    loop = true,
    rate = 1,
    tool = 'pose',
    shown = true
  let frozen = false,
    bones = false,
    endHold = 0
  let dirty = true,
    demo = null,
    accum = 0,
    previous = 0,
    frameMS = 0,
    saved = '',
    label = '内置动作'
  const changed = () => {
    dirty = true
  }
  const ref = new Reference({ view, editor, changed, notify, status, pause })
  const take = new Recorder({ editor, sim, status, notify })
  const panel = mountControls({ rig, editor, edit, begin, apply, finish, pause, drawKeys, refresh, changed })
  const { group, focusChannel } = panel
  const graph = new Graph({
    editor,
    key: () => panel.current,
    edit,
    seek,
    pause,
    pose,
    finish,
    drawKeys,
    notify,
    refresh,
    choose: k => {
      if (tool !== 'pose') switchTool('pose')
      group(fields[k].id)
      focusChannel(k)
    }
  })
  function title() {
    const name = display(editor.clip.name)
    $('#name').value = name
    $('#name').style.width =
      Math.max(
        105,
        Array.from(name).reduce((v, c) => v + (c.charCodeAt(0) > 255 ? 15 : 8), 18)
      ) + 'px'
    document.title = '小黑 · 溪畔小院｜动作室 · ' + editor.clip.name
  }
  function status() {
    const changed = editor.dirty || saved !== JSON.stringify(editor.clip)
    $('#status').textContent = changed ? '已修改' : label
    $('#status').classList.toggle('changed', changed)
    $('#undo').disabled = !editor.past.length
    $('#redo').disabled = !editor.future.length
    $('#paste').disabled = !editor.copied
    $('#pending').hidden = !editor.dirty
    $('#autokey').title = editor.auto ? '自动记录编辑，点击改为手动' : '手动记录，按 K 写入姿势'
    pressed($('#autokey'), editor.auto)
  }
  function savePoint(name) {
    saved = JSON.stringify(editor.clip)
    label = name
    status()
  }
  function physics() {
    exact.cancel()
    cleanReplay = false
    const { enabled, softness } = editor.clip.physics
    if (enabled !== sim.enabled) frozen = false
    sim.toggle(enabled)
    flight.configure()
    $('#freeze').disabled = !enabled
    $('#exactSeek').disabled = !enabled
    $('#physics').setAttribute('aria-checked', String(enabled))
    $('#soft').disabled = !enabled
    range($('#soft'), softness * 100)
    $('.physics .soft output').textContent = Math.round(softness * 100) + '%'
    $('#dot').classList.toggle('off', !enabled)
    $('#live').textContent = enabled ? '软体物理' : '纯骨骼'
    if (!enabled && tool !== 'pose') switchTool('pose')
    changed()
  }

  const timeline = mountTimeline({
    editor,
    ref,
    take,
    graph,
    getChannel: () => panel.current,
    isPlaying: () => playing,
    playable,
    play,
    release,
    seekMark,
    seek,
    edit,
    insert
  })
  function drawKeys() {
    timeline.drawKeys()
  }
  const { frameText } = timeline
  repaintLabels = () => {
    const wasComparing = document.body.classList.contains('pairing')
    if (!wasComparing) title()
    else $('#name').value = display(editor.clip.name)
    graph.time(true)
    changed()
  }
  function refresh() {
    panel.update()
    const { selected } = panel,
      p = rig.p
    const matchW =
      editor.clip.end === 95 &&
      referenceId(editor.clip.reference?.name) === jumpSource?.reference?.name &&
      !editor.clip.reference?.offset
    seatViews(editor.clip, selected)
    $('#detailViews').hidden =
      !matchW || !['action', 'head', 'earL', 'earR', 'stride', 'FL', 'FR'].includes(selected)
    $('#tailTakes').hidden = selected !== 'tail' || !matchW || !p['tail.unit']
    if (!$('#tailTakes').hidden && !playing) {
      const equal = source =>
        Object.keys(fields).every(
          k =>
            !k.startsWith('tail') ||
            JSON.stringify(editor.clip.curves[k]) === JSON.stringify(source.curves[k])
        )
      const matched = library.find(
        a => (a.id === '乙-白底扑跃96帧' || a.id === '乙-扬尾对照') && equal(a.clip)
      )
      select('tailline', matched?.id || '')
    }
    $('#interp').value = editor.clip.interpolation
    $('#remove').disabled = !editor.frames.includes(editor.at)
    frameText()
  }
  function pause() {
    exact.cancel()
    cleanReplay = false
    stream.full()
    if (take.stop()) {
      release()
      drawKeys()
    }
    playing = false
    $('#screenPlay').innerHTML = $('#play').innerHTML = icon('play')
    $('#play').setAttribute('aria-label', '播放')
    accum = 0
    changed()
  }
  function release() {
    exact.cancel()
    cleanReplay = false
    take.drop()
    if (sim.active) sim.release()
    demo = null
    select('test', '')
    $('#marker').hidden = true
    changed()
  }
  function pose(reset = false) {
    if (frozen) {
      reset = true
      frozen = false
    }
    rig.pose(editor.pose)
    if (reset) {
      release()
      sim.seek()
      flight.clear()
    } else sim.sync()
    view.deform()
    changed()
  }
  function rebuild(reset = false) {
    stream.reset()
    title()
    physics()
    pose(reset)
    drawKeys()
    refresh()
    status()
    ref.refresh()
  }
  function edit(fn, reset = false) {
    pause()
    editor.frame = editor.at
    editor.perform(fn)
    rebuild(reset)
  }
  function begin() {
    pause()
    editor.frame = editor.at
    editor.begin()
  }
  function apply(values) {
    editor.write(values)
    pose()
    refresh()
  }
  function finish() {
    editor.end()
    drawKeys()
    status()
    changed()
  }
  function playable() {
    if (editor.dirty) {
      notify('当前姿势未写入，请按 K 打帧或点「放弃」', true)
      return false
    }
    return true
  }
  function seek(t, force = false) {
    if (!force && !playable()) return
    pause()
    editor.frame = clamp(Math.round(t), 0, editor.clip.end)
    pose(true)
    refresh()
    $('#reviewNote').textContent = '拖动时预览姿势'
    if (!force && $('#exactSeek').checked && sim.enabled && !take.on) locate(126)
  }
  // Built-in chapters have exact physical states. Use them immediately,
  // but never invoke an unbounded synchronous replay on a modified action.
  function seekMark(t) {
    seek(t)
    const cache = exact.cache
    if (!t || !sim.enabled || !cache.index || take.on || editor.at !== t) return
    cache.sync(editor.clip)
    if (cache.before(t * TICKS_PER_FRAME)?.tick === t * TICKS_PER_FRAME) review(t)
  }
  function play() {
    if (playing) {
      pause()
      if (!sim.active && !sim.body.moving) {
        editor.frame = editor.at
        pose()
      }
      refresh()
      return
    }
    const certified = frozen
    frozen = false
    if (!playable()) return
    const [a, b] = playbackRange(editor.clip, take.on)
    if (editor.frame >= b || editor.frame < a) seek(a)
    exact.cancel()
    cleanReplay =
      sim.enabled &&
      sim.mix === 1 &&
      !sim.active &&
      !take.on &&
      !demo &&
      sim.body.step === editor.frame * TICKS_PER_FRAME &&
      (editor.frame === 0 || (certified && JSON.stringify(editor.clip) === frozenClip))
    if (cleanReplay) exact.cache.sync(editor.clip)
    playing = true
    endHold = 0
    previous = performance.now()
    accum = 0
    $('#screenPlay').innerHTML = $('#play').innerHTML = icon('pause')
    $('#play').setAttribute('aria-label', '暂停')
    changed()
  }
  // Review explicitly replays every 1/120 s step, independent of display rate.
  let frozenClip = ''
  function review(t = editor.at, forward = false) {
    if (!playable()) return
    if (!sim.enabled) {
      seek(t)
      return
    }
    pause()
    const end = clamp(Math.round(t), 0, editor.clip.end)
    const key = JSON.stringify(editor.clip)
    const resume =
      frozen &&
      forward &&
      end >= editor.frame &&
      key === frozenClip &&
      sim.body.step === editor.frame * TICKS_PER_FRAME &&
      (!editor.clip.grabEvents?.some(a => a.startStep <= sim.body.step && a.releaseStep > sim.body.step) ||
        sim.replaying)
    const store = exact.cache
    if (!resume) release()
    const at = resume
      ? editor.frame * TICKS_PER_FRAME
      : store.resume(sim, editor.clip, TICKS_PER_FRAME * end, flight)
    frozenClip = key
    for (let step = at + 1; step <= TICKS_PER_FRAME * end; step++) {
      stepReview(rig, sim, flight, editor.clip, step)
      if (step % store.stride === 0) store.add(snapshot(sim, flight))
    }
    if (end * TICKS_PER_FRAME !== at && !sim.active) store.add(snapshot(sim, flight))
    editor.frame = end
    frozen = true
    view.deform()
    refresh()
    changed()
    $('#reviewNote').textContent =
      at === end * TICKS_PER_FRAME
        ? '已恢复第 ' + end + ' 帧'
        : at
          ? '从第 ' + at / TICKS_PER_FRAME + ' 帧复算'
          : '从起点复算'
  }
  function locate(debounce = 0) {
    if (!playable() || !sim.enabled || take.on) return
    pause()
    const m = editor.clip,
      frame = editor.at
    exact.go(
      m,
      frame,
      () => {
        if (!playing && editor.clip === m && editor.at === frame && sim.enabled && !editor.dirty) {
          const from = exact.from / TICKS_PER_FRAME
          review(frame)
          $('#reviewNote').textContent =
            from === frame ? '已恢复第 ' + frame + ' 帧' : from ? '从第 ' + from + ' 帧复算' : '从起点复算'
        }
      },
      debounce
    )
  }
  $('#freeze').onclick = () => {
    if (exact.active) exact.cancel()
    else locate()
  }
  $('#exactSeek').onchange = e => {
    if (e.target.checked) locate()
    else exact.cancel()
  }
  const tails = arc => ({
    'tail.arc': arc,
    'tail1.side': 0,
    'tail2.side': 0,
    'tail3.side': 0,
    'tail1.curl': 0,
    'tail2.curl': 0,
    'tail3.curl': 0
  })
  for (const b of $$('[data-unit]'))
    b.onclick = () => {
      const unit = +b.dataset.unit
      edit(() => {
        editor.clip.contacts['tail.unit'] = [[0, unit]]
      }, true)
      group('tail')
      notify(unit ? '尾巴独立跟随 · 保持长度与粗细' : '尾巴随身体参与软体')
    }
  for (const b of $$('[data-arc]'))
    b.onclick = () => {
      edit(() => editor.write(tails(+b.dataset.arc)))
      group('tail')
    }
  $('#tailView').onclick = () => view.orient('back', true)
  $('#sideView').onclick = () => view.orient('side', true)
  for (const b of $$('[data-drape]'))
    b.onclick = () => {
      edit(() => editor.write({ 'tail.drape': +b.dataset.drape }))
      group('tail')
      focusChannel('tail.drape')
    }
  $('#centerAll').onclick = () => {
    if (!playable()) return
    edit(() => {
      for (const k of Object.keys(tails(0))) delete editor.clip.curves[k]
      const frames = [...new Set([0, ...editor.frames, editor.clip.end])].sort((a, b) => a - b)
      editor.clip.curves['tail.arc'] = frames.map(t => [t, 0])
    })
    group('tail')
    notify('整段尾巴已居中，保留上抬曲线')
  }
  $('#sweep').onclick = () => {
    const demo = rig.p['tail.unit'] && library.find(a => a.id === '独立尾巴-摆尾与下蹲')
    load(demo ? structuredClone(demo.clip) : sweepClip())
    group('tail')
  }
  $('#autokey').onclick = () => {
    if (editor.dirty) edit(() => editor.write({ ...editor.pending }, true))
    editor.auto = !editor.auto
    status()
  }
  $('#discard').onclick = () => edit(() => (editor.pending = {}))
  function insert() {
    edit(() => editor.insert())
    notify('已写入第 ' + editor.at + ' 帧的完整姿势')
  }
  $('#commit').onclick = $('#insert').onclick = insert
  $('#copy').onclick = () => {
    editor.copied = { ...rig.p }
    status()
    notify('已复制当前姿势')
  }
  $('#paste').onclick = () => {
    if (editor.copied) edit(() => editor.write(editor.copied, true))
  }
  $('#remove').onclick = () => {
    if (playable()) edit(() => editor.remove())
  }
  $('#name').onchange = e => edit(() => (editor.clip.name = e.target.value.trim() || '未命名动作'))
  $('#interp').onchange = e => edit(() => (editor.clip.interpolation = e.target.value))
  $('#frame').onchange = e => {
    if (Number.isFinite(e.target.valueAsNumber)) seek(e.target.valueAsNumber)
    e.target.value = editor.at
  }
  $('#frame').onkeydown = e => {
    if (e.key === 'Enter') e.target.blur()
  }
  $('#play').onclick = play
  function stepFrame(delta) {
    if (!playable()) return
    const t = clamp(editor.at + delta, 0, editor.clip.end)
    if (!sim.enabled || take.on || !(frozen || exact.active)) {
      seek(t)
      return
    }
    if (
      frozen &&
      delta > 0 &&
      sim.body.step === editor.at * TICKS_PER_FRAME &&
      JSON.stringify(editor.clip) === frozenClip
    ) {
      review(t, true)
    } else {
      seek(t, true)
      locate()
    }
  }
  $('#next').onclick = () => stepFrame(1)
  $('#prev').onclick = () => stepFrame(-1)
  $('#rate').onchange = e => (rate = Number(e.target.value))
  $('#loop').onclick = e => pressed(e.currentTarget, (loop = !loop))
  function history(back) {
    pause()
    if (editor.undo(back)) {
      rebuild(true)
      notify(back ? '已重做' : '已撤销')
    }
  }
  $('#undo').onclick = () => history(false)
  $('#redo').onclick = () => history(true)
  function togglePhysics() {
    editor.perform(() => {
      editor.clip.physics.enabled = !sim.enabled
    })
    physics()
    status()
  }
  $('#physics').onclick = togglePhysics
  $('#soft').oninput = e => {
    if (!editor.initial) editor.begin()
    editor.clip.physics.softness = e.target.valueAsNumber / 100
    physics()
  }
  $('#soft').onchange = $('#soft').onpointercancel = () => finish()
  $('#guide').onclose = () => $('#help').focus()
  $('#help').onclick = () => $('#guide').showModal()
  $('#close').onclick = () => $('#guide').close()

  function exportClip() {
    if (!playable()) return
    const m = validate({ ...editor.clip, camera: view.locked ? ref.back : view.camera() })
    validateRef(m.reference)
    const blob = new Blob([JSON.stringify(m, null, 2) + '\n'], { type: 'application/json;charset=utf-8' })
    const link = document.createElement('a')
    link.download = display(m.name).replace(/[<>:"/\\|?*]/g, '-') + '.json'
    link.href = URL.createObjectURL(blob)
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 10000)
    savePoint('已导出')
    notify('已生成可编辑的动作 JSON')
  }
  function load(m, builtin = false) {
    validate(m)
    validateTakes(m)
    validateRef(m.reference)
    pause()
    release()
    ref.switch('free')
    editor.load(m)
    view.restore(m.camera)
    pressed($('#loop'), (loop = !m.once))
    rebuild(true)
    savePoint(builtin ? '内置动作' : '已载入')
    // The header already identifies a preset. Keep the paws visible
    // during the first seconds of playback, especially on a phone.
    if (builtin) $('#toast').hidden = true
    else notify('已载入 ' + m.name)
  }
  $('#save').onclick = exportClip
  function openExample(example, linked = false) {
    load(structuredClone(example.clip), true)
    const lift = example.group === 'lift'
    switchTool(lift ? 'lift' : 'pose')
    const swipe = example.id === '连环拍'
    group(swipe ? 'FL' : lift ? 'body' : example.group)
    if (swipe) focusChannel('FL.wind')
    if (linked && shown && !lift) $('#handles').click()
    // A garden clip plays once in the game. Repeat the closed cycles
    // here for inspection without changing the saved clip's once flag.
    if (example.shortcut && example.group === 'action') {
      pressed($('#loop'), (loop = true))
      if (linked && swipe) {
        rate = 0.5
        $('#rate').value = '.5'
      }
    }
    if (example.group === 'spine') {
      // See both sides of the stride. Keep headroom for a full leap, and
      // frame the shorter cycles closer to the ground to read the feet.
      const leap = example.id === '跳跃'
      view.restore({
        yaw: -69,
        elevation: 10,
        zoom: leap ? 1 : 1.28,
        pan: [0, leap ? 0 : -0.64, 0],
        inspect: true
      })
      if (!bones) $('#bones').click()
      if (linked) {
        rate = 0.25
        $('#rate').value = '.25'
      }
    }
    play()
  }
  const library = shelf({ load, openExample, pause, group, switchTool, release })
  const baked = $('#bookmarks')
  if (baked && !location.search.includes('cold=1') && baked.textContent.length > 2)
    exact.cache.index = new Bookmarks(library, sim, rest, baked)
  // Open in a fresh context so that comparing a source never loses local edits.
  $('#cpNew').onclick = () => {
    const r = editor.clip.reference
    const k = {
      '参考甲.mp4': 'A',
      '参考乙.mp4': 'B',
      '参考丙.mp4': 'C',
      '参考乙 · 可灵第一版白底 4 秒.mp4': 'W'
    }[referenceId(r?.name)]
    $('#cpNew').href = k ? '#compare-' + k + '-' + clamp(editor.at + (r.offset || 0), 0, 9999) : '#compare'
  }
  const jumpSource = library.find(a => a.id === '乙-白底扑跃96帧')?.clip
  $('#highJump').onclick = () => {
    if (playable()) {
      pause()
      seekMark(31)
    }
  }
  for (const b of $$('[data-tailline]'))
    b.onclick = () => {
      if (!playable()) return
      const source = library.find(a => a.id === b.dataset.tailline)
      if (!source || editor.clip.end !== source.clip.end) return
      edit(() => {
        const dst = editor.clip.curves
        for (const k in dst) if (k.startsWith('tail')) delete dst[k]
        for (const k in source.clip.curves)
          if (k.startsWith('tail')) dst[k] = structuredClone(source.clip.curves[k])
      }, true)
      group('tail')
      focusChannel('tail.width')
      notify('已套用「' + b.textContent + '」· 保留当前镜头和身体，可撤销')
    }
  const { seatViews, detailView } = mountInspector({
    view,
    editor,
    take,
    playable,
    pause,
    release,
    seekMark,
    seek,
    group,
    focusChannel,
    changed,
    handlesVisible: () => shown,
    chapters: timeline.chapters
  })

  $('#record').onclick = () => {
    if (take.on) {
      pause()
      return
    }
    if (!playable()) return
    pause()
    release()
    if (tool === 'pose') switchTool('lift')
    seek(0)
    sim.mix = 1
    sim.seek()
    flight.clear()
    view.deform()
    take.arm()
    changed()
  }
  $('#eraseTakes').onclick = () => edit(() => (editor.clip.grabEvents = []), true)
  $('#open').onclick = () => $('#file').click()
  $('#file').onchange = async e => {
    const f = e.target.files[0]
    if (!f) return
    try {
      if (f.size > 8000000) throw Error('文件超过 8 MB')
      load(JSON.parse((await f.text()).replace(/^\uFEFF/, '')))
    } catch (err) {
      notify('载入失败，当前动作已保留。' + err.message.slice(0, 60), true)
    } finally {
      e.target.value = ''
    }
  }
  function switchTool(mode) {
    if (!sim.replaying) release()
    tool = mode
    const push = mode !== 'pose',
      lifting = mode === 'lift'
    view.liftView(lifting)
    pressed($('#pose'), !push)
    pressed($('#force'), tool === 'force')
    pressed($('#lift'), lifting)
    if (push && !sim.enabled) togglePhysics()
    $('#posing').hidden = push
    $('#lifting').hidden = !lifting
    $('#pushing').hidden = tool !== 'force'
    $('#autokey').hidden = push
    $('#panel').textContent = lifting ? '提起与落地' : push ? '局部施力' : '角色控制'
    $('#handles').disabled = push
    $('#dragopts').hidden = push
    s.classList.toggle('force', push)
    s.classList.toggle('lift', lifting)
    $('.inspector').scrollTop = 0
    changed()
  }
  $('#pose').onclick = () => switchTool('pose')
  $('#force').onclick = () => switchTool('force')
  $('#lift').onclick = () => switchTool('lift')
  $('#screenLift').onclick = () => {
    switchTool('lift')
    $('#screenLift').blur()
  }
  $('#place').onclick = () => {
    release()
    frozen = false
    rig.pose(editor.pose)
    sim.seek()
    flight.clear()
    view.deform()
    changed()
  }
  function launchDrop() {
    if (!playable()) return
    if (tool !== 'lift') switchTool('lift')
    release()
    frozen = false
    if (!playing) play()
    flight.clear()
    sim.at(gripSpot, true)
    demo = { key: 'lift', t: 0 }
    changed()
  }
  $('#drop').onclick = $('#screenDrop').onclick = launchDrop
  $('#bones').onclick = () => {
    stream.full()
    pressed($('#bones'), (bones = !bones))
    changed()
  }
  $('#handles').onclick = () => {
    pressed($('#handles'), (shown = !shown))
    changed()
  }
  let dimTimer
  function wake() {
    if (!document.body.classList.contains('clean')) return
    clearTimeout(dimTimer)
    document.body.classList.remove('dim')
    dimTimer = setTimeout(() => document.body.classList.add('dim'), 1900)
  }
  window.addEventListener('pointermove', wake)
  window.addEventListener('pointerdown', wake)
  $('#screenPlay').onclick = () => {
    play()
    $('#screenPlay').blur()
  }
  $('#screenTriple').onclick = () => {
    view.split(!view.camera().triple)
    $('#screenTriple').blur()
  }
  $('#screenForce').onclick = () => {
    switchTool(tool === 'force' ? 'pose' : 'force')
    $('#screenForce').blur()
  }
  $('#exitClean').onclick = () => $('#clean').click()
  $('#clean').onclick = () => {
    pressed($('#clean'), document.body.classList.toggle('clean'))
    wake()
    view.resize()
    changed()
  }
  // Same five local pulls as the 14 regression. Targets are mapped by neutral node ID, even in motion.
  const tests = {
    head: [
      [0, 2.41, 0],
      [0.09, -0.45, 0.04]
    ],
    ear: [
      [1.04, 2.45, -0.64],
      [0.12, -0.25, 0.19]
    ],
    body: [
      [0.5, 0.51, -0.28],
      [-0.21, 0.14, 0.085]
    ],
    tail: [
      [-0.41, 0.32, -1.36],
      [0.096, 0.27, -0.21]
    ],
    paw: [
      [0.33, 0.09, 0.195],
      [0.08, 0.235, 0.12]
    ]
  }
  for (const b of $$('[data-test]'))
    b.onclick = () => {
      const key = b.dataset.test,
        prev = demo?.key
      release()
      if (key === prev) return
      const [point, delta] = tests[key]
      frozen = false
      sim.at(point, false)
      demo = { key, delta, t: 0 }
      select('test', key)
    }
  $('#relax').onclick = () => {
    frozen = false
    release()
  }

  const drawHandles = handleLayer(view, categoryOf)
  function handles() {
    drawHandles({ bones, tool, selected: panel.selected, shown, playing })
  }

  const { stop } = mountInput({
    view,
    editor,
    take,
    flight,
    stage: s,
    getTool: () => tool,
    getSelection: () => panel.selected,
    isPlaying: () => playing,
    resetClock: () => {
      previous = performance.now()
      accum = 0
    },
    unfreeze: () => {
      frozen = false
    },
    release,
    pause,
    play,
    pose,
    begin,
    apply,
    finish,
    focusChannel,
    group
  })
  function framing(mode) {
    if (view.locked) return
    const cam = editor.clip.camera,
      base = cam?.gate ? { yaw: cam.yaw, elev: cam.elev, ...cam.gate } : editor.clip.reference?.camera
    if (!base || mode === 'free') {
      view.orient('home', true)
      return
    }
    view.calibrate({ ...base, safe: mode !== 'exact' }, false)
  }
  $('#framing').onclick = () => {
    framing(view.camera().gate?.safe ? 'exact' : 'safe')
    $('#framing').blur()
  }
  function read() {
    const camera = view.camera(),
      volume = sim.volume()
    pressed($('#screenLift'), tool === 'lift')
    pressed($('#screenForce'), tool === 'force')
    pressed($('#screenTriple'), camera.triple)
    const fr = $('#framing')
    fr.hidden = (!editor.clip.camera?.gate && !editor.clip.reference?.camera) || view.locked
    const title = camera.gate ? (camera.gate.safe ? '完整构图' : '原片构图') : '回到跟拍'
    if (fr.textContent !== display(title)) {
      fr.textContent = title
      fr.title = camera.gate?.safe ? '切换至原片构图，头顶可能出画' : '切换到自动留边的跟拍构图'
    }
    $('#zoom').textContent = Math.round(camera.zoom * 100) + '%'
    $('#vol').textContent = (100 * volume.ratio).toFixed(2) + '%'
    $('#minJ').textContent = volume.min.toFixed(3)
    $('#minJ').classList.toggle('warn', volume.min < 0.25)
    $('#ms').textContent = frameMS && !frozen && (playing || sim.moving) ? frameMS.toFixed(1) : '—'
    $('#live').textContent = frozen
      ? '物理定格 · ' + editor.at * TICKS_PER_FRAME + ' 步'
      : sim.enabled
        ? '软体物理'
        : '纯骨骼'
    const message = sim.active
      ? '正在拖动' + labels[sim.kind[sim.source]]
      : sim.moving
        ? '弹性跟随中'
        : '按住表面或选择上方测试'
    if (tool === 'force') $('#touchState').textContent = message
    if (tool === 'lift') flight.render()
    if (sim.failed) {
      release()
      notify('施力超出安全范围，已回到当前姿势', true)
    }
    Object.assign(s.dataset, {
      mode: view.mode,
      view: camera.triple ? 'three' : camera.view || 'free',
      nodes: sim.n,
      tets: K.tets.length,
      moving: sim.moving,
      active: sim.active,
      volume: volume.ratio,
      minJ: volume.min,
      flipped: volume.flipped,
      frame: editor.frame,
      playing,
      frozen,
      physics: sim.enabled,
      blend: sim.mix,
      group: panel.selected,
      tool,
      phase: sim.body.phase,
      grounded: sim.body.grounded,
      height: sim.body.minNode,
      contacts: sim.body.contacts
    })
  }
  function tick() {
    const wasPlaying = playing,
      recording = take.on
    if (playing) {
      const m = editor.clip
      const next = nextPlayback(m, editor.frame, endHold, loop, recording)
      endHold = next.hold
      if (next.stop) pause()
      if (next.frame < editor.frame && sim.replaying) release()
      editor.frame = next.frame
      stream.pose(m, editor.frame, sample(m, Math.min(editor.frame, next.end)), playing && !bones)
      if (next.frame === next.start && editor.clip.once && !sim.active) sim.seek()
    }
    if (demo?.key === 'lift') {
      sim.pull(...demoPath(demo.t))
      if (demo.t++ >= releaseAt) release()
    } else if (demo) {
      const f = clamp(demo.t / 39, 0, 1)
      sim.pull(...demo.delta.map(x => x * f))
      if (++demo.t > 72) release()
    }
    if (recording && wasPlaying) take.capture(Math.round(editor.frame * TICKS_PER_FRAME))
    if (wasPlaying && !recording && !demo && !endHold)
      takeStep(sim, editor.clip, Math.round(editor.frame * TICKS_PER_FRAME))
    sim.tick(wasPlaying)
    flight.sample()
    if (cleanReplay && wasPlaying) {
      const step = sim.body.step
      if (
        step !== Math.round(editor.frame * TICKS_PER_FRAME) ||
        demo ||
        recording ||
        (sim.active && !sim.replaying)
      )
        cleanReplay = false
      else if (step % exact.cache.stride === 0) exact.cache.add(snapshot(sim, flight))
    }
  }
  function animate(now) {
    const ms = now - previous,
      dt = clamp(ms * 0.001, 0, 0.1)
    previous = now
    const live =
      !frozen &&
      (playing ||
        sim.active ||
        sim.moving ||
        sim.tailMotion.busy ||
        sim.tracking ||
        sim.mix !== Number(sim.enabled) ||
        demo !== null)
    if (live) {
      const t0 = performance.now()
      if (ms > 1 && ms < 250) frameMS = frameMS ? 0.875 * frameMS + 0.125 * ms : ms
      accum = Math.min(4, accum + dt * HZ * (playing ? rate : 1))
      let steps = 0
      while (accum >= 1) {
        accum--
        tick()
        steps++
      }
      if (steps) {
        view.timing.solve = performance.now() - t0
        view.deform()
        if (playing) refresh()
        else frameText()
        dirty = true
      }
    } else accum = 0
    if (view.draw(dt, dirty)) {
      handles()
      read()
      dirty = false
    }
    requestAnimationFrame(animate)
  }
  // Read-only snapshots for offline regression and a single controller API shared with the editor.
  window.kitten = Object.freeze({
    get clip() {
      return structuredClone(editor.clip)
    },
    get pose() {
      return { ...rig.p }
    },
    get examples() {
      return library.map(a => a.id)
    },
    get recording() {
      return take.on
    },
    get camera() {
      return view.camera()
    },
    get referenceFrame() {
      return document.querySelector('#refFrame').dataset.frame
    },
    get dynamics() {
      return sim.state()
    },
    get events() {
      return structuredClone(sim.body.events)
    },
    get collisions() {
      return sim.self.report()
    },
    get applied() {
      return { ...rig.applied }
    },
    get automaticTailLift() {
      return rig.autoTailLift
    },
    get checkpoints() {
      return exact.info
    },
    get stream() {
      return stream.info
    },
    get frame() {
      return editor.frame
    },
    get timing() {
      return { ...view.timing }
    },
    geometry: () => pos.slice(),
    nodes: () => sim.p.slice(),
    rest: () => rest.slice(),
    framing,
    seek,
    play,
    pause,
    review,
    advanceTo: t => review(t, true),
    select: group,
    load: m => load(structuredClone(m)),
    set: values => edit(() => editor.write(values, true)),
    insert,
    sample: t => sample(editor.clip, t),
    view: k => view.orient(k, true)
  })
  view.restore(editor.clip.camera)
  physics()
  sim.mix = Number(sim.enabled)
  pose(true)
  group('body')
  title()
  savePoint('内置动作')
  switchTool('pose')
  if (['side', 'center', 'sweep'].includes(preset)) {
    group('tail')
    $('#handles').click()
    if (preset === 'side') {
      view.orient('side', true)
      focusChannel('tail.drape')
    }
  }
  await view.prepared
  view.draw(0.02, true)
  handles()
  read()
  $('#load').remove()
  s.dataset.restError = view.error
  s.dataset.ready = 'true'
  const chosen = library.find(
    a => a.id === shortcuts[preset] || encodeURIComponent(a.id) === preset || a.shortcut === preset
  )
  if (chosen) openExample(chosen, true)
  if (/^compare(?:-[ABCW](?:-\d{1,4})?)?$/.test(preset)) {
    switchTool('pose')
    if (shown) $('#handles').click()
    compare({
      view,
      editor,
      shots,
      load,
      library,
      group,
      ref,
      stop,
      seek,
      exact,
      review,
      framing,
      changed,
      preset
    })
  }
  if (preset === 'air' || preset === 'loft') {
    const m = library.find(a => a.id === (preset === 'loft' ? '乙-扬尾对照' : '乙-白底扑跃96帧'))
    if (m) {
      load(structuredClone(m.clip), true)
      group('tail')
      review(31)
      framing('safe')
      if (shown) $('#handles').click()
    }
  }
  if (['root42', 'fold50', 'paw68'].includes(preset)) {
    switchTool('pose')
    detailView(Number(preset.slice(-2)))
  }
  if (preset === 'sweep') play()
  if (preset === 'faces') {
    switchTool('pose')
    group('eyes')
    play()
  }
  if (!preset) {
    pressed($('#loop'), (loop = !editor.clip.once))
    switchTool('pose')
    group('action')
    if (shown) $('#handles').click()
    play()
  }
  if (['lift', 'play', 'landing', 'demo'].includes(preset)) {
    if (sim.enabled) switchTool('lift')
    if (preset === 'play') $('#clean').click()
    if (preset === 'demo') launchDrop()
    else play()
  }
  previous = performance.now()
  requestAnimationFrame(animate)
}
start().catch(e => {
  console.error(e)
  const el = $('#load')
  if (el) el.textContent = '无法载入。请使用支持 WebGL 2 的新版 Chrome 或 Edge。' + e.message
})
