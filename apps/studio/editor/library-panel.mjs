import { query as $ } from '#platform/dom.mjs'
import { FPS } from '#core/time.mjs'
import { makeClip } from '#animation/motion.mjs'
export function shelf({ load, play, pause, group, switchTool, release }) {
  const dialog = $('#shelf'),
    body = $('#shelfBody')
  const library = JSON.parse($('#library').textContent)
  $('#library').remove()
  $('#new').onclick = () => {
    pause()
    release()
    dialog.showModal()
  }
  $('#shelfClose').onclick = () => dialog.close()
  $('#importClip').onclick = () => {
    dialog.close()
    $('#file').click()
  }
  $('#createClip').onclick = () => {
    dialog.close()
    const m = makeClip()
    m.name = '未命名动作'
    m.end = 95
    m.timing = 'frames'
    m.curves = {
      'tail.arc': [[0, 0]],
      'tail.drape': [[0, 100]],
      'tail.width': [[0, 83]],
      'head.module': [[0, 88]],
      'head.pinna': [[0, 100]],
      'earL.bulk': [[0, 17]],
      'earR.bulk': [[0, 17]]
    }
    m.contacts = { 'tail.unit': [[0, 1]] }
    m.expressions = { 'eyes.independent': [[0, 100]], 'mouth.follow': [[0, 100]] }
    m.markers = []
    load(m, true)
    switchTool('pose')
    group('body')
  }
  function activate(a, auto = true) {
    dialog.close()
    load(structuredClone(a.clip), true)
    switchTool(a.group === 'lift' ? 'lift' : 'pose')
    group(a.group === 'lift' ? 'body' : a.group)
    if (auto) play()
  }
  for (const category of new Set(library.map(a => a.category))) {
    const head = document.createElement('h3')
    head.textContent = category
    const items = document.createElement('div')
    items.className = 'shelfItems'
    body.append(head, items)
    for (const a of library.filter(a => a.category === category)) {
      const b = document.createElement('button')
      b.type = 'button'
      b.dataset.example = a.id
      b.innerHTML = '<span class="thumb"></span><b></b><small></small>'
      if (a.cover) {
        const img = document.createElement('img')
        img.alt = ''
        img.src = a.cover
        b.firstChild.append(img)
      }
      const m = a.clip,
        ticks = m.end + (m.timing === 'frames' ? 1 : 0)
      b.querySelector('b').textContent = m.name
      b.querySelector('small').textContent =
        ticks + ' 帧　' + (ticks / FPS).toFixed(2) + ' s' + (m.grabEvents?.length ? '　·　有手势' : '')
      b.onclick = () => activate(a)
      items.append(b)
    }
  }
  return library
}
