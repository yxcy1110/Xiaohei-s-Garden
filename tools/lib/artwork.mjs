import { asset } from './paths.mjs'
import { motionNames } from './motions.mjs'

// Motion thumbnails share their filenames with the editable clips. The keys
// stay stable across languages, including older recordings and deep links.
const names = {
  studio: motionNames.studio,
  portraits: {
    ...motionNames.game,
    名片: 'avatar',
    自然: 'neutral',
    开心: 'happy',
    星星眼: 'starry-eyes',
    好奇: 'curious',
    眨眼: 'blink',
    犯困: 'sleepy',
    委屈: 'sad',
    惊讶: 'surprised',
    发懵: 'dazed',
    使劲: 'effort'
  },
  looks: {
    晴夏: 'sunny',
    云涌: 'cloudy',
    山雨: 'rain',
    夕照: 'sunset',
    金秋: 'autumn',
    初雪: 'first-snow',
    晨雾: 'morning-mist',
    风格绘本: 'style-storybook',
    风格澄光: 'style-daylight',
    风格夏日手绘: 'style-gouache',
    风格赛璐璐: 'style-cel',
    风格水彩: 'style-watercolor'
  },
  replays: {
    草坡追风: 'chasing-the-wind',
    莲池戏水: 'pond-splash',
    连跃叠石: 'rock-hopping',
    桥上听雨: 'rain-on-the-bridge',
    半空接住: 'midair-catch',
    夕阳小憩: 'sunset-nap'
  },
  home: {
    小岛: 'island',
    甲: 'motion-a',
    乙: 'motion-b',
    丙: 'motion-c',
    伏低前: 'crouch-before',
    伏低: 'crouch-after',
    放松前: 'relax-before',
    放松: 'relax-after',
    起身前: 'rise-before',
    起身: 'rise-after'
  }
}

export const artIds = group => Object.keys(names[group]).sort()

export function artFile(group, id) {
  if (!Object.hasOwn(names, group) || !Object.hasOwn(names[group], id))
    throw Error('Unknown artwork ' + group + '/' + id)
  return names[group][id] + (group === 'home' || group === 'studio' ? '.jpg' : '.webp')
}

export function artPath(group, id) {
  const file = artFile(group, id)
  return file.endsWith('.jpg') ? asset('ui', group, file) : asset('ui', 'game', group, file)
}
