import { writeText } from '#game/i18n/text.mjs'
// Handing something to the kitten. Any element with [data-offer] is a card:
//   drag it into the yard and let go, or tap it and then tap the ground,
//   or press Enter on it and move the ring with the arrow keys.
// Balls fly along the line that is shown, and a flick carries them further.
// What already lies in the yard can be picked up and used again.
//
// Who owns a pointer is settled early and in one place:
//   a card, or a thing in the yard            -> here
//   the ground while a ball is chosen         -> here, it aims the throw
//   the ground while anything else is chosen  -> a tap or a long press is ours,
//                                                a drag turns the camera
//   the wheel, the right button, Alt, all the rest -> camera
// A second finger ends whatever the first one was about to throw. If both are on
// the ground they pinch. A panel lies on top of all this: what was chosen stays
// chosen, and waits without a ring and without keys until the panel is closed.
// The events of an owned pointer stop in the capture phase, before the canvas
// hears of them. No other listener has to know about this module.
//
// Only one place talks at a time: the note beside the ring while something is in
// the hand, the slip above the basket (basket.mjs) the rest of the time.
import { clamp, dist } from '#game/world/terrain/terrain.mjs'
import { K } from '#game/world/terrain/units.mjs'
import { bedAt, floorAt, isLow, onSpan, openAt, wetAt } from '#game/life/offer-ground.mjs'
import { offerKinds, offerSpecs } from '#game/life/offer-kinds.mjs'
import { ownOffer, planOffer, roomFor } from '#game/life/offers.mjs'
import { overCat, pickGround, pickNear, screenOf } from './offers-pick.mjs'
import { gainOf, offerView } from './offers-view.mjs'
import { offerCss } from './offers-style.mjs'
import { toyArt } from './toy-art.mjs'

const slack = 7, // px a tap may wander
  firm = 210, // ms until a press on the ground aims instead of turning the view
  recent = 90, // ms of the last movement that count as a flick
  above = 50, // px the target floats above a fingertip
  idle = 9000, // ms until a chosen ball is put back
  echo = 350 // ms in which a click still belongs to the finger just lifted
const isBall = kind => !!offerSpecs[kind]?.ball
// Between the paws, in the mouth, or a coin in the middle of its trick.
const inUse = g => !!(g.held || g.taken || g.ball?.carried)

