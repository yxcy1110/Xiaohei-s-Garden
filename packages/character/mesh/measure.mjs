// Offline QA on the final, unclipped seven-significant-digit positions. No display modifiers.
export function signedVolume(pos, idx) {
  let sum = 0
  for (let i = 0; i < idx.length; i += 3) {
    const a = 3 * idx[i],
      b = 3 * idx[i + 1],
      c = 3 * idx[i + 2]
    sum +=
      pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1]) +
      pos[a + 1] * (pos[b + 2] * pos[c] - pos[b] * pos[c + 2]) +
      pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c])
  }
  return sum / 6
}
// Non-neighbour triangle crossings, static topology BVH refit each frame.
// Strict edge against face, both windings. Separate coplanar/tangential contact from a piercing.
function segment(p, a, b, c, d, e) {
  const ux = p[d] - p[c],
    uy = p[d + 1] - p[c + 1],
    uz = p[d + 2] - p[c + 2]
  const vx = p[e] - p[c],
    vy = p[e + 1] - p[c + 1],
    vz = p[e + 2] - p[c + 2]
  const dx = p[b] - p[a],
    dy = p[b + 1] - p[a + 1],
    dz = p[b + 2] - p[a + 2]
  const hx = dy * vz - dz * vy,
    hy = dz * vx - dx * vz,
    hz = dx * vy - dy * vx
  const det = ux * hx + uy * hy + uz * hz
  if (Math.abs(det) < 1e-14) return false
  const sx = p[a] - p[c],
    sy = p[a + 1] - p[c + 1],
    sz = p[a + 2] - p[c + 2]
  const u = (sx * hx + sy * hy + sz * hz) / det
  if (u < 0 || u > 1) return false
  const qx = sy * uz - sz * uy,
    qy = sz * ux - sx * uz,
    qz = sx * uy - sy * ux
  const v = (dx * qx + dy * qy + dz * qz) / det
  if (v < 0 || u + v > 1) return false
  const t = (vx * qx + vy * qy + vz * qz) / det
  return t > 1e-8 && t < 1 - 1e-8
}
function pierces(p, idx, i, j) {
  const a = idx[i],
    b = idx[i + 1],
    c = idx[i + 2],
    d = idx[j],
    e = idx[j + 1],
    f = idx[j + 2]
  if (a === d || a === e || a === f || b === d || b === e || b === f || c === d || c === e || c === f)
    return false
  return (
    segment(p, a, b, d, e, f) ||
    segment(p, b, c, d, e, f) ||
    segment(p, c, a, d, e, f) ||
    segment(p, d, e, a, b, c) ||
    segment(p, e, f, a, b, c) ||
    segment(p, f, d, a, b, c)
  )
}
export function intersections(rest, tri) {
  const idx = Int32Array.from(tri, i => 3 * i),
    len = idx.length / 3
  const ids = Array.from({ length: len }, (_, i) => 3 * i),
    center = new Float64Array(idx.length)
  const boxes = new Float64Array(len * 6)
  for (let i = 0; i < idx.length; i += 3)
    for (let k = 0; k < 3; k++)
      center[i + k] = (rest[idx[i] + k] + rest[idx[i + 1] + k] + rest[idx[i + 2] + k]) / 3
  function build(i, j) {
    const node = { i, j, x: 0, X: 0, y: 0, Y: 0, z: 0, Z: 0, l: null, r: null }
    if (j - i > 6) {
      let dim = 0,
        longest = -1
      for (let k = 0; k < 3; k++) {
        let a = Infinity,
          b = -Infinity
        for (let u = i; u < j; u++) {
          const c = center[ids[u] + k]
          a = Math.min(c, a)
          b = Math.max(c, b)
        }
        if (b - a > longest) {
          longest = b - a
          dim = k
        }
      }
      const tmp = ids.slice(i, j).sort((a, b) => center[a + dim] - center[b + dim])
      for (let a = i; a < j; a++) ids[a] = tmp[a - i]
      const m = (i + j) >> 1
      node.l = build(i, m)
      node.r = build(m, j)
    }
    return node
  }
  const root = build(0, len)
  function refit(n) {
    if (n.l) {
      const a = n.l,
        b = n.r
      refit(a)
      refit(b)
      n.x = Math.min(a.x, b.x)
      n.X = Math.max(a.X, b.X)
      n.y = Math.min(a.y, b.y)
      n.Y = Math.max(a.Y, b.Y)
      n.z = Math.min(a.z, b.z)
      n.Z = Math.max(a.Z, b.Z)
    } else {
      let x = Infinity,
        y = Infinity,
        z = Infinity,
        X = -Infinity,
        Y = -Infinity,
        Z = -Infinity
      for (let k = n.i; k < n.j; k++) {
        const t = 2 * ids[k]
        x = Math.min(x, boxes[t])
        X = Math.max(X, boxes[t + 3])
        y = Math.min(y, boxes[t + 1])
        Y = Math.max(Y, boxes[t + 4])
        z = Math.min(z, boxes[t + 2])
        Z = Math.max(Z, boxes[t + 5])
      }
      Object.assign(n, { x, X, y, Y, z, Z })
    }
  }
  let hits, p
  function check(a, b) {
    if (a.x > b.X || b.x > a.X || a.y > b.Y || b.y > a.Y || a.z > b.Z || b.z > a.Z) return
    if (a === b && a.l) {
      check(a.l, a.l)
      check(a.l, a.r)
      check(a.r, a.r)
      return
    }
    if (a.l && (a.j - a.i >= b.j - b.i || !b.l)) {
      check(a.l, b)
      check(a.r, b)
      return
    }
    if (b.l) {
      check(a, b.l)
      check(a, b.r)
      return
    }
    for (let i = a.i; i < a.j; i++)
      for (let j = a === b ? i + 1 : b.i; j < b.j; j++) {
        const k = ids[i] * 2,
          l = ids[j] * 2
        if (
          boxes[k] > boxes[l + 3] ||
          boxes[l] > boxes[k + 3] ||
          boxes[k + 1] > boxes[l + 4] ||
          boxes[l + 1] > boxes[k + 4] ||
          boxes[k + 2] > boxes[l + 5] ||
          boxes[l + 2] > boxes[k + 5]
        )
          continue
        if (pierces(p, idx, ids[i], ids[j])) hits.push([ids[i] / 3, ids[j] / 3])
      }
  }
  return pos => {
    for (let i = 0; i < pos.length; i++)
      if (!Number.isFinite(pos[i])) throw new Error(`非有限的顶点坐标 ${i}，请核对控制器输入`)
    hits = []
    p = pos
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i],
        b = idx[i + 1],
        c = idx[i + 2]
      for (let k = 0; k < 3; k++) {
        boxes[2 * i + k] = Math.min(p[a + k], p[b + k], p[c + k])
        boxes[2 * i + k + 3] = Math.max(p[a + k], p[b + k], p[c + k])
      }
    }
    refit(root)
    check(root, root)
    return hits
  }
}
export function pads(rest) {
  const bins = [[], [], [], []]
  for (let i = 0; i < rest.length; i += 3)
    if (rest[i + 1] < 0.005) bins[(rest[i] < 0 ? 1 : 0) + (rest[i + 2] < -0.31 ? 2 : 0)].push(i)
  return pos =>
    bins.map(r => {
      let drift = 0,
        dy = 0,
        x = 0,
        y = 0,
        z = 0
      for (let i of r) {
        drift = Math.max(drift, Math.hypot(pos[i] - rest[i], pos[i + 2] - rest[i + 2]))
        dy = Math.max(dy, Math.abs(pos[i + 1] - rest[i + 1]))
        x += pos[i] - rest[i]
        y += pos[i + 1] - rest[i + 1]
        z += pos[i + 2] - rest[i + 2]
      }
      return { points: r.length, drift, dy, center: [x / r.length, y / r.length, z / r.length] }
    })
}

