// Spread the load from a raised wrist or a folded hock across the ribs.
// The capped trunk is closed even when the independent tail is in use.
// Moving only X makes the volume exactly linear in the expansion gain.
// No extra skinning or feedback into the animation / XPBD buffers.
import { signedVolume } from '#character/mesh/measure.mjs'
import { clamp, smooth } from '#game/world/terrain/land.mjs'

export class TorsoPressure {
  constructor(r) {
    const shell = (this.shell = r.unit.detached.cage)
    this.rest = signedVolume(r.c0, shell)
    this.span = Float64Array.from(
      r.controlInfo,
      q =>
        q.x *
        smooth(0.196, 0.358, q.y) *
        smooth(0.957, 0.708, q.y) *
        (1 - q.maskHead) *
        smooth(0.25, 0.04, q.tail)
    )
    this.field = new Float64Array(this.span.length)
    this.gain = 0
  }
  apply(p, amount) {
    this.gain = 0
    if (amount < 0.0001) return
    const { shell, field, span, rest } = this
    // Tucking the legs compresses the belly, while reaching down to a
    // lower stone can stretch both forelegs. Let the ribs give in either
    // direction. Leave more room for expansion before drawing them in.
    const gap = 1 - signedVolume(p, shell) / rest
    const excess = gap - clamp(gap, -0.012, 0.003)
    if (!excess) return
    const response = smooth(0, 0.009, Math.abs(excess)) * amount
    // Re-evaluate the spatial falloff as a paw lifts, retaining the
    // material mask so a high swing toe never becomes part of the ribs.
    for (let j = 0; j < span.length; j++) field[j] = span[j] * smooth(0.107, 0.234, p[3 * j + 1])
    let derivative = 0
    for (let i = 0; i < shell.length; i += 3) {
      const a = shell[i],
        b = shell[i + 1],
        c = shell[i + 2]
      if (!field[a] && !field[b] && !field[c]) continue
      const ya = p[3 * a + 1],
        za = p[3 * a + 2],
        yb = p[3 * b + 1],
        zb = p[3 * b + 2],
        yc = p[3 * c + 1],
        zc = p[3 * c + 2]
      derivative +=
        field[a] * (yb * zc - zb * yc) + field[b] * (yc * za - zc * ya) + field[c] * (ya * zb - za * yb)
    }
    if (derivative < rest * 0.12) return
    // derivative is six times dV/dgain. Correct 62% of the excess and
    // bound the lateral change so the shoulder cannot pull on the wrist.
    const gain = (this.gain = clamp((3.72 * rest * excess) / derivative, -0.04, 0.064) * response)
    for (let i = 0; i < field.length; i++) p[3 * i] += gain * field[i]
  }
}
