import { localize, writeText } from '#game/i18n/text.mjs'
import { byId as $ } from '#platform/dom.mjs'
import { daily, games, tricks, feeling } from '#game/life/needs.mjs'
import { icon } from './icons.mjs'
import { phrases } from './phrases.mjs'
import { advice, refusal, poseAfterReply } from './hints.mjs'
const options = [
  ['hunger', '饱腹', true],
  ['thirst', '水分', true],
  ['energy', '体力'],
  ['play', '玩心']
]
const names = {
  玩伴: '找伙伴',
  追蝶: '追蝴蝶',
  小憩: '打个盹',
  喝水: '去喝水',
  进食: '吃点心',
  散步: '散散步',
  衔回: '衔球回来',
  引金: '铜钱起舞',
  穿梭: '空间穿梭',
  传球: '传接球',
  逗猫: '逗猫棒'
}
const art = {
  玩伴: 'friend',
  追蝶: 'fly',
  小憩: 'moon',
  喝水: 'drop',
  进食: 'meal',
  散步: 'paw',
  衔回: 'fetch',
  引金: 'coin',
  穿梭: 'gate',
  传球: 'ball',
  逗猫: 'feather'
}
function row(group) {
  return `<div class="playChoices">${group.map(id => `<button data-life="${id}" aria-pressed="false">${icon(art[id])}${names[id]}</button>`).join('')}</div>`
}
function label(q) {
  const a = q.task
  if (!a)
    return q.seconds < q.until
      ? q.message
      : q.mode === '逗猫'
        ? '拖动空地引逗，松开扑抓'
        : q.mode
          ? '点空地再玩一次'
          : ''
  // On the way to a place, or busy with something it has found.
  if (a.note) return a.note
  if (a.stage === '逗引') return q.lead?.held ? '松开让小猫扑上去' : '盯准羽毛…'
  if (a.relocating) return '先去旁边找块空地'
  if (a.cover && a.stage === '靠近') return '找个干燥的屋檐歇脚'
  if (a.id === '衔回' && a.returning) return '叼着球回来了'
  if (a.id === '进食' && a.stage === '靠近') return '去院子找食碗'
  if (a.id === '喝水' && a.stage === '靠近') return '去河边喝水'
  if (a.id === '追蝶' && a.stage === '追逐') return '正追着蝴蝶跑'
  if (a.id === '玩伴' && a.stage === '招手') return '等小伙伴靠近'
  if (a.id === '逗猫' && a.stage === '盯住') return '看，羽毛！'
  return names[a.id] || a.id
}
// While the kitten is on its own, its name tag says what it is up to.
const poses = {
  入睡: '困了，躺下来',
  熟睡: '睡着了',
  梦中翻身: '翻了个身',
  睡醒: '刚睡醒',
  坐姿: '坐着歇歇',
  趴下: '趴着看风景',
  游泳: '在溪里划水',
  跳跃: '蹦了一下'
}
export function doing(q, st) {
  return label(q) || poses[st.id] || (st.speed > 0.2 ? '到处走走' : '四处看看')
}
const faces = {
  困了: '犯困',
  口渴: '喝水',
  肚子饿: '进食',
  闷闷的: '委屈',
  好奇: '好奇',
  开心: '开心',
  安心: '自然'
}
// Games start from something the player holds out. Everything else tells the
// kitten what to do and has to wait until the player leads.
const playful = [...games, '停下', '落点']
export function activities(w, close, portraits) {
  const { hints } = w,
    { life } = w.env
  let last = '',
    caption = '',
    tag = '',
    dismissed = null,
    latest = -1,
    time = -1
  const mood = () => `<section class="petMood">
 <div><span id="petFeeling"></span><small id="petMode"></small></div>
 <div class="needs">${options.map(([id, title]) => `<label>${title}<meter id="pet-${id}" min="0" max="1" value=".5"></meter></label>`).join('')}</div>
 <p id="petStatus"></p></section>`
  function lately(force) {
    // A bite counts before the meal is over, without changing q.last.
    // Check the clocks only while the list is on screen.
    const { recent } = life.q
    let at = -1
    for (const id in recent) at = Math.max(at, recent[id])
    if (!force && latest === at) return
    latest = at
    const slot = $('petRecent')
    const past = Object.keys(recent)
      .filter(id => names[id])
      .sort((a, b) => recent[b] - recent[a])
      .slice(0, 3)
    const order = past.join('|')
    if (order === (slot.dataset.order || '')) return
    slot.dataset.order = order
    slot.innerHTML = past.length
      ? `<h3>刚才</h3><ol class="lately">${past.map(id => `<li>${icon(art[id])}${names[id]}</li>`).join('')}</ol>`
      : ''
    localize(slot)
  }
  // With the hints off the panel leaves the kitten's mind to the player.
  const guess =
    () => `<p class="playHelp">它在做什么、想要什么，看动作和表情猜一猜。想逗它，从玩具篮里挑一样。</p>
 <div class="actions"><button class="plain" data-panel="settings">在设置里打开行为提示</button></div>`
  const alone = () => `${mood()}<div id="petRecent"></div>
 <p class="playHelp">它饿了会自己回院子找食碗，渴了去溪边，困了就找地方打盹。想逗它，从玩具篮里挑一样。</p>`
  const orders = () => `${hints.on ? mood() : '<section class="petMood"><p id="petStatus"></p></section>'}
 <h3>日常</h3>${row(daily)}
 <h3>一起玩</h3>${row(games)}
 <h3>小把戏</h3>${row(tricks)}
 <p class="playHelp">点附近空地换目标。用逗猫棒时按住地面拖动，松手扑抓，右键转视角。移动或按 Esc 收起。</p>
 <div class="actions"><button class="plain" data-life="停下">停下并收起玩具</button></div>`
  const markup = () => (!w.control.auto ? orders() : hints.on ? alone() : guess())
  function nametag(text, feels) {
    if (text + feels === tag) return
    tag = text + feels
    phrases($('doing'), text)
    writeText($('tagMood'), feels)
    const src = portraits[faces[feels]] || portraits.自然
    if ($('tagFace').src !== src) $('tagFace').src = src
  }
  // A pose can start without a new life task. Retire the previous answer on
  // the page only, leaving the message and its clock intact for the tape.
  function dismiss() {
    const { q } = life
    if (refusal(q)) dismissed = { message: q.message, until: q.until }
  }
  function refresh(open, force = false) {
    const q = life.q,
      { auto } = w.control,
      told = hints.on
    const reason = !auto && !q.auto && refusal(q)
    if (dismissed && (q.until !== dismissed.until || reason !== dismissed.message)) dismissed = null
    if (reason && w.tape.playing) {
      if (!poseAfterReply(q, w.tape)) dismissed = null
      else if (!dismissed) dismiss()
    }
    const feels = told ? feeling(q.needs) : '',
      text = dismissed ? '' : !told ? advice(q) : auto ? doing(q, w.kit.st) : label(q)
    // Switched off, the tag is emptied as well as hidden.
    if (auto || !told) nametag(told ? text : '', feels)
    if (open && auto && told) lately(force)
    const key = [auto, told, q.task?.id, q.mode, feels, text, open].join('|')
    if (force || key !== last) {
      last = key
      writeText($('petTag'), q.mode || '互动')
      writeText($('petState'), feels)
      $('petStop').hidden = !q.task && !q.mode
      $('petMessage').toggleAttribute('data-refusal', !!reason && text === reason)
      if (text !== caption) {
        $('petMessage').hidden = !text
        caption = text
        writeText($('petMessage'), text)
      }
      if (open) {
        if (told) {
          writeText($('petMode'), w.control.mode)
          writeText($('petFeeling'), '心情 · ' + feels)
        }
        if (told || !auto) writeText($('petStatus'), text || '选一件事，小猫马上去做。')
        // A take can show a kitten that chose for itself.
        const now = (told || !q.task?.chosen ? q.task?.id : '') || q.mode
        for (const btn of document.querySelectorAll('.playChoices button'))
          btn.setAttribute('aria-pressed', String(btn.dataset.life === now))
      }
    }
    if (open && told && (force || Math.abs(time - q.seconds) > 0.12)) {
      time = q.seconds
      for (const [id, , invert] of options) {
        const meter = $('pet-' + id)
        meter.value = invert ? 1 - q.needs[id] : q.needs[id]
        meter.title = Math.round(meter.value * 100) + '%'
      }
    }
  }
  // Who leads is a setting of its own and can't be reached from here.
  function send(name, target = null) {
    if (name === '自主' || name === '手动') return false
    // A hidden stop button may still receive a click. While watching, only
    // a game started by the player can be put away.
    if (name === '停下' && w.control.auto && !life.q.mode) return false
    if (!playful.includes(name) && !w.control.leads()) return false
    w.tape.takeOver()
    close()
    dismissed = null
    life.command(name, w.kit, target)
    refresh(w.ui.opened === 'life', true)
    return true
  }
  function aim(p) {
    return !!life.q.mode && send('落点', p)
  }
  return { markup, refresh, send, aim, dismiss, doing: () => doing(life.q, w.kit.st) }
}
