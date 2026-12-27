// Almost everything in the valley is woven: a stone, a cane, a leaf or a tile
// is a small net of rows and columns, sometimes closed by a fan. The index
// still shows this after the builders are done. This finds the nets again and
// leaves out rows and columns that hardly matter from afar. The vertices stay
// where they are, only a second, shorter index is written.

// The cell last read by `cell` or the face last read by `tip`.
const at = { left: 0, right: 0, over: 0, beyond: 0 }

// Two triangles over one cell. Fills in its lower and upper corners and
// returns the winding, or 0 when the faces are something else.
function cell(index, i) {
  const a = index[i],
    b = index[i + 1],
    c = index[i + 2],
    d = index[i + 3],
    e = index[i + 4],
    f = index[i + 5],
    // The vertex of each face that the other one lacks.
    aa = a !== d && a !== e && a !== f,
    bb = b !== d && b !== e && b !== f,
    cc = c !== d && c !== e && c !== f,
    dd = d !== a && d !== b && d !== c,
    ee = e !== a && e !== b && e !== c,
    ff = f !== a && f !== b && f !== c
  if (aa + bb + cc !== 1 || dd + ee + ff !== 1) return 0
  const lone = aa ? a : bb ? b : c,
    odd = dd ? d : ee ? e : f,
    // The other two follow the lone one in the order of the first face.
    p = aa ? b : bb ? c : a,
    q = aa ? c : bb ? a : b,
    low = Math.min(lone, odd),
    high = Math.max(lone, odd),
    less = Math.min(p, q),
    more = Math.max(p, q)
  // Corners in order: left, right, over the left one, over the right one.
  // The lone ones lie across from each other, whichever way the cell is cut.
  if (low < less && more < high) {
    at.left = low
    at.right = less
    at.over = more
    at.beyond = high
    return (lone === low) === (p === less) ? 1 : -1
  }
  if (less < low && high < more) {
    at.left = less
    at.right = low
    at.over = high
    at.beyond = more
    return (lone === low) === (p === less) ? -1 : 1
  }
  return 0
}
// A face with two neighbours in a row and its tip elsewhere. With a hub given
// only that one counts, and the row may close from its last vertex to the
// first. Returns the winding, or 0.
function tip(index, i, hub) {
  for (let k = 0; k < 3; k++) {
    const h = index[i + k],
      p = index[i + ((k + 1) % 3)],
      q = index[i + ((k + 2) % 3)]
    if (hub >= 0 ? h !== hub : Math.abs(p - q) !== 1) continue
    at.over = h
    at.left = Math.min(p, q)
    at.right = Math.max(p, q)
    return (q > p ? 1 : -1) * (at.right - at.left === 1 ? 1 : -1)
  }
  return 0
}

// Splits an index into nets and loose faces. A net has `rows`, the first
// vertex of each row or ~hub for the tip of a fan, `cells` per row, whether
// the last cell closes the ring, and which way it winds. `owner` has the
// number of the net of every face, or -1.
export function nets(index) {
  const count = index.length / 3,
    owner = new Int32Array(count).fill(-1),
    list = [],
    open = new Map()
  // The row of cells being read: its two rows of vertices and first face.
  let cells = 0,
    low = 0,
    high = 0,
    sign = 0,
    ring = false,
    from = 0
  // Joins the row to the net that ends where it begins.
  function close(to) {
    if (!cells) return
    let net = open.get(low)
    if (net && (net.cells !== cells || net.ring !== ring || net.sign !== sign)) net = null
    if (net) net.rows.push(high)
    else {
      net = { rows: [low, high], cells, ring, sign, id: list.length }
      list.push(net)
    }
    open.delete(low)
    if (high >= 0) open.set(high, net)
    for (let f = from; f < to; f++) owner[f] = net.id
    cells = 0
    ring = false
  }
  function begin(l, h, s, f) {
    close(f)
    low = l
    high = h
    sign = s
    from = f
    cells = 1
  }
  for (let f = 0; f < count;) {
    const s = f + 1 < count ? cell(index, 3 * f) : 0
    if (s && at.right === at.left + 1 && at.beyond === at.over + 1) {
      if (cells && high >= 0 && sign === s && at.left === low + cells && at.over === high + cells) cells++
      else begin(at.left, at.over, s, f)
      f += 2
      continue
    }
    // The cell from the last column back to the first one.
    if (
      s &&
      cells &&
      high >= 0 &&
      sign === -s &&
      at.left === low &&
      at.over === high &&
      at.right === low + cells &&
      at.beyond === high + cells
    ) {
      cells++
      ring = true
      close((f += 2))
      continue
    }
    const hub = cells && high < 0 ? ~high : -1
    let t = tip(index, 3 * f, hub)
    if (t && hub >= 0) {
      const next = at.right === at.left + 1
      if (sign === t && next && at.left === low + cells) {
        cells++
        f++
        continue
      }
      if (sign === t && !next && at.left === low && at.right === low + cells) {
        cells++
        ring = true
        close(++f)
        continue
      }
    }
    if (hub >= 0) t = tip(index, 3 * f, -1)
    if (t) begin(at.left, ~at.over, t, f)
    else close(f)
    f++
  }
  close(count)
  // A fan that was written before its net sits upside down below its first row.
  const first = new Map()
  for (const n of list) if (n.rows[1] >= 0) first.set(n.rows[0], n)
  const moved = new Map()
  for (const n of list) {
    if (n.rows.length !== 2 || n.rows[1] >= 0) continue
    const net = first.get(n.rows[0])
    if (!net || net.cells !== n.cells || net.ring !== n.ring || net.sign !== -n.sign) continue
    net.rows.unshift(n.rows[1])
    first.delete(n.rows[0])
    moved.set(n.id, net.id)
    n.rows = null
  }
  if (moved.size) for (let f = 0; f < count; f++) if (moved.has(owner[f])) owner[f] = moved.get(owner[f])
  return { list, owner }
}

