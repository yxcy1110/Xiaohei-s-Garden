// Adds the test to a copy of a finished page. The bytes of the page itself stay
// as they are, one block goes in front of the closing body tag.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { parse } from 'acorn'
import { isMain, page, relative, sha256 } from '#tools/lib/paths.mjs'
import { checkName, create, outputRoot, place, Refused, source, Taken } from './place.mjs'

const near = name =>
  fs.readFileSync(fileURLToPath(new URL(name, import.meta.url)), 'utf8').replaceAll('\r', '')
const mark = 'data-flow-test'

// The page has an import map of its own and a second one is not safe in every
// phone browser. These few modules only import each other, so putting them in
// order and taking the import and export words out is all the linking needed.
const parts = ['figures.mjs', 'probe.mjs', 'sampler.mjs', 'page.mjs']
export function bundle(build) {
  const seen = new Set()
  const pieces = parts.map(name => {
    const text = near(name)
    let out = '',
      at = 0
    for (const node of parse(text, { ecmaVersion: 'latest', sourceType: 'module' }).body) {
      if (node.type === 'ImportDeclaration') {
        const from = node.source.value.slice(2)
        const plain = node.specifiers.every(s => s.imported?.name === s.local.name)
        if (!seen.has(from) || !plain) throw Error(name + ' 的引用需要排在前面并保持原名')
        out += text.slice(at, node.start)
        at = node.end
      } else if (node.type === 'ExportNamedDeclaration' && node.declaration) {
        out += text.slice(at, node.start)
        at = node.declaration.start
      } else if (node.type.startsWith('Export')) throw Error(name + ' 只能直接导出声明')
    }
    seen.add(name)
    return out + text.slice(at)
  })
  const code =
    "(() => {\n'use strict'\n" +
    pieces.join('\n') +
    '\ninstall(window, document, ' +
    JSON.stringify(build) +
    ')\n})()'
  parse(code, { ecmaVersion: 2023, sourceType: 'script' })
  if (/<\/script|<!--/i.test(code)) throw Error('脚本里不能有会提前结束标签的文字')
  return code
}

export function snippet(build) {
  const css = near('page.css')
  if (/<\/style/i.test(css) || /url\(|@import/i.test(css)) throw Error('样式里不能引用别的文件')
  return Buffer.from(
    `<style ${mark}="1">\n${css}</style>\n<script ${mark}="1">\n${bundle(build)}\n</script>\n`
  )
}

const needed = ['id="stage"', 'id="panel"', 'id="sheet"', 'id="close"']
export function inject(html, build) {
  if (html.includes(mark)) throw new Refused('这个页面已经带有流畅度实测，请用原来的游戏页')
  for (const text of needed) if (!html.includes(text)) throw new Refused('这不是小院的游戏页，缺少 ' + text)
  if (/http-equiv=["']?content-security-policy/i.test(html.subarray(0, 65536).toString('latin1')))
    throw new Refused('这个页面限制了内嵌脚本，实测加不进去')
  const at = html.lastIndexOf('</body>')
  if (at < 0) throw new Refused('页面不完整，没有找到结尾')
  return [html.subarray(0, at), snippet(build), html.subarray(at)]
}

export function make({ from = page('game'), out, label = '', base } = {}) {
  if (label) checkName(label)
  if (Array.from(label).length > 12 || label.startsWith('-')) throw new Refused('标签最多 12 个字')
  const html = source(from)
  // Tells two builds apart when their results are compared. It says which page
  // was tested, nothing about the phone.
  const build = { code: sha256(html).slice(0, 6), label }
  const pieces = inject(html, build)
  const name = ['小猫 · 流畅度实测', label, build.code].filter(Boolean).join(' ')
  let file
  if (out !== undefined) file = place(out, { base })
  else
    for (let i = 1; !file; i++) {
      const next = path.join(outputRoot(base), 'handheld', name + (i > 1 ? ' ' + i : '') + '.html')
      try {
        file = place(next, { base })
      } catch (error) {
        if (!(error instanceof Taken) || i > 98) throw error
      }
    }
  create(file, pieces, { base })
  return { file, build, added: pieces[1].length, bytes: html.length + pieces[1].length }
}

const usage = `用法 node tools/qa/handheld/make.mjs [游戏页.html] [--label 优化前] [--out ${relative(outputRoot())}/位置.html]
不写游戏页时用 dist 里的自由活动场。原来的页面只读，已有的文件不会被覆盖。`
// Returns the exit code. 3 for a request that cannot be met, 1 for a failure.
export function main(args, { base, say = console.log, complain = console.error } = {}) {
  try {
    const { values, positionals } = parseArgs({
      args,
      allowPositionals: true,
      options: { label: { type: 'string' }, out: { type: 'string' }, help: { type: 'boolean' } }
    })
    if (values.help) {
      say(usage)
      return 0
    }
    if (positionals.length > 1) throw new Refused('一次只处理一个页面')
    const { file, build, added } = make({ from: positionals[0], ...values, base })
    say('已生成 ' + relative(file))
    say('页面编号 ' + build.code + '，加了 ' + (added / 1024).toFixed(1) + ' KiB')
    say('把这个文件单独传到手机，用浏览器打开，在设置最下面开始')
    return 0
  } catch (error) {
    const known = error instanceof Refused || !!error.code?.startsWith?.('ERR_PARSE_ARGS')
    complain(known ? error.message + '\n' + usage : error)
    return known ? 3 : 1
  }
}
if (isMain(import.meta.url)) process.exitCode = main(process.argv.slice(2))
