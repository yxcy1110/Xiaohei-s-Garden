// 小院动作的可编辑源。每条通道写成「帧:数值」，首尾不写就自动接回站立姿势。
// 躯干、头和爪子在这里手工安排，耳朵与尾巴的余动由 overlap.mjs 推算后并入。
// 改完运行 node tools/motion/drafts.mjs --write，重新生成正式动作库里的同名文件。
import { CLIP_FORMAT, BIND_FORMAT } from '#core/formats.mjs'
import { FPS, HZ } from '#core/time.mjs'
import { defaults, eventKey, sample, validate } from '#animation/motion.mjs'
import { facial } from '#animation/expressions.mjs'
import { isMain, json, motion, write } from '#tools/lib/paths.mjs'
import { overlap } from './overlap.mjs'
import { pawActions } from './paws.mjs'
import { playActions } from './play.mjs'
import { socialActions } from './social.mjs'
import { reactions } from './reactions.mjs'
import { swatActions } from './swats.mjs'
import { scratchActions } from './scratch-ear.mjs'
import { sideHopActions } from './side-hop.mjs'
import { loafActions } from './loaf.mjs'

const standing = sample(validate(json(motion('game', '闻闻'))), 0)

export const drafts = {
  ...pawActions,
  ...playActions,
  ...socialActions,
  ...reactions,
  ...swatActions,
  ...scratchActions,
  ...sideHopActions,
  ...loafActions,
  // 碰到陌生小东西。重心先移到左边才抬爪，悬着犹豫，两帧点下去又缩回，
  // 歪头想想，再点一次并按住，最后甩甩爪子放下。
  探爪: {
    name: '反应 · 悬着爪子点一点',
    end: 68,
    marks: '0:盯住 9:抬爪 16:悬停 22:一点 26:缩回 38:二点 45:甩爪 56:放下',
    keys: {
      'body.depth':
        '6:0.044 14:0.018 20:0.014 22:0.056 25:0.052 28:0.006 35:0.016 38:0.066 43:0.07 47:0.018 56:0.03 61:0.026',
      'action.lean': '6:34 14:18 20:14 22:46 25:44 28:6 35:14 38:52 43:56 47:18 56:22',
      'action.chin':
        '6:-0.04 14:0.016 20:0.022 22:-0.055 25:-0.052 28:0.05 35:0.03 38:-0.07 43:-0.085 47:0.012 57:-0.02',
      'action.reach': '6:0.05 14:0.02 20:0 22:0.085 25:0.08 28:-0.07 35:-0.04 38:0.1 43:0.12 47:-0.01 57:0',
      'chest.x': '5:0.03 9:0.042 45:0.042 52:0.038 57:0.012 62:-0.004',
      'chest.roll': '5:2.4 9:3.8 20:3.4 22:2 25:2.2 28:4.4 35:3.8 38:1.8 43:1.6 47:3.8 57:0.8',
      'chest.yaw': '9:-1 20:-1.5 22:4 25:4 28:-2 35:-1.5 38:5 43:5.4 47:0 57:0',
      'hips.roll': '6:-1 9:-1.8 45:-1.8 57:-0.3',
      'action.rump': '6:0.02 20:0.03 22:0.05 28:0 38:0.055 43:0.05 50:0.01 60:0',
      'head.nod': '5:4 14:6 20:5 22:6 25:5 28:-6 35:1 38:7 43:9 47:5 52:4 60:-1',
      'head.turn': '5:-4 20:-5 28:-2 35:-6 38:-5 43:-6 50:-3 60:0',
      'head.cant': '5:-2 20:-3 22:-1 28:-4 33:11 36:11 38:4 43:5 50:-3 60:1',
      'FR.swing': '9:1.28 14:50 20:46 22:64 25:64 28:22 36:46 38:65 43:64 47:50 52:46 57:1.28',
      'FR.hook': '9:0 14:36 20:42 22:0 25:1 28:52 36:41 38:-2 43:3 47:34 52:28 57:0',
      'FR.raise':
        '9:0 14:0.08 20:0.09 22:-0.03 25:-0.028 28:0.09 36:0.09 38:-0.03 43:-0.034 47:0.085 52:0.075 57:0',
      'FR.spread': '9:0 14:6 20:8 22:-3 25:-3 28:9 36:9 38:-4 43:-4 45:5 47:18 49:3 51:15 53:3 57:0',
      'FR.pitch': '9:0 14:-4 20:-7 22:5 25:5 28:-9 35:-6 38:6 43:7 46:0 57:0',
      'stride.socket': '9:0 14:76 20:78 22:94 25:94 28:40 36:78 38:96 43:96 47:78 52:62 57:0',
      'earL.stand': '3:0.075 20:0.08 22:0.05 28:0.03 33:0.08 43:0.07 47:0.04 57:0.05',
      'earR.stand': '4:0.075 20:0.08 22:0.05 28:0.03 34:0.08 43:0.07 47:0.04 57:0.05',
      'earL.tilt': '4:11 17:11 19:5 21:12 25:10 28:-10 33:9 43:13 47:2 57:5',
      'earR.tilt': '5:10 21:11 25:10 28:-12 34:3 36:9 43:12 47:0 57:4',
      'tail1.up': '9:44 20:46 28:56 35:50 43:47 50:52 60:49',
      'tail2.up': '9:4 20:8 29:20 36:10 44:8 52:12 61:2',
      'tail3.up': '9:0 16:10 20:2 24:12 30:26 37:8 45:14 53:8 62:-4',
      'tail3.side': '10:0 14:-9 18:7 22:-4 34:0 39:-12 44:8 50:0',
      'gaze.y': '4:-20 20:-22 28:-12 35:-18 43:-26 50:-14 60:-6',
      'gaze.x': '4:-8 43:-10 52:-4 60:0',
      'gaze.size': '4:112 20:117 22:106 26:102 28:94 31:94 36:114 38:106 43:108 60:107',
      'eyes.blink': '31:0 33:100 34:100 37:0 46:0 48:100 49:100 52:0',
      'eyes.light': '31:0 33:90 34:90 37:0 46:0 48:90 49:90 52:0',
      'FR.stance': '9:100 11:0 54:0 57:100'
    }
  },
  // 趴下或睡觉以前把脚下踩软。右、左、右、左、右，越踩越慢，
  // 一侧抬起时另一侧肩膀压实。第四下之后慢慢闭眼，最后沉一口气。
  踩奶: {
    name: '日常 · 踩踩软垫',
    end: 124,
    marks: '0:站定 12:踩右爪 24:踩左爪 37:踩右爪 52:踩左爪 70:踩右爪 88:踩稳 110:松一口气',
    keys: {
      'body.depth':
        '10:0.036 17:0.07 24:0.04 30:0.072 37:0.042 44:0.074 52:0.046 60:0.078 70:0.05 80:0.082 96:0.076 108:0.054 114:0.07',
      'action.lean': '10:32 17:46 24:34 30:47 37:35 44:49 52:37 60:51 70:40 80:52 96:50 110:28',
      'action.chin': '10:-0.03 30:-0.035 60:-0.05 80:-0.07 96:-0.1 110:-0.03',
      'action.rump': '10:0.044 60:0.054 96:0.034 110:0',
      'action.belly': '12:17 24:12 37:18 52:12 70:19 86:12 98:22 110:14',
      'chest.x':
        '9:0.036 17:0.06 21:0.012 30:-0.06 34:-0.012 44:0.061 49:0.012 60:-0.06 66:-0.012 80:0.05 92:0 110:0',
      'chest.roll': '9:4.4 17:8.4 21:1.6 30:-8.4 34:-1.6 44:8.6 49:1.6 60:-8.4 66:-1.6 80:7 92:0 110:0',
      'chest.yaw': '17:-3 30:3 44:-3 60:3 80:-2.4 94:0',
      'hips.roll': '19:-4 32:4 46:-4 62:4 82:-3.2 96:0',
      'hips.x': '19:-0.028 32:0.028 46:-0.028 62:0.028 82:-0.022 96:0',
      'head.nod': '10:-2 14:1 19:-9 27:0 32:-9 41:-1 47:-10 56:-2 63:-11 75:-4 84:-12 98:-14 110:-6 116:-1',
      'head.cant': '17:-8 30:8.4 44:-8.6 60:8.4 80:-7 98:-2 112:0',
      'head.turn': '17:3 30:-3 44:3 60:-3 80:2 98:0',
      'FR.swing': '10:1.28 15:32 19:10 22:1.28 37:1.28 42:33 46:10 50:1.28 70:1.28 76:29 81:9 86:1.28',
      'FL.swing': '22:1.28 28:32 32:10 35:1.28 52:1.28 58:32 63:10 67:1.28',
      'FR.hook': '10:0 15:40 19:16 22:0 37:0 42:42 46:16 50:0 70:0 76:38 81:14 86:0',
      'FL.hook': '22:0 28:41 32:16 35:0 52:0 58:40 63:15 67:0',
      'FR.raise': '10:0 15:0.084 19:0.026 22:0 37:0 42:0.088 46:0.026 50:0 70:0 76:0.078 81:0.022 86:0',
      'FL.raise': '22:0 28:0.088 32:0.026 35:0 52:0 58:0.086 63:0.024 67:0',
      'FR.spread': '10:0 15:7 19:2 22:0 37:0 42:7 46:2 50:0 70:0 76:6 81:2 86:0',
      'FL.spread': '22:0 28:7 32:2 35:0 52:0 58:7 63:2 67:0',
      'stride.socket': '10:20 15:76 22:26 28:76 35:26 42:78 50:26 58:76 67:26 76:70 86:18 104:0',
      'touch.pad': '12:0.02 22:0.032 35:0.034 50:0.036 67:0.038 86:0.04 104:0.024',
      'earL.tilt': '14:4 40:-2 80:-6 98:-9 114:2',
      'earR.tilt': '16:3 44:-3 84:-7 98:-9 115:2',
      'earL.fold': '20:5 60:8 98:11 114:3',
      'earR.fold': '22:5 62:8 98:11 115:3',
      'tail1.up': '20:52 60:54 98:46 112:46',
      'tail2.up': '20:8 40:14 62:10 84:16 104:4',
      'tail3.up': '14:4 30:16 48:6 66:20 90:12 108:-2',
      // 尾巴和胯反着摆，从背后也看得出一下一下在踩。
      'tail1.side': '18:12 31:-12 45:12 61:-12 81:10 100:-3',
      'tail2.side': '20:15 33:-15 48:15 64:-15 84:12 104:-4',
      'tail3.side': '23:18 37:-18 52:18 68:-18 88:14 108:-5',
      'gaze.y': '10:-14 40:-10 80:-16 110:-10',
      'gaze.size': '20:110 60:114 110:109',
      'eyes.blink': '45:0 47:100 53:100 56:0 71:0 73:100 105:100 108:0',
      'eyes.light': '45:0 47:92 53:92 56:0 71:0 73:94 105:94 108:0',
      'eyes.arc': '45:0 47:-28 53:-28 56:0 71:0 73:-34 80:-40 105:-34 108:0',
      'mouth.curve': '40:14 92:30 110:12',
      'FR.stance': '10:100 12:0 19:0 22:100 37:100 39:0 46:0 50:100 70:100 72:0 81:0 86:100',
      'FL.stance': '22:100 25:0 32:0 35:100 52:100 55:0 63:0 67:100'
    }
  }
}
const pairs = text => text.split(' ').map(p => p.split(':').map(Number))
// The hand-authored body with still ears and tail tips. overlap() finishes it.
export function compose(id, draft = drafts[id]) {
  const { name, end, marks, keys, view } = draft
  const clip = {
    format: CLIP_FORMAT,
    bind: BIND_FORMAT,
    name,
    fps: FPS,
    end,
    camera: view
      ? { yaw: view[0], elevation: view[1], zoom: 1, pan: [0, 0, 0] }
      : { yaw: 39, elevation: 10, zoom: 1, view: 'home' },
    reference: null,
    interpolation: 'auto',
    curves: {},
    contacts: {},
    expressions: {},
    grabEvents: [],
    physics: { enabled: true, softness: 0.71, hz: HZ, gravity: 22.8, friction: 0.72, rebound: 0.48 },
    markers: marks.split(' ').map(q => [parseInt(q), q.slice(q.indexOf(':') + 1)]),
    once: true,
    fieldSlot: id
  }
  for (const [key, value] of Object.entries(standing)) {
    const group = eventKey(key) ? clip.contacts : facial(key) ? clip.expressions : clip.curves
    const rows = keys[key] ? pairs(keys[key]) : []
    const rest = +value.toFixed(6)
    if (rows.length) group[key] = [...(rows[0][0] ? [[0, rest]] : []), ...rows, [end, rest]]
    else if (value !== 0 || defaults[key] !== 0 || eventKey(key)) group[key] = [[0, rest]]
  }
  for (const key in keys) if (!Object.hasOwn(standing, key)) throw Error('没有这个通道 ' + key)
  return validate(clip)
}
export function finish(id, draft = drafts[id]) {
  const { clip, peak } = overlap(compose(id, draft))
  return { clip: validate(clip), peak }
}
// One key per line keeps later edits readable in a diff.
export const print = clip =>
  JSON.stringify(clip, null, 2).replace(/\[\s+(-?[\d.]+),\s+(-?[\d.]+|"[^"]*")\s+\]/g, '[$1, $2]') + '\n'

if (isMain(import.meta.url)) {
  const ids = process.argv.slice(2).filter(arg => arg !== '--write')
  for (const id of ids.length ? ids : Object.keys(drafts)) {
    if (!Object.hasOwn(drafts, id)) throw Error('找不到动作草稿 ' + id)
    const { clip, peak } = finish(id)
    const count = Object.values(clip.curves).reduce((n, rows) => n + rows.length, 0)
    console.log(id, (clip.end / FPS).toFixed(2) + ' 秒', '关键帧', count)
    console.log(
      '  余动幅度',
      Object.entries(peak)
        .map(([k, v]) => k + ' ' + v.toFixed(1))
        .join('  ')
    )
    if (process.argv.includes('--write')) write(motion('game', id), print(clip))
  }
}
