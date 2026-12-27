// What the player sees of it. A section at the very end of the settings, a small
// paper tag while a run is on and a card with the result. All words are set as
// text, never as markup, since a picked file may supply some of them.
import {
  accept,
  clues,
  compare,
  explain,
  letter,
  longestText,
  method,
  ms,
  readBack,
  setting,
  shortest,
  summarize,
  title,
  verdict
} from './figures.mjs'
import { browserHost, sampler } from './sampler.mjs'

const storageKey = 'kitten.flow.1',
  kept = 12

export function install(win, doc, build) {
  const panel = doc.getElementById('panel'),
    sheet = doc.getElementById('sheet')
  const garden = () => win.meadow
  if (!panel || !sheet) return

  function el(tag, look = '', words = '', ...inside) {
    const node = doc.createElement(tag)
    if (look) node.className = look
    if (words) node.textContent = words
    node.append(...inside)
    return node
  }
  function button(look, words, act) {
    const node = el('button', look, words)
    node.type = 'button'
    node.addEventListener('click', act)
    return node
  }

  // ---- earlier runs -------------------------------------------------------------
  // A dozen rows of plain numbers under a key of our own. Where the browser
  // refuses, they last as long as the page.
  let records = []
  let stored = true
  try {
    const saved = JSON.parse(win.localStorage.getItem(storageKey))
    if (Array.isArray(saved)) records = saved.map(accept).filter(Boolean).slice(-kept)
  } catch {
    stored = false
  }
  function save() {
    try {
      if (records.length) win.localStorage.setItem(storageKey, JSON.stringify(records))
      else win.localStorage.removeItem(storageKey)
      stored = true
    } catch {
      stored = false
    }
  }
  function keep(record) {
    record.no = 1 + Math.max(0, ...records.map(r => r.no))
    records = [...records, record].slice(-kept)
    save()
  }

  // ---- the state of the garden ----------------------------------------------------
  // The name of a level belongs to the game. It is on the pressed button in the
  // settings, which stay in the page after they are closed.
  const levels = new Map()
  function quality() {
    const values = garden()?.graphics?.values,
      key = JSON.stringify(values ?? null)
    const choices = Array.from(sheet.querySelectorAll('[data-budget]'))
    if (choices.length) {
      const on = choices.find(b => b.getAttribute('aria-pressed') === 'true')
      levels.set(key, on ? on.textContent.trim() : '自定义')
    }
    return { key, values, name: levels.get(key) ?? '' }
  }
  const rate = () => Math.round(100 * garden()?.timeScale)
  function workers() {
    const jobs = garden()?.kit?.pipe?.jobs
    return Array.isArray(jobs) ? jobs.filter(j => j.ready).length : null
  }

  // ---- one run --------------------------------------------------------------------
  let before = null,
    seconds = 30,
    result = null
  const watch = sampler({ host: browserHost(win, doc), garden, tell })
  function begin(length) {
    if (watch.active) return
    seconds = length
    before = { ...quality(), rate: rate() }
    closeCard()
    tag.hidden = false
    // Leave the settings the way a finger would. If they stay, the run waits.
    if (!panel.hidden) doc.getElementById('close')?.click()
    watch.start(seconds)
    mount()
  }
  function tell(state, value) {
    if (state === 'held')
      paint(
        'held',
        ...(garden()?.recovering
          ? ['画面在恢复', '恢复了就接着量']
          : watch.waiting
            ? ['等着开始', '关上面板就开始']
            : ['先停着', '接着玩就接着量'])
      )
    if (state === 'rest') paint('rest', '马上开始', '照常玩就好')
    if (state === 'live') paint('live', '实测中', '还要 ' + value + ' 秒，点一下结束')
    if (state === 'done') done(value)
  }
  function done(run) {
    const after = quality(),
      stop = ['still', 'lost'].includes(run.why) ? run.why : ''
    const record = accept({
      schema: 1,
      ...summarize(run),
      stop,
      late: run.late,
      poses: run.poses,
      lost: run.lost === null ? null : +run.lost.toFixed(3),
      rate: before.rate === rate() ? rate() : null,
      workers: workers(),
      pauses: run.pauses,
      losses: run.losses,
      restarts: run.restarts,
      blanks: run.blanks,
      blankMax: Math.round(run.blankMax),
      blankSum: Math.round(run.blankSum),
      blankLost: +run.blankLost.toFixed(3),
      physics: run.physics,
      canvas: run.canvas,
      canvasLow: run.canvasLow,
      quality: after.name || before.name,
      switched: after.key !== before.key,
      dials: after.values,
      code: build.code,
      label: build.label
    })
    result = record
    if (record?.seconds >= shortest) keep(record)
    if (record) paint('done', stop ? '提前停了' : '测好了', '点开看小结')
    // Not a single gap short enough to count, which is worth a word as well.
    else if (run.blanks)
      paint('done', '有过长间隔', '最长 ' + Math.round(run.blankMax / 1000) + ' 秒，点一下收起')
    else if (stop) paint('done', stop === 'lost' ? '画面没恢复' : '没读到画面', '点一下收起')
    else paint('idle')
    mount()
  }

  // ---- the tag --------------------------------------------------------------------
  const tagTitle = el('b'),
    tagNote = el('span')
  const tag = button('flow-tag', '', press)
  tag.append(tagTitle, tagNote)
  tag.hidden = true
  function paint(state, words = '', note = '') {
    tag.dataset.state = state
    tag.hidden = state === 'idle'
    tagTitle.textContent = words
    tagNote.textContent = note
  }
  // A run that ends by itself leaves the card to the player, who may be holding
  // the kitten right now. A finger that ends the run is free to see it at once.
  function press() {
    if (watch.active) watch.finish('early')
    tag.hidden = true
    if (result) openCard(result)
  }

  // ---- the section in the settings --------------------------------------------------
  function section() {
    const box = el('section', 'flow-entry')
    const say = words => el('p', '', words)
    const row = el('div', 'actions')
    box.append(el('hr'), el('h3', '', '流畅度实测'))
    if (watch.active) {
      box.append(say('正在实测。关上设置接着玩，就会接着量。'))
      row.append(button('plain', '提前结束', press))
    } else {
      box.append(say('照常玩一会儿，看看画面顺不顺。数字只留在这台设备里。'))
      row.append(
        button('plain', '测半分钟', () => begin(30)),
        button('plain', '测三分钟', () => begin(180))
      )
    }
    box.append(row)
    if (!watch.active && records.length)
      box.append(
        el(
          'div',
          'actions',
          '',
          button('plain', '看上次小结', () => openCard(records.at(-1)))
        )
      )
    return box
  }
  // The sheet is filled anew each time it opens. The original rows stay where
  // they are, this one goes below the last of them.
  function mount() {
    const old = sheet.querySelector('.flow-entry')
    if (panel.dataset.name !== 'settings') return
    if (old) old.replaceWith(section())
    else sheet.append(section())
  }
  new win.MutationObserver(() => {
    if (!sheet.querySelector('.flow-entry')) mount()
  }).observe(sheet, { childList: true })

  // ---- the card ---------------------------------------------------------------------
  const card = el('section', 'flow-card')
  card.hidden = true
  card.tabIndex = -1
  card.setAttribute('role', 'dialog')
  card.setAttribute('aria-labelledby', 'flowTitle')
  // Letters typed in here are not orders to the kitten.
  for (const type of ['keydown', 'keyup'])
    card.addEventListener(type, e => {
      e.stopPropagation()
      if (type === 'keydown' && e.key === 'Escape') closeCard()
    })
  let opener = null
  function closeCard() {
    if (card.hidden) return
    const inside = card.contains(doc.activeElement)
    card.hidden = true
    card.replaceChildren()
    if (inside && opener?.isConnected) opener.focus({ preventScroll: true })
    opener = null
  }
  const figure = (value, unit, name) =>
    el('div', '', '', el('b', '', value, unit ? el('small', '', unit) : ''), el('span', '', name))
  const rowsOf = rows =>
    el('dl', 'flow-rows', '', ...rows.map(([k, v]) => el('div', '', '', el('dt', '', k), el('dd', '', v))))

  // The name of a language. No browser opens it as an address.
  const svgSpace = 'http://www.w3.org/2000/svg'
  function chart(r) {
    const top = Math.max(60, ...r.bars.map(b => b[0])),
      wide = 300 / r.bars.length
    const svg = doc.createElementNS(svgSpace, 'svg')
    svg.setAttribute('viewBox', '0 0 300 44')
    svg.setAttribute('preserveAspectRatio', 'none')
    svg.setAttribute('aria-hidden', 'true')
    r.bars.forEach(([fps, worst], i) => {
      const bar = doc.createElementNS(svgSpace, 'rect'),
        high = Math.max(1.5, (44 * fps) / top)
      const at = { x: i * wide + 0.6, y: 44 - high, width: Math.max(1, wide - 1.2), height: high }
      for (const [key, v] of Object.entries(at)) bar.setAttribute(key, v.toFixed(2))
      if (worst >= 49.5) bar.setAttribute('class', 'late')
      svg.append(bar)
    })
    const words =
      '从头到尾的每秒画面' + (svg.querySelector('.late') ? '，橙色那段有过 50 毫秒以上的间隔' : '')
    return el('figure', '', '', svg, el('figcaption', '', words))
  }
  function versus(r, against) {
    const others = records.filter(q => q !== r && q.seconds >= shortest)
    if (!others.length) return null
    const box = el('section', 'flow-versus'),
      pick = el('select'),
      body = el('div')
    pick.setAttribute('aria-label', '和哪一次比')
    others.forEach((q, i) => {
      const option = el('option', '', '对比 ' + title(q))
      option.value = String(i)
      pick.append(option)
    })
    // The run right before this one is what somebody wants to see first, or the
    // one just read from a file.
    let first = others.indexOf(against)
    if (first < 0) first = others.findLastIndex(q => q.no < r.no)
    pick.value = String(first < 0 ? others.length - 1 : first)
    const fill = () => {
      const { rows, note } = compare(r, others[+pick.value])
      const lines = rows.map(row => {
        const line = el('div', '', '', el('dt', '', row.name), el('dd', '', row.before + ' → ' + row.now))
        const mark = el('i', '', row.word)
        mark.dataset.sense = String(row.sense)
        line.append(mark)
        return line
      })
      body.replaceChildren(el('dl', 'flow-rows', '', ...lines), ...(note ? [el('p', '', note)] : []))
    }
    pick.addEventListener('change', fill)
    fill()
    box.append(pick, body)
    return box
  }
  function more(r) {
    const box = el('details'),
      words = el('pre', '', letter(r)),
      note = el('p', '', stored ? '' : '浏览器不让保存，关掉页面后以前的小结就没了。')
    const file = el('input')
    file.type = 'file'
    file.accept = '.txt,text/plain'
    file.hidden = true
    file.addEventListener('change', async () => {
      const picked = file.files[0]
      const read = picked && picked.size <= 65536 ? readBack(await picked.text()) : null
      file.value = ''
      if (!read) {
        note.textContent = '这个文件里没有小结。'
        return
      }
      read.label ||= '读入'
      keep(read)
      openCard(r, read)
    })
    const hand = button('plain', '存成文件', () => {
      const link = el('a'),
        url = win.URL.createObjectURL(new win.Blob([letter(r)], { type: 'text/plain' }))
      link.href = url
      link.download = '小院流畅度 ' + title(r).replaceAll(' ', '') + '.txt'
      link.click()
      win.setTimeout(() => win.URL.revokeObjectURL(url), 4500)
      note.textContent = '已经交给浏览器。没见到文件也不要紧，长按上面的字可以选中，截图也行。'
    })
    // Next to two harmless buttons, so one stray finger is not enough.
    const forget = button('plain', '清掉记录', () => {
      if (!forget.dataset.sure) {
        forget.dataset.sure = '1'
        forget.textContent = '再点就清掉'
        return
      }
      records = []
      save()
      mount()
      openCard(r)
    })
    box.append(
      el('summary', '', '更多数字'),
      rowsOf(clues(r)),
      el('p', 'flow-method', explain(r).join('')),
      words,
      el(
        'div',
        'actions',
        '',
        hand,
        button('plain', '读入小结', () => file.click()),
        forget
      ),
      file,
      note
    )
    return box
  }
  function openCard(r, against) {
    const { level, word, note } = verdict(r),
      long = longestText(r),
      unit = long.lastIndexOf(' ')
    if (card.hidden) opener = doc.activeElement
    const shut = button('flow-shut', '×', closeCard)
    shut.setAttribute('aria-label', '关上小结')
    const heading = el('h2', '', '流畅度小结')
    heading.id = 'flowTitle'
    const head = el(
      'header',
      '',
      '',
      el('div', '', '', heading, el('small', '', title(r) + ' · ' + r.seconds + ' 秒')),
      shut
    )
    const lead = el('div', 'flow-lead', '', figure(String(r.fps), '张', '每秒画面'), el('strong', '', word))
    const grid = el(
      'div',
      'flow-grid',
      '',
      figure(ms(r.p95).split(' ')[0], '毫秒', '95% 以内'),
      figure(String(r.over33), '次', '33 毫秒以上'),
      figure(String(r.over50), '次', '50 毫秒以上'),
      figure(long.slice(0, unit), long.slice(unit + 1), '最长一次')
    )
    // Whatever makes the other figures doubtful is read first.
    const remark = note ? [el('p', 'flow-note', note)] : [],
      first = level === 'gap'
    const left = el('div', '', '', lead, ...(first ? remark : []), grid, chart(r)),
      right = el('div', '', '', ...(first ? [] : remark), rowsOf(setting(r)))
    const again = button('primary', '再测一次', () => begin(seconds))
    card.dataset.level = level
    card.replaceChildren(
      head,
      el('div', 'flow-body', '', left, right),
      el('p', 'flow-method', method.join('')),
      ...[versus(r, against)].filter(Boolean),
      el('div', 'actions', '', again),
      more(r)
    )
    card.hidden = false
    card.scrollTop = 0
    card.focus({ preventScroll: true })
  }

  doc.body.append(tag, card)
}
