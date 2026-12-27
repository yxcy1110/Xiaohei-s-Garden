export const query = selector => document.querySelector(selector)
export const all = selector => Array.from(document.querySelectorAll(selector))
export const byId = id => document.getElementById(id)
export const pressed = (el, value) => el.setAttribute('aria-pressed', String(!!value))

// Consume a packed resource once, then release its encoded copy in the DOM.
export function embeddedBytes(id) {
  const el = byId(id)
  if (!el) throw Error('缺少离线数据 ' + id)
  const text = el.textContent.trim()
  let bytes
  if (typeof Uint8Array.fromBase64 === 'function') bytes = Uint8Array.fromBase64(text)
  else {
    const raw = atob(text)
    bytes = new Uint8Array(raw.length)
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  }
  el.remove()
  return bytes
}
