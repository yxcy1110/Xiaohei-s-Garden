'use strict'
const $ = s => document.querySelector(s),
  all = s => [...document.querySelectorAll(s)]
const { movies, stills } = JSON.parse($('#media').textContent)
const guide = $('#guide'),
  movie = $('#movie'),
  player = $('video'),
  chapters = $('#chapters')
let choices = [],
  selected = -1
for (const b of all('#how,[data-guide]')) b.onclick = () => guide.showModal()
for (const d of [guide, movie]) {
  d.querySelector('.close').onclick = () => d.close()
  d.addEventListener('click', e => {
    if (e.target !== d) return
    const r = d.getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close()
  })
}
function mark() {
  if (!movie.open || !choices.length) return
  const frame = Math.round(player.currentTime * 24)
  const slot = Math.max(
    0,
    choices.findLastIndex(([f]) => frame >= f)
  )
  if (slot === selected) return
  selected = slot
  for (const [i, b] of [...chapters.children].entries()) {
    b.classList.toggle('active', i === slot)
    b.setAttribute('aria-pressed', String(i === slot))
  }
  showChapter()
}
function showChapter() {
  const child = chapters.children[selected]
  if (!movie.open || !child) return
  const c = child.getBoundingClientRect(),
    p = chapters.getBoundingClientRect()
  if (c.right > p.right || c.left < p.left) chapters.scrollLeft += c.left - p.left - p.width / 2 + c.width / 2
}
// The two rows can collapse into a strip without a change of chapter,
// even when the film is paused. Observe the one bar shared by all films.
if (Object.keys(movies).length) new ResizeObserver(showChapter).observe(chapters)
player.ontimeupdate = player.onseeked = mark
player.onerror = () => {
  if (movie.open) $('#videoError').hidden = false
}
movie.onclose = () => {
  player.pause()
  player.removeAttribute('src')
  player.load()
  choices = []
}
function play() {
  player.play().catch(() => {})
}
for (const b of all('[data-film]'))
  b.onclick = () => {
    const { path, title, parts, garden } = movies[b.dataset.film]
    choices = parts
    selected = -1
    $('#film-title').textContent = title
    $('#videoError').hidden = true
    $('#direct').href = path
    $('#live').hidden = !garden
    chapters.replaceChildren(
      ...parts.map(([frame, title]) => {
        const btn = document.createElement('button')
        btn.textContent = title
        btn.onclick = () => {
          player.currentTime = (frame + 0.005) / 24
          mark()
          play()
        }
        return btn
      })
    )
    player.src = path
    movie.showModal()
    chapters.scrollLeft = 0
    mark()
    play()
  }
for (const b of all('[data-frame]')) {
  b.onclick = () => {
    for (const q of all('[data-frame]')) q.setAttribute('aria-pressed', String(q === b))
    const item = stills[b.dataset.frame]
    // Setting .hash directly turns a relative file: URL into an absolute one.
    // Keep the local href and its language parameter when selecting a frame.
    const link = $('#same-c')
    link.setAttribute('href', link.getAttribute('href').split('#')[0] + '#compare-C-' + b.dataset.frame)
    $('#old').src = item.before
    $('#now').src = item.after
    $('.readout').textContent = item.line
  }
}
$('[data-frame]').click()
const split = $('#split')
function showSplit() {
  $('.wipe').style.setProperty('--at', split.value + '%')
  split.setAttribute('aria-valuetext', '左侧调整前占 ' + split.value + '%')
}
split.oninput = showSplit
showSplit()
