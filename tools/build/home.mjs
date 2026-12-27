import { gardenTitle } from '#game/i18n/garden.mjs'
import { FPS } from '#core/time.mjs'
import fs from 'node:fs'
import path from 'node:path'
import { asset, files, json, read, shelf } from '#tools/lib/paths.mjs'
import { shots } from '#studio/reference/chapters.mjs'
import { films } from '#tools/media/reel.mjs'
import { base64, literal, uri } from './content.mjs'
import { languageModule } from './manuals.mjs'
import { artPath } from '#tools/lib/artwork.mjs'

const gallery = [
  ['甲', 'a', '#fbecce', '梦醒与长跃', '小睡醒来，跟着蝴蝶跃起。扑空后，转着眼睛收回爪子。'],
  ['乙', 'b', '#dfeee4', '追逐与飞扑', '伸爪轻推，再一路追赶。腾空飞扑后，伏地回弹。'],
  ['丙', 'c', '#ece6f8', '小猫的一天', '坐起慢走，打个哈欠入睡。梦中翻身，睡醒后跃上圆台。']
]
const photo = id => uri(artPath('home', id))
const icon = name => '<svg><use href="#' + name + '"/></svg>'
const playIcon = '<svg class="play"><use href="#play"/></svg>'
const filmButton = (id, kind, text) =>
  '<button class="' + kind + '" data-film="' + id + '">' + playIcon + text + '</button>'

// First frame and name of each chapter, as the player on the page needs them.
const index = chapters => {
  let next = 0
  return chapters.map(({ id, count }) => {
    const start = next
    next += count
    return [start, id]
  })
}
const lasting = frames => {
  const s = Math.round(frames / FPS)
  return s < 100 ? s + ' 秒' : Math.floor(s / 60) + ' 分' + (s % 60 ? ' ' + (s % 60) + ' 秒' : '')
}
export function filmLibrary() {
  const film = (name, title, parts, more) => ({ path: 'media/' + name + '.mp4', title, parts, ...more })
  const list = {
    ...Object.fromEntries(
      films.map(f => [f.key, film(f.name, f.title, index(f.chapters), { garden: true })])
    ),
    落座: film('sitting', '丙 · 伏低到坐稳', [
      [0, '落地'],
      [4, '伏低'],
      [17, '收后爪'],
      [20, '起身'],
      [28, '坐稳'],
      [65, '转头'],
      [68, '星星眼']
    ])
  }
  for (const [id, hash, , title] of gallery)
    list[id] = film('motion-' + hash, id + ' · ' + title, shots['参考' + id + '.mp4'])
  return list
}
function stills() {
  const stats = json(asset('ui', 'home', 'comparison.json'))
  const data = {},
    pct = x => x.toFixed(1) + '%'
  for (const [t, name] of [
    [940, '伏低'],
    [954, '放松'],
    [956, '起身']
  ]) {
    const g = stats.find(row => row.frame === t).gainPct
    const line =
      '第 ' +
      t +
      ' 帧 · ' +
      (t === 956
        ? '前爪撑起时，胸口厚度基本不变，臀部仍多保留 ' + pct(g.haunch) + ' 的厚度。'
        : '胸口加厚 ' + pct(g.chest) + '，腰腹加厚 ' + pct(g.waist) + '，臀部加厚 ' + pct(g.haunch) + '。')
    data[t] = { line, before: photo(name + '前'), after: photo(name) }
  }
  return data
}
// The page people double-click only leads into the garden. `base` is the way
// from the launcher to the built pages. The mark tells a later build that the
// file is its own work.
const legacyMark = '<meta name="generator" content="小猫 · 溪畔小院入口">'
const mark = `<meta name="generator" content="${gardenTitle}入口">`
export const launchTokens = (base = '') => ({ ...files, shelf, base, mark, brand: gardenTitle })
// Up to 0.5 the root launcher was this one line, always the same.
const earlier =
  '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>打开小猫</title><meta http-equiv="refresh" content="0;url=dist/00 打开小猫.html"><a href="dist/00 打开小猫.html">打开小猫首页</a></html>'
export const ownLauncher = html => html === earlier || html.includes(mark) || html.includes(legacyMark)
// Pages reachable from the settings of the garden, as [title, file, note].
export const gamePages = [
  ['参考动作室', files.studio, '逐帧看动作，改姿势和表情'],
  ['站姿与软体测试', files.stand, '从各个角度看母模和按压'],
  ['作品与工具', shelf, '参考动作、影片和姿势对比'],
  ['小院手册', 'help/garden.html', '玩法、按键和动作文件'],
  ['动作室手册', 'help/studio.html', '关键帧和曲线']
]
export function shelfContent(out) {
  // A source checkout has no generated movies. In that case the cards go
  // directly to the editable 3D performances, with no broken local hrefs.
  const movies = Object.fromEntries(
    Object.entries(filmLibrary()).filter(([, q]) => fs.existsSync(path.join(out, q.path)))
  )
  const cards = gallery
    .map(([id, hash, tint, title, description]) => {
      const video = !!movies[id],
        link = files.studio + '#' + hash
      const button = video ? 'button' : 'a'
      const target = video ? 'data-film="' + id + '"' : 'href="' + link + '"'
      return (
        '<article class="tile"><' +
        button +
        ' class="still" ' +
        target +
        ' style="--tint:' +
        tint +
        '" aria-label="打开' +
        id +
        ' · ' +
        title +
        '">' +
        '<img src="' +
        photo(id) +
        '" alt=""><span class="flag">' +
        id +
        '</span><span class="round">' +
        (video ? playIcon : icon('go')) +
        '</span></' +
        button +
        '>' +
        '<div class="caption"><h3>' +
        title +
        '<small>' +
        (id === '丙' ? '45' : '30') +
        ' 秒</small></h3><p>' +
        description +
        '</p><div class="choices"><a class="inline" href="' +
        link +
        '">打开动作室 ' +
        icon('go') +
        '</a>' +
        '<a class="inline" href="' +
        files.studio +
        '#compare-' +
        hash.toUpperCase() +
        '">同帧对照</a></div></div></article>'
      )
    })
    .join('\n')
  return {
    ...files,
    brand: gardenTitle,
    cards,
    小岛: photo('小岛'),
    名片: uri(artPath('portraits', '名片')),
    media: literal({ movies, stills: stills() }),
    trailer:
      films
        .filter(f => movies[f.key])
        .map(f => filmButton(f.key, 'pill', f.label + '<small>' + lasting(f.count) + '</small>'))
        .join('\n    ') || '<button class="pill" data-guide>怎么玩</button>',
    seat: movies.落座 ? filmButton('落座', 'inline', '看侧视') : '',
    css: read('apps/home/style.css'),
    client: `import { mountLanguage } from "${languageModule()}"
import { translate } from "data:text/javascript;base64,${base64('apps/home/english.mjs')}"
${read('apps/home/client.mjs')}
mountLanguage({translate})`
  }
}
