import { startLanguage, writeText } from '#game/i18n/text.mjs'
import { stageLabel, prepareView } from '#game/controls/loading.mjs'
import { graphics } from '#game/world/lighting/quality.mjs'
import { mobile } from '#game/mobile.mjs'
import { Replay } from '#game/replay/replay.mjs'
import { effects } from '#game/world/landscape/fx.mjs'
import { world } from '#game/world/scene.mjs'
import { ui } from '#game/controls/panels.mjs'
import { controls } from '#game/controls/input.mjs'
import { bindOffers } from '#game/controls/offers.mjs'
import { defaultSeed, newSeed } from '#game/life/chance.mjs'
import { Control } from '#game/controls/control.mjs'
import { Finder } from '#game/controls/finder.mjs'
import { Hints } from '#game/controls/hints.mjs'
import { Coat } from '#game/controls/coat-panel.mjs'
import { PresentationClock } from '#game/character/presentation-clock.mjs'
import { Pace } from '#game/world/systems/pace.mjs'
import { PausedView } from '#game/world/systems/paused-view.mjs'
import { openingClimate } from '#game/world/systems/weather.mjs'
import { sound } from '#game/audio/sound.mjs'
import { soundPanel } from '#game/controls/sound-panel.mjs'
startLanguage()
const stage = document.getElementById('stage'),
  loading = document.getElementById('loading')
const onStage = key => stageLabel(loading, key)
const lib = JSON.parse(document.getElementById('library').textContent)
const opts = new URLSearchParams(location.search)
// Checks stop the clock and lead the kitten by hand, as they always did.
// ?test=auto only stops the clock and is otherwise the page people open.
const test = opts.has('test'),
  auto = !test || opts.get('test') === 'auto'
