import { localize } from '#game/i18n/text.mjs'
import { byId as $, pressed } from '#platform/dom.mjs'
import { phrases } from './phrases.mjs'
import { toyArt } from './toy-art.mjs'
import { refusal } from './hints.mjs'

// The basket only knows what is picked up and what the player should do next.
// Throwing, landing spots and the objects themselves belong to offers.mjs,
// which owns the [data-offer] cards. Until life.offer exists there is nothing
// to hand over, so those cards stay out of sight instead of doing nothing.
// The first line is for the hand. A second one also says what the kitten makes
// of it, and takes its place while the hints are on.
const toys = [
  ['鱼干', '拖到草地上松手，或点一下空地'],
  ['纸团', '往空地上甩出去，或点一下落点'],
  ['响豆', '丢到哪里，哪里就哗啦一响'],
  ['铜钱', '放一枚在地上，看它发不发现'],
  ['传球', '点一下空地，把球抛过去', '点一下空地，等它把球拍回来'],
  ['衔回', '点远一点的空地，把球扔出去', '点远一点的空地，让它叼回来'],
  ['羽毛', '按住空地慢慢拖，再松开手', '按住空地慢慢拖，松手让它扑']
]
const guides = Object.fromEntries(toys.map(([kind, ...lines]) => [kind, lines]))
// These already work through the kitten's own games.
const games = { 羽毛: '逗猫', 传球: '传球', 衔回: '衔回' }
const kindOf = el => el.dataset.play || el.dataset.offer
// No title: the browser would lay its label over the ground one is aiming at.
const card = kind =>
  `<button class="toy" ${kind === '羽毛' ? 'data-play' : 'data-offer'}="${kind}" aria-pressed="false">${toyArt(kind)}<b>${kind}</b></button>`
const glance = 260 // ms on a card until the slip says what it is for

export class Basket {
  constructor(w) {
    this.w = w
    this.root = $('basket')
    this.kind = ''
    this.stage = ''
    this.game = ''
    this.special = ''
    this.why = ''
    this.wired = null
    this.timer = 0
    this.root.querySelector('.tray').innerHTML = toys.map(([kind]) => card(kind)).join('')
    localize(this.root.querySelector('.tray'))
    this.cards = [...this.root.querySelectorAll('.toy')]
    this.root.addEventListener('click', e => {
      const button = e.target.closest('button')
      if (!button) return
      const kind = kindOf(button)
      if (button.id === 'guideStop') this.cancel()
      else if (kind && this.owns(kind)) this.toggle(kind)
    })
    // A mouse or the Tab key on a card. A finger has no way to ask first.
    for (const el of this.cards) {
      el.addEventListener(
        'pointerenter',
        e => e.pointerType === 'mouse' && !e.buttons && this.hint(kindOf(el))
      )
      el.addEventListener('pointerleave', () => this.hint())
      el.addEventListener('focus', () => el.matches(':focus-visible') && this.hint(kindOf(el)))
      el.addEventListener('blur', () => this.hint())
    }
    this.refresh()
  }
  get state() {
    return { kind: this.kind, phase: this.stage }
  }
  owns(kind) {
    return !!games[kind] && (kind === '羽毛' || !this.wired)
  }
  toggle(kind) {
    if (kind === this.kind) return this.cancel()
    this.cancel()
    this.w.ui.play.send(games[kind])
    this.refresh()
  }
  show(text = '') {
    clearTimeout(this.timer)
    $('guide').hidden = !text
    if (text) phrases($('guideText'), text)
  }
  mark() {
    this.root.dataset.kind = this.kind
    this.root.dataset.phase = this.stage
    $('guideStop').hidden = !this.kind
    for (const el of this.cards) pressed(el, kindOf(el) === this.kind)
  }
  // One thing at a time. Whatever was picked up before goes back first, and
  // its owner hears about it.
  choose(kind, phase = '瞄准') {
    if (!Object.hasOwn(guides, kind)) return false
    if (this.kind !== kind) this.cancel()
    this.kind = kind
    this.phase(phase)
    return true
  }
  phase(name, text = '') {
    this.stage = name
    this.special = text
    this.mark()
    this.show(text || this.guide(this.kind))
  }
  guide(kind) {
    return guides[kind]?.at(this.w.hints.on ? -1 : 0)
  }
  // The hints were switched while something is picked up.
  retell() {
    if (this.kind && !this.special) this.show(this.guide(this.kind))
  }
  // A short remark without anything picked up, such as the first greeting.
  tell(text, seconds = 6) {
    if (this.kind) return
    this.show(text)
    this.timer = setTimeout(() => this.show(), seconds * 1000)
  }
  hint(kind = '') {
    if (this.kind) return
    clearTimeout(this.timer)
    if (kind) this.timer = setTimeout(() => this.kind || this.show(this.guide(kind)), glance)
    else this.show()
  }
  clear() {
    this.kind = this.stage = this.special = this.why = ''
    this.mark()
    this.show()
  }
  cancel() {
    const { kind, game } = this
    if (!kind) return false
    this.game = ''
    this.clear()
    if (game) this.w.ui.play.send('停下')
    this.root.dispatchEvent(new CustomEvent('basketcancel', { bubbles: true, detail: { kind } }))
    return true
  }
  // A clean tap on open ground while something is picked up. Taps that place
  // or throw never get here, offers.mjs takes them first.
  tap(point) {
    if (!this.kind) return false
    if (this.game) this.w.ui.play.aim(point)
    return true
  }
  // Built-in games start and end inside the simulation. Follow them, so a
  // kitten that loses interest also puts the card back.
  refresh() {
    const { env, tape } = this.w,
      wired = typeof env.life.offer === 'function'
    if (wired !== this.wired) {
      this.wired = wired
      for (const el of this.cards) el.hidden = !wired && !games[kindOf(el)]
    }
    const { mode } = env.life.q
    const game = tape.playing ? '' : Object.keys(games).find(id => games[id] === mode && this.owns(id)) || ''
    if (game !== this.game) {
      // It has ended by itself, there is nothing left to stop.
      this.game = ''
      if (game) this.choose(game)
      else this.clear()
      this.game = game
    }
    // With the name tag away, a game that came to nothing is explained here.
    const why = game && this.w.control.auto && !this.w.hints.on ? refusal(env.life.q) : ''
    if (why === this.why) return
    this.why = why
    this.phase(this.stage, why)
  }
}
