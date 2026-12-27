// Offline HTML targets share a single module resolver, template pass and
// asset catalog. The build never writes back to source assets or tests.
import fs from 'node:fs'
import { garden, gardenTitle } from '#game/i18n/garden.mjs'
import path from 'node:path'
import { manuals } from './build/manuals.mjs'
import { compiler } from './build/modules.mjs'
import { bookmarks, solverSignature } from './build/bookmarks.mjs'
import { gameContent, studioLibrary, comparisonPhotos, base64, literal } from './build/content.mjs'
import { gamePages, launchTokens, ownLauncher, shelfContent } from './build/home.mjs'
import { plainGround } from './build/navigation.mjs'
import { routeAtlas } from './build/atlas.mjs'
import {
  isMain,
  read,
  model,
  asset,
  files,
  output,
  page,
  report,
  relative,
  resolve,
  sha256,
  shelf,
  write,
  writeJson
} from '#tools/lib/paths.mjs'

export const targets = {
  stand: [],
  studio: ['playback/target-job', 'playback/restore-job'],
  game: ['character/pose-job', 'audio/render-job']
}
export function template(source, tokens) {
  return source.replace(/@@([^@\n]+?)@@/gu, (_, id) => {
    if (!Object.hasOwn(tokens, id) || typeof tokens[id] !== 'string') throw Error('缺少模板字段 ' + id)
    return tokens[id]
  })
}
export function compilePage(name, compile = compiler()) {
  if (!Object.hasOwn(targets, name)) throw Error('无效的页面 ' + name)
  const locate = leaf => 'apps/' + name + '/' + leaf + '.mjs'
  return compile(locate('main'), targets[name].map(locate))
}
const launcher = read('apps/home/launch.html')
// Everything around the garden itself: the showcase, the manuals and a second
// launcher at the door, which is the root of the repository for dist/.
function surroundings(out, door) {
  write(path.join(out, shelf), template(read('apps/home/index.html'), shelfContent(out)))
  manuals(out)
  if (!door) return
  const file = path.join(door, files.home)
  // Replace an earlier launcher of ours, never a page somebody put there.
  if (fs.existsSync(file) && !ownLauncher(fs.readFileSync(file, 'utf8'))) return
  const base = path.relative(door, out).split(path.sep).join('/') + '/'
  fs.writeFileSync(file, template(launcher, launchTokens(base)))
}
function prepare(name, compile, out, cold) {
  if (name === 'home') return { source: launcher, tokens: launchTokens(), modules: [] }
  const { imports, plans, graph } = compilePage(name, compile)
  const glb = base64(model),
    ao = base64(asset('kitten', 'occlusion.bin'))
  const tokens = {
    brand: gardenTitle,
    modules: literal({ imports }),
    workers: literal(plans),
    model: glb,
    glb,
    ao,
    shadow: ao,
    license: read('LICENSE') + '\n' + read('vendor/three/THREE-LICENSE')
  }
  const modules = [...graph.values()].map(m => m.file).sort()
  if (name === 'game') {
    Object.assign(tokens, gameContent(), {
      lang: 'zh-Hans',
      title: gardenTitle,
      loading: '正在唤醒小猫…',
      plainGround: literal(plainGround()),
      routeAtlas: literal(routeAtlas()),
      css: ['style.css', 'roam.css', 'i18n/english.css'].map(name => read('apps/game/' + name)).join('\n'),
      pages: literal(gamePages)
    })
    return { source: read('apps/game/index.html'), tokens, modules }
  }
  if (name !== 'studio') return { tokens, modules }
  const library = studioLibrary(),
    signature = solverSignature(graph)
  const saved = cold ? {} : bookmarks(library, signature)
  Object.assign(tokens, {
    pairData: literal(comparisonPhotos()),
    pairUI: read('apps/studio/reference/compare.html'),
    bookmarks: literal(saved),
    library: literal(library),
    clip: literal(library.find(row => row.id === '乙-白底扑跃96帧').clip),
    css: read('apps/studio/studio.css') + '\n' + read('apps/studio/reference/compare.css')
  })
  const count = Object.values(saved).reduce((n, row) => n + Object.keys(row).length, 0)
  return { tokens, modules, signature, count }
}
export function build({
  only = Object.keys(files),
  out = output,
  door = out === resolve('dist') ? resolve() : null,
  cold = false,
  manifest = report('build.json')
} = {}) {
  const names = new Set(only),
    compile = compiler(),
    summary = {}
  // Compile the garden and bake its two navigation tables once for both languages.
  if (names.has('game')) names.add('englishGame')
  let gamePage
  for (const name of names) {
    const { source, tokens, modules, count, signature } =
      name === 'game' || name === 'englishGame'
        ? (gamePage ??= prepare('game', compile, out, cold))
        : prepare(name, compile, out, cold)
    const localized =
      name === 'englishGame'
        ? {
            ...tokens,
            lang: 'en',
            title: garden[gardenTitle],
            loading: 'Waking the kitten…'
          }
        : tokens
    const html = template(source ?? read('apps/' + name + '/index.html'), localized)
    const file = page(name, out)
    write(file, html)
    if (name === 'home') surroundings(out, door)
    const bytes = Buffer.byteLength(html)
    summary[name] = { file: relative(file), bytes, sha256: sha256(html), modules, count, signature }
    console.log(
      files[name],
      (bytes / 1048576).toFixed(2) + ' MiB',
      modules.length ? '模块 ' + modules.length : '',
      count == null ? '' : '物理定位 ' + count
    )
  }
  if (manifest) writeJson(manifest, summary)
  return summary
}
if (isMain(import.meta.url)) {
  const args = process.argv.slice(2),
    only = args.filter(x => x !== '--cold')
  build({ only: only.length ? only : undefined, cold: args.includes('--cold') })
}
