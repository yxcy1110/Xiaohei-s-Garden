import { currentLanguage } from '#platform/language.mjs'
import { clipLabels, gardenMarkers } from '#animation/clip-labels.mjs'
import { referenceFile } from './reference/files.mjs'
import { labels } from './labels.mjs'
import { channels } from './channels.mjs'
import { clips } from './clips.mjs'
import { messages } from './messages.mjs'

const words = new Map(
  Object.entries({ ...clipLabels, ...gardenMarkers, ...labels, ...channels, ...clips, ...messages })
)

// Keep project data and imported names untouched. Only known display strings
// are mapped, including labels shared by the graph and the pose inspector.
export function translateStudio(text) {
  if (words.has(text)) return words.get(text)
  if (!/\p{Script=Han}/u.test(text)) return text
  if (text.endsWith('.mp4')) return referenceFile(text)
  const tr = translateStudio
  let match
  if ((match = text.match(/^(精确帧|原生 24 fps) · (\d+) 帧 · 24 fps$/)))
    return tr(match[1]) + ' · ' + match[2] + ' frames · 24 fps'
  if ((match = text.match(/^(?:第\s*)?(\d+)\s*帧$/))) return 'Frame ' + match[1]
  if ((match = text.match(/^\/ (\d+) 帧$/))) return '/ ' + match[1]
  if ((match = text.match(/^(\d+) 帧\s+([\d.]+ s)(\s+·\s+有手势)?$/)))
    return match[1] + ' frames · ' + match[2] + (match[3] ? ' · Gestures' : '')
  if ((match = text.match(/^(\d+)\s+(?!·)(.+)$/))) return match[1] + ' ' + tr(match[2])
  if ((match = text.match(/^(前掌接地|后掌接地) (\d+)$/))) return tr(match[1]) + ' ' + match[2]
  if ((match = text.match(/^最高 (.+)$/))) return 'Peak ' + match[1]
  if ((match = text.match(/^已恢复第 (\d+) 帧$/))) return 'Restored frame ' + match[1]
  if ((match = text.match(/^从第 (\d+) 帧复算$/))) return 'Rebuilding from frame ' + match[1]
  if ((match = text.match(/^正在复算第 (.+) 帧 · (.+)$/))) return 'Rebuilding ' + match[1] + ' · ' + match[2]
  if ((match = text.match(/^已算 (.+)$/))) return 'Done ' + match[1]
  if ((match = text.match(/^取消 (.+)$/))) return 'Cancel ' + match[1]
  if ((match = text.match(/^已写入第 (\d+) 帧的完整姿势$/))) return 'Pose keyed at frame ' + match[1]
  if ((match = text.match(/^已载入 (.+)$/))) return 'Loaded ' + tr(match[1])
  if ((match = text.match(/^已套用「(.+)」/)))
    return tr(match[1]) + ' applied. Camera and body preserved. You can undo this.'
  if ((match = text.match(/^物理定格 · (\d+) 步$/))) return 'Frozen · ' + match[1] + ' steps'
  if ((match = text.match(/^正在拖动(.+)$/))) return 'Dragging ' + tr(match[1])
  if ((match = text.match(/^尾根自动抬高 ([\d.]+°)/)))
    return 'Tail raised ' + match[1] + ' to clear the hind legs and ground'
  if ((match = text.match(/^已记录 (\d+) 段手势/)))
    return 'Gestures recorded: ' + match[1] + '. Play from the start to review.'
  if ((match = text.match(/^末帧应在 (\d+)/)))
    return 'End must be between ' + match[1] + ' and 2400. Move or delete later keys and events first.'
  if ((match = text.match(/^第 (\d+) 帧 · 拖动移帧$/))) return 'Frame ' + match[1] + ' · Drag to retime'
  if ((match = text.match(/^(.+) · 动作第 (\d+) 帧，原片第 (\d+) 帧$/)))
    return tr(match[1]) + ' · Clip ' + match[2] + ', source ' + match[3]
  if ((match = text.match(/^(复位|滑动|拖动)(.+)$/)))
    return { 复位: 'Reset', 滑动: 'Adjust', 拖动: 'Drag' }[match[1]] + ' ' + tr(match[2])
  if ((match = text.match(/^(.+)打帧$/))) return 'Key ' + tr(match[1])
  if ((match = text.match(/^(入切线|出切线) (.+)$/))) return tr(match[1]) + ' ' + match[2]
  if ((match = text.match(/^参考(.+?)\s*\/\s*(.+)$/))) return 'Ref. ' + tr(match[1]) + ' / ' + tr(match[2])
  if ((match = text.match(/^(甲|乙|丙|乙白底)第 (\d+) 帧$/))) return tr(match[1]) + ' · Frame ' + match[2]
  if ((match = text.match(/^选「(.+)」可逐帧对照。$/)))
    return 'Choose ' + referenceFile(match[1]) + ' for frame-by-frame comparison.'
  if ((match = text.match(/^当前片段请选「(.+)」$/)))
    return 'Choose ' + referenceFile(match[1]) + ' for this clip.'
  if ((match = text.match(/^精选画面\s+(.+)$/))) return 'Highlights ' + match[1]
  if ((match = text.match(/^无效控制值 (.+)$/))) return 'Invalid control ' + match[1]
  if (text.startsWith('载入失败，当前动作已保留。'))
    return 'Could not open file. The current clip is unchanged.'
  if (text.startsWith('无法载入。'))
    return 'Could not start. Use a current Chrome or Edge browser with WebGL 2.'
  if (text.startsWith('无法解码视频')) return 'Cannot decode this video. Try an H.264 MP4.'
  // Keep the clip name intact when it contains its own separator in a page title.
  if ((match = text.match(/^动作室 · (.+)$/))) return tr('动作室') + ' · ' + tr(match[1])
  if (text.includes(' · ')) return text.split(' · ').map(tr).join(' · ')
  return text
}

// Native dialogs, form values and exported canvases fall outside DOM translation.
export function display(text) {
  return currentLanguage() === 'en' ? translateStudio(text) : text
}
