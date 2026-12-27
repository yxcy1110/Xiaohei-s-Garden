import { currentLanguage, applyLanguage, setLanguage } from '#platform/language.mjs'
import { gardenMarkers } from '#animation/clip-labels.mjs'
import { garden, gardenTitle } from './garden.mjs'
import { menus } from './menus.mjs'
import { play } from './play.mjs'

// Only UI text crosses this boundary. Identifiers, saved takes, motion slots
// and numbers stay in their original form in both offline pages.
export let english = currentLanguage() === 'en'
const han = /\p{Script=Han}/u
const token = /\{(\d)\}/g
const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
// Shared marker names fill gaps in import errors. Garden controls have their own short labels.
const messages = { ...gardenMarkers, ...menus, ...play, ...garden }
const templates = Object.entries(messages)
  .filter(([k]) => k.includes('{0}'))
  .sort(([a], [b]) => b.length - a.length)
  .map(([key, value]) => {
    const parts = key.split(token)
    const slots = []
    const match = parts
      .map((x, i) => {
        if (!(i % 2)) return escape(x)
        slots.push(+x)
        return '(.+?)'
      })
      .join('')
    return { pattern: new RegExp('^' + match + '$', 'u'), slots, value }
  })
function lookup(s, depth) {
  if (!han.test(s) || depth > 5) return s
  if (s.includes('\n'))
    return s
      .split('\n')
      .map(line => lookup(line, depth + 1))
      .join('\n')
  if (Object.hasOwn(messages, s)) return messages[s]
  for (const { pattern, slots, value } of templates) {
    const m = pattern.exec(s)
    if (m) return value.replace(token, (_, n) => lookup(m[1 + slots.indexOf(+n)] ?? '', depth + 1))
  }
  // A status line is made of already translated labels, keyboard shortcuts
  // and measurements. Translate the pieces separately.
  const parts = s.split(/(\s*·\s*|\s{2,}|\n)/)
  if (parts.length > 1) return parts.map((p, i) => (i % 2 ? p : lookup(p, depth + 1))).join('')
  return s
}
export const translate = text =>
  typeof text === 'string' && han.test(text) ? text.replace(/\S(?:[\s\S]*\S)?/, s => lookup(s, 0)) : text
export const t = text => (english ? translate(text) : text)

// Keep Chinese source text by node. Reversing a dictionary would make
// labels with identical English translations ambiguous. Removed panels
// leave no detached DOM references, and animation frames need no observer.
const source = new WeakMap()
const attrs = new WeakMap()
const labels = ['aria-label', 'aria-valuetext', 'alt', 'title', 'label', 'placeholder']

// For labels that change during play. Most calls while a panel is open
// can reuse the previous render without even running a translation.
export function writeText(el, text, draw) {
  const prev = source.get(el)
  if (prev?.text === text && prev?.english === english) return
  const label = t(text)
  if (draw) draw(el, label)
  else if (el.textContent !== label) el.textContent = label
  source.set(el, { text, english, draw })
}
export function writeAttr(el, name, text) {
  const label = t(text)
  let values = attrs.get(el)
  if (!values) attrs.set(el, (values = new Map()))
  values.set(name, text)
  if (el.getAttribute(name) !== label) el.setAttribute(name, label)
}

function visit(root) {
  if (!root || root.matches('script,style,svg,canvas,[data-language-toggle]')) return
  for (const name of labels) {
    const value = root.getAttribute(name)
    if (!value) continue
    const original = attrs.get(root)?.get(name)
    if (original || han.test(value)) writeAttr(root, name, original ?? value)
  }
  const dynamic = source.get(root)
  if (dynamic) {
    writeText(root, dynamic.text, dynamic.draw)
    return
  }
  for (const child of root.childNodes) {
    if (child.nodeType === 1) visit(child)
    else if (child.nodeType === 3) {
      const original = source.get(child) ?? child.data
      if (!han.test(original)) continue
      const label = root.dataset?.handset === '关闭' && english ? 'Off' : t(original)
      if (label !== child.data) {
        source.set(child, original)
        child.data = label
      }
    }
  }
}

// Called only for new markup. The original markup is already Chinese.
export function localize(root) {
  if (english) visit(root)
}

function update(lang, persist) {
  english = lang === 'en'
  if (persist) setLanguage(lang)
  else applyLanguage(lang)
  document.title = t(gardenTitle)
  for (const button of document.querySelectorAll('[data-language-toggle]')) {
    const target = button.querySelector('span')
    target.textContent = english ? '中文' : 'English'
    target.lang = english ? 'zh-Hans' : 'en'
    button.title = english ? 'Switch to Chinese' : '切换到英文'
    if (button.id === 'languageButton')
      button.setAttribute('aria-label', english ? 'Switch to Chinese' : '切换到 English')
  }
  if (persist || english) visit(document.body)
}

export function startLanguage() {
  update(currentLanguage(), false)
  writeText(document.querySelector('#loading span'), '正在唤醒小猫…')
}
export function toggleLanguage() {
  update(english ? 'zh-Hans' : 'en', true)
}
