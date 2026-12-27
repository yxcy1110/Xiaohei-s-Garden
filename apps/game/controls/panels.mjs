import { localize, writeText, writeAttr, t as uiText, toggleLanguage } from '#game/i18n/text.mjs'
import { companions, changeBuddy } from '#game/world/fauna/buddy.mjs'
import { qualityPanel } from './quality-controls.mjs'
import { physicsSwitch } from './physics-switch.mjs'
import { settingsPanel, backdrops } from './settings-panel.mjs'
import { recordPanel } from './record-panel.mjs'
import { guide } from './guide.mjs'
import { Basket } from './basket.mjs'
import { activities } from './life-controls.mjs'
import { climatePanel } from './climate-controls.mjs'
import { icon, decorate } from './icons.mjs'
import { transport } from '#game/replay/transport.mjs'
import { moves } from './motion-files.mjs'
import { Atlas } from './map.mjs'
import { moods, moodKeys } from '#game/character/mood.mjs'
import { locales } from '#game/world/terrain/terrain.mjs'
import { fields } from '#animation/motion.mjs'
import { wrap } from '#core/math.mjs'
const $ = id => document.getElementById(id)
const portraits = JSON.parse($('portraits').textContent)
const picture = id =>
  '<img alt="" draggable="false"' + (portraits[id] ? ' src="' + portraits[id] + '"' : '') + '>'
const quick = [
  ['跳跃', '跳跃', '空格'],
  ['扑地', '飞扑', 'F'],
  ['左翻滚', '翻滚', 'R'],
  ['坐下', '坐下', 'C'],
  ['伏地', '趴下', 'X'],
  ['入睡', '睡觉', 'Z']
]
const names = {
  life: '和小猫一起玩',
  tape: '操作记录',
  files: '动作文件',
  face: '表情',
  actions: '动作',
  map: '溪院地图',
  weather: '天色与画风',
  settings: '设置',
  help: '怎么玩'
}
// These never tell the kitten what to do and open whoever leads.
const common = new Set(['life', 'weather', 'settings', 'help'])
const group = {
  坐姿: '坐下',
  起身: '坐下',
  趴下: '伏地',
  撑起: '伏地',
  熟睡: '入睡',
  睡醒: '入睡',
  右翻滚: '左翻滚',
  扑后起身: '扑地'
}
const sliders = {
  'gaze.x': '左右看',
  'gaze.y': '上下看',
  'gaze.size': '瞳孔',
  'eyes.blink': '闭眼',
  'mouth.open': '张嘴',
  'mouth.lift': '嘴部高度'
}
const changeName = {
  伏地: '趴下',
  左翻滚: '向左滚',
  右翻滚: '向右滚',
  轻推: '伸爪',
  入睡: '睡觉',
  左转: '左转',
  右转: '右转',
  回身: '向左回身',
  右回身: '向右回身',
  站立: '站好'
}
const tip = {
  跳跃: '蓄力，再起跳',
  扑地: '前扑 · 弹起 · 收爪',
  左翻滚: '向左滚一圈',
  右翻滚: '向右滚一圈',
  梦中翻身: '睡着后翻个身',
  睡醒伸腰: '睡醒，伸个懒腰',
  探爪: '面前有纸团或小球时，会凑近真的碰一碰',
  踩奶: '两只前爪轮流轻轻踩'
}
function choices(ids, attribute = 'action', on = '') {
  return (
    '<div class="grid ' +
    (attribute === 'face' ? 'moods' : '') +
    '">' +
    ids
      .map(
        id =>
          '<button data-' +
          attribute +
          '="' +
          id +
          '" class="choice ' +
          (id === on ? 'on' : '') +
          '">' +
          picture(id) +
          '<span>' +
          (changeName[id] || id) +
          '</span></button>'
      )
      .join('') +
    '</div>'
  )
}
const toggle = (id, title, on) =>
  '<label class="formrow">' +
  title +
  '<input type="checkbox" id="' +
  id +
  '" ' +
  (on ? 'checked' : '') +
  '></label>'
