// One authored frame contains an integer number of physical integrations.
// Bookmark keys, replay events and cached hand contacts use ticks, never milliseconds.
export const FPS = 24
export const HZ = 120
export const DT = 1 / HZ
export const TICKS_PER_FRAME = HZ / FPS
export const FRAME_STEP = 1 / TICKS_PER_FRAME
