import { writeText } from '#game/i18n/text.mjs'
import { HZ } from '#core/time.mjs'

// Each label belongs to a real build step. Yield after a change so a
// heavy mesh build cannot monopolise the page until it is playable.
const steps = {
  yard: '正在收拾院子…',
  creek: '正在铺青石桥和溪床…',
  trees: '正在栽树…',
  meadow: '正在种草和野花…',
  life: '正在放飞蝴蝶…',
  paint: '正在给小院上色…',
  light: '正在点亮小院…'
}
const yieldMain = ms => new Promise(resolve => setTimeout(resolve, ms))
// `share` moves the bar within a step, up to the start of the next one.
function progress(loading, key, share = 0) {
  const stages = Object.keys(steps)
  loading.style.setProperty('--built', String((stages.indexOf(key) + 1 + share) / (stages.length + 1)))
}
export async function stageLabel(loading, key) {
  writeText(loading.querySelector('span'), steps[key])
  progress(loading, key)
  if (!document.hidden) await yieldMain(0)
}

// During material compilation, the live view can already idle. Stop at
// a quarter second or when the renderer is ready, whichever comes first.
// Paused views and frame-by-frame comparisons must stay at tick zero.
async function openView(w, loading, interrupted) {
  let ready = false
  const shaders = w
    .prepare(share => progress(loading, 'paint', share))
    .finally(() => {
      ready = true
    })
  const settled = () => ready || document.hidden || w.paused || w.freeze || interrupted()
  async function settle() {
    const kit = w.kit
    for (let i = 0; i < HZ / 4; i += 2) {
      if (settled()) break
      // Leave one tick for each of the initial requests to arrive.
      await yieldMain(i < kit.pipe.delay ? 1000 / HZ : 0)
      if (settled()) break
      w.tape.tick({})
      w.cat.mark()
      w.tape.tick({})
    }
  }
  await Promise.all([shaders, settle()])
}

// A tap into an empty canvas must not end a replay or move the kitten.
// Release the old grip as on a tab change. Key and pointer releases still pass.
function suspendInput(w, stage) {
  w.input.clear()
  w.offers?.cancel()
  stage.inert = true
  // Keep browser shortcuts and tools usable even if the driver never returns.
  function quiet(e) {
    if (e.target === document.body && !e.ctrlKey && !e.metaKey && !e.altKey) e.stopPropagation()
  }
  const unlock = () => document.body.removeEventListener('keydown', quiet)
  document.body.addEventListener('keydown', quiet)
  const timer = setTimeout(unlock, 12000)
  return () => {
    clearTimeout(timer)
    unlock()
    stage.inert = false
  }
}

export async function prepareView(w, stage, repaint) {
  const loading = document.getElementById('loading'),
    { renderer, camera } = w,
    canvas = renderer.domElement,
    gl = renderer.getContext()
  // The foreground outline was the last scene compiled by world(). An empty
  // program list means the context was already replaced during construction.
  let invalid = !renderer.info.programs.length,
    opened = false
  const interrupted = () => invalid || gl.isContextLost()
  // Only one preparation at a time. A second loss, even one restored between
  // two batches, invalidates the entire pass, including the other scenes.
  async function rebuild() {
    while (interrupted()) {
      if (gl.isContextLost())
        await new Promise(resolve => canvas.addEventListener('webglcontextrestored', resolve, { once: true }))
      invalid = false
      try {
        w.nearby.enqueue(renderer, camera)
        await w.prepare()
      } catch (error) {
        if (interrupted()) continue
        // If preparation alone failed, the renderer can still build the
        // current view on demand. Keep the next restoration possible, too.
        console.warn('材质预热未完成，改为随画面准备', error)
        return false
      }
    }
    return true
  }

  canvas.addEventListener('webglcontextlost', async e => {
    e.preventDefault()
    invalid = true
    if (!opened || w.recovering) return
    stage.dataset.ready = 'false'
    const paused = w.paused
    w.recovering = true
    w.paused = true
    w.sound.hear(0)
    w.ui.say('显卡正在恢复…', 12000)
    const resume = suspendInput(w, stage)
    let complete
    try {
      complete = await rebuild()
    } finally {
      resume()
      w.paused = paused
      w.recovering = false
    }
    repaint()
    stage.dataset.ready = 'true'
    w.ui.say(complete ? '画面已恢复' : '画面已恢复，换景时可能稍慢')
  })

  await stageLabel(loading, 'paint')
  if (!interrupted()) {
    try {
      await openView(w, loading, interrupted)
    } catch (error) {
      if (!interrupted()) throw error
    }
  }
  await rebuild()
  performance.mark('材质就绪')
  await stageLabel(loading, 'light')
  await rebuild()
  opened = true
}
