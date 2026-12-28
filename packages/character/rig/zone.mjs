// Most weights of the pose fields depend on the rest position alone, yet used
// to be evaluated for every point at 120 Hz. Bake them once. Each field lists
// only the points it can move, with its weights in one contiguous row.
export class Zone {
  constructor(spec, size) {
    this.spec = spec
    this.count = 0
    this.ids = new Uint16Array(size)
    this.rest = new Float64Array(size * spec.width)
  }
  add(q, i) {
    this.spec.row(q, this.rest, this.count * this.spec.width)
    this.ids[this.count++] = 3 * i
  }
  // Refill the zone of a single handle, without allocating.
  only(q) {
    this.count = 0
    if (this.spec.test(q)) this.add(q, 0)
  }
}
export function bake(spec, points) {
  const own = []
  for (let i = 0; i < points.length; i++) if (spec.test(points[i])) own.push(i)
  const zone = new Zone(spec, own.length)
  for (const i of own) zone.add(points[i], i)
  return zone
}
// Rows of neighbours, flattened, points on a regular quad grid first. The order
// inside a row is kept, it decides the rounding of the sum.
export class Links {
  constructor(list) {
    const regular = list.filter(r => r[2].length === 4),
      rows = [...regular, ...list.filter(r => r[2].length !== 4)]
    this.regular = regular.length
    this.count = rows.length
    this.ids = Uint16Array.from(rows, r => r[0])
    this.weights = Float64Array.from(rows, r => r[1])
    this.sizes = Uint8Array.from(rows, r => r[2].length)
    this.near = Uint16Array.from(rows.flatMap(r => r[2]))
  }
  // One Jacobi pass from a to b.
  smooth(a, b, gain = 1) {
    const { regular, count, ids, weights, sizes, near } = this
    const start = this.pass?.(a, b, gain) ? regular : 0
    let j = start * 4
    for (let n = start; n < regular; n++, j += 4) {
      const i = ids[n],
        w = gain * weights[n],
        p = near[j],
        q = near[j + 1],
        r = near[j + 2],
        s = near[j + 3],
        x = a[i],
        y = a[i + 1],
        z = a[i + 2]
      // A quarter is exact, so this equals the division below.
      b[i] = x + w * ((a[p] + a[q] + a[r] + a[s]) * 0.25 - x)
      b[i + 1] = y + w * ((a[p + 1] + a[q + 1] + a[r + 1] + a[s + 1]) * 0.25 - y)
      b[i + 2] = z + w * ((a[p + 2] + a[q + 2] + a[r + 2] + a[s + 2]) * 0.25 - z)
    }
    for (let n = regular; n < count; n++) {
      const i = ids[n],
        w = gain * weights[n],
        size = sizes[n]
      let x = 0,
        y = 0,
        z = 0
      for (const end = j + size; j < end; j++) {
        const h = near[j]
        x += a[h]
        y += a[h + 1]
        z += a[h + 2]
      }
      b[i] = a[i] + w * (x / size - a[i])
      b[i + 1] = a[i + 1] + w * (y / size - a[i + 1])
      b[i + 2] = a[i + 2] + w * (z / size - a[i + 2])
    }
  }
}
// Apply an affine matrix to packed points. Pass w = 1 / e15 to round like
// Vector3.applyMatrix4. An inverse may miss e15 = 1 by the last bit.
export function transform({ elements: e }, x, w = 1) {
  const [e0, e1, e2, , e4, e5, e6, , e8, e9, e10, , e12, e13, e14] = e
  for (let i = 0; i < x.length; i += 3) {
    const a = x[i],
      b = x[i + 1],
      c = x[i + 2]
    x[i] = (e0 * a + e4 * b + e8 * c + e12) * w
    x[i + 1] = (e1 * a + e5 * b + e9 * c + e13) * w
    x[i + 2] = (e2 * a + e6 * b + e10 * c + e14) * w
  }
}
