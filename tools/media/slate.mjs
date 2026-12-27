// What a film shows on top of the garden: the name of the chapter on a slip of
// paper for two seconds, and a ring where a hand holds the kitten. Sent to the
// page as text, so it must not reach outside itself.
export function slate() {
  const w = window.meadow,
    { kit: k } = w
  const slip = document.createElement('aside'),
    pin = document.createElement('b')
  slip.id = 'chapter'
  pin.id = 'picked'
  pin.hidden = true
  document.body.append(slip, pin)
  document.head.insertAdjacentHTML(
    'beforeend',
    `<style>
 #hud,#transport,#banner,#stats{display:none!important}
 #chapter{position:fixed;left:3.1vw;bottom:4.6vh;padding:.62vw 1.75vw .72vw 1.55vw;background:#fffaeaeb;color:#2b4a3b;border-radius:1.5vw 1.1vw 1.35vw 1.2vw/1.2vw 1.5vw 1.1vw 1.4vw;box-shadow:0 .16vw 1.1vw #1a2f2333;font:700 1.72vw/1.35 var(--brush);letter-spacing:.09em}
 #picked{position:fixed;border:.17vw solid #fffbdc;background:#ffdd622c;width:1.63vw;height:1.63vw;border-radius:100%;transform:translate(-50%,-50%);box-shadow:0 0 0 .12vw #213b3294}
 </style>`
  )
  let since = 0
  // Draws frame n. A forced picture has a settled lens and no history.
  return (c, n, force) => {
    if (!n || force) {
      slip.textContent = c.id
      since = 0
    }
    for (const [at, type, name] of c.events || [])
      if (type === 'style' && (force ? at <= n : at === n)) {
        slip.textContent = name
        since = at
      }
    const s = Math.min(1, Math.max(0, (n - since - 40) / 12))
    slip.style.opacity = 1 - s * s * (3 - 2 * s)
    w.draw(1 / 24, force || !n)
    pin.hidden = !k.s.active
    if (pin.hidden) return
    const q = w.cat.mesh.localToWorld(k.s.grip.position().clone()).project(w.camera)
    pin.style.left = innerWidth * (1 + q.x) * 0.5 + 'px'
    pin.style.top = innerHeight * (1 - q.y) * 0.5 + 'px'
  }
}
