// The binary format of WebAssembly, as far as the kernels beside this file use
// it. They are put together on the page, so the page stays one file. Loading
// this module compiles nothing.
export function leb(n) {
  const out = []
  do {
    const low = n & 127
    n >>>= 7
    out.push(n ? low | 128 : low)
  } while (n)
  return out
}
export function signed(n) {
  const out = []
  for (;;) {
    const low = n & 127
    n >>= 7
    if (n === (low & 64 ? -1 : 0)) return [...out, low]
    out.push(low | 128)
  }
}
const vector = list => [...leb(list.length), ...list.flat()],
  section = (id, body) => [id, ...leb(body.length), ...body]
export const types = { i32: 0x7f, i64: 0x7e, f32: 0x7d, f64: 0x7c, v128: 0x7b }
export const simd = (op, ...rest) => [0xfd, ...leb(op), ...rest]
// A module with one memory. Functions are numbered and exported by their order.
export function assemble(functions, pages) {
  const names = Object.keys(functions),
    parts = Object.values(functions)
  const text = s => vector([...new TextEncoder().encode(s)].map(c => [c])),
    list = of => vector(of.map(type => [type]))
  const body = ({ locals, code }) => {
    const all = [...vector(locals.map(type => [1, type])), ...code, 0x0b]
    return [...leb(all.length), ...all]
  }
  return Uint8Array.from([
    ...[0, 0x61, 0x73, 0x6d, 1, 0, 0, 0],
    ...section(1, vector(parts.map(f => [0x60, ...list(f.params), ...list(f.results ?? [])]))),
    ...section(3, vector(parts.map((_, i) => [i]))),
    ...section(5, [1, 0, ...leb(pages)]),
    ...section(7, vector([[...text('memory'), 2, 0], ...names.map((name, i) => [...text(name), 0, i])])),
    ...section(10, vector(parts.map(body)))
  ])
}
// The exports, or null without WebAssembly, without SIMD or against the policy
// of the page. Every caller has a plain loop to fall back on.
export function instantiate(code) {
  if (typeof WebAssembly === 'undefined') return null
  try {
    if (!WebAssembly.validate(code)) return null
    return new WebAssembly.Instance(new WebAssembly.Module(code)).exports
  } catch {
    return null
  }
}

// Instructions as nested expressions, for code that follows a formula. Each
// helper takes the code of its operands and returns the code of the result.
const unary = op => a => [...a, ...op],
  binary = op => (a, b) => [...a, ...b, ...op],
  load =
    op =>
    (at, offset = 0) => [...at, ...op, ...leb(offset)],
  store =
    op =>
    (at, value, offset = 0) => [...at, ...value, ...op, ...leb(offset)]
// Comparisons and shifts are unsigned. The second byte of a load or a store is
// its alignment, as a power of two.
export const i32 = {
  const: n => [0x41, ...signed(n)],
  load: load([0x28, 2]),
  half: load([0x2f, 1]),
  store: store([0x36, 2]),
  eqz: unary([0x45]),
  eq: binary([0x46]),
  lt: binary([0x49]),
  le: binary([0x4d]),
  ge: binary([0x4f]),
  add: binary([0x6a]),
  mul: binary([0x6c]),
  and: binary([0x71]),
  shl: binary([0x74]),
  shr: binary([0x76]),
  wrap: unary([0xa7])
}
export const i64 = {
  const: n => [0x42, ...signed(n)],
  load: load([0x29, 3]),
  store: store([0x37, 3]),
  eqz: unary([0x50]),
  ctz: unary([0x7a]),
  and: binary([0x83]),
  or: binary([0x84]),
  shl: binary([0x86]),
  extend: unary([0xad])
}
export const f64 = {
  const: v => [0x44, ...new Uint8Array(new Float64Array([v]).buffer)],
  load: load([0x2b, 3]),
  loadSingle: load([0x2a, 2]),
  storeSingle: store([0x38, 2]),
  promote: unary([0xbb]),
  demote: unary([0xb6]),
  sqrt: unary([0x9f]),
  store: store([0x39, 3]),
  lt: binary([0x63]),
  le: binary([0x65]),
  ge: binary([0x66]),
  neg: unary([0x9a]),
  add: binary([0xa0]),
  sub: binary([0xa1]),
  mul: binary([0xa2]),
  div: binary([0xa3]),
  min: binary([0xa4]),
  max: binary([0xa5])
}
// Two doubles at a time. Each lane rounds like the plain instruction.
export const f64x2 = {
  load: load(simd(0x00, 3)),
  store: store(simd(0x0b, 3)),
  splat: unary(simd(0x14)),
  // One double from each of two places.
  gather: (a, b, offset) => [
    ...b,
    ...a,
    ...simd(0x5d, 3, ...leb(offset)),
    ...simd(0x57, 3, ...leb(offset), 1)
  ],
  // Two Float32 values at unrelated addresses become a pair of doubles.
  gatherSingle: (a, b, offset) => [
    ...b,
    ...a,
    ...simd(0x5c, 2, ...leb(offset)),
    ...simd(0x56, 2, ...leb(offset), 1),
    ...simd(0x5f)
  ],
  demote: unary(simd(0x5e)),
  storeLane: (at, value, offset, lane) => [...at, ...value, ...simd(0x5a, 2, ...leb(offset), lane)],
  select: (a, b, mask) => [...a, ...b, ...mask, ...simd(0x52)],
  lt: binary(simd(0x49)),
  neg: unary(simd(0xed)),
  sqrt: unary(simd(0xef)),
  div: binary(simd(0xf3)),
  le: binary(simd(0x4b)),
  ge: binary(simd(0x4c)),
  add: binary(simd(0xf0)),
  sub: binary(simd(0xf1)),
  mul: binary(simd(0xf2)),
  // Whether both comparisons hold in both lanes.
  both: (a, b) => [...a, ...b, ...simd(0x4e), ...simd(0xc3)]
}
// A jump counts the enclosing blocks from the inside. To a loop it leads back
// to the start, to a block it leads past the end.
export const flow = {
  block: (...code) => [0x02, 0x40, ...code.flat(), 0x0b],
  loop: (...code) => [0x03, 0x40, ...code.flat(), 0x0b],
  when: (test, code, other = []) => [
    ...[...test, 0x04, 0x40, ...code],
    ...(other.length ? [0x05, ...other] : []),
    0x0b
  ],
  jump: (depth, test) => (test ? [...test, 0x0d, depth] : [0x0c, depth]),
  call: (index, ...operands) => [...operands.flat(), 0x10, index],
  select: (a, b, test) => [...a, ...b, ...test, 0x1b],
  copy: (to, from, bytes) => [...to, ...from, ...bytes, 0xfc, 10, 0, 0],
  zero: (at, bytes) => [...at, ...i32.const(0), ...bytes, 0xfc, 11, 0]
}
// Parameters and locals by name. The body receives an object to read them from,
// set() to write one, and step() to add to one and keep the sum at hand.
export function define(params, results, locals, body) {
  const names = [...Object.keys(params), ...Object.keys(locals)],
    codes = of => of.map(type => types[type])
  const index = name => {
    const i = names.indexOf(name)
    if (i < 0) throw Error('没有局部变量 ' + name)
    return leb(i)
  }
  const get = Object.fromEntries(names.map(name => [name, [0x20, ...index(name)]])),
    set = (name, value) => [...value, 0x21, ...index(name)],
    step = (name, by) => [...i32.add(get[name], i32.const(by)), 0x22, ...index(name)]
  return {
    params: codes(Object.values(params)),
    results: codes(results),
    locals: codes(Object.values(locals)),
    code: body(get, set, step)
  }
}
