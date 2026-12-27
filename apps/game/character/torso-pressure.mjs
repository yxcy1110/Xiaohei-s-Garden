// Spread the load from a raised wrist or a folded hock across the ribs.
// The capped trunk is closed even when the independent tail is in use.
// Moving only X makes the volume exactly linear in the expansion gain.
// No extra skinning or feedback into the animation / XPBD buffers.
import { signedVolume } from '#character/mesh/measure.mjs'
import { smooth } from '#game/world/terrain/land.mjs'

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
    const gap = rest - signedVolume(p, shell)
    if (gap < rest * 0.003) return
    const response = smooth(0.003, 0.012, gap / rest) * amount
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
    const gain = (this.gain = Math.min(0.046, (3.72 * (gap - 0.003 * rest)) / derivative) * response)
    for (let i = 0; i < field.length; i++) p[3 * i] += gain * field[i]
  }
}
