import { writeText } from '#game/i18n/text.mjs'
import {
  skies,
  renderLooks,
  directionName,
  flow,
  ownSeason,
  seasonFor,
  seasons,
  times
} from '#game/world/systems/weather.mjs'
import { timeFor, waitsAtDusk } from '#game/world/systems/daypart.mjs'
const $ = id => document.getElementById(id)
const descriptions = ['清透日光', '暖色笔触', '色阶描边', '纸纹晕染', '暖光与叠彩']
const passing = {
  season: '夏、秋、冬、春依次变化，每季约两分钟',
  hour: '白天、黄昏、夜晚、清晨依次变化，一昼夜不到两分钟'
}
// What is outside now, and of a flow whether it moves on or waits.
const readout = (chosen, now, waits) => (chosen === flow ? flow + ' · ' + (waits ? '停在' : '') : '') + now
export function climatePanel(w, picture, slider) {
  const air = w.env.air
  const row = (title, names, key) =>
    '<div class="climateTitle"><b>' +
    title +
    '</b><small id="' +
    key +
    'Readout"></small></div><div class="backdrops seasons" role="group" aria-label="' +
    title +
    '">' +
    [flow, ...names]
      .map(
        name =>
          '<button class="plain" data-' +
          key +
          '="' +
          name +
          (name === flow ? '" title="' + passing[key] : '') +
          '" aria-pressed="false">' +
          (name === '随天气' ? '自动' : name) +
          '</button>'
      )
      .join('') +
    '</div>'
  function markup() {
    const opt = air.options
    let s = row('四季', seasons, 'season') + row('时段', times, 'hour')
    s += '<div class="climateTitle"><b>山谷天气</b><small id="weatherReadout"></small></div>'
    s +=
      '<div class="skyList">' +
      Object.keys(skies)
        .map(
          p =>
            '<button class="skyCard" data-sky="' +
            p +
            '" aria-pressed="false">' +
            picture(p) +
            '<span>' +
            (p === '晴夏' ? '晴日' : p) +
            '</span></button>'
        )
        .join('') +
      '<button class="skyCard skyAuto" data-sky="流转" title="约两分钟内从晴天到下雨，再到夕照" aria-pressed="false"><span>流转</span></button></div>'
    s +=
      '<div class="airPanel"><div class="vane" id="vane"><span>北</span><i></i><b>南</b></div><div>' +
      slider('power', '风力', 0, 220, Math.round(opt.power * 100), 1) +
      slider('direction', '吹向', 0, 359, Math.round((opt.direction + 360) % 360)) +
      '</div></div>'
    s +=
      '<div class="climateTitle"><b>画面风格</b></div><div class="lookList">' +
      [renderLooks.at(-1), ...renderLooks.slice(0, -1)]
        .map(
          p =>
            '<button class="lookCard" data-look="' +
            p +
            '" aria-pressed="false">' +
            picture('风格' + p) +
            '<span>' +
            p +
            '</span><small>' +
            descriptions[renderLooks.indexOf(p)] +
            '</small></button>'
        )
        .join('') +
      '</div>'
    return (
      s +
      '<p>三栏的「流转」各走各的：四季每季约两分钟，时段不到两分钟走完一昼夜，天气约两分钟从晴天到山雨、雾散和夕照。手选哪一栏，就只停住哪一栏，再点「流转」从那里接着走。初雪带来冬天，金秋带来秋天，手选夕照会等在黄昏。选着它们时，相应的流转先停住，换个天气就继续。「自动」让季节和时段跟着天气。天暗或下雨时，屋里和埠头会点灯。地图上方为北。</p>'
    )
  }
  function refresh() {
    const vane = $('vane')
    if (!vane) return
    const opt = air.options
    const current = opt.cycle ? '流转' : opt.preset
    const text =
      (opt.cycle ? '流转 · ' + (air.preset === '晴夏' ? '晴日' : air.preset) + '   ' : '') +
      directionName(opt.direction) +
      '向 · ' +
      Math.round(air.wind * 100) +
      '%'
    writeText($('weatherReadout'), text)
    // From the choice and the place in the year and day, so a stopped picture
    // names the new choice as well.
    const season = seasonFor(air.preset, opt.season, air.year),
      dusk = waitsAtDusk(opt),
      time = dusk ? '黄昏' : timeFor(air.preset, opt.time, air.hour)
    const key = [current, w.styleName, opt.direction, opt.power, opt.season, season, opt.time, time].join('/')
    if (vane.dataset.key === key) return
    vane.dataset.key = key
    writeText($('seasonReadout'), readout(opt.season, season + '季', ownSeason[air.preset]))
    writeText($('hourReadout'), readout(opt.time, time, dusk))
    for (const b of document.querySelectorAll('[data-season]'))
      b.setAttribute('aria-pressed', String(b.dataset.season === (opt.season || '随天气')))
    for (const b of document.querySelectorAll('[data-hour]'))
      b.setAttribute('aria-pressed', String(b.dataset.hour === (opt.time || '随天气')))
    vane.style.setProperty('--turn', opt.direction + 'deg')
    vane.style.opacity = opt.power === 0 ? 0.4 : 1
    for (const b of document.querySelectorAll('[data-sky]'))
      b.setAttribute('aria-pressed', String(b.dataset.sky === current))
    for (const b of document.querySelectorAll('[data-look]'))
      b.setAttribute('aria-pressed', String(b.dataset.look === w.styleName))
    for (const k of ['power', 'direction']) {
      const s = document.querySelector('input[data-key="' + k + '"]')
      const n = k === 'power' ? Math.round(opt.power * 100) : Math.round((opt.direction + 360) % 360)
      if (+s.value !== n) s.value = n
      s.nextElementSibling.value = n + (k === 'power' ? '%' : '°')
    }
  }
  function change(args) {
    w.tape.takeOver()
    if (air.change(args)) w.tape.note('weather', { ...air.options })
    refresh()
  }
  function choose({ sky, look, season, hour }) {
    // A sky that holds the season or the hour gives way to one that doesn't.
    if (hour) {
      if (waitsAtDusk({ ...air.options, time: hour })) change({ time: hour, preset: '晴夏' })
      else if (hour !== (air.options.time || '随天气')) change({ time: hour })
    }
    if (season) {
      const own = ownSeason[air.preset]
      const separate = own && season !== '随天气' && season !== own
      change(separate ? { season, preset: '晴夏', cycle: false } : { season })
    }
    if (look) {
      w.tape.takeOver()
      w.setStyle(look)
      w.tape.note('style', look)
      refresh()
    }
    if (sky) {
      const previous = air.options.season
      const season = previous === '随天气' || previous === flow ? previous : (ownSeason[sky] ?? previous)
      change(sky === flow ? { cycle: true, preset: '晴夏' } : { cycle: false, preset: sky, season })
    }
  }
  return { markup, refresh, change, choose }
}