const slider = (key, name, min, max, value, step = 1) =>
  '<label class="formrow"><span>' +
  name +
  '</span><input type="range" data-key="' +
  key +
  '" min="' +
  min +
  '" max="' +
  max +
  '" value="' +
  value +
  '" step="' +
  step +
  '"><output>' +
  value +
  '</output></label>'
export function ui(w) {
  const { kit, rig, control, hints } = w,
    { d, s } = kit
  // Later features hang their own section in here, such as sound.
  const mounts = new Map()
  const climate = climatePanel(w, picture, slider)
  const graphics = qualityPanel(w, slider, toggle)
  const atlas = new Atlas(w),
    panel = $('panel'),
    sheet = $('sheet'),
    m = d.mood
  let opened = '',
    opener = null,
    banner = 0,
    lastArea = -1,
    lastAction = '',
    lastState = '',
    lastMap = -1
  decorate()
  $('quick').innerHTML =
    quick
      .map(
        ([id, name, key]) =>
          '<button class="tile" data-action="' +
          id +
          '" title="' +
          (tip[id] || name) +
          ' · ' +
          key +
          '">' +
          picture(id) +
          '<b>' +
          name +
          '</b><kbd>' +
          key +
          '</kbd></button>'
      )
      .join('') +
    '<button class="tile" id="more" data-panel="actions" title="全部动作"><span class="tileIcon">' +
    icon('dots') +
    '</span><b>更多</b></button>'
  localize($('quick'))
  $('brand').src = portraits.名片
  $('mood').src = portraits.自然
  const say = (text, ms = 1800) => {
    const b = $('banner')
    clearTimeout(banner)
    writeText(b, text)
    b.classList.toggle('show', !!text)
    if (text) banner = setTimeout(() => b.classList.remove('show'), ms)
  }
  // Remarks on what the picture shows a moment later anyway.
  let remark = ''
  const narrate = (text, ms) => {
    if (hints.on) say((remark = text), ms)
  }
  // Point at the way across without opening anything.
  function remind() {
    say('小猫在自己玩。想由你带路，到设置里换成「手动带路」', 3200)
    const el = $('tuneButton')
    el.classList.remove('nudge')
    void el.offsetWidth
    el.classList.add('nudge')
  }
  function close() {
    const inside = panel.contains(document.activeElement)
    opened = ''
    panel.hidden = true
    rig.framePanel(panel)
    document.querySelectorAll('[data-panel]').forEach(el => {
      el.classList.remove('on')
      el.setAttribute('aria-expanded', 'false')
    })
    // Hand the keyboard back to where it came from.
    if (inside && opener?.isConnected && opener.offsetParent) opener.focus({ preventScroll: true })
    opener = null
  }
  const play = activities(w, close, portraits)
  const desk = moves(w, say, close),
    transportUI = transport(w)
  const record = recordPanel(w)
  // Checks neither read nor write what a player chose. The hints know that.
  const physics = physicsSwitch(w, hints.keep)
  const settings = settingsPanel(w, { slider, toggle, graphics, physics, record, mounts })
  const basket = (w.basket = new Basket(w))
  function open(name, force = false) {
    if (w.photo) return
    // A take that has ended asks for its panel. That one belongs to the lead.
    if (name === 'tape' && force && control.auto) return record.done()
    if (!common.has(name) && !control.leads()) return
    const prev = opened,
      from = prev ? opener : document.activeElement
    close()
    if (!force && name === prev) return
    w.input?.releaseThumbs()
    opener = from
    opened = name
    panel.dataset.name = name
    writeText($('panelTitle'), name === 'life' && control.auto && hints.on ? '小猫近况' : names[name])
    for (const node of document.querySelectorAll('[data-panel="' + name + '"]')) {
      node.classList.add('on')
      node.setAttribute('aria-expanded', 'true')
    }
    let html = ''
    if (name === 'face') {
      html = choices(moodKeys, 'face', m.name) + '<h3>微调五官</h3>'
      for (const [k, label] of Object.entries(sliders)) {
        const f = fields[k],
          a = m.values[k] ?? moods[m.name]?.[k] ?? m.last[k]
        html += slider(k, label, f.min, f.max, Math.round(a))
      }
      html +=
        toggle('eyesFollow', '视线、眨眼与环境反应', m.auto) +
        '<div class="actions"><button class="plain" id="natural">恢复自然</button><button class="primary" id="blink">眨一下</button></div>'
    }
    if (name === 'actions') {
      html = choices([
        '跳跃',
        '扑地',
        '左翻滚',
        '右翻滚',
        '坐下',
        '伏地',
        '入睡',
        '站立',
        '轻推',
        '探爪',
        '踩奶',
        '伸腰',
        '甩头',
        '梦中翻身',
        '左转',
        '右转',
        '回身',
        '右回身',
        '睡醒伸腰'
      ])
      html +=
        '<h3>步态过渡</h3>' +
        choices(['起步', '停步', '起跑', '刹停']) +
        '<p>选择睡眠动作会先入睡。移动或点「站好」可以回到站姿。</p>'
    }
    if (name === 'files') html = desk.markup()
    if (name === 'tape') html = transportUI.show()
    if (name === 'actions')
      html +=
        '<div class="actions"><button class="plain" data-panel="files">动作文件 · 试演与替换</button></div>'
    if (name === 'map') {
      html =
        '<canvas width="800" height="726" class="chart" id="chart"></canvas><div class="destinations">' +
        locales
          .map((q, i) => {
            return (
              '<button data-go="' +
              i +
              '" class="' +
              (kit.st.area === i ? 'on' : '') +
              '"><b>' +
              (i + 1) +
              '</b>' +
              q.name +
              '</button>'
            )
          })
          .join('') +
        '</div><p>点编号即可前往。游到桥洞下可以穿过去，按空格加力划水。</p>'
    }
    if (name === 'settings') html = settings.markup()
    if (name === 'actions')
      html +=
        '<div class="actions"><button class="plain" data-panel="tape">操作记录 · 录制与回放</button></div>'
    if (name === 'life') html = play.markup()
    if (name === 'weather') html = climate.markup()
    if (name === 'help') html = guide(control.auto, hints.on)
    sheet.innerHTML = html
    localize(sheet)
    panel.hidden = false
    rig.framePanel(panel)
    // A hidden sheet has no scroll box. Reset after layout, except on a refresh.
    if (name !== prev) sheet.scrollTop = 0
    // The panel itself takes the focus, so Tab enters it and the keys that
    // lead the kitten keep working.
    panel.focus({ preventScroll: true })
    if (name === 'files') desk.attach(portraits)
    if (name === 'tape') transportUI.attach()
    if (name === 'life') play.refresh(true, true)
    if (name === 'weather') climate.refresh()
    if (name === 'settings') settings.attach(sheet)
    if (name === 'map') atlas.draw($('chart'), true)
  }
  const moodIcon = () => {
    $('mood').src = portraits[m.name]
  }
  function blink() {
    if (!control.leads()) return
    w.tape.takeOver()
    w.tape.note('blink')
    m.blink = 0.21
  }
  function face(name) {
    if (!Object.hasOwn(moods, name) || !control.leads()) return
    w.tape.takeOver()
    w.tape.note('face', name)
    m.set(name)
    moodIcon()
    if (opened === 'face') open('face', true)
    else say('表情 · ' + name, 980)
  }
  function buddy(mode) {
    const b = w.env.buddy
    mode ??= companions[(companions.indexOf(b.mode) + 1) % companions.length]
    if (!companions.includes(mode) || mode === b.mode) return
    w.tape.takeOver()
    changeBuddy(w.env.buddy, mode)
    w.tape.note('buddy', mode)
    refreshBuddy()
    say(
      mode === '独处'
        ? '小猫独处'
        : mode === '伴行'
          ? '嘿咻一起走，坐下后可以跳上头顶'
          : '嘿咻会找机会跳到头顶',
      1270
    )
  }
  function refreshBuddy() {
    if (opened === 'settings') settings.refresh(sheet)
  }
  function grip(press) {
    w.press = press
    $('hand').innerHTML =
      '<span>' + icon(press ? 'press' : 'lift') + '</span><b>' + (press ? '按压' : '提起') + '</b>'
    localize($('hand'))
    $('hand').setAttribute('aria-pressed', String(press))
  }
  function hand() {
    if (!control.leads()) return
    grip(!w.press)
    say(w.press ? '按住小猫，轻轻揉一揉' : '按住小猫往上拖，松手落地')
  }
  function pace(slow, fast) {
    if (!control.leads()) return
    gait(slow, fast)
    say(fast ? '疾跑' : slow ? '慢走' : '行走', 850)
  }
  function gait(slow, fast) {
    w.slow = slow
    w.fast = fast
    const name = fast ? '疾跑' : slow ? '慢走' : '行走'
    $('fast').setAttribute('aria-pressed', String(w.fast))
    writeText($('pace'), name)
    writeAttr($('fast'), 'aria-label', '当前' + name + '，切换步态')
  }
  function slow() {
    pace(!w.slow, false)
  }
  function fast() {
    pace(w.fast, !w.slow && !w.fast)
  }
  function front() {
    w.tape.orbit()
    w.finder.stop()
    rig.yaw = wrap(kit.st.yaw + ((kit.st.p['head.turn'] || 0) * Math.PI) / 180)
    rig.angle = 0.068
    rig.pan = 0
    rig.zoom = 7.75
    rig.hard = true
  }
  function overview() {
    w.tape.orbit()
    w.finder.toggle()
    refresh(true)
  }
  function backdrop(value) {
    if (!backdrops.includes(value)) return
    rig.halo = value
    document.getElementById('stage').classList.toggle('cutout', value === '透明')
    writeText($('backdrop'), '背景 · ' + value)
    for (const b of sheet.querySelectorAll('button[data-halo]'))
      b.setAttribute('aria-pressed', String(b.dataset.halo === value))
  }
  function photo(value = !w.photo) {
    close()
    say('')
    if (value) w.input?.releaseThumbs()
    w.photo = value
    $('photo').hidden = !w.photo
    $('hud').hidden = w.photo
    $('stats').hidden = w.photo || !w.stats
    if (!value) freeze(false)
  }
  function freeze(value = !w.freeze) {
    w.freeze = value
    $('freeze').innerHTML = icon(value ? 'play' : 'pause')
    writeAttr($('freeze'), 'title', value ? '继续' : '定格')
  }
  function save() {
    w.draw(0)
    w.renderer.domElement.toBlob(blob => {
      if (!blob) {
        say('浏览器未能导出画面')
        return
      }
      const a = document.createElement('a')
      const url = URL.createObjectURL(blob)
      a.href = url
      const title = [locales[kit.st.area].name, hints.on && kit.st.id, Date.now()]
      a.download = uiText(title.filter(Boolean).map(uiText).join(' · ') + '.png')
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 4500)
      say('照片已导出', 1200)
    }, 'image/png')
  }
  function go(i) {
    if (!control.leads()) return
    w.tape.takeOver()
    close()
    w.finder.stop()
    w.input?.clear()
    w.tape.note('go', i)
    kit.reset(i)
    const azimuth = [0, -0.56, 0.053, -0.115, 0.42, -0.364, 0, 0.492, -0.4][i] || 0
    rig.reset(i === 0 ? undefined : locales[i].yaw + Math.PI + azimuth)
    if (i) {
      rig.angle = i === 3 ? 0.426 : i === 2 ? 0.462 : i === 7 ? 0.21 : 0.325
      rig.zoom = i === 2 ? 10.45 : 9.4
    }
    if (i === 5) {
      rig.angle = 0.149
      rig.zoom = 24
      rig.pan = 0.56
    }
    if (i === 10) {
      rig.angle = 0.19
      rig.yaw = -1.536
      rig.zoom = 16.46
    }
    if (i === 8) {
      rig.angle = 0.175
      rig.yaw = d.a - 0.56
      rig.zoom = 8.5
    }
    say(locales[i].name, 1170)
    lastMap = -1
  }
  function act(id) {
    if (!control.leads()) return
    w.tape.takeOver()
    close()
    if (!d.request(id)) {
      if (d.id === '游泳') say('游到岸边后可以做这个动作', 1450)
      return
    }
    play.dismiss()
    if (d.id === '游泳' && id === '跳跃') {
      narrate('奋力划水', 740)
      return
    }
    if (d.pending === '站立' && kit.st.id !== '站立') narrate('起身', 740)
    else if (
      d.pending &&
      kit.st.id !== id &&
      !['站立', '慢走', '行走', '疾跑', '游泳', '坐姿', '趴下', '熟睡'].includes(kit.st.id)
    )
      say('接下来 · ' + (changeName[id] || id), 1000)
    else if (['梦中翻身', '睡醒伸腰'].includes(id)) narrate(tip[id])
  }
  // The lead's own controls and the basket share the lower edge while the
  // player leads. On its own, the kitten leaves that place to the basket.
  function shelf(open = !document.body.classList.contains('basket-open')) {
    if (open) w.input?.releaseThumbs()
    document.body.classList.toggle('basket-open', open)
    $('basketButton').setAttribute('aria-pressed', String(open))
    if (!open) basket.cancel()
  }
  // Stops the kitten and puts away whatever the player holds, game or gift.
  function stop() {
    const { game } = basket
    basket.cancel()
    if (!game) play.send('停下')
  }
  // Who leads and how much is told decide what is on the page at all. Hidden
  // means out of the tab order and out of reach of a screen reader as well.
  function furnish() {
    const { auto } = control
    for (const el of document.querySelectorAll('[data-lead],[data-roam],[data-hint]')) {
      const { lead, roam, hint } = el.dataset
      el.hidden = (lead != null && auto) || (roam != null && !auto) || (hint != null && !hints.on)
    }
  }
  function lead() {
    document.body.dataset.control = control.auto ? 'roam' : 'lead'
    furnish()
    if (!common.has(opened)) close()
    shelf(false)
    grip(false)
    gait(false, false)
    moodIcon()
    lastMap = -1
  }
  const operations = {
    close,
    hand,
    fast,
    basketButton: () => shelf(),
    trayButton: overview,
    trayPhoto: overview,
    backdrop: () => backdrop(backdrops[(backdrops.indexOf(rig.halo) + 1) % backdrops.length]),
    photoButton: () => photo(),
    exitPhoto: () => photo(false),
    freeze: () => freeze(),
    snap: save,
    faceCam: front,
    home: () => go(0),
    natural: () => face('自然'),
    blink
  }
  document.addEventListener('click', e => {
    const btn = e.target.closest('button')
    if (btn) {
      // Hidden controls still receive programmatic clicks.
      if (control.auto && btn.closest('[data-lead]')) return
      // Keys belong to the garden again after a click. Tab users keep theirs.
      if (e.detail > 0) btn.blur()
      const { panel: name, action, face: expression, go: index } = btn.dataset
      if (btn.hasAttribute('data-language-toggle')) toggleLanguage()
      else if (btn.dataset.halo) backdrop(btn.dataset.halo)
      else if (btn.dataset.life === '停下') stop()
      else if (btn.dataset.life) play.send(btn.dataset.life)
      else if (btn.dataset.buddy) buddy(btn.dataset.buddy)
      else if (name) open(name)
      else if (btn.dataset.budget) graphics.change('preset', btn.dataset.budget)
      else if (panel.dataset.name === 'weather' && sheet.contains(btn)) climate.choose(btn.dataset)
      else if (action) act(action)
      else if (expression) face(expression)
      else if (index !== undefined) go(+index)
      else operations[btn.id]?.()
    } else if (e.target.id === 'chart') {
      const i = atlas.select(e.target, e)
      if (i >= 0) go(i)
    }
  })
  sheet.addEventListener('input', e => {
    const el = e.target,
      k = el.dataset.key,
      on = el.checked
    if (k) {
      el.nextElementSibling.value = el.value
      if (opened === 'weather') {
        if (!climate.slide?.(k, +el.value)) climate.change({ [k]: +el.value / (k === 'power' ? 100 : 1) })
      } else if (graphics.change(k, +el.value)) return
      else if (!control.leads()) return
      else if (k === 'soft') {
        w.tape.takeOver()
        s.soft = +el.value / 100
        w.tape.note('soft', s.soft)
      } else if (k === 'rate') w.timeScale = +el.value / 100
      else {
        w.tape.takeOver()
        m.custom(k, +el.value)
        w.tape.note('slider', k, +el.value)
      }
    }
    if (el.id === 'eyesFollow') {
      if (!control.leads()) return
      w.tape.takeOver()
      w.tape.note('track', on)
      m.auto = on
    }
    if (el.id === 'hints') hints.set(on)
    if (el.id === 'track') w.follow = on
    if (el.id === 'fx') w.effects = on
    if (el.id === 'markers') {
      w.stats = on
      $('stats').hidden = !on
    }
    if (el.id === 'shade') graphics.change('shade', on)
  })
  const hot = [...$('quick').querySelectorAll('[data-action]')]
  function refresh(force = false) {
    w.tape.render()
    basket.refresh()
    play.refresh(opened === 'life', force)
    const full = rig.zoom >= 140
    if ($('trayButton').getAttribute('aria-pressed') !== String(full)) {
      for (const id of ['trayButton', 'trayPhoto']) {
        const el = $(id),
          text = full ? '回到小猫' : '盆景全貌'
        el.setAttribute('aria-pressed', String(full))
        writeAttr(el, 'aria-label', text)
        writeAttr(el, 'title', text + '  O')
      }
    }
    if (opened === 'weather') climate.refresh()
    if (opened === 'settings') refreshBuddy()
    const st = kit.st,
      sel = group[st.id] || st.id
    if (st.area !== lastArea) {
      writeText($('where'), locales[st.area].name)
      lastArea = st.area
    }
    const { season, preset } = w.env.air
    const sky = preset === '晴夏' ? { 春: '春晴', 夏: '晴夏', 秋: '秋晴', 冬: '冬晴' }[season] : preset
    const state = (hints.on ? (kit.s.body.carry ? '抱起' : st.id) + ' · ' : '') + sky
    if (state !== lastState) {
      writeText($('state'), state)
      lastState = state
    }
    if (sel !== lastAction) {
      for (const el of hot) {
        const id = el.dataset.action,
          yes = sel === id
        el.classList.toggle('on', yes)
        el.setAttribute('aria-pressed', String(yes))
        if (id === '跳跃') {
          const wet = sel === '游泳'
          writeAttr(el, 'title', wet ? '奋力划水 · 空格' : '蓄力，再起跳 · 空格')
          const src = portraits[wet ? '游泳' : '跳跃']
          if (src) el.querySelector('img').src = src
        }
        writeText(
          el.querySelector('b'),
          id === '跳跃' && sel === '游泳'
            ? '划水'
            : yes && ['坐下', '入睡', '伏地'].includes(sel)
              ? '起身'
              : quick.find(q => q[0] === id)[1]
        )
      }
      lastAction = sel
    }
    if (force || lastMap < 0 || st.time < lastMap || st.time - lastMap > 0.07) {
      lastMap = st.time
      if (!w.photo && !control.auto) atlas.draw($('radar'))
      if (opened === 'map') atlas.draw($('chart'), true)
    }
  }
  // At once, whatever is open and whatever the kitten is in the middle of.
  hints.watch(() => {
    furnish()
    basket.retell()
    if (!hints.on && remark && $('banner').textContent === uiText(remark)) say('')
    if (opened === 'life') open('life', true)
    refresh(true)
  })
  control.watch(lead)
  lead()
  refresh(true)
  return {
    play,
    remind,
    mount: (id, part) => {
      mounts.set(id, part)
      if (opened === 'settings') open('settings', true)
    },
    buddy,
    overview,
    backdrop,
    moodIcon,
    blink,
    slow,
    get opened() {
      return opened
    },
    refresh,
    open,
    close,
    say,
    photo,
    front,
    freeze,
    save,
    face,
    hand,
    act,
    go
  }
}
