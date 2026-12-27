import { query as $, all as $$, pressed } from '#platform/dom.mjs'
import { feet, fields, defaults, groups } from '#animation/motion.mjs'
import { look, looks } from '#animation/expressions.mjs'
import { icon } from '../renderer.mjs'
import { select, button, range } from './widgets.mjs'
import { categories, categoryOf, visibleKeys } from './control-groups.mjs'

// Only static channel definitions enter this template. Motion names and
// imported values are assigned through textContent and form values.
function rowTemplate({ title, min, max, step, unit }, id) {
  const limits = `min="${min}" max="${max}" step="${step}"`
  return `<div class="fieldTop"><label for="num-${id}">${title}</label><button class="reset" title="复位此通道" aria-label="复位${title}">${icon('reset')}</button><input id="num-${id}" type="number" aria-label="${title}" ${limits}><small>${unit}</small><button class="diamond" aria-label="${title}打帧" title="添加或移除通道关键帧"></button></div><input aria-label="滑动${title}" type="range" ${limits}>`
}

// One selection belongs to the inspector. The graph, 3D handles and
// timeline query it directly and never maintain shadow copies.
export function mountControls({
  rig,
  editor,
  edit,
  begin,
  apply,
  finish,
  pause,
  drawKeys,
  refresh,
  changed
}) {
  let selected = 'body',
    current = 'body.depth'
  const listFields = () => visibleKeys(selected, rig.p)
  function update() {
    const p = rig.p,
      ik = feet.includes(selected)
    if (listFields().join() !== $('#fields').dataset.list) buildFields()
    if (ik) {
      const fk = p[selected + '.fk'],
        lock = p[selected + '.lock']
      pressed($('#modeIK'), !fk)
      pressed($('#modeFK'), fk)
      pressed($('#lock'), lock && !fk)
      $('#lock span').textContent = lock && !fk ? '已锁定' : '锁定此爪'
    }
    for (const row of $$('.field')) {
      const key = row.dataset.key,
        f = fields[key]
      const num = row.querySelector('input[type=number]'),
        v = p[key]
      if (num !== document.activeElement) num.value = +v.toFixed(f.step === 1 || f.step === 0.1 ? 2 : 3)
      range(row.querySelector('input[type=range]'), v)
      pressed(row.querySelector('.diamond'), editor.has(key))
      row.classList.toggle('current', key === current)
    }
    for (const b of $$('[data-pad]')) {
      const id = b.dataset.pad
      const locked = p[id + '.lock'] && !p[id + '.fk']
      pressed(b, locked)
      b.title = groups[id].label + ' · ' + (locked ? '点击释放' : '点击锁定')
      b.innerHTML = (locked ? icon('lock') : icon('pin')) + groups[id].label.slice(0, 2)
    }
    $('#allLock').textContent = feet.every(id => p[id + '.lock'] && !p[id + '.fk']) ? '全部释放' : '全部锁定'
    select('unit', String(p['tail.unit']))
    select('arc', String(p['tail.arc']))
    select('drape', String(p['tail.drape']))
  }
  function focusChannel(key) {
    current = key
    drawKeys()
    for (const el of $$('.field')) el.classList.toggle('current', el.dataset.key === key)
  }
  function buildFields() {
    const el = $('#fields'),
      list = listFields()
    el.replaceChildren()
    el.dataset.list = list.join()
    if (!list.includes(current)) {
      current = list[0]
      drawKeys()
    }
    for (const k of list) {
      const f = fields[k],
        r = document.createElement('div'),
        id = k.replace('.', '-')
      r.className = 'field'
      r.dataset.key = k
      r.innerHTML = rowTemplate(f, id)
      const input = r.querySelector('input[type=number]'),
        bar = r.querySelector('input[type=range]')
      r.onpointerdown = () => focusChannel(k)
      input.onfocus = () => {
        pause()
        focusChannel(k)
        input.select()
      }
      input.onchange = () => {
        const v = input.valueAsNumber
        if (Number.isFinite(v)) edit(() => editor.write({ [k]: v }))
        input.value = +rig.p[k].toFixed(4)
      }
      input.onkeydown = e => {
        if (e.key === 'Enter') input.blur()
        if (e.key === 'Escape') {
          input.value = +rig.p[k].toFixed(4)
          input.blur()
        }
      }
      r.querySelector('.reset').onclick = () => edit(() => editor.write({ [k]: defaults[k] }))
      r.querySelector('.diamond').onclick = () =>
        edit(() => {
          if (editor.has(k) && !Object.hasOwn(editor.pending, k)) editor.remove(k)
          else editor.write({ [k]: rig.p[k] }, true)
        })
      bar.onpointerdown = () => begin()
      bar.oninput = () => {
        if (!editor.initial) begin()
        focusChannel(k)
        apply({ [k]: bar.valueAsNumber })
      }
      bar.onchange =
        bar.onblur =
        bar.onpointercancel =
        bar.onpointerup =
          () => {
            if (editor.initial) finish()
          }
      el.append(r)
    }
  }
  function group(id) {
    selected = id
    const cat = categoryOf(id)
    select('category', cat)
    $('#groups').replaceChildren()
    const set = categories[cat]
    $('#groups').style.gridTemplateColumns = 'repeat(' + (set.length === 4 ? 2 : 3) + ',1fr)'
    for (const k of set) $('#groups').append(button(groups[k].label, 'group', k, () => group(k)))
    select('group', id)
    $('#group').textContent = groups[id].label
    $('#ik').hidden = !feet.includes(id)
    $('#tailPanel').hidden = cat !== '尾巴'
    $('#expressionPanel').hidden = cat !== '表情'
    current = listFields()[0]
    buildFields()
    drawKeys()
    refresh()
    $('.inspector').scrollTop = 0
    changed()
  }
  for (const [cat, ids] of Object.entries(categories))
    $('#categories').append(button(cat, 'category', cat, () => group(ids[0])))
  for (const name of Object.keys(looks))
    $('#looks').append(
      button(name, 'look', name, () =>
        edit(() =>
          editor.write({
            ...look(name),
            'eyes.independent': rig.p['eyes.independent'],
            'mouth.follow': rig.p['mouth.follow']
          })
        )
      )
    )
  const lock = id =>
    edit(() => editor.match(rig, id, 'lock', rig.p[id + '.lock'] && !rig.p[id + '.fk'] ? 0 : 1))
  for (const id of feet) $('#pads').append(button('', 'pad', id, () => lock(id)))
  $('#lock').onclick = () => lock(selected)
  $('#modeIK').onclick = () => {
    if (rig.p[selected + '.fk']) edit(() => editor.match(rig, selected, 'fk', 0))
  }
  $('#modeFK').onclick = () => {
    if (!rig.p[selected + '.fk']) edit(() => editor.match(rig, selected, 'fk', 1))
  }
  $('#allLock').onclick = () =>
    edit(() => {
      const value = feet.every(id => rig.p[id + '.lock'] && !rig.p[id + '.fk']) ? 0 : 1
      for (const id of feet) editor.match(rig, id, 'lock', value)
    })
  $('#resetGroup').onclick = () =>
    edit(() => editor.write(Object.fromEntries(groups[selected].keys.map(k => [k, defaults[k]]))))

  return {
    update,
    group,
    focusChannel,
    get selected() {
      return selected
    },
    get current() {
      return current
    }
  }
}