const still = test || matchMedia('(prefers-reduced-motion: reduce)').matches
const moods = {
  support: '支撑',
  held: '提起',
  flight: '腾空',
  fall: '下落',
  land: '触地',
  recover: '回弹',
  carry: '提起',
  air: '腾空',
  settle: '回稳',
  return: '接回动作'
}
// The browser blurs the garden again behind every button and card for each
// picture. All of them are painted all but solid, so a handset does without.
if (mobile) {
  const plain = document.createElement('style')
  plain.textContent = '*{backdrop-filter:none!important}'
  document.head.append(plain)
}
try {
  performance.mark('载入模块')
  const w = await world(stage, lib, { parallel: !opts.has('sync'), onStage })
  const { kit, rig } = w
  performance.mark('场景就绪')
  window.meadow = w
  Object.assign(w, {
    photo: false,
    press: false,
    stats: false,
    fast: false,
    slow: false,
    freeze: false,
    follow: false,
    effects: true,
    timeScale: 1,
    quality: 1,
    paused: test,
    lost: 0,
    fps: 0,
    frames: 0
  })
  w.graphics = graphics(w, !test)
  w.tape = new Replay(w, JSON.parse(document.getElementById('legacyCoin').textContent))
  // Every garden opened starts to flow here, a check with a stopped clock too. The
  // light is that of the default sky, so what is built already stays right.
  w.env.air.reset(openingClimate)
  // One number for this visit, drawn here and nowhere else. A reset, another
  // place, a take and its replay all keep it. Checks get the same day each time.
  w.env.life.begin(test ? defaultSeed : newSeed(), auto)
  w.control = new Control(w, auto)
  w.finder = new Finder(w, still)
  w.hints = new Hints(!test)
  w.coat = new Coat(w.cat.skin.uniforms, !test)
  w.ui = ui(w)
  if (opts.get('view') === 'bonsai') rig.exhibit()
  else if (auto && !opts.has('view')) w.finder.arrive(() => w.basket.tell('挑一样给它玩，或者看它自己逛'))
  if (opts.get('bg') === 'alpha') w.ui.backdrop('透明')
  if (opts.get('clean') === '1') document.getElementById('hud').hidden = true
  w.input = controls(w)
  // Before the materials are prepared, so the ring and the hand are among them.
  if (w.env.life.offer) bindOffers(w)
  w.fx = effects(w)
  w.sound = sound(w, !test)
  soundPanel(w)
  const clock = new PresentationClock()
  // Only a handset leaves out refreshes. The steps of the kitten never notice.
  const pace = (w.pace = w.graphics.handset ? new Pace() : null)
  const pausedView = pace && new PausedView(window)
  let last = 0,
    frames = 0
  w.clearClock = () => {
    clock.reset(performance.now())
    pace?.reset()
    pausedView?.wake()
    w.graphics.rest()
  }
  function step(n = 1, axis = null) {
    for (let i = 0; i < n; i++) {
      w.softness.settle()
      w.control.settle()
      w.tape.tick(axis || w.input.get())
    }
    return kit.st
  }
  function draw(delta = 0, force = false, alpha = 1, reuse = false) {
    if (force) pausedView?.wake()
    if (!reuse) w.fx.update(w.freeze ? 0 : delta)
    w.sound.hear(delta)
    if (!reuse) w.draw(delta, force, alpha)
    w.ui.refresh(force)
  }
  function fmt(a) {
    return Number(a).toFixed(1)
  }
  function stats() {
    const s = kit.s,
      b = s.body,
      q = kit.st,
      v = s.volume()
    writeText(
      document.getElementById('stats'),
      [
        q.id + '   ' + fmt(q.t) + ' 帧',
        fmt(w.fps) + ' fps   ' + (s.enabled ? '物理 120 Hz' : '骨骼'),
        (s.enabled ? moods[b.phase] || b.phase : '自由') +
          '  ·  ' +
          (q.id === '游泳' ? '游泳' : q.wet ? '涉水' : '陆地'),
        '体积 ' + fmt(100 * v.ratio) + '%   翻转 ' + v.flipped,
        '坐标 ' + fmt(q.x) + ' / ' + fmt(q.z)
      ].join('\n')
    )
  }
  function animate(now) {
    if (!w.running) return
    if (pace) {
      pace.capped = !w.graphics.every
      if (!pace.due(now)) {
        requestAnimationFrame(animate)
        return
      }
    }
    const begun = performance.now()
    const real = w.recovering ? 0 : clock.elapsed(now)
    if (!real) {
      requestAnimationFrame(animate)
      return
    }
    const delta = Math.min(real, 0.084)
    if (!w.freeze && !w.paused) {
      const n = clock.advance(real, w.timeScale, kit.pipe.readySteps)
      w.lost += clock.discarded
      if (n) {
        if (n > 1) step(n - 1)
        // With at least one whole tick still due, this draw presents just
        // the last pose. Contact tasks and the hand can read the fitted
        // height before the next tick has replaced it. Keep those exact.
        const q = w.env.life.q
        const lastOnly =
          n > 1 &&
          clock.alpha === 1 &&
          kit.pipe.queue.length >= kit.pipe.delay &&
          !w.tape.mode &&
          !q.task &&
          !q.paw &&
          !q.lead &&
          !kit.s.active &&
          !kit.s.body.override &&
          !kit.landShift
        w.cat.mark(lastOnly)
        step(1)
      }
    }
    w.input.update(delta)
    w.finder.update(delta)
    const exact = w.freeze || w.paused || w.tape.paused || w.tape.seeking
    const reuse = pausedView?.reuse(w, now, delta)
    draw(delta, false, exact ? 1 : clock.alpha, reuse)
    if (!reuse) {
      frames++
      w.frames++
      // Low-rate redraws of a paused view say nothing about the cost of play.
      if (pace && !w.recovering && !pausedView.idle)
        w.graphics.frame(real * 1000, performance.now() - begun, pace.aim)
    }
    if (now - last >= 510) {
      w.fps = (frames * 1000) / (now - last)
      frames = 0
      last = now
      if (w.stats) stats()
    }
    requestAnimationFrame(animate)
  }
  w.step = step
  w.flush = (n = 0, keys = null) => {
    if (w.recovering) return
    if (n) step(n, keys)
    draw(1, true)
  }
  w.info = () => ({
    id: kit.st.id,
    t: kit.st.t,
    tick: kit.st.tick,
    x: kit.st.x,
    y: kit.st.y,
    z: kit.st.z,
    yaw: kit.st.yaw,
    area: kit.st.area,
    goal: kit.d.destination,
    focus: kit.d.mood.focus.focus,
    mood: kit.d.mood.name,
    control: w.control.mode,
    active: kit.s.active,
    sim: kit.s.state(),
    physics: kit.s.enabled,
    worker: kit.pipe.info,
    fps: w.fps,
    droppedTime: w.lost,
    frames: w.frames
  })
  w.play = () => {
    if (w.running) return
    w.running = true
    pausedView?.wake()
    last = performance.now()
    clock.reset(last)
    requestAnimationFrame(animate)
  }
  await prepareView(w, stage, () => {
    draw(0, true)
    last = performance.now()
    frames = 0
    clock.reset(last)
  })
  addEventListener('resize', () => {
    w.graphics.rest()
    w.resize()
    if (!w.recovering) draw(0.05, true)
  })
  document.addEventListener('visibilitychange', w.clearClock)
  draw(1, true)
  performance.mark('初帧')
  if (still) loading.remove()
  else {
    // The paper of the title card is the paper around the garden.
    loading.classList.add('away')
    setTimeout(() => loading.remove(), 700)
  }
  stage.dataset.ready = 'true'
  if (!test) w.play()
} catch (e) {
  writeText(loading, '无法启动活动场。请用支持 WebGL 2 的浏览器打开。' + e.message)
  throw e
}