// Writes the net into `out` with as few rows and columns as `rise` allows, the
// distance any vertex may lie from what replaces it. `marks` lists further
// attributes as [array, width, tolerance]. Begins at place `to` and returns
// the place after the last one written.
export function thin(net, position, marks, rise, out, to = out.length) {
  const { rows, cells, ring, sign } = net,
    col = (r, i) => (r < 0 ? ~r : ring && i === cells ? r : r + i),
    solid = rows.filter(r => r >= 0),
    limit = rise * rise,
    n = rows.length,
    same = (a, b) =>
      Math.abs(position[3 * a] - position[3 * b]) +
        Math.abs(position[3 * a + 1] - position[3 * b + 1]) +
        Math.abs(position[3 * a + 2] - position[3 * b + 2]) <
      1e-3,
    // What comes back to where it began must not fall flat: a tube keeps at
    // least three sides and a ball one row between its tips.
    round = ring || (cells > 2 && same(solid[0], solid[0] + cells)),
    across = round ? Math.max(1, Math.floor(cells / 3)) : cells,
    along =
      rows[0] < 0 && rows[n - 1] < 0
        ? n >> 1
        : n > 3 &&
            rows[0] >= 0 &&
            rows[n - 1] >= 0 &&
            same(rows[0], rows[n - 1]) &&
            same(rows[0] + 1, rows[n - 1] + 1)
          ? Math.max(1, Math.floor((n - 1) / 3))
          : n
  // Whether vertex c is too far from the line between a and b.
  function off(a, b, c) {
    const ax = position[3 * a],
      ay = position[3 * a + 1],
      az = position[3 * a + 2],
      ux = position[3 * b] - ax,
      uy = position[3 * b + 1] - ay,
      uz = position[3 * b + 2] - az,
      vx = position[3 * c] - ax,
      vy = position[3 * c + 1] - ay,
      vz = position[3 * c + 2] - az,
      l = ux * ux + uy * uy + uz * uz,
      t = l ? Math.min(1, Math.max(0, (ux * vx + uy * vy + uz * vz) / l)) : 0,
      dx = vx - t * ux,
      dy = vy - t * uy,
      dz = vz - t * uz
    if (dx * dx + dy * dy + dz * dz > limit) return true
    // A wrong shade is only small if it covers a small width.
    const share = l > 16 * limit ? Math.max(0.12, (4 * rise) / Math.sqrt(l)) : 1
    for (let m = 0; m < marks.length; m++) {
      const list = marks[m][0],
        wide = marks[m][1],
        far = marks[m][2] * share
      for (let k = 0; k < wide; k++) {
        const p = list[wide * a + k]
        if (Math.abs(list[wide * c + k] - p - t * (list[wide * b + k] - p)) > far) return true
      }
    }
    return false
  }
  const cols = keep(cells + 1, across, (a, b, c) => {
      for (const r of solid) if (off(col(r, a), col(r, b), col(r, c))) return true
      return false
    }),
    lines = keep(n, along, (a, b, c) => {
      for (const i of cols) if (off(col(rows[a], i), col(rows[b], i), col(rows[c], i))) return true
      return false
    })
  for (let j = 1; j < lines.length; j++)
    for (let i = 1; i < cols.length; i++) {
      const a = col(rows[lines[j - 1]], cols[i - 1]),
        b = col(rows[lines[j - 1]], cols[i]),
        c = col(rows[lines[j]], cols[i]),
        d = col(rows[lines[j]], cols[i - 1])
      if (a !== b) {
        out[to++] = a
        out[to++] = sign > 0 ? b : c
        out[to++] = sign > 0 ? c : b
      }
      if (c !== d) {
        out[to++] = a
        out[to++] = sign > 0 ? c : d
        out[to++] = sign > 0 ? d : c
      }
    }
  return to
}
// From each kept line the longest step after which nothing between is `off`.
function keep(n, longest, off) {
  const out = [0]
  for (let a = 0; a < n - 1; out.push(a)) {
    let b = a + 1
    grow: while (b + 1 < n && b + 1 - a <= longest) {
      for (let c = a + 1; c <= b; c++) if (off(a, b + 1, c)) break grow
      b++
    }
    a = b
  }
  return out
}
