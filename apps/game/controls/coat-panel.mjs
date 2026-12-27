import { writeText } from '#game/i18n/text.mjs'
// Which look the kitten wears, and the four cards that change it. The choice is
// kept in this browser. It never enters a take, because it is how the player
// likes to see the kitten and nothing the kitten did.
import { coats, coatNames, defaultCoat, knownCoat, wearCoat } from '#game/character/coat.mjs'

const key = 'kitten.coat.06'

function recall() {
  try {
    const id = localStorage.getItem(key)
    return knownCoat(id) ? id : defaultCoat
  } catch {
    return defaultCoat
  }
}
function remember(id) {
  try {
    localStorage.setItem(key, id)
    return true
  } catch {
    // Private windows and some file: pages refuse. It lasts for this visit.
    return false
  }
}

export class Coat {
  constructor(uniforms, keep) {
    this.uniforms = uniforms
    this.keep = keep
    this.id = keep ? recall() : defaultCoat
    // False once a choice could not be written down. The settings say so.
    this.stored = true
    wearCoat(uniforms, this.id)
  }
  set(id) {
    if (!knownCoat(id) || id === this.id) return false
    this.id = id
    wearCoat(this.uniforms, id)
    if (this.keep) this.stored = remember(id)
    return true
  }
}

// A sitter for the cards, drawn in the colours of each look: the head, the side
// away from the light, the edge the light catches, and pencil lines.
const head = 'M22 45C16 38 16 28 20 22L19 10l12 7q9-2.5 18 0l12-7-1 12c4 6 4 16-2 23q-18 6-36 0z',
  far = 'M58 45q-18 6-36 0C39 47 53 38 60 22c4 6 4 16-2 23z',
  edge = 'M21.6 41.6C17.8 36 18 28.6 21.4 22.8L20.6 12.8l10.1 5.8q8-2.2 14.6-.9',
  hatching =
    'M20 33l2.6-9M22 39l5-18M25 42l2-7M28 26l2.4-6.4M34 23l1.4-4M38 22.6l1.2-3.8M42 23l1.1-3.6M37.5 31l2-6M22.6 17l.8-3M47 21l.7-2.4M30 43.5l1-3.4M36 45l.8-2.8'
const face = `<path fill="#bacc6f" d="M22 14l6 4-5 4zM58 14l-6 4 5 4z"/>
 <g fill="#faf9f8"><ellipse cx="31" cy="32" rx="5" ry="5.6"/><ellipse cx="49" cy="32" rx="5" ry="5.6"/></g>
 <g fill="#0d0d11"><circle cx="31.8" cy="32.3" r="3.1"/><circle cx="48.2" cy="32.3" r="3.1"/></g>
 <path fill="none" stroke="#89d2ed" stroke-width="1.7" stroke-linecap="round" d="M37.6 39.6q2.4 2 4.8 0"/>`
const blend = (id, stops) =>
  `<linearGradient id="${id}" x1=".1" y1=".05" x2=".85" y2=".95">${stops.map(([at, c]) => `<stop offset="${at}" stop-color="${c}"/>`).join('')}</linearGradient>`
const sitters = {
  融景: c => `${blend('coatMix', [
    [0.2, c.flat],
    [0.8, c.shade]
  ])}${blend('coatGlow', [
    [0.1, c.light],
    [0.6, c.flat]
  ])}
 <path fill="#d8e6e4" d="M0 0h80v54H0z"/><path fill="#b7cb8c" d="M0 37q22-9 44-3t36-3v23H0z"/>
 <path fill="url(#coatMix)" d="${head}"/><path fill="none" stroke="url(#coatGlow)" stroke-width="2.6" stroke-opacity=".55" stroke-linecap="round" d="${edge}"/>`,
  色块: c => `<path fill="#f3dca6" d="M0 0h80v54H0z"/>
 <path fill="${c.flat}" d="${head}"/><path fill="${c.shade}" d="${far}"/><path fill="none" stroke="${c.light}" stroke-width="2.4" d="${edge}"/><path fill="none" stroke="${c.trace}" stroke-width="1.3" d="${head}"/>`,
  彩铅: c => `<path fill="#f1e9d6" d="M0 0h80v54H0z"/>
 <path fill="${c.flat}" d="${head}"/><path fill="${c.shade}" d="${far}"/><path fill="none" stroke="${c.light}" stroke-width="1.2" stroke-linecap="round" d="${hatching}"/>
 <path fill="none" stroke="${c.trace}" stroke-width="1.2" stroke-dasharray="9 1.2 5 .8" d="${head}"/>`,
  柔光: c => `${blend('coatGloss', [
    [0.12, c.light],
    [0.34, c.flat],
    [0.6, c.shade]
  ])}
 <path fill="#e6e5dc" d="M0 0h80v54H0z"/><path fill="url(#coatGloss)" d="${head}"/>`
}
const sitter = id => `<svg viewBox="0 0 80 54" aria-hidden="true">${sitters[id](coats[id])}${face}</svg>`

export function coatPanel(coat) {
  const note = () =>
    coat.stored
      ? '小黑和嘿咻一起换画法，会记在这个浏览器里。院子的画风在「天色与画风」里选。'
      : '只在这次有效。浏览器不让保存，下次打开会恢复原样。'
  const card = id =>
    `<label class="coatCard">${sitter(id)}<input type="radio" name="coat" value="${id}" ${id === coat.id ? 'checked' : ''}><span><b>${id}</b><small>${id === defaultCoat ? '默认，' : ''}${coats[id].note}</small></span></label>`
  return {
    markup: () =>
      `<fieldset class="coats" aria-describedby="coatNote"><legend>角色画法</legend>${coatNames.map(card).join('')}</fieldset>
 <p id="coatNote">${note()}</p>`,
    attach(sheet) {
      for (const el of sheet.querySelectorAll('input[name=coat]'))
        el.addEventListener('change', () => {
          coat.set(el.value)
          this.refresh(sheet)
        })
    },
    // Called with every frame while the settings are open.
    refresh(sheet) {
      for (const el of sheet.querySelectorAll('input[name=coat]')) {
        const on = el.value === coat.id
        if (el.checked !== on) el.checked = on
      }
      const line = sheet.querySelector('#coatNote'),
        text = note()
      writeText(line, text)
    }
  }
}
