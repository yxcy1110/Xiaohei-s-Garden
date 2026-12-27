import { query as $, all as $$, pressed } from '#platform/dom.mjs'
// The stage exposes the same data attributes for read-only diagnostics.
// Only the selector buttons participate in the pressed state.
export const select = (prop, v) =>
  $$('button[data-' + prop + ']').forEach(b => pressed(b, b.dataset[prop] === v))
export function button(txt, tag, id, fn) {
  const el = document.createElement('button')
  el.textContent = txt
  el.dataset[tag] = id
  el.onclick = fn
  return el
}
export function range(el, v) {
  el.value = v
  el.style.setProperty('--v', (100 * (v - Number(el.min))) / (Number(el.max) - Number(el.min)) + '%')
}
let timer
export function notify(msg, warn = false) {
  const t = $('#toast')
  t.textContent = msg
  t.classList.toggle('warn', warn)
  t.hidden = false
  clearTimeout(timer)
  timer = setTimeout(() => (t.hidden = true), warn ? 3700 : 2200)
}
