// File URLs need explicit language in cross-page links on browsers that
// partition localStorage by file. Storage and history may also be disabled.
const key = 'xiaohei.language'
const valid = lang => lang === 'en' || lang === 'zh-Hans'
let active
function preference() {
  try {
    return globalThis.localStorage?.getItem(key)
  } catch {
    return null
  }
}
export function currentLanguage() {
  if (active) return active
  const query = new URLSearchParams(globalThis.location?.search).get('lang')
  if (valid(query)) return query
  const stored = preference()
  if (valid(stored)) return stored
  return globalThis.document?.documentElement?.lang === 'en' ? 'en' : 'zh-Hans'
}

export function languageLink(href, lang = currentLanguage()) {
  if (!/^(?:\.\.?\/|[a-z0-9_-])[^#?:]*\.html(?:[?#]|$)/i.test(href)) return href
  const [head, hash = ''] = href.split(/(?=#)/, 2)
  const [base, query] = head.split('?')
  const params = new URLSearchParams(query)
  if (
    lang === 'zh-Hans' &&
    !params.has('lang') &&
    !preference() &&
    !new URLSearchParams(globalThis.location?.search).has('lang')
  )
    return href
  params.set('lang', lang)
  return base + '?' + params + hash
}

export function applyLanguage(lang) {
  if (!valid(lang)) return
  active = lang
  document.documentElement.lang = lang
  for (const a of document.querySelectorAll('a[href$=".html"],a[href*=".html?"],a[href*=".html#"]')) {
    const href = a.getAttribute('href')
    const updated = languageLink(href, lang)
    if (href !== updated) a.setAttribute('href', updated)
  }
}

export function setLanguage(lang) {
  if (!valid(lang)) return
  try {
    localStorage.setItem(key, lang)
  } catch {
    // The current page still switches in a private browser.
  }
  try {
    const url = new URL(location.href)
    if (url.searchParams.has('lang')) {
      url.searchParams.set('lang', lang)
      history.replaceState(history.state, '', url)
    }
  } catch {
    // Some file:// implementations deny replaceState.
  }
  applyLanguage(lang)
}

// Preserve source strings by node, not by translated value. Two Chinese
// labels may use the same English term. Never recreate inputs or canvases.
export function mountLanguage({ translate, button, onChange }) {
  const original = new WeakMap()
  const toggles = new Set(document.querySelectorAll('[data-language-toggle]'))
  if (button) toggles.add(button)
  for (const b of toggles) b.setAttribute('data-no-translate', '')
  const attrs = ['title', 'aria-label', 'aria-valuetext', 'aria-description', 'placeholder', 'alt', 'label']
  const skip = 'script,style,noscript,textarea,code,template,[data-no-translate],[contenteditable=true]'
  const title = document.querySelector('title')
  const enTitle = "Xiaohei's Garden"
  function convert(s) {
    const core = s.trim()
    if (!core || !/[\p{Script=Han}]/u.test(core)) return s
    const [brand, rest] = core.split('｜')
    let result
    if (brand === '小黑 · 溪畔小院') result = rest ? enTitle + ' | ' + translate(rest) : enTitle
    else result = translate(core)
    return result && result !== core ? s.replace(core, () => result) : s
  }
  function update(node, attr) {
    const current = attr ? node.getAttribute(attr) : node.data
    if (!current) return
    let values = original.get(node)
    const prev = values?.get(attr)
    if (active === 'en' && prev?.english === current) return
    const source = prev?.english === current ? prev.source : current
    const result = active === 'en' ? convert(source) : source
    if (result === current) return
    if (!values) original.set(node, (values = new Map()))
    if (active === 'en') values.set(attr, { source, english: result })
    else values.delete(attr)
    if (attr) node.setAttribute(attr, result)
    else node.data = result
  }
  function visit(node) {
    if (node.nodeType === 3) {
      update(node)
      return
    }
    if (node.nodeType !== 1 || node.matches(skip)) return
    for (const attr of attrs) if (node.hasAttribute(attr)) update(node, attr)
    for (let child = node.firstChild; child; child = child.nextSibling) visit(child)
  }
  // Only observe while translating new Chinese UI to English. Work on the
  // actual changed nodes, including options added to an open panel.
  const observer = new MutationObserver(records => {
    for (const m of records) {
      const el = m.target.nodeType === 1 ? m.target : m.target.parentElement
      if (!el?.isConnected || el.closest(skip)) continue
      if (m.type === 'childList') {
        for (const n of m.addedNodes) if (n.isConnected) visit(n)
      } else update(m.target, m.attributeName || undefined)
    }
  })
  function refresh(lang, persist) {
    observer.disconnect()
    if (persist) setLanguage(lang)
    else applyLanguage(lang)
    for (const b of toggles) {
      b.textContent = lang === 'en' ? '简体中文' : 'English'
      b.lang = lang === 'en' ? 'zh-Hans' : 'en'
      b.title = lang === 'en' ? 'Switch to Simplified Chinese' : '切换到英文'
    }
    onChange?.(lang)
    if (title) visit(title)
    visit(document.body)
    if (lang === 'en' && title)
      observer.observe(title, { childList: true, characterData: true, subtree: true })
    if (lang === 'en')
      observer.observe(document.body, {
        childList: true,
        characterData: true,
        attributes: true,
        attributeFilter: attrs,
        subtree: true
      })
  }
  const toggle = () => refresh(active === 'en' ? 'zh-Hans' : 'en', true)
  for (const b of toggles) b.addEventListener('click', toggle)
  refresh(currentLanguage(), false)
  return {
    toggle,
    refresh: () => refresh(currentLanguage(), false),
    destroy: () => {
      observer.disconnect()
      for (const b of toggles) b.removeEventListener('click', toggle)
    }
  }
}