export function bindOffers(w, root = document) {
  const doc = root.ownerDocument ?? root
  const stage = doc.getElementById('stage'),
    canvas = w.renderer.domElement,
    { life } = w.env,
    shown = w.actors.userData.offers
  const view = offerView(w)
  shown.gain = () => gainOf(w)
  const style = doc.createElement('style')
  style.textContent = offerCss
  doc.head.append(style)
  const layer = doc.createElement('div')
  layer.className = 'offerLayer'
  layer.innerHTML =
    '<div class="offerGhost"></div><div class="offerNote" role="status" aria-live="polite"><i></i><span></span></div>'
  doc.body.append(layer)
  const [ghost, note] = layer.children,
    slip = doc.getElementById('guide'),
    tray = doc.querySelector('#basket .tray')

  // `drag` is a pressed pointer, `armed` a chosen card that waits for a spot,
  // `aim` the pixel under a hovering mouse or the keyboard ring. `hold` is the
  // last ground that was meant, `plan` the throw that would come of it, and
  // `passed` a pointer that was given to the camera meanwhile.
  let drag = null,
    armed = null,
    aim = null,
    hold = null,
    plan = null,
    passed = null,
    frame = 0,
    path = [],
    words = '',
    told = '',
    reach = 0,
    spaced = false,
    lifted = -echo
  const off = new AbortController()
  const on = (target, type, fn, options = {}) =>
    target.addEventListener(type, fn, { signal: off.signal, ...options })
  const mine = e => {
    e.stopImmediatePropagation()
    if (e.cancelable) e.preventDefault()
  }
  const kindNow = () => drag?.kind ?? armed?.kind
  const active = () => !!(drag || armed)
  const covered = () => !!w.ui?.opened
  // Why nothing can be put down. What the kitten does meanwhile is a hint.
  const engaged = () => (w.hints.on ? '小猫正玩着呢，等它一下' : '上一轮还没玩完，等一下')
  const signal = (type, detail) => doc.dispatchEvent(new CustomEvent('offer' + type, { detail }))
  const cardOf = e => {
    const card = e.target.closest?.('[data-offer]')
    return card && root.contains(card) && offerKinds.includes(card.dataset.offer) ? card : null
  }

  // The slip in the basket holds the guide and the way out.
  const choose = (kind, name) => {
    told = name
    w.basket.choose(kind, name)
  }
  function tell(name, text = '') {
    if (drag?.gift || told === name + text) return
    told = name + text
    w.basket.phase(name, text || undefined)
  }
  function mark() {
    const state = drag ? 'held' : armed ? 'armed' : '',
      kind = kindNow()
    if (state) doc.body.dataset.offering = state
    else delete doc.body.dataset.offering
    for (const card of root.querySelectorAll('[data-offer]')) {
      const chosen = !!state && card.dataset.offer === kind && !drag?.gift
      if (chosen) card.dataset.offerState = state
      else delete card.dataset.offerState
    }
    if (kind && ghost.dataset.kind !== kind) {
      ghost.dataset.kind = kind
      ghost.innerHTML = toyArt(kind)
    }
  }
  function say(text, tone = 'good') {
    if (words !== text) {
      words = text
      if (text) writeText(note.lastElementChild, text)
    }
    note.dataset.tone = tone
    note.classList.toggle('on', !!text)
  }
  const put = (el, x, y) => {
    el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`
  }
  // Words go beside the round thing at (x, y), never on it: to its right, else
  // to its left, and above it where a phone leaves no room on either side.
  function beside(x, y, r) {
    const wide = note.offsetWidth || 130,
      high = note.offsetHeight || 34,
      floor = Math.min(innerHeight - 10, tray.getBoundingClientRect().top - 8) - high
    let left = x + r + 14,
      top = y - high / 2
    if (left + wide > innerWidth - 10) left = x - r - 14 - wide
    if (left < 10 || top > floor) {
      left = clamp(x - wide / 2, 10, Math.max(10, innerWidth - wide - 10))
      top = y - r - 22 - high
    }
    put(note, left, clamp(top, 10, floor))
  }
  const under = (el, x, y, gap) => {
    const b = el.getBoundingClientRect()
    return b.width > 0 && x > b.left - gap && x < b.right + gap && y > b.top - gap && y < b.bottom + gap
  }
  const onStage = (x, y) => {
    const el = doc.elementFromPoint(x, y)
    return !!el && (el === canvas || stage.contains(el))
  }
  const onShelf = (x, y) => !!doc.elementFromPoint(x, y)?.closest?.('#basket,[data-offer]')

  // --- where ---------------------------------------------------------------
  function viewer() {
    const e = w.camera.matrixWorld.elements,
      n = Math.hypot(e[8], e[10]) || 1
    return { x: e[8] / n, z: e[10] / n }
  }
  // Beside the muzzle, where it can be seen. The answer to every tap that means
  // "here, for you" more than any particular spot. If the basket, a panel or
  // the kitten itself is in front of the first choice, the next side is taken.
  const sides = [
    // forward, towards the viewer, to the right
    [1, 0.8, 0.35],
    [0.5, 0.35, 1],
    [0.5, 0.35, -1],
    [0.4, -0.1, 1],
    [0.4, -0.1, -1],
    [1, 0, 0]
  ]
  function home() {
    const { st, d } = w.kit,
      cat = Number.isFinite(st?.yaw) ? st : { x: d.x, y: d.basis, z: d.z, yaw: d.a },
      v = viewer(),
      low = isLow(cat.x, cat.z, cat.y)
    let first = null
    for (const [ahead, near, right] of sides) {
      const x = ahead * Math.sin(cat.yaw) + near * v.x + right * v.z,
        z = ahead * Math.cos(cat.yaw) + near * v.z - right * v.x,
        n = 2 / (Math.hypot(x, z) || 1)
      const p = { x: cat.x + x * n, z: cat.z + z * n }
      p.y = floorAt(p.x, p.z, low)
      p.on = onSpan(p.x, p.z) && !low ? '桥上' : '地上'
      p.through = low
      first ??= p
      const s = screenOf(w, p.x, p.y, p.z)
      if (!s.behind && onStage(s.x, s.y) && !overCat(w, s.x, s.y) && !under(slip, s.x, s.y, 24)) return p
    }
    return first
  }
  function spotAt(x, y) {
    if (overCat(w, x, y) && w.cat.hit(w.rayAt(x, y))) return home()
    const p = pickGround(w, x, y, hold),
      wide = gainOf(w) > 1.5
    if (p && !(p.past && !wide)) return p
    // The sky, or past the rim. With the whole island in view that is its edge.
    if (wide) return pickNear(w, x, y, hold) ?? home()
    // Next to the kitten nobody means the horizon. It comes down right below the
    // pointer, a few steps from the kitten, where one can still see it.
    const { st } = w.kit,
      c = screenOf(w, st.x, st.y, st.z)
    for (const inward of [0, 0.5])
      for (let i = 1; i <= 12; i++) {
        const a = x + (c.x - x) * inward,
          b = y + ((c.y - y) * i) / 12
        if (!onStage(a, b) || overCat(w, a, b)) continue
        const q = pickGround(w, a, b, hold)
        if (q && !q.past && dist(q.x - st.x, q.z - st.z) < 6) return q
      }
    return home()
  }
  // The pixel that is meant. A fingertip covers what it touches, so the target
  // moves out above it as soon as the touch is more than a tap.
  function tip(d) {
    if (d.type === 'mouse' || !d.moved) return [d.x, d.y]
    const k = d.from === 'card' ? 1 : clamp((performance.now() - d.since) / 130, 0, 1)
    return [d.x, d.y - above * k]
  }
  // Pixels per millisecond over the last moments. Holding still before letting
  // go gives zero, and then the thing goes exactly where the ring is.
  function speed(d, now) {
    const list = d.trail.filter(p => now - p[2] <= recent)
    if (list.length < 2) return [0, 0]
    const a = list[0],
      b = list.at(-1),
      t = b[2] - a[2]
    if (t < 8 || now - b[2] > 48) return [0, 0]
    return [(b[0] - a[0]) / t, (b[1] - a[1]) / t]
  }
  // A quick hand throws past the spot under it. The extra way is measured on
  // the screen and grows smoothly, so the ring runs ahead instead of jumping.
  function swing(d) {
    const now = performance.now(),
      [vx, vy] = speed(d, now),
      v = Math.hypot(vx, vy)
    let far = 0
    if (offerSpecs[d.kind].toss && v > 0.45) far = Math.min(v * 170, 0.44 * Math.min(innerWidth, innerHeight))
    const k = v ? 1 - Math.exp(-(now - d.swung) / 32) : 1
    d.swung = now
    d.ahead[0] += ((v ? (vx / v) * far : 0) - d.ahead[0]) * k
    d.ahead[1] += ((v ? (vy / v) * far : 0) - d.ahead[1]) * k
    d.flick = far ? clamp((v - 0.45) / 2.1, 0, 1) : 0
  }
  // Near the horizon a few pixels are half the garden. No flick goes further
  // than the kitten likes to run, a little more when the whole yard is in view.
  function rein(from, p) {
    const d = dist(p.x - from.x, p.z - from.z),
      most = 7.5 * gainOf(w)
    if (d <= most) return p
    const x = from.x + ((p.x - from.x) * most) / d,
      z = from.z + ((p.z - from.z) * most) / d,
      low = isLow(from.x, from.z, from.y)
    return { x, y: floorAt(x, z, low), z, on: onSpan(x, z) && !low ? '桥上' : '地上', through: from.through }
  }
  // Where the drag points at now, or null while it hovers over the shelf.
  function meant(d) {
    const [x, y] = tip(d)
    if (Math.hypot(...d.ahead) > 6)
      for (const k of [1, 0.75, 0.5, 0.28]) {
        const a = x + d.ahead[0] * k,
          b = y + d.ahead[1] * k
        if (a < 0 || b < 0 || a > innerWidth || b > innerHeight || !onStage(a, b)) continue
        const p = pickGround(w, a, b, hold)
        if (p) return rein(spotAt(x, y), p)
      }
    if (d.from === 'ground' || onStage(d.x, d.y)) return spotAt(x, y)
    // Pulled up a little and not brought back. However short and slow it was,
    // it means "for the kitten".
    return d.from === 'card' && d.y0 - d.y > 14 && d.y - d.top < 10 ? home() : null
  }

  // --- what would happen ---------------------------------------------------
  // Where a throw starts: beside the lens at shoulder height, towards the
  // middle of the picture. In the overview the arm is as long as the yard
  // allows. Closer up it never reaches behind the camera.
  function shoulder(p) {
    const e = w.camera.matrixWorld.elements,
      r = canvas.getBoundingClientRect(),
      back = viewer(),
      m = Math.hypot(e[0], e[2]) || 1
    const c = w.camera.position,
      reach = clamp(dist(c.x / K - p.x, c.z / K - p.z) * 0.6, 2.4, 8.4)
    const at = screenOf(w, p.x, p.y, p.z)
    const side = clamp(0.5 - (at.x - r.left) / r.width, -0.42, 0.42) * 1.5
    const lean = Math.abs(side) < 0.16 ? (side < 0 ? -0.16 : 0.16) : side
    for (const k of [1, 0.78, 0.58, 0.4, 0.26]) {
      const x = p.x + (back.x + (e[0] / m) * lean) * reach * k,
        z = p.z + (back.z + (e[2] / m) * lean) * reach * k
      const low = isLow(p.x, p.z, p.y) || isLow(x, z, p.y)
      const y = low ? p.y + 0.9 : Math.max(p.y + 1.35 + 0.05 * reach, bedAt(x, z) + 0.95)
      if (openAt(w.kit.d.solid, { x, y, z }, 0.35)) return { x, y, z }
    }
    return { x: p.x, y: p.y + 1.6, z: p.z }
  }
  // Everything the preview shows is also what is sent. The path comes from the
  // steps of the simulation, not from a curve that resembles them.
  function prepare(kind, p, options) {
    hold = p
    plan = attempt(kind, p, options)
    if (plan) return plan
    // Nothing can lie there. Come closer to the kitten until something can,
    // which beats a refusal. The ring shows where that is.
    const c = home(),
      low = isLow(c.x, c.z, c.y)
    for (let i = 1; i <= 5 && !plan; i++) {
      const t = i / 5,
        x = p.x + (c.x - p.x) * t,
        z = p.z + (c.z - p.z) * t
      plan = attempt(kind, { x, y: floorAt(x, z, low && onSpan(x, z)), z }, options)
    }
    return plan
  }
  function attempt(kind, p, { gift = null, flick = 0 } = {}) {
    path = []
    const payload = { kind, x: p.x, y: p.y, z: p.z, power: 0.2, source: 'player' }
    if (gift) payload.id = gift.id
    const eye = viewer()
    // Flank towards the player, each one turned a little differently.
    if (!offerSpecs[kind].round)
      payload.yaw = Math.atan2(-eye.x, -eye.z) + 0.34 * Math.sin(life.q.turn + p.x * 3)
    if (isBall(kind) || flick > 0.25) {
      const here = gift && { x: gift.x, y: gift.y + gift.lift + 0.04, z: gift.z }
      payload.from = here && dist(here.x - p.x, here.z - p.z) > 1.1 ? here : shoulder(p)
      const d = dist(payload.from.x - p.x, payload.from.z - p.z)
      payload.power = clamp(0.24 + 0.052 * d + 0.4 * flick, 0, 1)
    }
    return planOffer(w.kit, payload, { path, eye })
  }
  // What is special about the place, if anything, and the tone of the note.
  function describe(kind) {
    if (!plan) return ['这里放不下，挪开一点', 'bad']
    const { place, rest } = plan
    if (place.wet) return [offerSpecs[kind].floats ? '会漂在水上' : '会沉到水底', 'water']
    if (plan.toss && rest && wetAt(rest.x, rest.z, rest.low)) return ['会滚进水里', 'water']
    return [place.low ? '桥下' : onSpan(place.x, place.z) ? '桥上' : '', 'good']
  }

  function refresh() {
    frame = 0
    if (!active()) return
    frame = requestAnimationFrame(refresh)
    if (w.photo) return cancel()
    const d = drag,
      kind = kindNow(),
      now = performance.now()
    if (!d && covered()) {
      if (armed.until) armed.until = now + idle
      plan = null
      view.hide()
      slip.classList.remove('aside')
      return say('')
    }
    let p = null
    if (d) {
      if (d.gift && !life.q.gifts?.includes(d.gift)) return cancel()
      // Held long enough: from now on it aims, and rises above the finger.
      if (d.from === 'ground' && !d.moved && now - d.t0 > firm) {
        d.firm = d.moved = true
        d.since = now
      }
      swing(d)
      if (d.from === 'ground' ? d.firm : d.moved) p = meant(d)
    } else {
      if (!roomFor(life.q, kind)) armed.until = now + idle
      else if (armed.until && now > armed.until) return cancel()
      if (passed == null) p = aim ? spotAt(aim.x, aim.y) : home()
    }
    // One ball at a time. While it is being chased there is nothing to aim.
    const wait = !d?.gift && !roomFor(life.q, kind)
    if (p && !wait) {
      prepare(kind, p, { gift: d?.gift, flick: d?.flick })
      reach = view.show({
        kind,
        plan,
        path,
        place: plan ? null : { x: p.x, y: p.y, z: p.z, low: isLow(p.x, p.z, p.y) },
        power: plan?.payload.power,
        time: now / 1000
      })
      const [special, tone] = describe(kind),
        verb = plan?.toss ? '抛出' : '放下',
        at = plan?.place ?? p,
        s = screenOf(w, at.x, at.y, at.z)
      if (d) {
        say(!plan || tone === 'water' ? special : (special && special + ' · ') + '松手' + verb, tone)
        beside(s.x, s.y, reach)
      } else {
        say('')
        if (!plan) tell('不可放', special)
        else tell('瞄准', special && special + '，' + (armed.keyboard ? '按回车' : '点一下') + verb)
      }
      slip.classList.toggle('aside', !d && under(slip, s.x, s.y, reach))
    } else {
      plan = null
      view.hide()
      slip.classList.remove('aside')
      if (!d) {
        say('')
        if (wait) tell('等待', engaged())
      } else {
        const shelf = onShelf(d.x, d.y),
          busy = wait && !shelf,
          text = d.gift ? (shelf ? '松手收起来' : '') : busy ? engaged() : '松手放回去'
        say(d.moved ? text : '', busy ? 'water' : 'good')
        beside(d.x, d.y - (d.type === 'mouse' ? 0 : above * 0.7), 32)
      }
    }
    // Over the shelf there is no ground, so a small picture is in the hand.
    const carried = !!d && !plan && (d.moved || d.from === 'card')
    ghost.classList.toggle('on', carried)
    if (carried) put(ghost, d.x, d.y - (d.type === 'mouse' ? 0 : above * 0.7))
    shown.lifted = d?.gift && d.moved ? d.gift.id : 0
  }
  const wake = () => (frame ||= requestAnimationFrame(refresh))

  // --- doing it ------------------------------------------------------------
  function send(payload) {
    w.tape?.takeOver?.()
    if (!life.offer?.(w.kit, payload)) return false
    signal('sent', { kind: payload.kind, payload })
    return true
  }
  function commit(kind, p, options) {
    prepare(kind, p, options)
    if (plan && send(plan.payload)) {
      if (options?.touch) navigator.vibrate?.(9)
      return true
    }
    // The kitten may have taken it while it was being carried about.
    const wait = options?.gift ? inUse(options.gift) : !roomFor(life.q, kind)
    w.ui?.say?.(plan ? (wait ? engaged() : '再试一次') : '这里放不下，换个地方', 1400)
    return false
  }
  // A tap on something lying there makes it hop, and a bean rattle.
  function poke({ id, kind, x, y, z, lift }) {
    const from = { x, y: y + Math.max(0, lift), z }
    return send({ id, kind, x, y, z, from, power: 0.32, source: 'player' })
  }

  function arm(kind, keyboard = false) {
    if (!offerKinds.includes(kind) || w.photo) return false
    letGo()
    armed = { kind, keyboard, until: isBall(kind) ? performance.now() + idle : 0 }
    aim = hold = null
    if (keyboard) {
      const p = home(),
        s = screenOf(w, p.x, p.y, p.z),
        r = canvas.getBoundingClientRect()
      aim = {
        x: clamp(s.x, r.left + 30, r.right - 30),
        y: clamp(s.y, r.top + 30, r.bottom - 30)
      }
    }
    choose(kind, '瞄准')
    mark()
    wake()
    signal('start', { kind, by: keyboard ? 'keyboard' : 'tap' })
    return true
  }
  // Ends the press without deciding anything about the card.
  function letGo() {
    if (!drag) return
    const { id } = drag
    drag = null
    w.rig.dragging = false
    if (layer.hasPointerCapture?.(id)) layer.releasePointerCapture(id)
  }
  function clean() {
    plan = hold = null
    view.hide()
    say('')
    ghost.classList.remove('on')
    slip.classList.remove('aside')
    shown.lifted = 0
    mark()
  }
  // Nothing is thrown by a cancel, whatever the hand was doing.
  function cancel(known = false) {
    if (!active()) return false
    const kind = kindNow(),
      gift = !!drag?.gift
    letGo()
    armed = aim = passed = null
    told = ''
    clean()
    if (!known && !gift) w.basket.cancel()
    signal('end', { kind, sent: false })
    return true
  }
  function finish(sent) {
    const kind = kindNow(),
      gift = !!drag?.gift
    letGo()
    // A ball stays chosen for the next throw. Everything else is done.
    if (sent && armed && isBall(armed.kind)) armed.until = performance.now() + idle
    else if (sent) armed = aim = null
    clean()
    if (armed) return tell('瞄准')
    told = ''
    if (!gift) w.basket.clear()
    signal('end', { kind, sent })
  }

  // --- pointers ------------------------------------------------------------
  function press(e, from, kind, gift = null) {
    mine(e)
    const now = performance.now()
    drag = {
      id: e.pointerId,
      type: e.pointerType || 'mouse',
      kind,
      gift,
      from,
      x: e.clientX,
      y: e.clientY,
      x0: e.clientX,
      y0: e.clientY,
      t0: now,
      since: now,
      swung: now,
      moved: false,
      firm: from !== 'ground' || isBall(kind),
      flick: 0,
      top: e.clientY,
      ahead: [0, 0],
      trail: [[e.clientX, e.clientY, now]]
    }
    // Capturing to a layer of our own survives a panel that closes under the
    // finger. A click after it goes to the layer, not to the card.
    try {
      layer.setPointerCapture(e.pointerId)
    } catch {
      // A pointer that is already gone. Its pointerup arrives on the window.
    }
    w.rig.dragging = true
    hold = null
    mark()
    wake()
  }
  // The nearest thing under the pointer, unless the kitten or stone covers it.
  function giftAt(x, y, touch) {
    let best = null,
      nearest = Infinity
    const gain = gainOf(w)
    for (const g of life.q.gifts ?? []) {
      if (!ownOffer(g) || g.consumed || g.leave > 0 || inUse(g)) continue
      const { size } = offerSpecs[g.kind],
        at = { x: g.x, y: g.y + g.lift + size, z: g.z },
        p = screenOf(w, at.x, at.y, at.z)
      if (p.behind) continue
      const reach = Math.max(touch ? 27 : 17, (1.25 * (size + 0.12) * gain) / view.pixel(at)),
        far = dist(p.x - x, p.y - y)
      if (far > reach || far > nearest) continue
      nearest = far
      best = { g, p }
    }
    if (!best) return null
    const { g, p } = best,
      ground = pickGround(w, p.x, p.y)
    if (!ground || dist(ground.x - g.x, ground.z - g.z) > 1.6 + 1.5 * g.lift) return null
    const cat = w.cat.hit(w.rayAt(x, y)),
      eye = w.camera.position
    const away = Math.hypot(eye.x - g.x * K, eye.y - g.y * K, eye.z - g.z * K)
    return cat && cat.point.distanceTo(eye) < away ? null : g
  }
  // Two fingers never throw. Something chosen by a tap stays chosen, a card that
  // was being dragged goes back. With both on the ground the first one is passed
  // on as well, so they pinch. A tap next to a finger on a card does nothing.
  function second(e) {
    const first = drag,
      ground = stage.contains(e.target)
    if (first.from === 'ground') {
      letGo()
      clean()
    } else cancel()
    if (ground && onStage(first.x, first.y)) lend(first, first.x, first.y)
    else if (ground || cardOf(e)) mine(e)
  }
  function down(e) {
    if (drag) {
      if (e.pointerId === drag.id) return mine(e)
      if (drag.type === 'touch' && e.pointerType === 'touch') return second(e)
      // A palm next to a pen, or a finger next to the mouse.
      if (cardOf(e)) mine(e)
      return
    }
    if (w.photo || e.button !== 0) return
    const card = cardOf(e)
    if (card) {
      if (!card.disabled) press(e, 'card', card.dataset.offer)
      return
    }
    // With a panel open the canvas closes it, as ever.
    if (!stage.contains(e.target) || e.altKey || passed != null || covered()) return
    if (armed) return press(e, 'ground', armed.kind)
    if (life.q.mode === '逗猫') return
    const g = giftAt(e.clientX, e.clientY, e.pointerType !== 'mouse')
    if (g) press(e, 'gift', g.kind, g)
  }
  // Gives a pressed pointer to the camera as if it had never been here.
  function lend({ id, type }, x, y) {
    passed = id
    // Alt marks a pointer that only moves the camera, see input.mjs.
    canvas.dispatchEvent(
      new PointerEvent('pointerdown', {
        pointerId: id,
        pointerType: type,
        clientX: x,
        clientY: y,
        button: 0,
        buttons: 1,
        altKey: true,
        isPrimary: true
      })
    )
  }
  function motion(e) {
    if (!drag) {
      if (!armed || armed.keyboard || e.pointerType !== 'mouse' || passed != null) return
      aim = !e.buttons && onStage(e.clientX, e.clientY) ? { x: e.clientX, y: e.clientY } : null
      if (aim && armed.until) armed.until = performance.now() + idle
      return
    }
    if (e.pointerId !== drag.id) return
    // Fast hands produce several samples per frame. They matter for the speed.
    const now = performance.now(),
      list = e.getCoalescedEvents?.() ?? []
    for (const p of list.length ? list : [e])
      drag.trail.push([p.clientX, p.clientY, now - Math.max(0, e.timeStamp - p.timeStamp)])
    if (drag.trail.length > 32) drag.trail.splice(0, drag.trail.length - 32)
    drag.x = e.clientX
    drag.y = e.clientY
    drag.top = Math.min(drag.top, drag.y)
    if (!drag.moved && dist(drag.x - drag.x0, drag.y - drag.y0) > slack) {
      // Somebody wants to look around before placing it.
      if (!drag.firm) {
        const first = drag
        letGo()
        clean()
        return lend(first, first.x0, first.y0)
      }
      drag.moved = true
      drag.since = now
      if (drag.from === 'card') {
        armed = aim = null
        choose(drag.kind, '拖动')
        signal('start', { kind: drag.kind, by: 'drag' })
        mark()
      }
    }
    mine(e)
  }
  function up(e) {
    lifted = performance.now()
    if (e.pointerId === passed) passed = null
    if (!drag || e.pointerId !== drag.id) return
    mine(e)
    const d = drag,
      touch = d.type !== 'mouse'
    d.x = e.clientX
    d.y = e.clientY
    if (!d.moved) {
      if (d.from === 'gift') return finish(poke(d.gift))
      if (d.from === 'ground') return finish(commit(d.kind, spotAt(d.x, d.y), { touch }))
      // A tap on a card chooses it, a second one puts it back.
      if (armed?.kind === d.kind) cancel()
      else arm(d.kind)
      return
    }
    d.trail.push([d.x, d.y, performance.now()])
    swing(d)
    const p = meant(d)
    if (p) return finish(commit(d.kind, p, { gift: d.gift, flick: d.flick, touch }))
    if (!d.gift) return cancel()
    // Back in the basket. This is how something in the yard is tidied up.
    if (onShelf(d.x, d.y)) {
      const { id, kind, x, y, z } = d.gift
      send({ id, kind, x, y, z, source: 'player', back: true })
    }
    finish(false)
  }
  const lost = e => {
    if (drag && e.pointerId === drag.id) cancel()
  }
  const taken = e => {
    if (e.pointerId === passed) passed = null
    lost(e)
  }
  const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
  function key(e) {
    if (!active() || e.ctrlKey || e.metaKey || (!drag && covered())) return
    if (e.key === 'Escape') {
      mine(e)
      cancel()
      return
    }
    if (!armed?.keyboard || !aim) return
    // The focus has moved on to another control, which needs its own keys.
    if (e.target.closest?.('button,a,input,select,textarea') && !cardOf(e)) return
    if (arrows[e.key]) {
      mine(e)
      const [a, b] = arrows[e.key],
        far = e.shiftKey ? 42 : 13,
        r = canvas.getBoundingClientRect()
      aim.x = clamp(aim.x + a * far, r.left + 4, r.right - 4)
      aim.y = clamp(aim.y + b * far, r.top + 4, r.bottom - 4)
      if (armed.until) armed.until = performance.now() + idle
    } else if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) {
      mine(e)
      spaced = e.key === ' '
      finish(commit(armed.kind, spotAt(aim.x, aim.y)))
    }
  }
  // Space presses a button on the way up. This one has just placed something.
  function release(e) {
    if (!spaced || e.key !== ' ') return
    spaced = false
    mine(e)
  }

  on(window, 'pointerdown', down, { capture: true })
  on(window, 'pointermove', motion, { capture: true })
  on(window, 'pointerup', up, { capture: true })
  on(window, 'pointercancel', taken, { capture: true })
  // Fires after a regular pointerup too, and after a pointer has been lent.
  on(layer, 'lostpointercapture', lost)
  on(window, 'keydown', key, { capture: true })
  on(window, 'keyup', release, { capture: true })
  on(window, 'blur', () => cancel())
  on(doc, 'visibilitychange', () => doc.hidden && cancel())
  // Choosing another card puts the old one back first. That is not about ours.
  on(doc, 'basketcancel', e => {
    if (!e.detail?.kind || e.detail.kind === kindNow()) cancel(true)
  })
  // Enter or space on a focused card, and assistive technology. Pointers are
  // done by now, also those that were cancelled halfway and let go over a card.
  on(
    root,
    'click',
    e => {
      const card = cardOf(e)
      if (!card || card.disabled) return
      mine(e)
      if (e.detail && performance.now() - lifted < echo) return
      if (armed?.kind === card.dataset.offer) cancel()
      else arm(card.dataset.offer, true)
    },
    { capture: true }
  )
  on(root, 'dragstart', e => cardOf(e) && e.preventDefault(), { capture: true })
  on(window, 'contextmenu', e => drag && drag.type !== 'mouse' && e.preventDefault(), { capture: true })
  const api = {
    arm,
    cancel: () => cancel(),
    owns: e => !!drag && e.pointerId === drag.id,
    get active() {
      return active()
    },
    get state() {
      return drag ? 'held' : armed ? 'armed' : 'idle'
    },
    get kind() {
      return kindNow() ?? ''
    },
    get plan() {
      return plan
    },
    dispose() {
      cancel()
      off.abort()
      layer.remove()
      style.remove()
      view.root.removeFromParent()
      shown.gain = () => 1
      shown.preview = null
      if (w.offers === api) delete w.offers
    }
  }
  return (w.offers = api)
}
