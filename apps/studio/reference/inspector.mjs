import { referenceId } from './files.mjs'
import { query as $, all as $$ } from '#platform/dom.mjs'
const segments = {
  '参考甲.mp4': [
    [
      [383, '弹耳', 42, 8, 'earL.flop'],
      [491, '甩尾', 121, 15, 'tail1.up'],
      [552, '收爪', 38, 6, 'action.loaf']
    ],
    [
      [321, '收腕', 63, 8, 'FL.swing'],
      [336, '扑空', 43, 4, 'stride.open'],
      [358, '翻眼', 38, 4, 'eyes.blank']
    ],
    [
      [254, '落爪', 66, 8, 'stride.grip'],
      [260, '收腿', 64, 9, 'stride.rear'],
      [267, '前伸', 72, 8, 'stride.arms']
    ],
    [
      [194, '眯眼', 35, 6, 'eyes.lid'],
      [222, '展身', 65, 7, 'stride.arms'],
      [242, '收腿', 74, 7, 'action.loaf']
    ],
    [
      [0, '坐姿', 24, 8, 'action.nest'],
      [51, '闭眼', 6, 9, 'eyes.gap'],
      [146, '抬头', 43, 6, 'head.nod']
    ]
  ],
  '参考乙.mp4': [
    [
      [526, '惊醒', 39, 7, 'eyes.blink'],
      [641, '仰视', 26, 5, 'eyes.lid'],
      [702, '瞳孔', 32, 8, 'gaze.size']
    ],
    [
      [429, '高扑', 53, 8, 'travel.com'],
      [440, '贴布', 33, 14, 'accents.patch'],
      [448, '回弹', 52, 9, 'touch.pad']
    ],
    [
      [325, '蹬地', 71, 7, 'stride.rear'],
      [340, '腾空', 76, 8, 'stride.front'],
      [395, '抬头', 43, 6, 'head.nod']
    ],
    [
      [264, '蓄力', 39, 7, 'action.lean'],
      [279, '跃下', 63, 9, 'stride.front'],
      [289, '缓冲', 61, 7, 'action.loaf']
    ],
    [
      [0, '坐姿', 24, 8, 'action.nest'],
      [132, '惊醒', 36, 8, 'eyes.level'],
      [219, '轻推', 49, 5, 'FR.swing']
    ]
  ],
  '参考丙.mp4': [
    [
      [913, '压低', 55, 9, 'action.chin'],
      [922, '跃台', 69, 7, 'travel.com'],
      [933, '缓冲', 39, 8, 'action.loaf']
    ],
    [
      [819, '腾空', 77, 7, 'stride.rear'],
      [823, '落爪', 59, 5, 'stride.grip'],
      [872, '刹停', 48, 8, 'head.nod']
    ],
    [
      [642, '睡眼', 35, 16, 'eyes.lid'],
      [718, '伸腰', 66, 8, 'action.bow'],
      [734, '竖尾', 96, 7, 'tail.extend']
    ],
    [
      [0, '歪头', 28, 11, 'action.nest'],
      [96, '起身', 61, 9, 'action.perch'],
      [146, '慢走', 64, 4, 'stride.legs'],
      [246, '甩头', 26, 9, 'head.turn']
    ],
    [
      [324, '哈欠', 29, 9, 'mouth.open'],
      [350, '伸爪', 58, 5, 'stride.front'],
      [396, '入睡', 43, 11, 'action.sacrum']
    ],
    [
      [558, '侧倚', 38, 11, 'head.cant'],
      [585, '蜷膝', 65, 8, 'action.curl'],
      [603, '翻回', 29, 12, 'travel.bank']
    ],
    [
      [940, '伏低', 66, 6, 'action.loaf'],
      [966, '落座', 29, 6, 'action.nest'],
      [1010, '星眸', 34, 9, 'accents.stars']
    ]
  ]
}

export function mountInspector({
  view,
  editor,
  take,
  playable,
  pause,
  release,
  seekMark,
  seek,
  group,
  focusChannel,
  changed,
  handlesVisible,
  chapters
}) {
  // Reference frame numbers are stable across short excerpts and the full take.
  function seatViews(m, selected) {
    const panel = $('#seatViews'),
      offset = m.reference?.offset || 0
    const options = segments[referenceId(m.reference?.name)]
      ?.map(row => row.filter(([t]) => t >= offset && t <= offset + m.end))
      .filter(row => row.length)
      .sort((a, b) => a[0][0] - b[0][0])
    const part =
      options?.findLast(row => {
        const k = row[0][0]
        return (chapters().findLast(([t]) => t + offset <= k)?.[0] ?? k - offset) <= editor.at
      }) || options?.[0]
    const rows = part?.slice(part.length > 3 && editor.at + offset >= part[2][0] + 16 ? 1 : 0).slice(0, 3)
    panel.hidden =
      !rows?.length ||
      ![
        'action',
        'stride',
        'head',
        'eyes',
        'accents',
        'mouth',
        'FL',
        'FR',
        'travel',
        'touch',
        'tail',
        'earL',
        'earR',
        'HL',
        'HR',
        'gaze',
        'eyeL',
        'eyeR',
        'tail1',
        'tail2',
        'tail3'
      ].includes(selected)
    if (panel.hidden) return
    const label = m.reference.name + offset + '-' + m.end + '-' + rows[0][0]
    if (panel.dataset.source === label) return
    panel.dataset.source = label
    panel.replaceChildren()
    for (const [t, title, yaw, elev, k] of rows) {
      const b = document.createElement('button')
      b.type = 'button'
      b.textContent = t - offset + ' ' + title
      b.dataset.inspect = t
      b.title = title + ' · 动作第 ' + (t - offset) + ' 帧，原片第 ' + t + ' 帧'
      b.onclick = () => {
        if (!playable() || take.on) return
        pause()
        release()
        seekMark(t - offset)
        if (!view.locked)
          view.restore({
            yaw,
            elev,
            inspect: true,
            zoom: t === 0 && offset === 0 && referenceId(m.reference.name).includes('丙') ? 1.24 : 1.35,
            pan: [0, t === 940 ? -0.91 : -0.61, 0]
          })
        group(k.split('.')[0])
        focusChannel(k)
        const field = $('#fields .current')
        if (field) $('#fields').prepend(field)
        if (handlesVisible()) $('#handles').click()
        $('#toast').hidden = true
        changed()
      }
      panel.append(b)
    }
  }
  function detailView(t) {
    const [yaw, elev, zoom, id] = {
      42: [54, 20, 1.095, 'earL'],
      50: [43, 37, 1.13, 'earR'],
      68: [180, 42, 1.09, 'stride']
    }[t]
    if (!playable() || take.on) return
    pause()
    release()
    seek(t)
    if (!view.locked) view.restore({ yaw, elev, zoom, pan: [0, t === 42 ? 0 : -0.13, 0] })
    group(id)
    if (t === 50) focusChannel('earR.sweep')
    if (t === 68) focusChannel('stride.hug')
    if (handlesVisible()) $('#handles').click()
    $('#toast').hidden = true
    changed()
  }
  for (const b of $$('[data-detail]')) b.onclick = () => detailView(Number(b.dataset.detail))

  return { seatViews, detailView }
}
