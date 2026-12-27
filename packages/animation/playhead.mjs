import { TICKS_PER_FRAME, FRAME_STEP } from '#core/time.mjs'

// Footage is inclusive of the final frame. A loop of procedural motion can
// instead share one key across the seam. User recordings always stop at end.
export function playbackRange(clip, recording) {
  return (!recording && clip.range) || [0, clip.end]
}
export function nextPlayback(clip, frame, hold, loop, recording) {
  const [start, end] = playbackRange(clip, recording)
  let next = frame + FRAME_STEP
  let stop = false
  if (recording && next >= end - 1e-6) {
    next = end
    stop = true
  } else if (clip.range || clip.timing === 'frames') {
    if (next > end + 0.0001) {
      next = end
      if (++hold >= TICKS_PER_FRAME) {
        hold = 0
        if (loop) next = start
        else stop = true
      }
    }
  } else if (next >= end - 1e-6) {
    if (next > end + 0.0001 && loop) next -= end - start
    else {
      next = end
      stop = !loop
    }
  }
  return { frame: +next.toFixed(5), hold, stop, start, end }
}
