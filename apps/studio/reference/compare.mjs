import { currentLanguage } from '#platform/language.mjs'
import { display } from '../english.mjs'
import { referenceId, referenceFile } from './files.mjs'
import { FPS } from '#core/time.mjs'
// One running editor, one display mesh. The split view borrows its WebGL
// stage and returns it, still frozen at the same solver tick, on Edit.
import { Vector3 } from '#three/three.module.js'
import { picks, whiteChapters } from './picks.mjs'
import { movie } from './mp4.mjs'
const el = id => document.getElementById(id),
  all = sel => [...el('pair').querySelectorAll(sel)]
function highlight(key, value) {
  for (const b of all('[data-' + key + ']')) b.setAttribute('aria-pressed', String(b.dataset[key] === value))
}
const modes = {
  shot: '原机位',
  safe: '全身',
  front: '正面',
  side: '侧面',
  back: '背面',
  top: '俯视',
  custom: '自由视角'
}
const asTime = t =>
  Math.floor(t / FPS / 60) +
  ':' +
  String(Math.floor(t / FPS) % 60).padStart(2, '0') +
  ' · ' +
  String(t % FPS).padStart(2, '0') +
  'f'
const limit = (v, a, b) => Math.min(b, Math.max(a, Math.round(+v || 0)))
const filled = (e, n) => {
  e.value = n
  e.style.setProperty('--v', (100 * n) / e.max + '%')
}

