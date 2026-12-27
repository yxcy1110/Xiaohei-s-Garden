import { writeText } from '#game/i18n/text.mjs'
// Chinese has no spaces to turn a line at, and a browser breaks it anywhere.
// Each clause becomes a block of its own, see .phrase in roam.css: the line
// turns at the comma, and a clause that is still too long splits into halves.
export function phrases(el, text) {
  writeText(el, text, clauses)
}
function clauses(el, text) {
  const parts = text.split(/(?<=[，。！？；])/).map(part => {
    const span = document.createElement('span')
    span.className = 'phrase'
    span.textContent = part
    return span
  })
  el.replaceChildren(...parts)
}
