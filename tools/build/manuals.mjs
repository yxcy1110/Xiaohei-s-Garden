import path from 'node:path'
import { gardenTitle } from '#game/i18n/garden.mjs'
import { guides } from '../../apps/home/guides.mjs'
import { asset, files, read, shelf, write } from '#tools/lib/paths.mjs'
import { base64, literal } from './content.mjs'

// These pages do not install the WebGL import map. Embed the same small
// language module so they can open directly from the local filesystem.
export const languageModule = () => 'data:text/javascript;base64,' + base64('packages/platform/language.mjs')
export function manuals(out) {
  const css = read('apps/home/manual.css')
  for (const [slug, guide] of Object.entries(guides)) {
    const translations = {}
    const label = ([zh, en]) => {
      translations[zh] = en
      return zh
    }
    const game = slug === 'garden'
    const title = label(guide.title)
    const next = game ? 'studio' : 'garden'
    const contents = []
    const heading = pair => {
      const key = 's' + (contents.length + 1)
      const name = label(pair)
      contents.push(`<a href="#${key}">${name}</a>`)
      return `<h2 id="${key}">${name}</h2>`
    }
    const body = guide.sections
      .map(
        ([name, ...paragraphs]) => heading(name) + paragraphs.map(pair => `<p>${label(pair)}</p>`).join('')
      )
      .join('')
    const views = (guide.views || [])
      .map(([id, zh, en]) => `<a href="../${files.studio}#${id}">${label([zh, en])}</a>`)
      .join('')
    const downloads =
      heading(['下载动作 JSON', 'Download motion JSON']) +
      '<div class="samples">' +
      guide.samples
        .map(([id, zh, en, group = game ? 'game' : 'studio']) => {
          const file = id + '.json'
          const data = base64(asset('motions', group, file))
          return `<a data-save download="${file}" href="data:application/json;base64,${data}">${label([zh, en])}</a>`
        })
        .join('') +
      '</div>'
    const html = `<!doctype html>
<html lang="zh-Hans"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${gardenTitle}｜${title}</title><style>${css}</style></head>
<body><header id="top">
<a href="../${shelf}">${label(['作品与工具', 'Gallery'])}</a>
<button type="button" data-language-toggle>English</button>
<a class="visit" href="../${game ? files.game : files.studio}">${label(guide.open)}</a></header>
<main><aside><strong>${label(['本页目录', 'On this page'])}</strong><nav>${contents.join('')}</nav></aside>
<article><h1>${title}</h1>${body}<div class="samples">${views}</div>${downloads}
<footer><a href="../${files.home}">${label(['返回小院', 'Back to the garden'])}</a>
<a href="${next}.html">${label(guides[next].title)}</a>
<a href="#top">${label(['回到顶部 ↑', 'Back to top ↑'])}</a></footer></article></main>
<script type="module">
import { mountLanguage } from "${languageModule()}"
const copy = ${literal(translations)}
mountLanguage({ translate: text => copy[text] ?? text })
</script>
</body></html>`
    write(path.join(out, 'help', slug + '.html'), html)
  }
}