export function compare({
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
}) {
  const shell = el('pair'),
    stage = el('stage'),
    original = stage.parentNode,
    anchor = stage.nextSibling
  const photo = el('cpPhoto'),
    overlay = el('cpOverlay'),
    strip = el('cpStrip')
  const cached = JSON.parse(el('pairData').textContent),
    compareTip = el('cpTip').dataset.tip
  const thumbnails = () => !!cached[key]
  const selectedOnly = () => !source && thumbnails()
  const ctrl = new AbortController(),
    opts = { signal: ctrl.signal }
  let key,
    item,
    t = 0,
    eye = Object.keys(cached).length ? 'shot' : 'safe',
    surface = 'skin',
    source = null,
    requestId = 0,
    token = 0,
    exited = false
  let imageReady = false,
    poseReady = false,
    timer
  const uncut = document.createElement('canvas')
  let crop = matchMedia('(max-width:600px)').matches,
    scale = 1,
    cx = 0.5,
    cy = 0.5
  const history = new Map(),
    sources = new Map()
  const canvas = stage.querySelector(':scope > canvas')
  let pending = false
  const current = () => document.body.classList.contains('pairing') && !exited
  const note = s => {
    const n = el('cpNote')
    n.hidden = false
    n.textContent = s
    clearTimeout(timer)
    timer = setTimeout(() => (n.hidden = true), 3200)
  }
  function status() {
    const hasReference = !!source || thumbnails()
    el('cpSolving').hidden = poseReady
    el('cpWaiting').hidden = imageReady
    el('cpSave').disabled = !imageReady || !poseReady
    el('cpEdit').disabled = !poseReady
    shell.dataset.reference = source ? 'video' : hasReference ? 'frames' : 'none'
    shell.querySelector('[data-shade="blend"]').disabled = !hasReference
    photo.style.visibility = imageReady ? 'visible' : 'hidden'
    overlay.hidden = !imageReady || !poseReady || surface !== 'blend'
    stage.style.visibility = poseReady ? 'visible' : 'hidden'
    shell.dataset.ready = String((imageReady || !hasReference) && poseReady)
  }
  function shade(mode) {
    surface = mode
    view.setMode(mode === 'clay' ? 'clay' : 'skin')
    highlight('shade', mode)
    el('cpAlpha').hidden = mode !== 'blend'
    el('cpTip').hidden = mode === 'blend'
    status()
  }
  function camera(id) {
    if (surface === 'blend' && id !== 'shot') shade('skin')
    eye = id
    if (id === 'shot' || id === 'safe') framing(id === 'safe' ? 'safe' : 'exact')
    else if (id !== 'custom') view.orient(id, true)
    highlight('camera', id)
    el('cpCam').textContent = modes[id]
    shell.dataset.angle = id
    if (poseReady) focus()
    changed()
  }
  // In source view the same window is applied to the original and to the
  // orthographic lens. Other views keep their own free camera. The controller,
  // keyframes and exported reference calibration are never changed by this.
  function focus() {
    const match = eye === 'shot'
    const wanted = match && crop
    scale = 1
    cx = cy = 0.5
    if (match) framing('exact')
    if (wanted) {
      view.draw(1, true)
      const { gate, yaw, elev } = view.camera(),
        cam = view.frames[0].cam,
        p = view.rig.p
      const v = new Vector3()
      let a = 1,
        b = 0,
        c = 1,
        d = 0
      for (let i = 0; i < view.pos.length; i += 3) {
        v.fromArray(view.pos, i).project(cam)
        const x = 0.5 + 0.5 * v.x,
          y = 0.5 - 0.5 * v.y
        a = Math.min(a, x)
        b = Math.max(b, x)
        c = Math.min(c, y)
        d = Math.max(d, y)
      }
      scale = Math.max(1, Math.min(2.4, 0.84 / (b - a), 0.84 / (d - c), gate.span / 1.1))
      const center = (l, h) => Math.min(1 - 0.5 / scale, Math.max(0.5 / scale, (l + h) / 2))
      cx = center(a, b)
      cy = center(c, d)
      const offset = (n, s, u) => (n + s - 100 * (u - 0.5)) * scale - s
      view.calibrate(
        {
          yaw,
          elev,
          ...gate,
          span: gate.span / scale,
          dx: offset(gate.dx, p['shot.x'], cx),
          dy: offset(gate.dy, p['shot.y'], cy)
        },
        false
      )
    }
    shell.dataset.crop = String(scale)
    const btn = el('cpCrop')
    btn.setAttribute('aria-pressed', String(wanted))
    btn.textContent = wanted ? '还原画幅' : '同步放大'
    if (imageReady) repaint()
  }
  el('cpCrop').onclick = () => {
    crop = eye !== 'shot' || !crop
    camera('shot')
  }
  function repaint() {
    const w = uncut.width,
      h = uncut.height
    for (const surface of [photo, overlay]) {
      surface.width = w
      surface.height = h
      surface
        .getContext('2d', { alpha: false })
        .drawImage(uncut, w * (cx - 0.5 / scale), h * (cy - 0.5 / scale), w / scale, h / scale, 0, 0, w, h)
    }
  }
  function draw(frame, n) {
    if (t !== n || exited) return
    const w = frame.displayWidth || frame.naturalWidth || frame.videoWidth || frame.width
    const h = frame.displayHeight || frame.naturalHeight || frame.videoHeight || frame.height
    uncut.width = w
    uncut.height = h
    uncut.getContext('2d', { alpha: false }).drawImage(frame, 0, 0, w, h)
    repaint()
    photo.dataset.at = key + '-' + n
    imageReady = true
    status()
  }
  function refresh() {
    const v = ++requestId,
      stamp = t
    el('cpProgress').value = 0
    el('cpStep').textContent = '正在准备姿势'
    imageReady = poseReady = false
    delete photo.dataset.at
    if (surface === 'blend' && !source && !thumbnails()) shade('skin')
    status()
    if (source) source.data.request(t)
    else if (thumbnails()) {
      const im = strip.querySelector('[data-pick="' + t + '"] img')
      im.decode()
        .then(() => {
          if (v === requestId) draw(im, stamp)
        })
        .catch(() => {
          if (v === requestId) note('参考小图无法读取，可选择本机原片。')
        })
    }
    // Avoid a target-only preview with the same frame number. If a cached
    // pose is inexact, finish the intervening physics before showing the cat.
    exact.cancel()
    const ready = () => {
      if (v !== requestId || !current()) return
      review(stamp)
      focus()
      view.draw(1, true)
      stage.dataset.at = key + '-' + stamp
      poseReady = true
      status()
    }
    if (editor.clip.physics.enabled) exact.go(editor.clip, t, ready)
    else {
      seek(t, true)
      ready()
    }
  }
  function jump(n) {
    stop()
    if (selectedOnly() && !item.frames.includes(n))
      n = item.frames.reduce((a, b) => (Math.abs(a - n) <= Math.abs(b - n) ? a : b))
    t = limit(n, 0, editor.clip.end)
    history.set(key, t)
    const chapters = key === 'W' ? whiteChapters : shots[referenceId(editor.clip.reference.name)]
    el('cpTitle').textContent = chapters?.findLast(([f]) => f <= t)?.[1] || item.name
    el('cpAt').textContent = '第 ' + t + ' 帧'
    el('cpTime').textContent = asTime(t)
    el('cpSource').textContent = source ? '本机原片' : thumbnails() ? '原片截图' : '参考片'
    el('cpTip').textContent =
      source || thumbnails() ? compareTip : '拖动小猫旋转，滚轮缩放。载入原片后可并排对照、叠加或保存图片。'
    el('cpSourceTitle').textContent = '参考' + item.label + '　/　' + item.name
    el('cpHint').textContent = source
      ? source.data.engine + ' · ' + source.data.count + ' 帧 · 24 fps'
      : '选「' + referenceFile(editor.clip.reference.name) + '」可逐帧对照。'
    el('cpLoad').textContent = source ? (thumbnails() ? '返回精选画面' : '关闭原片') : '载入本机原片'
    el('cpCount').textContent = selectedOnly()
      ? '精选画面　' + (item.frames.indexOf(t) + 1) + ' / ' + item.frames.length
      : source
        ? '逐帧对照'
        : '动作预览'
    el('cpHotkey').hidden = !selectedOnly()
    el('cpEvery').hidden = selectedOnly()
    el('cpPrev').disabled = t === 0
    el('cpNext').disabled = t === (selectedOnly() ? item.frames.at(-1) : editor.clip.end)
    el('cpScrub').max = el('cpNum').max = editor.clip.end
    el('cpNum').value = t
    filled(el('cpScrub'), t)
    document.title = '小黑 · 溪畔小院｜小猫同帧对照 · ' + item.label + ' · 第 ' + t + ' 帧'
    const sel = thumbnails() ? item.frames.findLast(x => x <= t) : t
    for (const b of strip.children) {
      const on = +b.dataset.pick === sel
      b.setAttribute('aria-current', String(on))
      if (on) strip.scrollLeft = b.offsetLeft - (strip.clientWidth - b.clientWidth) / 2
    }
    shell.dataset.frame = t
    shell.dataset.track = key
    refresh()
  }
  function step(dir) {
    if (selectedOnly()) jump(item.frames[limit(item.frames.indexOf(t) + dir, 0, item.frames.length - 1)])
    else jump(t + dir)
  }
  function select(k, at) {
    token++
    key = k
    item = picks[key]
    source = sources.get(k) || null
    const entry = library.find(a => a.id === item.id)
    load(structuredClone(entry.clip), true)
    group('action')
    shell.style.setProperty('--aspect', editor.clip.reference.camera.aspect)
    highlight('track', k)
    strip.replaceChildren()
    strip.dataset.numbers = String(!thumbnails())
    for (const n of item.frames) {
      const b = document.createElement('button')
      b.dataset.pick = n
      b.setAttribute('aria-label', item.label + '第 ' + n + ' 帧')
      if (thumbnails()) {
        const im = new Image(),
          label = document.createElement('b')
        im.src = 'data:image/jpeg;base64,' + cached[k][n]
        im.alt = ''
        im.draggable = false
        label.textContent = n
        b.append(im, label)
      } else b.textContent = n
      b.onclick = () => jump(n)
      strip.append(b)
    }
    camera(eye === 'custom' ? 'shot' : eye)
    shade(surface)
    jump(at ?? history.get(k) ?? item.first)
  }
  function resetVideo(k) {
    const old = sources.get(k)
    sources.delete(k)
    old?.data.close()
    if (key === k && !exited) {
      source = null
      if (!thumbnails() && eye === 'shot') camera('safe')
      jump(t)
    }
  }
  function handleFile(file) {
    if (pending) return
    const id = ++token,
      k = key
    const expected = editor.clip.reference.name,
      length = editor.clip.end + 1
    if (referenceId(file.name) !== referenceId(expected)) {
      note('当前片段请选「' + referenceFile(expected) + '」')
      return
    }
    const entry = { file }
    pending = true
    el('cpLoad').disabled = true
    note('正在读取本机视频')
    const fail = () => {
      if (exited) return
      if (sources.get(k) === entry) resetVideo(k)
      if (k === key) note('视频解码失败，请重新选择本机原片。')
    }
    movie(
      file,
      (frame, n) => {
        if (entry === source) draw(frame, n)
      },
      fail
    )
      .then(data => {
        if (id !== token || exited) {
          data.close()
          return
        }
        if (
          data.count !== length ||
          Math.abs(data.fps - FPS) > 0.02 ||
          Math.abs(data.width / data.height - editor.clip.reference.camera.aspect) > 0.008
        ) {
          data.close()
          note('画幅、帧数或帧率与当前片段不符。')
          return
        }
        entry.data = data
        sources.set(k, entry)
        source = entry
        if (!thumbnails() && eye === 'safe') camera('shot')
        el('cpNote').hidden = true
        jump(t)
      })
      .catch(fail)
      .finally(() => {
        pending = false
        el('cpLoad').disabled = false
      })
  }

  function savePNG() {
    if (!imageReady || !poseReady) return
    const w = 620,
      h = Math.round(w / editor.clip.reference.camera.aspect),
      gap = 18,
      pad = 27,
      y = 94
    const out = document.createElement('canvas')
    out.width = 2 * (w + pad) + gap
    out.height = h + y + 58
    const ctx = out.getContext('2d'),
      x = pad + w + gap
    ctx.fillStyle = '#f6f4e9'
    ctx.fillRect(0, 0, out.width, out.height)
    const font = ' "Segoe UI", "Microsoft YaHei", sans-serif'
    ctx.fillStyle = '#123d34'
    ctx.font = '700 30px' + font
    const en = currentLanguage() === 'en'
    const prefix = en ? 'Reference ' + display(item.label) : '参考' + item.label
    const frame = en ? 'Frame ' + t : '第 ' + t + ' 帧'
    ctx.fillText(prefix + '  /  ' + el('cpTitle').textContent + '  ·  ' + frame, pad, 42)
    ctx.font = '500 20px' + font
    ctx.fillText(display('原片'), pad, 79)
    const cam = view.camera()
    const angle = eye === 'custom' ? '  ' + Math.round(cam.yaw) + '° / ' + Math.round(cam.elev) + '°' : ''
    const desc =
      display(modes[eye]) +
      angle +
      (scale > 1 ? '  ×' + scale.toFixed(2) : '') +
      '  ·  ' +
      {
        skin: display('外观'),
        clay: display('白模'),
        blend: display('叠加') + ' ' + el('cpFade').value + '%'
      }[surface]
    ctx.fillText(display('三维小猫') + '  ·  ' + desc, x, 79)
    ctx.drawImage(photo, pad, y, w, h)
    ctx.fillStyle = '#fafaf5'
    ctx.fillRect(x, y, w, h)
    // WebGL drawing buffers need to be read in the same task as rendering.
    view.draw(0, true)
    ctx.drawImage(canvas, x, y, w, h)
    if (surface === 'blend') {
      ctx.globalAlpha = +el('cpFade').value / 100
      ctx.drawImage(overlay, x, y, w, h)
      ctx.globalAlpha = 1
    }
    ctx.font = '500 19px' + font
    ctx.fillStyle = '#52685e'
    ctx.fillText(display('小猫动作室') + '    /    ' + asTime(t) + '    ·    24 fps', pad, y + h + 37)
    ctx.fillText(display(editor.clip.physics.enabled ? '软体物理 · 120 Hz' : '纯骨骼'), x, y + h + 37)
    const a = document.createElement('a')
    a.download = 'comparison-' + key + '-' + t + '-' + eye + '.png'
    out.toBlob(b => {
      if (!b) {
        note('无法生成图片')
        return
      }
      const url = URL.createObjectURL(b)
      a.href = url
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 12000)
    }, 'image/png')
  }
  function edit() {
    if (!poseReady || exited) return
    stop()
    exited = true
    requestId++
    token++
    ctrl.abort()
    const file = source?.file
    if (eye === 'shot') framing('exact')
    for (const x of sources.values()) x.data.close()
    source = null
    sources.clear()
    shell.hidden = true
    document.body.classList.remove('pairing')
    original.insertBefore(stage, anchor)
    stage.style.visibility = ''
    delete stage.dataset.at
    el('toast').hidden = true
    document.title = '小黑 · 溪畔小院｜小猫动作室 · ' + editor.clip.name
    if (file) {
      ref.show(true)
      ref.bind(file)
    }
    strip.replaceChildren()
    for (const d of [photo, overlay, uncut]) d.width = 0
    view.resize()
    changed()
    el('stage').focus({ preventScroll: true })
  }
  shell.hidden = false
  document.body.classList.add('pairing')
  el('cpStage').prepend(stage)
  el('cpLogo').replaceChildren(document.querySelector('header .brand svg').cloneNode(true))
  el('cpFile').onchange = e => {
    const file = e.target.files[0]
    e.target.value = ''
    if (file) handleFile(file)
  }
  el('cpLoad').onclick = () => {
    if (source) {
      token++
      resetVideo(key)
    } else el('cpFile').click()
  }
  for (const b of all('[data-track]'))
    b.onclick = () => {
      if (b.dataset.track !== key) select(b.dataset.track)
    }
  for (const b of all('[data-camera]')) b.onclick = () => camera(b.dataset.camera)
  for (const b of all('[data-shade]'))
    b.onclick = () => {
      if (b.dataset.shade === 'blend') camera('shot')
      shade(b.dataset.shade)
    }
  const fade = el('cpFade')
  fade.oninput = () => {
    filled(fade, +fade.value)
    overlay.style.opacity = +fade.value / 100
    shell.querySelector('output').textContent = fade.value + '%'
  }
  fade.oninput()
  el('cpPrev').onclick = () => step(-1)
  el('cpNext').onclick = () => step(1)
  el('cpScrub').oninput = e => jump(+e.target.value)
  el('cpNum').onchange = e => jump(+e.target.value)
  el('cpNum').onkeydown = e => {
    if (e.key === 'Enter') e.target.blur()
  }
  el('cpEdit').onclick = edit
  el('cpSave').onclick = savePNG
  // Preserve the user's orbit when switching between postures. Calibrated
  // overlay is meaningful only in the source camera, so dragging releases it.
  const moved = () => {
    if (eye !== 'custom' && !view.camera().gate) camera('custom')
  }
  stage.addEventListener(
    'pointermove',
    e => {
      if (e.buttons) moved()
    },
    opts
  )
  stage.addEventListener('wheel', moved, opts)
  strip.addEventListener(
    'wheel',
    e => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && strip.scrollWidth > strip.clientWidth) {
        strip.scrollLeft += e.deltaY
        e.preventDefault()
      }
    },
    { passive: false, ...opts }
  )
  window.addEventListener(
    'keydown',
    e => {
      if (!current() || e.target.matches('input') || e.ctrlKey || e.altKey || e.metaKey) return
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault()
        step(e.key === 'ArrowLeft' ? -1 : 1)
      }
      if (e.key === 'Home' || e.key === 'End') {
        e.preventDefault()
        jump(e.key === 'Home' ? 0 : selectedOnly() ? item.frames.at(-1) : editor.clip.end)
      }
    },
    opts
  )
  // The regular editor cancels outstanding work when its window is blurred.
  // Resume only this card if the window was covered during a long seek.
  const resume = () => {
    if (!document.hidden && !poseReady && !exact.active && current()) refresh()
  }
  document.addEventListener('visibilitychange', resume, opts)
  window.addEventListener('focus', resume, opts)
  const navigate = hash => {
    const match = /^compare(?:-([ABCW])(?:-(\d{1,4}))?)?$/.exec(hash)
    if (match) select(match[1] || 'C', match[2] == null ? undefined : Number(match[2]))
  }
  window.addEventListener('hashchange', () => navigate(location.hash.slice(1)), opts)
  navigate(preset)
  view.resize()
}
