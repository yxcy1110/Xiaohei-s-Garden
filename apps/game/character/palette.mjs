// The coat texture is a palette: five flat colours in bands, 2048 texels square.
// Decoded it holds 16 MiB, and 21 more on the card with its mip levels. At a
// quarter of the width the bands still meet on whole texels, all but the rim of
// the resting mouth, which is off by a quarter of one. A handset with its lens
// against the nose and the resolution turned up reads a mip level no larger than
// this where they meet. At half of it again the rims of an unpainted face change.
import { Source } from '#three/three.module.js'
export const side = 512

// Eight by eight colours of both, each from the middle of a band. A copy that
// came out empty, upside down or in other colours does not pass, nor does one
// in a browser that will not let the page look.
function alike(image, small) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 8
  const c = canvas.getContext('2d', { willReadFrequently: true })
  c.imageSmoothingEnabled = false
  const [a, b] = [image, small].map(from => {
    c.clearRect(0, 0, 8, 8)
    c.drawImage(from, 0, 0, 8, 8)
    return c.getImageData(0, 0, 8, 8).data
  })
  return a.every((v, i) => Math.abs(v - b[i]) < 3)
}

// Call it before the texture is first drawn, so the large one never reaches the
// card. The small copy stays: a lost context is filled from it again. If anything
// goes wrong the texture is left as it was. Returns whether it is small now.
export async function compact(map) {
  const { image } = map
  // Only what the loader decoded as a bitmap itself. It turns to plain images
  // where it does not trust the bitmaps of a browser.
  if (typeof image?.close !== 'function' || map.flipY) return false
  if (image.width !== image.height || image.width <= side) return false
  let small
  try {
    small = await createImageBitmap(image, {
      resizeWidth: side,
      resizeHeight: side,
      premultiplyAlpha: 'none',
      colorSpaceConversion: 'none'
    })
    // An engine that does not know the options returns the full size.
    if (small.width !== side || small.height !== side || !alike(image, small)) throw Error('贴图缩小结果不符')
  } catch {
    small?.close()
    return false
  }
  map.source = new Source(small)
  map.needsUpdate = true
  image.close()
  return true
}
