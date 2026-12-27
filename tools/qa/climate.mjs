import { sha256 } from '#tools/lib/paths.mjs'

// This list is also the allowlist for the small in-report gallery.
// Use a fixed camera for the four seasons. Keep the weather name in
// the receipt because users can pair any season with any sky preset.
export const climates = [
  ['春', '晴夏', '春晴'],
  ['夏', '山雨', '夏雨'],
  ['秋', '夕照', '秋暮'],
  ['冬', '初雪', '冬雪']
].map(([season, preset, title]) => ({ season, preset, title, name: season + ' · ' + preset + '.jpg' }))

// The report keeps a small preview even after the original capture expires.
// Require the exact bytes produced during this run. A hand-edited file or
// leftovers from another run never stand in for the current rendering.
export function climateGallery(data, readBytes) {
  if (!data?.gallery) return ''
  const photos = []
  for (const { title, name } of climates) {
    if (!data.gallery[name]) continue
    const bytes = readBytes('screens/climate/' + name)
    if (
      !Buffer.isBuffer(bytes) ||
      bytes[0] !== 255 ||
      bytes[1] !== 216 ||
      sha256(bytes) !== data.gallery[name]
    )
      continue
    const id = 'plate' + photos.length
    photos.push(
      `<input class="choice" type="radio" name="season" id="${id}" ${photos.length ? '' : 'checked'}><label for="${id}">${title}</label><img alt="溪畔小院 · ${title}" width="960" height="600" src="data:image/jpeg;base64,${bytes.toString('base64')}">`
    )
  }
  if (!photos.length) return ''
  return `<fieldset class="plates"><legend>同机位四季对照</legend>${photos.join('')}<input class="expand" id="magnify" type="checkbox"><label for="magnify"><span>放大</span><span>收起</span></label></fieldset>`
}