// Pairs of material points chosen once in neutral space. Their Euclidean chords
// remain comparable after rotation; camera foreshortening has no effect.
export function thickness(rest) {
  const pair = {
    顶枕前后: [
      [0, 1.65, -0.9],
      [0, 1.65, 0.9]
    ],
    头部左右: [
      [-1, 1.64, 0],
      [1, 1.64, 0]
    ],
    胸部左右: [
      [-0.54, 0.46, 0.05],
      [0.54, 0.46, 0.05]
    ],
    腹部左右: [
      [-0.52, 0.44, -0.31],
      [0.52, 0.44, -0.31]
    ],
    腰部上下: [
      [0, 0.21, -0.48],
      [0, 0.91, -0.6]
    ],
    臀部左右: [
      [-0.52, 0.47, -0.7],
      [0.52, 0.47, -0.7]
    ],
    尾根横径: [
      [-0.16, 0.53, -1.055],
      [0.17, 0.53, -1.055]
    ],
    尾中斜径: [
      [-0.23, 0.46, -1.28],
      [-0.13, 0.19, -1.29]
    ],
    尾尖上下: [
      [-0.35, 0.47, -1.37],
      [-0.35, 0.14, -1.37]
    ]
  }
  for (const side of [1, -1])
    for (const fore of [true, false]) {
      const name = (side === 1 ? '左' : '右') + (fore ? '前爪' : '后爪')
      const z = fore ? 0.095 : -0.707,
        x = (fore ? 0.33 : 0.36) * side
      pair[name + '横径'] = [
        [x - 0.22, 0.16, z],
        [x + 0.22, 0.16, z]
      ]
      pair[name + '前后'] = [
        [x, 0.16, z - 0.23],
        [x, 0.16, z + 0.23]
      ]
    }
  function nearest([x, y, z]) {
    let d = Infinity,
      id = 0
    for (let k = 0; k < rest.length; k += 3) {
      const r = (rest[k] - x) ** 2 + (rest[k + 1] - y) ** 2 + (rest[k + 2] - z) ** 2
      if (r < d) {
        d = r
        id = k
      }
    }
    return id
  }
  function length(pos, a, b) {
    return Math.hypot(pos[a] - pos[b], pos[a + 1] - pos[b + 1], pos[a + 2] - pos[b + 2])
  }
  const defs = Object.entries(pair).map(([name, p]) => {
    const [a, b] = p.map(nearest)
    return [name, a, b, length(rest, a, b)]
  })
  return pos =>
    Object.fromEntries(
      defs.map(([name, a, b, base]) => [name, { ids: [a / 3, b / 3], base, ratio: length(pos, a, b) / base }])
    )
}
