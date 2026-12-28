import { motionNames } from '#tools/lib/motions.mjs'
import fs from 'node:fs'
import { validate } from '#animation/motion.mjs'
import { validateTakes } from '#character/interaction/takes.mjs'
import { entries, gardenStudies } from '#studio/catalog.mjs'
import { picks } from '#studio/reference/picks.mjs'
import { validateRef } from '#studio/reference/reference.mjs'
import { buttons } from '#game/movement/actions.mjs'
import { examples } from '#game/replay/examples.mjs'
import { artIds, artPath } from '#tools/lib/artwork.mjs'
import { json, motion, reference, resolve } from '#tools/lib/paths.mjs'

export const base64 = file => fs.readFileSync(resolve(file)).toString('base64')
export const uri = file =>
  'data:image/' + (file.endsWith('.jpg') ? 'jpeg' : 'webp') + ';base64,' + base64(file)
export const literal = value => JSON.stringify(value).replaceAll('<', '\\u003c')
function thumbnails(group) {
  return Object.fromEntries(artIds(group).map(id => [id, uri(artPath(group, id))]))
}
export function loadClip(app, id) {
  const m = validate(json(motion(app, id)))
  validateTakes(m)
  if (app === 'studio') validateRef(m.reference)
  return m
}
export function gameLibrary() {
  const clips = {}
  for (const id of Object.keys(motionNames.game).sort()) clips[id] = loadClip('game', id)
  for (const id of buttons) if (!clips[id]) throw Error('缺少动作 ' + id)
  return clips
}
export function studioLibrary({ covers = true } = {}) {
  return entries.map(([id, frame, category, group]) => ({
    id,
    frame,
    category,
    group,
    clip: loadClip('studio', id),
    cover: covers ? uri(artPath('studio', id)) : null
  }))
}
export function studioShelf({ covers = true } = {}) {
  const studies = gardenStudies.flatMap(([category, group, ids]) =>
    ids.map(id => ({
      id,
      category,
      group,
      shortcut: 'garden-' + motionNames.game[id],
      clip: loadClip('game', id),
      cover: covers ? uri(artPath('portraits', id)) : null
    }))
  )
  return [...studies, ...studioLibrary({ covers })]
}
export function gameContent() {
  const portraits = { ...thumbnails('portraits'), ...thumbnails('looks') },
    covers = thumbnails('replays')
  for (const { name } of examples) if (!covers[name]) throw Error('缺少示范封面 ' + name)
  return {
    starter: portraits.坐下,
    portraits: literal(portraits),
    covers: literal(covers),
    legacyCoin: literal(loadClip('legacy', '引金-64帧')),
    library: literal(gameLibrary())
  }
}
export function comparisonPhotos() {
  // A workspace can have an archive next to the checkout. Only a build
  // explicitly pointed at that archive may include its stills in an HTML file.
  if (!process.env.KITTEN_REFERENCES) return {}
  const pairs = {}
  for (const [id, clip] of Object.entries(picks)) {
    pairs[id] = {}
    for (const frame of clip.frames) pairs[id][frame] = base64(reference('frames', id + '-' + frame + '.jpg'))
  }
  return pairs
}
