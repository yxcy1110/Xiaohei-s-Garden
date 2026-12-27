import { writeText, t as uiText } from '#game/i18n/text.mjs'
import { sample } from '#animation/motion.mjs'
import { sections, checkMotion } from '#game/movement/library.mjs'
import { locales } from '#game/world/terrain/terrain.mjs'

// Swim clips need enough water for the full preview. A land clip may be requested from the pool.
export function audition(driver, id, go) {
  const place = id === '游泳' ? 'pool' : driver.id === '游泳' ? 'lawn' : null
  if (place) {
    const index = locales.findIndex(site => site.id === place)
    if (index < 0) throw Error('找不到试演地点 ' + place)
    go(index)
  }
  return driver.preview(id)
}
const $ = id => document.getElementById(id)
export function moves(w, notify, close) {
  const d = w.kit.d,
    base = { ...d.lib }
  let selected = '跳跃',
    revision = 0
  const markup = () => {
    const options = sections
      .map(
        ([title, items]) =>
          '<optgroup label="' +
          title +
          '">' +
          items
            .map(
              id =>
                '<option value="' +
                id +
                '" ' +
                (id === selected ? 'selected' : '') +
                '>' +
                id +
                (d.lib[id] !== base[id] ? ' · 已修改' : '') +
                '</option>'
            )
            .join('') +
          '</optgroup>'
      )
      .join('')
    return (
      '<label for="slot" class="slotLabel">选择要试的动作</label><select id="slot">' +
      options +
      '</select>' +
      '<div class="filecard"><img alt="" id="filePic" draggable="false"><div><b id="fileTitle"></b><small id="fileInfo"></small></div></div>' +
      '<input type="file" id="takeFile" hidden accept=".json,application/json">' +
      '<div class="actions"><button class="primary" id="audition">试演</button><button class="plain" id="restoreMove">恢复原版</button></div>' +
      '<div class="actions"><button class="plain" id="saveMove">导出 JSON</button><button class="secondary" id="loadMove">载入修改</button></div>' +
      '<p role="status" id="takeStatus"></p><hr><p>将导出的文件在「参考动作室」里打开，改好姿势或表情后保存，再回这里载入。</p>' +
      '<p>保留动作时长和首尾位移、朝向。活动场使用当前的镜头、物理和抓取操作。替换仅在本页有效，刷新就会恢复。</p>' +
      '<div class="actions"><button class="plain" data-panel="actions">返回动作</button></div>'
    )
  }
  function attach(portraits) {
    const status = $('takeStatus'),
      slot = $('slot'),
      file = $('takeFile')
    const show = (msg = '', error = false) => {
      const m = d.lib[selected],
        custom = m !== base[selected]
      $('filePic').src = portraits[selected]
      writeText($('fileTitle'), m.name || selected)
      writeText($('fileInfo'), '第 0 – ' + m.end + ' 帧 · 24 fps · ' + (custom ? '本次修改' : '内置动作'))
      $('restoreMove').disabled = !custom || !!w.tape.mode
      writeText(slot.selectedOptions[0], selected + (custom ? ' · 已修改' : ''))
      writeText(status, w.tape.mode ? '请先结束操作记录，再替换或导出动作。' : msg)
      status.classList.toggle('wrong', error)
    }
    const replace = (id, m) => {
      d.lib[id] = m
      if (id === '站立') d.base = sample(m, 0)
      if (id === '慢走' || id === '行走' || id === '疾跑') d.strides[id] = sample(m, m.end)['travel.forward']
      if (d.id === id && d.lastBody) {
        d.from = d.lastBody
        d.mixTime = 0
        d.duration = 0.18
      }
    }
    slot.onchange = () => {
      revision++
      selected = slot.value
      show()
    }
    if (w.tape.mode) {
      $('loadMove').disabled = $('restoreMove').disabled = $('saveMove').disabled = true
      $('audition').disabled = w.tape.playing
    }
    $('audition').onclick = () => {
      w.tape.takeOver()
      close()
      audition(d, selected, w.ui.go)
      notify('试演 · ' + selected, 1220)
    }
    $('restoreMove').onclick = () => {
      revision++
      replace(selected, base[selected])
      show('已恢复「' + selected + '」原版。')
    }
    $('saveMove').onclick = () => {
      const blob = new Blob([JSON.stringify({ ...d.lib[selected], fieldSlot: selected }, null, 2) + '\n'], {
        type: 'application/json;charset=utf-8'
      })
      const link = document.createElement('a'),
        url = URL.createObjectURL(blob)
      link.href = url
      link.download = uiText('活动场 · ' + selected + '.json')
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 6500)
      show('已导出「' + selected + '」，可以在动作室里改帧。')
    }
    $('loadMove').onclick = () => file.click()
    file.onchange = async () => {
      const f = file.files[0]
      file.value = ''
      if (!f) return
      const ticket = ++revision,
        id = selected
      try {
        if (f.size > 8 * 1024 * 1024) throw Error('请选择单个动作的 JSON 文件')
        const data = JSON.parse((await f.text()).replace(/^\ufeff/, ''))
        if (ticket !== revision || !slot.isConnected || w.tape.mode) return
        const clip = checkMotion(base, id, data)
        replace(id, clip)
        show('已载入。点「试演」或直接在场景中使用。')
      } catch (e) {
        if (ticket === revision && slot.isConnected)
          show(
            e instanceof SyntaxError
              ? '无法读取，请选用动作室导出的 JSON。'
              : String(e.message).slice(0, 104),
            true
          )
      }
    }
    show()
  }
  return { markup, attach }
}
