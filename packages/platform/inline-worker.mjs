// file:// workers cannot use the import map of the main document. The build
// has already checked the CPU graph and calculated the offsets of each link.
// Only trusted, embedded modules can be linked. Clips contain data only.
export function classicBundle(entries, plan) {
  if (!plan?.length) throw Error('找不到工作线程入口')
  const decoder = new TextDecoder(),
    chunks = ["'use strict';\n"]
  for (const [id, [name, edits, fields]] of plan.entries()) {
    const url = entries[name]
    if (!url?.startsWith('data:text/javascript;base64,')) throw Error('缺少离线模块 ' + name)
    const bin = atob(url.slice(url.indexOf(',') + 1))
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bytes.length; i++) bytes[i] = bin.charCodeAt(i)
    const source = decoder.decode(bytes)
    chunks.push('const __part' + id + '=(()=>{\n')
    let offset = 0
    for (const [start, end, value] of edits) {
      chunks.push(source.slice(offset, start), value)
      offset = end
    }
    chunks.push(source.slice(offset), '\nreturn {', fields, '}\n})();\n')
  }
  return chunks.join('')
}
export function inlineWorker(name) {
  const entries = JSON.parse(document.querySelector('script[type=importmap]').textContent).imports
  const plan = JSON.parse(document.getElementById('workers').textContent)['kitten/' + name]
  const bundle = classicBundle(entries, plan)
  const url = URL.createObjectURL(new Blob([bundle], { type: 'text/javascript' }))
  return { create: () => new Worker(url, { name: '小猫姿势' }), dispose: () => URL.revokeObjectURL(url) }
}
